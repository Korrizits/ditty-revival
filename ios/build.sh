#!/bin/bash
# Build on macOS using Xcode's Apple SDKs. No signing credentials required
# to create a simulator app or an unsigned device package.
set -euo pipefail
cd "$(dirname "$0")"
mode="${1:-ipa}"
case "$mode" in ipa|simulator|prepare|test) ;; *) echo "Usage: $0 [ipa|simulator|prepare|test]" >&2; exit 2 ;; esac
mkdir -p .build
bash Inference/fetch-ort.sh
if ! test -x engine/node_modules/.bin/esbuild || ! cmp -s engine/package-lock.json .build/engine-lock.json; then
    npm ci --prefix engine --ignore-scripts --no-fund --no-audit
    cp engine/package-lock.json .build/engine-lock.json
fi
node stage.mjs
if [[ $mode == prepare ]]; then exit 0; fi
if [[ $mode == test ]]; then
    npm test --prefix engine
    xcrun swiftc -swift-version 5 -O App/VoiceArchive.swift App/VoiceStore.swift Tests/VoiceTests.swift -o .build/VoiceTests
    .build/VoiceTests .build/resources/singers.json
    exit 0
fi
build=(xcodebuild -project Ditty.xcodeproj -scheme Ditty -derivedDataPath .build/DerivedData -jobs 1)
if [[ $mode == simulator ]]; then
    "${build[@]}" -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
        ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" build
    echo "$PWD/.build/DerivedData/Build/Products/Debug-iphonesimulator/Ditty.app"
    exit 0
fi

"${build[@]}" -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
app=.build/DerivedData/Build/Products/Release-iphoneos/Ditty.app
temp=$(mktemp -d .build/package.XXXXXXXX)
trap 'rm -rf "$temp"' EXIT
mkdir -p "$temp/Payload" ../dist
ditto --norsrc --noextattr --noqtn "$app" "$temp/Payload/Ditty.app"
# Ordinary Xcode Build products retain local symbols and source paths.
# Strip only the unsigned distribution copy. Keep debugging in DerivedData.
xcrun strip -S -x "$temp/Payload/Ditty.app/Ditty"
(cd "$temp"; /usr/bin/zip -Xqr package.ipa Payload)
node verify.mjs "$temp/package.ipa"
mv "$temp/package.ipa" ../dist/Ditty-iOS-unsigned.ipa
echo "$PWD/../dist/Ditty-iOS-unsigned.ipa"
