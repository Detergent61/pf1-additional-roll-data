import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

for (const kind of ["Target", "Selected"]) {
    test(`${kind}: clearing an unread distance getter returns zero`, () => {
        const { api } = loadModule();
        let measurements = 0;
        api[`get${kind}Distance`] = () => { measurements++; return 15; };
        const data = {};
        api[`current${kind}`] = {};
        api[`setLazy${kind}Distance`](data, {});
        api[`current${kind}`] = null;
        api[`setLazy${kind}Distance`](data, {});
        assert.equal(data.distance, 0);
        assert.equal(measurements, 0);
        assert.equal(Object.getOwnPropertyDescriptor(data, "distance").writable, true);
    });

    test(`${kind}: repeated preparation stays lazy and uses the latest source`, () => {
        const { api, sandbox } = loadModule();
        const measuredDocuments = [];
        const first = {}, second = {};
        api[`current${kind}`] = {};
        api[`get${kind}Distance`] = (document) => { measuredDocuments.push(document); return 15; };
        const data = {};
        api[`setLazy${kind}Distance`](data, first);
        api[`setLazy${kind}Distance`](data, second);
        assert.equal(measuredDocuments.length, 0);
        assert.equal(data.distance, 15);
        assert.equal(data.distance, 15);
        assert.deepEqual(measuredDocuments, [second]);
        api[`setLazy${kind}Distance`](data, first);
        sandbox.canvas.ready = false;
        api[`setLazy${kind}Distance`](data, first);
        assert.equal(data.distance, 0);
        assert.equal(measuredDocuments.length, 1);
    });

    test(`${kind}: respects non-configurable distance properties`, () => {
        const { api } = loadModule();
        api[`current${kind}`] = {};
        api[`get${kind}Distance`] = () => 20;
        const writable = Object.defineProperty({}, "distance", { value: 4, writable: true });
        const readOnly = Object.defineProperty({}, "distance", { value: 7 });
        api[`setLazy${kind}Distance`](writable, {});
        api[`setLazy${kind}Distance`](readOnly, {});
        assert.equal(writable.distance, 20);
        assert.equal(readOnly.distance, 7);
        api[`current${kind}`] = null;
        api[`setLazy${kind}Distance`](writable, {});
        api[`setLazy${kind}Distance`](readOnly, {});
        assert.equal(writable.distance, 0);
        assert.equal(readOnly.distance, 7);
    });
}

test("updating a full cache keeps unrelated entries; inserting a new key evicts the oldest", () => {
    const { api } = loadModule();
    const cache = new Map(Array.from({ length: 100 }, (_, index) => [index, index]));
    api.setCacheEntry(cache, 50, 999);
    assert.equal(cache.size, 100);
    assert.equal(cache.get(0), 0);
    assert.equal(cache.get(50), 999);
    api.setCacheEntry(cache, 100, 100);
    assert.equal(cache.size, 100);
    assert.equal(cache.has(0), false);
});

test("target changes preserve source lookup cache; control changes invalidate it", () => {
    const { api, sandbox } = loadModule();
    api.sourceTokenCache.set("source", {});
    api.distanceCache.set("distance", 5);
    api.onTargetToken(sandbox.game.user);
    assert.equal(api.sourceTokenCache.size, 1);
    assert.equal(api.distanceCache.size, 0);
    api.onControlToken();
    assert.equal(api.sourceTokenCache.size, 0);
});

test("movement avoids needless source lookup and still invalidates relevant distances", () => {
    const { api } = loadModule();
    let sourceLookups = 0;
    api.getUserSourceToken = () => { sourceLookups++; return { document: { uuid: "source" } }; };
    api.onUpdateToken({ uuid: "other" }, { x: 10 });
    assert.equal(sourceLookups, 0);
    api.currentTarget = { document: { uuid: "target" } };
    api.distanceCache.set("distance", 5);
    api.onUpdateToken({ uuid: "target" }, { x: 10 });
    assert.equal(sourceLookups, 0);
    assert.equal(api.distanceCache.size, 0);
    api.distanceCache.set("distance", 5);
    api.onUpdateToken({ uuid: "other" }, { x: 10 });
    assert.equal(api.distanceCache.size, 1);
    api.onUpdateToken({ uuid: "source" }, { x: 10 });
    assert.equal(api.distanceCache.size, 0);
});

test("ordinary damage keeps original arguments and does not request roll data", async () => {
    const { api } = loadModule();
    const options = { data: { base: { total: 10 } } };
    const action = {
        damage: { parts: [{ formula: "@base.total" }] },
        getRollData() { assert.fail("Unexpected roll-data rebuild"); }
    };
    const result = await api.rollDamageWithHistory.call(action, function (received, extra) {
        assert.equal(this, action);
        assert.equal(received, options);
        assert.equal(extra, "extra");
        return 10;
    }, [options, "extra"]);
    assert.equal(result, 10);
});

test("history preserves record order, snapshot caching, part types, and cleanup on failure", async () => {
    const { api } = loadModule();
    const action = { damage: { parts: [{ formula: "@preceding.total" }] } };
    let proxy;
    await assert.rejects(api.rollDamageWithHistory.call(action, async ({ data }) => {
        proxy = data;
        const parts = [
            { base: "10", extra: [], damageType: ["slashing"], type: "normal" },
            { base: "@preceding.total / 2", extra: [], damageType: ["acid"], type: "normal" },
            { base: "2", extra: [], damageType: ["fire"], type: "normal" }
        ];
        api.onConfigureDamage(action, {}, { rollData: data, parts });
        assert.deepEqual(parts.map(part => part.base), ["10", "2", "@preceding.total / 2"]);
        data.previous = { total: 10, dice: "1d6", die: { count: 1, size: 6 } };
        const first = data.preceding;
        assert.equal(first, data.preceding);
        data.previous = { total: 2, dice: "1d4", die: { count: 1, size: 4 } };
        const next = data.preceding;
        assert.notEqual(next, first);
        assert.equal(next.total, 12);
        assert.equal(next.count, 2);
        assert.equal(next[0].damageType[0], "slashing");
        assert.equal(next[1].damageType[0], "fire");
        assert.equal(next.last, next.instances[1]);
        assert.equal(first.count, 1);
        throw new Error("roll failure");
    }, [{ data: {} }]), /roll failure/);
    assert.equal("preceding" in proxy, false);
    assert.equal(proxy.preceding.count, 0);
});

