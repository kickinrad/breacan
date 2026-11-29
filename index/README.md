# The addon index

One YAML file per addon, added by pull request. The file is named for the package: drop the `@`, and turn `/` into `__` (`@breacan/image` is `breacan__image.yaml`).

| Field | Rule |
| --- | --- |
| `name` | The npm package. Official: `@breacan/<name>`. Others: `breacan-<name>` or `@author/breacan-<name>`. |
| `type` | `official`, `verified`, `community` or `paid`. Only `official` may use the `@breacan` scope. |
| `description` | One line, 120 characters or fewer. |
| `repository` | An `https://` URL. |
| `parts` | The parts it provides, each `input:<name>`, `base:<name>`, `output:<name>` or `command:<name>`. `[]` for an addon with none yet. |

`mise run index` checks every entry, and that `packages/core/src/addon-index.json`, the copy `breacan add` lists offline, matches. `mise run index -- --write` rewrites that copy.
