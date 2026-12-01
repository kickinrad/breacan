#!/usr/bin/env bash

# SPDX-FileCopyrightText: 2026 William Tierney
#
# SPDX-License-Identifier: Apache-2.0

# Packs every public package and uploads it to the rolling `preview` prerelease on GitHub, named without a version:
# `breacan.tgz`, `breacan-material.tgz` and so on. It packs the committed HEAD, extracted with fixed file modes, so a
# pack is byte-for-byte the same wherever it runs. An asset is replaced only when its package changed, and only that
# package's lockfile entry goes stale (docs/preview.md).
# Needs `gh` signed in with write access to the repo, or GH_TOKEN and GH_REPO in CI.
set -euo pipefail

tag=preview
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$(mktemp -d)"
trap 'rm -r "$out"' EXIT
commit="$(git -C "$root" rev-parse HEAD)"
# bun pm pack keeps each file's mode, which a checkout takes from the umask.
umask 022
mkdir "$out/tree"
git -C "$root" archive "$commit" packages | tar -x -C "$out/tree"

if ! gh release view "$tag" >/dev/null 2>&1; then
  gh release create "$tag" --prerelease --latest=false --target "$commit" --title "Preview" --notes "Created at $commit."
fi
current="$(gh release view "$tag" --json assets --jq '.assets[] | "\(.name) \(.digest)"')"

changed=()
for dir in "$out"/tree/packages/*/; do
  [ "$(jq -r '.private // false' "$dir/package.json")" = true ] && continue
  asset="$(jq -r '.name | ltrimstr("@") | sub("/"; "-")' "$dir/package.json").tgz"
  (cd "$dir" && bun pm pack --filename "$out/$asset" --quiet >/dev/null)
  digest="sha256:$(sha256sum "$out/$asset" | cut -d' ' -f1)"
  if grep -qxF "$asset $digest" <<<"$current"; then continue; fi
  changed+=("$out/$asset")
done

if [ ${#changed[@]} -eq 0 ]; then
  echo "preview: every asset already matches $commit"
  exit 0
fi
# --clobber deletes the old asset before it uploads the new one, so a failed upload would leave the URL with no file.
# Each asset is saved first, checked against its digest, and put back when the new one will not upload.
mkdir "$out/old"
replace() {
  local new="$1" name="${1##*/}" saved="$out/old/${1##*/}" was
  was="$(awk -v name="$name" '$1 == name { print $2 }' <<<"$current")"
  if [ -n "$was" ]; then
    gh release download "$tag" --pattern "$name" --output "$saved"
    [ "sha256:$(sha256sum "$saved" | cut -d' ' -f1)" = "$was" ] || { echo "preview: the saved $name does not match its digest; nothing replaced" >&2; return 1; }
  fi
  for wait in 5 15 45; do
    gh release upload "$tag" "$new" --clobber && return 0
    sleep "$wait"
  done
  if [ -n "$was" ]; then gh release upload "$tag" "$saved" --clobber && echo "preview: $name did not upload; put the old one back" >&2; fi
  return 1
}

for file in "${changed[@]}"; do replace "$file"; done
gh release edit "$tag" --notes "Every public package packed from main, last changed at $commit, for projects that install before npm has them. See docs/preview.md."
echo "preview: uploaded ${#changed[@]} from $commit:"
printf '  %s\n' "${changed[@]##*/}"
