# Continuing Ditty Revival on Windows

**Checkpoint, 30 December 2026.** Development paused for a computer move. The latest published build is [0.4.0](https://github.com/Korrizits/ditty-revival/releases/tag/v0.4.0), from [8aa9b37](https://github.com/Korrizits/ditty-revival/commit/8aa9b37d2ea3edd55fbfc727f30827cbd58d8779). The app, web studio and on-device engine are all in this repository. Work in progress is on [wip/voice-tuning](https://github.com/Korrizits/ditty-revival/tree/wip/voice-tuning).

## Install the released app

Download the [Windows x64 installer](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.0/Ditty-Revival-0.4.0-Windows-x64.exe) for Windows 10 or later. The installer is unsigned. From the folder containing the EXE, check its SHA-256 against the [published checksums](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.0/SHA256SUMS.txt).

```powershell
Get-FileHash -Algorithm SHA256 .\Ditty-Revival-0.4.0-Windows-x64.exe
```

Expected digest for this specific release

```text
705aa97d96bed08f20cf7d93c4bb6b14ea9315e82feebebc598573cce9a3fc63
```

The EXE installs for the current user and includes the renderer and media tools. The desktop library lives in `%APPDATA%\Ditty Revival`. Web projects live in the browser profile that created them. Git does not transfer an app's saved projects or optional singer downloads.

## Start a development checkout

Use Node.js 22.14 or later and Git. Have FFmpeg with libx264 and AAC plus FFprobe available on PATH for recording imports, MP4 export and media tests. For a fresh checkout in PowerShell, run

```powershell
git clone https://github.com/Korrizits/ditty-revival.git
Set-Location .\ditty-revival
npm.cmd ci --ignore-scripts
npm.cmd start
```

Open [localhost:8080](http://localhost:8080). Stop the server with Ctrl+C before changing branches. The browser studio works on Windows. The current [desktop packaging instructions](../desktop/README.md) use an Apple silicon cross-build host.

```powershell
git status --short --branch
git fetch origin
git diff --stat v0.4.0 origin/wip/voice-tuning -- backend/src/synth
git switch --track origin/wip/voice-tuning
node --test backend/test/classic.test.js
npm.cmd test
```

Use `git switch main` to return to stable development. If the local branch already exists, use `git switch wip/voice-tuning`. Verify the intended account with `gh api user --jq .login` and check the local Git author before pushing. This project is maintained at `Korrizits/ditty-revival`.

## What shipped

- The [Classic engine](../backend/assets/classic/README.md) generates 19 presets from ten independently fitted timbres, with English and Spanish support. It runs locally, including on iPhone. The optional guest singers are separate. [Voice research](voices.md) documents the available evidence and remaining differences from the old app.
- The [song guide](../SONGS.md) covers 75 playable arrangements, 271 archive listings, local MIDI or recording import, and optional backing audio. Archive metadata is separate from the original commercial recordings.
- The [web studio](../README.md) has two layouts, a local library, animated lyrics, GIFs, media and camera input, filters, WAV and square MP4 export. It has no hosted social network.
- The [iPhone guide](../ios/README.md) covers iOS 17+, the [unsigned IPA](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.0/Ditty-Revival-0.4.0-iPhone-unsigned.ipa), signing and the Xcode project. Keep the same signing account and app identifier for updates.
- The [offline player](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.0/Listen-to-Ditty.html) auditions every released preset with and without backing.

## What to verify next

1. Run the Windows installer on a real x64 PC. The packaged files and executable metadata were checked on the Mac. Windows launch, playback, export and relaunch still need a native check. Try Pop and Tenor on the same text, save WAV and MP4 with a GIF, close the app and confirm the saved project reopens offline.
2. Compare the singer branch against 0.4.0 at matched levels. The changes soften Tenor and smooth selected consonant transitions. In the last controlled comparison 17 of 21 full phrases improved on a band-energy measure and four were unchanged. Five of 25 short consonant clips regressed. Check phrase-initial /v/ in particular. The measurements are sensitive to timing, backing bleed and pitch. An exact vocal match remains unverified.
3. Keep the released Opera and Indie tone controls. Broad changes gave inconsistent results in separate passages. Confirm that the JavaScript and iPhone renderers still agree before packaging another release. In the 0.4.0 simulator check, all 19 matched test renders agreed with the web app byte for byte. Physical camera, microphone and update behavior need a device check.
4. A single-file transfer option for My Songs was discussed but has no implementation. Existing imports accept a melody plus optional separate backing. Check register selection in `backend/src/timing.js` on real imports before deciding whether to change it. A suspected octave mismatch has not been confirmed.

The deployed release remains at 0.4.0. Keep private comparison clips, original reference videos, accounts, signing material and personal libraries out of this public repository. See the [reference analysis](../REFERENCE_ANALYSIS.md) for the design and historical research.
