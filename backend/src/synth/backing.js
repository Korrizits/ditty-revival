import { biquad, cascade, limit, midiToHz, mixInto, noise, rms, saw } from './dsp.js';
import { chordToMidi } from '../music.js';

// Original backing tracks synthesized from a song's chords and tempo:
// drums, sub-heavy bass, detuned-saw chords and an optional arp, with kick
// sidechain pumping. The reference clips sit the vocal on a dense pop mix
// with heavy lows (REFERENCE_ANALYSIS.md section 2); this stands in for
// Ditty's licensed instrumentals.
//
// Pattern positions are in beats within a bar of `barBeats` (default 4).
// `pluckAt` lists where plucked chords hit when `chords` is 'pluck'.
export const STYLES = {
  // Four-on-the-floor dance pop: offbeat house bass, pumping pad, 16th arp.
  pop: {
    kick: [0, 1, 2, 3],
    clap: [1, 3],
    hats: { step: 0.25, accent: [0.5, 1.5, 2.5, 3.5] },
    openHats: [0.5, 1.5, 2.5, 3.5],
    bass: [0.5, 1.5, 2.5, 3.5].map((b) => [b, 0.4]),
    chords: 'pad',
    arp: 0.25,
    sidechain: 0.75,
  },
  // Laid-back half-time groove: syncopated kick, root bass, 8th plucks.
  chill: {
    kick: [0, 1.5, 2.5],
    clap: [1, 3],
    hats: { step: 0.5, accent: [] },
    openHats: [3.5],
    bass: [[0, 1.4], [1.5, 0.9], [2.5, 1.4]],
    chords: 'pluck',
    arp: null,
    sidechain: 0.35,
  },
  // Big, slower anthem: kick on 1 and 3, sustained pad, 8th arp.
  anthem: {
    kick: [0, 2, 2.75],
    clap: [1, 3],
    hats: { step: 0.5, accent: [0.5, 1.5, 2.5, 3.5] },
    openHats: [],
    bass: [[0, 0.9], [1, 0.9], [2, 0.9], [3, 0.9]],
    chords: 'pad',
    arp: 0.5,
    sidechain: 0.5,
  },
  // 3/4: strong kick on one, "oom-pah-pah" claps and chord stabs on two and three.
  waltz: {
    barBeats: 3,
    kick: [0],
    clap: [1, 2],
    clapGain: 0.32,
    hats: { step: 0.5, accent: [1, 2] },
    openHats: [],
    bass: [[0, 0.95], [2, 0.9]],
    chords: 'pluck',
    pluckAt: [1, 2],
    arp: null,
    sidechain: 0.3,
  },
  // 6/8 (two dotted-quarter pulses per bar): kick on both pulses, backbeat on
  // the second, rolling eighth-note hats and chords, like a jig.
  jig: {
    barBeats: 3,
    kick: [0, 1.5],
    clap: [1.5],
    hats: { step: 0.5, accent: [0, 1.5] },
    openHats: [],
    bass: [[0, 1.4], [1.5, 1.4]],
    chords: 'pluck',
    pluckAt: [0.5, 1, 2, 2.5],
    arp: null,
    sidechain: 0.4,
  },
};

// Drum style for a time signature, keeping 4/4 songs on their own style.
export function styleFor(meter, style) {
  if (meter === '3/4' && ['chamber','ranchera','lullaby','ballad'].includes(style)) return style+'3';
  if (meter === '6/8' && ['lullaby','ballad'].includes(style)) return style+'3';
  if (meter === '3/4') return 'waltz';
  if (meter === '6/8') return 'jig';
  return style;
}

// chords: [{ chord, startTime, endTime }] (already transposed), in seconds.
export function backingTrack(chords, durationSec, sampleRate, { tempo, style = 'pop', outroStart = null, seed = 1 } = {}) {
  const S = STYLES[style] ?? STYLES.pop;
  const barBeats = S.barBeats ?? 4;
  const total = Math.ceil((durationSec + 0.6) * sampleRate);
  const spb = 60 / tempo;
  const rand = noise(seed);
  const bars = Math.ceil(durationSec / (barBeats * spb));
  const at = (sec) => Math.round(sec * sampleRate);

  const drums = new Float32Array(total);
  const music = new Float32Array(total);

  // --- drums ---
  const kick = kickSample(sampleRate, rand);
  const clap = clapSample(sampleRate, rand);
  const hatClosed = hatSample(sampleRate, rand, 0.05, 70);
  const hatOpen = hatSample(sampleRate, rand, 0.3, 11);
  const kickTimes = [];
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * barBeats * spb;
    for (const b of S.kick) {
      const t = t0 + b * spb;
      if (t < durationSec) {
        mixInto(drums, kick, at(t), 1);
        kickTimes.push(t);
      }
    }
    for (const b of S.clap) if (t0 + b * spb < durationSec) mixInto(drums, clap, at(t0 + b * spb), S.clapGain ?? 0.55);
    for (let b = 0; b < barBeats; b += S.hats.step) {
      const t = t0 + b * spb;
      if (t >= durationSec) break;
      if (S.openHats.includes(b)) mixInto(drums, hatOpen, at(t), 0.18);
      else mixInto(drums, hatClosed, at(t), S.hats.accent.includes(b) ? 0.3 : 0.17);
    }
  }
  if (outroStart != null) mixInto(drums, crashSample(sampleRate, rand), at(outroStart), 0.35);

  // Sidechain gain curve: dips right after each kick.
  const duck = new Float32Array(total).fill(1);
  for (const kt of kickTimes) {
    const a = at(kt);
    const len = Math.round(0.28 * sampleRate);
    for (let i = 0; i < len && a + i < total; i++) {
      duck[a + i] = Math.min(duck[a + i], 1 - S.sidechain * Math.exp(-(i / sampleRate) * 14));
    }
  }

  // --- bass, chords, arp, following the chord timeline ---
  const bassLp = biquad('lowpass', 700, 0.9, sampleRate);
  const bass = new Float32Array(total);
  const chordBus = new Float32Array(total);
  for (const c of chords) {
    const triad = chordToMidi(c.chord);
    const root = placeIn(triad[0], 33, 45); // A1..G#2
    const voicing = triad.map((m) => placeIn(m, 55, 67)).sort((x, y) => x - y);

    // Bass hits on the style's grid inside this chord's span.
    forEachHit(c, spb, barBeats, S.bass, (t, len) => {
      const oct = Math.round((t - c.startTime) / spb) % 4 === 3 && style === 'pop' ? 12 : 0;
      bassNote(bass, at(t), at(Math.min(len, c.endTime - t)), midiToHz(root + oct), sampleRate);
    });

    if (S.chords === 'pad') {
      for (const m of voicing) padNote(chordBus, at(c.startTime), at(c.endTime - c.startTime), midiToHz(m), sampleRate, rand);
    } else {
      const pluckAt = S.pluckAt ?? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
      forEachHit(c, spb, barBeats, pluckAt.map((b) => [b, 0.45]), (t, len) => {
        for (const m of voicing) pluckNote(chordBus, at(t), at(len), midiToHz(m), sampleRate, 0.7);
      });
    }

    if (S.arp) {
      const tones = [...voicing.map((m) => m + 12), voicing[1] + 24];
      let k = 0;
      for (let t = c.startTime; t < c.endTime - 1e-6; t += S.arp * spb) {
        pluckNote(music, at(t), at(S.arp * spb * 0.9), midiToHz(tones[k++ % tones.length]), sampleRate, 0.22);
      }
    }
  }
  const lpBass = new Float32Array(total);
  for (let i = 0; i < total; i++) lpBass[i] = bassLp(bass[i]);
  const padLp = biquad('lowpass', S.chords === 'pad' ? 2200 : 3200, 0.7, sampleRate);
  // Scoop the chord mids so the vocal owns 400-900 Hz, like the references.
  const padScoop = biquad('peaking', 600, 0.8, sampleRate, -5);
  for (let i = 0; i < total; i++) {
    music[i] = (music[i] + padScoop(padLp(chordBus[i])) * 0.5 + lpBass[i] * 0.9) * duck[i];
  }

  // --- master: balance, glue, fade at the very end ---
  const out = new Float32Array(total);
  const dScale = 0.16 / Math.max(1e-6, rms(drums));
  const mScale = 0.14 / Math.max(1e-6, rms(music));
  for (let i = 0; i < total; i++) out[i] = drums[i] * dScale + music[i] * mScale;
  return masterBacking(out, durationSec, sampleRate);
}

// Master tone for a backing track, in place: less low-mid mud and more top
// (hats, air), matching the band balance of an original Ditty render's
// instrumental end card, with a small dip around 3 kHz so the backing
// doesn't cover the voice's consonants. Then a limiter and a fade at the end.
export function masterBacking(out, durationSec, sampleRate) {
  const mudCut = biquad('peaking', 300, 0.9, sampleRate, -5);
  const pocket = biquad('peaking', 3000, 0.8, sampleRate, -3);
  const air = biquad('highshelf', 5000, 0.7, sampleRate, 3);
  cascade(out, [mudCut, pocket, air]);
  limit(out, sampleRate, { ceiling: 0.95, lookaheadMs: 3, releaseMs: 80 });
  const fadeStart = Math.round(Math.max(0, durationSec - 0.5) * sampleRate);
  for (let i = fadeStart; i < out.length; i++) out[i] *= Math.max(0, 1 - (i - fadeStart) / (0.5 * sampleRate));
  return out;
}

function forEachHit(chord, spb, barBeats, pattern, fn) {
  const barLen = barBeats * spb;
  const firstBar = Math.floor(chord.startTime / barLen + 1e-6);
  for (let bar = firstBar; bar * barLen < chord.endTime; bar++) {
    for (const [b, beats] of pattern) {
      const t = bar * barLen + b * spb;
      if (t >= chord.startTime - 1e-6 && t < chord.endTime - 1e-6) fn(t, beats * spb);
    }
  }
}

function placeIn(midi, lo, hi) {
  let m = midi;
  while (m < lo) m += 12;
  while (m >= hi) m -= 12;
  return m;
}

// --- instruments ---

function kickSample(sr, rand) {
  const len = Math.round(0.4 * sr);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = 46 + 120 * Math.exp(-t * 32);
    phase += (2 * Math.PI * f) / sr;
    out[i] = Math.sin(phase) * Math.exp(-t * 7.5) + (t < 0.004 ? rand() * 0.4 * (1 - t / 0.004) : 0);
  }
  return out;
}

function clapSample(sr, rand) {
  const len = Math.round(0.3 * sr);
  const out = new Float32Array(len);
  const bp = biquad('bandpass', 1600, 0.9, sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    // Three quick bursts, then a tail: the classic hand-clap shape.
    const bursts = [0, 0.009, 0.018].reduce((e, s) => e + (t >= s ? Math.exp(-(t - s) * 120) : 0), 0);
    const env = Math.min(1.2, bursts) + Math.exp(-t * 16) * 0.6;
    out[i] = bp(rand()) * env * 2.2 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 35) * 0.25;
  }
  return out;
}

function hatSample(sr, rand, seconds, decay) {
  const len = Math.round(seconds * sr);
  const out = new Float32Array(len);
  const hp = biquad('highpass', 7500, 0.7, sr);
  for (let i = 0; i < len; i++) out[i] = hp(rand()) * Math.exp(-(i / sr) * decay);
  return out;
}

function crashSample(sr, rand) {
  const len = Math.round(2.2 * sr);
  const out = new Float32Array(len);
  const hp = biquad('highpass', 4000, 0.6, sr);
  for (let i = 0; i < len; i++) out[i] = hp(rand()) * Math.exp(-(i / sr) * 2.2);
  return out;
}

function bassNote(dst, start, len, freq, sr) {
  let phase = 0;
  const dt = freq / sr;
  for (let i = 0; i < len && start + i < dst.length; i++) {
    const t = i / sr;
    phase = (phase + dt) % 1;
    const env = Math.min(1, t / 0.004) * (0.75 + 0.25 * Math.exp(-t * 10)) * Math.min(1, (len - i) / (0.015 * sr));
    dst[start + i] += (saw(phase, dt) * 0.6 + Math.sin(2 * Math.PI * phase) * 0.8) * env;
  }
}

function padNote(dst, start, len, freq, sr, rand) {
  const detune = [0.996, 1.004];
  const phases = [(rand() + 1) / 2, (rand() + 1) / 2];
  for (let i = 0; i < len && start + i < dst.length; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.02) * Math.min(1, (len - i) / (0.04 * sr));
    let s = 0;
    for (let v = 0; v < 2; v++) {
      const dt = (freq * detune[v]) / sr;
      phases[v] = (phases[v] + dt) % 1;
      s += saw(phases[v], dt);
    }
    dst[start + i] += s * 0.35 * env;
  }
}

function pluckNote(dst, start, len, freq, sr, gain) {
  let phase = 0;
  const dt = freq / sr;
  for (let i = 0; i < len && start + i < dst.length; i++) {
    const t = i / sr;
    phase = (phase + dt) % 1;
    const env = Math.min(1, t / 0.002) * Math.exp(-t * 9) * Math.min(1, (len - i) / (0.01 * sr));
    dst[start + i] += saw(phase, dt) * env * gain;
  }
}
