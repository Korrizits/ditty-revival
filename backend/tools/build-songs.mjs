// Generates songs/<id>.json (Ditty song-doc format) for public-domain tunes
// and our own originals. Public-domain melodies are transcribed by hand from
// the traditional/classical originals; no Zya data or modern arrangements are
// used. Run: node tools/build-songs.mjs
//
// Melody notation: "C4/1 D#4/0.5 -/0.5 ..." = note/beats, "-" is a rest.
// Chords: "C:4 G7:2 ..." = chord:beats, starting on the first downbeat.
// A "|" between bars is ignored in both.
// meter: '4/4' (default), '3/4' or '6/8' (6/8 is written as 3 beats a bar,
// one beat per dotted eighth pair). pickup: beats of lead-in before the
// first downbeat. The melody is one loop: its total length is a whole number
// of bars, with the last bar shortened by the pickup (which leads into the
// next loop), and the chords cover exactly the same number of beats.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SONGS = [
  // --- from Ditty's catalog (public domain) ---
  {
    id: 'alouette', title: 'Alouette', mood: 'wacky', style: 'pop', tempo: 126, key: 'C',
    chords: 'C:4 G:2 C:2 C:4 G:2 C:2',
    melody: 'C4/1 D4/0.5 E4/0.5 E4/1 D4/0.5 C4/0.5 D4/0.5 E4/0.5 C4/1 G3/1 -/1 C4/1 D4/0.5 E4/0.5 E4/1 D4/0.5 C4/0.5 D4/0.5 E4/0.5 C4/2 -/1',
  },
  {
    id: 'amazinggrace', title: 'Amazing Grace', mood: 'happy', style: 'chill', tempo: 88, key: 'G', meter: '3/4', pickup: 1,
    chords: 'G:3 G:3 C:3 G:3 G:3 Em:3 D:3 D:3',
    melody: 'D4/1 G4/2 B4/0.5 G4/0.5 B4/2 A4/1 G4/2 E4/1 D4/2 D4/1 G4/2 B4/0.5 G4/0.5 B4/2 A4/1 D5/3 -/2',
  },
  {
    id: 'angels', title: 'Angels We Have Heard On High', mood: 'christmas', style: 'chill', tempo: 100, key: 'F',
    chords: 'F:2 C:2 F:2 C:1 F:1 F:2 C:2 F:1 C:1 F:2',
    melody: 'A4/1 A4/1 A4/1 C5/1 C5/1.5 Bb4/0.5 A4/2 A4/1 G4/1 A4/1 C5/1 A4/1.5 G4/0.5 F4/2',
  },
  {
    id: 'beethoven5th', title: 'Symphony No. 5', artist: 'Ludwig van Beethoven', mood: 'wacky', style: 'anthem', tempo: 108, key: 'Cm',
    chords: 'Cm:4 G:4 Cm:4 Fm:2 Cm:2',
    melody: '-/0.5 G4/0.5 G4/0.5 G4/0.5 Eb4/2 -/0.5 F4/0.5 F4/0.5 F4/0.5 D4/2 -/0.5 G4/0.5 G4/0.5 G4/0.5 Eb4/0.5 Ab4/0.5 Ab4/0.5 Ab4/0.5 G4/0.5 Eb5/0.5 Eb5/0.5 Eb5/0.5 C5/2',
  },
  {
    id: 'bingo', title: 'Bingo', mood: 'happy', style: 'pop', tempo: 120, key: 'G', pickup: 1,
    chords: 'G:4 C:2 G:2 G:4 D:4 G:4 C:4 D:4 G:2 D:2 D:4 G:4',
    melody: 'D4/1 G4/1 G4/1 D4/1 D4/1 E4/1 E4/1 D4/1 D4/1 G4/1 G4/1 A4/1 A4/1 B4/2 G4/1 -/1 B4/1 B4/1 C5/2 A4/1 A4/1 B4/2 G4/1 G4/1 A4/1 A4/1 B4/2 G4/1 D4/1 A4/1 A4/1 G4/1 F#4/1 G4/3',
  },
  {
    id: 'carolofthebells', title: 'Carol of the Bells', artist: 'Mykola Leontovych', mood: 'christmas', style: 'anthem', tempo: 112, key: 'Gm', meter: '3/4',
    chords: 'Gm:3 Gm:3 Gm:3 Gm:3 Gm:3 Gm:3 Cm:3 Cm:3',
    melody: 'Bb4/1 A4/0.5 Bb4/0.5 G4/1 Bb4/1 A4/0.5 Bb4/0.5 G4/1 Bb4/1 A4/0.5 Bb4/0.5 G4/1 Bb4/1 A4/0.5 Bb4/0.5 G4/1 D5/1 C5/0.5 D5/0.5 Bb4/1 D5/1 C5/0.5 D5/0.5 Bb4/1 Eb5/1 D5/0.5 Eb5/0.5 C5/1 Eb5/1 D5/0.5 Eb5/0.5 C5/1',
  },
  {
    id: 'farmerinthedell', title: 'The Farmer in the Dell', mood: 'happy', style: 'pop', tempo: 112, key: 'F', meter: '6/8', pickup: 0.5,
    chords: 'F:3 F:3 F:3 F:3 F:3 F:3 C:3 F:3',
    melody: 'C4/0.5 F4/1 F4/0.5 F4/1 F4/0.5 F4/2.5 C4/0.5 F4/1 F4/0.5 F4/1 F4/0.5 F4/3 C5/1.5 C5/1 D5/0.5 C5/1 A4/0.5 F4/1.5 G4/1 G4/0.5 E4/1 E4/0.5 F4/2.5',
  },
  {
    id: 'frerejacques', title: 'Frère Jacques', mood: 'angry', style: 'anthem', tempo: 112, key: 'C',
    chords: 'C:4 C:4 C:4 C:4 C:4 C:4 C:2 G:2 C:4',
    melody: 'C4/1 D4/1 E4/1 C4/1 C4/1 D4/1 E4/1 C4/1 E4/1 F4/1 G4/2 E4/1 F4/1 G4/2 G4/0.5 A4/0.5 G4/0.5 F4/0.5 E4/1 C4/1 G4/0.5 A4/0.5 G4/0.5 F4/0.5 E4/1 C4/1 C4/1 G3/1 C4/2 C4/1 G3/1 C4/2',
  },
  {
    id: 'furelise', title: 'Für Elise', artist: 'Ludwig van Beethoven', mood: 'happy', style: 'chill', tempo: 120, key: 'Am', meter: '3/4', pickup: 1,
    chords: 'Am:3 Am:3 E:3 Am:3 Am:3 Am:3 E:3 Am:3',
    melody: 'E5/0.5 D#5/0.5 E5/0.5 D#5/0.5 E5/0.5 B4/0.5 D5/0.5 C5/0.5 A4/1.5 C4/0.5 E4/0.5 A4/0.5 B4/1.5 E4/0.5 G#4/0.5 B4/0.5 C5/1.5 E4/0.5 E5/0.5 D#5/0.5 E5/0.5 D#5/0.5 E5/0.5 B4/0.5 D5/0.5 C5/0.5 A4/1.5 C4/0.5 E4/0.5 A4/0.5 B4/1.5 E4/0.5 C5/0.5 B4/0.5 A4/2',
  },
  {
    id: 'germananthem', title: 'Kaiserhymne', artist: 'Joseph Haydn', mood: 'wacky', style: 'anthem', tempo: 96, key: 'C',
    chords: 'C:2 G:2 C:2 G:2 F:2 C:2 G:2 C:2',
    melody: 'C4/1.5 D4/0.5 E4/1 D4/1 F4/1 E4/1 D4/0.5 B3/0.5 C4/1 A4/1 G4/1 F4/1 E4/1 D4/1 E4/0.5 C4/0.5 G4/2',
  },
  {
    id: 'habanera', title: 'Habanera', artist: 'Georges Bizet', mood: 'wacky', style: 'chill', tempo: 92, key: 'Dm',
    chords: 'Dm:4 A:4 A:4 Dm:4',
    melody: 'D5/1.5 C#5/0.5 C5/1 C5/0.5 B4/0.5 Bb4/1.5 A4/0.5 Ab4/1 G4/1 F4/0.5 G4/0.5 F4/0.5 E4/0.5 F4/0.5 G4/0.5 F4/0.5 E4/0.5 D4/2 -/2',
  },
  {
    id: 'ifyourehappy', title: "If You're Happy and You Know It", mood: 'happy', style: 'pop', tempo: 120, key: 'C', pickup: 1,
    chords: 'C:4 G:4 G:4 C:4 F:4 C:2 G:2 G:2 C:2',
    melody: 'G4/0.5 G4/0.5 C5/1 C5/0.5 C5/0.5 C5/0.5 C5/0.5 B4/0.5 C5/0.5 D5/2 -/1 G4/0.5 G4/0.5 D5/1 D5/0.5 D5/0.5 D5/0.5 D5/0.5 C5/0.5 D5/0.5 E5/2 -/1 E5/0.5 E5/0.5 F5/1 F5/0.5 F5/0.5 D5/1 D5/0.5 D5/0.5 E5/1 E5/0.5 E5/0.5 D5/0.5 C5/0.5 B4/0.5 C5/0.5 D5/1 B4/1 C5/1',
  },
  {
    id: 'jinglebells', title: 'Jingle Bells', artist: 'James Lord Pierpont', mood: 'christmas', style: 'pop', tempo: 128, key: 'C',
    chords: 'C:4 C:4 C:4 C:4 F:4 C:4 D:4 G:4 C:4 C:4 C:4 C:4 F:4 C:4 G:4 C:4',
    melody: 'E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 E4/1 D4/1 D4/1 E4/1 D4/2 G4/2 E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 G4/1 G4/1 F4/1 D4/1 C4/4',
  },
  {
    id: 'joytotheworld', title: 'Joy to the World', artist: 'Lowell Mason (arr. of Handel)', mood: 'christmas', style: 'anthem', tempo: 100, key: 'C',
    chords: 'C:2 G:1 C:1 F:1 G:1 C:2 F:2 G:2 C:4',
    melody: 'C5/1 B4/0.75 A4/0.25 G4/1.5 F4/0.5 E4/1 D4/1 C4/1.5 G4/0.5 A4/1.5 A4/0.5 B4/1.5 B4/0.5 C5/2.5 -/1.5',
  },
  {
    id: 'lacucaracha', title: 'La Cucaracha', mood: 'happy', style: 'pop', tempo: 132, key: 'F', pickup: 1.5,
    chords: 'F:4 F:4 C:4 C:4 C:4 C:4 F:4 F:4',
    melody: 'C4/0.5 C4/0.5 C4/0.5 F4/1.5 A4/1 C4/0.5 C4/0.5 C4/0.5 F4/1.5 A4/1 -/1.5 F4/0.5 F4/0.5 E4/0.5 E4/0.5 D4/0.5 D4/0.5 C4/1 -/2.5 C4/0.5 C4/0.5 C4/0.5 E4/1.5 G4/1 C4/0.5 C4/0.5 C4/0.5 E4/1.5 G4/1 -/1.5 C5/0.5 D5/0.5 C5/0.5 Bb4/0.5 A4/0.5 G4/0.5 F4/1 -/2.5',
  },
  {
    id: 'ochristmastree', title: 'O Christmas Tree', mood: 'christmas', style: 'chill', tempo: 92, key: 'F', meter: '3/4', pickup: 1,
    chords: 'F:3 F:3 C:3 F:3',
    melody: 'C4/1 F4/0.75 F4/0.25 F4/1.5 G4/0.5 A4/0.75 A4/0.25 A4/1.5 A4/0.5 G4/0.5 A4/0.5 Bb4/1 E4/1 G4/1 F4/1',
  },
  {
    id: 'odetojoy', title: 'Ode to Joy', artist: 'Ludwig van Beethoven', mood: 'happy', style: 'pop', tempo: 120, key: 'C',
    chords: 'C:4 G:4 C:4 G:2 C:2 C:4 G:4 C:4 G:2 C:2',
    melody: 'E4/1 E4/1 F4/1 G4/1 G4/1 F4/1 E4/1 D4/1 C4/1 C4/1 D4/1 E4/1 E4/1.5 D4/0.5 D4/2 E4/1 E4/1 F4/1 G4/1 G4/1 F4/1 E4/1 D4/1 C4/1 C4/1 D4/1 E4/1 D4/1.5 C4/0.5 C4/2',
  },
  {
    id: 'ohmydarlinclementine', title: 'Oh My Darling, Clementine', mood: 'wacky', style: 'chill', tempo: 104, key: 'F', meter: '3/4', pickup: 1,
    chords: 'F:3 F:3 C:3 C:3 C:3 F:3 C:3 F:3',
    melody: 'F4/0.75 F4/0.25 F4/1 C4/1 A4/0.75 A4/0.25 A4/1 F4/1 F4/0.75 A4/0.25 C5/1.5 C5/0.5 Bb4/0.5 A4/0.5 G4/2 G4/0.75 A4/0.25 Bb4/1 Bb4/1 A4/0.75 G4/0.25 A4/1 F4/1 F4/0.75 A4/0.25 G4/1.5 C4/0.5 E4/0.5 G4/0.5 F4/2',
  },
  {
    id: 'popgoestheweasel', title: 'Pop Goes the Weasel', mood: 'wacky', style: 'pop', tempo: 116, key: 'C', meter: '6/8',
    chords: 'C:3 G:3 C:3 G:3 C:3 G:3 F:3 G:1.5 C:1.5',
    melody: 'C4/1 C4/0.5 D4/1 D4/0.5 E4/0.5 G4/0.5 E4/0.5 C4/1.5 C4/1 C4/0.5 D4/1 D4/0.5 E4/1.5 C4/1.5 C4/1 C4/0.5 D4/1 D4/0.5 E4/0.5 G4/0.5 E4/0.5 C4/1.5 A4/1.5 D4/1 F4/0.5 E4/1.5 C4/1.5',
  },
  {
    id: 'rigoletto', title: 'La Donna è Mobile', artist: 'Giuseppe Verdi', mood: 'wacky', style: 'pop', tempo: 168, key: 'F', meter: '3/4',
    chords: 'C:3 C:3 F:3 C:3 C:3 F:3',
    melody: 'G4/1 G4/1 G4/1 Bb4/1 A4/1 F4/1 -/3 F4/1 F4/1 F4/1 A4/1 G4/1 E4/1 -/3',
  },
  {
    id: 'symphonyforty', title: 'Symphony No. 40', artist: 'Wolfgang Amadeus Mozart', mood: 'sad', style: 'chill', tempo: 116, key: 'Gm', pickup: 1,
    chords: 'Gm:4 Gm:4 Cm:4 D:4',
    melody: 'Eb5/0.5 D5/0.5 D5/1 Eb5/0.5 D5/0.5 D5/1 Eb5/0.5 D5/0.5 D5/1 Bb5/2 Bb5/0.5 A5/0.5 G5/1 G5/0.5 F5/0.5 Eb5/1 Eb5/0.5 D5/0.5 C5/1 C5/2',
  },
  {
    id: 'takemeout', title: 'Take Me Out to the Ball Game', artist: 'Albert Von Tilzer', mood: 'wacky', style: 'pop', tempo: 144, key: 'C', meter: '3/4',
    chords: 'C:3 C:3 G:3 C:3 C:3 G:3 A:3 Dm:3 G:3 G:3',
    melody: 'C5/2 A4/1 G4/1 E4/1 G4/1 D4/3 C5/2 A4/1 G4/1 E4/1 G4/1 G4/3 A4/1 G#4/1 A4/1 E4/1 F4/1 G4/1 A4/2 F4/1 D4/3',
  },
  {
    id: 'taps', title: 'Taps', mood: 'sad', style: 'chill', tempo: 72, key: 'C', pickup: 1,
    chords: 'C:4 C:4 C:4 C:4 C:4 C:4',
    melody: 'G3/0.75 G3/0.25 C4/3 G3/0.75 C4/0.25 E4/3 G3/0.5 C4/0.5 E4/1 G3/0.5 C4/0.5 E4/1 G3/0.5 C4/0.5 E4/3 C4/0.75 E4/0.25 G4/3 E4/0.5 C4/0.5 G3/3',
  },
  {
    id: 'twelvedaysofchristmas', title: 'Twelve Days of Christmas', mood: 'christmas', style: 'chill', tempo: 108, key: 'G', pickup: 1,
    chords: 'G:4 D:4 C:2 D:2 G:4',
    melody: 'D4/0.5 D4/0.5 G4/1 G4/0.5 G4/0.5 G4/1 F#4/0.5 G4/0.5 A4/0.5 B4/0.5 C5/0.5 A4/0.5 B4/1.5 C5/0.5 D5/1 E5/0.5 C5/0.5 B4/0.5 G4/0.5 A4/1 G4/2 -/1',
  },
  {
    id: 'vivaldispring', title: 'Spring', artist: 'Antonio Vivaldi', mood: 'happy', style: 'pop', tempo: 112, key: 'E',
    chords: 'E:4 E:4 E:2 B:2 E:4',
    melody: 'E4/0.5 G#4/0.5 G#4/0.5 G#4/0.5 F#4/0.25 E4/0.25 B4/1.5 B4/0.25 A4/0.25 G#4/0.5 G#4/0.5 G#4/0.5 F#4/0.25 E4/0.25 B4/1.5 B4/0.25 A4/0.25 G#4/0.5 A4/0.5 B4/0.5 A4/0.5 G#4/0.5 F#4/1 E4/2 -/2',
  },
  {
    id: 'washerwoman', title: 'Irish Washerwoman', mood: 'stpatricksday', style: 'pop', tempo: 132, key: 'G', meter: '6/8',
    chords: 'G:3 G:3 D:3 D:3 G:3 G:3 D:3 G:3',
    melody: 'B4/0.5 G4/0.5 G4/0.5 D4/0.5 G4/0.5 G4/0.5 B4/0.5 G4/0.5 B4/0.5 D5/0.5 C5/0.5 B4/0.5 C5/0.5 A4/0.5 A4/0.5 E4/0.5 A4/0.5 A4/0.5 C5/0.5 A4/0.5 C5/0.5 E5/0.5 D5/0.5 C5/0.5 B4/0.5 G4/0.5 G4/0.5 D4/0.5 G4/0.5 G4/0.5 B4/0.5 G4/0.5 B4/0.5 D5/0.5 C5/0.5 B4/0.5 C5/0.5 B4/0.5 A4/0.5 G4/0.5 F#4/0.5 E4/0.5 D4/0.5 G4/0.5 G4/0.5 G4/1.5',
  },
  {
    id: 'wethreekings', title: 'We Three Kings', artist: 'John Henry Hopkins Jr.', mood: 'christmas', style: 'chill', tempo: 104, key: 'Em', meter: '3/4',
    chords: 'Em:3 Em:3 Em:3 Em:3 G:3 G:3 D:3 Em:3',
    melody: 'B4/1 A4/0.5 G4/1 E4/0.5 F#4/0.5 G4/0.5 F#4/0.5 E4/1.5 B4/1 A4/0.5 G4/1 E4/0.5 F#4/0.5 G4/0.5 F#4/0.5 E4/1.5 G4/1 G4/0.5 A4/1 A4/0.5 B4/1 B4/0.5 D5/0.5 C5/0.5 B4/0.5 A4/0.5 B4/0.5 A4/0.5 G4/1 F#4/0.5 E4/3',
  },
  {
    id: 'wewishyou', title: 'We Wish You a Merry Christmas', mood: 'christmas', style: 'pop', tempo: 120, key: 'G', meter: '3/4', pickup: 1,
    chords: 'G:3 C:3 A:3 D:3 B:3 Em:3 C:2 D:1 G:3',
    melody: 'D4/1 G4/1 G4/0.5 A4/0.5 G4/0.5 F#4/0.5 E4/1 E4/1 E4/1 A4/1 A4/0.5 B4/0.5 A4/0.5 G4/0.5 F#4/1 D4/1 D4/1 B4/1 B4/0.5 C5/0.5 B4/0.5 A4/0.5 G4/1 E4/1 D4/0.5 D4/0.5 E4/1 A4/1 F#4/1 G4/2',
  },
  {
    id: 'witchessabbath', title: "Witches' Sabbath (Dies Irae)", artist: 'Hector Berlioz', mood: 'halloween', style: 'anthem', tempo: 84, key: 'Dm',
    chords: 'Dm:4 Dm:4 Dm:4 Gm:4 Dm:4 Dm:4',
    melody: 'F4/1 E4/1 F4/1 D4/1 E4/1 C4/1 D4/2 F4/1 F4/1 G4/1 F4/1 E4/1 D4/1 C4/1 E4/1 F4/1 E4/1 D4/2 -/4',
  },

  // --- classics Ditty users would expect (public domain) ---
  {
    id: 'happybirthday', title: 'Happy Birthday', mood: 'happy', style: 'pop', tempo: 108, key: 'F', meter: '3/4', pickup: 1,
    chords: 'F:3 C:3 C:3 F:3 F:3 Bb:3 F:2 C:1 F:3',
    melody: 'C4/0.75 C4/0.25 D4/1 C4/1 F4/1 E4/2 C4/0.75 C4/0.25 D4/1 C4/1 G4/1 F4/2 C4/0.75 C4/0.25 C5/1 A4/1 F4/1 E4/1 D4/1 Bb4/0.75 Bb4/0.25 A4/1 F4/1 G4/1 F4/2',
  },
  {
    id: 'rowrowrow', title: 'Row, Row, Row Your Boat', mood: 'happy', style: 'chill', tempo: 108, key: 'C', meter: '6/8',
    chords: 'C:3 C:3 C:3 C:3 C:3 C:3 G:3 C:3',
    melody: 'C4/1.5 C4/1.5 C4/1 D4/0.5 E4/1.5 E4/1 D4/0.5 E4/1 F4/0.5 G4/3 C5/0.5 C5/0.5 C5/0.5 G4/0.5 G4/0.5 G4/0.5 E4/0.5 E4/0.5 E4/0.5 C4/0.5 C4/0.5 C4/0.5 G4/1 F4/0.5 E4/1 D4/0.5 C4/3',
  },
  {
    id: 'oldmacdonald', title: 'Old MacDonald Had a Farm', mood: 'happy', style: 'country', tempo: 126, key: 'G',
    chords: 'G:4 C:2 G:2 G:2 D:2 G:4 G:4 C:2 G:2 G:2 D:2 G:4',
    melody: 'G4/1 G4/1 G4/1 D4/1 E4/1 E4/1 D4/2 B4/1 B4/1 A4/1 A4/1 G4/3 D4/1 G4/1 G4/1 G4/1 D4/1 E4/1 E4/1 D4/2 B4/1 B4/1 A4/1 A4/1 G4/3 -/1',
  },
  {
    id: 'hallofmountainking', title: 'In the Hall of the Mountain King', artist: 'Edvard Grieg', mood: 'halloween', style: 'anthem', tempo: 120, key: 'Bm',
    chords: 'Bm:4 F#:4 Bm:4 F#:2 Bm:2',
    melody: 'B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/1 F4/0.5 C#4/0.5 F4/1 E4/0.5 C4/0.5 E4/1 B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/0.5 B4/0.5 A4/0.5 F#4/0.5 D4/0.5 F#4/0.5 A4/2',
  },
  {
    id: 'cancan', title: 'Can-Can', artist: 'Jacques Offenbach', mood: 'wacky', style: 'pop', tempo: 144, key: 'C',
    chords: 'C:4 G:4 G:2 C:2 G:2 C:2',
    melody: 'C5/1 D5/0.5 F5/0.5 E5/0.5 D5/0.5 G5/1 G5/1 G5/0.5 A5/0.5 E5/0.5 F5/0.5 D5/1 D5/1 D5/0.5 F5/0.5 E5/0.5 D5/0.5 C5/0.5 C6/0.5 B5/0.5 A5/0.5 G5/0.5 F5/0.5 E5/0.5 D5/0.5 C5/1',
  },
  {
    id: 'yankeedoodle', title: 'Yankee Doodle', mood: 'happy', style: 'pop', tempo: 132, key: 'C',
    chords: 'C:2 G:2 C:2 G:2 C:2 F:2 G:2 C:2',
    melody: 'C4/0.5 C4/0.5 D4/0.5 E4/0.5 C4/0.5 E4/0.5 D4/0.5 G3/0.5 C4/0.5 C4/0.5 D4/0.5 E4/0.5 C4/1 B3/1 C4/0.5 C4/0.5 D4/0.5 E4/0.5 F4/0.5 E4/0.5 D4/0.5 C4/0.5 B3/0.5 G3/0.5 A3/0.5 B3/0.5 C4/1 C4/1',
  },

  // --- originals ---
  {
    id: 'latenightglow', title: 'Late Night Glow', artist: 'Ditty Revival (original)', source: 'original', mood: 'happy', style: 'chill', tempo: 120, key: 'Am',
    chords: 'Am:4 F:4 C:4 G:4',
    melody: 'A3/0.5 C4/0.5 E4/1 G4/0.5 E4/0.5 -/1 | F4/0.5 A4/0.5 G4/1 E4/0.5 C4/0.5 -/1 | E4/0.5 G4/0.5 C5/1 B4/0.5 G4/0.5 -/1 | D4/0.5 G4/0.5 A4/1 G4/0.5 D4/0.5 -/1',
  },
];

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const BAR = { '4/4': 4, '3/4': 3, '6/8': 3 };

export function parseMelody(text) {
  return text.trim().split(/\s+/).filter((tok) => tok !== '|').map((tok) => {
    const [note, beats] = tok.split('/');
    const b = Number(beats);
    if (!(b > 0)) throw new Error(`Bad beats in "${tok}"`);
    if (note === '-') return [null, b];
    const m = note.match(/^([A-G])(#|b)?(-?\d)$/);
    if (!m) throw new Error(`Bad note "${tok}"`);
    return [12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), b];
  });
}

export function parseChords(text) {
  return text.trim().split(/\s+/).filter((tok) => tok !== '|').map((tok) => {
    const [chord, beats] = tok.split(':');
    if (!/^[A-G][#b]?(m|7|m7|maj7)?$/.test(chord) || !(Number(beats) > 0)) throw new Error(`Bad chord "${tok}"`);
    return { chord, duration: String(beats) };
  });
}

// Throws unless the melody loop is whole bars and the chords cover it.
export function checkSong(s) {
  const meter = s.meter ?? '4/4';
  const bar = BAR[meter];
  if (!bar) throw new Error(`${s.id}: unknown meter ${meter}`);
  const melodyBeats = parseMelody(s.melody).reduce((t, [, b]) => t + b, 0);
  const chordBeats = parseChords(s.chords).reduce((t, c) => t + Number(c.duration), 0);
  const eps = 1e-9;
  if (Math.abs(melodyBeats / bar - Math.round(melodyBeats / bar)) > eps) throw new Error(`${s.id}: melody is ${melodyBeats} beats, not whole ${meter} bars`);
  if (Math.abs(chordBeats - melodyBeats) > eps) throw new Error(`${s.id}: chords ${chordBeats} beats vs melody ${melodyBeats}`);
  if ((s.pickup ?? 0) >= bar) throw new Error(`${s.id}: pickup longer than a bar`);
}

export function toDoc(s) {
  checkSong(s);
  const notes = parseMelody(s.melody);
  const sung = notes.filter(([m]) => m != null).length;
  const base = s.title.replace(/[^A-Za-z0-9]/g, '');
  return {
    _id: s.id,
    type: 'song',
    source: s.source ?? 'public-domain',
    Song: {
      title: s.title,
      artist: s.artist ?? 'Traditional',
      color: 'blue',
      mood: s.mood,
      section: [
        {
          name: 'Hook',
          harmony: [{ key: s.key, chord: parseChords(s.chords) }],
          orchestration: [
            {
              track: [
                { type: 'ZyaClip', gain: '0.4', pattern: s.id },
                { type: 'SynthVocal', backend: 'placeholder', gain: '0.9', pattern: `${base}/${Math.max(48, sung * 2)}`, maxSyllables: Math.max(48, sung * 2) },
              ],
            },
          ],
        },
      ],
    },
    backing: { style: s.style },
    melody: { tempo: s.tempo, meter: s.meter ?? '4/4', pickup: s.pickup ?? 0, gate: 0.85, notes },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'songs');
  for (const s of SONGS) writeFileSync(join(dir, `${s.id}.json`), `${JSON.stringify(toDoc(s), null, 2)}\n`);
  console.log(`wrote ${SONGS.length} songs`);
}

export { SONGS };
