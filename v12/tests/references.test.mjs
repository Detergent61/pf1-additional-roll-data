import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { loadModule } from "./helpers.mjs";

const systemRoot = process.env.PF1_V12_ROOT ?? (process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "FoundryVTT/Data/systems/pf1") : "");
const coreRoot = process.env.FOUNDRY_V14_ROOT ?? (process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Programs/Foundry Virtual Tabletop/resources/app") : "");
const hasSystem = existsSync(path.join(systemRoot, "pf1.mjs.map"));
const hasCore = existsSync(path.join(coreRoot, "common/grid/square.mjs"));
if (process.env.PF1_V12_ROOT) assert.ok(hasSystem, "PF1_V12_ROOT must contain pf1.mjs.map");
if (process.env.FOUNDRY_V14_ROOT) assert.ok(hasCore, "FOUNDRY_V14_ROOT must contain the v14 application sources");
const systemMap = hasSystem ? JSON.parse(readFileSync(path.join(systemRoot, "pf1.mjs.map"), "utf8")) : null;

function upstreamSource(suffix) {
    const index = systemMap.sources.findIndex((name) => name.endsWith(suffix));
    assert.notEqual(index, -1, suffix);
    return systemMap.sourcesContent[index].replace(/\r\n/g, "\n");
}

function upstreamMethod(sandbox, suffix, signature) {
    const source = upstreamSource(suffix);
    const start = source.indexOf(`  ${signature}`);
    assert.notEqual(start, -1, signature);
    const end = source.indexOf("\n  /**", start);
    assert.notEqual(end, -1);
    return vm.runInContext(`({${source.slice(start, end)}})`, sandbox);
}

function nativeDamage() {
    const loaded = loadModule();
    const { api, sandbox, hooks } = loaded;
    sandbox.pf1 = {
        config: { abilities: { str: "Strength" }, abilityDamageHeldMultipliers: { "1h": 1 } },
        utils: {
            internal: { callOldHook() {} },
            changes: { getHighestChanges: (changes) => changes },
            formula: { safeFlair: (value) => value }
        }
    };
    // The upstream action method runs unchanged. Only dice evaluation is replaced
    // with deterministic arithmetic; these tests do not boot Foundry's client.
    sandbox.DamageRoll = class {
        constructor(formula, data, options) {
            this.dice = [];
            this.formula = formula.replace(/@([\w.]+)/g, (_, key) =>
                key.split(".").reduce((value, part) => value?.[part], data) ?? 0);
            this.formula = this.formula.replace(/(\d+)d(\d+)/g, (expression, count, size) => {
                this.dice.push({ expression, number: Number(count), faces: Number(size) });
                return String(Number(count) * Number(size));
            }).replace(/\[[^\]]*\]/g, "");
            this.damageType = Array.from(options.damageType);
            this.type = options.type;
        }
        async evaluate() {
            this.total = Function(`"use strict"; return (${this.formula});`)();
            return this;
        }
    };
    hooks.set("pf1.action.damage.configure", api.onConfigureDamage);
    return { ...loaded, rollDamage: upstreamMethod(sandbox, "/models/components/action.mjs", "async rollDamage(").rollDamage };
}

function action(parts, extra = {}) {
    return {
        hasDamage: true, item: { system: {} }, actor: {}, damageSources: [],
        damage: { parts: parts.map(([formula, type]) => ({ formula, types: new Set([type]) })) }, ...extra
    };
}

function options(extra = {}) {
    return {
        data: { item: {}, action: { ability: { critMult: 3 } }, ablMult: 1 },
        shared: { overrides: {}, baseline: { enhancement: 0 }, conditionalPartsCommon: {} }, ...extra
    };
}

test("reference versions are PF1 v12 and Foundry v14", { skip: !hasSystem || !hasCore }, () => {
    const system = JSON.parse(readFileSync(path.join(systemRoot, "system.json"), "utf8"));
    const core = JSON.parse(readFileSync(path.join(coreRoot, "package.json"), "utf8"));
    assert.match(system.version, /^12\./);
    assert.equal(core.release.generation, 14);
});

test("native PF1 v12 damage preserves typed totals, @base, @previous, dice and repeat isolation", { skip: !hasSystem }, async () => {
    const { api, rollDamage } = nativeDamage();
    const subject = action([
        ["2d6", "slashing"], ["@preceding.total / 2", "acid"],
        ["2", "fire"], ["@base.total / 2 + @previous.total", "cold"],
        ["@preceding.die.count + @preceding.count", "force"]
    ]);
    const sharedOptions = options();
    for (let repeat = 0; repeat < 2; repeat++) {
        const rolls = await api.rollDamageWithHistory.call(subject, rollDamage, [sharedOptions]);
        assert.deepEqual(Array.from(rolls, (roll) => [roll.total, roll.damageType[0]]), [
            [12, "slashing"], [2, "fire"], [8, "cold"], [11, "acid"], [6, "force"]
        ]);
        assert.equal(sharedOptions.data.preceding, undefined);
        assert.equal("preceding" in api.proxyDamageRollData(sharedOptions.data), false);
    }
});

test("native PF1 v12 critical and noncritical parts remain in their native categories", { skip: !hasSystem }, async () => {
    const { api, rollDamage } = nativeDamage();
    const subject = action([["10", "slashing"], ["@preceding.total / 2", "acid"]]);
    subject.damage.critParts = [{ formula: "3", types: new Set(["fire"]) }];
    subject.damage.nonCritParts = [{ formula: "2", types: new Set(["cold"]) }];
    for (const critical of [true, false]) {
        const opts = options({ critical });
        const rolls = await api.rollDamageWithHistory.call(subject, rollDamage, [opts]);
        assert.deepEqual(Array.from(rolls, (roll) => [roll.total, roll.type]), [
            [10, "normal"], [critical ? 3 : 2, critical ? "crit" : "nonCrit"],
            [critical ? 6.5 : 6, "normal"]
        ]);
        assert.equal(opts.data.critMult, critical ? 3 : 1);
        assert.equal(opts.data.base?.total, critical ? undefined : 10);
    }
});

test("native PF1 v12 includes extra and conditional damage parts before dependent parts", { skip: !hasSystem }, async () => {
    const { api, rollDamage } = nativeDamage();
    const subject = action([["10", "slashing"], ["@preceding.total", "acid"]]);
    const rolls = await api.rollDamageWithHistory.call(subject, rollDamage, [options({
        extraParts: ["2"], conditionalParts: { "damage.normal": [
            ["3", new Set(["fire"]), false], ["1", new Set(["slashing"]), true]
        ] }
    })]);
    assert.deepEqual(Array.from(rolls, (roll) => [roll.total, roll.damageType[0]]), [
        [13, "slashing"], [3, "fire"], [16, "acid"]
    ]);
});

test("native PF1 v12 skips zero/empty parts without mislabeling history records", { skip: !hasSystem }, async () => {
    const { api, rollDamage } = nativeDamage();
    const subject = action([
        ["0", "slashing"], ["", "cold"], ["4", "fire"],
        ["@preceding.last.total + @preceding.last.index", "acid"]
    ]);
    const rolls = await api.rollDamageWithHistory.call(subject, rollDamage, [options()]);
    assert.deepEqual(Array.from(rolls, (roll) => [roll.total, roll.damageType[0]]), [[4, "fire"], [6, "acid"]]);
});

test("native PF1 v12 parallel attacks with separate roll data have isolated history", { skip: !hasSystem }, async () => {
    const { api, rollDamage } = nativeDamage();
    const totals = await Promise.all([7, 23].map(async (value) => {
        const subject = action([[String(value), "slashing"], ["@preceding.total", "acid"]]);
        const rolls = await api.rollDamageWithHistory.call(subject, rollDamage, [options()]);
        return Array.from(rolls, (roll) => roll.total);
    }));
    assert.deepEqual(totals, [[7, 7], [23, 23]]);
});

test("native PF1 v12 actor cache reruns the new roll-data hook", { skip: !hasSystem }, () => {
    const { api, sandbox, hooks } = loadModule();
    sandbox.pf1 = { utils: { internal: {
        callOldHook() {}, callHook: (name, ...args) => hooks.get(name)?.(...args)
    } } };
    hooks.set("pf1.rollData", api.getRollData);
    let preparations = 0;
    const actor = { documentName: "Actor", system: { getRollData() { preparations++; return {}; } } };
    const native = upstreamMethod(sandbox, "/documents/actor.mjs", "getRollData(options = {})").getRollData;
    const first = native.call(actor);
    const token = { actor: { system: { attributes: { hp: { value: 17 } } } } };
    api.setCurrentTarget(token);
    const second = native.call(actor);
    assert.equal(first, second);
    assert.equal(second.target.hp.value, 17);
    assert.equal(preparations, 1);
});

test("native Foundry v14 square, hex and gridless distance with native PF1 token cells", { skip: !hasSystem || !hasCore }, async () => {
    const coreImport = (file) => import(pathToFileURL(path.join(coreRoot, file)));
    await coreImport("common/primitives/number.mjs");
    await coreImport("common/primitives/math.mjs");
    const { default: SquareGrid } = await coreImport("common/grid/square.mjs");
    const { default: HexagonalGrid } = await coreImport("common/grid/hexagonal.mjs");
    const { default: GridlessGrid } = await coreImport("common/grid/gridless.mjs");
    const { GRID_DIAGONALS } = await coreImport("common/constants.mjs");
    const { api, sandbox } = loadModule();
    const nativeCells = upstreamMethod(sandbox, "/canvas/token.mjs", "getOccupiedCells(").getOccupiedCells;
    const token = (grid, positions, center) => ({
        scene: { grid }, center,
        document: { getOccupiedGridSpaceOffsets: () => positions.map((position) => ({ ...position })) },
        getOccupiedCells: nativeCells
    });
    const square = new SquareGrid({ size: 100, distance: 5, diagonals: GRID_DIAGONALS.ALTERNATING_1 });
    sandbox.canvas.grid = square;
    const origin = token(square, [{ i: 0, j: 0, k: 0 }]);
    const target = token(square, [{ i: 2, j: 2, k: 8 }]);
    assert.equal(api.measureTokenDistance(origin, target), 15);
    const large = token(square, [{ i: 0, j: 0, k: 0 }, { i: 0, j: 1, k: 0 }]);
    assert.equal(api.measureTokenDistance(large, token(square, [{ i: 0, j: 2, k: 0 }])), 5);
    const hex = new HexagonalGrid({ size: 100, distance: 5, columns: false, even: false });
    sandbox.canvas.grid = hex;
    const adjacent = hex.getAdjacentOffsets({ i: 0, j: 0 })[0];
    assert.equal(api.measureTokenDistance(token(hex, [{ i: 0, j: 0, k: 0 }]), token(hex, [{ ...adjacent, k: 5 }])), 5);
    const gridless = new GridlessGrid({ size: 100, distance: 5 });
    sandbox.canvas.grid = gridless;
    assert.equal(api.measureTokenDistance(token(gridless, [], { x: 0, y: 0 }), token(gridless, [], { x: 300, y: 400 })), 25);
});

test("Foundry dependency compatibility accepts PF1 v12 patches and excludes v11/v13", { skip: !hasCore }, async () => {
    await import(pathToFileURL(path.join(coreRoot, "common/primitives/array.mjs")));
    await import(pathToFileURL(path.join(coreRoot, "common/primitives/number.mjs")));
    const helpers = await import(pathToFileURL(path.join(coreRoot, "common/utils/helpers.mjs")));
    // Core's Array#equals resolves the exported equality helper through foundry.
    const previousFoundry = globalThis.foundry;
    globalThis.foundry = { utils: helpers };
    try {
        const source = readFileSync(path.join(coreRoot, "common/packages/base-package.mjs"), "utf8").replace(/\r\n/g, "\n");
        const start = source.indexOf("  static testDependencyCompatibility(");
        assert.notEqual(start, -1);
        const end = source.indexOf("\n  /* -------------------------------------------- */", start);
        const native = vm.runInNewContext(`({${source.slice(start, end).replace("static ", "")}}).testDependencyCompatibility`, { isNewerVersion: helpers.isNewerVersion });
        const manifest = JSON.parse(readFileSync(new URL("../module.json", import.meta.url), "utf8"));
        const compatibility = manifest.relationships.systems[0].compatibility;
        for (const version of ["12.0", "12.1", "12.10.3"]) assert.equal(native(compatibility, { version }), true, version);
        for (const version of ["11.11", "13.0"]) assert.equal(native(compatibility, { version }), false, version);
        const legacyPath = new URL("../../dist/pf1-v11/module.json", import.meta.url);
        if (existsSync(legacyPath)) {
            const legacy = JSON.parse(readFileSync(legacyPath, "utf8")).relationships.systems[0].compatibility;
            assert.equal(native(legacy, { version: "11.11" }), true);
            assert.equal(native(legacy, { version: "12.0" }), false);
        }
    }
    finally {
        if (previousFoundry === undefined) delete globalThis.foundry;
        else globalThis.foundry = previousFoundry;
    }
});
