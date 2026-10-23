# Ditty revival backend

A clean-room backend for the endpoints the original Ditty Android client called. The contract was recovered by decompiling the original client (`Ditty.Droid.dll`); those reverse-engineering notes aren't in the public repo.

It needs Node 20+. Run `npm install` once; the only dependency is `onnxruntime-node`, used by the Piper fallback voice.

```bash
npm start          # http://localhost:8080  (PORT to change)
npm test
```

## Endpoints

These match what `MuxService` requested from `apiUrl`:

| Route | Returns |
|---|---|
| `GET /song/list` | `{"data":[{"id","title"}]}`, the original `SongList` shape |
| `GET /song/timing?text=&cleantext=&song=` | The `Timing` JSON: `tempo`, `spb`, `id`, `title`, `mood`, `text`, `chords[]`, `words[]` (each word has `word`, `pos`, `breathMark`, `isEnd`, `startTime`, `endTime`, `noteLength`) |
| `GET /song/play.{mp4\|aac\|wav}?text=&cleantext=&song=&language=` | Mixed sung audio. The original asked for `.mp4`, or `.aac` on Pixel phones. |
| `GET /song/play/{id}.{mp4\|aac\|wav}` | Replays a recent render by the `id` from timing, also sent as the `X-Render-Id` header |
| `GET /song/video.mp4?text=&cleantext=&song=` | The finished Ditty-style lyric video: 480×480, 30 fps, H.264 + AAC, about 16 s, with flat palette backgrounds |
| `POST /song/video.mp4?text=&cleantext=&song=` | Same, with the request body as the background (`video/mp4`, `video/quicktime`, `video/webm` or `image/gif`, up to 50 MB), scaled, cropped and looped |
| `GET /health` | `{"ok":true}` |

**API key and text rules:**
- If `API_KEY` is set, every route except `/health` requires the `x-api-key` header, like the original.
- `cleantext` is the profanity-filtered message from the client. When it's present, that's what gets sung.

**Audio formats:**
- `mp4` and `aac` are transcoded with **ffmpeg**, found on `PATH` or via `FFMPEG_PATH`.
- Without ffmpeg, those two return `501`. `wav` always works.

## How a render works

1. `syllables.js` splits the text into syllables. This is a heuristic; Ditty's real syllabifier ran server-side and wasn't in the APK.
2. `songs.js` resolves the track patterns with Ditty's rule semantics. Rules are walked in order and the last match wins, so `numSyllables < attributeLessThan` takes `BigPoppa/61` to `BigPoppa/7`.
3. `melody.js` walks the song's `melody` template in its rhythm, one syllable per note, and loops the tune for long messages up to the vocal track's `maxSyllables`. Notes the syllables don't need become **melismas**: a syllable held over several notes, gliding between them (see Fill below).
4. `synth/` sings the score. `render.js` mixes it over a chord pad built from the song's `harmony`.

## Matching the original output

These settings follow the reference clips; see `../REFERENCE_ANALYSIS.md`.

**Voice and timing:**
- **Hard-tuned pitch:** no vibrato, and about 20 ms steps between notes (`DS_GLIDE_MS`; `DS_VIBRATO=1` turns vibrato back on).
- **Vocal range:** each melody is transposed so its median note sits at F#4 (`VOCAL_CENTER_MIDI`, default 66), with the chords transposed to match. A song can pin this with `melody.transpose`.
- **Clipped delivery:** fast templates with short notes (`melody.gate`, rests as `[null, beats]`), and 35 ms consonants in the DiffSinger aligner.
- **Fill (`src/arrange.js`, `src/melody.js`):** short messages fill about `FILL_SEC` = 12 s the way the original renders do ("HE NOT LIKE THE BANANA BANANA BANANA. ANGRY CAT NO BANANA BANANA…").
  - The word that ends each sentence is sung three times, the last one four. It's the sentence's last content word, so "deserve her" repeats "deserve", not "her".
  - Repeats use at most 75% of the melody's notes (`WORD_SHARE`). The rest become melismas: each sentence's last syllable is held to the end of its melody phrase, so the next sentence starts a fresh phrase. Then the message's first syllable, each sentence's first and one-syllable words get held notes.
  - Holds are capped at 1 s (2 s for a sentence's last syllable). Unstressed syllables aren't held, since a long "de-" in "deserve" made words hard to follow. When the holds can't fill the time, more words are repeated instead.
  - Very short messages ("hi") get the whole phrase again, with a breath between.
- **Outro:** a `OUTRO_SEC` = 3.5 s end card, while the backing track plays out. The timing JSON gains a `duration` field.

**Video (`src/video/`):**
- Every sung word gets a card with one of these animations: pop-in, slide, stack, 3×3 grid, outline echo, RGB glitch, vibrate, or a label bar for small words.
- Cards also get random transitions: giant-letter wipe, curtains, slits, plus, ripple.
- The palette comes from the song's mood, and fonts are sized from real glyph metrics.
- The end card shows the message with one script accent word and a huge last word.
- The watermark text comes from `WATERMARK` (default `ditty revival`).
- Fonts in `assets/fonts` are OFL/Apache stand-ins for Ditty's: Bebas Neue, Anton, Archivo Black, Alfa Slab One, Bungee, Permanent Marker and Pacifico.
- The same message and song always give the same video.

**On the beat:**
- **Time signature and pickup:** songs set `melody.meter` (`4/4`, `3/4` or `6/8`) and `melody.pickup` (lead-in beats).
- **Count-in:** the vocal enters after a one-bar count-in (`INTRO_BARS`). Its first downbeat lands exactly on a drum bar line, and pickup notes lead into it.
- **Drums by meter:** 3/4 songs use the `waltz` drums (kick on one, claps and chords on two and three). 6/8 songs use `jig` (kick on both dotted-quarter pulses).
- **Chord sync:** each chord pass is locked to a melody pass.
- **Attacks:** each vowel gets a small 80 ms attack accent, and pitch moves between notes on the beat (each glide is centered on it).
- **Measured** on O Christmas Tree, Carol of the Bells and Row Row Row: where a syllable has a level attack, it lands a median 3–17 ms from its note. Legato joins into a vowel or a nasal have no level attack by design (they flow), so 58–79% of syllables show one within 30 ms. With the older clipped style it was 81–96%.

**Synthesized backing (`src/synth/backing.js`), the fallback when no instrument bank is installed:** these are synthesized from each song's chords and tempo.
- **Instruments:** kick, clap, closed and open hats, a crash where the end card starts, sub-heavy bass, detuned-saw pad or 8th-note plucks, and a 16th-note arp.
- **Pump:** a kick sidechain ducks the bass and chords.
- **Styles:** `pop` (four-on-the-floor), `chill` (half-time) and `anthem`. A song picks one with `"backing": { "style": … }`, otherwise the mood decides.
- **Mix:** the vocal is level-matched about 4 dB above the backing, and the backing lifts 4 dB under the end card.
- **Master:** saturation to about -14 LUFS, LRA about 2, peaks at -1.5 dBFS, which matches the reference clips measured with `ebur128`.
- **Sample rate:** output is now 44.1 kHz by default (`SAMPLE_RATE`).

**Real-instrument backing (`src/synth/band.js`, `src/synth/soundfont.js`):** the original Ditty sang over produced instrumentals, the `ZyaClip` audio that lived on Zya's servers. Here every song sings over a band of sampled real instruments from the free **GeneralUser GS** bank in `instruments/generaluser-gs/`. The band plays the song's chords in its style:

| Style | Songs | Band |
|---|---|---|
| `pop` | 10 | four-on-the-floor kick, snare and clap on 2 and 4, open hats, octave-pumping finger bass, offbeat piano stabs, strings |
| `chill` | 7 | soft jazz kit with side stick and shaker, finger bass, electric piano, nylon guitar arpeggio |
| `anthem` | 6 | power kit with tom fills, pick bass, strings, brass and timpani on the chord changes, a high piano arpeggio |
| `country` | 1 | two-step drums, upright bass walking into chord changes, strummed steel guitar, banjo rolls |
| `waltz` (3/4) | 10 | brush kit and shaker, upright bass on one, piano on two and three, strings |
| `jig` (6/8) | 4 | kick on both pulses, upright bass, steel guitar strummed in eighths, accordion |

- **Every style:**
  - a fill into each 4-bar phrase;
  - a crash where the voice comes in and where the end card starts;
  - a few ms of timing drift and some velocity spread on every note;
  - a light room reverb.
- **Christmas songs:** these also get sleigh bells and a glockenspiel.
- **Player:** `soundfont.js` is a small SoundFont 2 player. It handles zones, tuning, loops, the volume and modulation envelopes, both LFOs, the low-pass filter, velocity and key modulators, and hi-hat choke groups. A band renders in about 0.6–1.5 s.
- **Measured:**
  - Every part sounds within 1.4 ms of its beat. Slow-attack parts, like strings and bass, play slightly early to make up for it.
  - Clarity was tested on one song per style. Whisper understood 69% of the message words over the bands, against 57% over the synthesized backing.
- **Fallback:** without the bank, or with `BAND=off`, songs use the synthesized backing below. `SOUNDFONT` points to another `.sf2` file.

**ffmpeg** is found via `FFMPEG_PATH`, then `PATH`, then winget's install folder.

## Default voice: a real singer, UTAU voicebank (`src/synth/utau.js`)

When an UTAU voicebank is installed, the backend sings with real recorded singing. The default is the English ARPAsing bank **"Milk - English -"** in `singers/utau/voices/`. Its terms require the bank's name on published work, so every video shows `voice: Milk - English -`. Commercial use needs the author's approval. See `singers/utau/README.md` for the bank, its terms and how the engine works.

**How it works:**
- Each syllable becomes a chain of recorded transitions (`- k`, `k ae`, `ae t`, `t -`).
- The consonants lead in just before the beat, and the vowel lands on it and is held to the next syllable.
- Each recording is pitched onto the same pitch line as before: glides, phrase scoops and delayed vibrato.
- Notes are sung from the pitch folder recorded nearest to them (A3, F#4 or C5).
- The vocal EQ uses its "singer" tone (`vocalfx.js`), gentler than the TTS one.

**Why:** every text-to-speech version (below) kept sounding like speech bent into a melody: garbled, choppy, or mispronounced. The real singer, measured the same way (Whisper on 10 test messages):

| | Word-by-word TTS | Phrase TTS | UTAU singer |
|---|---|---|---|
| Sung words recognized (dry, repeatable) | 30% | 58% | 69% |
| Message words recognized (sample videos, full mix) | 41% | 50% | 66% |
| Held-note timbre change (dB per 10 ms) | 1.8 | 3.0 | 1.8 |

Renders are faster too, about 2–3.5 s per clip.

## Fallback voice: Piper + tuning (`src/synth/piper.js`)

Used when no UTAU bank is installed (or with `SINGER=piper`).

When `singers/piper/voices/en_US-ljspeech-medium.onnx` (and its `.json`) is present, the backend sings with it by default.

**The voice:** this is Piper's US English female LJSpeech voice. It was trained from scratch on the public-domain LJ Speech dataset, and the `rhasspy/piper-voices` repo is MIT-licensed; see `singers/piper/voices/MODEL_CARD`.

**Pipeline** (rebuilt 2026-10-22: spoken word by word, words came out mispronounced and the singing sounded cut and pasted):
1. **Text:** texting spellings become words ("dont" → "don't", "youre" → "you're", "idk" → "I don't know"), and acronyms are spelled out ("omg" → O-M-G). See `expandToken` in `src/syllables.js`.
2. **Phonemes:** CMUdict gives each word's ARPAbet phonemes. A few wrong entries are overridden ("memes"), and words it lacks go through English spelling rules ("bestie" → bes-tee). They are written the way espeak-ng writes American English, which is what the voice was trained on:
   - Reduced unstressed vowels: "bə-NA-nə", "NEV-ɚ".
   - A short final "ee": "HAP-i".
   - Tapped t/d: "PAR-ɾi".
   - Dictionary stress, so "the" stays "ðə".
   - A syllable on a long note (0.35 s or more) keeps its full vowel with secondary stress, so it isn't a quiet murmur.
3. **Speak whole phrases:** each phrase (notes with no rest between them) is spoken as one utterance, so words connect and are pronounced as in a sentence.
   - **Pace:** the voice speaks at the pace the notes need, up to 1.6× slower.
   - **Ending:** a throwaway " and." follows the last word, because this voice says the last word of a sentence in a creaky vocal fry that can't be tuned.
   - **Durations:** the voice model is patched in memory (`src/synth/onnxpatch.js`) to report each phoneme's duration and to take durations back. So every phoneme's place in the audio is known exactly, and the gaps between words are closed for legato.
4. **Sing in one pass:** one continuous PSOLA pass (`psolaAlong` in `src/synth/psola.js`) maps the spoken phrase onto the score and onto one pitch line for the whole vocal (`pitchContour`, below).
   - **Placement:** each vowel starts on its beat, and its onset consonants come just before at natural speed (at most 150 ms, or 45% of the gap). The vowel holds until the next syllable's consonants.
   - **No splices:** nothing is cut or crossfaded inside a phrase.
   - **Pitch labels:** the pitch detector is corrected with the phonemes, so vowels are always pitched and "s", "t", "k" never are.
5. **Sustain:** long notes play the vowel's attack and release at natural speed and hold on its steadiest loud stretch, read slowly back and forth (`sustainMap`).
   - "Loud" is judged against the vowel's typical level and needs at least 6 periods. Judged against the single loudest period, peaky vowels looped 1–2 periods 30–40 times a second and buzzed.
   - Held vowels are then evened out to one level (±5 dB).
   - Forcing vowels longer inside the voice was tried and dropped: it makes the voice fade into breath mid-vowel, and the loop turned that into a stutter.
6. **Level:** each syllable's vowel is evened out against the phrase (speech drops unstressed syllables 10 dB or more), and unvoiced onset consonants are lifted 3.5 dB.
7. **Vocal chain (`src/synth/vocalfx.js`):** high-pass, mud and mid cuts, presence boost, a light top-end exciter, a fast compressor and a small room reverb. It's tuned so the mix's band balance tracks the reference clips.

**Quality check** ("Pizza pasta I love you"):

| | Before | After |
|---|---|---|
| Harmonic purity of the tuning | 0.70 (buzz) | 0.99 |
| Gaps inside the phrase | 43 | 1 |
| Level clicks | — | 8 |

**Measured:** notes land within about 3 cents of the grid, with about 5 cents of spread and a median of about 370 Hz. That matches the reference clips: hard-tuned, 6–11 cents spread, 350–370 Hz.

**Singing performance:**
- **`SINGING_STYLE=natural` (default),** fitted to an original Ditty render (`../REFERENCE_ANALYSIS.md` section 7):
  - Notes sit flat on pitch and are joined by 60–140 ms S-curve glides centered on the beat, with a slight overshoot.
  - Each phrase scoops up about 1.5 semitones into its first note.
  - Notes of 0.5 s or more get a vibrato that starts about 0.4 s in, at about 5.9 Hz and about 1 semitone peak to peak, widening as it goes, with a matching swell in level.
- **`SINGING_STYLE=hardtune`:** the flat, stepped auto-tune of Ditty's faster songs, with a dip between notes.
- **Level:** a small accent where each vowel starts, no dip between joined notes, and the last vowel of a phrase dies away over 120 ms.
- **Timbre:** `VOICE_FORMANT` (default 1.08) raises the formants for a younger, brighter voice. At 1.12, Whisper understood clearly fewer words (see below).

**Measured against the original** (the same message, "He not like the banana. Angry cat no banana."):

| | Original Ditty | Before | Now |
|---|---|---|---|
| Arrangement | HE NOT LIKE THE BANANA ×3, ANGRY, CAT NO BANANA ×4 | "He He He not like like…", phrase twice | HE NOT LIKE THE BANANA ×3, ANGRY CAT, NO BANANA ×2 |
| Held notes | 0.5–1.1 s, melismas | none over 0.2 s | 0.4–1.1 s, melismas |
| Glides between notes | 40–140 ms S-curves | 60 ms | 60–140 ms S-curves |
| Vibrato on held notes | ~6 Hz, ~110 cents peak to peak | rarely triggered | ~5.9 Hz, ~80–100 cents |
| Harmonics-to-noise (voice) | — | 28 dB | 32 dB |
| Timbre wobble (spectral flux) | — | 2.8 dB | 1.1 dB |

**Clear lyrics:**
- **No overlap:** syllables never sing at the same time. Each one runs until the next one's consonants start, inside one continuous phrase.
- **Full consonants:** onset consonants keep their natural length (up to 150 ms, e.g. "str") and unvoiced ones are lifted 3.5 dB, since they carry most of what makes a sung word understandable.
- **Mix:** the reverb is light (0.07), the voice sits a little forward, and the backing ducks 3 dB while she sings.
- **Tone:** the original voice keeps harmonics 1–6 at about the same level, a bright, pressed singing tone, while the dry TTS reading voice is dominated by its first two. So the vocal EQ cuts low-mid body (-6 dB at 600 Hz) and lifts presence (+8 dB around 1.7 kHz). The backing gets -5 dB at 300 Hz and +3 dB above 5 kHz, matching the original's instrumental end card, plus a -3 dB dip around 3 kHz so it doesn't cover the consonants.

**Measured clarity:** tested with Whisper (`ggml-base.en`, offline) on 10 test messages, by how many sung words it transcribes back.
- **Dry vocal:** with Piper's randomness turned off so the runs are repeatable, recall was 23% before the first clarity fixes and 30% with them. The phrase singer is at 58%.
- **Full sample mixes:** message words recognized were 34%, then 41%, now 50%.
- **Steadiness:** held notes swing about 3.5 dB in level (median), the same as before. Timbre is a bit less steady than the word-by-word singer (3.0 vs 1.8 dB change per 10 ms).
- **Caveat:** Whisper is a speech recognizer and does poorly on sung, auto-tuned vocals in general. It gets 7% of an original Ditty clip. So treat these numbers as relative, not absolute.

**Clean sound** (no grit or glitches):
- **Master limiter:** a clean look-ahead limiter replaced the tanh saturation on the master and backing buses. Distortion on a 2× overload went from 13.5% to under 1%.
- **Fractional grains:** PSOLA places grains and pitch marks at fractional sample positions, and the pitch tracker corrects octave errors. Noise between harmonics on a held vowel dropped from -17.5 dB to about -29 dB.
- **Toned-down extras:** breath noise (`VOICE_BREATH`, now 0.015) and the exciter (`VOICE_EXCITER`, 0.1) were turned down. Grain wandering (`PSOLA_VARY=1`) is now off, since it adds rasp.
- **Master target:** about -15.5 LUFS with the true peak under -1 dBFS.

**Settings:**
- `PIPER_VOICE`: path to a different Piper `.onnx` voice, which needs its `.json` next to it. `PIPER_SPEAKER` sets the speaker id for multi-speaker voices.
- **License-clean alternatives** (checked 2026-10-21): `en_US-kristin-medium` (US female, LibriVox, public domain), `en_US-libritts_r-medium` (904 speakers, CC BY 4.0 with attribution) and `en_GB-alba-medium` (UK female, CC BY 4.0). Avoid `hfc_female`, which is NC-SA (non-commercial).
- `SINGER=placeholder`: forces the old tone synth. `SINGER=piper` and `SINGER=utau` force those singers.
- `SINGER_CMD`: still overrides everything.

**Speed:** a 16 s clip takes about 4–6 s on CPU. The first render after a start also loads the voice twice, once for each patch, which takes a few more seconds.

## Plugging in a real singer

Without the Piper voice, the built-in singer is a **placeholder**: vowel-shaped harmonic tones, so it sounds robotic. To use another synth such as DiffSinger, OpenUtau, NNSVS/ENUNU or Sinsy, write a wrapper script and set:

```bash
SINGER_CMD="python sing.py" npm start
```

**The contract:** `SINGER_CMD` gets JSON on stdin and must write a **16-bit PCM WAV at `sampleRate`** to stdout. The JSON looks like this:

```json
{ "sampleRate": 22050, "tempo": 100,
  "notes": [ {"lyric": "piz", "word": "pizza", "wordIndex": 0, "hold": false, "midi": 60, "startSec": 0, "durationSec": 0.6}, ... ] }
```

A note with `"hold": true` is a melisma: it carries on the syllable before it, at a new pitch.

The wrapper turns this into the synth's own input format (for example a MIDI or UST file with lyrics) and returns the rendered vocal. The backend still mixes it over the backing track.

## DiffSinger singer (`singers/diffsinger/`)

This is a `SINGER_CMD` wrapper that runs an OpenUtau-format DiffSinger voicebank's ONNX models directly with `onnxruntime-node`, so OpenUtau doesn't need to be installed.

```bash
SAMPLE_RATE=44100 DS_VOICEBANK="C:/path/to/voicebank" SINGER_CMD="node singers/diffsinger/sing.js" npm start
```

| Env var | Meaning |
|---|---|
| `DS_VOICEBANK` | Folder containing `dsconfig.yaml` (required) |
| `DS_VOCODER` | Folder containing `vocoder.yaml`, needed if the voicebank doesn't ship `dsvocoder/`. OpenUtau keeps shared vocoders in its Dependencies folder. |
| `DS_SPEAKER` / `DS_LANGUAGE` | Speaker and language (default `en`) for multi-speaker or multilingual voicebanks |
| `DS_STEPS` / `DS_DEPTH` | Diffusion steps (default 20) and shallow-diffusion depth (default 0.6) |
| `DS_ENERGY`, `DS_BREATHINESS`, `DS_VOICING`, `DS_TENSION` | Flat variance values, used only if the acoustic model asks for them |

**Pipeline:**
1. Each word is looked up in **CMUdict** (`data/`, BSD license), which gives ARPAbet phonemes, and split into syllables.
2. Phonemes are aligned to the notes. Leading consonants borrow time before the note, the vowel holds across melismas, and the coda goes at the end.
3. Frame durations and a pitch curve with glides and vibrato are built.
4. The acoustic model turns those into a mel spectrogram, and the vocoder turns that into a waveform.
5. The waveform is resampled to `SAMPLE_RATE`.

**Status:**
- This has been tested end to end through `onnxruntime-node` with toy ONNX models (`test/diffsinger.test.js`). It has **not** been run against a real voicebank yet.
- The voicebank's duration, pitch and variance models are **not** run. Durations and pitch come from the score, and variance curves are flat. Real voicebanks will work but sound plainer than in OpenUtau.
- The old-style (non variable-depth) `depth` input encoding is a best guess.

### Voicebank licensing (checked 2026-10-21)

Every voicebank sets its own terms, and the common ones conflict with running inside a custom engine or a public app:

| Voicebank | English | Terms found |
|---|---|---|
| Gahata Meiji (LUNAI Project) | yes, 1 of 16 languages, 330 MB | Non-commercial only. Commercial use needs written permission. **Prohibits "porting models to other engines … or modifying them" and reverse engineering**, which likely rules out this wrapper. |
| TIGER (tigermeat) | primary language; ships its own vocoder and duration/pitch models | Commercial use by paid license, derivatives forbidden. The full terms page couldn't be verified because the site was blocked as risky on this network. |
| Peiton | yes (ARPAbet) | Commercial use by paid license. Free-use terms not verified. |
| OpenVPI community vocoders | n/a | Weights are **CC BY-NC-SA 4.0**, so non-commercial use only. |

**Before a public revival:** get written permission from a voicebank's creator for use in a custom app, or train your own voicebank. DiffSinger's code is Apache-2.0, but you need your own consenting singer's recordings.

## Adding songs

Drop a JSON file into `songs/`, using the Ditty song-doc shape (`Song.section[0].harmony` and `orchestration[0].track[]`) plus a `melody` block:

```json
"melody": { "tempo": 100, "notes": [[60, 1], [60, 1], [67, 1]] }
```

Each note is `[midi, beats]`.

Use **original or public-domain** tunes only. Most of the original catalog (`../song_catalog.csv`) is licensed commercial music, and Zya's song docs and assets are their copyright, so they aren't copied here.

## Not done yet

- A licensed voicebank for the DiffSinger wrapper, plus its duration, pitch and variance models.
- The `ZyaClip` pattern (micro/short/full arrangement) is resolved but doesn't change the band's arrangement yet.
- A part-of-speech tagger for `pos`, which is always `"NN"`.
- Persistent storage: the render cache is in memory, last 100 renders.
- The social and feed routes (`/feed/*`, `/ditty/*`, `/account/*`).
