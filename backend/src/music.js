// Ditty's singer sat in a high female range: median f0 around F4-F#4,
// phrases up to G#4-B4 (see REFERENCE_ANALYSIS.md).
export const VOCAL_CENTER_MIDI = Number(process.env.VOCAL_CENTER_MIDI ?? 66);

// One bar of backing before the vocal comes in, so the groove is set first
// (the reference clips start singing ~1 s in).
export const INTRO_BARS = Number(process.env.INTRO_BARS ?? 1);

// Beats per bar in the melody's beat unit: 6/8 is written as two dotted
// quarters (3 beats), like 3/4.
export function barBeats(meter = '4/4') {
  return meter === '3/4' || meter === '6/8' ? 3 : 4;
}

// Where the melody starts, in beats from the top of the clip: after the
// intro, minus any pickup notes that lead into the first downbeat.
export function melodyOffsetBeats(melody) {
  return INTRO_BARS * barBeats(melody.meter) - (melody.pickup ?? 0);
}

// Semitones that move the melody's median note to the vocal center.
// A song can pin it with melody.transpose.
export function autoTranspose(melody) {
  if (typeof melody.transpose === 'number') return melody.transpose;
  const pitches = melody.notes.map(([midi]) => midi).filter((m) => m != null).sort((a, b) => a - b);
  const median = pitches[Math.floor(pitches.length / 2)];
  return Math.round(VOCAL_CENTER_MIDI - median);
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Transposes a chord symbol like "Gb", "C#m" or "Am7" by n semitones,
// keeping the original's sharp/flat spelling preference.
export function transposeChord(name, n) {
  const m = name.match(/^([A-G])([#b]?)(.*)$/);
  if (!m || n === 0) return name;
  const pc = (NATURAL[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + n + 1200) % 12;
  return (m[2] === 'b' ? FLATS : SHARPS)[pc] + m[3];
}
