# Ditty Revival

Type a message and hear it sung. Pick a voice, add a GIF or your own photo or clip, then save a square MP4 or a WAV. All 19 voice presets work offline, including on iPhone.

<p align="center">
  <img src="docs/screens/home.png" width="31%" alt="Ditty Home with the featured singing cat">
  <img src="docs/screens/songs.png" width="31%" alt="Song picker with individual cover art and preview buttons">
  <img src="docs/screens/enhance.png" width="31%" alt="Enhance preview with animated lyrics and Text 2 GIF">
</p>

[Watch a ditty](web/featured.mp4) · [Compare the voices](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Listen-to-Ditty.html) · [Browse the songs](SONGS.md) · [How the revival works](REFERENCE_ANALYSIS.md)

This independent revival of Zya’s Ditty has two layouts. **Ditty 2.9** opens with the social feed and a pink plus button. You can switch to the earlier **Android revival** in **My Profile → Settings**. Both layouts share the same local library.

## Get the app

[Release 0.4.2](https://github.com/Korrizits/ditty-revival/releases/tag/v0.4.2) refines Opera vibrato, Country vowels, English pronunciation and consonant timing. The studio runs on your own device. It works without an account or singer downloads.

| Device | Download | First launch |
| --- | --- | --- |
| iPhone on iOS 17 or later | [Unsigned IPA](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-iPhone-unsigned.ipa) | Sign the IPA in Sideloadly. Keep the same Apple Account and app identifier when updating to preserve your library. [iPhone guide](ios/) |
| iPhone with Xcode on a Mac | [Xcode project](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-iPhone-Xcode.zip) | Open `Ditty.xcodeproj`, choose your signing team and run it on your iPhone. |
| Apple silicon Mac on macOS 14 or later | [Mac app](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-macOS-arm64.zip) | Unzip and move **Ditty Revival** to Applications. This app has an ad hoc signature and no Apple notarization. |
| Windows 10 or later on x64 | [Windows installer](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-Windows-x64.exe) | Run the unsigned installer and open **Ditty Revival** from Start. |
| Web on a computer | [Web source](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-Web.zip) | Extract the ZIP and follow the [browser steps](#run-in-a-browser) below. |

The [iPhone app](ios/) uses JavaScriptCore, Accelerate and AVFoundation. The [desktop builds](desktop/) communicate with the bundled renderer through a private socket or named pipe. All editions share the [Classic singing engine](backend/assets/classic/README.md). You can [verify the downloads](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/SHA256SUMS.txt) with SHA-256.

**Updating from 0.4.0 or earlier** Install 0.4.2 once from the links above. Windows and Mac will then check GitHub for stable updates, verify the downloads and install them when you quit. Use **Help** to check now or disable automatic updates. Save your work before choosing an immediate restart. The [desktop guide](desktop/README.md) explains the checks and recovery steps.

The web studio and sideloaded iPhone app check for releases and provide download links. Extract the web ZIP into a new folder and restart at the same address. Sign and sideload the IPA with your existing account and bundle ID. Music and video rendering still work offline.

Moving to Windows? See the [Windows handoff](docs/windows-handoff.md) for the installer checksum, development setup and outstanding platform checks.

## Run in a browser

The web app serves the editor from your computer and keeps projects in your browser profile. Use Node.js 20.11 or newer with npm. For video export and recording imports, install FFmpeg with libx264 and AAC. The video tests also use FFprobe.

On macOS you can double-click [Start-Ditty.command](Start-Ditty.command) in Finder. It installs missing dependencies on the first launch and opens the local editor. Keep the Terminal window open while you work. Press Control-C there to stop the server.

**From a terminal**, run these commands in the repository root.

```sh
npm run setup
npm start
```

Open [Ditty](http://localhost:8080/), [remix an example](http://localhost:8080/about#examples) or [find original Ditty videos](http://localhost:8080/about#originals). Leave the local server running during use. After setup, `npm start` is enough for later sessions.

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

[Download the offline listening player](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Listen-to-Ditty.html) and open it in a browser. It includes a complete 5.9-second line from *Left on Read* in all 19 voices. To build the player locally with your installed presets, run

```sh
npm run build:listen
```

The local copy is **`dist/Listen-to-Ditty.html`**. Its recordings, lyrics, fonts and controls are in the one file. You can close the server before listening.

<img src="docs/screens/compare.png" width="640" alt="A lyric preview beside the 19 presets in the offline comparison player">

- Choose a singer during playback to switch on the same beat. **Vocals only** removes the band and keeps the same vocal take. English and Spanish use different messages.
- **A** swaps the last two singers. **L** loops the excerpt. The arrow keys cycle through the voices. Space plays or pauses.
- With the local studio running, **Use this singer** opens the composer with that preset and delivery. The link contains no lyrics. If you use a custom `PORT`, set it when building the player too.

The [player builder](backend/tools/listen/) embeds the finished audio and credits. If you opt into [guest voices](backend/singers/utau/README.md), their recordings and credits appear in local builds too.

## What you get

| Area | Included |
| --- | --- |
| Music | 75 arrangements from 64 scores, including five new takes on four original songs. |
| Archive | 271 listings, 62 linked to built-in arrangements. For 207 more you can supply a recording or MIDI file. Two entries are for reference only. |
| Voices | 19 presets across ten acoustic profiles with English and Spanish pronunciation. The web and desktop editions support three optional guest singers. |
| Video | 480 × 480 H.264 at 30 fps, 44.1 kHz AAC by default, usually about 16 seconds. Short edits and imported melodies vary. |
| Library | Posts, private videos, comments, likes, your profile photo and imported songs stay in the current app or browser profile. Home and Discover are local views. |

The [voice research](docs/voices.md) covers the original Voctro singers and what could be inferred from the supplied clips. The voices here are independent approximations. The original commercial recordings, production voice files and public social service are unavailable.

## Development

```sh
npm ci --ignore-scripts
npm test
npx playwright install chromium
npm run test:web
```

`npm run setup` installs only runtime dependencies. The development setup above also installs Playwright.

The browser tests use a temporary server in isolated browser contexts with silent playback and simulated devices. The suite can use installed Chrome when Chromium is absent. To run other engines, install them with Playwright and set `BROWSER=firefox` or `BROWSER=webkit`. Physical camera and microphone behavior depends on the browser and device.

- `npm run dev` restarts Node on source changes.
- `npm run build:songs` writes individual song documents to `dist/songs/` for external tools. The server reads the source scores directly.
- `npm run build:gifs` regenerates the 24 local reaction thumbnails.
- `npm run build:featured` rebuilds the [Home example](web/featured.mp4) from its [message](web/example.js), cat artwork, Classic Pop voice and *Left on Read* backing.
- [Backend guide](backend/README.md) covers the API, settings, caches and render pipeline.

## Credits

Code is under the [project MIT license](LICENSE). Third-party assets have separate terms. Retain the [optional voicebank credits](backend/singers/utau/README.md), [GeneralUser GS license](backend/instruments/generaluser-gs/LICENSE.txt) by [S. Christian Collins](https://www.schristiancollins.com/), [CMUdict notice](backend/assets/english/LICENSE-cmudict), [font licenses](backend/assets/fonts/) and [Lucide notice](web/LICENSE-lucide). The cat photograph, palm backdrop and cover illustrations are generated artwork for this project. Ditty and Zya are referenced for identification. This is a fan project with no affiliation or endorsement.
