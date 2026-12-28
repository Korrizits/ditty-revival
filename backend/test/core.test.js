import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeText, countSyllables, expandToken, syllabifyWord } from '../src/syllables.js';
import { analyzeLyrics } from '../src/lyrics.js';
import { canSing } from '../src/text.js';
import { resolvePattern } from '../src/songs.js';
import { buildScore, fitMelody } from '../src/melody.js';
import { decodeWav, encodeWav } from '../src/audio.js';
import { autoTranspose, chordToMidi, transposeChord } from '../src/music.js';

test('syllable counts for common words', () => {
  const cases = { pizza: 2, pasta: 2, twinkle: 2, little: 2, star: 1, cake: 1, happy: 2, banana: 3, the: 1, a: 1 };
  for (const [word, n] of Object.entries(cases)) assert.equal(countSyllables(word), n, word);
});

test('syllables concatenate back to the word', () => {
  for (const word of ['pizza', 'twinkle', 'banana', 'wonderful', 'message']) {
    assert.equal(syllabifyWord(word).join(''), word);
  }
});

test('analyzeText marks breaths at punctuation', () => {
  const words = analyzeText('Pizza, pasta!');
  assert.deepEqual(words.map((w) => w.word), ['Pizza', 'pasta']);
  assert.deepEqual(words.map((w) => w.breathMark), [true, true]);
});

test('birthday messages, times and prices have one pronunciation for lyrics and vocals', () => {
  const text = 'Happy 21st birthday @Sam! Cya at 6:05 PM, #party';
  const words = analyzeLyrics(text);
  assert.equal(words.map(w=>w.word).join(' '),'Happy twenty first birthday Sam see ya at six oh five PM party');
  assert.deepEqual(words.filter(w=>w.display).map(w=>w.display),['@Sam','#party']);
  assert.deepEqual(words.filter(w=>w.breathMark).map(w=>w.word),['Sam','PM']);
  assert.equal(words.at(-2).syllables.length,2);
  const wake = analyzeLyrics('I am awake at 7am');
  assert.equal(wake[1].stress,'1');
  assert.equal(wake.at(-1).reading,'a.m.');
  assert.equal(wake.at(-1).stress,'21');
  const wordsOf = s=>analyzeLyrics(s).map(w=>w.word).join(' ');
  assert.equal(wordsOf('1st 2nd 3rd 5th 11th 12th 20th 40th 100th'),'first second third fifth eleventh twelfth twentieth fortieth one hundredth');
  assert.equal(wordsOf('1999 2000 2019 0007'),'nineteen ninety nine two thousand twenty nineteen zero zero zero seven');
  assert.equal(wordsOf('$2.01 $0.40 $1 3.14%'),'two dollars and one cent forty cents one dollar three point one four percent');
  assert.equal(analyzeLyrics('LMAO')[2].reading,'ay');
});

test('the performance uses sung vowels and keeps typed vowel extensions for captions', () => {
  const line = analyzeLyrics('Memes games danced doing video banana NOOOOO!');
  assert.deepEqual(line.map(w => w.syllables.length), [1,1,1,2,3,3,1]);
  assert.deepEqual(line.map(w => w.stress), ['1','1','1','10','100','010','1']);
  assert.equal(line.at(-1).word, 'NOOOOO');
  assert.equal(line.at(-1).reading, 'no');
  assert.equal(line.at(-1).breathMark, true);
});

test('the editor and singer agree on symbols, accented words and digits', () => {
  assert.equal(canSing('...?!'), false);
  for (const [text, words] of [
    ['🐱 💙 🍕', ['cat','love','pizza']],
    ['Café & crème', ['Cafe','and','creme']],
    ['08 12 30 42!', ['zero','eight','twelve','thirty','forty','two']],
    ['Can’t <3', ["Can't",'love']],
  ]) {
    assert.ok(canSing(text));
    assert.deepEqual(analyzeLyrics(text).map(w => w.word), words);
  }
});

// Mirrors the "bigpoppa" doc recovered from the APK: default BigPoppa/61,
// then one rule per threshold from 61 down to 2.
test('texting spellings are sung as words, acronyms spelled out', () => {
  assert.deepEqual(expandToken('dont'), ["don't"]);
  assert.deepEqual(expandToken('Youre'), ["you're"]);
  assert.deepEqual(expandToken('im'), ["I'm"]);
  assert.deepEqual(expandToken('idk'), ['I', "don't", 'know']);
  assert.deepEqual(expandToken('omg'), ['O', 'M', 'G']);
  assert.deepEqual(expandToken('brb'), ['B', 'R', 'B']);
  assert.deepEqual(expandToken('hmm'), ['hmm']);
  assert.deepEqual(expandToken('banana'), ['banana']);
  const words = analyzeText('omg, dont go');
  assert.deepEqual(words.map((w) => w.word), ['O', 'M', 'G', "don't", 'go']);
  // the breath after "omg," goes with its last letter
  assert.deepEqual(words.map((w) => w.breathMark), [false, false, true, false, false]);
});

test('resolvePattern follows Ditty last-match-wins rule order', () => {
  const rule = [];
  for (let n = 61; n >= 2; n--) {
    rule.push({ attribute: 'numSyllables', attributeLessThan: String(n), pattern: `BigPoppa/${n - 1}` });
  }
  const track = { pattern: 'BigPoppa/61', rule };
  assert.equal(resolvePattern(track, 7), 'BigPoppa/7');
  assert.equal(resolvePattern(track, 1), 'BigPoppa/1');
  assert.equal(resolvePattern(track, 61), 'BigPoppa/61');
  assert.equal(resolvePattern(track, 90), 'BigPoppa/61');

  const clip = {
    pattern: 'bigpoppa',
    rule: [
      { attribute: 'numSyllables', attributeLessThan: '30', pattern: 'bigpoppamedium' },
      { attribute: 'numSyllables', attributeLessThan: '14', pattern: 'bigpoppashort' },
      { attribute: 'numSyllables', attributeLessThan: '5', pattern: 'bigpoppamicro' },
    ],
  };
  assert.equal(resolvePattern(clip, 3), 'bigpoppamicro');
  assert.equal(resolvePattern(clip, 10), 'bigpoppashort');
  assert.equal(resolvePattern(clip, 20), 'bigpoppamedium');
  assert.equal(resolvePattern(clip, 40), 'bigpoppa');
});

test('resolvePattern maxSyllables shorthand', () => {
  const track = { pattern: 'Twinkle/14', maxSyllables: 14 };
  assert.equal(resolvePattern(track, 5), 'Twinkle/5');
  assert.equal(resolvePattern(track, 30), 'Twinkle/14');
});

test('fitMelody follows the tune and loops it', () => {
  const template = { tempo: 120, notes: [[60, 1], [64, 2], [67, 1]] };
  const short = fitMelody(template, 2);
  assert.deepEqual(short.notes.map((n) => [n.midi, n.startBeat, n.beats]), [[60, 0, 1], [64, 1, 2]]);
  assert.equal(short.totalBeats, 3);

  const long = fitMelody(template, 5);
  assert.deepEqual(long.notes.map((n) => n.midi), [60, 64, 67, 60, 64]);
  assert.equal(long.totalBeats, 7);
});

test('fitMelody skips rests without using a syllable', () => {
  const template = { tempo: 120, notes: [[60, 1], [null, 1], [64, 1]] };
  const fitted = fitMelody(template, 3);
  assert.deepEqual(fitted.notes.map((n) => [n.midi, n.startBeat]), [[60, 0], [64, 2], [60, 3]]);
  assert.equal(fitted.totalBeats, 4);
});

test('fitMelody turns spare notes into melismas that stop at phrase ends', () => {
  // A quick phrase ending before a rest, then a second phrase.
  const template = { tempo: 120, notes: [[60, 0.5], [62, 0.5], [64, 1], [null, 1], [65, 1], [67, 2]] };
  const fitted = fitMelody(template, 3, { spare: 5, holds: (s) => (s === 0 ? 5 : 0) });
  assert.deepEqual(
    fitted.notes.map((n) => [n.midi, n.syllable, n.hold ?? false]),
    [[60, 0, false], [62, 0, true], [64, 0, true], [65, 1, false], [67, 2, false]],
  );
  // The spare budget caps the holds.
  assert.equal(fitMelody(template, 3, { spare: 1, holds: () => 5 }).notes.filter((n) => n.hold).length, 1);
});

test('buildScore holds a sentence-final syllable to the end of its phrase', () => {
  const song = { melody: { tempo: 120, notes: [[60, 1], [62, 1], [64, 1], [65, 1], [67, 2], [null, 2]] } };
  const score = buildScore(song, analyzeText('hi there. bye'), 99, 6);
  // "there" rings out to the long note that ends the phrase; the one spare
  // note left goes to the first syllable; "bye" starts the next pass.
  assert.deepEqual(score.notes.map((n) => (n.hold ? '~' : n.lyric)), ['hi', '~', 'there', '~', '~', 'bye']);
  // Held notes are joined: the note before a hold isn't gated short.
  assert.ok(Math.abs(score.notes[2].durationSec - score.spb) < 1e-9);
});

test('held syllables are capped in length', () => {
  // At 60 bpm one beat is a second: a non-final syllable may hold one second.
  const template = { tempo: 60, notes: [[60, 0.5], [62, 0.5], [64, 0.5], [65, 0.5], [67, 2]] };
  const fitted = fitMelody(template, 2, { spare: 4, holds: () => 3, maxBeats: () => 1 });
  assert.deepEqual(fitted.notes.map((n) => [n.midi, n.syllable, n.hold ?? false]), [[60, 0, false], [62, 0, true], [64, 1, false], [65, 1, true]]);
});

test('transposeChord and autoTranspose', () => {
  assert.equal(transposeChord('C', 1), 'C#');
  assert.equal(transposeChord('Gb', 2), 'Ab');
  assert.equal(transposeChord('Am7', -2), 'Gm7');
  assert.equal(transposeChord('B', 1), 'C');
  assert.equal(autoTranspose({ notes: [[60, 1], [null, 1], [62, 1], [64, 1]] }), 4);
  assert.equal(autoTranspose({ transpose: -3, notes: [[60, 1]] }), -3);
});

test('chordToMidi parses major, minor and accidentals', () => {
  assert.deepEqual(chordToMidi('C'), [48, 52, 55]);
  assert.deepEqual(chordToMidi('Am'), [57, 60, 64]);
  assert.deepEqual(chordToMidi('Gb'), [54, 58, 61]);
  assert.deepEqual(chordToMidi('G7'), [55, 59, 62, 65]);
  assert.deepEqual(chordToMidi('Dm7'), [50, 53, 57, 60]);
  assert.deepEqual(chordToMidi('Dbmaj7'), [49, 53, 56, 60]);
});

test('WAV round trip', () => {
  const samples = Float32Array.from([0, 0.5, -0.5, 0.25]);
  const decoded = decodeWav(encodeWav(samples, 22050));
  assert.equal(decoded.sampleRate, 22050);
  decoded.samples.forEach((s, i) => assert.ok(Math.abs(s - samples[i]) < 1e-3));
});

test('a WAV with text credits keeps its sample payload and valid padded chunk lengths', () => {
  const voice = new Float32Array([.95,-.13,.02,.32,-.88]);
  const tags={title:'Corazón',artist:'Artist',comment:'Credit · CC BY 4.0'};
  const wav=encodeWav(voice,44100,tags);
  assert.equal(wav.readUInt32LE(4),wav.length-8);
  assert.equal(wav.toString('ascii',36,40),'LIST');
  assert.equal(wav.toString('ascii',44,48),'INFO');
  for (const text of Object.values(tags)) assert.ok(wav.includes(Buffer.from(text)));
  const start=44+wav.readUInt32LE(40);
  assert.equal(start%2,0);
  assert.equal(wav.toString('ascii',start,start+4),'data');
  assert.equal(wav.readUInt32LE(start+4),voice.length*2);
  assert.deepEqual(decodeWav(wav),decodeWav(encodeWav(voice,44100)));
});
