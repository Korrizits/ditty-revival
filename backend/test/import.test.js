import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { writeMidi } from 'midi-file';
import { midi } from './fixtures/scale.js';
import { encodeWav, decodeWav } from '../src/audio.js';
import { findFfmpeg } from '../src/ffmpeg.js';
import { createApp } from '../src/server.js';
import { midiTracks, topLine } from '../src/import/midi.js';
import { recordedNotes } from '../src/import/recording.js';
import { importSong, LocalScores, melodyFor } from '../src/import/song.js';
import { rearticulate } from '../src/synth/phrasing.js';
import { planRender } from '../src/timing.js';
import { roleFor } from '../src/voices.js';
import { trackPitch } from '../src/synth/psola.js';
import { importedBacking } from '../src/import/backing.js';
import { soundfontAvailable } from '../src/synth/soundfont.js';

function tones(sr) {
  return Float32Array.from({length:sr*2},(_,i) => {
    const note = Math.floor(i * 2 / sr);
    const freq = [220,246.94,277.18,293.66][note];
    return .31 * Math.sin(2*Math.PI*freq*i/sr);
  });
}
function source(bytes=midi, filename='Scale.mid') {
  const data = new FormData();
  data.append('source', new Blob([bytes]),filename);
  return data;
}

test('imported titles are safe for video metadata and preserve whole characters',async () => {
  const form = source();
  form.set('title','  Hey\x00\r\n🎶  ');
  assert.equal((await importSong(form)).Song.title,'Hey 🎶');
  form.set('title','a'.repeat(71)+'🎶!');
  assert.equal((await importSong(form)).Song.title,'a'.repeat(71)+'🎶');
});

test('a native form imports and removes the same score without a multipart request',async () => {
  const forgotten = [];
  const scores = new LocalScores(id=>forgotten.push(id));
  const song = await scores.addForm(source());
  assert.equal(song._id,(await importSong(source()))._id);
  assert.equal(scores.get(song._id),song);
  scores.remove(song._id);
  assert.equal(scores.get(song._id),undefined);
  assert.deepEqual(forgotten,[song._id]);
  await assert.rejects(scores.addForm(source(),AbortSignal.abort()),{name:'AbortError'});
  assert.equal(scores.get(song._id),undefined);
});

test('MIDI import follows tempo changes and selects a named vocal track', async () => {
  const {leads}=midiTracks(midi);
  assert.equal(leads[0].name,'Vocal');
  assert.deepEqual(leads[0].notes.slice(0,4).map(n=>n.start),[0,.5,1,1.6]);
  assert.deepEqual(topLine([{midi:50,start:0,end:1},{midi:60,start:0,end:1}]).map(n=>n.midi),[60]);
  const main=await importSong(source());
  assert.equal(main.detail.track,'2-0');
  assert.equal(main.detail.count,8);
  assert.ok(main.backing.events.every(n=>n.key<=60));
  const plan = planRender(main,'one two three four five six please stop','');
  assert.equal(plan.score.notes.length,8);
  assert.ok(Math.abs(plan.score.notes[3].startSec - 1.92) < 1e-6);
  assert.equal(plan.score.notes[3].midi % 12,5);
  if (soundfontAvailable()) {
    const stem=importedBacking(main,plan.totalSec,44100);
    assert.ok(stem.some(s=>Math.abs(s)>.02));
  }
  const other=source();
  other.set('track','1-1');
  other.set('mix','solo');
  const solo=await importSong(other);
  assert.notEqual(main._id,solo._id);
  assert.equal(solo.backing.acappella,true);
  assert.equal(solo.melody.notes[0][0],48);
  assert.equal(main._id,(await importSong(source()))._id);
});

test('pitch tracking recovers the notes of an uploaded solo scale', () => {
  const notes=recordedNotes(tones(16000),16000);
  assert.deepEqual(notes.map(n=>n.midi),[57,59,61,62]);
  assert.ok(Math.abs(notes[2].start-1)<.07);
  assert.throws(()=>recordedNotes(new Float32Array(32000),16000),/clear tune/);
});

test('source pitch keeps both MIDI registers through singer changes without retuning the backing',async()=>{
  for (const [track,first] of [['2-0',60],['1-1',48]]) {
    const data=source();
    data.set('track',track);
    const saved=await importSong(data);
    data.set('pitch','singer');
    assert.equal((await importSong(data))._id,saved._id);
    data.set('pitch','source');
    const original=await importSong(data);
    assert.notEqual(original._id,saved._id);
    assert.deepEqual(original.backing,saved.backing);
    const expected=[0,2,4,5,7,9,11,12].map(n=>n+first);
    for (const id of ['pop','tenor']) {
      const {score}=planRender(original,'la la la la','','hardtune',roleFor(original,id));
      assert.deepEqual(score.notes.map(n=>n.midi),expected);
      assert.equal(score.transpose,0);
    }
    assert.equal(planRender(saved,'la','','hardtune',roleFor(saved,'tenor')).score.notes[0].midi,48);
  }
});

test('source pitch uses the smallest safe whole-octave move for extreme notes',async()=>{
  const make=notes=>{
    const form=source(Buffer.from(writeMidi({
      header:{format:0,numTracks:1,ticksPerBeat:480},
      tracks:[[...notes.flatMap(noteNumber=>[
        {deltaTime:0,type:'noteOn',noteNumber,channel:0,velocity:90},
        {deltaTime:480,type:'noteOff',noteNumber,channel:0,velocity:0},
      ]),{deltaTime:0,type:'endOfTrack',meta:true}]],
    })));
    form.set('pitch','source');
    return form;
  };
  for (const [notes,shift] of [[[43,79],0],[[42,54],12],[[68,80],-12],[[0,12],48],[[115,127],-48]]) {
    const song=await importSong(make(notes));
    assert.equal(song.detail.transpose,shift);
    const {score}=planRender(song,'la la','','hardtune',roleFor(song,'tenor'));
    assert.deepEqual(score.notes.map(n=>n.midi),notes.map(n=>n+shift));
  }
  await assert.rejects(importSong(make([42,79])),/Fit to singer/);
  const bad=make([57,59]);
  bad.set('pitch','unknown');
  await assert.rejects(importSong(bad),/pitch/i);
});

test('short lyrics preserve the imported notes and rests through the last beat', async () => {
  const song = await importSong(source());
  const notes = Array.from({length:20},(_,i)=>({start:.32+i*.56,end:.62+i*.56,midi:56+(i%8)}));
  song.melody = melodyFor(notes,120);
  for (const lyric of ['cat','my cat stole pizza']) {
    const plan = planRender(song,lyric,'');
    assert.ok(Math.abs(plan.score.durationSec - notes.at(-1).end)<1e-6);
    for (const n of notes) {
      const hit = plan.score.notes.find(s=>Math.abs(s.startSec-n.start)<1e-6);
      assert.ok(hit && hit.durationSec <= n.end - n.start + 1e-6);
    }
  }
  const syllables = [{onset:['k'],vowel:'ae',coda:[]}];
  const segments = notes.slice(0,3).map(n=>({startSec:n.start,endSec:n.end,midi:n.midi}));
  const units = rearticulate([{syllables,coda:['t'],segments,boundary:true}]);
  assert.deepEqual(units.map(u=>u.syllables[0].onset),[['k'],[],[]]);
  assert.deepEqual(units.map(u=>u.coda),[[],[],['t']]);
  assert.deepEqual(units.map(u=>u.boundary),[false,false,true]);
});

test('a separate audio file supplies the accompaniment and stays aligned', {skip:!findFfmpeg()}, async () => {
  const data=source();
  const recording=encodeWav(tones(44100),44100);
  data.set('backing',new Blob([recording]),'band.wav');
  const song=await importSong(data);
  assert.equal(song.backing.recording.samples.length,88200);
  const band=importedBacking(song,7,44100);
  assert.equal(band.length,7*44100);
  assert.ok(band.subarray(0,12000).every(n=>n===0));
  assert.ok(band.subarray(16000,20000).some(n=>Math.abs(n)>.15));
  const audio=source(recording,'singing.wav');
  audio.set('tempo','98');
  const extracted=await importSong(audio);
  assert.equal(extracted.melody.tempo,98);
  assert.equal(extracted.detail.count,4);
  assert.equal(extracted.backing.acappella,true);
});

let server,base;
before(async()=>{
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port;
});
after(()=>server.close());

test('an imported A3 recording stays at 220 Hz in the exported Tenor WAV',{skip:!findFfmpeg()},async()=>{
  const data=source(encodeWav(tones(44100),44100),'line.wav');
  data.set('pitch','source');
  const uploaded=await fetch(base+'/song/import',{method:'POST',body:data});
  assert.equal(uploaded.status,200);
  const {id}=await uploaded.json();
  const audio=await fetch(base+'/song/play.wav?song='+id+'&voice=tenor&style=hardtune&text=la+la+la+la');
  assert.equal(audio.status,200);
  const {samples,sampleRate}=decodeWav(Buffer.from(await audio.arrayBuffer()));
  // Measure the sustained vowel, away from the consonant and the note change.
  const {f0}=trackPitch(samples.subarray(.48*sampleRate,.72*sampleRate),sampleRate,{minHz:80,maxHz:500});
  const voiced=f0.filter(hz=>hz>0).sort();
  assert.ok(voiced.length>20);
  const median=voiced[voiced.length>>1];
  assert.ok(Math.abs(median-220)<4,'Expected A3, measured '+median+' Hz');
});

test('a private import can be sung, removed, and reloaded from its original file', async () => {
  const upload=()=>fetch(base+'/song/import',{method:'POST',body:source()});
  const res=await upload();
  assert.equal(res.status,200);
  const row=await res.json();
  assert.match(row.id,/^local-[\da-f]{32}$/);
  assert.equal(row.title,'Scale');
  assert.equal(row.detail.tracks.length,2);
  const list=await (await fetch(base+'/song/list')).json();
  assert.equal(list.data.some(s=>s.id===row.id),false);
  const q='?song='+row.id+'&text=hello+world';
  const crowded = await fetch(base+'/song/timing?song='+row.id+'&text='+'he+'.repeat(60));
  assert.equal(crowded.status,400);
  assert.match((await crowded.json()).error,new RegExp('fits '+row.detail.capacity+' syllables'));
  const audio=await fetch(base+'/song/play.wav'+q);
  assert.equal(audio.status,200);
  const renderId=audio.headers.get('x-render-id');
  const {samples}=decodeWav(Buffer.from(await audio.arrayBuffer()));
  assert.ok(samples.some(x=>Math.abs(x)>.01));
  const remove=await fetch(base+'/song/import/'+row.id,{method:'DELETE'});
  assert.equal(remove.status,200);
  assert.equal((await fetch(base+'/song/timing'+q)).status,404);
  assert.equal((await fetch(base+'/song/play/'+renderId+'.wav')).status,404);
  assert.equal((await (await upload()).json()).id,row.id);
  assert.equal((await fetch(base+'/song/timing'+q)).status,200);
});

test('archive assigns titles and vocal roles but keeps the file’s notes and tempo', async () => {
  const data = source();
  data.set('archive','gooddayspanish');
  const catalog = await (await fetch(base+'/song/archive')).json();
  const item = id => catalog.data.find(row=>row.id===id);
  assert.equal(catalog.data.length,271);
  assert.equal(item('beethoven5th_trigger').playableId,'beethoven5th');
  assert.equal(item('amazinggraceaca').playableId,'amazinggraceaca');
  assert.equal(item('gooddayspanish').playableId,undefined);
  assert.equal(item('gooddayspanish').voice,'spanish');
  const linked = await importSong(data);
  const unlinked = source();
  unlinked.set('title','Good Day');
  const regular = await importSong(unlinked);
  assert.notEqual(linked._id,regular._id);
  assert.deepEqual(linked.melody,regular.melody);
  assert.deepEqual(linked.backing,regular.backing);
  assert.equal(linked.Song.title,'Good Day');
  const saved = await (await fetch(base+'/song/import',{method:'POST',body:data})).json();
  assert.equal(saved.voice,'spanish');
  assert.equal(saved.archive,'gooddayspanish');
  assert.equal(saved.id,linked._id);
  assert.equal(saved.tempo,120);
  const fresh = await (await fetch(base+'/song/archive')).json();
  assert.deepEqual(fresh,catalog);
  for (const id of ['unknown', 'trump']) {
    data.set('archive',id);
    await assert.rejects(importSong(data),/another title/);
  }
});

test('rejects unreadable files, invalid sections and URLs',async()=>{
  const missing=new FormData();
  missing.set('source','https://example.invalid');
  const late=source();
  late.set('start','700');
  for (const body of [missing,source('bad','song.mid'),source('bad','song.txt'),late]) {
    const res=await fetch(base+'/song/import',{method:'POST',body});
    assert.equal(res.status,422);
    assert.ok((await res.json()).error);
  }
});
