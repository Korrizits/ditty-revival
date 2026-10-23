# UTAU voicebank singer

The default singer, `src/synth/utau.js`, sings with an **UTAU voicebank**: real recorded singing, not text-to-speech. It renders English **ARPAsing** banks the way UTAU does.

- **Recordings:** a bank is a set of recorded transitions named in ARPAbet, such as `- k`, `k ae`, `ae t`, `t -` and `ay er`. Each one's `oto.ini` line gives:
  - its place in its WAV: offset and cutoff;
  - how much of its start is fixed consonant;
  - which point lands on the beat: preutterance;
  - how much of it crossfades with the sound before: overlap.
- **Syllables:** each sung syllable becomes a chain of these transitions. The consonants lead in just before the beat (squeezed when the note is quick), and the vowel lands on the beat. The vowel is held until the next syllable's consonants. The PSOLA sustain takes care of that hold.
- **Pitch:** every recording is pitched onto the melody's pitch line, with its glides and vibrato. A note is sung from the pitch folder recorded nearest to it.
- **Fallbacks:** missing transitions fall back to simpler ones. `ae t` becomes `ae -`, `k ae` becomes `- ae`, and `s t` becomes `s -` + `- t`.

`UTAU_VOICE` points to another bank: a folder with `prefix.map` and one folder per pitch, or a single `oto.ini`. `SINGER=piper` or `SINGER=placeholder` forces the other singers.

## Installed bank: "Milk - English -"

`voices/milk-en/Milk - English -/` holds the English ARPAsing bank by Xepheris (oto by Infoholic and Gehenna). It was downloaded on 2026-10-22 from the author's site, https://xepheris.wixsite.com/milk/milk-english (`Milk - English -.rar`, 348 MB). The bank is about 520 MB unpacked, with pitch folders A3, F#4 and C5 plus Falsetto, Power, Whisper and Breaths. The renderer uses A3, F#4 and C5.

**Its terms of use** (in full in `voices/milk-en/Milk - English -/readme.txt`):
- **Attribution:** published work using the voicebank must state its name, exactly `Milk - English -`. The video renderer puts `voice: Milk - English -` on every clip.
- **Commercial use:** needs the author's individual approval. Contact @Xepheris.
- **Content:** political content is not allowed. Criminal or illegal content, explicit underage sexual content, and bigotry or hateful content are prohibited outright.
- **Editing:** the recordings may only be cleaned or enhanced. Configuration files may be edited. Porting to singing synthesizers other than UTAU is explicitly allowed. The engine reads the WAVs as they are, and nothing in the bank is modified.
- **Sharing:** rendered vocals may be shared freely. The bank may be redistributed, crediting its name and author and stating any changes.
