#!/usr/bin/env bash
# Builds the release download: tapeworks-<version>-web.zip, holding exactly what the arcade deploy
# ships (index.html, src/, assets/ and the engine files; see .github/workflows/test.yml) inside a
# top folder tapeworks-<version>-web/, plus LICENSE and a version.txt.
#   tools/build-release.sh <version> [out-dir]   (out-dir defaults to dist)
set -euo pipefail
version="${1:?usage: tools/build-release.sh <version> [out-dir]}"
out="${2:-dist}"
slug=tapeworks
name="$slug-$version-web"
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/$name/engine"
cp "$root/index.html" "$root/LICENSE" "$stage/$name/"
cp -R "$root/src" "$root/assets" "$stage/$name/"
for f in tangle-engine.js tangle-engine.wasm strata-kit.js strata-loader.js; do
  cp "$root/engine/$f" "$stage/$name/engine/"
done
printf '%s\n' "$version" > "$stage/$name/version.txt"
rm -f "$out/$name.zip"
(cd "$stage" && python3 -m zipfile -c "$out/$name.zip" "$name")
echo "$out/$name.zip"
