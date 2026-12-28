import { chordToMidi } from '../music.js';

// Bass roots sit in G1..F#2, a bass guitar's or upright's low register.
export function bassRoot(chord) {
  return placeIn(chordToMidi(chord)[0], 31, 43);
}

export function fifthOf(root) {
  return root + 7 <= 45 ? root + 7 : root - 5;
}

// An open-position guitar shape: root in E2..D#3, then fifth, octave,
// third, fifth and octave stacked up to G4, like six strummed strings.
export function guitarVoicing(chord) {
  const [r, third, , seventh] = chordToMidi(chord);
  const root = placeIn(r, 40, 52);
  return [root, root + 7, root + (seventh ? seventh - r : 12), root + 12 + (third - r), root + 19, root + 24].filter((m) => m <= 67);
}

// `count` rising chord tones from `bottom` up.
export function chordVoicing(chord, bottom, count) {
  const pcs = chordToMidi(chord).map((m) => m % 12);
  if (pcs.length === 4 && count === 3) pcs.splice(2,1); // keep third and seventh
  const tones = [];
  for (let m = bottom; tones.length < count; m++) if (pcs.includes(m % 12)) tones.push(m);
  return tones;
}

export function placeIn(midi, lo, hi) {
  let m = midi;
  while (m < lo) m += 12;
  while (m >= hi) m -= 12;
  return m;
}
