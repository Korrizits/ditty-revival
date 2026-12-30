# Ditty for iPhone

Type a message, choose a singer and make a square lyric video. The editor, singing engine, instruments and video encoder run on iPhone. No computer or server is needed while making songs. Requires iOS 17 or later.

<p align="center">
  <img src="../docs/screens/iphone-home.png" width="31%" alt="Home with the pink plus button for a new ditty">
  <img src="../docs/screens/iphone-edit.png" width="31%" alt="Message editor with the Pop singer and automatic delivery selected">
</p>

## Get it on your iPhone

### Update checks in source builds

Open **My Profile → Settings** to check for a newer iPhone build or turn off daily checks. When enabled, the app checks GitHub on launch or return to the foreground and caches a successful result for 24 hours. Only the public Korrizits release metadata is requested. Songs, recordings and account details stay on the phone. The editor and renderer work offline even when the check fails.

For a newer stable release, **Download unsigned IPA** opens the iPhone package in your browser. Transfer it to your computer and sign it with Sideloadly as described below. Keep the existing installation, signing account and bundle identifier to preserve your library. Updates still require signing. The original 0.4.0 release does not include this check.

**Updating from an earlier version** — Install 0.4.2 over the existing app with the same Apple Account and bundle identifier to keep your library. The new voices are built in. You can skip the old singer download.

### With Xcode

The [ready-to-open Xcode project](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-iPhone-Xcode.zip) includes the build dependencies and editor. Use a Mac with Xcode and an Apple Account.

1. Unzip the download and open **Ditty.xcodeproj**.
2. In Xcode, select the **Ditty** target, open **Signing & Capabilities**, select your team and leave automatic signing enabled. If needed, add your Apple Account in Xcode Settings and choose a unique bundle identifier.
3. Connect your iPhone, select it in Xcode and press **Run**. Follow the pairing and [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/) prompts. Apple explains [signing and running on a device](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices).

### With Sideloadly

The [IPA](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-iPhone-unsigned.ipa) is **unsigned**. Opening it in Files will not install it. Use a computer to sign a personal copy.

1. Open [Sideloadly](https://sideloadly.io/) and connect your unlocked iPhone. Use USB for first-time pairing. If you already use Wi-Fi sync, the phone can also appear on the same network.
2. Drag the IPA into Sideloadly. Check the selected iPhone and Apple Account, then choose **Start**. Keep the phone awake during the transfer.
3. Open **Ditty** on the phone. Follow any prompts from iOS to enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device).

With a [free Apple Account](https://developer.apple.com/support/compare-memberships/), the provisioning profile lasts seven days. Refresh the app with the same account before it expires. Keep your projects by refreshing the existing app in place. Deleting the app also deletes its library.

## Make your first ditty

1. Tap the pink plus button. All 19 voice presets work on the first launch, including in Airplane Mode.
2. Type your message and tap Play. Try another song or singer, then add a GIF, photo or video.
3. Use **Save** to export to Files or **Share** to open the iOS share sheet. Local posts live on this device. Export any videos you want to keep before deleting the app.

The [singers](../backend/assets/classic/README.md) run on the phone. Vocal generation, timing, instrument synthesis and video encoding work offline. An external link or a share destination may need an internet connection. Optional desktop guest voices are unavailable on iPhone.

## Build from the repository

Use macOS, Xcode with its iOS SDK and Node.js 20.19 or later. Run these commands from the repository root. The ready-to-open Xcode download already includes the result of the preparation step.

```sh
bash ios/build.sh prepare
open ios/Ditty.xcodeproj
```

Run the preparation step again after changing the web editor or JavaScript engine. The app bundles the acoustic profiles. Personal imports stay outside the project.

| Command | Result |
| --- | --- |
| `bash ios/build.sh ipa` | Verified unsigned ARM64 package in `dist/Ditty-Revival-<version>-iPhone-unsigned.ipa` |
| `bash ios/build.sh simulator` | Optimized simulator app with Debug checks in `ios/.build/DerivedData/Build/Products/Debug-iphonesimulator` |
| `bash ios/build.sh test` | Compare 23 Swift and JavaScriptCore renders against fresh portable audio |
| `python3 release/iphone-xcode.py` | Ready-to-sign project ZIP with the editor, engine, runtime and notices. |
| `node ios/verify.mjs path/to/unsigned.ipa` | Inspect an unsigned package for architecture, runtime dependencies, resources and the embedded acoustic model |

The editor reads bundled resources from a private WebKit scheme. A serial JavaScriptCore queue runs the [shared renderer](engine/README.md). AVFoundation decodes local recordings and encodes videos with the same timed lyric scene used by the editor.

## Testing

The shared Xcode scheme runs the Release configuration so rendering on a phone uses optimized audio code. To run these checks on a dedicated simulator, build with `bash ios/build.sh simulator` or change **Product → Scheme → Edit Scheme → Run → Info → Build Configuration** to **Debug** in Xcode. Set the launch flags under **Run → Arguments**. The checks do not play audio.

| Launch argument | Checks |
| --- | --- |
| `-testEditor` | Opens the catalog and Settings, checks Home artwork, exercises IndexedDB and imports then removes a MIDI fixture |
| `-testImports` | Transfers a stereo test signal in chunks, detects three notes, converts a GIF to an MP4 preview |
| `-testVideo` | Checks the encoded frames, timing, end card, singer metadata, H.264 video and AAC audio |
| `-testSingers` | Renders every preset across five arrangements, verifies WAV length, signal and exact replay, then checks the Pop export in WebKit |

Read **Documents/PhoneCheck.txt** in the simulator app container. The singer test also writes its WAVs and MP4 there.

For the 0.4.0 check, I ran all four flags together on an iPhone 17 Pro simulator with iOS 26. I sent the same [messages and song choices](App/SmokeTests.swift) to the web server’s `/song/play.wav` endpoint, using Auto delivery. All 19 WAVs matched byte for byte, including the two Spanish takes. The exported *Left on Read* video was 480 × 480 at 30 fps. The H.264 and AAC streams ended within one millisecond of each other.

Physical camera and microphone capture still need device testing.

**Video compatibility.** GIF, H.264 MP4, MOV and VP8 WebM samples passed the trim, loop and export checks. This simulator could read VP9 WebM metadata but could not decode a frame. WebM support depends on the device’s WebKit decoder. If a clip will not open, use H.264 MP4 or MOV.
