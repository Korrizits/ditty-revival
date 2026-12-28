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
  return (melody.intro ?? INTRO_BARS * barBeats(melody.meter)) - (melody.pickup ?? 0);
}

// Semitones that move the melody's median note to the vocal center.
// A song can pin it with melody.transpose.
export function autoTranspose(melody) {
  if (typeof melody.transpose === 'number') return melody.transpose;
  const pitches = melody.notes.map(([midi]) => midi).filter((m) => m != null).sort((a, b) => a - b);
  const median = pitches[Math.floor(pitches.length / 2)];
  return Math.round(VOCAL_CENTER_MIDI - median);
}

// An instrumental part can span more than a singer's useful register.
// Preserve the key and the shape of each run. Where an octave change is
// unavoidable, prefer a breath or a leap over breaking the middle of a scale.
export function vocalRegister(notes, transpose) {
  const low = 55, high = 79;
  const outside = pitch => pitch + transpose < low || pitch + transpose > high;
  if (!notes.some(([pitch]) => pitch != null && outside(pitch))) return notes;

  let choices = [], breath = true;
  for (const [index, [source]] of notes.entries()) {
    if (source == null) { breath = true; continue; }
    const next = [];
    const first = source + 12 * Math.ceil((low - transpose - source) / 12);
    for (let pitch = first; pitch + transpose <= high; pitch += 12) {
      const offset = pitch - source;
      const placement = Math.abs(offset) / 12;
      let cost = Infinity, prior;
      for (const prev of choices) {
        const leap = Math.max(0, Math.abs(pitch - prev.pitch) - 5);
        const change = prev.offset === offset ? 0 : 7 + leap * leap;
        const score = prev.cost + (breath ? .04 : 1) * change;
        if (score < cost) { cost = score; prior = prev; }
      }
      next.push({ index, pitch, offset, prior, cost: placement + (prior ? cost : 0) });
    }
    choices = next;
    breath = false;
  }
  const result = notes.slice();
  let best = choices.reduce((a, b) => b.cost < a.cost ? b : a);
  while (best) {
    result[best.index] = [best.pitch, notes[best.index][1]];
    best = best.prior;
  }
  return result;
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

export function chordToMidi(name) {
  const m = name.match(/^([A-G])([#b]?)(maj7|m7|7|m)?/);
  if (!m) return [60, 64, 67];
  const root = 48 + NATURAL[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const third = m[3] === 'm' || m[3] === 'm7' ? 3 : 4;
  const tones = [root, root + third, root + 7];
  if (m[3]?.endsWith('7')) tones.push(root + (m[3] === 'maj7' ? 11 : 10));
  return tones;
}
