import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillArrangement, keyWords, melodyCapacity } from '../src/arrange.js';
import { analyzeText } from '../src/syllables.js';
import { delivery } from '../src/timing.js';

const syl = (words) => words.reduce((n, w) => n + w.syllables.length, 0);

test('automatic delivery follows the sung syllables in a melody with quick notes', () => {
  const notes = Array.from({length:12}, (_,i) => ({startSec:i*.24,durationSec:.24}));
  assert.equal(delivery({ notes, durationSec:2.88 }),'hardtune');
  const held = notes.map((n,i) => ({ ...n, hold:i%3 !== 0 }));
  assert.equal(delivery({ notes:held, durationSec:2.88 }),'natural');
});

test('melodyCapacity counts notes (not rests) within the time, looping', () => {
  const melody = { tempo: 60, notes: [[60, 1], [null, 1], [62, 1]] };
  assert.equal(melodyCapacity(melody, 3), 2);
  assert.equal(melodyCapacity(melody, 6), 4);
});

test('fill repeats the word that ends each sentence, the last one four times', () => {
  const out = fillArrangement(analyzeText('He not like the banana. Angry cat no banana.'), 40);
  assert.deepEqual(out.map((w) => w.word).join(' '), 'He not like the banana banana banana Angry cat no banana banana banana banana');
  assert.deepEqual(out.filter((w) => w.word === 'banana').map((w) => w.repeat), [false, true, true, false, true, true, true]);
  assert.ok(syl(out) <= 40);
});

test('the repeated word skips filler at the end of a sentence', () => {
  const words = analyzeText('I want the. Pizza');
  assert.deepEqual(keyWords(words).map((i) => words[i].word), ['want', 'Pizza']);
});

test('very short messages get the whole phrase again, with a breath between', () => {
  const out = fillArrangement(analyzeText('Bee movie memes'), 24);
  assert.deepEqual(out.map((w) => w.word), ['Bee', 'movie', 'memes', 'memes', 'memes', 'memes', 'Bee', 'movie', 'memes', 'memes', 'memes', 'memes']);
  assert.equal(syl(out), 22); // me-mes: 1 + 2 + 4 x 2, twice
  assert.equal(out[5].breathMark, true);
  assert.equal(out[0].repeat, false);
  assert.equal(out[6].repeat, true);
});

test('fill keeps breath marks on the last repetition only', () => {
  const out = fillArrangement(analyzeText('Hello, world'), 12);
  const hellos = out.filter((w) => w.word === 'Hello').slice(0, 3);
  assert.deepEqual(hellos.map((w) => w.breathMark), [false, false, true]);
});

test('long messages are left alone', () => {
  const words = analyzeText('one two three four five six');
  assert.equal(fillArrangement(words, 4), words);
});
