import { Worker } from 'node:worker_threads';
import { recordingTags, sing, singerName } from './synth/index.js';
import { backingTrack, styleFor } from './synth/backing.js';
import { BAND_STYLES, bandTrack } from './synth/band.js';
import { soundfontAvailable } from './synth/soundfont.js';
import { hall } from './synth/hall.js';
import { vocalChain } from './synth/vocalfx.js';
import { master } from './master.js';
import { rms, samplePeak } from './synth/dsp.js';
import { encodeWav, mix } from './audio.js';
import { toTiming } from './timing.js';
import { importedBacking } from './import/backing.js';

// 44.1 kHz like the reference clips.
export const SAMPLE_RATE = Number(process.env.SAMPLE_RATE ?? 44100);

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

// A worker updates the first shared integer between expensive steps.
// The second belongs to the request queue, which can retire a superseded
// audition without destroying the worker and all its loaded models.
const phases = ['queued','preparing','timing','expression','singing','vocal','band','mix'];
export function monitorRender(state) {
  return phase => {
    if (Atomics.load(state,1)) throw new Error('Preview superseded');
    Atomics.store(state,0,phases.indexOf(phase));
  };
}

// Capture one performance for the solo, the mix and the video.
export async function renderVocal(plan, progress = ()=>{}) {
  const engine = singerName(plan.score.voice);
  progress('preparing');
  const raw = await sing(plan.score, SAMPLE_RATE, progress);
  progress('vocal');
  const {voice,tempo} = plan.score;
  const send = plan.song?.backing?.hall;
  const classic = engine==='classic';
  const lead = vocalChain(raw,SAMPLE_RATE,{
    tone:classic ? 'classic' : engine==='utau' ? 'singer' : 'tts',
    voice, tempo:classic ? tempo : undefined,
    reverbMix:send ? 0 : classic ? (voice?.room ?? .045) : .07,
  });
  return send ? hall(lead,SAMPLE_RATE,send,Math.round(plan.totalSec*SAMPLE_RATE)) : lead;
}

export async function renderWav(plan, accompaniment, progress = ()=>{}) {
  const vocal = await renderVocal(plan, progress);
  return mixPerformance(plan, vocal, accompaniment, progress);
}

// Both mixes read the same vocal. Mastering is in-place, so always give
// it a private buffer, even when there's no backing track.
export function mixPerformance(plan, vocal, accompaniment, progress = ()=>{}) {
  const timing = toTiming(plan);
  const tags = recordingTags(timing.title,plan.score.voice);
  const song = plan.song;
  if (song.backing?.acappella) {
    progress('mix');
    const length = Math.round(plan.totalSec * SAMPLE_RATE);
    const solo = new Float32Array(length);
    solo.set(vocal.subarray(0, length));
    return encodeWav(master(solo, SAMPLE_RATE), SAMPLE_RATE, tags);
  }
  progress('band');
  const options = {
    tempo: plan.score.tempo,
    style: styleFor(song.melody.meter, song.backing?.style ?? STYLE_BY_MOOD[song.Song.mood] ?? 'pop'),
    outroStart: plan.score.durationSec,
    seed: parseInt(plan.id.slice(0, 8), 16),
  };
  // Band styles play real sampled instruments when the bank is installed,
  // and fall back to the synthesized backing otherwise.
  let backing;
  if (song.source === 'local') {
    backing = importedBacking(song,plan.totalSec,SAMPLE_RATE);
    const fade = Math.round(.15 * SAMPLE_RATE);
    for (let i = 0; i < fade && i < backing.length; i++) backing[backing.length-1-i] *= i/fade;
  } else {
    // Singer auditions often change only the voice. Include the duration
    // and key because a different delivery can move either. Work on a
    // private copy so the vocal sidechain never changes the next audition.
    const key = [plan.id.slice(0,16), plan.totalSec, options.style,
      (plan.score.transpose % 12 + 12) % 12].join('/');
    if (accompaniment?.has(key)) {
      backing = accompaniment.get(key).slice();
    } else {
      backing = options.style in BAND_STYLES && soundfontAvailable()
        ? bandTrack(timing.chords, plan.totalSec, SAMPLE_RATE, {
            ...options, downbeat: plan.score.downbeatSec, mood: song.Song.mood,
            line:song.melody, transpose:plan.score.transpose,
          })
        : backingTrack(timing.chords, plan.totalSec, SAMPLE_RATE, options);
      if (accompaniment) {
        accompaniment.set(key,backing.slice());
        if (accompaniment.size > 3) accompaniment.delete(accompaniment.keys().next().value);
      }
    }
  }

  progress('mix');
  // Level-match by RMS over the sung part rather than by raw gain.
  const sungEnd = Math.min(vocal.length, Math.round(plan.score.durationSec * SAMPLE_RATE));
  const vocalGain = VOCAL_RMS / Math.max(1e-6, rms(vocal, 0, sungEnd));
  const level = Math.max(1e-6, rms(backing,0,sungEnd), rms(backing)*.5);
  const backingGain = (VOCAL_RMS * BACKING_RATIO * (plan.gains.backing / plan.gains.vocal)) / level;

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
  return encodeWav(master(mixed.subarray(0, Math.round(plan.totalSec*SAMPLE_RATE)), SAMPLE_RATE), SAMPLE_RATE, tags);
}

// Lowers `backing` by up to VOCAL_DUCK while `vocal` is sounding (fast in,
// slow out), the way mixers keep lyrics on top.
export function duckUnder(backing, vocal, sr) {
  const att = Math.exp(-1 / (0.02 * sr));
  const rel = Math.exp(-1 / (0.25 * sr));
  const th = samplePeak(vocal) * 0.05;
  if (globalThis.__dittyDuck && backing.length && vocal.length) {
    if (!globalThis.__dittyDuck(backing,vocal,th,att,rel,1-VOCAL_DUCK)) throw Error('Invalid ducking input');
    return backing;
  }
  let env = 0;
  for (let i = 0; i < backing.length; i++) {
    const on = Math.abs(vocal[i] ?? 0) > th ? 1 : 0;
    env = on > env ? att * env + (1 - att) * on : rel * env + (1 - rel) * on;
    backing[i] *= 1 - (1 - VOCAL_DUCK) * env;
  }
  return backing;
}

// Reuse the audio heard during preview for export. The in-flight map also
// covers a user who advances to the next screen before preview completes.
export class RenderCache {
  constructor(limit = 24, idleMs = 3 * 60 * 1000) {
    this.limit = limit;
    this.idleMs = idleMs;
    this.wavs = new Map();
    this.pending = new Map();
    this.queue = Promise.resolve();
  }

  async get(plan, signal) {
    signal?.throwIfAborted();
    if (this.closed) throw new Error('Renderer is closed');
    const id = plan.id;
    if (this.wavs.has(id)) return this.byId(id);
    let task = this.pending.get(id);
    if (!task) {
      if (this.pending.size >= 8) throw new RenderBusyError();
      task = {songId:plan.song._id, listeners:0, started:false, plan, state:new Int32Array(new SharedArrayBuffer(8))};
      this.pending.set(id,task);
      task.job = this.queue.then(async () => {
        // Skipping an abandoned preview lets the singer respond to rapid
        // cover taps without encoding every song along the way.
        if (!task.listeners || this.closed) return;
        task.started = true;
        clearTimeout(this.idleTimer);
        let wav;
        try {
          wav = await this.synthesize(task.plan,task.state);
        } finally {
          // An idle server can release the loaded models without losing
          // a single recent WAV or changing what an export will sound like.
          if (this.worker && !this.closed) {
            this.idleTimer = setTimeout(()=>this.releaseWorker(),this.idleMs).unref();
          }
        }
        if (!this.closed && !task.discard) {
          this.wavs.set(id,{wav,songId:task.songId});
          if (this.wavs.size > this.limit) this.wavs.delete(this.wavs.keys().next().value);
        }
        return wav;
      }).finally(()=>{
        if (this.pending.get(id) === task) this.pending.delete(id);
      });
      this.queue = task.job.then(()=>{},()=>{});
    }

    task.listeners++;
    this.skipAbandoned();
    let cancel;
    try {
      if (!signal) return await task.job;
      const aborted = new Promise((_,reject)=>{
        cancel = () => reject(signal.reason);
        signal.addEventListener('abort',cancel,{once:true});
      });
      return await Promise.race([task.job,aborted]);
    } finally {
      signal?.removeEventListener('abort',cancel);
      task.listeners--;
      if (!task.listeners && !task.started) {
        task.plan = null;
        if (this.pending.get(id) === task) this.pending.delete(id);
      }
      this.skipAbandoned();
    }
  }

  skipAbandoned() {
    // Keep an orphaned preview warm for a retry or an upcoming export.
    // Only interrupt if another requested job is actually waiting for it.
    if (![...this.pending.values()].some(task=>!task.started && task.listeners)) return;
    for (const [id,task] of this.pending) {
      if (!task.started || task.listeners) continue;
      task.discard = true;
      Atomics.store(task.state,1,1);
      this.pending.delete(id);
    }
  }

  phase(id) {
    if (this.wavs.has(id)) return 'ready';
    const task = this.pending.get(id);
    return task ? phases[Atomics.load(task.state,0)] : null;
  }

  synthesize(plan,state) {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        const created = new Worker(new URL('./render-worker.js', import.meta.url));
        created.on('error', error => console.error('Voice worker:', error.message));
        created.once('exit',()=>{
          if (this.worker===created) this.worker = null;
        });
        this.worker = created;
      }
      const worker = this.worker;
      const receive = ({ wav, error }) => {
        worker.off('exit', exit);
        if (error) reject(new Error(error));
        else resolve(Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength));
      };
      const exit = () => {
        worker.off('message',receive);
        reject(new Error('Voice worker stopped'));
      };
      worker.once('exit', exit);
      worker.once('message', receive);
      worker.postMessage({plan,state});
    });
  }

  byId(id) {
    const item = this.wavs.get(id);
    if (item) {
      this.wavs.delete(id);
      this.wavs.set(id,item);
    }
    return item?.wav;
  }

  forgetSong(id) {
    for (const [key,item] of this.wavs) if (item.songId === id) this.wavs.delete(key);
    for (const task of this.pending.values()) if (task.songId === id) task.discard = true;
  }

  releaseWorker() {
    clearTimeout(this.idleTimer);
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
  }

  close() {
    this.closed = true;
    this.releaseWorker();
    this.wavs.clear();
  }
}

export class RenderBusyError extends Error {
  constructor() { super('All rendering slots are busy. Try again in a moment.'); }
}
