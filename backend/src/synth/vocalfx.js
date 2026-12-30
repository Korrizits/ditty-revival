import { biquad, cascade, samplePeak } from './dsp.js';

// Kept low: saturated top end reads as grit on a resynthesized voice.
const EXCITER = Number(process.env.VOICE_EXCITER ?? 0.1);

// A high-pass filter, presence EQ, light saturation, fast compression
// and a short room keep the lead above the band. Guest recordings and
// external speech programs need more high-frequency lift.
const TONES = {
  // The Pop layer already has a bright upper register. Pull back the
  // broad nasal peak and the sharpest partials before compression.
  classic: (sr,voice) => voice?.layer==='pop' ? [
    biquad('peaking', 970, .81, sr, -3.22),
    biquad('peaking', 3680, 1.21, sr, -1.3),
    biquad('highshelf', 6590, .7, sr, -3.5),
  ] : voice?.expression==='soprano' ? [
    biquad('peaking', 1830, .91, sr, .7),
    biquad('highshelf', 6770, .74, sr, -1.35),
  ] : voice?.layer==='alto' ? [
    biquad('peaking', 1830, 1.1, sr, -1.64),
    biquad('peaking', 3600, 1.29, sr, 1.65),
    biquad('highshelf', 6560, .71, sr, -3.96),
  ] : voice?.layer==='tenor' ? [
    biquad('peaking', 1135, .86, sr, -1.64),
    biquad('peaking', 2630, 1.61, sr, 1.13),
    biquad('highshelf', 6970, .75, sr, -1.7),
  ] : [
    biquad('peaking', 1300, .95, sr, .75),
    biquad('highshelf', 7600, .75, sr, -1.1),
  ],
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
  pop: sr => [
    biquad('peaking', 350, .85, sr, -3.2),
    biquad('peaking', 716, 2.25, sr, -5.7),
    biquad('peaking', 1030, 2.25, sr, -.45),
    biquad('peaking', 2200, 1.18, sr, 8.75),
    biquad('highshelf', 4900, .7, sr, 3.1),
  ],
};

export function vocalChain(x, sr, { reverbMix = 0.07, tone = 'tts', voice, tempo, breath = tone === 'tts' ? Number(process.env.VOICE_BREATH ?? 0.015) : 0 } = {}) {
  if (breath > 0) x = addBreath(x, sr, breath);
  if (tone === 'singer' && voice?.shift > -6) tone = 'pop';
  const stages = [biquad('highpass', 120, 0.7, sr), ...(TONES[tone] ?? TONES.tts)(sr,voice)];
  // Exciter: saturate only the top end to add the bright harmonics a
  // purpose-built singing synth has and a soft TTS voice lacks.
  const exciterHp = biquad('highpass', 2500, 0.7, sr);
  const y = new Float32Array(x.length);
  const filtered = cascade(x, stages, new Float64Array(x.length));
  const peak = samplePeak(x);
  const drive = peak > 0 ? 3 / peak : 1;
  for (let i = 0; i < x.length; i++) {
    const s = filtered[i];
    const hi = exciterHp(s);
    y[i] = s + (Math.tanh(hi * drive) / drive) * EXCITER;
  }
  if (tone==='classic') compress(y,sr,{thresholdDb:-14,ratio:2,attackMs:5,releaseMs:55});
  else compress(y, sr, { thresholdDb: -20, ratio: 4, attackMs: 3, releaseMs: 60 });
  if (voice?.expression === 'metal') metallic(y, sr);
  if (voice?.echo) beatEcho(y,sr,tempo,voice.echo,voice.send,voice.layer);
  return reverbMix > 0 ? reverb(y, sr, reverbMix) : y;
}

// The repeats in the lower voices lose bass and treble on every pass.
// Filter only the return. Filtering the dry path as well hides the first
// consonant and makes the echo sound louder than the word that caused it.
export function beatEcho(samples,sr,tempo,beats,send=.31,layer) {
  const delay = Math.round(sr*60*beats/tempo);
  if (!(delay>0 && delay<samples.length && send>0 && send<=1)) return;
  const room = new Float32Array(delay);
  // Indie retains more upper formants on each pass. Reduce the input
  // to the delay without reducing the feedback on later repeats.
  const indie = layer==='indie';
  const level = indie ? send*.8 : send;
  const cutBass = indie ? biquad('highpass',326,.57,sr) : biquad('highpass',390,.7,sr);
  const cutTreble = indie ? biquad('lowpass',4000,.41,sr) : biquad('lowpass',1780,.73,sr);
  for (let i=0, at=0; i<samples.length; i++) {
    const echo = room[at];
    room[at] = cutTreble(cutBass(samples[i]*level + echo*.42));
    samples[i] += echo;
    if (++at===delay) at = 0;
  }
}

// Resonant short delays on the vocal body only. Leave the sibilants and
// stops dry so they are not obscured by the modulated low frequencies.
function metallic(samples, sr) {
  const body = biquad('lowpass', 1800, .7, sr);
  const echo = new Float32Array(Math.round(.0167 * sr));
  const rate = 2 * Math.PI * 37 / sr;
  for (let i=0; i<samples.length; i++) {
    const low = body(samples[i]);
    const at = i % echo.length;
    const reflection = echo[at];
    echo[at] = low + .54 * reflection;
    samples[i] += .65 * low * Math.sin(rate * i) + .44 * reflection;
  }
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
  if (globalThis.__dittyRoom) {
    out.set(x);
    const delays = Float64Array.from([...combs,...alls],line=>line.buf.length);
    if (!globalThis.__dittyRoom(out,mix,delays)) throw Error('Invalid room delay');
    return out;
  }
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
