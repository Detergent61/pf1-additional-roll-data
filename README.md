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

## Installation

- **PF1 v12:** version 2.0.1, source in [`v12/`](v12/).
- **PF1 v11:** version 1.3.2, source in the repository root.

Download the appropriate ZIP from the repository’s [Releases](../../releases) page. Shut down Foundry and extract it. Place the extracted module folder in `Data/modules`; if the archive contains files at its root, place those files inside a `Data/modules/pf1-additional-roll-data` folder. Confirm that `Data/modules/pf1-additional-roll-data/module.json` exists. Enable the module and its required dependencies in the world. Install only the distribution matching your PF1 and Foundry versions; both release lines use the same module ID.

These repositories are private, so Foundry cannot use an unauthenticated GitHub release URL as an automatic installation or update manifest. Download the ZIP from GitHub when updating.

---

## Usage

Use the data paths in PF1 roll formulas. The [detailed reference](docs/previous-readme.md) lists the available fields, ordering, and missing-token behavior.

---

## License

No project-wide license is specified in this repository.

---

## Credits

Built on the Pathfinder 1e system’s roll-data and damage workflows.
