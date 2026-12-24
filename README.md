# PF1 Additional Roll Data

Adds the first targeted and first selected token’s hit points and distance to PF1 roll data under `@target` and `@selected`.

---

## Requirements

- Pathfinder 1e 12.x on Foundry VTT 14 for the current release.

---

## Target and Selected Token Data

Adds the first targeted and first selected token’s hit points and distance to PF1 roll data under `@target` and `@selected`.

---

## Preceding Damage

Adds `@preceding` data for earlier damage instances in the same damage roll, including totals, dice, count, and indexed instances. History resets for each roll.

---

> The following usage reference describes the PF1 v12 release. For PF1 v11, see the [earlier documentation](docs/previous-readme.md).

## Roll Data Reference

Use these paths in PF1 roll formulas. Target and selected values refer to the first targeted token and first controlled token, respectively. The selected token belongs to the user making the roll.

### Target and selected token

| Target | Selected | Value |
| --- | --- | --- |
| `@target.hp.value` | `@selected.hp.value` | Current hit points |
| `@target.hp.max` | `@selected.hp.max` | Maximum hit points |
| `@target.hp.offset` | `@selected.hp.offset` | PF1's hit point offset |
| `@target.hp.temp` | `@selected.hp.temp` | Temporary hit points |
| `@target.hp.nonlethal` | `@selected.hp.nonlethal` | Nonlethal damage |
| `@target.distance` | `@selected.distance` | Horizontal distance from the rolling actor's token, in scene grid units |

For example, `@target.hp.max / 10` uses one tenth of the targeted actor's maximum HP. `@selected.distance` can be used in a formula that depends on the distance to the selected token. On a gridded scene, distance is measured between the closest occupied cells; gridless scenes use token centres. For scripts, `target.distanceUnits` and `selected.distanceUnits` contain the scene's unit label. Missing token or source information gives zero for the corresponding HP or distance.

### Earlier damage in the same roll

`@preceding` describes the damage instances already evaluated in the current damage roll. It is intended for **additional damage parts**; the first damage part has no earlier history.

| Reference | Value |
| --- | --- |
| `@preceding.total` | Sum of all earlier damage instance totals |
| `@preceding.count` | Number of earlier damage instances |
| `@preceding.dice` | First-die expressions from earlier instances, joined with ` + `; `0` when empty |
| `@preceding.die.count` | Combined number of those first dice |
| `@preceding.die.size` | Common die size, or `0` if the sizes differ or no die exists |
| `@preceding.first.total` | Total of the first earlier instance |
| `@preceding.last.total` | Total of the most recent earlier instance |
| `@preceding.0.total` or `@preceding.instances.0.total` | Total of an indexed earlier instance; indexes begin at `0` |

Individual instances also expose `index`, `formula`, `type`, `damageType`, `dice` and `die`. For example, an additional acid damage part with `@preceding.total / 2` adds half the damage rolled in all preceding parts. The module places dependent additional parts after ordinary additional parts, preserving the order of dependent parts. Each dependent part sees the parts evaluated before it, including earlier dependent parts. History resets for each damage roll, including separate attacks and critical rolls. PF1's own `@base` and `@previous` remain available under their system rules.

The same instance fields are available through the first, last and indexed records—for example, `@preceding.last.die.count` or `@preceding.instances.0.formula`. Fields such as `formula`, `type` and `damageType` carry descriptive data; use a numeric field such as `total` or `die.count` where the receiving formula expects a number.

---

## Installation

- **PF1 v12:** version 2.0.1, source in [`v12/`](v12/).
- **PF1 v11:** version 1.3.2, source in the repository root.

To install through Foundry, open **Add-on Modules → Install Module** and paste the appropriate manifest URL:

- **PF1 v12 / Foundry 14:** `https://raw.githubusercontent.com/Detergent61/pf1-additional-roll-data/main/v12/module.json`
- **PF1 v11:** `https://raw.githubusercontent.com/Detergent61/pf1-additional-roll-data/main/dist/pf1-v11/module.json`

Enable the module and its required dependencies in the world. Foundry uses this manifest to check the corresponding release line for updates. Install only the distribution matching your PF1 and Foundry versions; the two lines use the same module ID. When moving to the other PF1 release line, install using its manifest URL.

Existing copies installed from an older ZIP may not have update metadata. To enable updates, install the appropriate manifest or replace the module once with the matching `-foundry.zip` from [Releases](../../releases). For manual installation, shut down Foundry and ensure the extracted files are in `Data/modules/pf1-additional-roll-data/` with `module.json` directly inside that folder.

For maintainers, see [Publishing Foundry releases](RELEASING.md) for the steps required when publishing a new version.

---

## Usage

Use the data paths in PF1 roll formulas. The [detailed reference](docs/previous-readme.md) lists the available fields, ordering, and missing-token behavior.

---

## License

No project-wide license is specified in this repository.

---

## Credits

Built on the Pathfinder 1e system’s roll-data and damage workflows.
