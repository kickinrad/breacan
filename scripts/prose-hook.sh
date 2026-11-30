#!/bin/sh
# SPDX-FileCopyrightText: 2026 William Tierney
#
# SPDX-License-Identifier: Apache-2.0

# The pre-commit prose step: `prose-hook.sh FILE...` checks each Markdown file with `prose check`, and
# `prose-hook.sh --studio` checks studio's rendered text (scripts/studio-prose.mjs). Either fails on a prose error.
# Warnings print and pass. With no prose tool on the machine, as on CI and for most contributors, it prints one line
# and passes.
if ! command -v prose >/dev/null 2>&1; then
  echo "prose-hook: skipped, the prose tool is not installed"
  exit 0
fi
if [ "$1" = "--studio" ]; then
  exec bun "$(dirname "$0")/studio-prose.mjs"
fi
status=0
for file in "$@"; do
  prose check "$file" || status=1
done
exit $status
