import test from 'node:test';
import assert from 'node:assert/strict';
import { singClassic, articulate, pitchFrames } from '../src/synth/classic.js';
import { leadPhrases } from '../src/synth/lead-timing.js';
import { FRAME_RATE } from '../src/synth/pulse.js';
import { pitchContour } from '../src/synth/phrasing.js';
import { recordingTags, singerName } from '../src/synth/index.js';
import { spanishReading } from '../src/spanish.js';
import { analyzeLyrics } from '../src/lyrics.js';
import { buildScore } from '../src/melody.js';

test('typed ya keeps its open vowel through the lyric planner and singer',()=>{
  const words = analyzeLyrics('Ya YA you u cya');
  assert.deepEqual(words.map(w=>w.word),['Ya','YA','you','you','see','ya']);
  const song = {melody:{tempo:120,notes:[[65,1]]}};
  const score = buildScore(song,words,99);
  const phones = leadPhrases(score).flatMap(p=>articulate(p,'natural').map(s=>s.phone));
  assert.deepEqual(phones.filter(p=>['aa','uw','iy'].includes(p)),['aa','aa','uw','uw','iy','aa']);
  assert.equal(analyzeLyrics('where ya live')[2].reading,'live(2)');
  assert.equal(analyzeLyrics('ya live music')[1].reading,'live');
});

function score(words=['hello','my','friend']) {
  const voice = {bank:'classic',id:'pop',shift:0,expression:'classic'};
  return {voice,style:'natural',durationSec:.3+words.length*.52,notes:words.map((word,i)=>({
    word,wordIndex:i,startSec:.3+i*.52,durationSec:.5,midi:70-i,lastInWord:true,
  }))};
}
const rms = x=>Math.sqrt(x.reduce((a,v)=>a+v*v,0)/x.length);

test('consonants adapt to the space between vowels while preserving the next attack',()=>{
  // The scheduler counts hops of 512 samples. 19 hops are about 220 ms.
  function between(length,phones,style='natural',initial='aa') {
    const groups = [
      {at:0,length,phones:[initial,...phones]},
      {at:length,length:20,phones:['ih']},
    ];
    const segments = articulate({start:0,groups},style);
    const next = segments.at(-1).start;
    assert.equal(next,Math.round(length*512*FRAME_RATE/44100));
    for (let i=1; i<segments.length; i++) {
      assert.equal(segments[i-1].stop,segments[i].start);
      assert.ok(segments[i-1].start<segments[i-1].stop);
    }
    return {vowel:segments[0].stop,tail:next-segments[0].stop,next};
  }
  for (const c of ['m','n','w','l']) {
    assert.ok(between(19,[c]).tail<between(37,[c]).tail);
    assert.ok(between(37,[c]).tail<between(72,[c]).tail);
    for (const style of ['natural','rap']) {
      assert.equal(between(72,[c],style,'SP').tail,between(19,[c],style,'SP').tail);
    }
  }
  const pair = between(19,['n','t']);
  assert.ok(pair.vowel>=.48*pair.next);
  const cluster = between(19,['k','s','t']);
  assert.ok(cluster.vowel>=.4*cluster.next);
  assert.ok(cluster.tail>pair.tail);
});

test('a long Classic attack rises into tune and shorter attacks scale down',()=>{
  const pitch = duration=>pitchContour([{midi:71,startSec:0,endSec:duration}],'natural',0,'classic');
  const held = pitch(.8);
  assert.ok(Math.abs(held.pitchAt(0)-63.1)<.001);
  assert.ok(held.pitchAt(.09)>66 && held.pitchAt(.09)<68.5);
  assert.ok(Math.abs(held.pitchAt(.18)-71)<.35);
  for (let i=40;i<130;i++) assert.ok(Math.abs(held.pitchAt(i/200)-71)<.15);
  assert.ok(pitch(.15).pitchAt(0)>68);
  const locked = pitchContour([{midi:71,startSec:0,endSec:1}],'hardtune',0,'classic');
  for (const t of [0,.04,.18,.55,.98]) assert.equal(locked.pitchAt(t),71);
});

test('consonant clusters fit their own syllables on the acoustic clock',()=>{
  const dense = score(['strengths','twelfths','strict','rhythms','text','me']);
  dense.notes.forEach((note,i)=>{note.startSec=.14*i;note.durationSec=.13;});
  for (const phrase of leadPhrases(dense)) {
    const p = articulate(phrase);
    const freq = pitchFrames(phrase);
    assert.equal(p[0].start,0);
    assert.equal(p.at(-1).stop,freq.length);
    for (let i=0;i<p.length;i++) {
      assert.ok(p[i].start<p[i].stop);
      if (i) assert.equal(p[i-1].stop,p[i].start);
    }
    assert.ok(p.some(v=>v.phone==='k'));
    assert.ok(p.some(v=>v.phone==='th'));
  }
});

test('deterministic local render respects a long written rest and a held coda',()=>{
  const s = score(['phone','call']);
  s.notes[1].startSec=2.7;
  s.notes.splice(1,0,{...s.notes[0],startSec:.8,durationSec:.4,midi:67,hold:true});
  s.durationSec=3.2;
  const phrases=leadPhrases(s);
  assert.equal(phrases.length,2);
  const phones=articulate(phrases[0]);
  assert.equal(phones.filter(p=>p.phone==='n').length,1);
  const core=phones.find(p=>p.phone==='ow');
  assert.ok((core.stop-core.start)/FRAME_RATE>.7);
  const stages=[];
  const first=singClassic(s,44100,x=>stages.push(x));
  assert.ok(first.every(Number.isFinite));
  assert.ok(rms(first.subarray(17000,41000))>.02);
  assert.equal(rms(first.subarray(67000,106000)),0);
  assert.ok(rms(first.subarray(124000,131000))>.02);
  assert.deepEqual(first,singClassic(s));
  assert.deepEqual(stages,['timing','expression','singing','expression','singing']);
  assert.equal(singClassic(s,22050).length,Math.floor(first.length/2));
});

test('Spanish phones use the compact inventory and silent input needs no bank',()=>{
  const s = score(['perro','niña','cielo','jugar']);
  s.voice.language='es';
  for (const note of s.notes) note.phones=spanishReading(note.word).phones;
  const audio=singClassic(s);
  assert.ok(audio.every(Number.isFinite));
  assert.ok(rms(audio)>.015);
  assert.equal(rms(singClassic({...s,notes:[]})),0);
  if (!process.env.SINGER_CMD && !process.env.UTAU_VOICE) {
    assert.equal(singerName(s.voice),'classic');
    assert.equal(recordingTags('Hello',s.voice).artist,'Ditty Revival Classic');
  }
});

test('a single English /p/ between sung vowels gets a longer closure',()=>{
  const closure=(next,style='natural',first='ah',language='en')=>{
    const groups=[{at:0,length:40,phones:[first,'p']}];
    if (next) groups.push({at:40,length:20,phones:[next]});
    const [,p] = articulate({start:0,groups},style,language);
    return p.stop-p.start;
  };
  assert.equal(closure('iy'),18);
  assert.equal(closure('iy','natural','ah','es'),16);
  assert.equal(closure('SP'),16);
  assert.equal(closure(null),16);
  assert.equal(closure('iy','rap'),11);
  assert.equal(closure('iy','natural','SP'),13);
});

test('English /r/ gets more time between relaxed vowels without delaying the beat',()=>{
  function glide(length,style='natural',language='en',next='aa',phones=['ay','r']){
    const groups=[{at:0,length,phones},{at:length,length:20,phones:[next]}];
    const segments=articulate({start:0,groups},style,language);
    const r=segments.at(-2);
    assert.equal(r.stop,segments.at(-1).start);
    assert.equal(r.stop,Math.round(length*512*200/44100));
    return r.stop-r.start;
  }
  assert.equal(glide(34),20);
  assert.equal(glide(34,'natural','es'),18);
  assert.equal(glide(34,'natural','en','SP'),18);
  assert.equal(glide(34,'rap'),12);
  assert.equal(glide(20),15);
  assert.equal(glide(24),17);
  assert.equal(glide(34,'natural','en','aa',['ay','b','r']),18);
});
