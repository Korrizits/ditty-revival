import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasChain, aliasKey, articulate, JLYN_BANK, loadBank, noteMidi, parseOto, phraseSyllables, placeChain, voiceCredit } from '../src/synth/utau.js';
import { sing, singerCredit } from '../src/synth/index.js';
import { installedVoices, roleFor } from '../src/voices.js';
import { spanishWords } from '../src/spanish.js';
import { buildUnits, PITCH_STYLES } from '../src/synth/phrasing.js';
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

test('a long closing transition cannot swallow a short vowel, including at the end of a phrase', () => {
  const b = fakeBank(['- a', 'a k', 'k l', 'l ay', 'ay k', 'k -']);
  const syllables = [syl([], 'a', ['k'], 1, 1.12), syl(['l'], 'ay', ['k'], 1.12, 1.20)];
  for (const list of b.pitches['F#4'].index.values()) {
    list[0].pre = 180;
    list[0].overlap = 155;
  }
  const chain = placeChain(aliasChain(syllables, b), syllables, .62);
  assert.deepEqual(chain.filter(p => p.kind === 'cv').map(p => p.beat), [1, 1.12]);
  assert.ok(chain.find(p => p.key === 'a k').startSec >= 1.03 - 1e-8);
  assert.ok(chain.find(p => p.key === 'ay k').startSec >= 1.14 - 1e-8);
  for (let i = 0; i < chain.length - 1; i++) {
    const {startSec, fadeSec, entry} = chain[i];
    assert.ok(fadeSec >= 0 && startSec + fadeSec <= chain[i + 1].startSec + 1e-8);
    assert.equal(entry.overlap, 155, 'never modify the cached take');
  }
});

test('separate a final stop from the next word without splitting an internal cluster', () => {
  const keys = ['- l','l ay','ay k','k l','k -'];
  const notes = [0, 1].map(i => ({ ...syl(['l'], 'ay', ['k'], 1 + i*.2, 1.2 + i*.2), wordIndex:i }));
  const aliases = bank => aliasChain(notes, bank).map(p => p.key);
  assert.deepEqual(aliases(fakeBank(keys)), ['- l','l ay','ay k','k -','- l','l ay','ay k','k -']);
  assert.ok(aliases(fakeBank(keys.filter(k => k !== 'k -'))).includes('k l'));
  notes[1].wordIndex = 0;
  assert.ok(aliases(fakeBank(keys)).includes('k l'));
});

test('a glide can replace a missing vowel pair within a word, never across words', () => {
  const keys = ['- iy', 'iy y', 'y ow', 'q ow', 'ow -'];
  const notes = [syl([], 'iy', [], 1, 1.3), syl([], 'ow', [], 1.3, 1.6)];
  notes[0].wordIndex = notes[1].wordIndex = 0;
  const aliases = list => aliasChain(notes, fakeBank(list)).map(p => p.key);
  assert.deepEqual(aliases(keys), ['- iy','iy y','y ow','ow -']);
  assert.deepEqual(aliases([...keys, 'iy ow']), ['- iy','iy ow','ow -']);
  assert.ok(aliases(keys.slice(1).filter(k => k !== 'y ow')).includes('q ow'));
  notes[1].wordIndex = 1;
  assert.deepEqual(aliases(keys), ['- iy','q ow','ow -']);
});

test('quick unstressed D can tap while an extended vowel gets a full D', () => {
  const onset = gap => phraseSyllables(['ih','iy'].map((vowel,i) => ({
    startSec:i*gap, endSec:(i+1)*gap, wordIndex:0, coda:[], segments:[{midi:66}],
    syllables:[{vowel,onset:[i ? 'd' : 'v'],coda:[],stress:1-i}],
  })), fakeBank(['dx iy']))[1].onset;
  assert.deepEqual(onset(.18), ['dx']);
  assert.deepEqual(onset(.45), ['d']);
});

test('a recorded vowel can connect to the next word or release through its coda', () => {
  const bank = fakeBank(['- iy', 'iy s', '- s', 's ih', 'ih -', 'iy z', 'z s']);
  const notes = [syl([], 'iy', [], 1, 1.3), syl(['s'], 'ih', [], 1.3, 1.5)];
  notes[0].wordIndex = 0;
  notes[1].wordIndex = 1;
  const aliases = () => aliasChain(notes, bank).map(p => p.key);
  assert.ok(aliases().includes('iy s'));
  notes[0].coda = ['z'];
  assert.deepEqual(aliases(), ['- iy','iy z','z s','s ih','ih -']);
});

test('a sentence break dips the carried vowel before the consonant release', () => {
  const audio = new Float32Array(1000).fill(1);
  const syllables = [
    {beat:.1, end:.5, wordIndex:0, boundary:true},
    {beat:.6, end:.85, wordIndex:1},
  ];
  articulate(audio,0,syllables,[{syl:0,kind:'vc',beat:.48}],PITCH_STYLES.natural,false,1000);
  assert.ok(audio[380] < .1);
  assert.equal(audio[505],1);
});

test('a nasal release separates words in “sing along” without shifting the next vowel', () => {
  const full = ['- s','s ih','ih ng','ng -','- ah','ng ah','ah -'];
  const syllables = [
    {...syl(['s'],'ih',['ng'],1,1.2),wordIndex:0},
    {...syl([],'ah',[],1.25,1.55),wordIndex:1},
  ];
  const chain = placeChain(aliasChain(syllables,fakeBank(full)),syllables);
  assert.deepEqual(chain.map(c=>c.key),['- s','s ih','ih ng','ng -','- ah','ah -']);
  assert.equal(chain.find(c=>c.key==='- ah').beat,1.25);
  const intact = bank => aliasChain(syllables,bank).some(c=>c.key==='ng ah');
  assert.ok(intact(fakeBank(full.filter(k=>k!=='ng -'))));
  syllables[1].wordIndex=0;
  assert.ok(intact(fakeBank(full)));
});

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

test('stressed words keep their initial consonants when a short delivery cuts the vowel', () => {
  const s = [
    {beat:.1,end:.5,wordIndex:0,stress:1},
    {beat:.6,end:1,wordIndex:1,stress:1,emphatic:true},
  ];
  const chain = [{syl:0,beat:.48,kind:'vc'}];
  const sing = (name, rap=false) => {
    const x = new Float32Array(1200).fill(1);
    articulate(x, 0, s, chain, PITCH_STYLES[name],rap,1000);
    assert.ok(x.every(v=>Number.isFinite(v) && v>0));
    assert.ok(x[615] > x[115], 'emphasis raises the second onset');
    assert.equal(x[525],1, 'preserves the next word’s first consonant');
    return x;
  };
  const linked=sing('natural'), clipped=sing('hardtune'), rap=sing('hardtune',true);
  assert.ok(clipped[450] < linked[450]);
  assert.ok(rap[375] < clipped[375]*.3);
});

test('capital emphasis ignores a single I and all-caps messages', () => {
  const accent = text => buildUnits(text.split(' ').map((word,wordIndex)=>({
    note:{word,wordIndex,startSec:wordIndex,durationSec:1,midi:60},
    syllables:[{onset:[],vowel:'aa',coda:[]}],
  }))).map(u=>u.emphatic);
  assert.deepEqual(accent('I love BANANAS'),[false,false,true]);
  assert.deepEqual(accent('I LOVE BANANAS'),[false,false,false]);
});

test('the optional J-LYN pitches stay separate from the default Country singer', t=>{
  if (!installedVoices().length) return t.skip('Custom singer configured');
  const song = {_id:'oldmacdonald'};
  const country = roleFor(song);
  assert.equal(country.id,'country');
  assert.equal(country.bank,'classic');
  assert.match(singerCredit(country),/Ditty Revival Classic/);
  const voice = roleFor(song,'jlyn');
  if (!voice) return;
  assert.equal(voiceCredit(voice),'voice: J-LYN');
  const bank=loadBank(JLYN_BANK);
  assert.equal(bank.folderFor(53),'F3');
  assert.equal(bank.folderFor(58),'A#3');
  for (const pitch of Object.values(bank.pitches)) assert.ok(pitch.index.get('k ae').length);
});

test('the default lead sings a short score on pitch', async () => {
  const note = (lyric, word, wordIndex, midi, startSec) => ({ lyric, word, wordIndex, midi, startSec, durationSec: 0.45 });
  const score = { durationSec: 2, notes: [note('la', 'la', 0, 64, 0.3), note('la', 'la', 1, 67, 0.8), note('la', 'la', 2, 71, 1.3)] };
  const sr = 44100;
  const out = await sing({...score,style:'hardtune',voice:roleFor({},'pop')}, sr);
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

test('every installed preset holds the requested pitch in Hard tune', async t => {
  const voices = installedVoices();
  if (!voices.length) return t.skip('Custom singer configured');
  const sr = 44100;
  for (const voice of voices) {
    const low = voice.shift < -6;
    const notes = [64, 67, 69, 66, 64].map((midi, i) => ({
      lyric: 'la', word: 'la', wordIndex: i, lastInWord: true, boundary: true, stress: '1',
      phones: voice.language === 'es' ? spanishWords('la')[0].phones : undefined,
      midi: midi - (low ? 12 : 0), startSec: 0.35 + 0.8 * i, durationSec: 0.45,
    }));
    const out = await sing({ durationSec: 4.1, notes, voice, style: 'hardtune' }, sr);
    const { f0, hop } = trackPitch(out, sr, low ? { minHz: 85, maxHz: 390 } : { minHz: 145, maxHz: 690 });
    for (const n of notes) {
      // Ignore the consonant and the release. Whisper has fewer voiced frames.
      const values = [];
      for (let offset = 140; offset < 350; offset += 10) {
        const hz = f0[Math.floor((n.startSec + offset / 1000) * sr / hop)];
        if (hz > 0) values.push(hz);
      }
      const context = voice.id + ' at MIDI ' + n.midi;
      assert.ok(values.length >= 10, context + ' needs a sustained vowel');
      values.sort((a, b) => a - b);
      const target = 440 * 2 ** ((n.midi - 69) / 12);
      const cents = 1200 * Math.log2(values[values.length >> 1] / target);
      assert.ok(Math.abs(cents) < 20, context + ' deviated by ' + cents.toFixed(1) + ' cents');
    }
  }
});
