# Ditty for iPhone

Type a message, choose a singer and make a square lyric video. The editor, singing engine, instruments and video encoder run on iPhone. No computer or server is needed while making songs. Requires iOS 17 or later.

## Get it on your iPhone

The [ready-to-open Xcode project](https://github.com/Korrizits/ditty-revival/releases/download/v0.3.0/Ditty-Revival-0.3.0-iPhone-Xcode.zip) includes the build dependencies and editor. Use a Mac with Xcode and an Apple Account.

1. Unzip the download and open **Ditty.xcodeproj**.
2. In Xcode, select the **Ditty** target, open **Signing & Capabilities**, select your team and leave automatic signing enabled. If needed, add your Apple Account in Xcode Settings and choose a unique bundle identifier.
3. Connect your iPhone, select it in Xcode and press **Run**. Follow the pairing and [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/) prompts. Apple explains [signing and running on a device](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices).

The separate IPA is **unsigned**. It needs a valid Apple signature and provisioning profile before installation. Opening the IPA in Files will not install it.

## Make your first ditty

1. Tap the new ditty button. Choose **Install all voices** for 19 presets or install just one singer. Allow about 1.2 GB of free space during setup. Keep the app open while it installs.
2. Type your message and tap Play. Try another song or singer, then add a GIF, photo or video.
3. Use **Save** to export to Files or **Share** to open the iOS share sheet. Local posts live on this device. Export any videos you want to keep before deleting the app.

Reopen **My Profile → Settings → Manage Singers** any time. Your phone downloads about 626 MB once from the creators. After setup you can work in Airplane Mode. Only explicit links, sharing and voice downloads need access outside the app.

**Offline setup** works with original archives already in Files. Tap **From Files** under the relevant singer.

- For the high voices, select the [Nishiren DS v2.1](https://github.com/Gardanana/Nishiren-AI-Diffsinger/releases/tag/v2.1) ZIP, standard edition.
- For the lower voices, select the [Aceloid 01 Act 4 v1.3](https://www.mediafire.com/file/fpolh2b4tooeq9t/Aceloid_01_Act_4_Diffsinger_1.3.zip/file) ZIP and [OpenVPI 2025.02](https://github.com/openvpi/vocoders/releases/tag/pc-nsf-hifigan-44.1k-hop512-128bin-2025.02) OpenUTAU dependency ending in `.oudep` together.

Keep the voice credits when sharing. See the [singer guide](https://github.com/Korrizits/ditty-revival/blob/main/backend/singers/diffsinger/README.md) for creator terms, including use restrictions. The iPhone build supports the standard neural banks. Optional desktop UTAU guests are unavailable on iPhone.

## Build from the repository

Use macOS, Xcode with its iOS SDK and Node.js 20.19 or later. Run these commands from the repository root. The ready-to-open Xcode download already includes the result of the preparation step.

```sh
bash ios/build.sh prepare
open ios/Ditty.xcodeproj
```

Run the preparation step again after changing the web editor or JavaScript engine. Voice models and personal imports stay outside the project.

| Command | Result |
| --- | --- |
| `bash ios/build.sh ipa` | Verified unsigned ARM64 package in `dist/Ditty-iOS-unsigned.ipa` |
| `bash ios/build.sh simulator` | Debug simulator app in `ios/.build/DerivedData/Build/Products/Debug-iphonesimulator` |
| `bash ios/build.sh test` | Shared engine tests, interrupted transfers, model manifest and corrupt archive checks |
| `python3 release/iphone-xcode.py` | Ready-to-sign project ZIP with the editor, engine, runtime and notices. |
| `node ios/verify.mjs path/to/unsigned.ipa` | Inspect an unsigned package for architecture, runtime dependencies, resources and accidental model files |

The editor reads bundled resources from a private WebKit scheme. A serial JavaScriptCore queue runs the shared renderer and [native ONNX Runtime](Inference/README.md). AVFoundation decodes local recordings and encodes videos with the same timed lyric scene used by the editor. Core model files download from pinned byte ranges, skip bundled audio previews and undergo SHA-256 checks before installation. During an install, the app retries temporary network failures up to three times from the first missing byte. Cancelling clears the partial download.

## Testing

Use a dedicated simulator. Add any of these launch arguments under **Product → Scheme → Edit Scheme → Run → Arguments**. They are available in Debug builds and do not play audio.

| Launch argument | Checks |
| --- | --- |
| `-testEditor` | Opens the catalog and Settings, checks Home artwork, exercises IndexedDB and imports then removes a MIDI fixture |
| `-testImports` | Transfers a stereo test signal in chunks, detects three notes, converts a GIF to an MP4 preview |
| `-testVideo` | Checks the encoded frames, timing, end card, singer metadata, H.264 video and AAC audio |
| `-testSingers` | With both singers installed, verifies Pop and Tenor previews repeat byte for byte, exports the Pop video and opens it in WebKit |

Read **Documents/PhoneCheck.txt** in the simulator app container. The singer test also writes its WAVs and MP4 there. The model installer can be exercised on macOS with `ios/.build/VoiceTests ios/.build/resources/singers.json --probe` after the test build. The optional probe checks publisher byte ranges. Pass the three original archive paths to exercise verification and extraction in temporary storage.

An iPhone 17 Pro simulator running iOS 26.0 passed checks with no singers, with Nishiren alone and with both banks preloaded. Tests covered both local singers and video export. The simulator does not establish physical device speed, signing, camera or microphone access. WebM support depends on the device’s WebKit decoder. H.264 MP4 or MOV is the safest format for a video background.
