import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOP, phoneLengths } from '../src/synth/lead-timing.js';
import { performanceControls, shapeAspiration, shapeDelivery } from '../src/synth/lead-delivery.js';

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

const phrase = {start:65,frames:35,groups:[
  {at:65,phones:['SP','s','t']},
  {at:75,phones:['aa','p','hh'],emphasized:true},
  {at:93,phones:['iy','t']},
  {at:96,phones:['SP']},
]};
const lengths = [6,2,2,11,3,4,1,2,4];
const controls = (id,style='hardtune')=>performanceControls(phrase,lengths,{id},style);

test('a stronger vowel leaves the rest, leading /st/, /p/ release and following /h/ alone',()=>{
  const lead = controls('pop');
  assert.equal(lead.layer,'Power');
  assert.equal(controls('tenor').layer,'clear');
  for (const i of [0,5,6,7,8,9,21,22,23,24,25,26,27,29,30,31,34]) {
    assert.equal(lead.mix[i],0);
    assert.equal(lead.velocity[i],1);
    assert.equal(lead.color[i],0);
    assert.equal(lead.pressure[i],0);
    assert.equal(lead.air[i],0);
  }
  assert.ok(lead.mix[10] < lead.mix[11] && lead.mix[11] < lead.mix[12]);
  assert.ok(lead.mix[19] < lead.mix[18] && lead.mix[20] < lead.mix[19]);
  assert.ok(lead.pressure[15] > lead.pressure[28]);
  assert.equal(lead.mix[28],lead.mix[15],'one-frame vowel still has a center');
});

test('use lighter vowels on sustained lines and preserve specialist voice settings',()=>{
  for (const id of ['pop','tenor','spanish','tenores','rap','lowrap']) {
    const clipped = controls(id);
    const legato = controls(id,'natural');
    assert.ok(legato.mix[15]>0 && legato.mix[15]<clipped.mix[15]);
    assert.ok(legato.velocity[15]<clipped.velocity[15]);
    assert.ok(clipped.mix.every(x=>x>=0 && x<.5));
  }
  const whisper = performanceControls(phrase,lengths,{id:'whisper',air:4,tension:-.7},'natural');
  assert.equal(whisper.layer,undefined);
  assert.ok(whisper.mix.every(x=>x===0));
  assert.ok(whisper.air.every(x=>x===4));
  assert.ok(whisper.pressure[15]>0 && whisper.pressure[21]<0);
});

test('final nasals and unvoiced pickups get time inside their existing groups',()=>{
  const rest = {phones:['SP'],length:16};
  const ending = {phones:['ow','n'],length:35};
  assert.deepEqual(phoneLengths([ending,rest],[31,4,16]),[28,7,16]);
  assert.deepEqual(phoneLengths([ending,{phones:['iy'],length:10}],[31,4,10]),[31,4,10]);
  const pickup = {phones:['SP','p'],length:28};
  assert.deepEqual(phoneLengths([pickup],[22,6]),[20,8]);
  assert.deepEqual(phoneLengths([{phones:['SP','p','l'],length:28}],[22,3,3]),[22,3,3]);
  assert.deepEqual(phoneLengths([{...ending,length:2},rest],[99,1,16]),[1,1,16]);
});

test('English /h/ opens between vowels without a burst in a quiet pickup',()=>{
  const groups = [{phones:['SP','hh']},{phones:['iy','hh']},{phones:['ey','t']}];
  const voice = new Float32Array(33).fill(-18);
  voice.fill(-70,0,11);
  const air = new Float32Array(33).fill(-48);
  shapeAspiration(groups,[6,5,8,6,5,3],voice,air);
  assert.ok(voice.subarray(0,11).every(x=>x===-70));
  assert.ok(air.subarray(0,19).every(x=>x===-48));
  assert.ok(voice[19]>voice[20] && voice[24]>voice[23]);
  assert.ok(voice[22]<-38 && air[22]===-38);
  assert.ok(voice.subarray(25).every(x=>x===-18));
  assert.ok(air.subarray(25).every(x=>x===-48));
});

test('open only the last part of a single /p/ pickup, preserving clusters and codas',()=>{
  const groups = [{phones:['SP','p']},{phones:['ih','p']},{phones:['SP','p','l']},{phones:['ae','hh']}];
  const voice = new Float32Array(43).fill(-22);
  const air = new Float32Array(43).fill(-62);
  shapeAspiration(groups,[5,8,6,5,2,6,4,5,2],voice,air);
  assert.ok(air.subarray(0,9).every(x=>x===-62));
  assert.ok(air[9]>-62 && air[9]<-40 && air[10]===-40);
  assert.ok(voice[12]<-38);
  assert.ok(voice.subarray(13).every(x=>x===-22));
  assert.ok(air.subarray(13).every(x=>x===-62));
});
