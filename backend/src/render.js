import { sing, singerName } from './synth/index.js';
import { backingTrack, styleFor } from './synth/backing.js';
import { BAND_STYLES, bandTrack } from './synth/band.js';
import { soundfontAvailable } from './synth/soundfont.js';
import { vocalChain } from './synth/vocalfx.js';
import { limit, rms } from './synth/dsp.js';
import { encodeWav, mix } from './audio.js';
import { toTiming } from './timing.js';

// 44.1 kHz like the reference clips (and DiffSinger vocoders, so no resampling).
export const SAMPLE_RATE = Number(process.env.SAMPLE_RATE ?? 44100);

// Master loudness: the references measure about -14.4 LUFS with very little
// dynamic range (LRA ~2), i.e. a loud, squashed pop master.
const MASTER_RMS = 0.21;
// -2.9 dBFS sample peak: inter-sample peaks ride ~1.7 dB above it, so the
// true peak stays under -1 dBFS and the AAC encode doesn't clip.
const MASTER_PEAK = 0.72;
// The music keeps going full-on under the end card, so lift the backing when
// the vocal stops instead of letting the outro drop in level.
const OUTRO_LIFT = 10 ** (4 / 20);

// Backing style by mood when a song doesn't set `backing.style`.
const STYLE_BY_MOOD = { happy: 'pop', wacky: 'pop', party: 'pop', sad: 'chill', romantic: 'chill', chill: 'chill', angry: 'anthem', epic: 'anthem' };

// The vocal sits on top of a dense mix in the reference clips: about 4 dB
// above the backing for the default song gains (0.9 vocal / 0.4 backing).
const VOCAL_RMS = 0.12;
const BACKING_RATIO = 1.6;
// The backing dips this much while the voice sings, so words aren't masked.
const VOCAL_DUCK = 10 ** (-3 / 20);

// Sings the plan's score over the song's backing track and returns WAV bytes.
export async function renderWav(plan) {
  // A recorded singer needs less EQ than a TTS voice (vocalfx.js).
  const vocal = vocalChain(await sing(plan.score, SAMPLE_RATE), SAMPLE_RATE, { tone: singerName() === 'utau' ? 'singer' : 'tts' });
  const timing = toTiming(plan);
  const song = plan.song;
  const options = {
    tempo: plan.score.tempo,
    style: styleFor(song.melody.meter, song.backing?.style ?? STYLE_BY_MOOD[song.Song.mood] ?? 'pop'),
    outroStart: plan.score.durationSec,
    seed: parseInt(plan.id.slice(0, 8), 16),
  };
  // Band styles play real sampled instruments when the bank is installed,
  // and fall back to the synthesized backing otherwise.
  const backing = options.style in BAND_STYLES && soundfontAvailable()
    ? bandTrack(timing.chords, plan.totalSec, SAMPLE_RATE, { ...options, downbeat: plan.score.downbeatSec, mood: song.Song.mood })
    : backingTrack(timing.chords, plan.totalSec, SAMPLE_RATE, options);

  // Level-match by RMS over the sung part rather than by raw gain.
  const sungEnd = Math.min(vocal.length, Math.round(plan.score.durationSec * SAMPLE_RATE));
  const vocalGain = VOCAL_RMS / Math.max(1e-6, rms(vocal, 0, sungEnd));
  const backingGain = (VOCAL_RMS * BACKING_RATIO * (plan.gains.backing / plan.gains.vocal)) / Math.max(1e-6, rms(backing, 0, sungEnd));

  duckUnder(backing, vocal, SAMPLE_RATE);

  const ramp = Math.round(0.15 * SAMPLE_RATE);
  for (let i = sungEnd; i < backing.length; i++) backing[i] *= 1 + (OUTRO_LIFT - 1) * Math.min(1, (i - sungEnd) / ramp);

  const length = Math.max(vocal.length, backing.length);
  const mixed = mix(
    [
      { samples: vocal, gain: vocalGain },
      { samples: backing, gain: backingGain },
    ],
    length,
  );
  return encodeWav(master(mixed, sungEnd), SAMPLE_RATE);
}

// Lowers `backing` by up to VOCAL_DUCK while `vocal` is sounding (fast in,
// slow out), the way mixers keep lyrics on top.
export function duckUnder(backing, vocal, sr) {
  const att = Math.exp(-1 / (0.02 * sr));
  const rel = Math.exp(-1 / (0.25 * sr));
  let peak = 0;
  for (const s of vocal) peak = Math.max(peak, Math.abs(s));
  const th = peak * 0.05;
  let env = 0;
  for (let i = 0; i < backing.length; i++) {
    const on = Math.abs(vocal[i] ?? 0) > th ? 1 : 0;
    env = on > env ? att * env + (1 - att) * on : rel * env + (1 - rel) * on;
    backing[i] *= 1 - (1 - VOCAL_DUCK) * env;
  }
  return backing;
}

// Gain up to the target loudness, then cap the peaks cleanly.
function master(buf, sungEnd) {
  const gain = MASTER_RMS / Math.max(1e-6, rms(buf, 0, sungEnd || buf.length));
  for (let i = 0; i < buf.length; i++) buf[i] *= gain;
  // A clean limiter instead of saturation: the old tanh stage measured 13.5%
  // harmonic distortion at full level, which is what made the mix gritty.
  return limit(buf, SAMPLE_RATE, { ceiling: MASTER_PEAK, lookaheadMs: 5, releaseMs: 150 });
}

// Small in-memory cache so song/play/{id}.{ext} can replay a recent render,
// like the original's replay-by-id route.
export class RenderCache {
  constructor(limit = 100) {
    this.limit = limit;
    this.wavs = new Map();
  }

  async get(plan) {
    let wav = this.wavs.get(plan.id);
    if (!wav) {
      wav = await renderWav(plan);
      this.wavs.set(plan.id, wav);
      if (this.wavs.size > this.limit) this.wavs.delete(this.wavs.keys().next().value);
    }
    return wav;
  }

  byId(id) {
    return this.wavs.get(id);
  }
}
