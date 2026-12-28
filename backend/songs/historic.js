// Lead lines read from the indicated public-domain print editions.
// The code supplies a short loop, chord reduction and local arrangement.
// Keep the source next to the score so a new transcription can be checked.
export const HISTORIC = [
  {
    id:'deckthehalls', title:'Deck the Halls', mood:'christmas', style:'pop', tempo:116, key:'F',
    edition:'Welsh Melodies with Welsh and English Poetry, vol. 2, no. 15, Nos Galan, John Thomas, p. 139 (1862)',
    url:'https://commons.wikimedia.org/wiki/File:Original_printed_version_of_Deck_the_Hall_with_Boughs_of_Holly.pdf',
    chords:'F:2 C:2 | F:4 | C7:2 F:2 | F:1 C:1 F:2',
    melody:'C5/1.5 Bb4/.5 A4/1 G4/1 | F4/1 F4/1 A4/1 F4/1 | '+
      'G4/.5 A4/.5 Bb4/.5 G4/.5 A4/1.5 G4/.5 | F4/1 E4/1 F4/2',
  },
  {
    id:'silentnight', title:'Silent Night', artist:'Franz Gruber', mood:'christmas', style:'lullaby', tempo:170, key:'C', meter:'6/8',
    edition:'The Popular Hymnal, no. 318, Silent Night! Holy Night! (1918)',
    url:'https://hymnary.org/hymn/PH1918/318',
    chords:'C:3 C:3 G7:3 C:3 | F:3 C:3 F:3 C:3 | G7:3 C:3 C:1.5 G7:1.5 C:3',
    melody:'G4/.75 A4/.25 G4/.5 E4/1.5 | G4/.75 A4/.25 G4/.5 E4/1.5 | D5/1 D5/.5 B4/1.5 | C5/1 C5/.5 G4/1.5 | '+
      'A4/1 A4/.5 C5/.75 B4/.25 A4/.5 | G4/.75 A4/.25 G4/.5 E4/1.5 | '+
      'A4/1 A4/.5 C5/.75 B4/.25 A4/.5 | G4/.75 A4/.25 G4/.5 E4/1.5 | '+
      'D5/1 D5/.5 F5/.75 D5/.25 B4/.5 | C5/1.5 E5/1.5 | C5/.75 G4/.25 E4/.5 G4/.75 F4/.25 D4/.5 | C4/3',
  },
  {
    id:'dannyboy', title:'Danny Boy', artist:'Frederic E. Weatherly', mood:'stpatricksday', style:'ballad', tempo:127, key:'D', pickup:1.5,
    edition:'Danny Boy, Boosey & Co., plate 2235-4, p. 2 (1913)',
    url:'https://commons.wikimedia.org/wiki/File:Danny_Boy_p4_-_sheet_music_1.jpg',
    chords:'D:4 G:4 D:4 A:4',
    melody:'C#4/.5 D4/.5 E4/.5 | F#4/1.5 E4/.5 F#4/.5 B4/.5 A4/.5 F#4/.5 | E4/.5 D4/.5 B3/1.5 D4/.5 F#4/.5 G4/.5 | '+
      'A4/1.5 B4/.5 A4/.5 F#4/.5 D4/.5 F#4/.5 | E4/2.5',
  },
  {
    id:'jackandjill', title:'Jack and Jill', mood:'angry', style:'anthem', tempo:100, key:'C', meter:'6/8',
    edition:'Our Old Nursery Rhymes, Alfred Moffat, Augener, p. 43 (1911)',
    url:'https://www.gutenberg.org/cache/epub/61009/pg61009-images.html#JACK_AND_JILL',
    chords:'C:3 C:3 G7:3 C:3 | C:3 F:3 G7:3 C:3',
    melody:'G4/1 G4/.5 G4/1 G4/.5 | C5/1 C5/.5 C5/1 C5/.5 | D5/1 D5/.5 D5/1 D5/.5 | E5/1.5 C5/1 -/.5 | '+
      'G4/1 G4/.5 G4/1 G4/.5 | A4/1 A4/.5 A4/1 A4/.5 | G4/1 F4/.5 E4/1 D4/.5 | C4/1.5 C4/1 -/.5',
  },
  {
    id:'alohaoe', title:'Aloha ʻOe', artist:'Liliʻuokalani', mood:'happy', style:'island', tempo:160, key:'G', pickup:1.5,
    edition:'Aloha Oe, Pacific Music Co., San Francisco, chorus, p. 4 (1890)',
    url:'https://commons.wikimedia.org/wiki/File:Aloha_oe_song_03.png',
    melody:'G4/.5 G4/.5 F#4/.5 | E4/1 G4/1 C5/.5 E4/.5 E4/.5 E4/.5 | D4/1 G4/1 B4/1 G4/.5 G4/.5 | '+
      'F#4/.5 F#4/.5 F#4/.5 G4/.5 A4/.5 G#4/.5 A4/.5 C5/.5 | B4/2 G4/1 -/.5 F#4/.5 | '+
      'E4/1 G4/1 C5/1.5 E4/.5 | D4/.5 D4/.5 G4/.5 G4/.5 B4/1.5 G4/.5 | F#4/1.5 G4/.5 B4/.5 A4/1 F#4/.5 | G4/2.5',
    chords:'C:4 G:4 D7:4 G:4 | C:4 G:4 D7:4 G:4',
  },
  {
    id:'cielitolindo', title:'Cielito Lindo', artist:'C. Fernandez', mood:'happy', style:'ranchera', tempo:100, key:'D', meter:'3/4',
    edition:'Cielito Lindo (Beautiful Heaven), Miller Music Corporation, plate 694-4, p. 5 (1923)',
    url:'https://web.ocpl.org/sheetmusic/viewfile.php?id=Cielito_lindo.pdf#page=5',
    melody:'F#5/3 | E5/2 D5/1 | B4/6 | E5/3 | E5/2 D5/1 | F#5/1 D5/4 A4/1 | '+
      'B4/1 -/1 A4/1 | B4/1 B4/1 A4/1 | G5/1 G5/1 E5/2 C#5/1 A4/1 | '+
      'B4/1 B4/1 A4/2 A4/1.5 G4/.5 | F#4/.5 E4/.5 D4/4 -/1',
    chords:'D:3 D7:3 G:6 | A7:6 D:6 | D:6 A7:6 | A7:6 D:6',
  },
  {
    id:'danceofthesugarplum', title:'Dance of the Sugar Plum Fairy', artist:'Pyotr Tchaikovsky', mood:'happy', style:'lullaby', tempo:123, key:'Em',
    edition:'The Nutcracker Suite, Op. 71a, Schirmer vol. 1447, Esipoff and Deis, p. 16, bars 5–8 (1922)',
    url:'https://archive.org/details/nutcrackersuiteo00tcha/page/16/mode/1up',
    melody:'-/.5 G5/.25 E5/.25 G5/.5 F#5/.5 | D#5/.5 E5/.5 D5/.25 D5/.25 D5/.5 | '+
      'C#5/.25 C#5/.25 C#5/.5 C5/.25 C5/.25 C5/.5 | B4/.25 E5/.25 C5/.25 E5/.25 B4/.5 -/.5',
    chords:'Em:2 B7:1 Em:1 | A:1 Am:1 Em:1 B7:1',
  },
  {
    id:'waltzoftheflowers', title:'Waltz of the Flowers', artist:'Pyotr Tchaikovsky', mood:'happy', style:'chamber', tempo:111, key:'D', meter:'3/4',
    edition:'The Nutcracker Suite, Op. 71a, Schirmer vol. 1447, Esipoff and Deis, p. 34, dolce cantando (1922)',
    url:'https://archive.org/details/nutcrackersuiteo00tcha/page/34/mode/1up',
    melody:'A3/1 D4/1 F#4/1 | G4/2.75 F#4/.25 | D4/6 | A3/1 D4/1 F#4/1 | G4/1 F#4/1.75 E4/.25 | A4/2 D4/1 | '+
      '-/1 A3/.5 B3/.5 C#4/.5 D4/.5 | D#4/.5 F#4/.5 D#4/.5 F#4/.5 E4/.5 -/.5 | -/1 C4/.5 D4/.5 D#4/.5 E4/.5 | '+
      'F#4/.5 A4/.5 F#4/.5 A4/.5 G4/.5 -/.5 | -/1 E4/.5 F#4/.5 G4/.5 A4/.5 | '+
      'A#4/.5 C#5/.5 B4/.5 A#4/.5 B4/.5 C#5/.5 | E5/.5 D5/.5 C#5/.5 D5/.5 B4/.5 G4/.5 | F#4/2 E4/1.5 | Eb4/.5 D4/.5 B3/.5 A3/.5 Ab3/.5',
    chords:'D:3 Gm:3 D:6 | D:3 Gm:1 B7:2 A7:3 D:3 | B7:3 Em:3 D7:3 G:3 | F#7:3 Bm:3 A7:6',
  },
  {
    id:'funiculi', title:'Funiculì, Funiculà', artist:'Luigi Denza', mood:'wacky', style:'jig', tempo:135, key:'Eb', meter:'6/8',
    edition:'Funiculì-Funiculà, G. Schirmer, plate 4457, p. 7 (1886)',
    url:'https://archive.org/details/funiculfunicul00denz/page/7/mode/1up',
    melody:'D5/1.5 C5/.5 -/1 | D5/1.5 C5/.5 -/1 | Eb5/1 D5/.5 C5/1 Eb5/.5 | Bb4/.5 -/.5 G4/.5 G4/1 G4/.5 | '+
      'G4/1 G4/.5 G4/1 G4/.5 | G4/1 G4/.5 G4/1 G4/.5 | G4/1 G4/.5 G4/1 G4/.5 | Eb5/3 | '+
      'F5/1 Eb5/.5 C5/1 Eb5/.5 | Bb4/.5 -/.5 G4/.5 G4/1 Ab4/.5 | Bb4/1 Ab4/.5 G4/1 F4/.5 | Eb4/.5 -/2.5',
    chords:'Bb7:6 Eb:3 Eb:3 | Eb:3 C7:3 Eb:3 Eb:3 | Ab:3 Eb:3 Bb7:3 Eb:3',
  },
  {
    id:'1812overture', title:'1812 Overture', artist:'Pyotr Tchaikovsky', mood:'angry', style:'anthem', tempo:190, key:'Eb',
    edition:'1812 Overture, op. 49, ed. Martin Schmeling, Breitkopf & Härtel, Orch.B. 2710, Violin I, mm. 380–387 (c. 1910)',
    url:'https://imslp.org/wiki/1812_Overture,_Op.49_(Tchaikovsky,_Pyotr)#IMSLP40750',
    melody:'Eb5/.5 Bb4/.25 Bb4/.25 Eb5/.5 F5/.5 G5/.5 F5/.5 Eb5/.5 F5/.5 | G5/.5 -/.5 Eb5/.5 -/.5 Eb5/2 | '+
      '-/.5 Bb4/.25 Bb4/.25 Eb5/.5 F5/.5 G5/.5 F5/.5 Eb5/.5 F5/.5 | G5/.5 -/.5 Eb5/.5 -/.5 Eb5/2 | '+
      '-/.5 C5/.25 C5/.25 F5/.5 G5/.5 F5/.5 C5/.5 Ab4/.5 C5/.5 | F5/.5 C5/.5 Ab4/.5 C5/.5 F5/2 | '+
      '-/.5 Bb4/.25 Bb4/.25 Eb5/.5 F5/.5 Eb5/.5 Bb4/.5 G4/.5 Bb4/.5 | Eb5/.5 Bb4/.5 G4/.5 Bb4/.5 Eb5/2',
    chords:'Eb:4 Eb:4 Eb:4 Eb:4 | Fm:4 Fm:4 Eb:4 Eb:4',
  },
  {
    id:'pompcircumstance', title:'Pomp and Circumstance', artist:'Edward Elgar', mood:'happy', style:'march', tempo:87, key:'C',
    edition:'Land of Hope and Glory, Boosey & Co., plate 1978-9, p. 9, chorus (1902)',
    url:'https://archive.org/details/SM002155',
    melody:'C5/1.5 C5/.5 B4/.5 C5/.5 D5/1 | A4/2 G4/2 | F4/.5 F4/1.5 E4/.5 F4/.5 G4/1 | D4/4 | '+
      'E4/2 F#4/.5 G4/1 A4/.5 | D5/2 G4/3 | C5/.5 C5/.5 C5/.5 B4/1 A4/.5 | G4/4',
    chords:'C:4 F:2 C:2 Dm:2 G7:2 G:4 | C:2 D7:2 G:4 C:2 D7:2 G:4',
  },
  {
    id:'opera1', title:'Vesti La Giubba', artist:'Ruggero Leoncavallo', mood:'sad', style:'ballad', tempo:89, key:'Em',
    edition:'Arioso (Canio) from Pagliacci, G. Schirmer, plate 19778, p. 3, Adagio (1906)',
    url:'https://archive.org/details/otufm-01-8-62',
    melody:'E5/1 D#5/.75 G4/.25 B4/1 B4/.5 B4/.25 B4/.25 | B4/1 A#4/.75 E4/.25 G4/1 G4/1 | '+
      '-/.5 F#4/.5 G4/.5 A4/.5 B4/1 B4/.5 -/.25 B4/.25 | B4/.5 B4/.5 C5/.5 D5/.5 E5/2',
    chords:'Em:1 B7:1 Em:2 | Em:1 F#7:1 Em:2 | Em:2 B7:2 | Em:2 C:2',
  },
  {
    id:'brazilanthem', title:'Brazilian National Anthem', artist:'Francisco Manuel da Silva', mood:'angry', style:'march', tempo:135, key:'F', pickup:1,
    edition:'Hymno Nacional Brazileiro, Theodoro Braga, vocal entrance, scan leaves 4 and 6 (1922)',
    url:'https://commons.wikimedia.org/wiki/File:Hymno_Nacional_Brazileiro_(Theodoro_Braga)_1922.pdf',
    melody:'C4/1 | F4/.75 E4/.25 F4/.75 G4/.25 A4/.75 G4/.25 A4/.75 Bb4/.25 | B4/1.5 C5/.5 F4/1 C4/1 | '+
      'F4/.75 E4/.25 G4/.75 F4/.25 A4/.75 G4/.25 Bb4/.75 A4/.25 | F#4/1 G4/1 -/1 C4/1 | '+
      'G4/.75 F#4/.25 G4/.75 A4/.25 Bb4/.75 A4/.25 Bb4/.75 C5/.25 | C#5/1.5 D5/.5 G4/1 C4/1 | '+
      'G4/.75 F#4/.25 A4/.75 G4/.25 Bb4/.75 A4/.25 C5/.75 Bb4/.25 | G#4/1 A4/1 -/1',
    chords:'F:4 F:4 F:4 C7:4 | C7:4 C7:4 C7:4 F:4',
  },
  {
    id:'tarantella', title:'Tarantella', artist:'Gioachino Rossini', mood:'happy', style:'jig', tempo:133, key:'Am', meter:'6/8', pickup:1.5,
    edition:'Soirées musicales, no. 8, La danza (Tarantella napoletana), Schott’s Söhne, plate 4267.8, pp. 24–25 (c. 1835)',
    url:'https://archive.org/details/imslp-musicales-rossini-gioacchino',
    melody:'E5/1 D5/.5 | C5/.5 D5/.5 C5/.5 B4/.5 C5/.5 B4/.5 | A4/.5 B4/.5 A4/.5 G4/.5 A4/.5 G4/.5 | '+
      'F4/1 F5/.5 F4/1 F4/.5 | E4/1.5 E5/1 D5/.5 | C5/.5 D5/.5 C5/.5 B4/.5 C5/.5 B4/.5 | '+
      'A4/.5 B4/.5 A4/.5 B4/.5 C5/.5 B4/.5 | E4/1 E5/.5 E4/.5 F#4/.5 G#4/.5 | A4/1 -/.5',
    chords:'Am:3 Am:3 Dm:3 E:3 | Am:3 Am:3 E7:3 Am:3',
  },
  {
    id:'toccatafugue', title:'Phantom', artist:'Johann Sebastian Bach', mood:'halloween', style:'organ', tempo:120, key:'Dm',
    edition:'Toccata and Fugue in D minor, arr. C. Tausig, Rafael Joseffy’s Concert Repertoire I, no. 6, J. O. von Prochazka, opening Adagio (1885)',
    url:'https://www.loc.gov/item/2023855400/',
    // Octave doublings reduced to a single vocal and fermatas set in tempo.
    melody:'A4/.25 G4/.25 A4/1.5 -/2 | G4/.25 F4/.25 E4/.25 D4/.25 C#4/.25 D4/1.75 -/1 | '+
      'A4/.25 G4/.25 A4/1.5 -/2 | E4/.25 F4/.25 C#4/.25 D4/2.25 -/1 | '+
      'A4/.25 G4/.25 A4/1.5 -/2 | G4/.25 F4/.25 E4/.25 D4/.25 C#4/.25 D4/2.75',
    chords:'Dm:4 A7:1.25 Dm:2.75 | Dm:4 A7:.75 Dm:3.25 | Dm:4 A7:1.25 Dm:2.75',
  },
  {
    id:'einprosit', title:'Oktoberfest!', artist:'Georg Kunath', mood:'happy', style:'pop', tempo:130, key:'C', pickup:.5,
    edition:'Burschenliederbuch, 4th ed., no. 152, Ein Prosit der Gemütlichkeit, pp. 208–209, refrain (1910)',
    url:'https://commons.wikimedia.org/wiki/File:Ein_Prosit.jpg',
    melody:'G4/.5 | E5/2 C5/1 C5/1 | C5/2 A4/1 D5/.5 D5/.5 | C5/2 D5/2 | E5/2.5 -/.5 G4/1 | '+
      'E5/2 C5/1 C5/1 | C5/2 A4/1 D5/.5 D5/.5 | G5/2 B4/2 | C5/3.5',
    chords:'C:3 D7:1 F:3 Dm:1 C:2 G:2 C:4 | C:3 D7:1 F:3 Dm:1 C:2 G7:2 C:4',
  },
  {
    id:'harugakita', title:'Haru Ga Kita', artist:'Teiichi Okano', mood:'happy', style:'lullaby', tempo:119, key:'C',
    edition:'尋常小学読本唱歌, 春が來た, Japanese Ministry of Education, Meiji 43 (1910), original print reproduced by Sayuri Ikeda',
    url:'https://www.ne.jp/asahi/sayuri/home/doyobook/doyo00okano.htm#harugakita',
    melody:'G4/1 E4/.5 F4/.5 G4/1 A4/1 | G4/1 E4/.5 F4/.5 G4/1 C5/1 | A4/1 G4/1 E4/1.5 C4/.5 | D4/3 -/1 | '+
      'G4/1 A4/.5 G4/.5 E4/1 G4/1 | C5/1 D5/.5 C5/.5 A4/1 C5/1 | G4/1 E5/1 D5/1.5 G4/.5 | C5/3 -/1',
    chords:'C:2 F:2 C:4 F:1 C:3 G7:4 | C:4 F:4 C:2 G7:2 C:4',
  },
  {
    id:'doesyourhanglow', title:'Does Your _____ Hang Low?', artist:'Traditional', mood:'wacky', style:'country', tempo:136, key:'G', pickup:1,
    edition:'Turkey in the Straw, arr. A. J. Weidt, Walter Jacobs, plate 4779-1, finger style, first strain (1923)',
    url:'https://archive.org/details/turkey-in-the-straw-a.-j.-weidt',
    melody:'B4/.5 A4/.5 | G4/1 G4/.5 A4/.5 G4/.5 D4/.5 B3/.5 C4/.5 | D4/.5 E4/.5 D4/.5 B3/.5 D4/1 G4/.5 A4/.5 | '+
      'B4/1 B4/1 B4/.5 A4/.5 G4/.5 A4/.5 | B4/1 A4/1 A4/1 B4/.5 A4/.5 | '+
      'G4/1 G4/.5 A4/.5 G4/.5 D4/.5 B3/.5 C4/.5 | D4/.5 E4/.5 D4/.5 B3/.5 D4/1 G4/.5 A4/.5 | '+
      'B4/1 D5/1 D5/.5 B4/.5 G4/.5 A4/.5 | B4/.5 G4/.5 A4/.5 F#4/.5 G4/1',
    chords:'G:4 G:4 G:4 D7:4 | G:4 G:4 G:4 D7:2 G:2',
  },
  {
    id:'prnationalanthem', title:'La Borinqueña', artist:'Félix Astol', mood:'happy', style:'habanera', tempo:101, key:'Bb',
    edition:'La Borinqueña, Porto Rican National Air and Dance, arr. W. S. Ripley, Carl Fischer No. 554, solo B-flat cornet, Allegro molto (1899)',
    url:'https://bandmusicpdf.org/laborinquena/',
    // The part is in 2/4. Combine pairs of bars into the two-pulse dance pattern.
    melody:'-/.5 C#5/.25 D5/.25 A4/.5 Bb4/.5 | D5/2.5 C5/.25 Bb4/.25 A4/.5 C5/.5 | Bb4/.5 G4/1 A4/.5 | '+
      'Bb4/.5 A4/.5 C5/.5 Bb4/.5 | A4/2.5 -/1.5 | C5/2.5 B4/.25 C5/.25 D5/.5 Eb5/.5 | '+
      'Eb5/1 D5/.5 Bb4/.5 | A4/.5 Bb4/.25 C5/.25 D5/.5 C5/.5 | Bb4/2',
    chords:'Bb:4 Bb:2 Eb:2 | Bb:2 F7:2 F7:4 | F7:2 Eb:2 F7:2 Bb:2',
  },
  {
    id:'baldmountain', title:'Night on Bald Mountain', artist:'Modest Mussorgsky', mood:'halloween', style:'sabbath', tempo:102, key:'Dm',
    edition:'Une nuit sur le mont chauve, ed. N. Rimsky-Korsakov, V. Bessel plate 1538, pp. 7–8 (1886), IMSLP 139196',
    url:'https://imslp.org/wiki/Special:ReverseLookup/139196',
    // Half-note pulse. B-flat clarinets in concert pitch, bassoons an
    // octave higher. Take the upper part when the bassoons divide.
    melody:'D4/.5 A3/.5 D4/.5 Bb3/.5 | D4/.5 A3/.5 B3/.5 F#3/.25 -/.25 | '+
      'D5/.5 A4/.5 D5/.5 Bb4/.5 | D5/.5 A4/.5 B4/.5 F#4/.25 -/.25 | '+
      'F#4/.25 F#4/.25 F#4/.25 F#4/.25 G4/.25 G4/.25 A4/.25 A4/.25 | '+
      'Bb4/.25 Bb4/.25 Bb4/.25 Bb4/.25 A4/.25 A4/.25 A4/.25 A4/.25 | '+
      'G4/1.25 -/.75 | F4/1.25 -/.75 | E5/2.25 -/1.75',
    chords:'Dm:2 D:2 Dm:2 D:2 | D:1 Gm:1 Gm:1 D:1 Eb:2 Dm:2 | A7:4',
  },
  {
    id:'havanagila', title:'Hava Nagila', mood:'wacky', style:'klezmer', tempo:140, key:'E',
    edition:'Ha-vah Na-gi-lah, Thelma Goldfarb, Echoes of Palestine, Brooklyn, p. 54, both endings of the opening strain (1929)',
    url:'https://www.zemereshet.co.il/UserFiles/Image/notes/hava_nagila_1271_3.jpg',
    melody:'E4/1 E4/1.5 G#4/.5 F4/.5 E4/.5 | G#4/1 G#4/1.5 B4/.5 A4/.5 G#4/.5 | '+
      'A4/1 A4/1.5 C5/.5 B4/.5 A4/.5 | G#4/1 F4/.25 E4/.25 F4/.5 G#4/2 | '+
      'E4/1 E4/1.5 G#4/.5 F4/.5 E4/.5 | G#4/1 G#4/1.5 B4/.5 A4/.5 G#4/.5 | '+
      'A4/1 A4/1.5 C5/.5 B4/.5 A4/.5 | G#4/1 F4/.25 E4/.25 F4/.5 E4/2',
    chords:'E:4 E:4 Am:4 E:4 | E:4 E:4 Am:4 E:4',
  },
  {
    id:'lacumparsita', title:'La Cumparsita', artist:'Gerardo Matos Rodríguez', mood:'happy', style:'tango', tempo:122, key:'Gm',
    edition:'Pampa 3177, 88-note paper roll, Biblioteca Nacional de España RP/5194 (c. 1917, Autores.uy 15825)',
    url:'https://autores.uy/obra/15825',
    // The paper score is https://archive.org/download/RP5194/RP_5194_rollo.jpg
    // Main line after the introduction. About 92 scan rows per beat.
    // Leave the high glissandos and octave doublings to the instruments.
    melody:'D5/1 C#5/1 D5/1 A4/.5 Ab4/.5 | G4/1.5 F#4/.5 G4/.5 F#4/.5 -/1 | '+
      'G4/1 F#4/1 G4/1 -/1 | G4/1.5 F#4/.5 G4/.5 F#4/.5 -/1 | '+
      'G4/1 F#4/1 G4/1 C4/.5 D4/.5 | B3/.25 C#4/1.25 D4/.5 Eb4/.5 D4/.5 -/1 | '+
      'G4/1 Bb4/1 D4/1 D4/.5 D4/.5 | C#4/1.5 D4/.5 Eb4/.5 D4/.5 C4/.5 C4/.5',
    chords:'D7:4 Gm:4 Gm:4 Cm:4 | Cm:4 Gm:4 Gm:4 D7:4',
  },
];
