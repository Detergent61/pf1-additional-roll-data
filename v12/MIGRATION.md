# PF1 v12 / Foundry v14 migration

## Scope and source review

Reviewed before implementation on 18 December 2026:

- [PF1 12.0 release notes](https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/releases/v12.0), including the API changes, and the installed 12.0 system manifest/changelog.
- The installed PF1 12.0 source map: action models, actor/item/message roll-data generation, damage rolls, change sources, internal hook dispatch and token occupied cells.
- [Foundry v14 API](https://foundryvtt.com/api/v14/), especially [TokenDocument](https://foundryvtt.com/api/v14/classes/foundry.documents.TokenDocument.html) and [BaseGrid](https://foundryvtt.com/api/v14/classes/foundry.grid.BaseGrid.html), plus the installed 14.371 grid, token and actor source.
- Foundry [14.355](https://foundryvtt.com/releases/14.355), [14.358](https://foundryvtt.com/releases/14.358) and [14.371](https://foundryvtt.com/releases/14.371) release notes for v14 API changes and current stable requirements.

PF1 12.0 requires Foundry 14.370 or newer within generation 14. The new manifest adopts that minimum and limits PF1 compatibility to generation 12. Both builds retain `pf1-additional-roll-data` as the module ID. The PF1 v11 runtime and source manifest remain unchanged; the build writes capped compatibility into the legacy distribution manifest.

## Runtime changes

| PF1 v11 integration | PF1 v12 integration |
| --- | --- |
| `pf1.components.ItemAction.prototype.rollDamage` | `pf1.models.components.Action.prototype.rollDamage` |
| `pf1GetRollData(document, rollData)` | `pf1.rollData(document, rollData)` |
| `pf1PreDamageRoll(action, rollData, parts, changes)` | `pf1.action.damage.configure(action, options, {rollData, parts, changes})` |

PF1's damage loop still assigns `rollData.previous` after evaluating each damage part. The module retains its scoped roll-data proxy and original PF1 damage method, including libWrapper support when installed. PF1's DamageRoll class remains in place. Ordinary formulas retain the fast path without proxy creation or an extra roll-data request.

Damage history now correctly associates records with evaluated parts when PF1 skips literal zero/empty parts. Normal, critical and noncritical categories retain PF1's own handling. Damage history covers the current damage-roll evaluation only, and includes each earlier dependent part.

V14 occupied cells include elevation and grid offsets, and return an empty array on gridless scenes. V12 explicitly takes cell-center x/y coordinates for horizontal measurement, retaining the original module's horizontal range meaning. Gridless scenes fall back to token centers. Distance keys include level, depth, shape, grid size and diagonal rules. Wall, region, region-behavior and scene edits invalidate distances because V14 occupied cells can depend on walls/surfaces. Source-token lookup rejects stale/off-scene tokens, considers other rendered dependent tokens and prefers the viewed level. Scene teardown and token creation/deletion clear relevant cached state.

HP snapshots refresh on each roll-data request and reuse the frozen snapshot when values are unchanged. This captures derived changes without relying on an explicit HP document update. Synthetic tokens are matched by actor/token identity, including when multiple tokens share a base actor ID.

PF1 v12 also changes skills, spellcasting, action storage, actor/item models, sheets, templates and many other APIs. This module does not persist those structures or patch those interfaces, so no world-data migration is introduced.

## Validation

Automated checks cover lazy distance getters, cache bounds/invalidation, direct/libWrapper integration, new hooks, initial selection, teardown, derived HP and synthetic actor identity. Reference tests execute the unmodified PF1 12.0 damage method and actor roll-data method extracted from its installed source map. Damage evaluation uses deterministic dice/arithmetic stubs; those tests cover typed and cumulative totals, native base/previous references, critical/noncritical parts, conditionals, extra parts, skipped parts, repeated calls and parallel rolls with separate data.

Distance reference tests execute PF1's unmodified occupied-cell method with Foundry 14.371's actual SquareGrid, HexagonalGrid and GridlessGrid implementations, including alternating diagonal movement, large tokens and gridless fallback. Document/canvas rendering is outside this harness.

Complete-world validation remains outstanding. The `alpha` version marks that limit. Before using the new build in a game:

1. Load it in a separate Foundry v14/PF1 v12 test world and confirm the module starts without compatibility/deprecation errors.
2. Target/control tokens and check HP references after damage, temporary HP, buffs and linked/unlinked actor changes.
3. Check distances after moving/resizing tokens, switching scene levels and editing walls/surfaces; test square, hex and gridless scenes.
4. Roll an action with ordinary damage and `@preceding.total / 2`, including a critical, a full attack, conditionals and the damage automation modules used by the world.
5. Switch scenes, delete the selected/targeted token and reload; confirm missing references return zero.

No live Foundry world, installed module, or world data was modified during this update.
