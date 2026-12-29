import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipRap, pitchContour, rapContour } from '../src/synth/phrasing.js';

test('rap attacks fall in pitch and leave rests only at word boundaries', () => {
  const parts = [0,0,1].map((wordIndex,i) => ({
    wordIndex, startSec:i*.5, endSec:(i+1)*.5,
    syllables:[{stress:1}], segments:[{midi:54}], boundary:i===2,
  }));
  const clipped = clipRap(parts);
  assert.equal(clipped[0].endSec,.5);
  assert.ok(clipped[1].endSec<.72 && clipped[2].endSec<1.22);
  const {pitchAt} = rapContour(parts,{id:'rap',shift:-12});
  assert.ok(pitchAt(.04)-pitchAt(.32)>2.5);
  assert.ok(pitchAt(1.32)<pitchAt(.32));
  assert.equal(parts[1].endSec,1);
});
import { joinVowel, trackPitch, tuneToNote } from '../src/synth/psola.js';

test('a bright vowel keeps its fundamental when a higher harmonic dominates',()=>{
  const sr = 44100;
  // The 989 Hz partial can give an early YIN dip at 494 Hz, even
  // though only the period of the 330 Hz fundamental repeats cleanly.
  for (const [hz,dominant] of [[329.63,3],[330,2],[180,3],[246.94,1],[660,1]]) {
    const x = Float32Array.from({length:sr/3},(_,i)=>{
      const phase = 2*Math.PI*hz*i/sr;
      return .17*Math.sin(phase)+.075*Math.sin(phase*5)+.91*Math.sin(phase*dominant);
    });
    const {f0} = trackPitch(x,sr,{minHz:145,maxHz:690});
    const median = f0.sort()[f0.length>>1];
    assert.ok(Math.abs(median-hz)<1,`expected ${hz}, got ${median}`);
  }
});

test('a silent source produces no pitch',()=>{
  const {f0} = trackPitch(new Float32Array(8192),44100);
  assert.ok(f0.every(hz=>hz===0));
});

test('a cancelling vowel crossfade recovers its level without shifting either endpoint', () => {
  const period = 100, fade = 1000, at = 45;
  const sine = i => Math.sin(2 * Math.PI * i / period);
  const make = phase => Float32Array.from({length: fade + 100}, (_, i) => -sine(i - phase));
  const out = new Float32Array(at + fade);
  for (let i = 0; i < fade; i++) out[at + i] = sine(i) * Math.cos(Math.PI / 2 * i / fade);
  const aligned = joinVowel(out, at, make(0), fade, period, make);
  for (let i = 0; i < fade; i++) {
    const sum = out[at + i] + Math.sin(Math.PI / 2 * i / fade) * aligned[i];
    assert.ok(Math.abs(sum - sine(i)) < .03, `sample ${i} has a hole or a spike`);
  }
  assert.equal(aligned.length, fade + 100);
  assert.ok(out.subarray(0, at).every(x => x === 0));
});

test('short, silent and already aligned joins do not re-synthesize a recording', () => {
  const same = Float32Array.from({length:1000}, (_, i) => Math.sin(i * Math.PI / 50));
  const silence = new Float32Array(same.length);
  const opposite = same.map(x => -x);
  for (const [a,b,n] of [[same,same,750], [same,silence,750], [same,opposite,300]]) {
    assert.equal(joinVowel(a, 0, b, n, 100, () => assert.fail('should keep original')), b);
  }
});

test('Natural holds the start of a 600 ms note as still as a long one', () => {
  const contour = (duration, style) => pitchContour([{startSec:0, endSec:duration, midi:66}], style);
  for (const d of [.6, .66, .8, 1.35]) {
    const line = contour(d, 'natural');
    for (let ms = 150; ms < 470; ms += 5) assert.equal(line.pitchAt(ms / 1000), 66);
    assert.ok(Math.abs(line.vibratoAt(.51)) > .1);
  }
  const held = contour(1.35, 'natural');
  const cents = Array.from({length:500}, (_, i) => (held.pitchAt(.74 + i/1000) - 66) * 100);
  const span = Math.max(...cents) - Math.min(...cents);
  assert.ok(span >= 110 && span <= 130, `vibrato span ${span}`);
  assert.equal(contour(1.35, 'hardtune').vibratoAt(.51), 0);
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
  assert.equal(vibratoAt(1.70), 0, 'holds start on a steady pitch');
  assert.ok(Math.abs(pitchAt(1.40) - 67) < .04, 'the short overshoot settles within the note');
  assert.ok(Math.abs(pitchAt(3) - 60) < .01, 'a two semitone scoop for a new phrase');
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
