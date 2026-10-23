# Ditty output: reference analysis

Sources:
- Three original Ditty clips reposted by AntDude, austin and Capt. Lcd101 (ref1–ref3; the clips aren't in the repo), analyzed with ffmpeg: frame contact sheets at 2 fps, spectrograms, and a YIN pitch track.
- The style files inside the APK: `assets/Video/moodDefs.json`, `fontDefs.js`, `keywords.js`.

## 1. Who owns the original voice (licensing path)

- **Who built it:** **Voctro Labs, S.L.** (Barcelona), a spin-off of the Universitat Pompeu Fabra Music Technology Group. It "integrated singing voice synthesis technology and developed customized voices" for Ditty by Zya Music. Founders: Jordi Bonada, Jordi Janer (CEO), Merlijn Blaauw and Oscar Mayor.
- **Who owns Voctro now:** **Voicemod** acquired Voctro Labs, announced around **December 7–8, 2022**. The four-person team took over Voicemod's R&D, and Voctro's singing AI went into Voicemod's products.
- **Where the training data came from:** an MTG research paper thanks **Zya** "for providing the English datasets". So the singer recordings behind the English voice may belong to Zya, while the models and tech belong to Voctro, now Voicemod.
  - Rights could sit with either company, or with the original voice provider. Ask both.
- **Zya today:** it has ceased operations. Former CEO Matt Serletic is publicly listed as Dean of the University of Miami Frost School of Music, announced September 2026, so his official channels there are the route.

**Where to ask:**
- Voctro's site lists `info@voctrolabs.com`, `+34 931 587 637`, and C/ Pujades 74-80, 08005 Barcelona. The site looks unmaintained since about 2017.
- Voicemod's business/partnerships contact on voicemod.net is the active route, since they own Voctro.
- Ask specifically for: a license to the **"Ditty" English singing voice** (the custom Voctro voice built for Zya), for use in a text-to-song app, including whether Zya or the voice provider must also consent.

**The voice isn't anywhere to download.** It ran on Zya's servers and isn't in the APK. Voctro's public API (Voiceful) now returns 404.

## 2. What the audio is like

| Property | Observed |
|---|---|
| Container | H.264 480×480 square, 30 fps, AAC 44.1 kHz. Every clip is **≈15.9 s** long. |
| Voice | **Female, high.** Median f0 ≈ 350–370 Hz (F4–F#4); phrases reach about G#4–B4. |
| Tuning | **Hard-tuned.** Notes are flat lines in the spectrogram, with pitch deviation within a note about 10 cents and no vibrato. Note-to-note steps take under about 30 ms, so the pitch jumps instead of gliding. |
| Delivery | Clipped, one syllable per note, with short notes mostly 0.1–0.25 s. The text is crammed onto the song's rhythm. |
| Mix | The voice sits on top of a full, dense backing track. |

**What our backend gets wrong today:** the DiffSinger wrapper adds 50 ms glides and vibrato on long notes. Ditty had **neither** in these three clips. A fourth clip (section 7) shows that slower songs did glide and use vibrato.

## 3. Structure and timing

All three clips share the same structure:
1. **Word cards (about 0–12.5 s):** one lyric word or short group at a time, changing on the beat. One word stays on screen as long as it's sung.
2. **End card (last about 3.5 s):** the **whole message** stacked and centered in a bold sans font. The **last word is huge** on its own line, and one emphasis word appears in a script font. Examples:
   - "HER" in ref2 and "THEM" in ref3 are the huge last words.
   - In ref1, "I ACTUALLY *HATE* VIDEO GAMES. LIKE. COMMENT. SUBSCRIBE." has "HATE" in script.
3. **Watermark:** a white `ditty.it` wordmark sits bottom-right on every frame.
4. **Background:** the user's video or GIF plays full-bleed behind the text (ref2, ref3). With no media, flat palette colors and shape animations fill the frame (ref1).

Some words appear repeated, like "BEE BEE BEE", "NEVER ×9" and "A A A". That matches the **Stack** and **Grid** word animations, so it's probably visual repetition. I can't tell from the frames whether the word was also *sung* repeatedly.

## 4. Visual system (from `moodDefs.json` plus the frames)

**Fonts.** Primary fonts are bebas_neue, moam, montserrat, static, brawls and blackout. Secondary (accent) fonts are againts, alfa_slab, innocents, jack_script, basic_instinct and spacethink. Holiday moods swap these, for example creepster and butcherman for halloween.
- Bebas Neue, Montserrat, Alfa Slab One, Bungee, Creepster, Butcherman, Pirata One, Piedra and Jolly Lodger are **open (OFL) Google Fonts**.
- The others need a license check or a lookalike.

**Word animations.** PopIn, OffsetScale, OffsetSlide, Stack, FlyByWordsLightspeed, MoveToCenterLightspeed, DataReveal, Vibration, Unwipe, Grid, InOut, ScaleVibrate, LoudText. The frames show these effects:
- Stacked outline echoes in cyan/black ("EMMY", "THEM")
- An RGB-split glitch ("SUBSCRIBE", "FUNNY")
- A 3×N tiled grid in alternating palette colors ("GAMES", "NEVER")
- A red/white color flash ("BEE")
- Small caps labels on a colored bar ("ACTUALLY", "BLESSING")

**Background animations.** Cross, Plus and Circle stagger-scales, TuneOut, SquareRotation, Curtains, XOut, Slits, BallBounce, CrossSlits, AsteriskShapeAbrupt, ParticleRain, ColorWheel, UIGrid and SquareRipple. The frames show:
- A giant letter or color-block wipe (the "E" in ref2)
- Cross shapes, a rotating square and diagonal X lines (ref1)

**Palettes.** Each mood has a few 4-color palettes. For example, happy has `#F2D45A #FB2834 #55D3EB #031F9D`, and sad has `#2D0830 #78C6A4 #6E748E #462C60`. Ref1's mustard, navy and plum look like the default style.

## 5. Changes to make (in priority order)

**Status (2026-10-21):**
- **Done:** items 1–5. See `backend/README.md` under "Matching the original output". Sample renders are in `samples/`.
- **Added beyond the list:** the word-repeat fill from section 3. It turned out to be sung, not just visual, since about 14 syllables filled about 12.5 s.
- **Item 6 (backing tracks):** done with synthesized original tracks. Pop, chill and anthem styles land at -13.7 LUFS with LRA 2.0, against the references' -14.1 to -14.4 LUFS and LRA 1.5–2.0.
- **Still open:** a licensed voice.

1. **Pitch → hard-tune.**
   - Remove vibrato and the 50 ms glide in `singers/diffsinger/align.js`.
   - Use about 20 ms steps and flat notes, so the f0 snaps to the exact MIDI pitch.
   - For an extra "auto-tune" edge, pull the vocoded output toward the note pitch.
2. **Voice range.** Default the melody transpose so vocals sit around F4–B4, and pick a **female** voicebank.
3. **Delivery.** Add a fast, clipped melody template style with 0.1–0.25 s notes, one syllable each. This needs a much shorter consonant budget (about 30–40 ms) than the current 70 ms.
4. **Length.** Target ≈16 s total: the sung part plus a ≈3.5 s end card. Return `.mp4`, now that ffmpeg is installed.
5. **Video renderer** (new; the original did this on the phone):
   - 480×480 at 30 fps.
   - One word per sung word, using the timing JSON's `startTime`/`endTime`.
   - A random primary font per word, plus an accent font for one emphasis word.
   - The mood palette, and the word and background animation sets above.
   - The end card with the giant last word.
   - A corner watermark with **your own brand**, not "ditty.it".
6. **Backing tracks.** These need original or licensed instrumentals with a dense pop mix like the references. The current chord pad is far too thin.

## 6. Not copied

- Zya's song audio, fonts with unclear licenses, and the `ditty.it` watermark aren't copied. The plan above reimplements the *style* using open fonts and your own branding.
- The voice stays a placeholder or an open voicebank until a license comes through. I didn't clone it from the reference clips.

## 7. A fourth clip: the legato, melismatic style (2026-10-22)

**Source:** an original Ditty render reposted to TikTok and supplied by the user. It's 360×360 at 30 fps, 19.8 s long, with the `ditty.it` watermark and the usual end card. The message is "He not like the banana. Angry cat no banana."
- **Tools:** frames at 5 fps for word timing. Pitch came from a harmonic-summation tracker with a Viterbi path, robust to the backing track (`vocalstats.mjs`), and was checked by drawing the tracked harmonics on the spectrogram.

**Arrangement:** HE (0.6–1.4 s) · NOT · LIKE · THE · BANANA ×3 (3.8–5.5 s) · rest · ANGRY (7.0–7.9 s) · rest · CAT · NO · BANANA ×3–4 (9.8–12.3 s) · end card.
- **Repeats:** the sentence-final noun is repeated. The first word isn't stuttered and the phrase isn't sung again.
- **Pacing:** there are about 29 sung syllables in about 11.7 s, with rests between sentences.
- **Melismas:** "HE" is held over 2–3 notes.

**Pitch:**

| Property | Observed |
|---|---|
| Range | median MIDI 66 (F#4), mostly 63–73 |
| Notes | flat on pitch (within ±5 cents) before any vibrato; held notes 0.5–1.1 s |
| Transitions | 40–140 ms S-curve glides, small overshoot (~20 cents) after a step |
| Phrase starts | scoop up ~2 semitones over ~100–140 ms |
| Vibrato | only on notes ≳0.6 s, starting ~0.5 s in; ~6 Hz, ~110–130 cents peak to peak, widening |

**Tone:** all four clips share the same band balance: a dip around 650–800 Hz and peaks at 1 kHz and 2 kHz. Per harmonic, the voice keeps harmonics 1–6 at about the same level, a bright, pressed singing tone. A dry TTS reading voice is dominated by its first two harmonics.

**What changed in the backend:** see `backend/README.md`, "Fill" and "Singing performance".
- **Fill:** sentence-final words are repeated, and spare notes become melismas aligned to melody phrases.
- **Pitch:** one continuous pitch line with S-curve glides, phrase scoops and delayed deep vibrato.
- **Sustain:** vowels are sustained on their steadiest stretch instead of being slowed down.
- **Tone:** the vocal EQ was fitted to the clips' harmonic profile.
- **Default song:** "Text Me Back" (our own tune) got a singable melody with long cadence notes.

**Not copied:** the clip's melody and backing (Zya's song) and the voice itself. Matching the voice needs a license from Voicemod/Voctro (section 1).
