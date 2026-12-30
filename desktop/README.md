# Ditty Revival for Mac and Windows

The desktop app uses the same studio as the web edition. Its renderer runs inside the app on this computer. The studio talks to it over a private macOS socket or Windows named pipe. It opens no network port. Each launch uses the same `ditty://studio/` origin for the local library.

## Install

**Mac** · Use an Apple silicon Mac running macOS 14 or later. Unzip the macOS download and move **Ditty Revival.app** to Applications. The ZIP contains an ad hoc signed app without Apple notarization.

**Windows** · Use Windows 10 or later on x64. Run the Windows EXE once. It installs for your account, adds **Ditty Revival** to Start, then opens the app. The installer is unsigned.

Neither edition needs npm, Homebrew, a separate FFmpeg download or a server to operate. Your OS may ask you to verify software from an unidentified publisher. Compare the download against the release checksums before opening it.

### Sing offline

The app opens directly in the studio. All 19 vocal presets are built in and work on first launch without a connection. Type a message, choose a song and tap the microphone beside the song name to audition the cast. **Match the song** follows the catalog's vocal role. See [How the voices work](../docs/voices.md) for the measurements behind the independent singers.

The studio can sing, import local songs, add a GIF or video, save drafts and export WAV or MP4 offline. **Help → About the Voices** opens the credits on disk.

### Updates and your library

For 0.4.0 and earlier, replace the Mac app or run the new Windows installer once. Starting in 0.4.1 the packaged app checks the latest stable Korrizits/ditty-revival GitHub release ten seconds after opening and every six hours while running. **Help → Check for Updates** checks immediately. Turn off **Help → Automatically Update on Quit** to disable background checks, downloads and pending installation. A manual check can still download and schedule an update.

When a newer matching package is ready, save your work and choose **Install and Restart** or **Install on Quit**. Closing the prompt schedules installation on quit. The app checks the exact package name, HTTPS source, size and GitHub SHA-256 digest. It checks the file again before installation. The release account and GitHub are trusted to supply the software and digest. These checks do not establish an independent developer signature. Windows builds remain unsigned. Mac builds use ad hoc signing. The Mac updater also checks the bundle ID, version and code signature before swapping apps.

Offline launch and rendering continue if a check fails. Checks send no projects, media or library data. Downloads can exceed 200 MB. If setup fails, use the manual check to retry or download the matching package from the [release page](https://github.com/Korrizits/ditty-revival/releases/latest). The Mac app must be named Ditty Revival.app in a writable folder.

Uninstall through Windows Settings or move the Mac app to the Trash. These operations preserve the app profile, including posts and locally imported songs.

| Platform | Default profile |
| --- | --- |
| macOS | `~/Library/Application Support/Ditty Revival/` |
| Windows | `%APPDATA%\Ditty Revival` |

The app can still read separately installed [guests](../backend/singers/utau/README.md) in `Singers/utau/voices` under the profile. It ignores the old downloaded lead packs and leaves all existing profile data in place. Browser and desktop profiles are separate. Close Ditty before backing up the profile or moving it to another computer.

## Build

On Windows x64 install Node 24, 7-Zip and NSIS 3 with 7z and makensis on PATH. Run npm ci --ignore-scripts at the repository root, then npm --prefix desktop ci --ignore-scripts and npm --prefix desktop run build:windows. The native builder verifies the pinned 0.4.0 installer and extracts only FFmpeg and its matching source and licenses. Run desktop/test/update-windows.ps1 to compile the installer and test its process wait in a disposable directory.

For Mac or a Windows cross-build, use a Git checkout on Apple silicon. The builds use Node 22.14 or later, npm, Xcode command line tools and pkg-config. Cross-compiling for Windows also requires LLVM-MinGW, NASM and makensis on PATH. The cross-build was tested with LLVM-MinGW 20261215 UCRT, NASM 3.02 and NSIS 3.13.

```sh
npm --prefix desktop ci --ignore-scripts
npm --prefix desktop test
export DITTY_BUILD_CACHE="$(mktemp -d)"
npm --prefix desktop run build:mac
npm --prefix desktop run build:windows
```

The app version comes from the root package.json. The two packages go in `dist/desktop/`. The cache holds verified downloads, compiled media tools and unpacked apps for testing. Use the same cache to rebuild after studio changes.

The builder checks pinned Electron, Node, FFmpeg, x264 and zlib downloads. It stages native dependencies from the root lockfile for the requested architecture with package lifecycle scripts disabled. A tracked-file allowlist keeps local voices, source videos and project-specific data out of the installers. Both editions include FFmpeg and x264 as a separate GPL command-line tool with no network protocols. **Help → FFmpeg Source** opens the original source archives, licenses and build script.

## Verify a release

From the repository root, install the root development dependencies to use Playwright for the packaged UI tests. The following commands assume 7-Zip is installed as `7zz`.

```sh
npm ci --ignore-scripts
version=$(node -p "require('./package.json').version")
mac="$DITTY_BUILD_CACHE/unpacked/Ditty Revival-darwin-arm64/Ditty Revival.app"
win="$DITTY_BUILD_CACHE/unpacked/Ditty Revival-win32-x64"
codesign --verify --deep --strict "$mac"
node desktop/test/media.mjs "$mac/Contents/Resources/runtime/media/ffmpeg"
DITTY_TEST_RENDER=1 node desktop/test/app.mjs "$mac"
node desktop/test/windows.mjs "dist/desktop/Ditty-Revival-$version-Windows-x64.exe" "$win"
```

The app test creates an empty profile, checks the private origin, song list and video seeking, then changes singers with an unsaved draft. With rendering enabled it compares Pop and Tenor WAVs and tests a GIF-backed MP4 in a muted window. The Windows verifier compares all extracted bytes with the staged app, checks PE architecture and the installer’s per-user manifest, and rejects external voice banks. Running the app on Windows still requires a Windows machine. The same app test accepts the installed `Ditty Revival.exe` path in place of the Mac app.
