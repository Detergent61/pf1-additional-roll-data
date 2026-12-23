# PF1 Additional Roll Data

## Project versions

| System | Source | Version |
| --- | --- | --- |
| PF1 v11 | repository root | 1.3.2 |
| PF1 v12 | `v12/` | 2.0.0-alpha.1 |

The versioned distributions are in `dist/`. Pre-release versions are marked `alpha`.


Adds target HP, selected token HP, distances, and cumulative preceding damage to Pathfinder 1e roll formulas.

## Release lines

| Source | Module version | PF1 system | Foundry | Distribution |
| --- | --- | --- | --- | --- |
| Project root | 1.3.2 | 11.x | 13 | `dist/pf1-v11/` |
| `v12/` | 2.0.0-alpha.1 | 12.x | 14.370 through 14.x | `dist/pf1-v12/` |

The original root runtime and manifest are preserved. The build constrains the packaged v11 manifest to PF1 11.x and Foundry 13. The v12 source has its own manifest and runtime; the two builds share the module ID so existing world activation carries across upgrades. Install one version in a given Foundry user-data directory.

The v12 release is an alpha. Automated checks use PF1 12.0 and Foundry 14.371 source, with deterministic damage evaluation. A complete Foundry world playtest remains required.

## Roll data

| Reference | Value |
| --- | --- |
| `@target.hp.value`, `.max`, `.offset`, `.temp`, `.nonlethal` | HP of the first targeted token |
| `@selected.hp.value`, `.max`, `.offset`, `.temp`, `.nonlethal` | HP of the first controlled token |
| `@target.distance`, `@selected.distance` | Shortest horizontal occupied-cell distance from the rolling actor's token, in scene grid units; center distance on gridless scenes |
| `target.distanceUnits`, `selected.distanceUnits` | Scene grid unit label, for script access |
| `@preceding.total` | Sum of evaluated damage instances before the current instance |
| `@preceding.dice` | First-die expressions from preceding instances, joined with ` + `; `0` when empty |
| `@preceding.die.count`, `.size` | Sum of those first-die counts; common die size, or `0` when mixed/absent |
| `@preceding.count` | Number of preceding evaluated instances |
| `@preceding.first.total`, `@preceding.last.total` | First/last preceding instance total |
| `@preceding.0.total`, `@preceding.instances.0.total` | Indexed preceding instance total |

Instances also expose `index`, `formula`, `type`, `damageType`, `dice` and `die`. Missing target/selection/source token produces zero HP or distance as applicable. Selection is local to the rolling user. V12 reads current prepared HP when roll data is requested, including values derived from items and effects.

Damage parts containing `@preceding` are moved after ordinary additional damage parts, preserving their relative order and the first base part. Each dependent part sees all earlier evaluated parts, including earlier dependent parts. Use `@preceding` in additional damage parts; the first part has no preceding history. PF1's native `@base` and `@previous` remain available according to system rules. History resets for each damage roll, including each attack and each critical roll.

For example, put `@preceding.total / 2` in an additional typed damage part to add half the preceding damage total.

## Build and checks

Requires Node.js 24+ and PowerShell; no npm dependencies are needed.

```powershell
npm test
npm run check
npm run build
# Or build a single release line:
npm run build:v11
npm run build:v12
```

Each distribution contains a versioned ZIP and a standalone `module.json`. Archives have the module manifest and runtime at their root. No release hosting URLs are configured; remote manifest installation requires hosting these files and setting the manifest/download URLs.

V12 reference tests automatically use the default Windows PF1 and Foundry installation paths when available. Set `PF1_V12_ROOT` to a built PF1 v12 installation containing `pf1.mjs.map`, and `FOUNDRY_V14_ROOT` to Foundry's application directory containing `common/`, to test other installations. Reference tests skip when these sources are unavailable; explicit invalid paths fail. The existing v11 reference test optionally accepts `PF1_ACTION_SOURCE` for an unbundled v11 action source.

See [v12 migration notes](v12/MIGRATION.md) for sources, validation scope and manual checks.
