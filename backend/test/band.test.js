import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSongs } from '../src/songs.js';
import { backingTrack, styleFor } from '../src/synth/backing.js';
import { BAND_STYLES, bandTrack, instrumentalLine } from '../src/synth/band.js';
import { chordVoicing, guitarVoicing } from '../src/synth/voicings.js';
import { biquad, rms } from '../src/synth/dsp.js';
import { findPreset, loadSoundfont, parseSoundfont, renderEvents, soundfontAvailable } from '../src/synth/soundfont.js';

const SR = 44100;
const skip = !soundfontAvailable() && 'GeneralUser GS sample bank not installed';

test('mapped SoundFont samples share the aligned source and handle odd offsets',()=>{
  const chunks = ['phdr','pbag','pmod','pgen','inst','ibag','imod','igen','shdr','smpl'];
  const bytes = Buffer.alloc(24+8*chunks.length+6);
  bytes.write('RIFF    sfbkLIST    sdta');
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.writeUInt32LE(bytes.length-20,16);
  chunks.forEach((name,i)=>bytes.write(name,24+8*i));
  bytes.writeUInt32LE(6,bytes.length-10);
  bytes.writeInt16LE(-32000,bytes.length-6);
  bytes.writeInt16LE(1200,bytes.length-4);
  const {data} = parseSoundfont(bytes);
  assert.equal(data.buffer,bytes.buffer);
  assert.deepEqual([...data],[-32000,1200,0]);
  const shifted = Buffer.alloc(bytes.length+1);
  bytes.copy(shifted,1);
  assert.deepEqual(parseSoundfont(shifted.subarray(1)).data,data);
  assert.throws(()=>parseSoundfont(bytes.subarray(0,-2)),/Invalid SoundFont samples/);
});

test('compact chord voicings retain the seventh', () => {
  assert.deepEqual(chordVoicing('C7',60,3),[60,64,70]);
  assert.deepEqual(chordVoicing('Cm7',60,4),[60,63,67,70]);
  assert.ok(guitarVoicing('C7').includes(58));
});

test('instrumental melody replies use score notes and leave the sung line clear', () => {
  const line = {tempo:120,intro:2,notes:[[60,1],[62,1],[null,1],[64,1]]};
  const notes = instrumentalLine(line,0,5,7);
  assert.ok(notes.length >= 4);
  assert.ok(notes.every(n => n.start+n.dur<1 || n.start>=5));
  assert.ok(notes.every(n => [0,2,4].includes(n.key%12) && n.start+n.dur<=7));
  assert.deepEqual(instrumentalLine({...line,exact:true},0,5,7),[]);
});

// Autocorrelation pitch over 0.2-0.6 s: the first peak near the best one,
// so a multiple of the period isn't mistaken for it.
function pitchOf(x) {
  const a = Math.round(0.2 * SR);
  const b = Math.round(0.6 * SR);
  const r = [];
  for (let lag = 0; lag < 1200; lag++) {
    let s = 0, e1 = 0, e2 = 0;
    for (let i = a; i < b; i++) {
      s += x[i] * x[i + lag];
      e1 += x[i] * x[i];
      e2 += x[i + lag] * x[i + lag];
    }
    r.push(s / Math.sqrt(e1 * e2 + 1e-12));
  }
  const best = Math.max(...r.slice(40));
  for (let lag = 41; lag < 1199; lag++) if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) return SR / lag;
  return 0;
}

test('the sample bank plays piano, guitar, bass and banjo on pitch', { skip }, () => {
  const sf = loadSoundfont();
  for (const [bank, program, key] of [[0, 0, 69], [0, 25, 55], [0, 32, 31], [0, 105, 62]]) {
    const x = renderEvents(sf, [{ preset: findPreset(sf, bank, program), key, vel: 100, start: 0, dur: 0.8 }], 1, SR);
    const want = 440 * 2 ** ((key - 69) / 12);
    const cents = 1200 * Math.log2(pitchOf(x) / want);
    assert.ok(Math.abs(cents) < 25, `${bank}:${program} key ${key} is ${cents.toFixed(0)} cents off`);
  }
});

test('a closed hi-hat cuts off a ringing open one', { skip }, () => {
  const sf = loadSoundfont();
  const kit = findPreset(sf, 128, 0);
  const open = { preset: kit, key: 46, vel: 100, start: 0, dur: 1 };
  const ringing = renderEvents(sf, [open], 1, SR);
  const choked = renderEvents(sf, [open, { preset: kit, key: 42, vel: 20, start: 0.2, dur: 0.05 }], 1, SR);
  const late = (x) => rms(x, Math.round(0.4 * SR), Math.round(0.8 * SR));
  assert.ok(late(choked) < late(ringing) / 4, `${late(choked)} vs ${late(ringing)}`);
});

// Four bars of chords (two per bar in the third) for a style's meter.
function fourBars(beats, spb) {
  const bar = beats * spb;
  return [
    { chord: 'F#', startTime: 0, endTime: 2 * bar },
    { chord: 'B', startTime: 2 * bar, endTime: 2.5 * bar },
    { chord: 'F#', startTime: 2.5 * bar, endTime: 3 * bar },
    { chord: 'C#', startTime: 3 * bar, endTime: 4 * bar },
  ];
}

test('every band style is steady and limited, and the same seed gives the same track', { skip }, () => {
  const tempo = 120;
  const spb = 60 / tempo;
  for (const [style, arrangement] of Object.entries(BAND_STYLES)) {
    const beats = arrangement.beats ?? 4;
    const bar = beats * spb;
    const opts = { tempo, style, outroStart: 3 * bar, downbeat: bar, seed: 7 };
    const a = bandTrack(fourBars(beats, spb), 4 * bar, SR, opts);
    assert.equal(a.length, Math.ceil((4 * bar + 0.6) * SR), style);
    let peak = 0;
    for (const v of a) {
      assert.ok(Number.isFinite(v), style);
      peak = Math.max(peak, Math.abs(v));
    }
    assert.ok(peak <= 0.951, `${style} peak ${peak}`);
    // Every bar before the fade carries the groove, at a steady level.
    const levels = [0, 1, 2].map((n) => rms(a, Math.round(n * bar * SR), Math.round((n + 1) * bar * SR)));
    for (const level of levels) assert.ok(level > 0.03, `${style} bar rms ${levels}`);
    assert.ok(Math.max(...levels) / Math.min(...levels) < 2, `${style} bar rms ${levels}`);
    if (style === 'pop') {
      const b = bandTrack(fourBars(beats, spb), 4 * bar, SR, opts);
      assert.ok(a.every((v, i) => v === b[i]), 'same seed, same track');
    }
  }
});

test('a sung pickup on Left on Read stays clear until the first downbeat', { skip }, () => {
  const song = loadSongs(join(import.meta.dirname,'..','songs')).get('readreceipt');
  const {tempo} = song.melody, spb = 60/tempo;
  const options = {tempo,style:song.backing.style,line:song.melody,downbeat:4*spb,seed:40};
  const track = bandTrack(fourBars(4,spb),12*spb,SR,options);
  // Leave room for the few milliseconds of player timing drift.
  const edge = Math.round((options.downbeat-.025)*SR);
  assert.equal(rms(track,0,edge),0);
  assert.ok(rms(track,edge,edge+SR/3)>.06);
});

test('Christmas songs add sleigh bells on top', { skip }, () => {
  const spb = 0.5;
  const opts = { tempo: 120, style: 'pop', downbeat: 4 * spb, seed: 3 };
  const top = (x) => {
    const hp = biquad('highpass', 6000, 0.707, SR);
    const y = Float32Array.from(x, (v) => hp(v));
    return rms(y, 0, Math.round(6 * SR));
  };
  const plain = bandTrack(fourBars(4, spb), 16 * spb, SR, opts);
  const christmas = bandTrack(fourBars(4, spb), 16 * spb, SR, { ...opts, mood: 'christmas' });
  assert.ok(top(christmas) > 1.2 * top(plain), `${top(christmas)} vs ${top(plain)}`);
});

test('every song gets a band style', () => {
  const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));
  const byMood = { happy: 'pop', wacky: 'pop', sad: 'chill', angry: 'anthem' };
  for (const [id, song] of songs) {
    const style = styleFor(song.melody.meter, song.backing?.style ?? byMood[song.Song.mood] ?? 'pop');
    assert.ok(style in BAND_STYLES, `${id}: ${style}`);
  }
});

test('band styles fall back to the synthesized backing', () => {
  const x = backingTrack([{ chord: 'G', startTime: 0, endTime: 4 }], 4, SR, { tempo: 120, style: 'country' });
  assert.ok(rms(x) > 0.05);
  const before = process.env.BAND;
  process.env.BAND = 'off';
  try {
    assert.equal(soundfontAvailable(), false);
  } finally {
    if (before === undefined) delete process.env.BAND;
    else process.env.BAND = before;
  }
});
