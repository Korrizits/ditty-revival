# Songs and recordings

[Discover](http://localhost:8080/#discover) has **75 playable arrangements from 64 scores**. Choose a song there or tap a song title in the composer. Every built-in score has a cover and a default vocal role. Open the microphone to audition another singer with the same message.

## Try the original songs

Choose **Originals** in the song picker. Try the default voice first, then keep the same text and switch singers to compare.

| Song | Singer | Tempo | What to listen for |
| --- | --- | ---: | --- |
| Left on Read | Pop | 132 BPM | Two held words start the hook. Short syllables follow the bounce of the drums. |
| Last Train Home | Tenor | 101 BPM | The guitar answers the lower voice. An echo follows the beat. |
| Echo Room | Bright | 114 BPM | An unaccompanied alto sings into a long reverb. Try a full sentence. |
| Curtain Call | Opera | 118 BPM | An orchestral backing and a wide, continuous vibrato. |
| Curtain Call (Soprano) | Soprano | 108 BPM | A shorter take with a high lead and a quicker vibrato. |
| Text Me Back | Pop | 128 BPM | A quick message can trigger the stepped Hard tune delivery. |
| Late Night Glow | R&B | 120 BPM | Long slides and a delayed answer from the lead. |

## What's in the archive

The [catalog](song_catalog.csv) lists **271** entries from Ditty. It includes identifiers, artists, moods, keys, tempos and singer names. The original service supplied the recordings separately. Here is how the archive works in this version.

| Listings | In the app |
| ---: | --- |
| 62 | Linked to local arrangements. The archive and song picker point to the same performances. |
| 207 | Require a file. These include 143 commercial titles, 63 Zya originals and the Dreidel Song, for which I couldn't verify an early score. |
| 2 | Listed only. The original project's two exclusions are retained. |

The 62 include the original `beethoven5th_trigger` identifier, which opens Symphony No. 5. The 52 base tunes have ten additional versions. Amazing Grace and Symphony No. 5 have a cappella versions. Bingo, La Donna and Spring have short and micro cuts. La Cucaracha has Beat and Low Rider arrangements. Durations are estimates based on the clip format.

Thirteen arrangements sit outside the archive. Six are Happy Birthday, Row Row Row Your Boat, Old MacDonald, In the Hall of the Mountain King, Can-Can and Yankee Doodle. The seven originals above include both versions of Curtain Call.

## Add a song from this device

1. Open **My Songs** or select an archive listing that needs a file. Choose a melody or use **Hum** on a browser with microphone recording. Only use material you have permission to use.
2. Set the starting time in seconds. For a recording, enter its tempo. For a MIDI file, tap play once to analyze it, then choose a different track if the app picked the wrong part.
3. Choose vocals alone, MIDI instruments or the original recording underneath. To use a separate backing, pick an audio file aligned to the same timeline as the lead. The same starting point applies to both files.
4. Play the result. Check the detected note count and syllable limit, then press **Add to My Songs**. The app remembers your source in the current browser. Removing an import leaves any saved videos intact.

**MIDI** accepts Standard MIDI Files of type 0 or 1, up to 1.5 MB, with ticks per beat. The importer preserves note onsets through tempo changes and selects a single line for the voice. It can keep the remaining chord tones, other parts, instrument programs and drums. It skips long MIDI intros and leaves up to 450 ms before the first sung note.

**Recordings** can be WAV, MP3, M4A, AAC, FLAC, OGG, WebM or MP4. Use a clear single voice or instrument. For a hum, leave a small gap between repeated notes. The pitch tracker can confuse a full band or chord with a single note. To use a full mix as backing, supply a separate lead as the melody.

**Limits** are 50 MB combined and a start time between 0 and 3,600 seconds. The app reads up to 12.4 seconds of lead and 15.9 seconds of backing. It needs 2 to 160 notes spanning at least half a second. Long messages may need shortening to fit. Matching an archive entry supplies its title, default recording tempo, mood and singer. All imported notes and backing come from your files.

**Vocal range** defaults to **Keep original octave**. Classic singers keep the melody in its original register between G2 and G5 (MIDI 43–79). If necessary, Ditty moves the whole line by one or more octaves to fit and shows the shift in the preview. For a wider melody, try a shorter section or **Fit to singer**. Earlier imports retain their original singer-based range setting.

## Move an imported song to another device

1. In **My Songs**, press the download arrow beside an imported song. Choose the singer to use on the other device, then press **Save .ditty file**. You can rename the file as long as you keep the `.ditty` extension.
2. On the other device, open **My Songs → Import a song → Choose melody** and select the file. Check the preview, then press **Add to My Songs**. An unavailable guest singer falls back to **Match the song**.

The file includes the **entire original melody and optional backing**, including audio outside the preview. Check that you have permission before sharing it. It also stores the title, archive association, start time, tempo, melody track, accompaniment, vocal range and singer choice. It leaves your message, videos and singer software on your device.

Both devices need a version of Ditty that supports song files. The receiving device analyzes the original files locally, so it must support their formats. For transfers to iPhone, prefer MIDI or WAV over a browser-specific recording format.

## Score sources

The [original repository](https://github.com/Korrizits/ditty-revival/tree/5f2b298/backend) supplied 38 scores. The [other 22](backend/songs/historic.js) use the following historical editions. Each entry is a short passage arranged for this app. The band plays its own accompaniment using [GeneralUser GS](backend/instruments/README.md).

| Tune | Historical score or catalog record |
| --- | --- |
| 1812 Overture | [1812 Overture, op. 49, ed. Martin Schmeling, Breitkopf & Härtel, Orch.B. 2710, Violin I, mm. 380–387 (c. 1910)](<https://imslp.org/wiki/1812_Overture,_Op.49_(Tchaikovsky,_Pyotr)#IMSLP40750>) |
| Aloha ʻOe | [Aloha Oe, Pacific Music Co., San Francisco, chorus, p. 4 (1890)](<https://commons.wikimedia.org/wiki/File:Aloha_oe_song_03.png>) |
| Brazilian National Anthem | [Hymno Nacional Brazileiro, Theodoro Braga, vocal entrance, scan leaves 4 and 6 (1922)](<https://commons.wikimedia.org/wiki/File:Hymno_Nacional_Brazileiro_(Theodoro_Braga)_1922.pdf>) |
| Cielito Lindo | [Cielito Lindo (Beautiful Heaven), Miller Music Corporation, plate 694-4, p. 5 (1923)](<https://web.ocpl.org/sheetmusic/viewfile.php?id=Cielito_lindo.pdf#page=5>) |
| Dance of the Sugar Plum Fairy | [The Nutcracker Suite, Op. 71a, Schirmer vol. 1447, Esipoff and Deis, p. 16, bars 5–8 (1922)](<https://archive.org/details/nutcrackersuiteo00tcha/page/16/mode/1up>) |
| Danny Boy | [Danny Boy, Boosey & Co., plate 2235-4, p. 2 (1913)](<https://commons.wikimedia.org/wiki/File:Danny_Boy_p4_-_sheet_music_1.jpg>) |
| Deck the Halls | [Welsh Melodies with Welsh and English Poetry, vol. 2, no. 15, Nos Galan, John Thomas, p. 139 (1862)](<https://commons.wikimedia.org/wiki/File:Original_printed_version_of_Deck_the_Hall_with_Boughs_of_Holly.pdf>) |
| Does Your \_\_\_\_\_ Hang Low? | [Turkey in the Straw, arr. A. J. Weidt, Walter Jacobs, plate 4779-1, finger style, first strain (1923)](<https://archive.org/details/turkey-in-the-straw-a.-j.-weidt>) |
| Funiculì, Funiculà | [Funiculì-Funiculà, G. Schirmer, plate 4457, p. 7 (1886)](<https://archive.org/details/funiculfunicul00denz/page/7/mode/1up>) |
| Haru Ga Kita | [尋常小学読本唱歌, 春が來た, Japanese Ministry of Education, Meiji 43 (1910), original print reproduced by Sayuri Ikeda](<https://www.ne.jp/asahi/sayuri/home/doyobook/doyo00okano.htm#harugakita>) |
| Hava Nagila | [Ha-vah Na-gi-lah, Thelma Goldfarb, Echoes of Palestine, Brooklyn, p. 54, both endings of the opening strain (1929)](<https://www.zemereshet.co.il/UserFiles/Image/notes/hava_nagila_1271_3.jpg>) |
| Jack and Jill | [Our Old Nursery Rhymes, Alfred Moffat, Augener, p. 43 (1911)](<https://www.gutenberg.org/cache/epub/61009/pg61009-images.html#JACK_AND_JILL>) |
| La Borinqueña | [La Borinqueña, Porto Rican National Air and Dance, arr. W. S. Ripley, Carl Fischer No. 554, solo B-flat cornet, Allegro molto (1899)](<https://bandmusicpdf.org/laborinquena/>) |
| La Cumparsita | [Pampa 3177, 88-note paper roll, Biblioteca Nacional de España RP/5194 (c. 1917, Autores.uy 15825)](<https://autores.uy/obra/15825>) |
| Night on Bald Mountain | [Une nuit sur le mont chauve, ed. N. Rimsky-Korsakov, V. Bessel plate 1538, pp. 7–8 (1886), IMSLP 139196](<https://imslp.org/wiki/Special:ReverseLookup/139196>) |
| Oktoberfest! | [Burschenliederbuch, 4th ed., no. 152, Ein Prosit der Gemütlichkeit, pp. 208–209, refrain (1910)](<https://commons.wikimedia.org/wiki/File:Ein_Prosit.jpg>) |
| Phantom | [Toccata and Fugue in D minor, arr. C. Tausig, Rafael Joseffy’s Concert Repertoire I, no. 6, J. O. von Prochazka, opening Adagio (1885)](<https://www.loc.gov/item/2023855400/>) |
| Pomp and Circumstance | [Land of Hope and Glory, Boosey & Co., plate 1978-9, p. 9, chorus (1902)](<https://archive.org/details/SM002155>) |
| Silent Night | [The Popular Hymnal, no. 318, Silent Night! Holy Night! (1918)](<https://hymnary.org/hymn/PH1918/318>) |
| Tarantella | [Soirées musicales, no. 8, La danza (Tarantella napoletana), Schott’s Söhne, plate 4267.8, pp. 24–25 (c. 1835)](<https://archive.org/details/imslp-musicales-rossini-gioacchino>) |
| Vesti La Giubba | [Arioso (Canio) from Pagliacci, G. Schirmer, plate 19778, p. 3, Adagio (1906)](<https://archive.org/details/otufm-01-8-62>) |
| Waltz of the Flowers | [The Nutcracker Suite, Op. 71a, Schirmer vol. 1447, Esipoff and Deis, p. 34, dolce cantando (1922)](<https://archive.org/details/nutcrackersuiteo00tcha/page/34/mode/1up>) |

For La Cumparsita, see also the [scan of the piano roll in the Spanish national library](https://archive.org/details/RP5194).

## Development

The server compiles [scorebook.js](backend/songs/scorebook.js) and the two JSON scores in [backend/songs](backend/songs/), then [applies the catalog](backend/src/catalog.js). It uses each listing's tempo, transposes the tune to its tonic and selects a vocal register. The backing follows the transposition. The band has [24 arrangement settings](backend/src/synth/band.js) including meter variants.

For a new original, supply a unique ID, title, key, tempo, mood, style, chord progression and lead line in the scorebook. Its header explains beat lengths, pickups and rests. Cover assignments are in [the song picker](web/song-list.js). Run `npm test` to check the arrangements and `npm run build:songs` to export the compiled documents into `dist/songs/`. The server doesn't require that generated directory.
