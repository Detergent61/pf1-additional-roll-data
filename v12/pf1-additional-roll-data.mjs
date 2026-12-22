// PF1 Additional Roll Data — PF1 v12 / Foundry v14
// Provides @target.*, @selected.*, and @preceding.* roll data.

const MODULE_ID = "pf1-additional-roll-data";
const MOVEMENT_KEYS = ["x", "y", "elevation", "width", "height", "depth", "shape", "level"];
const DEFAULT_HP = Object.freeze({
    value: 0,
    max: 0,
    offset: 0,
    temp: 0,
    nonlethal: 0
});
const MAX_CACHE_ENTRIES = 100;
const DAMAGE_HISTORY_KEY = "preceding";
const DAMAGE_HISTORY_TOKEN_PATTERN = /@preceding(?:\.|\b)/;
const WRAPPED_METHOD = Symbol.for(`${MODULE_ID}.wrapped`);
const ZERO_DISTANCE_DESCRIPTOR = Object.freeze({
    configurable: true,
    enumerable: true,
    writable: true,
    value: 0
});
const TARGET_DISTANCE_DESCRIPTOR = Object.freeze({
    configurable: true,
    enumerable: true,
    get() {
        return PF1AdditionalRollData.resolveLazyTargetDistance(this);
    }
});
const SELECTED_DISTANCE_DESCRIPTOR = Object.freeze({
    configurable: true,
    enumerable: true,
    get() {
        return PF1AdditionalRollData.resolveLazySelectedDistance(this);
    }
});

const PF1AdditionalRollData = {
    currentTarget: null,
    currentSelected: null,
    targetHP: DEFAULT_HP,
    selectedHP: DEFAULT_HP,
    distanceUnits: "",
    distanceCache: new Map(),
    sourceTokenCache: new Map(),
    targetDistanceDocuments: new WeakMap(),
    selectedDistanceDocuments: new WeakMap(),
    damageContextsByRollData: new WeakMap(),
    damageRollDataProxies: new WeakMap(),
    damageProxyTargets: new WeakMap(),
    libWrapperRegistrations: new Set(),

    getRollData(document, rollData) {
        // Derived HP can change through items and effects without an explicit HP update.
        PF1AdditionalRollData.updateTargetSnapshot();
        PF1AdditionalRollData.updateSelectedSnapshot();
        rollData.target ??= {};
        rollData.target.hp = PF1AdditionalRollData.targetHP;
        PF1AdditionalRollData.setLazyTargetDistance(rollData.target, document);
        rollData.target.distanceUnits = PF1AdditionalRollData.distanceUnits;

        rollData.selected ??= {};
        rollData.selected.hp = PF1AdditionalRollData.selectedHP;
        PF1AdditionalRollData.setLazySelectedDistance(rollData.selected, document);
        rollData.selected.distanceUnits = PF1AdditionalRollData.distanceUnits;
    },

    setLazyTargetDistance(targetData, document) {
        const descriptor = Object.getOwnPropertyDescriptor(targetData, "distance");
        if (!PF1AdditionalRollData.currentTarget || !canvas?.ready) {
            PF1AdditionalRollData.targetDistanceDocuments.delete(targetData);
            if (!descriptor || descriptor.writable || descriptor.set) {
                targetData.distance = 0;
            } else if (descriptor.configurable) {
                Object.defineProperty(targetData, "distance", ZERO_DISTANCE_DESCRIPTOR);
            }
            return;
        }

        if (descriptor && !descriptor.configurable) {
            PF1AdditionalRollData.targetDistanceDocuments.delete(targetData);
            if (descriptor.writable || descriptor.set) {
                targetData.distance = PF1AdditionalRollData.getTargetDistance(document);
            }
            return;
        }

        PF1AdditionalRollData.targetDistanceDocuments.set(targetData, document);
        if (descriptor?.get !== TARGET_DISTANCE_DESCRIPTOR.get) {
            Object.defineProperty(targetData, "distance", TARGET_DISTANCE_DESCRIPTOR);
        }
    },

    resolveLazyTargetDistance(targetData) {
        const document = PF1AdditionalRollData.targetDistanceDocuments.get(targetData);
        PF1AdditionalRollData.targetDistanceDocuments.delete(targetData);

        const distance = PF1AdditionalRollData.getTargetDistance(document);
        Object.defineProperty(targetData, "distance", {
            configurable: true,
            enumerable: true,
            writable: true,
            value: distance
        });
        return distance;
    },

    setLazySelectedDistance(selectedData, document) {
        const descriptor = Object.getOwnPropertyDescriptor(selectedData, "distance");
        if (!PF1AdditionalRollData.currentSelected || !canvas?.ready) {
            PF1AdditionalRollData.selectedDistanceDocuments.delete(selectedData);
            if (!descriptor || descriptor.writable || descriptor.set) {
                selectedData.distance = 0;
            } else if (descriptor.configurable) {
                Object.defineProperty(selectedData, "distance", ZERO_DISTANCE_DESCRIPTOR);
            }
            return;
        }

        if (descriptor && !descriptor.configurable) {
            PF1AdditionalRollData.selectedDistanceDocuments.delete(selectedData);
            if (descriptor.writable || descriptor.set) {
                selectedData.distance = PF1AdditionalRollData.getSelectedDistance(document);
            }
            return;
        }

        PF1AdditionalRollData.selectedDistanceDocuments.set(selectedData, document);
        if (descriptor?.get !== SELECTED_DISTANCE_DESCRIPTOR.get) {
            Object.defineProperty(selectedData, "distance", SELECTED_DISTANCE_DESCRIPTOR);
        }
    },

    resolveLazySelectedDistance(selectedData) {
        const document = PF1AdditionalRollData.selectedDistanceDocuments.get(selectedData);
        PF1AdditionalRollData.selectedDistanceDocuments.delete(selectedData);

        const distance = PF1AdditionalRollData.getSelectedDistance(document);
        Object.defineProperty(selectedData, "distance", {
            configurable: true,
            enumerable: true,
            writable: true,
            value: distance
        });
        return distance;
    },

    getTargetDistance(document) {
        const target = PF1AdditionalRollData.currentTarget;
        if (!canvas?.ready || !target) return 0;

        const source = PF1AdditionalRollData.getSourceToken(document);
        if (!source) return 0;

        const cacheKey = PF1AdditionalRollData.getDistanceCacheKey(source, target);
        if (PF1AdditionalRollData.distanceCache.has(cacheKey)) {
            return PF1AdditionalRollData.distanceCache.get(cacheKey);
        }

        const value = PF1AdditionalRollData.measureTokenDistance(source, target);
        PF1AdditionalRollData.setCacheEntry(PF1AdditionalRollData.distanceCache, cacheKey, value);
        return value;
    },

    getSelectedDistance(document) {
        const selected = PF1AdditionalRollData.currentSelected;
        if (!canvas?.ready || !selected) return 0;

        const source = PF1AdditionalRollData.getSourceToken(document);
        if (!source) return 0;

        const cacheKey = PF1AdditionalRollData.getDistanceCacheKey(source, selected);
        if (PF1AdditionalRollData.distanceCache.has(cacheKey)) {
            return PF1AdditionalRollData.distanceCache.get(cacheKey);
        }

        const value = PF1AdditionalRollData.measureTokenDistance(source, selected);
        PF1AdditionalRollData.setCacheEntry(PF1AdditionalRollData.distanceCache, cacheKey, value);
        return value;
    },

    getSourceToken(document) {
        const actor = PF1AdditionalRollData.getDocumentActor(document);
        if (!actor || !canvas?.tokens) return null;

        const cacheKey = PF1AdditionalRollData.getSourceTokenCacheKey(actor);
        const cached = PF1AdditionalRollData.sourceTokenCache.get(cacheKey);
        if (PF1AdditionalRollData.isUsableSourceToken(cached, actor)) return cached;

        const source = PF1AdditionalRollData.resolveSourceToken(actor);
        if (source) PF1AdditionalRollData.setCacheEntry(PF1AdditionalRollData.sourceTokenCache, cacheKey, source);
        return source;
    },

    resolveSourceToken(actor) {
        const controlled = canvas.tokens.controlled.find((token) => PF1AdditionalRollData.isTokenForActor(token, actor));
        if (controlled) return controlled;

        const actorToken = actor.token?.object ?? actor.token;
        if (PF1AdditionalRollData.isUsableSourceToken(actorToken, actor)) return actorToken;

        const scene = canvas.scene ?? game.scenes?.viewed;
        const tokenDocuments = scene ? actor.getDependentTokens?.({ scenes: [scene] }) : actor.getDependentTokens?.();
        const tokens = (tokenDocuments ?? []).map((token) => token.object)
            .filter((token) => PF1AdditionalRollData.isUsableSourceToken(token, actor));
        return tokens.find((token) => token.document.level === canvas.level?.id) ?? tokens[0] ?? null;
    },

    getDocumentActor(document) {
        if (document?.documentName === "Actor") return document;
        return document?.actor ?? document?.item?.actor ?? null;
    },

    getUserSourceToken() {
        return canvas.tokens?.controlled[0] ?? PF1AdditionalRollData.getSourceToken(game.user.character);
    },

    isTokenForActor(token, actor) {
        if (!token || !actor) return false;
        if (token.actor === actor || token.document?.actor === actor) return true;
        if (actor.token && token.document?.uuid === actor.token.uuid) return true;
        return !actor.isToken && token.actor?.id === actor.id;
    },

    isUsableSourceToken(token, actor) {
        if (!PF1AdditionalRollData.isTokenForActor(token, actor)) return false;
        const tokenDocument = token.document ?? token;
        if (!tokenDocument) return false;
        if (tokenDocument.object && tokenDocument.object !== token) return false;

        const scene = canvas.scene ?? game.scenes?.viewed;
        if (!scene || tokenDocument.parent !== scene) return false;
        return scene.tokens?.get(tokenDocument.id) === tokenDocument;
    },

    measureTokenDistance(source, target) {
        const sourceCells = PF1AdditionalRollData.getTokenCells(source);
        const targetCells = PF1AdditionalRollData.getTokenCells(target);

        let distance = null;
        for (const sourceCell of sourceCells) {
            for (const targetCell of targetCells) {
                const measured = canvas.grid.measurePath([sourceCell, targetCell])?.distance;
                if (!Number.isFinite(measured)) continue;

                distance = distance === null ? measured : Math.min(distance, measured);
                if (distance === 0) return 0;
            }
        }

        return distance ?? 0;
    },

    getTokenCells(token) {
        if (typeof token?.getOccupiedCells === "function") {
            const cells = token.getOccupiedCells({ center: true });
            // Preserve horizontal range measurement. V14 cells also include k/elevation.
            if (cells.length) return cells.map(({ x, y }) => ({ x, y }));
        }
        // V14 returns no occupied grid spaces on gridless scenes.
        if (token?.center) return [{ x: token.center.x, y: token.center.y }];
        return [];
    },

    getDistanceCacheKey(source, target) {
        const sourceDocument = source.document ?? source;
        const targetDocument = target.document ?? target;

        return [
            canvas.scene?.id,
            canvas.level?.id,
            canvas.grid?.type,
            canvas.grid?.distance,
            canvas.grid?.size,
            canvas.grid?.diagonals,
            sourceDocument.uuid,
            sourceDocument.x,
            sourceDocument.y,
            sourceDocument.elevation,
            sourceDocument.width,
            sourceDocument.height,
            sourceDocument.depth,
            sourceDocument.shape,
            sourceDocument.level,
            targetDocument.uuid,
            targetDocument.x,
            targetDocument.y,
            targetDocument.elevation,
            targetDocument.width,
            targetDocument.height,
            targetDocument.depth,
            targetDocument.shape,
            targetDocument.level
        ].join("|");
    },

    getSourceTokenCacheKey(actor) {
        return [canvas.scene?.id, canvas.level?.id, actor.uuid ?? actor.id, actor.token?.uuid ?? ""].join("|");
    },

    getFirstTarget() {
        return game.user.targets.first?.() ?? Array.from(game.user.targets)[0] ?? null;
    },

    getFirstSelected() {
        return canvas.tokens?.controlled[0] ?? null;
    },

    setCurrentTarget(target) {
        PF1AdditionalRollData.currentTarget = target ?? null;
        PF1AdditionalRollData.updateTargetSnapshot();
        PF1AdditionalRollData.clearDistanceCache();
    },

    setCurrentSelected(selected) {
        PF1AdditionalRollData.currentSelected = selected ?? null;
        PF1AdditionalRollData.updateSelectedSnapshot();
        PF1AdditionalRollData.clearDistanceCache();
    },

    updateTargetSnapshot() {
        const hp = PF1AdditionalRollData.currentTarget?.actor?.system?.attributes?.hp ?? DEFAULT_HP;
        PF1AdditionalRollData.targetHP = PF1AdditionalRollData.snapshotHP(hp, PF1AdditionalRollData.targetHP);
        PF1AdditionalRollData.distanceUnits = canvas?.scene?.grid?.units ?? canvas?.dimensions?.distanceUnits ?? "";
    },

    updateSelectedSnapshot() {
        const hp = PF1AdditionalRollData.currentSelected?.actor?.system?.attributes?.hp ?? DEFAULT_HP;
        PF1AdditionalRollData.selectedHP = PF1AdditionalRollData.snapshotHP(hp, PF1AdditionalRollData.selectedHP);
        PF1AdditionalRollData.distanceUnits = canvas?.scene?.grid?.units ?? canvas?.dimensions?.distanceUnits ?? "";
    },

    snapshotHP(hp, previous) {
        const keys = Object.keys(DEFAULT_HP);
        if (keys.every((key) => previous[key] === (hp[key] ?? 0))) return previous;
        return Object.freeze({
            value: hp.value ?? 0,
            max: hp.max ?? 0,
            offset: hp.offset ?? 0,
            temp: hp.temp ?? 0,
            nonlethal: hp.nonlethal ?? 0
        });
    },

    setCacheEntry(cache, key, value) {
        if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) cache.delete(cache.keys().next().value);
        cache.set(key, value);
    },

    clearDistanceCache() {
        PF1AdditionalRollData.distanceCache.clear();
    },

    clearSourceTokenCache() {
        PF1AdditionalRollData.sourceTokenCache.clear();
    },

    hasMovementChange(changes) {
        return MOVEMENT_KEYS.some((key) => foundry.utils.hasProperty(changes, key));
    },

    hasHPChange(changes) {
        if (foundry.utils.hasProperty(changes, "system.attributes.hp")) return true;
        return Object.keys(changes).some((key) => key.startsWith("system.attributes.hp."));
    },

    onTargetToken(user) {
        if (user !== game.user) return;
        PF1AdditionalRollData.setCurrentTarget(PF1AdditionalRollData.getFirstTarget());
    },

    onControlToken() {
        PF1AdditionalRollData.clearSourceTokenCache();
        PF1AdditionalRollData.setCurrentSelected(PF1AdditionalRollData.getFirstSelected());
    },

    onUpdateActor(actor, changes) {
        if (!PF1AdditionalRollData.hasHPChange(changes)) return;

        if (PF1AdditionalRollData.isTokenForActor(PF1AdditionalRollData.currentTarget, actor)) {
            PF1AdditionalRollData.updateTargetSnapshot();
        }

        if (PF1AdditionalRollData.isTokenForActor(PF1AdditionalRollData.currentSelected, actor)) {
            PF1AdditionalRollData.updateSelectedSnapshot();
        }
    },

    onUpdateToken(tokenDocument, changes) {
        if (!PF1AdditionalRollData.distanceCache.size || !PF1AdditionalRollData.hasMovementChange(changes)) return;

        const tokenUuid = tokenDocument.uuid;
        const targetUuid = PF1AdditionalRollData.currentTarget?.document?.uuid;
        const selectedUuid = PF1AdditionalRollData.currentSelected?.document?.uuid;

        if (tokenUuid === targetUuid || tokenUuid === selectedUuid) {
            PF1AdditionalRollData.clearDistanceCache();
            return;
        }

        const source = PF1AdditionalRollData.getUserSourceToken();
        if (tokenUuid === source?.document?.uuid) PF1AdditionalRollData.clearDistanceCache();
    },

    onCanvasReady() {
        PF1AdditionalRollData.clearSourceTokenCache();
        PF1AdditionalRollData.setCurrentTarget(PF1AdditionalRollData.getFirstTarget());
        PF1AdditionalRollData.setCurrentSelected(PF1AdditionalRollData.getFirstSelected());
    },

    onCanvasTearDown() {
        PF1AdditionalRollData.clearSourceTokenCache();
        PF1AdditionalRollData.setCurrentTarget(null);
        PF1AdditionalRollData.setCurrentSelected(null);
    },

    onTokenLifecycle() {
        PF1AdditionalRollData.clearSourceTokenCache();
        PF1AdditionalRollData.clearDistanceCache();
        PF1AdditionalRollData.setCurrentTarget(PF1AdditionalRollData.getFirstTarget());
        PF1AdditionalRollData.setCurrentSelected(PF1AdditionalRollData.getFirstSelected());
    },

    installDamageHistoryTracking() {
        const actionPrototype = globalThis.pf1?.models?.components?.Action?.prototype;

        // Keep damage automation modules in the same wrapper chain; do not replace PF1e's DamageRoll class.
        const wrappedRollDamage = PF1AdditionalRollData.installWrapper({
            path: "pf1.models.components.Action.prototype.rollDamage",
            target: actionPrototype,
            method: "rollDamage",
            wrapper: PF1AdditionalRollData.rollDamageWithHistory
        });

        if (!wrappedRollDamage) {
            console.warn(`${MODULE_ID} | Damage history tracking was only partially installed.`, {
                wrappedRollDamage
            });
        }
    },

    installWrapper({ path, target, method, wrapper }) {
        if (globalThis.libWrapper?.register && path) {
            if (PF1AdditionalRollData.libWrapperRegistrations.has(path)) return true;

            try {
                globalThis.libWrapper.register(
                    MODULE_ID,
                    path,
                    function (wrapped, ...args) {
                        return wrapper.call(this, wrapped, args);
                    },
                    globalThis.libWrapper.WRAPPER ?? "WRAPPER"
                );
                PF1AdditionalRollData.libWrapperRegistrations.add(path);
                return true;
            } catch (error) {
                console.warn(`${MODULE_ID} | libWrapper could not wrap ${path}; falling back to a direct wrapper.`, error);
            }
        }

        return PF1AdditionalRollData.wrapMethod(target, method, wrapper);
    },

    wrapMethod(target, method, wrapper) {
        const original = target?.[method];
        if (typeof original !== "function") return false;
        if (original[WRAPPED_METHOD]) return true;

        const wrapped = function (...args) {
            return wrapper.call(this, original, args);
        };
        wrapped[WRAPPED_METHOD] = true;
        target[method] = wrapped;
        return true;
    },

    async rollDamageWithHistory(wrapped, args) {
        const originalOptions = args[0] && typeof args[0] === "object" ? args[0] : {};
        if (!PF1AdditionalRollData.damageRollUsesHistory(this, originalOptions)) {
            return wrapped.apply(this, args);
        }

        const rollData = PF1AdditionalRollData.getRollDamageDataArg(args) ?? this.getRollData?.();
        if (!rollData || typeof rollData !== "object") return wrapped.apply(this, args);

        const proxiedRollData = PF1AdditionalRollData.proxyDamageRollData(rollData);
        const options = { ...originalOptions, data: proxiedRollData };
        const nextArgs = [options, ...args.slice(1)];
        const context = PF1AdditionalRollData.startDamageContext(proxiedRollData, { reset: true });
        context.historyRequested = true;
        context.extraParts = Array.isArray(options.extraParts) ? options.extraParts : [];

        try {
            return await wrapped.apply(this, nextArgs);
        } finally {
            context.parts = null;
            context.extraParts = [];
            context.records.clear();
            context.historySnapshot = null;
            context.nextRecordIndex = 0;
            context.historyRequested = false;
            context.historyActive = false;
        }
    },

    getRollDamageDataArg(args) {
        const options = args[0];
        if (!options || typeof options !== "object") return null;
        return options.data ?? null;
    },

    proxyDamageRollData(rollData) {
        if (!rollData || typeof rollData !== "object") return rollData;
        if (PF1AdditionalRollData.damageProxyTargets.has(rollData)) return rollData;

        const existingProxy = PF1AdditionalRollData.damageRollDataProxies.get(rollData);
        if (existingProxy) return existingProxy;

        let proxy = null;
        proxy = new Proxy(rollData, {
            get(target, property, receiver) {
                if (property === DAMAGE_HISTORY_KEY) {
                    return PF1AdditionalRollData.getCurrentDamageHistory(proxy);
                }
                return Reflect.get(target, property, receiver);
            },
            set(target, property, value) {
                const result = Reflect.set(target, property, value);
                if (property === "previous") PF1AdditionalRollData.recordPreviousDamage(proxy, value);
                return result;
            },
            has(target, property) {
                if (property === DAMAGE_HISTORY_KEY) {
                    return Boolean(PF1AdditionalRollData.getDamageContextForRollData(proxy)?.historyActive);
                }
                return Reflect.has(target, property);
            },
            getOwnPropertyDescriptor(target, property) {
                if (property === DAMAGE_HISTORY_KEY) {
                    return {
                        configurable: true,
                        enumerable: true,
                        value: PF1AdditionalRollData.getCurrentDamageHistory(proxy)
                    };
                }
                return Reflect.getOwnPropertyDescriptor(target, property);
            },
            ownKeys(target) {
                const keys = Reflect.ownKeys(target);
                const context = PF1AdditionalRollData.getDamageContextForRollData(proxy);
                if (context?.historyActive && !keys.includes(DAMAGE_HISTORY_KEY)) keys.push(DAMAGE_HISTORY_KEY);
                return keys;
            }
        });

        PF1AdditionalRollData.damageRollDataProxies.set(rollData, proxy);
        PF1AdditionalRollData.damageProxyTargets.set(proxy, rollData);
        return proxy;
    },

    createDamageContext(rollData = null) {
        return {
            rollData,
            records: new Map(),
            parts: null,
            extraParts: [],
            nextRecordIndex: 0,
            historySnapshot: null,
            historyRequested: false,
            historyActive: false
        };
    },

    startDamageContext(rollData, { reset = false } = {}) {
        if (!rollData || typeof rollData !== "object") return PF1AdditionalRollData.createDamageContext();

        let context = PF1AdditionalRollData.damageContextsByRollData.get(rollData);
        if (!context || reset) {
            context = PF1AdditionalRollData.createDamageContext(rollData);
            PF1AdditionalRollData.damageContextsByRollData.set(rollData, context);

            const target = PF1AdditionalRollData.damageProxyTargets.get(rollData);
            if (target) PF1AdditionalRollData.damageContextsByRollData.set(target, context);
        }

        return context;
    },

    getDamageContextForRollData(rollData) {
        if (!rollData || typeof rollData !== "object") return null;

        const storedContext = PF1AdditionalRollData.damageContextsByRollData.get(rollData);
        if (storedContext) return storedContext;

        const target = PF1AdditionalRollData.damageProxyTargets.get(rollData);
        return target ? PF1AdditionalRollData.damageContextsByRollData.get(target) ?? null : null;
    },

    getCurrentDamageHistory(rollData) {
        const context = PF1AdditionalRollData.getDamageContextForRollData(rollData);
        if (!context) return PF1AdditionalRollData.createDamageHistory([]);
        // Records are inserted in PF1e's evaluation order by recordPreviousDamage.
        context.historySnapshot ??= PF1AdditionalRollData.createDamageHistory(
            [...context.records.values()]
        );
        return context.historySnapshot;
    },

    recordPreviousDamage(rollData, previous) {
        const context = PF1AdditionalRollData.getDamageContextForRollData(rollData);
        if (!context?.historyActive) return;

        let index = context.nextRecordIndex++;
        let part = context.parts?.[index] ?? null;
        // PF1 skips literal zero/empty parts without assigning @previous. Match its
        // evaluation loop so subsequent records retain their correct type and formula.
        while (part) {
            const extra = index === 0 ? [...part.extra, ...context.extraParts] : [];
            if ([part.base, ...extra].join(" + ") != 0) break;
            index = context.nextRecordIndex++;
            part = context.parts[index] ?? null;
        }
        context.records.set(index, PF1AdditionalRollData.createDamageRecordFromPrevious(previous, part, index, context));
        context.historySnapshot = null;
    },

    createDamageRecordFromPrevious(previous, part = null, index = null, context = null) {
        const damageType = part?.damageType;
        const extraParts = index === 0
            ? [...(part?.extra ?? []), ...(context?.extraParts ?? [])]
            : [];
        const formulaParts = [part?.base, ...extraParts].filter((formulaPart) => {
            return String(formulaPart ?? "").trim() !== "";
        });

        return {
            index: typeof index === "number" ? index : null,
            total: Number.isFinite(previous?.total) ? previous.total : 0,
            dice: previous?.dice,
            die: {
                size: previous?.die?.size,
                count: previous?.die?.count
            },
            formula: formulaParts.length ? formulaParts.join(" + ") : "0",
            type: part?.type ?? "",
            damageType: damageType instanceof Set ? [...damageType] : Array.isArray(damageType) ? [...damageType] : []
        };
    },

    createDamageHistory(records) {
        const instances = new Array(records.length);
        const dice = [];
        let total = 0;
        let dieCount = 0;
        let dieSize = 0;
        let hasDieSize = false;
        let mixedDieSizes = false;

        for (let index = 0; index < records.length; index += 1) {
            const record = PF1AdditionalRollData.cloneDamageRecord(records[index]);
            instances[index] = record;

            total += Number(record.total) || 0;
            if (record.dice) dice.push(record.dice);

            const count = record.die?.count;
            if (Number.isFinite(count)) dieCount += count;

            const size = record.die?.size;
            if (!Number.isFinite(size)) continue;
            if (!hasDieSize) {
                hasDieSize = true;
                dieSize = size;
            } else if (dieSize !== size) {
                mixedDieSizes = true;
            }
        }

        const history = {
            total,
            dice: dice.length ? dice.join(" + ") : "0",
            die: {
                count: dieCount,
                size: hasDieSize && !mixedDieSizes ? dieSize : 0
            },
            count: instances.length,
            first: instances[0] ?? PF1AdditionalRollData.createEmptyDamageRecord(),
            last: instances[instances.length - 1] ?? PF1AdditionalRollData.createEmptyDamageRecord(),
            instances
        };

        for (const [index, record] of instances.entries()) {
            history[index] = record;
        }

        return history;
    },

    cloneDamageRecord(record) {
        return {
            index: record.index,
            total: record.total,
            dice: record.dice,
            die: {
                size: record.die?.size,
                count: record.die?.count
            },
            formula: record.formula,
            type: record.type,
            damageType: Array.isArray(record.damageType) ? [...record.damageType] : []
        };
    },

    createEmptyDamageRecord() {
        return {
            index: null,
            total: 0,
            dice: "0",
            die: { size: 0, count: 0 },
            formula: "0",
            type: "",
            damageType: []
        };
    },

    usesDamageHistoryFormula(formula) {
        return typeof formula === "string"
            && formula.includes("@preceding")
            && DAMAGE_HISTORY_TOKEN_PATTERN.test(formula);
    },

    damageRollUsesHistory(action, options = {}) {
        return PF1AdditionalRollData.actionDamageUsesHistory(action, options)
            || PF1AdditionalRollData.formulasUseDamageHistory(options.extraParts)
            || PF1AdditionalRollData.conditionalPartsUseHistory(options.conditionalParts)
            || PF1AdditionalRollData.damageSourcesUseHistory(action?.damageSources);
    },

    actionDamageUsesHistory(action, options = {}) {
        const damage = action?.damage;
        if (!damage || typeof damage !== "object") return false;

        const damageKeys = options.critical === true
            ? ["parts", "critParts"]
            : ["parts", "nonCritParts"];
        return damageKeys.some((key) => {
            return PF1AdditionalRollData.damageEntriesUseHistory(damage[key]);
        });
    },

    damageEntriesUseHistory(entries) {
        return Array.isArray(entries) && entries.some((entry) => {
            return PF1AdditionalRollData.usesDamageHistoryFormula(entry?.formula)
                || PF1AdditionalRollData.usesDamageHistoryFormula(entry?.base);
        });
    },

    conditionalPartsUseHistory(conditionalParts) {
        if (!conditionalParts || typeof conditionalParts !== "object") return false;

        return Object.values(conditionalParts).some((parts) => {
            return Array.isArray(parts) && parts.some((part) => {
                const formula = Array.isArray(part) ? part[0] : part?.formula ?? part?.base;
                return PF1AdditionalRollData.usesDamageHistoryFormula(formula);
            });
        });
    },

    damageSourcesUseHistory(damageSources) {
        if (!Array.isArray(damageSources)) return false;

        return damageSources.some((source) => {
            return PF1AdditionalRollData.usesDamageHistoryFormula(source?.formula)
                || PF1AdditionalRollData.usesDamageHistoryFormula(source?.value);
        });
    },

    formulasUseDamageHistory(formulas) {
        return Array.isArray(formulas) && formulas.some(PF1AdditionalRollData.usesDamageHistoryFormula);
    },

    onConfigureDamage(_action, _options, { rollData, parts }) {
        const existingContext = PF1AdditionalRollData.getDamageContextForRollData(rollData);
        if (!existingContext) return;

        const partsUseHistory = PF1AdditionalRollData.damagePartsUseHistory(parts);
        if (!partsUseHistory && !existingContext?.historyRequested) return;

        const context = existingContext;
        const usesHistory = partsUseHistory || context.historyRequested;
        context.historyActive = usesHistory;
        context.parts = parts;
        context.nextRecordIndex = 0;

        if (partsUseHistory) PF1AdditionalRollData.movePrecedingDamagePartsLast(parts);
    },

    damagePartsUseHistory(parts) {
        return Array.isArray(parts) && parts.some(PF1AdditionalRollData.damagePartUsesHistory);
    },

    movePrecedingDamagePartsLast(parts) {
        if (!Array.isArray(parts) || parts.length < 2) return;

        let hasDelayedPart = false;
        const normalParts = [];
        const delayedParts = [];
        for (let index = 1; index < parts.length; index += 1) {
            const part = parts[index];
            if (PF1AdditionalRollData.damagePartUsesHistory(part)) {
                hasDelayedPart = true;
                delayedParts.push(part);
            } else {
                normalParts.push(part);
            }
        }
        if (!hasDelayedPart) return;

        parts.splice(1, parts.length - 1, ...normalParts, ...delayedParts);
    },

    damagePartUsesHistory(part) {
        if (PF1AdditionalRollData.usesDamageHistoryFormula(part?.base)) return true;
        return Array.isArray(part?.extra) && part.extra.some(PF1AdditionalRollData.usesDamageHistoryFormula);
    }
};

Hooks.once("ready", () => {
    PF1AdditionalRollData.installDamageHistoryTracking();

    Hooks.on("pf1.rollData", PF1AdditionalRollData.getRollData);
    Hooks.on("pf1.action.damage.configure", PF1AdditionalRollData.onConfigureDamage);
    Hooks.on("targetToken", PF1AdditionalRollData.onTargetToken);
    Hooks.on("controlToken", PF1AdditionalRollData.onControlToken);
    Hooks.on("updateActor", PF1AdditionalRollData.onUpdateActor);
    Hooks.on("updateToken", PF1AdditionalRollData.onUpdateToken);
    Hooks.on("canvasReady", PF1AdditionalRollData.onCanvasReady);
    Hooks.on("canvasTearDown", PF1AdditionalRollData.onCanvasTearDown);
    Hooks.on("createToken", PF1AdditionalRollData.onTokenLifecycle);
    Hooks.on("deleteToken", PF1AdditionalRollData.onTokenLifecycle);
    // Occupied grid cells in V14 also depend on walls and region surfaces.
    for (const documentName of ["Wall", "Region", "RegionBehavior", "Scene"]) {
        for (const event of ["create", "update", "delete"]) {
            Hooks.on(`${event}${documentName}`, PF1AdditionalRollData.clearDistanceCache);
        }
    }
    PF1AdditionalRollData.onCanvasReady();
});
