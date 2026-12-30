# Continuing Ditty Revival on Windows

**Windows development resumed.** The installed 0.4.0 Windows build passed muted playback, WAV and GIF-backed MP4 rendering, private save and offline relaunch. The reopened movie was byte-identical. Native Save As, physical capture and the next packaged build still need testing.

The development checkout now supports [single-file transfers and source pitch](../SONGS.md), a revised vocal transition model and a stepped lyric grid over footage. See [the historical evidence](historical-evidence.md) for dated editor comparisons. Release 0.4.2 refines singing and includes the desktop updater introduced in 0.4.1.

## Transfer baseline

The original transfer build was [0.4.0](https://github.com/Korrizits/ditty-revival/releases/tag/v0.4.0), from [8aa9b37](https://github.com/Korrizits/ditty-revival/commit/8aa9b37d2ea3edd55fbfc727f30827cbd58d8779). The app, web studio and on-device engine are all in this repository. The original singer experiment is preserved on [wip/voice-tuning](https://github.com/Korrizits/ditty-revival/tree/wip/voice-tuning).

## Install the released app

Download the [Windows x64 installer](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-Windows-x64.exe) for Windows 10 or later. The installer is unsigned. From the folder containing the EXE, check its SHA-256 against the [published checksums](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/SHA256SUMS.txt).

```powershell
Get-FileHash -Algorithm SHA256 .\Ditty-Revival-0.4.2-Windows-x64.exe
```

Compare the output to the Windows row in SHA256SUMS.txt. The 0.4.0 app requires a one-time manual install of 0.4.2. After that, the [desktop updater](../desktop/README.md) checks and installs stable versions on quit.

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
node --test backend/test/classic.test.js backend/test/acoustic.test.js
npm.cmd test
npm.cmd run test:web
npm.cmd ci --prefix desktop --ignore-scripts
npm.cmd test --prefix desktop
npm.cmd ci --prefix ios/engine --ignore-scripts
npm.cmd test --prefix ios/engine
```

Keep development on main. The experiment branch predates the Windows fixes. Verify the intended account with `gh api user --jq .login` and check the local Git author before pushing. This project is maintained at `Korrizits/ditty-revival`.

## What shipped

- The [Classic engine](../backend/assets/classic/README.md) generates 19 presets from ten independently fitted timbres, with English and Spanish support. It runs locally, including on iPhone. The optional guest singers are separate. [Voice research](voices.md) documents the available evidence and remaining differences from the old app.
- The [song guide](../SONGS.md) covers 75 playable arrangements, 271 archive listings, local MIDI or recording import, and optional backing audio. Archive metadata is separate from the original commercial recordings.
- The [web studio](../README.md) has two layouts, a local library, animated lyrics, GIFs, media and camera input, filters, WAV and square MP4 export. It has no hosted social network.
- The [iPhone guide](../ios/README.md) covers iOS 17+, the [unsigned IPA](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Ditty-Revival-0.4.2-iPhone-unsigned.ipa), signing and the Xcode project. Keep the same signing account and app identifier for updates.
- The [offline player](https://github.com/Korrizits/ditty-revival/releases/download/v0.4.2/Listen-to-Ditty.html) auditions every released preset with and without backing.

## What to verify next

1. Verify a newly packaged Windows build with both pitch modes and a round trip between separate libraries. Check the system file dialogs and actual recording hardware.
2. Compare the revised singer against fresh examples. The original experiment improved 17 of 21 whole phrases, with four unchanged. The revision kept those gains. After adjusting /v/ friction to the length of the preceding vowel, 24 of 25 short excerpts improved over 0.4.0 and one tied on the band-energy measure. Against the preceding development checkpoint, 15 improved, seven tied and three regressed. These are calibration samples. Verify new phrases by ear before release.
3. Keep the released Opera and Indie tone controls. Broad changes gave inconsistent results in separate passages. Confirm that the JavaScript and iPhone renderers still agree before packaging another release. In the 0.4.0 simulator check, all 19 matched test renders agreed with the web app byte for byte. Physical camera, microphone and update behavior need a device check.
4. Test .ditty file selection and sharing on physical iOS and macOS. New UI imports prefer source pitch. Existing imports retain singer fitting. Check the largest supported files and recordings with separate backing.

See the [release page](https://github.com/Korrizits/ditty-revival/releases/latest) for the current build. Keep private comparison clips, original reference videos, accounts, signing material and personal libraries out of this public repository. See the [reference analysis](../REFERENCE_ANALYSIS.md) for the design and historical research.
