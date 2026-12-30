import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { customWords, loadCmudict, spellingToPhonemes, splitSyllables, wordToPhonemes } from '../src/synth/g2p.js';
import { analyzeLyrics } from '../src/lyrics.js';
import { assignPhonemes } from '../src/synth/phonemes.js';
import { resample } from '../src/synth/resample.js';

const dict = loadCmudict(new URL('../assets/english/cmudict.dict', import.meta.url));

test('the shared dictionary preserves boundaries, alternatives, accents and comments',()=>{
  assert.equal(loadCmudict(),dict);
  assert.deepEqual(dict.get("'bout"),['b','aw','t']);
  assert.deepEqual(dict.stress.get('zywicki'),[0,1,0]);
  assert.deepEqual(dict.stress.get('hm'),[]);
  assert.deepEqual(dict.get('a'),['ah']);
  assert.deepEqual(dict.get('a(2)'),['ey']);
  assert.deepEqual(dict.get("a's"),['ey','z']);
  assert.deepEqual(dict.stress.get('aalborg'),[1,0]);
  assert.equal(dict.has('aalborg AO1'),false);
  assert.equal(dict.get('zywick'),undefined);
  assert.deepEqual(analyzeLyrics('Café crème').map(t=>t.stress),['01','1']);
  assert.deepEqual(analyzeLyrics('Señor café','es').map(t=>t.stress),['01','01']);
});

test('dictionary files can have disjoint prefixes, tabs and no final newline',t=>{
  const dir = mkdtempSync(join(tmpdir(),'ditty-dict-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'custom.dict');
  writeFileSync(path,'café\tK AE0 F EY1 # note 2\r\nhey HH EY1\r\ncafé F UW1\r\ncat K AE1 T');
  const extra = loadCmudict(path);
  assert.deepEqual(extra.get('café'),['k','ae','f','ey']);
  assert.deepEqual(extra.stress.get('café'),[0,1]);
  assert.deepEqual(extra.get('cat'),['k','ae','t']);
  assert.equal(extra.get('ca'),undefined);
  assert.equal(extra.has('pizza'),false);
});

test('CMUdict lookup and syllable split', () => {
  assert.deepEqual(wordToPhonemes(dict, 'Pizza!'), ['p', 'iy', 't', 's', 'ah']);
  assert.deepEqual(splitSyllables(['p', 'iy', 't', 's', 'ah']), [
    { onset: ['p'], vowel: 'iy', coda: [] },
    { onset: ['t', 's'], vowel: 'ah', coda: [] },
  ]);
  assert.ok(wordToPhonemes(dict, 'zxqdittyblorp').length > 0); // fallback for unknown words
});

test('words the dictionary lacks or gets wrong', () => {
  // One sound per letter sang "bestie" as "bes-ti-eh".
  assert.deepEqual(spellingToPhonemes('bestie'), ['b', 'eh', 's', 't', 'iy']);
  assert.deepEqual(spellingToPhonemes('vibe'), ['v', 'ay', 'b']);
  assert.deepEqual(spellingToPhonemes('rizz'), ['r', 'ih', 'z']);
  assert.deepEqual(spellingToPhonemes('tiktok'), ['t', 'ih', 'k', 't', 'aa', 'k']);
  // CMUdict lists "memes" as "mems".
  assert.deepEqual(wordToPhonemes(dict, 'memes'), ['m', 'iy', 'm', 'z']);
});

test('the singer and planner agree on custom word stresses and syllables', () => {
  for (const [word,{phones,stress}] of customWords) {
    const [token] = analyzeLyrics(word);
    assert.equal(token.word,word);
    assert.equal(token.stress,stress.join(''),word);
    assert.deepEqual(dict.stress.get(token.reading),stress.map(Number),word);
    assert.deepEqual(wordToPhonemes(dict,token.reading),phones,word);
    assert.equal(token.syllables.length,splitSyllables(phones).length,word);
  }
});

test('weekday endings sing the full vowel on every day and retain one caption', () => {
  const days = 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' ');
  for (const suffix of ['', 's', "'s"]) {
    const line = days.map(day=>day+suffix);
    const words = analyzeLyrics(line.join(' '));
    assert.deepEqual(words.map(w=>w.word),line);
    for (const token of words) {
      const syllables = splitSyllables(wordToPhonemes(dict,token.reading));
      assert.equal(syllables.at(-1).vowel,'ey',token.word);
      assert.deepEqual(syllables.at(-1).coda,suffix ? ['z'] : []);
      assert.equal(token.stress.at(-1),'2');
    }
  }
});

test('the same written word has different sung vowels and stresses in context', () => {
  const pair = (text,word) => analyzeLyrics(text).filter(w=>w.word.toLowerCase()===word).map(w=>
    splitSyllables(wordToPhonemes(dict,w.reading)).map(s=>s.vowel).join('/'));
  assert.deepEqual(pair('I live here. I love live music.','live'),['ih','ay']);
  assert.deepEqual(pair('Zebras live down in the valley. We are live from the studio.','live'),['ih','ay']);
  assert.deepEqual(pair('Dogs live in houses. Hear us live in concert.','live'),['ih','ay']);
  assert.deepEqual(pair('Birds live up in the trees. Watch live in London.','live'),['ih','ay']);
  assert.deepEqual(pair("It's live in five. She's live in London.",'live'),['ay','ay']);
  assert.deepEqual(pair('Watch the finals live in HD. See the Beatles live in London.','live'),['ay','ay']);
  assert.deepEqual(pair('Hear the bands live in town. Dogs live in town.','live'),['ay','ih']);
  assert.deepEqual(pair('I caught a sea bass. Turn up the bass.','bass'),['ae','ey']);
  assert.deepEqual(pair('You lead the way. No more pencil lead!','lead'),['iy','eh']);
  assert.deepEqual(pair('I just read it. Please read it.','read'),['eh','iy']);
  assert.deepEqual(pair('Wind it up, here comes the wind.','wind'),['ay','ih']);
  assert.deepEqual(pair('I will record my record.','record'),['ah/ao','eh/er']);
  assert.deepEqual(analyzeLyrics('Please close the door, you are close.').filter(w=>w.word==='close')
    .map(w=>wordToPhonemes(dict,w.reading).at(-1)),['z','s']);
  const words = analyzeLyrics('The perfect day to perfect my song.');
  assert.deepEqual(words.filter(w=>w.word==='perfect').map(w=>w.stress),['12','01']);
  assert.equal(analyzeLyrics('I! Live music.')[1].reading,'live');
});

test('short titles do not put a breath in front of a name', () => {
  const line = analyzeLyrics('Dr. Lee, meet Mr. Jones!');
  assert.deepEqual(line.map(w=>w.word),['Dr','Lee','meet','Mr','Jones']);
  assert.deepEqual(line.map(w=>w.reading),['doctor','lee','meet','mister','jones']);
  assert.deepEqual(line.filter(w=>w.breathMark).map(w=>w.word),['Lee','Jones']);
});

const note = (word, wordIndex, midi, startSec, durationSec) => ({ word, lyric: word, wordIndex, midi, startSec, durationSec });

test('melisma holds the vowel and moves the coda to the last note', () => {
  const notes = [note('love', 0, 60, 0, 0.5), note('love', 0, 64, 0.5, 0.5)];
  const [a,b] = assignPhonemes(dict, notes);
  assert.equal(a.syllables[0].vowel, 'ah');
  assert.deepEqual(a.syllables[0].coda, []);
  assert.deepEqual(b.hold.coda, ['v']);
});

test('notes marked hold continue the syllable before them', () => {
  const held = (n) => ({ ...n, hold: true });
  const notes = [note('pizza', 0, 60, 0, 0.3), held(note('pizza', 0, 62, 0.3, 0.3)), note('pizza', 0, 64, 0.6, 0.3), note('cat', 1, 65, 1, 0.3), held(note('cat', 1, 67, 1.3, 0.3))];
  const a = assignPhonemes(dict, notes);
  assert.deepEqual(
    a.map((x) => [x.syllables.map((s) => s.onset.join('') + s.vowel + s.coda.join('')).join(' '), x.hold ? x.hold.coda.join('') : null]),
    [['piy', null], ['', ''], ['tsah', null], ['kae', null], ['', 't']],
  );
  // Dictionary stress rides along for the singer.
  assert.deepEqual(a[0].syllables[0].stress, 1);
  assert.deepEqual(a[2].syllables[0].stress, 0);
});

test('resample keeps duration', () => {
  const x = new Float32Array(4410).map((_, i) => Math.sin(i / 10));
  assert.equal(resample(x, 44100, 22050).length, 2205);
});
