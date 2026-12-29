import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOP } from '../src/synth/lead-timing.js';
import { shapeDelivery } from '../src/synth/lead-delivery.js';

// Two words with an initial consonant, a coda and a rest. Non-zero input
// throughout makes it possible to see exactly where the gate opened.
function performance(style,first=20) {
  const start = -12;
  const groups = [
    {at:start,phones:['SP','s','t']},
    {at:start+first+7,phones:['aa','p']},
    {at:start+first+21,phones:['SP','w']},
    {at:start+first+49,phones:['iy']},
    {at:start+first+61,phones:['SP']},
  ];
  const lengths = [first,4,3,11,3,20,8,12,18];
  const audio = new Float32Array((first+79)*HOP).fill(1);
  shapeDelivery(audio,{start,groups},lengths,style);
  return audio;
}

test('remove unprompted sounds at both ends without losing pickup consonants or releases',()=>{
  for (const style of ['natural','hardtune','rap']) {
    const x = performance(style);
    assert.ok(x.subarray(0,15*HOP).every(v=>v===0));
    assert.ok(x.subarray(20*HOP,27*HOP).every(v=>v===1));
    assert.ok(x.subarray(38*HOP,41*HOP).every(v=>v===1));
    assert.ok(x.subarray(61*HOP,69*HOP).every(v=>v===1));
    assert.ok(x.subarray(87*HOP).every(v=>v===0));
    assert.ok(x[81*HOP]===1 && x[82*HOP]>.8);
    const short = performance(style,1);
    assert.equal(short[0],0);
    assert.equal(short[HOP-1],1);
    assert.ok(short.subarray(HOP,8*HOP).every(v=>v===1));
  }
});

test('internal breaths keep a natural floor, with a deeper dip for clipped phrases',()=>{
  const n = performance('natural'), h = performance('hardtune'), r = performance('rap');
  assert.ok(n[51*HOP]>.2 && n[51*HOP]<.25);
  assert.ok(h[51*HOP]<.03 && r[51*HOP]===h[51*HOP]);
  for (const x of [n,h,r]) {
    assert.equal(x[41*HOP],1);
    assert.equal(x[61*HOP-1],1);
    for (let i=41*HOP+1;i<61*HOP;i++) assert.ok(Math.abs(x[i]-x[i-1])<.001);
  }
});
