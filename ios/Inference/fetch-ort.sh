#!/bin/bash
# The app links the same ONNX Runtime release as the web app. The official
# Microsoft package includes a static iPhone/simulator XCFramework. Extract
# only that framework, the C++ headers and the attribution files.
set -euo pipefail
cd "$(dirname "$0")"
version=1.31.1
sha256=6871ccbc97f3d5bdb4095a1dcec33aa78d56f6ed8de5980ef5fa1d9f2e7c679a
url="https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/$version/microsoft.ml.onnxruntime.$version.nupkg"
ready() {
  local base=$1
  test -s "$base/onnxruntime.xcframework/Info.plist" &&
  test -s "$base/onnxruntime.xcframework/ios-arm64/onnxruntime.framework/onnxruntime" &&
  test -s "$base/onnxruntime.xcframework/ios-arm64_x86_64-simulator/onnxruntime.framework/onnxruntime" &&
  test -s "$base/Headers/onnxruntime_cxx_api.h" &&
  test -s "$base/Notices/ONNXRuntime-LICENSE.txt" &&
  test -s "$base/Notices/ONNXRuntime-ThirdPartyNotices.txt"
}
if ready vendor && grep -Fqx "$sha256" vendor/.sha256; then exit 0; fi

tmp=$(mktemp -d .ort-download.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT
package=${DITTY_ORT_NUPKG:-"$tmp/runtime.nupkg"}
if [[ -z "${DITTY_ORT_NUPKG:-}" ]]; then
  echo "Fetching Microsoft.ML.OnnxRuntime $version"
  curl --proto '=https' --proto-redir '=https' --retry 3 --fail --location \
    --silent --show-error --output "$package" "$url"
fi
actual=$(shasum -a 256 "$package" | cut -d" " -f1)
if [[ "$actual" != "$sha256" ]]; then
  echo "Checksum mismatch for Microsoft.ML.OnnxRuntime $version" >&2
  exit 1
fi

mkdir -p "$tmp/vendor/Headers" "$tmp/vendor/Notices"
unzip -p "$package" 'runtimes/ios/native/onnxruntime.xcframework.zip' >"$tmp/xcframework.zip"
unzip -q "$tmp/xcframework.zip" -d "$tmp/vendor"
unzip -qj "$package" 'build/native/include/*.h' -d "$tmp/vendor/Headers"
unzip -p "$package" LICENSE >"$tmp/vendor/Notices/ONNXRuntime-LICENSE.txt"
unzip -p "$package" ThirdPartyNotices.txt >"$tmp/vendor/Notices/ONNXRuntime-ThirdPartyNotices.txt"
ready "$tmp/vendor"
printf '%s\n' "$sha256" >"$tmp/vendor/.sha256"
if [[ -e vendor ]]; then mv vendor "$tmp/previous"; fi
mv "$tmp/vendor" vendor
