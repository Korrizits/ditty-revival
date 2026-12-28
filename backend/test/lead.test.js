import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { loadSongs } from '../src/songs.js';
import { planRender } from '../src/timing.js';
import { installedVoices, roleFor, voiceList } from '../src/voices.js';
import { recordingTags, singerName } from '../src/synth/index.js';
import { LEAD_CREDIT, LEAD_TERMS, leadInstalled, lead as popBank, tenor } from '../src/synth/lead.js';
import { leadPhrases, phoneLengths, HOP, RATE } from '../src/synth/lead-timing.js';
import { example } from '../../web/example.js';

const sample = (word,wordIndex,midi,startSec,durationSec,hold=false) =>
  ({lyric:word,word,wordIndex,midi,startSec,durationSec,hold});
const time = frames=>frames*HOP/RATE;
const lead = {bank:'nishiren',id:'pop',shift:0,layer:'Standard'};
const songs = loadSongs(join(import.meta.dirname,'../songs'));

test('Pop uses the same singer and credit in the editor, Home, WAV and MP4', t=>{
  if (process.env.SINGER_CMD || process.env.UTAU_VOICE) return t.skip('Custom singer configured');
  const song = songs.get(example.songId);
  assert.equal(singerName(),'diffsinger');
  assert.equal(example.voice,'pop');
  assert.equal(roleFor(song,'auto',installedVoices().filter(v=>v.bank!=='nishiren')),undefined,
    'the lead cannot silently fall back to a recorded singer');
  if (!leadInstalled()) return t.skip('Run npm run setup:lead for model tests');
  const voice = roleFor(song);
  assert.equal(voice.bank,lead.bank);
  assert.equal(voice.layer,lead.layer);
  assert.equal(voice.id,example.voice);
  const bank = voiceList().filter(v=>v.bank==='nishiren');
  assert.deepEqual(bank.map(v=>v.id),['pop','soul','power','falsetto','whisper','aria','spanish','bright']);
  for (const v of bank) assert.equal(v.credit,LEAD_CREDIT);
  const tags = recordingTags(song.Song.title,voice);
  assert.equal(tags.artist,LEAD_CREDIT.slice(7));
  assert.ok(tags.comment.includes(LEAD_TERMS));
});

test('fast syllables step but a sparse lyric still glides on the same song', t=>{
  if (process.env.SINGING_STYLE) return t.skip('Custom style configured');
  const song = songs.get(example.songId);
  const style = text=>planRender(song,text,'','auto',lead).score.style;
  assert.equal(style(example.text),'hardtune');
  assert.equal(style('He not like the banana. Angry cat no banana.'),'natural');
  assert.equal(planRender(song,example.text,'','natural',lead).score.style,'natural');
});

test('all default roles use the released neural modes, including when guests are installed', t=>{
  if (process.env.SINGER_CMD || process.env.UTAU_VOICE) return t.skip('Custom singer configured');
  const voices = installedVoices();
  assert.equal(voices.filter(v=>singerName(v)==='diffsinger').length,19);
  for (const bank of [popBank,tenor]) {
    const modes = voices.filter(v=>v.bank===bank.id);
    assert.deepEqual(new Set(modes.map(v=>v.layer)),new Set(bank.layers));
    for (const voice of modes) {
      const tags = recordingTags('Example',voice);
      assert.equal(tags.artist,bank.credit.slice(7));
      assert.ok(tags.comment.includes(bank.terms));
    }
  }
  for (const song of songs.values()) {
    const automatic = roleFor(song);
    assert.ok(automatic);
    assert.equal(singerName(automatic),'diffsinger',song._id);
  }
  assert.equal(roleFor({reference:{voice:'voctro_en_mrap1_v2'}}).layer,'rhytmic');
  assert.equal(roleFor({},'tenor',voices.filter(v=>v.bank!==tenor.id)),undefined);
});

test('check every model, dictionary and mode before offering a neural singer',()=>{
  const dir=mkdtempSync(join(tmpdir(),'ditty-bank-check-'));
  try {
    for (const bank of [popBank,tenor]) {
      for (const file of bank.required) {
        const path=join(dir,file);
        mkdirSync(dirname(path),{recursive:true});
        writeFileSync(path,'stub');
      }
      assert.ok(bank.installed(dir));
      const last = join(dir,bank.required.at(-1));
      writeFileSync(last,'');
      assert.equal(bank.installed(dir),false);
      rmSync(last);
      assert.equal(bank.installed(dir),false);
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

test('both Spanish roles preserve taps, trills, ñ and vowels before synthesis',()=>{
  const line = 'La niña corre y mira la luna.';
  for (const id of ['spanish','tenores']) {
    const song=songs.get('textmeback');
    const {score}=planRender(song,line,'','natural',roleFor(song,id));
    const phones=leadPhrases(score).flatMap(p=>p.groups.flatMap(g=>g.phones));
    for (const sound of ['ny','rr','dx','uw']) assert.ok(phones.includes(sound),id+' '+sound);
  }
});

test('a sustained falsetto keeps one vowel across pitch changes and releases its coda once',()=>{
  const voice = {...lead,id:'falsetto',layer:'Sweet'};
  const [{groups,midi,start}] = leadPhrases({voice,style:'hardtune',notes:[
    sample('sing',0,67,.25,.26),sample('sing',0,70,.51,.33,true),sample('back',1,69,.84,.3),
  ]});
  assert.deepEqual(groups.map(g=>g.phones),[['SP','s'],['ih','ng','b'],['ae','k'],['SP']]);
  assert.ok(Math.abs(time(groups[1].at)-.25)<.006);
  assert.ok(Math.abs(time(groups[2].at)-.84)<.006);
  for (const [at,note] of [[.35,67],[.62,70],[.92,69]]) {
    assert.equal(midi[Math.floor(at*RATE/HOP)-start],note);
  }
});

test('a repeated vowel-initial word separates the release without moving the beat',()=>{
  const [{groups}] = leadPhrases({voice:lead,style:'hardtune',notes:[
    sample('up',0,64,.3,.2),sample('up',0,67,.5,.2,true),
    sample('up',1,69,.7,.14),sample('up',2,64,.84,.4),
  ]});
  assert.deepEqual(groups.map(g=>g.phones),[['SP'],['ah','p','gs'],['ah','p'],['ah','p'],['SP']]);
  for (const [i,at] of [.3,.7,.84].entries()) assert.ok(Math.abs(time(groups[i+1].at)-at)<.006);
});

test('zero-count-in imports preserve pickup consonants and rest before a held vowel',()=>{
  const parts = leadPhrases({voice:lead,exact:true,style:'natural',notes:[
    sample('stop',0,66,0,.36),sample('stop',0,64,1.3,.38,true),
  ]});
  assert.equal(parts.length,2);
  assert.deepEqual(parts[0].groups.map(g=>g.phones),[['SP','s','t'],['aa'],['SP']]);
  assert.deepEqual(parts[1].groups.map(g=>g.phones),[['SP'],['aa','p'],['SP']]);
  assert.ok(time(parts[0].groups[1].at)>=.08);
  assert.ok(time(parts[0].start+parts[0].frames)<time(parts[1].start));
});

test('different predicted phone ratios cannot change the melody clock',()=>{
  const groups=[{phones:['s','t','r','ay'],length:7},{phones:['ih','z'],length:13}];
  for (const prediction of [[0,4,22,1,1,1],[12,.1,0,.1,.2,12],[0,0,0,0,0,0]]) {
    const lengths = phoneLengths(groups,prediction);
    assert.equal(lengths.length,6);
    assert.ok(lengths.every(n=>Number.isInteger(n)&&n>0));
    assert.equal(lengths.slice(0,4).reduce((a,b)=>a+b),7);
    assert.equal(lengths[4]+lengths[5],13);
  }
  assert.throws(()=>phoneLengths(groups,[1,2,3]),/duration prediction/);
});

test('hard tune, natural and rap give every syllable time on every bundled arrangement',()=>{
  for (const song of songs.values()) for (const style of ['hardtune','natural','rap']) {
    const {score} = planRender(song,'Quick! Stop the clock. We text, text, text!','',style,lead);
    const phrases = leadPhrases(score);
    assert.ok(phrases.length>0,song._id);
    for (const p of phrases) {
      assert.equal(p.midi.length,p.frames);
      assert.ok(p.midi.every(Number.isFinite),song._id);
      assert.equal(p.groups.reduce((n,g)=>n+g.length,0),p.frames);
      assert.ok(p.groups.every(g=>g.length>=g.phones.length && g.phones.length>0),song._id);
      assert.ok(time(p.start+p.frames)<score.durationSec+1,song._id);
    }
  }
});
