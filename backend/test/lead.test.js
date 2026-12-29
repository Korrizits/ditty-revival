import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSongs } from '../src/songs.js';
import { planRender } from '../src/timing.js';
import { installedVoices, roleFor, voiceList } from '../src/voices.js';
import { recordingTags, singerName } from '../src/synth/index.js';
import { articulate, pitchFrames } from '../src/synth/classic.js';
import { leadPhrases, HOP, RATE } from '../src/synth/lead-timing.js';
import { example } from '../../web/example.js';

const sample = (word,wordIndex,midi,startSec,durationSec,hold=false) =>
  ({lyric:word,word,wordIndex,midi,startSec,durationSec,hold});
const time = frames=>frames*HOP/RATE;
const lead = {bank:'classic',id:'pop',shift:0,layer:'pop'};
const songs = loadSongs(join(import.meta.dirname,'../songs'));

test('Pop uses the same singer and credit in the editor, Home, WAV and MP4', t=>{
  if (process.env.SINGER_CMD || process.env.UTAU_VOICE) return t.skip('Custom singer configured');
  const song = songs.get(example.songId);
  assert.equal(singerName(),'classic');
  assert.equal(example.voice,'pop');
  assert.equal(roleFor(song,'auto',installedVoices().filter(v=>v.bank!=='classic')),undefined,
    'the lead cannot silently fall back to a recorded singer');
  const voice = roleFor(song);
  assert.equal(voice.bank,lead.bank);
  assert.equal(voice.layer,lead.layer);
  assert.equal(voice.id,example.voice);
  const high = voiceList().filter(v=>v.group==='High voices');
  assert.deepEqual(high.map(v=>v.id),['pop','soul','power','falsetto','whisper','aria','spanish','bright']);
  for (const v of high) assert.equal(v.credit,'voice: Ditty Revival Classic');
  const tags = recordingTags(song.Song.title,voice);
  assert.equal(tags.artist,'Ditty Revival Classic');
  assert.equal(tags.comment,high[0].credit);
});

test('fast syllables step but a sparse lyric still glides on the same song', t=>{
  if (process.env.SINGING_STYLE) return t.skip('Custom style configured');
  const song = songs.get('textmeback');
  const busy = 'You text. It sings! Put your paws up in the air!';
  const style = text=>planRender(song,text,'','auto',lead).score.style;
  assert.equal(style(busy),'hardtune');
  assert.equal(style('He not like the banana. Angry cat no banana.'),'natural');
  assert.equal(planRender(song,busy,'','natural',lead).score.style,'natural');
});

test('all song defaults and 19 editor roles work without installing a voice', t=>{
  if (process.env.SINGER_CMD || process.env.UTAU_VOICE) return t.skip('Custom singer configured');
  const voices = installedVoices().filter(v=>singerName(v)==='classic');
  assert.equal(voices.length,19);
  assert.equal(new Set(voices.map(v=>v.id)).size,19);
  assert.equal(voiceList().filter(v=>v.group==='Lower voices').length,11);
  const layers = new Set(voices.map(voice=>voice.layer));
  assert.deepEqual(layers,new Set(['pop','tenor','opera','alto','light','soul','indie','belt','brass','force']));
  assert.notEqual(roleFor({},'power').layer,roleFor({},'pop').layer);
  for (const voice of voices) {
    assert.equal(recordingTags('Example',voice).artist,'Ditty Revival Classic');
    assert.ok(voice.layer);
  }
  for (const song of songs.values()) {
    const automatic = roleFor(song);
    assert.ok(automatic);
    assert.equal(singerName(automatic),'classic',song._id);
  }
  assert.equal(roleFor({reference:{voice:'voctro_en_mrap1_v2'}}).style,'rap');
  assert.equal(roleFor({},'tenor',voices.filter(v=>v.layer==='pop')),undefined);
});

test('archived pop, R&B, rap and opera roles select their own timbres',()=>{
  const voices = installedVoices();
  if (!voices.length) return;
  const expected = {
    fpop1:'pop', fpop3:'light', frnb1:'soul', mpop1:'tenor',
    mpop2:'indie', mrnb1:'belt', mrap1:'brass', mopera1:'opera',
  };
  for (const [role,layer] of Object.entries(expected)) {
    const song = {reference:{voice:'voctro_en_'+role+'_v2_1'}};
    assert.equal(roleFor(song,'auto',voices).layer,layer);
  }
  assert.equal(roleFor({},'bright',voices).layer,'alto');
  assert.equal(roleFor({},'baritone',voices).layer,'belt');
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
  const voice = {...lead,id:'falsetto'};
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

test('the Spanish singer distinguishes taps and trills and connects both halves of ñ',()=>{
  const song=songs.get('textmeback');
  const {score}=planRender(song,'La niña corre y mira la luna.','','natural',roleFor(song,'spanish'));
  const phones=leadPhrases(score).flatMap(p=>articulate(p,score.style));
  for (const sound of ['rr','dx']) assert.equal(phones.find(p=>p.sound===sound)?.phone,'r');
  const index=phones.findIndex(p=>p.phone==='n' && p.sound===undefined);
  assert.ok(index>=0);
  assert.equal(phones[index+1].phone,'y');
  assert.equal(phones[index].stop,phones[index+1].start);
});

test('hard tune, natural and rap give every syllable time on every bundled arrangement',()=>{
  for (const song of songs.values()) for (const style of ['hardtune','natural','rap']) {
    const {score} = planRender(song,'Quick! Stop the clock. We text, text, text!','',style,lead);
    const phrases = leadPhrases(score);
    assert.ok(phrases.length>0,song._id);
    for (const p of phrases) {
      assert.equal(p.midi.length,p.frames);
      const phones=articulate(p,style);
      assert.ok(phones.every(s=>s.stop>s.start),song._id);
      assert.equal(phones.at(-1).stop,pitchFrames(p).length,song._id);
      assert.ok(p.midi.every(Number.isFinite),song._id);
      assert.equal(p.groups.reduce((n,g)=>n+g.length,0),p.frames);
      assert.ok(p.groups.every(g=>g.length>=g.phones.length && g.phones.length>0),song._id);
      assert.ok(time(p.start+p.frames)<score.durationSec+1,song._id);
    }
  }
});
