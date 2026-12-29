#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
root="$(cd ../.. && pwd)"
ort="$root/node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64"
tmp=$(mktemp -d "${TMPDIR:-/tmp}"/ditty-ort.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT
bash fetch-ort.sh
node ../engine/build.mjs "$tmp/engine.js"
# Mirror the phone's resource tree. A developer's desktop-only guest
# singers must not appear in the iPhone preset list during this test.
mkdir -p "$tmp/backend/singers/diffsinger"
for item in assets instruments singers/diffsinger/voices; do
  ln -s "$root/backend/$item" "$tmp/backend/$item"
done
ln -s "$root/song_catalog.csv" "$tmp/song_catalog.csv"
xcrun --sdk macosx clang++ -std=c++17 -fobjc-arc -O2 -I. -Ivendor/Headers \
  -framework Foundation -framework JavaScriptCore -Wl,-rpath,"$ort" \
  "$ort/libonnxruntime.1.dylib" DittyInference.mm tests/Host.mm -o "$tmp/host"
"$tmp/host" "$tmp/engine.js" tests/check.js "$@"
