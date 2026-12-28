import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { InferenceSession, Tensor, listSupportedBackends } from 'onnxruntime-node';
import { midiToHz } from './dsp.js';
import { neuralBank } from './lead.js';
import { HOP, RATE, leadPhrases, phoneLengths } from './lead-timing.js';
import { resample } from './resample.js';

// Each worker processes one request at a time. Only that worker loads the
// models, and it can reuse the sessions when the user changes one word.
const sessions = new Map();
const dictionaries = new Map();
const speakers = new Map();
const takes = new Map();
let cachedSamples = 0;
const threads = Math.min(4,Math.max(1,availableParallelism()-1));
const device = process.env.DITTY_VOICE_DEVICE ?? (process.platform==='darwin' && process.arch==='arm64' ? 'webgpu' : 'cpu');
const accelerated = new Set(device==='webgpu' && listSupportedBackends().some(p=>p.name==='webgpu' && p.bundled)
  ? ['vocoder'] : []);

async function run(bank,stage,feeds) {
  const file = join(bank.path,bank.models[stage]);
  const gpu = accelerated.has(stage);
  try {
    if (!sessions.has(file)) {
      const heavy = ['acoustic','variance','vocoder'].includes(stage);
      sessions.set(file,InferenceSession.create(file,{
        executionProviders:gpu ? ['webgpu','cpu'] : ['cpu'], logSeverityLevel:3,
        intraOpNumThreads:heavy ? threads : 1, interOpNumThreads:1,
        enableCpuMemArena:false, enableMemPattern:false,
        extra:{session:{'intra_op.allow_spinning':'0','inter_op.allow_spinning':'0'}},
      }));
    }
    return await (await sessions.get(file)).run(feeds);
  } catch (error) {
    const failed = sessions.get(file);
    sessions.delete(file);
    if (failed) await failed.then(s=>s.release()).catch(()=>{});
    if (!gpu) throw error;
    // An unavailable GPU must never change the selected voice.
    accelerated.delete(stage);
    console.warn('WebGPU unavailable for '+stage+'. Retrying the same singer on CPU.');
    return run(bank,stage,feeds);
  }
}

const integers = values => new Tensor('int64',BigInt64Array.from(values,BigInt),[1,values.length]);
const scalar = n => new Tensor('int64',BigInt64Array.of(BigInt(n)),[]);
const curve = values => new Tensor('float32',values,[1,values.length]);
const flat = (n,value=0) => curve(new Float32Array(n).fill(value));
const readJson = (bank,path) => JSON.parse(readFileSync(join(bank.path,path),'utf8'));

const spanishSounds = {aa:'a',eh:'e',iy:'i',ow:'o',uw:'u',dd:'d',tt:'t',dx:'r',ny:'gn',x:'h',vw:'b',yy:'j'};
function tokenize(bank,stage,phones,voice) {
  const key = bank.id+'/'+stage;
  if (!dictionaries.has(key)) dictionaries.set(key,{
    ids:readJson(bank,bank.phones(stage)),
    languageIds:bank.languages && readJson(bank,bank.languages(stage)),
  });
  const {ids,languageIds} = dictionaries.get(key);
  const tokens = [], languages = [];
  const spanish = voice.language==='es';
  const lang = spanish ? bank.spanish : 'en';
  for (const phone of phones) {
    const p = spanish ? spanishSounds[phone] ?? phone : phone;
    const id = ids[lang+'/'+p];
    if (id==null && ids[p]==null) throw Error('Unrecognized singing phoneme '+p);
    tokens.push(id ?? ids[p]);
    if (languageIds) languages.push(id!=null ? languageIds[lang] : 0);
  }
  return {tokens:integers(tokens),...(languageIds && {languages:integers(languages)})};
}

// DiffSinger uses a separate voice-mode vector for each predictor.
// Duration uses one per phone, variance and acoustic use one per frame.
function speaker(bank,stage,layer,count) {
  const key = join(bank.path,bank.embedding(stage,layer));
  if (!speakers.has(key)) {
    const file = readFileSync(key);
    speakers.set(key,new Float32Array(file.buffer,file.byteOffset,file.length/4));
  }
  const vector = speakers.get(key);
  const data = new Float32Array(count*vector.length);
  for (let i=0;i<count;i++) data.set(vector,i*vector.length);
  return new Tensor('float32',data,[1,count,vector.length]);
}

async function predictLengths(bank,groups,phones,voice) {
  const timing = {
    word_div:integers(groups.map(g=>g.phones.length)),
    word_dur:integers(groups.map(g=>g.length)),
  };
  const context = await run(bank,'timing',{...tokenize(bank,'dsdur',phones,voice),...timing});
  const {ph_dur_pred} = await run(bank,'duration',{
    ...context,...(bank.relativeDuration && timing), ph_midi:integers(groups.flatMap(g=>g.phones.map(()=>g.midi))),
    spk_embed:speaker(bank,'dsdur',voice.layer,phones.length),
  });
  return phoneLengths(groups,ph_dur_pred.data);
}

async function expression(bank,{midi,frames,groups},phones,ph_dur,voice) {
  const {encoder_out} = await run(bank,'lyrics',{...tokenize(bank,'dsvariance',phones,voice),ph_dur});
  const channels = bank.predictBreath ? 3 : 1;
  const {breathiness_pred:breathiness, voicing_pred:voicing, tension_pred:tension} =
    await run(bank,'variance',{
      encoder_out,ph_dur,pitch:curve(midi),tension:flat(frames),
      ...(bank.predictBreath && {breathiness:flat(frames),voicing:flat(frames)}),
      retake:new Tensor('bool',new Uint8Array(frames*channels).fill(1),[1,frames,channels]),
      spk_embed:speaker(bank,'dsvariance',voice.layer,frames),steps:scalar(bank.steps),
    });
  let at = 0;
  for (const group of groups) {
    const stress = group.emphasized ? 1.3 : 0;
    const end = at+group.length;
    for (; at<end; at++) {
      tension.data[at] = Math.min(10,Math.max(-10,tension.data[at]+stress+(voice.tension ?? 0)));
      if (breathiness) breathiness.data[at] = Math.min(0,Math.max(-96,breathiness.data[at]+(voice.air ?? 0)));
    }
  }
  return bank.predictBreath ? {breathiness,voicing,tension} : {tension};
}

// Keep the released consonant and the next pickup audible. Only attenuate
// the silence token in between, where the vocoder often adds an inhale.
function shapeDelivery(audio,phrase,lengths,style) {
  let token = 0;
  for (const group of phrase.groups) {
    const start = (group.at-phrase.start)*HOP;
    const samples = lengths[token]*HOP;
    token += group.phones.length;
    if (group.phones[0]==='SP') {
      const fade = Math.min(samples/2,Math.round(.056*RATE));
      const floor = style==='natural' ? .5 : .045;
      for (let i=0;i<samples;i++) {
        const edge = Math.min(1,i/fade,(samples-1-i)/fade);
        audio[start+i] *= 1-(1-floor)*edge*edge*(3-2*edge);
      }
      continue;
    }
    const accent = (style==='hardtune' ? .12 : .04) + (group.emphasized ? .26 : 0);
    for (let i=0;i<samples;i++) {
      const attack = Math.min(1,i/(RATE*.012))*Math.max(0,1-i/(RATE*.115));
      audio[start+i] *= 1+accent*attack;
    }
  }
}

async function phraseAudio(phrase,voice,style,progress) {
  const bank = neuralBank(voice);
  const {groups,midi,frames} = phrase;
  const phones = groups.flatMap(g=>g.phones);
  progress('timing');
  const lengths = await predictLengths(bank,groups,phones,voice);
  const durations = integers(lengths);
  progress('expression');
  const dynamics = await expression(bank,phrase,phones,durations,voice);
  // The variance predictor reads MIDI, but acoustic and vocoder both
  // require the same frame-by-frame fundamental frequency in Hz.
  const f0 = curve(midi.map(midiToHz));
  progress('singing');
  const {mel} = await run(bank,'acoustic',{
    ...tokenize(bank,'dsmain',phones,voice), durations, f0, ...dynamics,
    gender:flat(frames,voice.color ?? 0), velocity:flat(frames,voice.velocity ?? 1),
    spk_embed:speaker(bank,'dsmain',voice.layer,frames),steps:scalar(bank.steps),
  });
  progress('vocal');
  const {waveform} = await run(bank,'vocoder',{mel,f0});
  if (waveform.size!==frames*HOP || !waveform.data.every(Number.isFinite)) {
    throw Error('The singer returned invalid audio');
  }
  shapeDelivery(waveform.data,phrase,lengths,style);
  return waveform.data;
}

// Diffusion includes a noise draw. Keep a performance of each distinct
// phrase in this worker so a second mix, or an edit after a long break,
// doesn't change the pronunciation. Exclude absolute position and words.
// The cache never touches disk. Imported melodies use the removable song
// cache alone, so deleting one also removes its rendered audio.
async function take(phrase,voice,score,progress) {
  if (score.exact) return phraseAudio(phrase,voice,score.style,progress);
  const {bank,language,layer,tension,air,velocity,color} = voice;
  const groups = phrase.groups.map(g=>[g.phones,g.length,g.midi,g.emphasized]);
  const key = createHash('sha256').update(JSON.stringify([bank,language,layer,tension,air,velocity,color,score.style,groups]))
    .update(phrase.midi).digest('hex');
  let audio = takes.get(key);
  if (audio) takes.delete(key);
  else {
    audio = await phraseAudio(phrase,voice,score.style,progress);
    cachedSamples += audio.length;
  }
  takes.set(key,audio);
  while (takes.size>16 || cachedSamples>RATE*60) {
    const oldest = takes.keys().next().value;
    cachedSamples -= takes.get(oldest).length;
    takes.delete(oldest);
  }
  return audio;
}

export async function singDiffSinger(score,sampleRate,progress=()=>{}) {
  const bank = neuralBank(score.voice);
  if (!bank.installed()) throw Error(bank.missing);
  const voice = {bank:bank.id,layer:bank.layers[0],...score.voice};
  // Airy low notes can turn into an unpitched whisper. Hard tune needs a
  // voiced fundamental, while Natural keeps the preset's breathy delivery.
  if (score.style==='hardtune' && voice.hardTuneLayer) voice.layer = voice.hardTuneLayer;
  if (!bank.layers.includes(voice.layer)) throw Error('Unknown singing mode');
  const out = new Float32Array(Math.ceil((score.durationSec+1.5)*RATE));
  for (const phrase of leadPhrases(score)) {
    const audio = await take(phrase,voice,score,progress);
    const start = phrase.start*HOP;
    const from = Math.max(0,-start), to = Math.min(audio.length,out.length-start);
    for (let i=from; i<to; i++) {
      const edge = Math.min(1,(i-from)/128,(to-i-1)/256);
      out[start+i] += audio[i]*edge;
    }
  }
  return resample(out,RATE,sampleRate);
}
