import test from 'node:test';
import assert from 'node:assert/strict';
import { hall } from '../src/synth/hall.js';
import { beatEcho, vocalChain } from '../src/synth/vocalfx.js';

const rms = x=>Math.sqrt(x.reduce((a,v)=>a+v*v,0)/x.length);

test('Pop, Tenor and Alto tame different nasal peaks without losing the fundamental',()=>{
  const sr = 44100;
  function response(layer,hz) {
    const input = Float32Array.from({length:sr/8},(_,i)=>.035*Math.sin(2*Math.PI*i*hz/sr));
    const out = vocalChain(input,sr,{tone:'classic',voice:{layer},reverbMix:0});
    return rms(out.subarray(2000));
  }
  // Use the stock Classic response as the reference. Neither singer's
  // EQ should depend on how bright the other one happens to be.
  const ratio = (layer,hz)=>response(layer,hz)/response(undefined,hz);
  assert.ok(ratio('pop',415)>.88);
  assert.ok(ratio('pop',970)<.74);
  assert.ok(ratio('pop',9200)<.88);
  assert.ok(ratio('tenor',415)>.9);
  assert.ok(ratio('tenor',1135)<.82);
  assert.ok(ratio('tenor',2630)>1.02);
  assert.ok(ratio('alto',340)>.95);
  assert.ok(ratio('alto',1830)<.86);
  assert.ok(ratio('alto',3600)>1.06);
  assert.ok(ratio('alto',8600)<.84);
});

test('the long vocal return is diffuse, damped and ends at the video boundary',()=>{
  for (const rate of [22050,44100,48000]) {
    const dry = Float32Array.of(1);
    const result = hall(dry,rate,.373,rate*2);
    const at = sec=>Math.round(sec*rate);
    const block = sec=>result.subarray(at(sec),at(sec+.1));
    assert.equal(result.length,2*rate);
    assert.equal(result[0],1);
    assert.equal(rms(result.subarray(1,at(.03))),0);
    assert.ok(rms(block(.08))>0);
    assert.ok(block(.45).filter(x=>Math.abs(x)>1e-8).length>at(.095));
    const decay = 20*Math.log10(rms(block(1.25))/rms(block(.25)));
    assert.ok(decay > -25 && decay < -14,String(decay));
    assert.ok(Math.abs(result.at(-1))===0);
    assert.deepEqual(result,hall(dry,rate,.373,rate*2));
    assert.deepEqual(dry,Float32Array.of(1));
  }
});

test('the hall keeps more of a held vowel than high-frequency hiss',()=>{
  const rate = 44100;
  const tail = hz=>{
    const dry = Float32Array.from({length:rate},(_,i)=>.4*Math.sin(2*Math.PI*hz*i/rate));
    return rms(hall(dry,rate,.373,rate*2).subarray(rate*1.25,rate*1.8));
  };
  assert.ok(tail(400)>6*tail(6800));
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

test('Indie keeps a quieter, brighter first repeat without changing the dry attack',()=>{
  for (const sr of [22050,44100,48000]) {
    const delay = Math.round(sr*60/122);
    function repeat(hz) {
      const input = Float32Array.from({length:2*delay},(_,i)=>
        i<delay*.7 ? .2*Math.sin(2*Math.PI*i*hz/sr) : 0);
      const options = {tone:'classic',tempo:122,reverbMix:0};
      const voice = {layer:'indie',send:.30};
      const dry = vocalChain(input,sr,{...options,voice});
      const wet = vocalChain(input,sr,{...options,voice:{...voice,echo:1}});
      assert.deepEqual(wet.subarray(0,delay),dry.subarray(0,delay));
      return rms(wet.subarray(delay))/rms(dry.subarray(0,delay));
    }
    const body = repeat(1000);
    assert.ok(body>.19 && body<.22, String(body));
    assert.ok(repeat(3500)>.45*body);
    assert.ok(repeat(200)<.4*body);
  }
});
