# Song catalog

The revival backend has **38 songs** in `backend/songs/`. 30 come from Ditty's catalog (all public domain), and the other 8 are new. All are free to use.

The public-domain melodies are transcribed by hand in `backend/tools/build-songs.mjs`, which also holds Late Night Glow. Run `node tools/build-songs.mjs` to regenerate the song files. A test fails if the files go stale.

Every song plays over a band of real instrument samples in its style (pop, chill, anthem, country, waltz or jig; see `backend/README.md`). Old MacDonald is the country one. A song picks its style with `"backing": { "style": … }`; 3/4 songs get the waltz band and 6/8 songs the jig band.

## Added

**From Ditty's catalog (public domain)**

| Group | Songs |
|---|---|
| Nursery and folk | Alouette, Bingo (and Ditty's "Bingo, micro"), The Farmer in the Dell, Frère Jacques, If You're Happy and You Know It, La Cucaracha (and its two beat variants), Oh My Darling Clementine, Pop Goes the Weasel, Take Me Out to the Ball Game, Irish Washerwoman, Twinkle Twinkle Little Star |
| Hymns, holidays, bugle | Amazing Grace, Angels We Have Heard On High, Carol of the Bells, Jingle Bells, Joy to the World, O Christmas Tree, Twelve Days of Christmas, We Three Kings, We Wish You a Merry Christmas, Taps |
| Classical | Beethoven's 5th, Für Elise, Ode to Joy, Mozart's Symphony No. 40, Vivaldi's Spring (plus its micro and short variants), Bizet's Habanera, Verdi's La Donna è Mobile (plus micro and short), Haydn's Kaiserhymne (Ditty's "German anthem"), Berlioz's Witches' Sabbath (Dies irae) |

**New:**
- **Public domain:** Happy Birthday, Row Row Row Your Boat, Old MacDonald, In the Hall of the Mountain King, Can-Can, Yankee Doodle.
- **Original:** Text Me Back and Late Night Glow.

## Adding your own song

Write the song in this plain-text form, and it goes into `tools/build-songs.mjs`:

```text
Title: Late Night Glow
Mood: happy
Style: chill
Tempo: 120
Key: Am
Time: 4/4
Pickup: 0
Chords: Am:4 F:4 C:4 G:4
Melody: A3/0.5 C4/0.5 E4/1 G4/0.5 E4/0.5 -/1 | F4/0.5 A4/0.5 G4/1 E4/0.5 C4/0.5 -/1 | ...
```

- **Mood:** happy, sad, wacky, angry, christmas, halloween or stpatricksday. It sets the video colors.
- **Style:** pop, chill or anthem. 3/4 and 6/8 songs get a waltz or jig beat automatically.
- **Pickup:** the beats of lead-in before the first full bar.
- **Chords:** chord:beats. The allowed types are major, m, 7, m7 and maj7.
- **Melody:** note/beats. C4 is middle C; 1 beat is a quarter note and 0.5 an eighth. `-` is a rest, and `|` between bars is optional.
- **Lengths:** the melody and the chords must add up to the same whole number of bars.
- **Range:** keep notes between about G3 and D5.
- **Source:** the tune has to be an original or public domain.

## Not added

**1. Public domain, not added yet (23).** I didn't trust my transcription of the first 13. The last 10 were missing from the first extraction of Ditty's catalog:
- Night on Bald Mountain
- Brazilian National Anthem
- Dance of the Sugar Plum Fairy
- Waltz of the Flowers
- Danny Boy
- Dreidel Song
- Ein Prosit (Ditty's "Oktoberfest!")
- Funiculì Funiculà
- Haru Ga Kita
- Hava Nagila
- La Cumparsita
- Vesti la Giubba
- Tarantella
- 1812 Overture
- Aloha ʻOe
- Cielito Lindo
- Deck the Halls
- Silent Night
- Jack and Jill
- Pomp and Circumstance
- Toccata and Fugue in D minor (Ditty's "Phantom")
- La Borinqueña (Puerto Rico's anthem)
- Do Your Ears Hang Low? (Ditty's "Does Your _____ Hang Low?")

Ditty also had a short Bingo and an a cappella Beethoven's 5th, which are variants of songs we already have. A public-domain score or MIDI for any of these makes them quick to add.

**2. Copyrighted songs (143):** these need a music-publishing license to ship. Examples:
- Queen, Britney Spears, The Weeknd, Drake, Sia, Shakira, The Beatles, Maroon 5, Santana, Fetty Wap, Flo Rida, OneRepublic, Kenny Rogers
- All the John Williams Star Wars cues
- Ghostbusters, Monster Mash, Mr. Grinch, the Sesame Street "Mahna Mahna", Louie Louie
- Fortnite emotes: The Hype, Honey Cake, Old Goldy, The Fresh
- Chicken Dance (1950s), Guadalajara (1937) and Little Drummer Boy (1941), which are still under copyright

Melodies of copyrighted songs can't be recreated and shipped without permission. Chord progressions alone are generally not protected.

**3. Zya's own originals (63):**
- **Examples:** Good Day, Glitchin', Kung Fu, Bounze, Legendary, Psycho, Electric Sky, Gobbler's Delight, Letters From Camp, the "New Hip Hop" series, and New Town Road (named after Old Town Road).
- **Not recoverable:** their melodies and audio lived on Zya's servers and aren't in the APK. It has only each song's tempo, key, voice and pattern names.
- **Copyright:** they're Zya's work, so new originals in the same moods are the way to replace them.

**4. Political (2):** the Trump and Hillary campaign songs. They're left out, and the voicebank's terms forbid political content anyway.

The full list of all 271, with what each one is and whether the revival has it, is in `song_catalog.csv`.
