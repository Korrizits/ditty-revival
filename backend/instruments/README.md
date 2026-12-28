# Instrument samples

The backing uses **GeneralUser GS 2.0.3** by [S. Christian Collins](https://www.schristiancollins.com/). The [included bank](generaluser-gs/GeneralUser-GS.sf2) has 287 presets including 13 drum kits. The [SoundFont player](../src/synth/soundfont.js) reads the sample zones, envelopes, loops and pitch information from that file.

## Where the sounds come in

- The [band](../src/synth/band.js) and [arrangements](../src/synth/arrangements.js) schedule individual instruments against the score's chords. The 24 settings include pop, country, breakbeat, swing, waltz, jig, march, tango, klezmer, organ, chamber music and meter-specific variations.
- Instrument selection varies by arrangement. For example, pop uses finger bass and piano, country uses steel guitar and banjo, and tango uses bandoneon. Holiday tunes can add bells. The a cappella versions omit the band.
- [MIDI backing](../src/import/backing.js) follows the program and percussion events in the supplied file. In a score with chords and melody on the same track, the voice takes the top line. A separate backing recording can replace the instruments.
- Set `SOUNDFONT` to a compatible local GM SoundFont to use it instead. `BAND=off` disables this sample player. The built-in songs can use a synthesized fallback. Imported MIDI with instrumental backing requires the bank.

## Provenance

The original project supplied the bank from [the author's repository](https://github.com/mrbumpy409/GeneralUser-GS). The file is 32,319,396 bytes. Its SHA-256 checksum is `9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe`.

Keep the [full license](generaluser-gs/LICENSE.txt) with the bank. It covers music production, redistribution, modifications and the author's notes on sample provenance. Link to the [author's website](https://www.schristiancollins.com/) when featuring GeneralUser GS.
