import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { STYLES, backingTrack } from '../src/synth/backing.js';
import { biquad, blockPower, cascade, limit, mixInto, rms, samplePeak } from '../src/synth/dsp.js';
import { decodeWav } from '../src/audio.js';
import { loadSongs } from '../src/songs.js';
import { planRender } from '../src/timing.js';
import { SAMPLE_RATE, mixPerformance, renderWav } from '../src/render.js';
import { measure, master } from '../src/master.js';

const SR = 22050;
const chords = [
  { chord: 'Am', startTime: 0, endTime: 2 },
  { chord: 'F', startTime: 2, endTime: 4 },
];

test('mixing follows an output-aligned envelope, clipping only the elapsed or missing frames',()=>{
  const input = Float32Array.of(44,1,-1,2,55).subarray(1,4);
  const track = Float32Array.of(1,1,1,1);
  mixInto(track,input,-1,.5,Float32Array.of(.5,1));
  assert.deepEqual([...track],[.75,2,1,1]);
  mixInto(track,input,2,.5,Float32Array.of(0,0,.25,.5));
  assert.deepEqual([...track],[.75,2,1.125,.75]);
  assert.throws(()=>mixInto(track,input,0,1,new Float32Array(2)),/envelope/);
  assert.deepEqual([...input],[1,-1,2]);
});

test('block meters ignore incomplete windows and the peak includes the very last sample',()=>{
  for (const Type of [Float32Array,Float64Array]) {
    const samples = Type.of(100,1,2,0,4,-7,100).subarray(1,6);
    assert.deepEqual(blockPower(samples,2),[2.5,8]);
    assert.deepEqual(blockPower(samples,6),[]);
    assert.throws(()=>blockPower(samples,0),/window/);
    assert.equal(samplePeak(samples),7);
    assert.equal(samplePeak(samples.subarray(0,0)),0);
  }
});

test('block filtering gives the same samples and final state as the streaming filters', () => {
  const input = Float32Array.from({length:9110},(_,i) => Math.sin(i*.21)*.3);
  const filters = () => [biquad('peaking',1100,.82,SR,-4),biquad('highshelf',4100,.71,SR,4)];
  const [first,second] = filters(), stages = filters();
  const stream = x => second(first(x));
  const reference = input.map(stream);
  const fast = cascade(input,stages);
  assert.deepEqual(fast,reference);
  assert.equal(stages[1](stages[0](.1)),stream(.1));
});

// Energy in a band, via a band-pass filter.
function bandRms(buf, freq) {
  const bp = biquad('bandpass', freq, 1.5, SR);
  const out = buf.map((s) => bp(s));
  return rms(out);
}

test('limiter caps peaks without distorting', () => {
  const sr = 44100;
  const sine = (amp) => Float32Array.from({ length: sr }, (_, i) => amp * Math.sin((2 * Math.PI * 370 * i) / sr));
  // Quiet signals pass untouched.
  const quiet = limit(sine(0.5), sr, { ceiling: 0.8 });
  assert.ok(quiet.every((s, i) => Math.abs(s - 0.5 * Math.sin((2 * Math.PI * 370 * i) / sr)) < 1e-6));
  // A 2x overload is held under the ceiling with very low distortion.
  const loud = limit(sine(1.6), sr, { ceiling: 0.8 });
  assert.ok(loud.every((s) => Math.abs(s) <= 0.8 + 1e-6), 'never above the ceiling');
  const seg = loud.subarray(sr * 0.4, sr * 0.6);
  const mag = (f) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < seg.length; i++) {
      re += seg[i] * Math.cos((2 * Math.PI * f * i) / sr);
      im -= seg[i] * Math.sin((2 * Math.PI * f * i) / sr);
    }
    return Math.hypot(re, im);
  };
  let h = 0;
  for (let k = 2; k <= 8; k++) h += mag(370 * k) ** 2;
  // The old tanh master stage measured 13.5% here.
  assert.ok((100 * Math.sqrt(h)) / mag(370) < 1, 'THD under 1%');
});

test('every style renders full-length, deterministic audio', () => {
  for (const style of Object.keys(STYLES)) {
    const a = backingTrack(chords, 4, SR, { tempo: 120, style, seed: 7 });
    const b = backingTrack(chords, 4, SR, { tempo: 120, style, seed: 7 });
    assert.ok(a.length >= 4 * SR, style);
    assert.deepEqual(a, b, `${style} deterministic`);
    assert.ok(rms(a) > 0.05, `${style} has level`);
    assert.ok(Math.max(...a.map(Math.abs)) <= 1, `${style} no clipping`);
  }
});

test('3/4 and 6/8 styles put the kick on each bar line of their meter', () => {
  for (const [style, bar] of [['waltz', 3], ['jig', 3]]) {
    assert.equal(STYLES[style].barBeats, bar);
    assert.ok(STYLES[style].kick.includes(0), style);
    const buf = backingTrack([{ chord: 'C', startTime: 0, endTime: 3 }], 3, SR, { tempo: 120, style, seed: 3 });
    // Loud at each downbeat (0 s and 1.5 s at 120 bpm, 3 beats a bar).
    for (const sec of [0, 1.5]) assert.ok(rms(buf, Math.round(sec * SR), Math.round((sec + 0.05) * SR)) > 0.05, `${style} @${sec}`);
  }
});

test('the mix has kick/bass lows, mids and hat highs, like the references', () => {
  const buf = backingTrack(chords, 4, SR, { tempo: 128, style: 'pop', seed: 1 });
  const low = bandRms(buf, 60);
  const mid = bandRms(buf, 500);
  const high = bandRms(buf, 8000);
  assert.ok(low > mid * 0.5, `lows ${low} vs mids ${mid}`);
  assert.ok(high > 0.002, `hats present ${high}`);
});

test('kick sidechain pumps the music on the beat', () => {
  // Without drums the duck is visible as a level dip right after each beat.
  const buf = backingTrack([{ chord: 'C', startTime: 0, endTime: 4 }], 4, SR, { tempo: 120, style: 'pop', seed: 2 });
  const beat = 0.5 * SR;
  const justAfter = rms(buf, beat + 50, beat + 400);
  assert.ok(justAfter > 0.01);
});

test('the loudness meter weights low and high tones and gates a silent ending', () => {
  const lufs = (x,rate) => 10*Math.log10(measure(x,rate).power) - .691;
  for (const rate of [44100,48000]) {
    const tone = hz => Float32Array.from({length:rate*2},(_,i) => .1*Math.sin(2*Math.PI*hz*i/rate));
    // Independent FFmpeg ebur128 readings for 0.1-peak, single-channel tones.
    for (const [hz,target] of [[100,-24.8],[1000,-23],[6000,-19.7]]) {
      const level = lufs(tone(hz),rate);
      assert.ok(Math.abs(level-target)<.08, rate+' Hz, '+hz+' Hz tone measured '+level+' LUFS');
    }
    const padded = new Float32Array(rate*6);
    padded.set(tone(1000));
    assert.ok(Math.abs(lufs(padded,rate)+23) < .5);
    const silence = new Float32Array(rate);
    assert.equal(measure(silence,rate).power,0);
    assert.ok(master(silence,rate).every(s=>s===0));
  }
});

test('switching the band off preserves the vocal take and its sample positions', () => {
  const song = loadSongs(join(import.meta.dirname, '..', 'songs')).get('textmeback');
  const plan = planRender(song, 'One two', '');
  const vocal = new Float32Array(SAMPLE_RATE);
  const first = Math.floor(SAMPLE_RATE * .4);
  vocal.set([.07, -.1, .1, -.04], first);
  const original = vocal.slice();
  const band = mixPerformance(plan, vocal);
  const soloSong = { ...song, backing:{ ...song.backing, acappella:true } };
  const solo = mixPerformance({ ...plan, song:soloSong }, vocal);
  assert.deepEqual(vocal, original);
  const a = decodeWav(band).samples, b = decodeWav(solo).samples;
  assert.equal(a.length, b.length);
  assert.ok(a.subarray(0, first).some(x => x !== 0));
  assert.equal(b.findIndex(x => x !== 0), first);
  assert.ok(b.subarray(first+4).every(x => x === 0));
});

test('full render hits the reference loudness range', async () => {
  const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));
  const plan = planRender(songs.get('textmeback'), 'pizza pasta I love you', '');
  const cache = new Map();
  const wav = await renderWav(plan,cache);
  assert.equal(cache.size,1);
  assert.ok(wav.equals(await renderWav(plan,cache)),'sidechain and outro gain do not accumulate between auditions');
  const { samples, sampleRate } = decodeWav(wav);
  assert.equal(sampleRate, SAMPLE_RATE);
  const sung = rms(samples, 0, Math.round(plan.score.durationSec * sampleRate));
  const outro = rms(samples, Math.round((plan.score.durationSec + 0.3) * sampleRate), Math.round((plan.totalSec - 0.6) * sampleRate));
  // Loud pop master; calibrated to about -14 LUFS with ebur128 (see render.js).
  assert.ok(sung > 0.12 && sung < 0.32, `sung rms ${sung}`);
  // The outro stays within ~3 dB of the sung part (references: LRA ~2 LU).
  assert.ok(outro / sung > 0.7, `outro ${outro} vs sung ${sung}`);
});
