import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../pf1-additional-roll-data.mjs", import.meta.url), "utf8");

export function loadModule() {
    const hooks = new Map();
    const sandbox = vm.createContext({
        console,
        Hooks: {
            once(name, callback) { hooks.set(name, callback); },
            on(name, callback) { hooks.set(name, callback); },
            call(name, ...args) { return hooks.get(name)?.(...args); },
            callAll(name, ...args) { hooks.get(name)?.(...args); }
        },
        canvas: { ready: true, tokens: { controlled: [] }, scene: { grid: { units: "ft" } } },
        game: { user: { targets: new Set() } },
        foundry: { utils: { hasProperty: (object, path) => path.split(".").reduce((value, key) => value?.[key], object) !== undefined } }
    });
    // .mjs runs in strict mode; a VM script does not unless explicitly requested.
    vm.runInContext(`"use strict";\n${source}\nglobalThis.api = PF1AdditionalRollData;`, sandbox);
    return { api: sandbox.api, sandbox, hooks };
}

