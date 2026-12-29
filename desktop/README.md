# Ditty Revival for Mac and Windows

The desktop app uses the same studio as the web edition. Its renderer runs inside the app on this computer. The studio talks to it over a private macOS socket or Windows named pipe. It opens no network port. Each launch uses the same `ditty://studio/` origin for the local library.

## Install

**Mac** · Use an Apple silicon Mac running macOS 14 or later. Unzip the macOS download and move **Ditty Revival.app** to Applications. The ZIP contains an ad hoc signed app without Apple notarization.

**Windows** · Use Windows 10 or later on x64. Run the Windows EXE once. It installs for your account, adds **Ditty Revival** to Start, then opens the app. The installer is unsigned. If the Microsoft Visual C++ libraries are missing, the app offers the [official x64 runtime](https://aka.ms/vc14/vc_redist.x64.exe). Run Microsoft's installer and choose **Check again** in Ditty.

Neither edition needs npm, Homebrew, a separate FFmpeg download or a server to operate. Your OS may ask you to verify software from an unidentified publisher. Compare the download against the release checksums before opening it.

### Add singers

Choose **Download singers** for the 19 standard presets, about 626 MB. Setup requests the model data and notices from the creators, verifies the downloads, and stores them outside the app. Allow 1 GB of free space for setup in addition to the application. If a host is unavailable, retry or choose the original files you have locally.

| Singer | Files for offline installation |
| --- | --- |
| Nishiren DS v2.1 | Original v2.1 ZIP |
| Aceloid 01 | Original Act 4 DiffSinger 1.3 ZIP, followed by the OpenVPI 2025.02 OpenUTAU vocoder file ending in `.oudep` |

Once installed you can type, sing, import, make GIF or video backgrounds, save and export offline. Open **File → Manage Singers** or **My Profile → Settings → Manage Singers** to add a missing bank later. Close the manager to try the new singers in the current draft. Your selected singer stays the same.

The release contains no singer models or guest voice recordings. Keep singer credits on shared work. These third-party assets have their own [noncommercial terms and content restrictions](../backend/singers/diffsinger/README.md). **Help → Singer Terms** opens the credits and terms on disk.

### Updates and your library

Replace the .app on Mac or run the newer installer on Windows. Uninstall through Windows Settings or move the Mac app to the Trash. These operations preserve the app profile, including posts and locally imported songs.

| Platform | Default profile |
| --- | --- |
| macOS | `~/Library/Application Support/Ditty Revival/` |
| Windows | `%APPDATA%\Ditty Revival` |

**File → Open Singer Folder** opens the `Singers` directory in the profile. Its layout matches the source checkout’s `backend/singers` folder, including `diffsinger/voices` and any separately installed [guests](../backend/singers/utau/README.md) in `utau/voices`. Browser profiles and desktop profiles are separate. Back up the profile with Ditty closed before moving it to another computer.

## Build

Use a Git checkout on Apple silicon. The builds use Node 22.14 or later, npm, Xcode command line tools and pkg-config. Windows also requires LLVM-MinGW, NASM and makensis on PATH. The cross-build was tested with LLVM-MinGW 20261215 UCRT, NASM 3.02 and NSIS 3.13.

```sh
npm --prefix desktop ci --ignore-scripts
npm --prefix desktop test
export DITTY_BUILD_CACHE="$(mktemp -d)"
npm --prefix desktop run build:mac
npm --prefix desktop run build:windows
```

The app version comes from the root package.json. The two packages go in `dist/desktop/`. The cache holds verified downloads, compiled media tools and unpacked apps for testing. Use the same cache to rebuild after studio changes.

The builder checks pinned Electron, Node, FFmpeg, x264, zlib and ONNX notice downloads. It stages native dependencies from the root lockfile for the requested architecture with package lifecycle scripts disabled. A tracked-file allowlist keeps local voices, source videos and project-specific data out of the installers. Both editions include FFmpeg and x264 as a separate GPL command-line tool with no network protocols. **Help → FFmpeg Source** opens the original source archives, licenses and build script.

## Verify a release

From the repository root, install the root development dependencies to use Playwright for the packaged UI tests. Skip the singer download if you already have the standard voices. The following commands assume 7-Zip is installed as `7zz`.

```sh
npm ci --ignore-scripts
version=$(node -p "require('./package.json').version")
mac="$DITTY_BUILD_CACHE/unpacked/Ditty Revival-darwin-arm64/Ditty Revival.app"
win="$DITTY_BUILD_CACHE/unpacked/Ditty Revival-win32-x64"
codesign --verify --deep --strict "$mac"
node desktop/test/media.mjs "$mac/Contents/Resources/runtime/media/ffmpeg"
node desktop/test/app.mjs "$mac"
DITTY_TEST_INSTALL=1 node desktop/test/app.mjs "$mac" backend/singers
DITTY_TEST_RENDER=1 node desktop/test/app.mjs "$mac" backend/singers
node desktop/test/windows.mjs "dist/desktop/Ditty-Revival-$version-Windows-x64.exe" "$win"
```

The first app test uses an empty profile. The other two need installed singers. The installation test adds the second singer to an isolated profile while the picker is open and checks that the draft survives. The render test checks the private origin, list, seekable media and an offline WAV plus a GIF-backed MP4 in a muted window. The Windows verifier compares all extracted bytes with the staged app, checks PE architecture and the installer’s per-user manifest, and rejects bundled banks. A live Windows smoke test still requires a Windows machine. On Windows the same app test accepts the installed `Ditty Revival.exe` path in place of the Mac app.
