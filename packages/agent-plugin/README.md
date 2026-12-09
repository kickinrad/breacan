<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/agent-plugin

Retired. Each coding agent is its own addon now: [@breacan/claude](../claude/README.md), [@breacan/codex](../codex/README.md) and [@breacan/agy](../agy/README.md). This package has no parts. A config that lists it, or sets options under its name, fails and names the imports to write in its place.

## Upgrade

The old addon wrote Claude's manifest always, and Codex's and AGY's when `codex` or `agy` was `true`. In `breacan.config.ts`, replace

```ts
import agentPlugin from "@breacan/agent-plugin";
```

with the agents you want:

```ts
import claude from "@breacan/claude";
import codex from "@breacan/codex";
import agy from "@breacan/agy";
```

List them in `addons` in its place. Give each its options under its own name, such as `"@breacan/claude"`, with the same `path`, and leave out `codex` and `agy`. Then remove this package. See [Coding agents](../../docs/addons.md#coding-agents).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
