# Ditty Revival: Android app

This is a native Kotlin / Jetpack Compose app that mirrors the original Ditty app's screens and flow, built on the revival backend (`../backend`).

It copies the original's layouts, palette and wording, which were recovered from its resources. It does not copy Zya's artwork, logo, fonts or the "Ditty" name. "Ditty Revival" is a placeholder name, set in `res/values/strings.xml`.

## Screens

| Original | Here |
|---|---|
| Splash + onboarding ("type / anything / at all / and ditty sings it") | `Onboarding.kt` |
| Bottom bar: Home, Discover, the big ditty button, Activity, My Profile | `Main.kt` |
| Song home: HOTTEST / EXPLORE / MY SONGS, "As made famous by", FREE | `SongHome.kt` |
| Composition: song cell, "type your message", play/pause preview, NEXT | `Composition.kt` |
| Enhance: preview + music marquee, LIBRARY / GIFS / RECORD | `Enhance.kt` |
| Share: preview, post/private, "caption and #tag #ditty", share options, POST / SAVE PRIVATE | `Share.kt` |
| Single ditty view (share, delete) | `WatchScreen` in `Share.kt` |

**Where the data lives:** dittys are stored on the device (`files/dittys`), and the social features (feed from others, likes, comments) are local-only. **Server address:** My Profile → ⚙. The default is `http://10.0.2.2:8080`, which is the PC as seen from the emulator.

## Build and run

```
gradlew assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

The backend must be running (`cd ..\backend && npm start`). For the end-to-end tests below, start it with its log in `backend\logs\backend.log`, which the tests read: `node src/server.js > logs\backend.log` from `backend`.

## End-to-end tests

`e2e\run.ps1` drives the app on the emulator through uiautomator and checks the backend log and the crash buffer. It covers:
- the song tabs and the sung preview;
- rendering with no background, a gallery video, a GIF and the camera;
- post and private, saving to the gallery, and the share sheet;
- watch and delete;
- Discover, Activity and Profile;
- server settings and the error shown when the server can't be reached.

Last run (2026-10-22, with the backend's UTAU voicebank singer and the real-instrument bands): **10 / 10** passed. Setup: push `e2e\media\*` to `/sdcard/DCIM/Camera` once, then run `powershell -File e2e\run.ps1` (`-Only <name>` runs a single test).
