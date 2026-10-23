import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../singers/diffsinger/yaml.js';
import { loadCmudict, spellingToPhonemes, splitSyllables, wordToPhonemes } from '../singers/diffsinger/g2p.js';
import { PAD_SEC, assignPhonemes, buildF0, buildSegments, toFrames } from '../singers/diffsinger/align.js';
import { loadVoicebank, tokenFor } from '../singers/diffsinger/voicebank.js';
import { acousticFeeds, singDiffSinger } from '../singers/diffsinger/sing.js';
import { resample } from '../singers/diffsinger/resample.js';
import { FLOAT, INT64, intsAttr, model, node } from './helpers/onnx.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dict = loadCmudict(join(root, 'singers', 'diffsinger', 'data', 'cmudict.dict'));

test('parseYaml reads dsconfig-style files', () => {
  const y = parseYaml(
    ['phonemes: phonemes.txt', 'hop_size: 512', 'use_lang_id: true', 'speakers:', '  - alice', '  - bob', 'augmentation_args:', '  random_pitch_shifting:', '    range: [-5., 5.]', 'tags: [a, "b"]  # comment'].join('\n'),
  );
  assert.deepEqual(y, { phonemes: 'phonemes.txt', hop_size: 512, use_lang_id: true, speakers: ['alice', 'bob'], tags: ['a', 'b'] });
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

const note = (word, wordIndex, midi, startSec, durationSec) => ({ word, lyric: word, wordIndex, midi, startSec, durationSec });

test('segments are contiguous and cover the padded score', () => {
  const notes = [note('pizza', 0, 60, 0, 0.5), note('pizza', 0, 62, 0.5, 0.5), note('love', 1, 64, 1, 1)];
  const segs = buildSegments(assignPhonemes(dict, notes));
  assert.equal(segs[0].ph, 'SP');
  assert.equal(segs[segs.length - 1].ph, 'SP');
  for (let i = 1; i < segs.length; i++) assert.ok(Math.abs(segs[i].start - segs[i - 1].end) < 1e-9, `gap at ${i}`);
  assert.ok(Math.abs(segs[segs.length - 1].end - (PAD_SEC + 2 + PAD_SEC)) < 1e-9);
  assert.deepEqual(segs.map((s) => s.ph), ['SP', 'p', 'iy', 't', 's', 'ah', 'l', 'ah', 'v', 'SP']);
});

test('melisma holds the vowel and moves the coda to the last note', () => {
  const notes = [note('love', 0, 60, 0, 0.5), note('love', 0, 64, 0.5, 0.5)];
  const segs = buildSegments(assignPhonemes(dict, notes));
  assert.deepEqual(segs.map((s) => s.ph), ['SP', 'l', 'ah', 'v', 'SP']);
  const vowel = segs.find((s) => s.ph === 'ah');
  assert.ok(vowel.end > PAD_SEC + 0.9, 'vowel spans both notes');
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

test('frame durations sum exactly and f0 follows the notes', () => {
  const notes = [note('la', 0, 69, 0, 1)];
  const segs = buildSegments(assignPhonemes(dict, notes));
  const frameSec = 512 / 44100;
  const { durations, totalFrames } = toFrames(segs, frameSec);
  assert.equal(durations.reduce((a, b) => a + b, 0), totalFrames);
  const f0 = buildF0(notes, totalFrames, frameSec);
  const mid = Math.round((PAD_SEC + 0.2) / frameSec);
  assert.ok(Math.abs(f0[mid] - 440) < 5, `f0 ${f0[mid]}`);
});

test('resample keeps duration', () => {
  const x = new Float32Array(4410).map((_, i) => Math.sin(i / 10));
  assert.equal(resample(x, 44100, 22050).length, 2205);
});

// Builds a fake voicebank: 1 kHz with hop 1 so the toy vocoder's output
// (one sample per frame) lines up with real time.
function fakeVoicebank({ extraInputs = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsvb-'));
  mkdirSync(join(dir, 'dsvocoder'));
  const phonemes = ['SP', 'AP', 'en/p', 'en/iy', 'en/t', 'en/s', 'en/ah', 'en/l', 'en/v', 'en/aa', 'en/y', 'en/uw'];
  writeFileSync(join(dir, 'phonemes.txt'), phonemes.join('\n'));
  writeFileSync(join(dir, 'languages.json'), JSON.stringify({ ja: 1, en: 2 }));
  writeFileSync(
    join(dir, 'dsconfig.yaml'),
    ['acoustic: acoustic.onnx', 'phonemes: phonemes.txt', 'vocoder: fake_vocoder', 'sample_rate: 1000', 'hop_size: 1', 'use_lang_id: true', 'languages: languages.json'].join('\n'),
  );
  writeFileSync(join(dir, 'dsvocoder', 'vocoder.yaml'), ['model: model.onnx', 'sample_rate: 1000', 'hop_size: 1'].join('\n'));

  // acoustic: mel = Unsqueeze(f0, [2]); vocoder: waveform = Squeeze(mel, [2]) scaled down.
  writeFileSync(
    join(dir, 'acoustic.onnx'),
    model(
      [node('Unsqueeze', ['f0'], ['mel'], [intsAttr('axes', [2])])],
      [['tokens', INT64, [1, 'n']], ['durations', INT64, [1, 'n']], ['languages', INT64, [1, 'n']], ['f0', FLOAT, [1, 't']], ...extraInputs],
      [['mel', FLOAT, [1, 't', 1]]],
    ),
  );
  writeFileSync(
    join(dir, 'dsvocoder', 'model.onnx'),
    model(
      [node('Squeeze', ['mel'], ['raw'], [intsAttr('axes', [2])]), node('Sin', ['raw'], ['waveform'])],
      [['mel', FLOAT, [1, 't', 1]], ['f0', FLOAT, [1, 't']]],
      [['waveform', FLOAT, [1, 't']]],
    ),
  );
  return dir;
}

test('voicebank loading and multilingual token lookup', () => {
  const vb = loadVoicebank(fakeVoicebank());
  assert.equal(vb.languageId, 2);
  assert.equal(vb.frameSec, 0.001);
  assert.equal(tokenFor(vb, 'SP'), 0);
  assert.equal(tokenFor(vb, 'iy'), 3);
  assert.equal(tokenFor(vb, 'ax'), 6); // falls back to ah
  assert.throws(() => tokenFor(vb, 'zh'), /no phoneme/);
});

test('acousticFeeds rejects inputs it does not understand', async () => {
  const ort = await import('onnxruntime-node');
  const vb = loadVoicebank(fakeVoicebank());
  const inputs = { tokens: [0, 3, 0], durations: [10, 10, 10], totalFrames: 30, f0: new Float32Array(30).fill(220) };
  const feeds = acousticFeeds(ort, ['tokens', 'durations', 'languages', 'f0', 'velocity'], vb, inputs, { steps: 20, depth: 0.6 });
  assert.deepEqual(feeds.languages.dims, [1, 3]);
  assert.equal(feeds.velocity.data[0], 1);
  assert.throws(() => acousticFeeds(ort, ['mystery'], vb, inputs, { steps: 20, depth: 0.6 }), /not supported/);
});

test('end to end through onnxruntime with toy models', async () => {
  const score = { tempo: 100, notes: [note('pizza', 0, 60, 0, 0.6), note('pizza', 0, 62, 0.6, 0.6), note('you', 1, 64, 1.2, 0.6)] };
  const samples = await singDiffSinger(score, 2000, { DS_VOICEBANK: fakeVoicebank() });
  // 1.8 s of notes + 0.3 s tail padding, resampled 1 kHz -> 2 kHz.
  assert.ok(Math.abs(samples.length - 2 * (1800 + 300)) <= 4, `length ${samples.length}`);
});
