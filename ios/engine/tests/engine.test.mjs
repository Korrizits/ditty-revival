import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, createContext, runInContext } from 'node:vm';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeMidi } from 'midi-file';
import { buildEngine } from '../build.mjs';

const source = dirname(fileURLToPath(import.meta.url));
const root = join(source,'../../..');
mkdirSync(join(source,'../build'),{recursive:true});
const temp = mkdtempSync(join(source,'../build/test-'));
after(()=>rmSync(temp,{recursive:true,force:true}));
const target = join(temp,'engine.js');
await buildEngine(target);
const bundle = readFileSync(target,'utf8');

// No DOM, fetch, Node globals, native models or installed voices are needed
// by these tests. The actual ORT + JSCore integration lives in Inference/tests.
function load({banks=['nishiren','aceloid'],...callbacks}={}) {
  const warnings = [];
  const context = createContext(constants.DONT_CONTEXTIFY);
  Object.assign(context,{
    __dittyFileSize:path=>{
      if (path.startsWith('backend/instruments/')) return 1;
      return banks.some(id=>path.startsWith('backend/singers/diffsinger/voices/'+id+'/')) ? 1 : null;
    },
    __dittyReadText:path=>{
      if (path==='song_catalog.csv' || path==='backend/assets/english/cmudict.dict') {
        return readFileSync(join(root,path),'utf8');
      }
      if (path.endsWith('languages.json')) return '{"en":1}';
      if (path.endsWith('phonemes.json')) return '{"SP":0,"gs":1,"en/l":2,"en/aa":3,"en/ah":4,"en/ax":5}';
      throw Error('Unexpected resource '+path);
    },
    __dittyReadBytes:path=>path.endsWith('.sf2') ? readFileSync(join(root,path)) : null,
    __dittyReadBase64:path=>path.endsWith('.emb') ? 'AAAAAA==' : null,
    __dittyLog:message=>warnings.push(message),
    ...callbacks,
  });
  runInContext(bundle,context,{filename:'engine.js'});
  return async (path,method='GET',body,expected=200)=>{
    const response = JSON.parse(await context.DittyEngine.request(JSON.stringify({path,method,body})));
    assert.equal(response.status,expected,warnings.join('\n') || response.text);
    return response.text ? JSON.parse(response.text) : response;
  };
}

test('iPhone script has no external loader, network calls or build machine paths',()=>{
  assert.ok(!bundle.includes(root));
  assert.doesNotMatch(bundle,/\brequire\(|\bfetch\(|\bXMLHttpRequest\b|localhost:|onnxruntime-node|SINGER_CMD/);
});

test('catalog and Unicode lyric IDs use the desktop contract and credit the selected singer',async()=>{
  const request = load();
  const studio = await request('/studio');
  assert.equal(studio.video,true);
  assert.ok(studio.voices.some(v=>v.id==='tenor'));
  const list = await request('/song/list');
  const archive = await request('/song/archive');
  assert.equal(list.data.find(s=>s.id==='textmeback').title,'Text Me Back');
  assert.ok(archive.data.length>list.data.length);
  const text = '¡Hola! A+B 🎵';
  const query = new URLSearchParams({song:'textmeback',text,voice:'pop',style:'natural',loop:'auto'});
  const result = await request('/song/timing?'+query);
  assert.equal(result.text,text);
  assert.equal(result.loop,'auto');
  assert.match(result.tags.artist,/Nishiren/);
  assert.ok(result.tags.comment.startsWith(result.credit));
  const digest = (value,n)=>createHash('sha1').update(value).digest('hex').slice(0,n);
  assert.equal(result.id,digest('textmeback\n'+text+'\n',16)+digest('nishiren/Standard/pop/natural',8));
  assert.ok(result.words.length>1);
  const last = result.words.at(-1);
  assert.ok(last.isEnd && result.duration>last.endTime);
});

test('catalog remains usable before setup and automatic roles use the installed bank',async()=>{
  const path = '/song/timing?song=textmeback&text=Test';
  const empty = load({banks:[]});
  assert.deepEqual((await empty('/studio')).voices,[]);
  assert.ok((await empty('/song/list')).data.length);
  assert.doesNotMatch((await empty(path,'GET',null,503)).error,/npm/);
  const request = load({banks:['aceloid']});
  assert.equal((await request(path)).voice,'tenor');
  await request(path+'&voice=pop','GET',null,400);
  await request(path+'&look=unknown','GET',null,400);
  await request(path+'&text=ignored&loop=bogus','GET',null,400);
  await request('/song/timing?song=textmeback&text=%Z','GET',null,400);
  await request('/song/timing?text=hey&song=missing','GET',null,404);
  await request('/song/play.wav','POST',null,405);
  await request('https://example.invalid/song/list','GET',null,400);
});

test('a singer install or removal refreshes roles and suppresses unavailable voices',async()=>{
  const banks = [];
  const request = load({banks});
  assert.deepEqual((await request('/studio')).voices,[]);
  banks.push('nishiren');
  assert.ok((await request('/studio')).voices.some(v=>v.id==='pop'));
  const list = await request('/song/list');
  assert.ok(list.data.every(row=>row.voice));
  await request('/song/timing?song=textmeback&text=Hey&voice=pop');
  banks.splice(0,1,'aceloid');
  const {voices} = await request('/studio');
  assert.ok(voices.length && voices.every(v=>v.bank==='aceloid'));
  await request('/song/timing?song=textmeback&text=Hey&voice=pop','GET',null,400);
});

test('MIDI and decoded PCM imports keep the user file local and deletable',async()=>{
  const called = [];
  const request = load({
    __dittyDecodeRecording:(key,start,seconds,rate)=>{
      called.push([key,start,seconds,rate]);
      const pcm = Float32Array.from({length:2*rate},(_,i)=>{
        const hz = [220,246.94,277.18,293.66][Math.floor(i*2/rate)];
        return .3*Math.sin(2*Math.PI*i*hz/rate);
      });
      return Buffer.from(pcm.buffer).toString('base64');
    },
  });
  const midi = Buffer.from(writeMidi({
    header:{format:0,numTracks:1,ticksPerBeat:480},
    tracks:[[
      ...[60,62,64,65].flatMap(noteNumber=>[
        {deltaTime:0,type:'noteOn',noteNumber,channel:0,velocity:90},
        {deltaTime:480,type:'noteOff',noteNumber,channel:0,velocity:0},
      ]),
      {deltaTime:0,type:'endOfTrack',meta:true},
    ]],
  })).toString('base64');
  const body = {fields:{title:'Scale'},files:{source:{name:'test.mid',base64:midi}}};
  const added = await request('/song/import','POST',body);
  assert.equal(added.title,'Scale');
  assert.equal(added.detail.count,4);
  assert.equal((await request('/song/import','POST',body)).id,added.id);
  const timing = '/song/timing?song='+added.id+'&text=Hello';
  assert.equal((await request(timing)).title,'Scale');
  await request('/song/import/'+added.id,'DELETE');
  await request(timing,'GET',null,404);
  const audio = {fields:{start:'1.5',mix:'source'},files:{source:{name:'voice.m4a',size:78000}}};
  const recording = await request('/song/import','POST',audio);
  assert.equal(recording.detail.mix,'Recorded backing');
  assert.equal(recording.detail.count,4);
  assert.deepEqual(called,[['source',1.5,12.4,16000],['source',1.5,15.9,44100]]);
  audio.files.source.size = 6e7;
  await request('/song/import','POST',audio,422);
});

test('superseded work stops before loading an inference session',async()=>{
  let calls = 0;
  const request = load({__dittyCancelled:()=>true,__dittyORT:()=>calls++});
  await request('/song/play.wav?song=textmeback&text=La','GET',null,499);
  assert.equal(calls,0);
});

test('native tensor IO reaches the real instrument mix, voice credit and cached WAV',async()=>{
  const phases = [], calls = [];
  const tensor = n => ({type:'float32',dims:[1,n],data:new Float32Array(n)});
  const request = load({
    __dittyProgress:phase=>phases.push(phase),
    __dittyORT:(path,feeds)=>{
      calls.push(path);
      assert.ok(path.startsWith('backend/singers/diffsinger/voices/nishiren/'));
      if (path.endsWith('linguistic.onnx')) {
        assert.equal(feeds.tokens.data.constructor.name,'BigInt64Array');
        return {encoder_out:tensor(feeds.tokens.data.length)};
      }
      if (path.endsWith('dur.onnx')) return {ph_dur_pred:tensor(feeds.ph_midi.data.length)};
      if (path.endsWith('variance.onnx')) {
        assert.equal(feeds.retake.type,'bool');
        const n = feeds.pitch.data.length;
        return {breathiness_pred:tensor(n),voicing_pred:tensor(n),tension_pred:tensor(n)};
      }
      if (path.endsWith('acoustic.onnx')) return {mel:tensor(feeds.f0.data.length)};
      if (path.endsWith('hifigan.onnx')) {
        const waveform = tensor(feeds.f0.data.length*512);
        for (let i=0;i<waveform.data.length;i++) waveform.data[i] = .25*Math.sin(2*Math.PI*330*i/44100);
        return {waveform};
      }
      throw Error('Unexpected model '+path);
    },
  });
  const query = '?song=textmeback&text=La&voice=pop';
  const {id} = await request('/song/timing'+query);
  const take = await request('/song/play.wav'+query);
  assert.equal(take.headers['X-Render-Id'],id);
  const wav = Buffer.from(take.base64,'base64');
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),44100);
  assert.equal(wav.readUInt32LE(4),wav.length-8);
  assert.ok(wav.length>1_000_000 && wav.subarray(0,512).includes('Nishiren'));
  assert.ok(wav.subarray(-44100).some(b=>b!==0),'instrumental outro');
  assert.deepEqual(phases.slice(-2),['band','mix']);
  const count = calls.length;
  assert.ok(count>=6);
  assert.equal((await request('/song/play/'+id+'.wav')).base64,take.base64);
  assert.equal((await request('/song/play.wav'+query)).base64,take.base64);
  assert.equal((await request('/song/progress/'+id)).phase,'ready');
  assert.equal(calls.length,count);
});
