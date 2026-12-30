import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, createContext, runInContext } from 'node:vm';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// Run the same offline bundle used on iOS without DOM or Node globals.
function load(callbacks={}) {
  const warnings = [];
  const context = createContext(constants.DONT_CONTEXTIFY);
  Object.assign(context,{
    __dittyFileSize:path=>path.startsWith('backend/instruments/') ? 1 : null,
    __dittyReadText:path=>{
      if (path==='song_catalog.csv' || path==='backend/assets/english/cmudict.dict') {
        return readFileSync(join(root,path),'utf8');
      }
      throw Error('Unexpected resource '+path);
    },
    __dittyReadBytes:path=>path.endsWith('.sf2') ? readFileSync(join(root,path)) : null,
    __dittyLog:message=>warnings.push(message),
    ...callbacks,
  });
  runInContext(bundle,context,{filename:'engine.js'});
  const request = async (path,method='GET',body,expected=200)=>{
    const response = JSON.parse(await context.DittyEngine.request(JSON.stringify({path,method,body})));
    assert.equal(response.status,expected,warnings.join('\n') || response.text);
    return response.text ? JSON.parse(response.text) : response;
  };
  request.trimMemory = ()=>context.DittyEngine.trimMemory();
  return request;
}

test('iPhone script has no external loader, network calls or build machine paths',()=>{
  assert.ok(!bundle.includes(root));
  assert.doesNotMatch(bundle,/\brequire\(|\bfetch\(|\bXMLHttpRequest\b|localhost:|onnxruntime|__dittyORT|SINGER_CMD/);
});

test('catalog and Unicode lyric IDs use the desktop contract and credit the selected singer',async()=>{
  const request = load();
  const studio = await request('/studio');
  assert.equal(studio.video,true);
  assert.equal(studio.voices.length,19);
  assert.ok(studio.voices.every(v=>v.bank==='classic'));
  assert.ok(studio.voices.some(v=>v.id==='tenor'));
  const list = await request('/song/list');
  const archive = await request('/song/archive');
  assert.equal(list.data.find(s=>s.id==='textmeback').title,'Text Me Back');
  assert.equal(list.data.find(s=>s.id==='readreceipt').title,'Left on Read');
  assert.ok(archive.data.length>list.data.length);
  const text = '¡Hola! A+B 🎵';
  const query = new URLSearchParams({song:'textmeback',text,voice:'pop',style:'natural',loop:'auto'});
  const result = await request('/song/timing?'+query);
  assert.equal(result.text,text);
  assert.equal(result.loop,'auto');
  assert.equal(result.tags.artist,'Ditty Revival Classic');
  assert.ok(result.tags.comment.startsWith(result.credit));
  const digest = (value,n)=>createHash('sha1').update(value).digest('hex').slice(0,n);
  assert.equal(result.id,digest('textmeback\n'+text+'\n',16)+digest('classic/pop/pop/natural',8));
  assert.ok(result.words.length>1);
  const last = result.words.at(-1);
  assert.ok(last.isEnd && result.duration>last.endTime);
});

test('every local score picks an available role and explicit choices are validated',async()=>{
  const path = '/song/timing?song=textmeback&text=Test';
  const request = load();
  const {voices} = await request('/studio');
  const {data} = await request('/song/list');
  assert.ok(data.length>0 && data.every(row=>voices.some(v=>v.id===row.voice)));
  assert.equal((await request(path)).voice,data.find(row=>row.id==='textmeback').voice);
  assert.equal((await request(path+'&voice=tenor')).voice,'tenor');
  await request(path+'&voice=missing','GET',null,400);
  await request(path+'&look=unknown','GET',null,400);
  await request(path+'&text=ignored&loop=bogus','GET',null,400);
  await request('/song/timing?song=textmeback&text=%Z','GET',null,400);
  await request('/song/timing?text=hey&song=missing','GET',null,404);
  await request('/song/play.wav','POST',null,405);
  await request('https://example.invalid/song/list','GET',null,400);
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
  body.fields.pitch='singer';
  assert.equal((await request('/song/import','POST',body)).id,added.id);
  body.fields.pitch='source';
  const original=await request('/song/import','POST',body);
  assert.notEqual(original.id,added.id);
  assert.equal(original.detail.transpose,0);
  body.fields.pitch='unknown';
  await request('/song/import','POST',body,422);
  const timing = '/song/timing?song='+added.id+'&text=Hello';
  request.trimMemory();
  assert.equal((await request(timing)).title,'Scale');
  await request('/song/import/'+added.id,'DELETE');
  await request(timing,'GET',null,404);
  const audio = {fields:{start:'1.5',mix:'source',pitch:'source'},files:{source:{name:'voice.m4a',size:78000}}};
  const recording = await request('/song/import','POST',audio);
  assert.equal(recording.detail.mix,'Recorded backing');
  assert.equal(recording.detail.pitch,'source');
  assert.equal(recording.detail.count,4);
  assert.deepEqual(called,[['source',1.5,12.4,16000],['source',1.5,15.9,44100]]);
  audio.files.source.size = 6e7;
  await request('/song/import','POST',audio,422);
});

test('superseded work stops before rendering an instrument',async()=>{
  const request = load({__dittyCancelled:()=>true,__dittyReadBytes:()=>assert.fail('instrument read')});
  await request('/song/play.wav?song=textmeback&text=La','GET',null,499);
});

test('offline singers render distinct audio and retain the current recording for export',async()=>{
  const phases = [];
  const request = load({__dittyProgress:phase=>phases.push(phase)});
  const ids = [], digests = new Set();
  const studio = await request('/studio');
  // The Swift comparison covers every preset. Keep quick portable checks
  // available without staging a native build.
  const voices = process.env.DITTY_TEST_REFERENCE==='1' ? studio.voices :
    studio.voices.filter(v=>v.id==='pop' || v.id==='tenor');
  assert.equal(voices.length,process.env.DITTY_TEST_REFERENCE==='1' ? 19 : 2);
  const cases = voices.map(({id:voice,language})=>({
    name:voice, song:'readreceipt', voice,
    text:language==='es' ? 'Bruno canta para su hermana' : 'Bob baked a cake for my brother after school',
  }));
  const scores = JSON.parse(readFileSync(join(root,'ios/Tests/Arrangements.json'),'utf8'));
  for (const entry of scores) {
    if (process.env.DITTY_TEST_REFERENCE==='1' || entry.song==='echoroom') {
      cases.push({...entry,name:entry.song,auto:true});
    }
  }
  for (const {name,song,voice,text,auto} of cases) {
    const query = '?'+new URLSearchParams({song,text,...auto ? {} : {voice}});
    const {id,voice:selected,duration} = await request('/song/timing'+query);
    assert.equal(selected,voice,song);
    ids.push(id);
    const take = await request('/song/play.wav'+query);
    assert.equal(take.headers['X-Render-Id'],id);
    const wav = Buffer.from(take.base64,'base64');
    // The native harness compares against these freshly rendered scalar
    // references, never against a checked-in recording or an old build.
    if (process.env.DITTY_TEST_REFERENCE==='1') {
      writeFileSync(join(root,'ios/.build/expected-'+name+'.wav'),wav);
    }
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(24),44100);
    assert.equal(wav.readUInt32LE(4),wav.length-8);
    assert.ok(wav.length>1_000_000 && wav.subarray(0,512).includes('Ditty Revival Classic'));
    assert.ok(Math.abs(wav.length/88200-duration)<.01,name);
    assert.ok(wav.subarray(-44100).some(b=>b!==0),'audible closing card');
    digests.add(createHash('sha256').update(wav.subarray(2048)).digest('hex'));
    const tail = song==='echoroom' ? ['vocal','mix'] : ['vocal','band','mix'];
    assert.deepEqual(phases.slice(-tail.length),tail);
    const count = phases.length;
    assert.equal((await request('/song/play/'+id+'.wav')).base64,take.base64);
    assert.equal((await request('/song/play.wav'+query)).base64,take.base64);
    assert.equal((await request('/song/progress/'+id)).phase,'ready');
    assert.equal(phases.length,count);
  }
  assert.equal(digests.size,cases.length);
  assert.equal(new Set(ids).size,cases.length);
  request.trimMemory();
  for (const id of ids.slice(0,-1)) await request('/song/play/'+id+'.wav','GET',null,404);
  await request('/song/play/'+ids.at(-1)+'.wav');
});
