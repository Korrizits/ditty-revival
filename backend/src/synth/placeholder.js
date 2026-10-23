// Placeholder "singer": a vowel-shaped harmonic tone per syllable. It sounds
// robotic on purpose. It exists so the pipeline and contract can be tested
// before a real singing synth (DiffSinger, OpenUtau, Sinsy...) is wired in.

// Rough first/second formants (Hz) for the vowel sound of a syllable.
const FORMANTS = {
  a: [800, 1200],
  e: [500, 1900],
  i: [300, 2300],
  o: [500, 900],
  u: [350, 800],
  y: [300, 2300],
};

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function vowelOf(syllable) {
  const m = syllable.match(/[aeiouy]/);
  return m ? m[0] : 'a';
}

function resonance(freq, center, width) {
  const d = (freq - center) / width;
  return 1 / (1 + d * d);
}

export function singPlaceholder(score, sampleRate) {
  const total = Math.ceil((score.durationSec + 0.5) * sampleRate);
  const out = new Float32Array(total);

  for (const note of score.notes) {
    const f0 = midiToHz(note.midi);
    const [f1, f2] = FORMANTS[vowelOf(note.lyric)];
    const start = Math.floor(note.startSec * sampleRate);
    const len = Math.floor(note.durationSec * sampleRate * 0.95);

    // Per-harmonic weights shaped by the two formants.
    const harmonics = [];
    for (let h = 1; h * f0 < 5000; h++) {
      const f = h * f0;
      harmonics.push([h, (resonance(f, f1, 120) + 0.7 * resonance(f, f2, 180)) / h ** 0.5]);
    }

    const hasOnset = /^[^aeiouy]/.test(note.lyric);
    // Hard-tuned like Ditty: dead-flat pitch, no vibrato.
    let phase = 0;
    for (let i = 0; i < len && start + i < total; i++) {
      const t = i / sampleRate;
      phase += (2 * Math.PI * f0) / sampleRate;

      let s = 0;
      for (const [h, w] of harmonics) s += w * Math.sin(h * phase);

      const attack = Math.min(1, t / 0.01);
      const release = Math.min(1, (len - i) / (0.02 * sampleRate));
      let sample = 0.25 * s * attack * release;

      // A short noise burst stands in for a leading consonant.
      if (hasOnset && t < 0.025) sample += (Math.random() * 2 - 1) * 0.15 * (1 - t / 0.025);

      out[start + i] += sample;
    }
  }
  return out;
}

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function chordToMidi(name) {
  const m = name.match(/^([A-G])([#b]?)(m(?!aj))?/);
  if (!m) return [60, 64, 67];
  const root = 48 + NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const third = m[3] ? 3 : 4;
  return [root, root + third, root + 7];
}
