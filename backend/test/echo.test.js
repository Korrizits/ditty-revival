import test from 'node:test';
import assert from 'node:assert/strict';
import { beatEcho, vocalChain } from '../src/synth/vocalfx.js';

const rms = x=>Math.sqrt(x.reduce((a,v)=>a+v*v,0)/x.length);

test('the Pop voice controls the nasal peak while keeping its fundamental',()=>{
  const sr = 44100;
  function response(layer,hz) {
    const input = Float32Array.from({length:sr/8},(_,i)=>.035*Math.sin(2*Math.PI*i*hz/sr));
    const out = vocalChain(input,sr,{tone:'classic',voice:{layer},reverbMix:0});
    return rms(out.subarray(2000));
  }
  const relative = hz=>response('pop',hz)/response('tenor',hz);
  assert.ok(relative(415)>.88);
  assert.ok(relative(970)<.74);
  assert.ok(relative(9200)<.88);
});

function taps(frequency,tempo=150,beats=1,sr=44100) {
  const delay = Math.round(sr*60*beats/tempo);
  const samples = new Float32Array(4*delay);
  for (let i=0; i<delay*.7; i++) samples[i] = .35*Math.sin(2*Math.PI*i*frequency/sr);
  const dry = samples.slice(0,delay);
  beatEcho(samples,sr,tempo,beats);
  assert.deepEqual(samples.subarray(0,delay),dry);
  const level = rms(dry);
  return [1,2,3].map(i=>rms(samples.subarray(i*delay,(i+1)*delay))/level);
}

test('filtered delay keeps dry attacks and follows the tempo and sample rate',()=>{
  for (const [bpm,beats,rate] of [[150,1,44100],[90,1,22050],[152,.5,48000],[119,.25,44100]]) {
    const [first,next,last]=taps(1000,bpm,beats,rate);
    assert.ok(first>.26 && first<.32);
    assert.ok(next>.09 && next<.14);
    assert.ok(last>.03 && last<.06);
  }
});

test('echo favours vowel formants over plosives and sibilance',()=>{
  const low=taps(200),body=taps(1000),hiss=taps(6500);
  assert.ok(low[0]<body[0]*.4);
  assert.ok(hiss[0]<body[0]*.1);
  assert.ok(hiss[1]<body[1]*.012);
});

test('absent, invalid or longer-than-take delay leaves the input unchanged',()=>{
  for (const bpm of [undefined,NaN,0,-80,1,Infinity]) {
    const impulse=new Float32Array(200);
    impulse[0]=1;
    const copy=impulse.slice();
    beatEcho(impulse,44100,bpm,1);
    assert.deepEqual(impulse,copy);
  }
});
