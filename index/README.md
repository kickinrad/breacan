# The addon index

This folder holds one YAML file per addon, added by pull request.

## Install

There is nothing to install. `breacan add` lists the index offline, from a copy the core bundles.

## Usage

Name each file for the package: drop the `@`, and turn `/` into `__` (`@breacan/image` is `breacan__image.yaml`).

| Field | Rule |
| --- | --- |
| `name` | The npm package. Official: `@breacan/<name>`. Others: `breacan-<name>` or `@author/breacan-<name>`. |
| `type` | `official`, `verified`, `community` or `paid`. Only `official` may use the `@breacan` scope. |
| `description` | One line, 120 characters or fewer. |
| `repository` | An `https://` URL. |
| `parts` | The parts it provides, each `input:<name>`, `base:<name>`, `output:<name>` or `command:<name>`. `[]` for an addon with none yet. |

`mise run index` checks every entry, and that `packages/core/src/addon-index.json`, the copy `breacan add` lists offline, matches. `mise run index -- --write` rewrites that copy.

## Contributing

Add a file for your addon in a pull request. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../LICENSE).
