import test from 'node:test';
import assert from 'node:assert/strict';
import { modulatePitch } from '../src/synth/modulation.js';
import { FRAME_RATE } from '../src/synth/pulse.js';
import { pitchContour } from '../src/synth/phrasing.js';

const length = 2*FRAME_RATE;
const vowel = [{phone:'ow',start:0,stop:length}];
const opera = {layer:'tenor',expression:'opera'};

function contour(voice,style='natural',seed=864) {
  const f = new Float32Array(length).fill(260);
  modulatePitch(f,vowel,voice,style,seed);
  return f;
}

test('held opera vowels have about eleven cycles of vibrato over two seconds',()=>{
  const f = contour(opera);
  const cents = f.map(hz=>1200*Math.log2(hz/260));
  const crossings = cents.filter((p,i)=>p>0 && cents[i-1]<=0).length;
  assert.ok(crossings>=10 && crossings<=13, crossings);
  const rms = Math.sqrt(cents.reduce((n,c)=>n+c*c,0)/length);
  assert.ok(rms>45 && rms<65,rms);
  for (const voice of [{layer:'pop'}, {layer:'light'}, {layer:'tenor'}]) {
    const stable = contour(voice);
    assert.ok(stable.every(hz=>Math.abs(1200*Math.log2(hz/260))<(voice.layer==='tenor' ? 41 : 33)));
    assert.ok(stable.some(hz=>hz!==260));
  }
});

test('the alto moves more than light pop but less than opera on the same vowel',()=>{
  function width(layer) {
    const cents = contour({layer}).map(hz=>1200*Math.log2(hz/260));
    return Math.sqrt(cents.reduce((sum,c)=>sum+c*c,0)/length);
  }
  const light=width('light'), tenor=width('tenor'), alto=width('alto');
  assert.ok(light>2 && light<6,light);
  assert.ok(tenor>8 && tenor<16,tenor);
  assert.ok(alto>19 && alto<34,alto);
  assert.ok(width('opera')>alto*1.7);
});

test('one continuous cycle can span several notes without doubling the vibrato',()=>{
  const notes = [{midi:60,startSec:0,endSec:1},{midi:64,startSec:1,endSec:2}];
  const lead = pitchContour(notes,'natural',0,'opera');
  // Sample after the approach and the overshoot at the note change have settled.
  for (const t of [.4,.55,.85,1.4,1.53,1.8]) {
    assert.ok(Math.abs(lead.pitchAt(t)-(t<1 ? 60 : 64))<.001);
  }
  const f = Float32Array.from({length},(_,i)=>i<FRAME_RATE ? 260 : 329);
  modulatePitch(f,vowel,opera,'natural',864);
  const held = contour(opera);
  for (let i=0;i<f.length;i++) {
    assert.ok(Math.abs(f[i]/(i<FRAME_RATE ? 260 : 329)-held[i]/260)<1e-6);
  }
  assert.deepEqual(held,contour(opera));
  assert.notDeepEqual(held,contour(opera,'natural',372));
});

test('hard tune and rap keep their chosen contours exactly',()=>{
  for (const style of ['hardtune','rap']) assert.ok(contour(opera,style).every(hz=>hz===260));
});
