import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_VOICE, phonemeIds, piperAvailable, pitchContour, singPiper, wordIpa } from '../src/synth/piper.js';
import { DURATIONS, patchPiper } from '../src/synth/onnxpatch.js';
import { trackPitch, tuneToNote } from '../src/synth/psola.js';

const syl = (onset, vowel, coda, stress) => ({ onset, vowel, coda, stress });

test('words are spelled the way the voice was trained (espeak-style American English)', () => {
  // Reduced unstressed vowels, a short final "ee", tapped t/d, stress marks.
  assert.equal(wordIpa([syl(['b'], 'ah', [], 0), syl(['n'], 'ae', [], 1), syl(['n'], 'ah', [], 0)]), 'bənˈænə');
  assert.equal(wordIpa([syl(['p'], 'aa', [], 1), syl(['r', 't'], 'iy', [], 0)]), 'pˈɑːɹɾi');
  assert.equal(wordIpa([syl(['n'], 'eh', [], 1), syl(['v'], 'er', [], 0)]), 'nˈɛvɚ');
  // Function words stay unstressed, as in a sentence.
  assert.equal(wordIpa([syl(['dh'], 'ah', [], 0)]), 'ðə');
  // A word the dictionary doesn't know stresses its first vowel.
  assert.equal(wordIpa([syl(['p'], 'iy', []), syl(['t', 's'], 'ah', [])]), 'pˈiːtsʌ');
});

test('phoneme ids follow Piper BOS / phoneme+pad / EOS layout', () => {
  const idMap = { '^': [1], $: [2], _: [0], a: [14], b: [15] };
  assert.deepEqual(phonemeIds(idMap, 'ab?'), [1, 14, 0, 15, 0, 2]);
});

// A 200 Hz pulse-ish "voice" with a short noise "consonant" in front.
function fakeSyllable(sr) {
  const out = new Float32Array(Math.round(0.4 * sr));
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = t < 0.04 ? (Math.sin(i * 12.9898) * 43758.5453) % 1 * 0.2 : 0.5 * Math.sin(2 * Math.PI * 200 * t) + 0.25 * Math.sin(4 * Math.PI * 200 * t);
  }
  return out;
}

test('PSOLA snaps pitch to the note and fills the note length', () => {
  const sr = 22050;
  const len = Math.round(0.6 * sr);
  const tuned = tuneToNote(fakeSyllable(sr), sr, 330, len);
  assert.equal(tuned.length, len);
  const { f0 } = trackPitch(tuned, sr);
  const voiced = [...f0].filter((f) => f > 0);
  const median = voiced.sort((a, b) => a - b)[voiced.length >> 1];
  assert.ok(Math.abs(1200 * Math.log2(median / 330)) < 30, `median ${median} Hz`);
  // Voiced for most of the stretched note (vowel stretched, not padded).
  assert.ok(voiced.length / f0.length > 0.6, `voiced ${voiced.length}/${f0.length}`);
});

test('PSOLA follows a pitch change inside one held syllable', () => {
  const sr = 22050;
  const len = Math.round(0.8 * sr);
  const tuned = tuneToNote(fakeSyllable(sr), sr, (ts) => (ts < len / 2 ? 262 : 392), len);
  const { f0, hop } = trackPitch(tuned, sr);
  const at = (sec) => f0[Math.floor((sec * sr) / hop)];
  assert.ok(Math.abs(at(0.25) - 262) < 15, `first half ${at(0.25)}`);
  assert.ok(Math.abs(at(0.65) - 392) < 20, `second half ${at(0.65)}`);
});

test('PSOLA output is clean (energy sits on the target harmonics)', () => {
  const sr = 22050;
  const src = new Float32Array(Math.round(0.5 * sr));
  for (let i = 0; i < src.length; i++) {
    let s = 0;
    for (let h = 1; h <= 10; h++) s += Math.sin(2 * Math.PI * 200 * h * (i / sr)) / h;
    src[i] = 0.3 * s;
  }
  const out = tuneToNote(src, sr, 370, Math.round(0.6 * sr)).subarray(Math.round(0.15 * sr), Math.round(0.45 * sr));
  let harm = 0;
  let total = 0;
  for (let f = 50; f < 4000; f += 5) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < out.length; i++) {
      re += out[i] * Math.cos((2 * Math.PI * f * i) / sr);
      im -= out[i] * Math.sin((2 * Math.PI * f * i) / sr);
    }
    const p = re * re + im * im;
    total += p;
    if (Math.abs(f / 370 - Math.round(f / 370)) * 370 < 12) harm += p;
  }
  // The old truncated-grain PSOLA scored ~0.70 here (audible buzz).
  assert.ok(harm / total > 0.95, `purity ${(harm / total).toFixed(3)}`);
});

test('pitch line: S-curve glides, phrase scoops and delayed vibrato on long notes; hardtune stays flat', () => {
  const notes = [
    { startSec: 1, endSec: 1.2, midi: 64 },
    { startSec: 1.25, endSec: 2.25, midi: 67 }, // joined to the first, long
    { startSec: 3, endSec: 3.3, midi: 62 }, // after a rest: a new phrase
  ];
  const { pitchAt, vibratoAt } = pitchContour(notes, 'natural');
  assert.ok(Math.abs(pitchAt(1.1) - 64) < 0.05, 'flat before the glide');
  // The glide is centered on the beat: halfway there on it.
  assert.ok(Math.abs(pitchAt(1.25) - 65.5) < 0.3, `mid-glide ${pitchAt(1.25)}`);
  // On pitch once the glide (and its small overshoot) settle, before vibrato.
  assert.ok(Math.abs(pitchAt(1.55) - 67) < 0.05, `settled ${pitchAt(1.55)}`);
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = 1.9; t < 2.15; t += 0.002) {
    lo = Math.min(lo, pitchAt(t));
    hi = Math.max(hi, pitchAt(t));
  }
  assert.ok(hi - lo > 0.7 && hi - lo < 1.5, `vibrato ${hi - lo} semitones peak to peak`);
  assert.equal(vibratoAt(1.1), 0, 'no vibrato on short notes');
  assert.ok(pitchAt(3) < 61, `scoops up into a phrase start: ${pitchAt(3)}`);
  assert.ok(Math.abs(pitchAt(3.2) - 62) < 0.05);
  const flat = pitchContour(notes, 'hardtune');
  for (let t = 1.3; t < 2.2; t += 0.05) assert.ok(Math.abs(flat.pitchAt(t) - 67) < 1e-9);
});

test('long notes are held on the vowel, not on a quieter, steadier consonant next to it', () => {
  const sr = 22050;
  // A quiet, perfectly steady "m" (0.2 s) before a loud vowel whose timbre
  // keeps moving: the hold must still land on the vowel. (Picking only the
  // steadiest stretch held the "m": level 0.057.)
  const src = new Float32Array(Math.round(0.35 * sr));
  for (let i = 0; i < src.length; i++) {
    const t = i / sr;
    const ph = 2 * Math.PI * 200 * t;
    src[i] = t < 0.2 ? 0.08 * Math.sin(ph) : 0.5 * (Math.sin(ph) + (0.3 + 3 * (t - 0.2)) * Math.sin(2 * ph));
  }
  const out = tuneToNote(src, sr, 200, Math.round(1 * sr));
  const rmsAt = (a, b) => {
    let e = 0;
    for (let i = Math.round(a * sr); i < Math.round(b * sr); i++) e += out[i] ** 2;
    return Math.sqrt(e / Math.round((b - a) * sr));
  };
  const mid = rmsAt(0.4, 0.6);
  assert.ok(mid > 0.25, `held level ${mid.toFixed(3)} (the quiet "m" is 0.057)`);
});

test('a very short vowel is held on its loudest periods, not played in slow motion', () => {
  const sr = 22050;
  // 45 ms of vowel stretched over 0.6 s.
  const src = new Float32Array(Math.round(0.045 * sr));
  for (let i = 0; i < src.length; i++) src[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / sr) * Math.sin((Math.PI * i) / src.length);
  const out = tuneToNote(src, sr, 300, Math.round(0.6 * sr));
  const { f0 } = trackPitch(out, sr);
  const voiced = [...f0].filter((f) => f > 0).length / f0.length;
  assert.ok(voiced > 0.6, `voiced ${voiced.toFixed(2)} of the note`);
});

test('long notes sustain on the steadiest part of the vowel instead of slowing it down', () => {
  const sr = 22050;
  // 0.3 s vowel at 200 Hz whose 2nd-harmonic level ramps 0 -> 0.5, holds,
  // then ramps 0.5 -> 1 (a moving "formant" with a steady middle).
  const src = new Float32Array(Math.round(0.3 * sr));
  for (let i = 0; i < src.length; i++) {
    const t = i / sr;
    const a = t < 0.1 ? 5 * t : t < 0.2 ? 0.5 : 0.5 + 5 * (t - 0.2);
    src[i] = 0.4 * (Math.sin(2 * Math.PI * 200 * t) + a * Math.sin(4 * Math.PI * 200 * t));
  }
  const out = tuneToNote(src, sr, 200, Math.round(1.2 * sr));
  const level = (x, f) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < x.length; i++) {
      re += x[i] * Math.cos((2 * Math.PI * f * i) / sr);
      im -= x[i] * Math.sin((2 * Math.PI * f * i) / sr);
    }
    return Math.hypot(re, im);
  };
  // Slowing the vowel down would sweep this ratio from ~0.4 to ~0.6 here.
  for (const at of [0.3, 0.5, 0.7, 0.9]) {
    const w = out.subarray(Math.round(at * sr), Math.round((at + 0.05) * sr));
    const ratio = level(w, 400) / level(w, 200);
    assert.ok(Math.abs(ratio - 0.5) < 0.07, `2nd harmonic ratio ${ratio.toFixed(2)} at ${at}s`);
  }
});

test('formant shift brightens the timbre without changing pitch', () => {
  const sr = 22050;
  // Harmonic tone with a resonance around 800 Hz.
  const src = new Float32Array(Math.round(0.5 * sr));
  for (let i = 0; i < src.length; i++) {
    let s = 0;
    for (let h = 1; h <= 20; h++) s += Math.sin(2 * Math.PI * 200 * h * (i / sr)) / (1 + ((200 * h - 800) / 200) ** 2);
    src[i] = 0.4 * s;
  }
  const centroid = (x) => {
    let num = 0;
    let den = 0;
    for (let f = 100; f < 3000; f += 20) {
      let re = 0;
      let im = 0;
      for (let i = 0; i < x.length; i++) {
        re += x[i] * Math.cos((2 * Math.PI * f * i) / sr);
        im -= x[i] * Math.sin((2 * Math.PI * f * i) / sr);
      }
      const p = re * re + im * im;
      num += f * p;
      den += p;
    }
    return num / den;
  };
  const seg = (x) => x.subarray(Math.round(0.15 * sr), Math.round(0.35 * sr));
  const plain = tuneToNote(src, sr, 300, Math.round(0.5 * sr));
  const bright = tuneToNote(src, sr, 300, Math.round(0.5 * sr), { formant: 1.15 });
  assert.ok(centroid(seg(bright)) > centroid(seg(plain)) * 1.05, 'resonance moved up');
  const pitchOf = (x) => {
    const f = [...trackPitch(seg(x), sr).f0].filter((v) => v > 0).sort((a, b) => a - b);
    return f[f.length >> 1];
  };
  assert.ok(Math.abs(pitchOf(bright) - 300) < 10, `pitch ${pitchOf(bright)}`);
});

test('Piper sings a short score when the voice is installed', { skip: !piperAvailable() && 'Piper voice not installed' }, async () => {
  const score = {
    durationSec: 1,
    notes: [
      { word: 'hello', lyric: 'hel', wordIndex: 0, midi: 66, startSec: 0, durationSec: 0.4 },
      { word: 'hello', lyric: 'lo', wordIndex: 0, midi: 69, startSec: 0.5, durationSec: 0.4 },
    ],
  };
  const out = await singPiper(score, 22050);
  assert.ok(out.length >= 22050);
  const { f0 } = trackPitch(out, 22050);
  const voiced = [...f0].filter((f) => f > 0).sort((a, b) => a - b);
  assert.ok(voiced.length > 20, 'has voiced singing');
  const median = voiced[voiced.length >> 1];
  // Notes 66 (370 Hz) and 69 (440 Hz).
  assert.ok(median > 340 && median < 470, `median ${median} Hz`);
});

test('patched voice reports phoneme durations and takes them back', { skip: !piperAvailable() && 'Piper voice not installed' }, async () => {
  const ort = await import('onnxruntime-node');
  const path = process.env.PIPER_VOICE ?? DEFAULT_VOICE;
  const cfg = JSON.parse(readFileSync(path + '.json', 'utf8'));
  const bytes = readFileSync(path);
  const measure = await ort.InferenceSession.create(patchPiper(bytes, 'durations-out'));
  const speak = await ort.InferenceSession.create(patchPiper(bytes, 'durations-in'));
  const ids = phonemeIds(cfg.phoneme_id_map, 'hˈɛloʊ.');
  const feeds = (d) => {
    const f = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(0, 1, 0), [3]),
    };
    if (d) f[DURATIONS] = new ort.Tensor('float32', Float32Array.from(d), [1, 1, ids.length]);
    return f;
  };
  const r = await measure.run(feeds());
  const frames = Array.from(r[DURATIONS].data);
  assert.equal(frames.length, ids.length);
  const total = frames.reduce((a, b) => a + b, 0);
  assert.equal(r.output.data.length, total * 256);
  // Doubling every duration doubles the audio.
  const doubled = await speak.run(feeds(frames.map((f) => 2 * f)));
  assert.equal(doubled.output.data.length, 2 * total * 256);
});

test('phrase singing lands each note on its pitch, legato', { skip: !piperAvailable() && 'Piper voice not installed' }, async () => {
  const note = (lyric, word, wordIndex, midi, startSec) => ({ lyric, word, wordIndex, midi, startSec, durationSec: 0.45 });
  const score = { durationSec: 2, notes: [note('la', 'la', 0, 64, 0.3), note('la', 'la', 1, 67, 0.8), note('la', 'la', 2, 71, 1.3)] };
  const sr = 22050;
  const out = await singPiper(score, sr);
  const { f0, hop } = trackPitch(out, sr, { minHz: 150, maxHz: 700 });
  for (const n of score.notes) {
    const vals = [];
    for (let t = n.startSec + 0.15; t < n.startSec + 0.4; t += 0.01) {
      const v = f0[Math.floor((t * sr) / hop)];
      if (v > 0) vals.push(v);
    }
    vals.sort((a, b) => a - b);
    const med = vals[vals.length >> 1];
    const want = 440 * 2 ** ((n.midi - 69) / 12);
    assert.ok(vals.length > 15, `note at ${n.startSec}s is sung`);
    assert.ok(Math.abs(1200 * Math.log2(med / want)) < 60, `note at ${n.startSec}s: ${med?.toFixed(0)} Hz, want ${want.toFixed(0)}`);
  }
});
