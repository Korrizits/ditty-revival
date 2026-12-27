# Ditty Revival

> **Project guide.** Start with [Quick start](#quick-start) for the repository workflow. Check [Credits](#credits) and [License](#license) before reusing any materials.

A revival of Zya's Ditty (ditty.it), the app that turned a typed message into a short sung video. The original's servers are gone, so this rebuilds it from scratch:

- **`backend/`:** a clean-room Node server for the API the original Android client used (`song/timing`, `song/play`), plus `song/video.mp4`, which renders the finished square lyric video. It fits the message to a melody, sings it with a real recorded singer (an UTAU voicebank) and mixes it over a band of sampled real instruments.
- **`android/`:** a native Kotlin / Jetpack Compose app with the original's screens and flow. You pick a song, type a message, add a background video or GIF, and share.
- **`samples/`:** example videos rendered by the backend.
- **Docs:**
  - `SONGS.md`: the song list, and how to add your own song.
  - `REFERENCE_ANALYSIS.md`: how the original sounded and looked.
  - `backend/README.md`: how a render works.
  - `android/README.md`: the screens, the build and the tests.

"Ditty Revival" is a placeholder name. This project isn't affiliated with Zya or with the owners of the Ditty name.

## Quick start

1. **Backend** (Node 20+ and ffmpeg):
   ```bash
   cd backend
   npm install
   npm start
   ```
   It listens on http://localhost:8080. `npm test` runs the tests.
2. **Singer:** download the voice; it isn't in the repo (see below). Without it, the backend falls back to Piper, and then to a plain tone synth.
3. **App:** open `android/` in Android Studio (or run `gradlew assembleDebug`) and install it on an emulator. It talks to `http://10.0.2.2:8080`, which is the PC as seen from the emulator.

## Not in the repo (download these)

| What | Where it goes | Get it from |
|---|---|---|
| **Milk - English -**, the default singing voice: an UTAU voicebank by Xepheris, about 350 MB to download and 520 MB unpacked | Extract `Milk - English -.rar` into `backend/singers/utau/voices/milk-en/` | https://xepheris.wixsite.com/milk/milk-english |
| **Piper `en_US-ljspeech-medium`**, the fallback voice, about 61 MB | `en_US-ljspeech-medium.onnx` and `.onnx.json` in `backend/singers/piper/voices/` | https://huggingface.co/rhasspy/piper-voices (`en/en_US/ljspeech/medium`) |

The band's instrument samples (GeneralUser GS, 31 MB) are included, in `backend/instruments/`.

Also left out on purpose:
- Zya's original APKs, the patched test build of the original app, and its patcher;
- the reverse-engineering notes;
- the reference clips of original Ditty videos.

These are Zya's or other people's work.

## Songs

Every song is public domain or an original. The original catalog's licensed pop songs can't be recreated without permission. See `SONGS.md`.

## Credits

- **Voice:** "Milk - English -" by Xepheris (oto by Infoholic and Gehenna).
  - Its terms: published work must state its name, commercial use needs the author's approval, and political content isn't allowed.
  - Every rendered video shows `voice: Milk - English -`.
  - See `backend/singers/utau/README.md`.
- **Instruments:** GeneralUser GS by S. Christian Collins. See `backend/instruments/README.md`.
- **Fallback voice:** Piper's ljspeech-medium voice, trained on the public-domain LJ Speech dataset.
- **Pronunciations:** CMUdict, with its license in `backend/singers/diffsinger/data/LICENSE-cmudict`.
- **Fonts:** open fonts under the SIL Open Font License and Apache 2.0. Their licenses are in `backend/assets/fonts/`.

## License

The project's own code and docs are under the [MIT license](LICENSE). Third-party files keep their own licenses:

| Files | License |
|---|---|
| `backend/instruments/generaluser-gs/` | GeneralUser GS's license, in `LICENSE.txt` there |
| `backend/assets/fonts/` | SIL Open Font License or Apache 2.0, per font, next to each font |
| `backend/singers/diffsinger/data/cmudict.dict` | the CMUdict license, in `LICENSE-cmudict` |
| `samples/` | the singing is the Milk - English - voicebank, so its terms apply: credit the voice, and get the author's approval for commercial use |
| the voices you download (Milk - English -, Piper) | their own terms; see `backend/singers/utau/README.md` |

"Ditty" is a trademark of its owner. The MIT license doesn't grant any rights to it.
