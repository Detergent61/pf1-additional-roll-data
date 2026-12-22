import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./helpers.mjs";

test("ready uses PF1 v12 action and hooks, initializes current selections", async () => {
    const { api, sandbox, hooks } = loadModule();
    class Action { async rollDamage() { return 42; } }
    sandbox.pf1 = { models: { components: { Action } } };
    const target = { actor: { system: { attributes: { hp: { value: 25, max: 30 } } } } };
    const selected = {};
    sandbox.game.user.targets.add(target);
    sandbox.canvas.tokens.controlled.push(selected);
    hooks.get("ready")();
    assert.equal(await new Action().rollDamage(), 42);
    assert.equal(hooks.get("pf1.rollData"), api.getRollData);
    assert.equal(hooks.get("pf1.action.damage.configure"), api.onConfigureDamage);
    assert.equal(hooks.has("pf1GetRollData"), false);
    assert.equal(hooks.has("pf1PreDamageRoll"), false);
    assert.equal(api.currentTarget, target);
    assert.equal(api.currentSelected, selected);
    assert.equal(api.targetHP.value, 25);
    api.distanceCache.set("old", 5);
    hooks.get("updateRegionBehavior")();
    assert.equal(api.distanceCache.size, 0);
    hooks.get("canvasTearDown")();
    assert.equal(api.currentTarget, null);
    assert.equal(api.currentSelected, null);
    assert.equal(api.targetHP.value, 0);
});

test("libWrapper registers the v12 model path once and preserves the wrapper chain", async () => {
    const { api, sandbox } = loadModule();
    const registrations = [];
    sandbox.pf1 = { models: { components: { Action: class {} } } };
    sandbox.libWrapper = { register(...args) { registrations.push(args); } };
    api.installDamageHistoryTracking();
    api.installDamageHistoryTracking();
    assert.equal(registrations.length, 1);
    const [id, path, wrapper, mode] = registrations[0];
    assert.equal(id, "pf1-additional-roll-data");
    assert.equal(path, "pf1.models.components.Action.prototype.rollDamage");
    assert.equal(mode, "WRAPPER");
    const options = {};
    assert.equal(await wrapper.call({}, (received) => {
        assert.equal(received, options);
        return 7;
    }, options), 7);
});

test("HP includes derived changes on the next roll and reuses unchanged snapshots", () => {
    const { api } = loadModule();
    const hp = { value: 20, max: 30, offset: -10, temp: 4, nonlethal: 3 };
    const token = { actor: { system: { attributes: { hp } } } };
    api.setCurrentTarget(token);
    api.setCurrentSelected(token);
    const data = {};
    const before = api.targetHP;
    api.getRollData({}, data);
    assert.equal(data.target.hp, before);
    hp.max = 40;
    hp.value = 30;
    api.getRollData({}, data);
    assert.equal(data.target.hp.max, 40);
    assert.equal(data.selected.hp.value, 30);
    assert.equal(before.max, 30);
    assert.equal(Object.isFrozen(data.target.hp), true);
});

test("synthetic tokens with the same base actor ID remain distinct", () => {
    const { api } = loadModule();
    const first = { id: "npc", isToken: true, token: { uuid: "Scene.s.Token.a" }, system: { attributes: { hp: { value: 10 } } } };
    const second = { id: "npc", isToken: true, token: { uuid: "Scene.s.Token.b" }, system: { attributes: { hp: { value: 1 } } } };
    api.setCurrentTarget({ actor: first, document: { uuid: first.token.uuid } });
    first.system.attributes.hp.value = 5;
    api.onUpdateActor(second, { "system.attributes.hp.value": 1 });
    assert.equal(api.targetHP.value, 10);
    api.onUpdateActor(first, { "system.attributes.hp.value": 5 });
    assert.equal(api.targetHP.value, 5);
});

test("v14 cell coordinates retain horizontal range and gridless uses token centers", () => {
    const { api } = loadModule();
    let requested;
    const token = { getOccupiedCells(options) {
        requested = options;
        return [{ i: 1, j: 2, k: 5, x: 250, y: 150, elevation: 25 }];
    } };
    const cells = api.getTokenCells(token);
    assert.equal(requested.center, true);
    assert.deepEqual(JSON.parse(JSON.stringify(cells)), [{ x: 250, y: 150 }]);
    assert.deepEqual(JSON.parse(JSON.stringify(api.getTokenCells({
        getOccupiedCells: () => [], center: { x: 25, y: 75, elevation: 10 }
    }))), [{ x: 25, y: 75 }]);
});

test("v14 geometry and grid changes produce distinct distance cache keys", () => {
    const { api, sandbox } = loadModule();
    sandbox.canvas.grid = { type: 1, size: 100, distance: 5, diagonals: 1 };
    sandbox.canvas.level = { id: "first" };
    const source = { document: { uuid: "source" } }, target = { document: { uuid: "target" } };
    for (const key of ["x", "y", "elevation", "width", "height", "depth", "shape", "level"]) {
        const before = api.getDistanceCacheKey(source, target);
        target.document[key] = 2;
        assert.notEqual(api.getDistanceCacheKey(source, target), before, key);
        assert.equal(api.hasMovementChange({ [key]: 2 }), true, key);
    }
    for (const key of ["size", "distance", "diagonals"]) {
        const before = api.getDistanceCacheKey(source, target);
        sandbox.canvas.grid[key]++;
        assert.notEqual(api.getDistanceCacheKey(source, target), before, key);
    }
});

test("source selection skips absent/off-scene tokens and prefers the viewed level", () => {
    const { api, sandbox } = loadModule();
    const scene = { id: "scene", tokens: new Map() };
    sandbox.canvas.scene = scene;
    sandbox.canvas.level = { id: "upper" };
    const actor = { documentName: "Actor", id: "actor", uuid: "Actor.actor" };
    const token = (id, level, parent = scene) => {
        const doc = { id, uuid: `Scene.scene.Token.${id}`, level, parent, actor };
        const object = { actor, document: doc };
        doc.object = object;
        if (parent === scene) scene.tokens.set(id, doc);
        return doc;
    };
    const lower = token("lower", "lower"), upper = token("upper", "upper");
    const elsewhere = token("elsewhere", "upper", {});
    actor.getDependentTokens = () => [{ object: null }, elsewhere, lower, upper];
    assert.equal(api.getSourceToken(actor), upper.object);
    assert.equal(api.isUsableSourceToken(elsewhere.object, actor), false);
    sandbox.canvas.level.id = "lower";
    assert.equal(api.getSourceToken(actor), lower.object);
    scene.tokens.delete("lower");
    assert.equal(api.getSourceToken(actor), upper.object);
});
