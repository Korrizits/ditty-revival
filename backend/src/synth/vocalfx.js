import { biquad } from './dsp.js';

// Kept low: saturated top end reads as grit on a resynthesized voice.
const EXCITER = Number(process.env.VOICE_EXCITER ?? 0.1);

// The processed "app voice" of the reference clips: bright and upfront.
// Chain: high-pass (rumble), mud cut, presence and air boosts, a fast
// compressor that keeps every syllable equally loud, and a short, small room
// reverb so the dry TTS doesn't sound pasted on.
// Reverb kept light: more blurs consonants into the next syllable.
// EQ by voice, fitted to the harmonic profile of four original Ditty
// renders: their voice keeps harmonics 1-6 at about the same level (a
// bright, pressed singing tone).
//   tts:    a TTS reading voice, dominated by its first two harmonics: less
//           low-mid body, a broad presence lift around 1.7 kHz, a little air
//   singer: a recorded singer (UTAU bank), already strong up to the 4th but
//           falling off above: a gentler cut near 900 Hz, presence higher up
const TONES = {
  tts: (sr) => [
    biquad('peaking', 320, 1.0, sr, -3),
    biquad('peaking', 600, 0.8, sr, -6),
    biquad('peaking', 1700, 0.9, sr, 8),
    biquad('peaking', 3200, 0.9, sr, 2),
    biquad('highshelf', 6500, 0.7, sr, 3),
  ],
  singer: (sr) => [
    biquad('peaking', 320, 1.0, sr, -2),
    biquad('peaking', 900, 0.8, sr, -4),
    biquad('peaking', 2400, 0.9, sr, 6),
    biquad('highshelf', 6500, 0.7, sr, 3),
  ],
};

export function vocalChain(x, sr, { reverbMix = 0.07, tone = 'tts', breath = tone === 'singer' ? 0 : Number(process.env.VOICE_BREATH ?? 0.015) } = {}) {
  if (breath > 0) x = addBreath(x, sr, breath);
  const stages = [biquad('highpass', 120, 0.7, sr), ...(TONES[tone] ?? TONES.tts)(sr)];
  // Exciter: saturate only the top end to add the bright harmonics a
  // purpose-built singing synth has and a soft TTS voice lacks.
  const exciterHp = biquad('highpass', 2500, 0.7, sr);
  const y = new Float32Array(x.length);
  let peak = 0;
  for (const s of x) peak = Math.max(peak, Math.abs(s));
  const drive = peak > 0 ? 3 / peak : 1;
  for (let i = 0; i < x.length; i++) {
    let s = x[i];
    for (const f of stages) s = f(s);
    const hi = exciterHp(s);
    y[i] = s + (Math.tanh(hi * drive) / drive) * EXCITER;
  }
  compress(y, sr, { thresholdDb: -20, ratio: 4, attackMs: 3, releaseMs: 60 });
  return reverbMix > 0 ? reverb(y, sr, reverbMix) : y;
}

// Airy breath noise that follows the voice's level: high-passed noise scaled
// by a 10 ms envelope. Real (especially young female) voices carry some of
// this; a resynthesized voice without it sounds synthetic.
export function addBreath(x, sr, amount) {
  const hp = biquad('highpass', 3500, 0.7, sr);
  const lp = biquad('lowpass', 9000, 0.7, sr);
  const a = Math.exp(-1 / (0.01 * sr));
  let env = 0;
  let s = 22222;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    env = a * env + (1 - a) * Math.abs(x[i]);
    s = (s * 1103515245 + 12345) >>> 0;
    const n = lp(hp(s / 2147483648 - 1));
    y[i] = x[i] + n * env * amount * 6;
  }
  return y;
}

export function compress(x, sr, { thresholdDb, ratio, attackMs, releaseMs }) {
  const th = 10 ** (thresholdDb / 20);
  const att = Math.exp(-1 / ((attackMs / 1000) * sr));
  const rel = Math.exp(-1 / ((releaseMs / 1000) * sr));
  let env = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    env = a > env ? att * env + (1 - att) * a : rel * env + (1 - rel) * a;
    if (env > th) x[i] *= (th * (env / th) ** (1 / ratio)) / env;
  }
  return x;
}

// Small Schroeder room: four damped combs into two allpasses.
export function reverb(x, sr, mix) {
  const scale = sr / 44100;
  const combs = [1116, 1188, 1277, 1356].map((d) => ({ buf: new Float32Array(Math.round(d * scale * 0.6)), i: 0, lp: 0 }));
  const alls = [556, 341].map((d) => ({ buf: new Float32Array(Math.round(d * scale)), i: 0 }));
  const out = new Float32Array(x.length + Math.round(0.3 * sr));
  for (let n = 0; n < out.length; n++) {
    const input = n < x.length ? x[n] : 0;
    let wet = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.lp = y * 0.6 + c.lp * 0.4; // damping
      c.buf[c.i] = input + c.lp * 0.72;
      c.i = (c.i + 1) % c.buf.length;
      wet += y;
    }
    wet /= combs.length;
    for (const a of alls) {
      const y = a.buf[a.i];
      a.buf[a.i] = wet + y * 0.5;
      a.i = (a.i + 1) % a.buf.length;
      wet = y - wet * 0.5;
    }
    out[n] = input * (1 - mix) + wet * mix * 2;
  }
  return out;
}
