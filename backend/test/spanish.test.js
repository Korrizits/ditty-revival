import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { analyzeLyrics } from '../src/lyrics.js';
import { spanishReading, spanishWords } from '../src/spanish.js';
import { loadSongs } from '../src/songs.js';
import { planRender, toTiming } from '../src/timing.js';
import { sing } from '../src/synth/index.js';
import { roleFor } from '../src/voices.js';
import { buildScene } from '../src/video/scene.js';
import { aliasChain, loadBank, phraseSyllables, SER0_BANK, singUtau } from '../src/synth/utau.js';
import { assignPhonemes } from '../src/synth/phonemes.js';
import { buildUnits } from '../src/synth/phrasing.js';
import { leadPhrases } from '../src/synth/lead-timing.js';

test('Spanish stress, glides, silent letters and the two r sounds', () => {
  assert.equal(spanishReading('cumpleaños').pattern, '0010');
  assert.equal(spanishReading('país').pattern, '01');
  assert.equal(spanishReading('teléfono').pattern, '0100');
  assert.deepEqual(spanishReading('hola').phones, ['ow','l','aa']);
  assert.deepEqual(spanishReading('quiero').phones, ['k','y','eh','dx','ow']);
  assert.deepEqual(spanishReading('perro').phones, ['p','eh','rr','ow']);
  assert.deepEqual(spanishReading('pingüino').phones, ['p','iy','n','g','w','iy','n','ow']);
  assert.deepEqual(spanishWords('¡Feliz año! 💜 42.').map(w=>w.word), ['Feliz','año','amor','cuarenta','y','dos']);
  const line = analyzeLyrics('¿Cómo estás?','es');
  assert.equal(line[0].word,'Cómo');
  assert.equal(line.at(-1).breathMark,true);
});

const song = loadSongs(join(import.meta.dirname,'..','songs')).get('textmeback');
const ser0 = {id:'spanish', shift:-2, bank:'ser0', language:'es'};
test('accented capitals cue the same words in the singer and video', () => {
  for (const id of ['spanish','tenores']) {
    const voice = roleFor(song,id);
    const take = text => planRender(song,text,'','natural',voice);
    const plan = take('Mi CORAZÓN canta para ti.');
    const scene = buildScene(toTiming(plan));
    const strong = scene.cards.filter(card=>card.move==='loud');
    assert.ok(strong.length > 0 && strong.every(card=>card.label==='CORAZÓN'));
    const groups = leadPhrases(plan.score).flatMap(phrase=>phrase.groups);
    assert.deepEqual(groups.filter(g=>g.emphasized).map(g=>g.phones[0]),
      strong.flatMap(()=>['ow','aa','ow']), id);
    const allCaps = take('MI CORAZÓN CANTA PARA TI.');
    assert.ok(leadPhrases(allCaps.score).every(p=>p.groups.every(g=>!g.emphasized)));
    const timing = plan => plan.score.notes.map(n=>[n.startSec,n.durationSec,n.midi]);
    assert.deepEqual(timing(allCaps),timing(take('mi corazón canta para ti.')));
  }
});

test('Tenor ES keeps the t in bonito even when an English tapped t is available', () => {
  const bank = {folderFor:()=>'F3', pitches:{F3:{index:new Map([['dx ow',[{}]]])}}};
  const voice = roleFor(song, 'tenores');
  const score = planRender(song, 'Qué bonito día', '', 'natural', voice).score;
  const units = buildUnits(assignPhonemes(new Map(), score.notes));
  const notes = phraseSyllables(units, bank, undefined, 'es');
  const word = notes.filter(s => s.wordIndex === 1);
  assert.deepEqual(word.map(s => s.onset), [['b'], ['n'], ['t']]);
});

test('the Spanish pop titles select a lower singer with Spanish stress', () => {
  const songs = loadSongs(join(import.meta.dirname,'..','songs'));
  for (const id of ['prnationalanthem','lacucaracha','lacucarachabeat','lacucarachalow']) {
    const song = songs.get(id);
    const voice = roleFor(song);
    assert.equal(voice.id,'tenores');
    assert.equal(voice.language,'es');
    const take = planRender(song,'¡Buenos días! Vamos a cantar.','');
    assert.deepEqual(take.messageWords[1].phones,['dd','iy','aa','s']);
    assert.equal(take.score.voice.id,'tenores');
    assert.equal(roleFor(song,'tenor').language,undefined);
  }
  const ref = {id:'ginza',voice:'voctro_es_mpop1_v2'};
  assert.equal(roleFor({reference:ref}).id,'tenor');
});
test('Spanish words stay accented in timing and video with or without the optional recordings', async () => {
  const voice = roleFor(song,'spanish') ?? ser0;
  const plan = planRender(song,'¡Hola España! Qué bonito día. Feliz cumpleaños.','','auto',voice);
  const scene = buildScene(toTiming(plan));
  for (const word of ['ESPAÑA','QUÉ','DÍA','CUMPLEAÑOS']) assert.ok(scene.cards.some(c=>c.label===word));
  assert.equal(scene.message.at(-1),'CUMPLEAÑOS.');
  const x = await sing(plan.score,44100);
  assert.ok(x.every(Number.isFinite) && x.some(s=>s>.02));
});

test('Ser0 joins the custom tap, trill and ñ recordings without silent syllables', {
  skip:!existsSync(join(SER0_BANK,'C4 S','oto.ini')),
}, async () => {
  const bank = loadBank(SER0_BANK);
  const plan = planRender(song,'La niña corre y mira la luna.','','natural',ser0);
  const units = buildUnits(assignPhonemes(new Map(),plan.score.notes,true));
  const syllables = phraseSyllables(units,bank);
  const chain = aliasChain(syllables,bank);
  assert.equal(chain.filter(c=>c.kind==='cv').length,syllables.length);
  for (const k of ['ny aa','rr eh','dx aa']) assert.ok(chain.some(c=>c.key===k),k);
  const x = await singUtau(plan.score,44100);
  assert.ok(x.every(Number.isFinite) && x.some(s=>s>.02));
});
