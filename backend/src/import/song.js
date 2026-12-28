import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { Worker } from 'node:worker_threads';
import { decodeRecording } from './recording.js';
import { autoTranspose } from '../music.js';
import { importReference } from '../catalog.js';
import { exactCapacity } from '../arrange.js';
import { FfmpegMissingError } from '../audio.js';

const VOCAL = 12.4;
const VIDEO = 15.9;
const RATE = 44100;

// Analyze one file at a time per worker. Parsing a dense score and
// estimating pitches should not delay page loads or ongoing previews.
async function analyze(data, options, signal) {
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./analysis-worker.js',import.meta.url), {
    workerData:{data,...options}, transferList:[data.buffer],
    resourceLimits:{maxOldGenerationSizeMb:96}, execArgv:[],
  });
  let timeout, cancel;
  try {
    return await new Promise((resolve,reject)=>{
      cancel = () => reject(signal.reason);
      signal?.addEventListener('abort',cancel,{once:true});
      timeout = setTimeout(()=>reject(Error('This file took too long to read. Choose a smaller section.')),12000);
      worker.once('message',({result,error})=>error ? reject(Error(error)) : resolve(result));
      worker.once('error',()=>reject(Error('Could not analyze the melody. Try a smaller file.')));
      worker.once('exit',()=>reject(Error('Could not finish reading this file.')));
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',cancel);
    await worker.terminate();
  }
}
const number = (value, max, message) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) throw Error(message);
  return n;
};

// This name is displayed in the picker and becomes a single metadata
// argument to the encoder. Keep it on one line and whole at Unicode boundaries.
function songTitle(value) {
  if (typeof value !== 'string') return '';
  return [...value.replace(/[\x00-\x1f\x7f]+/g,' ').trim()].slice(0,72).join('').trimEnd();
}

// Preserve the notes' original onsets in seconds, including tempo changes.
// The constant beat grid is only used by the lyric and animation planners.
export function melodyFor(notes, tempo) {
  const toBeat = sec => sec * tempo / 60;
  const melody = { tempo, intro:toBeat(notes[0].start), meter:'4/4', notes:[], exact:true };
  for (const [i,n] of notes.entries()) {
    const next = notes[i+1]?.start ?? n.end;
    const end = Math.min(next,n.end);
    const gap = next-end;
    melody.notes.push([n.midi,toBeat((gap < .065 ? next : end) - n.start)]);
    if (gap >= .065) melody.notes.push([null,toBeat(gap)]);
  }
  // Retain the pitch classes so imported backing and vocals agree.
  melody.transpose = 12 * Math.round(autoTranspose(melody) / 12);
  return melody;
}

// Built only from files in the request. No URL lookup, continuation or
// generation of missing instrumental parts.
export async function importSong(form, signal) {
  const source = form.get('source');
  const backingFile = form.get('backing');
  const item = importReference(form.get('archive'));
  if (!source?.size || typeof source.name !== 'string') throw Error('Choose a melody file.');
  const start = number(form.get('start') || 0, 3600, 'Choose a start time between 0 and 3600 seconds.');
  const title = songTitle(form.get('title')) || item?.title || songTitle(source.name.replace(/\.[^.]+$/,'')) || 'My song';
  const isMidi = /^(\.mid|\.midi)$/i.test(extname(source.name));
  let origin = start, tempo = 120, tracks = [], track = '', accompaniment = [], line;
  if (isMidi) {
    if (source.size > 1_500_000) throw Error('Choose a MIDI file smaller than 1.5 MB.');
    const bytes = new Uint8Array(await source.arrayBuffer());
    ({origin, tempo, tracks, track, line, accompaniment} = await analyze(bytes,{
      track:form.get('track'),start,vocal:VOCAL,video:VIDEO,
    },signal));
  } else {
    const x = await decodeRecording(source, start, VOCAL, 16000, signal);
    line = await analyze(x,{rate:16000},signal);
    tempo = number(form.get('tempo') || item?.tempo || 120, 280, 'Enter a tempo between 40 and 280 BPM.');
    if (tempo < 40) throw Error('Enter a tempo between 40 and 280 BPM.');
  }
  if (line.length < 2 || line.at(-1).end - line[0].start < .5) throw Error('Choose a section with at least two notes and a little more music.');
  if (line.length > 160) throw Error('Too many notes for this section. Choose a simpler melody.');
  const pad = Math.max(0, .32-line[0].start);
  line = line.map(n=>({...n,start:n.start+pad,end:n.end+pad}));
  tempo = Math.max(30,Math.min(320,Math.round(tempo*100)/100));
  const melody = melodyFor(line, tempo);
  const backing = {};
  const useSource = !isMidi && form.get('mix') === 'source';
  if (backingFile?.size || useSource) {
    const samples = await decodeRecording(backingFile?.size ? backingFile : source, origin, VIDEO, RATE, signal);
    if (!samples.some(x=>Math.abs(x)>.001)) throw Error('The selected backing is silent.');
    backing.recording = {samples,rate:RATE,pad};
  } else if (accompaniment.length && form.get('mix') !== 'solo') {
    const seconds = accompaniment.reduce((s,n)=>s+n.end-n.start,0);
    if (seconds > 165 || accompaniment.length > 1000) throw Error('This MIDI is too dense. Try a backing recording or choose vocals only.');
    backing.events = accompaniment.map(n=>({
      key:n.midi, program:n.program, drums:n.drums, vel:n.velocity, start:n.start+pad, dur:n.end-n.start,
    }));
  } else backing.acappella = true;
  // A stable content ID lets the browser restore this song from local
  // storage if the server restarts or drops it from its short memory cache.
  const digest = createHash('sha256').update(JSON.stringify([title, melody, backing.events, track, pad]));
  if (item) digest.update(item.id);
  if (backing.recording) digest.update(backing.recording.samples);
  const id = 'local-' + digest.digest('hex').slice(0,32);
  const detail = { track, tracks, origin, count:line.length, end:line.at(-1).end, capacity:exactCapacity(melody).limit,
    mix:backing.acappella ? 'Vocals only' : backing.events ? 'MIDI accompaniment' : 'Recorded backing' };
  return {
    _id:id, type:'song', source:'local', melody, backing, detail,
    // Match the preset only. The notes, key and timings come from the file.
    reference:item && {id:item.id,voice:item.voice},
    Song:{title, artist:'My Songs', mood:item?.mood || 'happy', section:[{
      orchestration:[{track:[
        {type:'SynthVocal',pattern:'Local/90',gain:.9,maxSyllables:90},
        {type:'ZyaClip',pattern:'Local',gain:.4},
      ]}],
    }]},
  };
}

export class LocalScores {
  constructor(onRemove) {
    this.songs = new Map();
    this.onRemove = onRemove;
  }
  get(id) {
    const score = this.songs.get(id);
    if (score) {
      this.songs.delete(id);
      this.songs.set(id,score);
    }
    return score;
  }
  async add(data, type, signal) {
    try {
      const form = await new Response(data,{headers:{'content-type':type}}).formData();
      const song = await importSong(form, signal);
      signal.throwIfAborted();
      this.songs.delete(song._id);
      this.songs.set(song._id,song);
      if (this.songs.size > 8) this.remove(this.songs.keys().next().value);
      return song;
    } catch (error) {
      if (error instanceof FfmpegMissingError || signal.aborted) throw error;
      throw new ImportError(error.message || 'Could not read the song.');
    }
  }
  remove(id) {
    this.songs.delete(id);
    this.onRemove?.(id);
  }
}
export class ImportError extends Error {}
