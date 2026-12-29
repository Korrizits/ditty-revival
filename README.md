# Ditty Revival

Turn a text message into a short, sung lyric video. Pick a tune, try a singer, then add a reaction, photo or clip. Save the result as an MP4 or keep the music as a WAV.

<p align="center">
  <img src="docs/screens/home.png" width="31%" alt="Ditty Home with the featured singing cat">
  <img src="docs/screens/songs.png" width="31%" alt="Song picker with individual cover art and preview buttons">
  <img src="docs/screens/enhance.png" width="31%" alt="Enhance preview with animated lyrics and Text 2 GIF">
</p>

[Watch the example](web/featured.mp4) · [Compare singers](#compare-singers) · [Browse the songs](SONGS.md) · [See the original references](REFERENCE_ANALYSIS.md)

This independent revival of Zya’s Ditty makes songs and videos on your device. After installing the singers you can work offline. Switch between **Ditty 2.9** and the repository’s **Android revival** layout in **My Profile → Settings**.

## Get the app

[Download Ditty Revival](https://github.com/Korrizits/ditty-revival/releases/latest) and choose the file for your device.

| Device | What to open | First launch |
| --- | --- | --- |
| iPhone with iOS 17 or later | [Xcode project](https://github.com/Korrizits/ditty-revival/releases/download/v0.3.0/Ditty-Revival-0.3.0-iPhone-Xcode.zip) on a Mac | Open `Ditty.xcodeproj`, choose your signing team and run it on your iPhone. The separate [unsigned IPA](https://github.com/Korrizits/ditty-revival/releases/download/v0.3.0/Ditty-Revival-0.3.0-iPhone-unsigned.ipa) requires signing before installation. [iPhone guide](ios/) |
| Mac with Apple silicon and macOS 14 or later | [Mac app](https://github.com/Korrizits/ditty-revival/releases/download/v0.3.0/Ditty-Revival-0.3.0-macOS-arm64.zip) | Unzip and move **Ditty Revival** to Applications. This build is ad hoc signed and has no Apple notarization. |
| Windows 10 or later on x64 | [Windows installer](https://github.com/Korrizits/ditty-revival/releases/download/v0.3.0/Ditty-Revival-0.3.0-Windows-x64.exe) | Run the unsigned installer, then open **Ditty Revival** from Start. The app checks for the [Microsoft Visual C++ runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist). |

Choose **Nishiren DS v2.1** for the higher voices or **Aceloid 01** for the lower voices. Installing both gives you 19 presets. Allow about 626 MB of downloads. You can also install from the creators’ original archives. Each app stores projects locally, so save any videos you want to keep before deleting app data.

The [iPhone app](ios/) uses JavaScriptCore, native ONNX Runtime and AVFoundation. No rendering server runs on the phone. The [desktop apps](desktop/) include the rendering tools and communicate through a private local socket. The [voice terms and credits](backend/singers/diffsinger/README.md) apply on every platform.

## Run in a browser

The web version starts a local Node server and keeps saved projects in the browser.

Use Node.js 20.11 or newer with npm, and FFmpeg with libx264 and AAC. The video tests also use FFprobe.

Two neural singers perform the 19 built-in presets. **Nishiren DS v2.1 (Nishiren Gard) by Gardanana** sings the higher parts. **Aceloid 01 by ArtSpace 02 /Aden 03** sings the lower parts with OpenVPI’s PC-NSF-HiFiGAN vocoder. The Home video uses Nishiren. This setup is for noncommercial use. Read the [voice terms and credits](backend/singers/diffsinger/README.md) before installing. Content restrictions apply.

Setup downloads about 626 MB of models and related files from their creators. No singer software is required outside the Node app. After setup you can work offline. First renders may take tens of seconds, depending on your computer.

**On macOS**, double-click [Start-Ditty.command](Start-Ditty.command) in Finder. On the first launch it installs missing dependencies and the two standard singers. It opens Ditty in your default browser and reuses a running copy. Keep the Terminal window open while you work. Press Control-C there to stop the server.

**From a terminal**, run these commands in the repository root.

```sh
npm run setup
npm start
```

Open [Ditty](http://localhost:8080/), [hear the example gallery](http://localhost:8080/about#examples) or [find original Ditty videos](http://localhost:8080/about#originals). Leave the local server running while you use the app. On later runs, `npm start` checks for the two singers, installs any missing files and serves the app on the loopback interface.

The optional [guest singers](backend/singers/utau/README.md) add three independent recorded voices. They require about 466 MB of downloads and 460 MiB on disk. On Linux, install `bsdtar` for this step. Run the following with the server stopped, then restart it.

```sh
npm run setup:voices
npm start
```

## Make a ditty

1. Press **+** or the center music note in the Android layout. Write up to 140 characters. For a first take, try *My cat just stole my PIZZA!* Capitalizing a word gives it extra emphasis.
2. Tap the cover to listen. Tap the song title to choose a tune. Open the microphone button to audition different singers with your own words. Tap **Auto** to try Natural, Hard tune or Rap. In either list, the play button previews a take and the name selects it.
3. Choose **Next**. Enhance shows a live, seekable preview. **Text 2 GIF** matches reactions to words. **Library** lets you crop, zoom or trim a file. **Record** captures silent video with lyric cues. **WAV** saves the sung track on its own.
4. Follow the arrow to **Filter + Share**. Pick a color treatment and download the MP4, use your browser's share sheet, post to Home, or save privately. If file sharing is unavailable, Share downloads the video.
5. Open a saved video. **Sing again** restores the words, song, voice, delivery, filter and built-in artwork. Personal photos and camera clips stay in the finished movie. Reselect those files to reuse them. **Use song** starts with a blank message and background. The three dots change captions and privacy. Download favorites before clearing site data.

[Discover](http://localhost:8080/#discover) searches songs, artists and local tags. Open **Ditty archive** for the original catalog. **My Songs** accepts a local MIDI, a solo recording or a melody you hum. A separate backing is optional. See the [song guide](SONGS.md) for formats, timing and historical editions.

In the Android layout, Home starts with **Make a Ditty** and song covers show their titles on colored backgrounds. Tap the message field to reveal the singer controls. The **Show featured ditty on Home** switch overrides either layout’s default.

## Compare singers

For an instant comparison, build the offline player once after installing the singers. It records a 7.5-second excerpt of *Text Me Back* for each installed preset. The first build can take several minutes.

```sh
npm run build:listen
```

Open **`dist/Listen-to-Ditty.html`** in a browser. The file contains the recordings, lyrics, fonts and player. You can listen with the server stopped. The 22-preset version is about 39 MiB.

<img src="docs/screens/compare.png" width="640" alt="Offline player with the animated lyric preview and individual buttons for 22 presets">

- Choose a singer during playback to switch on the same beat. **Vocals only** removes the band and keeps the same vocal take. English and Spanish use different messages.
- **A** swaps the last two singers. **L** loops the excerpt. The arrow keys cycle through the voices. Space plays or pauses.
- With the local studio running, **Use this singer** opens the composer with that preset and delivery. The link contains no lyrics. If you use a custom `PORT`, set it when building the player too.

The [builder](backend/tools/listen/) generates the file locally. No model files are embedded. The [singer terms](backend/singers/diffsinger/README.md) and [guest credits](backend/singers/utau/README.md) still apply.

## What you get

| Area | Included |
| --- | --- |
| Music | 70 arrangements from 60 distinct scores. Ten are alternate cuts or mixes. |
| Archive | 271 listings, 62 linked to built-in arrangements. Eight additional scores are outside the archive. A missing tune requires a local source. |
| Voices | English and Spanish pronunciation, multiple registers, held vowels, rhythmic attacks and selectable phrasing. Standard setup has 19 presets across two performers. The three guests bring the total to 22. |
| Video | 480 × 480 H.264 at 30 fps, 44.1 kHz AAC by default, usually about 16 seconds. Short edits and imported melodies vary. |
| Library | Posts, private videos, comments, likes, your profile photo and imported songs stay in the current app or browser profile. Home and Discover are local views. |

The original Voctro voices, Zya mixes, licensed pop recordings and public social service are unavailable here. The revival uses its own synthesis and arrangements. See the [reference analysis](REFERENCE_ANALYSIS.md) for sources, limitations and the distinction between archived observations and local measurements.

## Development

```sh
npm ci --ignore-scripts
npm run setup:singers
npm test
npx playwright install chromium
npm run test:web
```

`npm run setup` omits development dependencies. The locked packages include the CPU runtime and the Mac acceleration libraries. Skipping dependency install scripts avoids downloading unused CUDA libraries on Linux. The separate singer installer still runs and checks its downloads.

The browser tests use a temporary server in isolated browser contexts with silent playback and simulated devices. The suite can use installed Chrome when Chromium is absent. To run other engines, install them with Playwright and set `BROWSER=firefox` or `BROWSER=webkit`. Physical camera and microphone behavior depends on the browser and device.

- `npm run dev` restarts Node on source changes.
- `npm run build:songs` writes individual song documents to `dist/songs/` for external tools. The server reads the source scores directly.
- `npm run build:gifs` regenerates the 24 local reaction thumbnails.
- `npm run build:featured` rebuilds the [Home example](web/featured.mp4) from its [message](web/example.js), artwork, Nishiren's Pop preset and original song.
- [Backend guide](backend/README.md) covers the API, settings, caches and render pipeline.

## Credits

Code is under the [project MIT license](LICENSE). Third-party assets have separate terms. Retain the [neural singer and vocoder credits](backend/singers/diffsinger/README.md), [optional voicebank credits](backend/singers/utau/README.md), [GeneralUser GS license](backend/instruments/generaluser-gs/LICENSE.txt) by [S. Christian Collins](https://www.schristiancollins.com/), [CMUdict notice](backend/assets/english/LICENSE-cmudict), [font licenses](backend/assets/fonts/) and [Lucide notice](web/LICENSE-lucide). The cat photograph, palm backdrop and cover illustrations are generated artwork for this project. Ditty and Zya are referenced for identification. This is a fan project with no affiliation or endorsement.
