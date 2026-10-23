import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasChain, aliasKey, noteMidi, parseOto, placeChain, singUtau, utauAvailable, voiceCredit } from '../src/synth/utau.js';
import { trackPitch } from '../src/synth/psola.js';

test('note names and alias take numbers', () => {
  assert.equal(noteMidi('F#4'), 66);
  assert.equal(noteMidi('C5'), 72);
  assert.equal(noteMidi('A3'), 57);
  assert.equal(noteMidi('Bb2'), 46);
  assert.equal(noteMidi('Whisper'), null);
  assert.equal(aliasKey('k ae2'), 'k ae');
  assert.equal(aliasKey('- k4'), '- k');
  assert.equal(aliasKey('iy1'), 'iy');
  assert.equal(aliasKey('s -7'), 's -');
});

test('oto.ini lines parse into aliases (pitch suffix and take numbers dropped)', () => {
  const index = parseOto(['18.wav=k aeF#4,262.544,94.797,-498.078,60.504,35.654', '125.wav=k ae2F#4,23.769,119.928,-450.539,91.836,39.972', 'bad line'].join('\r\n'), 'F#4', 'F#4');
  assert.deepEqual([...index.keys()], ['k ae']);
  const [first, second] = index.get('k ae');
  assert.equal(first.alias, 'k ae');
  assert.equal(second.alias, 'k ae2');
  assert.ok(first.file.endsWith('18.wav'));
  assert.equal(first.pre, 60.504);
  assert.equal(first.cutoff, -498.078);
});

// A tiny fake bank: every alias 100 ms preutterance, 30 ms overlap.
function fakeBank(keys) {
  const index = new Map(keys.map((k) => [k, [{ file: 'x.wav', alias: k, offset: 0, consonant: 50, cutoff: -300, pre: 100, overlap: 30 }]]));
  return { pitches: { 'F#4': { index, midi: 66 } }, folderFor: () => 'F#4' };
}
const syl = (onset, vowel, coda, beat, end) => ({ onset, vowel, coda, beat, end, folder: 'F#4' });

test('a syllable is a chain of recorded transitions, the vowel on the beat', () => {
  const b = fakeBank(['- k', 'k ae', 'ae t', 't -']);
  const syls = [syl(['k'], 'ae', ['t'], 1, 1.4)];
  const chain = placeChain(aliasChain(syls, b), syls);
  assert.deepEqual(chain.map((c) => c.key), ['- k', 'k ae', 'ae t', 't -']);
  const at = Object.fromEntries(chain.map((c) => [c.key, c.beat]));
  assert.equal(at['k ae'], 1); // vowel lands on the beat
  assert.ok(Math.abs(at['- k'] - 0.9) < 1e-9); // where "k ae" starts
  assert.equal(at['ae t'], 1.4); // the coda comes as the note ends
  assert.ok(Math.abs(at['t -'] - 1.5) < 1e-9);
});

test('legato syllables join through the consonants between them; missing aliases fall back', () => {
  const b = fakeBank(['- b', 'b ah', 'ah n', 'n ae', 'ae -']);
  const syls = [syl(['b'], 'ah', [], 1, 1.45), syl(['n'], 'ae', [], 1.5, 2)];
  const chain = placeChain(aliasChain(syls, b), syls);
  assert.deepEqual(chain.map((c) => c.key), ['- b', 'b ah', 'ah n', 'n ae', 'ae -']);
  const at = Object.fromEntries(chain.map((c) => [c.key, c.beat]));
  assert.equal(at['n ae'], 1.5);
  assert.ok(Math.abs(at['ah n'] - 1.4) < 1e-9, 'the "n" starts where "n ae" starts');
  // "ae t" missing: the vowel ends on "ae -" instead.
  const c2 = aliasChain([syl(['k'], 'ae', ['t'], 1, 1.4)], fakeBank(['k ae', 'ae -']));
  assert.deepEqual(c2.map((c) => c.key), ['k ae', 'ae -']);
});

test('consonants that do not fit before a quick note are squeezed, not overlapped', () => {
  const b = fakeBank(['- ay', 's t', 't r', 'r ay', 'ay -', 'ay s']);
  // "stri" right after another syllable 0.25 s earlier: 3 x 100 ms of
  // consonants squeezed into half of the 250 ms.
  const syls = [syl([], 'ay', [], 1, 1.2), syl(['s', 't', 'r'], 'ay', [], 1.25, 1.6)];
  const chain = placeChain(aliasChain(syls, b), syls);
  assert.deepEqual(chain.map((c) => c.key), ['- ay', 'ay s', 's t', 't r', 'r ay', 'ay -']);
  const lead = chain.filter((c) => c.kind === 'vc' || c.kind === 'cc');
  assert.ok(lead.every((c) => c.squeeze < 1));
  assert.ok(Math.min(...lead.map((c) => c.beat)) >= 1.25 - 0.125 - 1e-9, 'lead-in stays after half the gap');
});

test('the voicebank sings a short score on pitch', { skip: !utauAvailable() && 'UTAU voicebank not installed' }, async () => {
  assert.equal(voiceCredit(), 'voice: Milk - English -');
  const note = (lyric, word, wordIndex, midi, startSec) => ({ lyric, word, wordIndex, midi, startSec, durationSec: 0.45 });
  const score = { durationSec: 2, notes: [note('la', 'la', 0, 64, 0.3), note('la', 'la', 1, 67, 0.8), note('la', 'la', 2, 71, 1.3)] };
  const sr = 44100;
  const out = await singUtau(score, sr);
  const { f0, hop } = trackPitch(out, sr, { minHz: 150, maxHz: 700 });
  for (const n of score.notes) {
    const vals = [];
    for (let t = n.startSec + 0.15; t < n.startSec + 0.4; t += 0.01) {
      const v = f0[Math.floor((t * sr) / hop)];
      if (v > 0) vals.push(v);
    }
    vals.sort((a, b) => a - b);
    const med = vals[vals.length >> 1];
    const want = 440 * 2 ** ((n.midi - 69) / 12);
    assert.ok(vals.length > 15, `note at ${n.startSec}s is sung`);
    assert.ok(Math.abs(1200 * Math.log2(med / want)) < 60, `note at ${n.startSec}s: ${med?.toFixed(0)} Hz, want ${want.toFixed(0)}`);
  }
});
