import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesize, sampleAt, SAMPLE_RATE } from '../src/synth/pulse.js';
import { pulseShape } from '../src/synth/pulse-shape.js';

const frequency = hz => new Float32Array(200).fill(hz);
const rms = x => Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
function component(x,hz) {
  let real=0,imag=0;
  for (let i=0; i<x.length; i++) {
    const phase = 2*Math.PI*hz*i/SAMPLE_RATE;
    real += x[i]*Math.cos(phase);
    imag += x[i]*Math.sin(phase);
  }
  return Math.SQRT2*Math.hypot(real,imag)/x.length;
}

test('frames land on the PCM clock with no cumulative half-sample drift',()=>{
  assert.equal(sampleAt(1),221);
  assert.equal(sampleAt(2),441);
  assert.equal(sampleAt(3200),16*SAMPLE_RATE);
  assert.equal(synthesize({frequency:[]}).length,0);
});

test('independent partials retain their requested levels without new harmonics',()=>{
  const amplitudes = Float32Array.from({length:200*8},(_,i)=>[.13,.08,0,.1,0,0,.05,0][i%8]);
  const x = synthesize({frequency:frequency(413),amplitudes});
  assert.equal(x.length,SAMPLE_RATE);
  for (let n=1; n<=8; n++) {
    assert.ok(Math.abs(component(x,413*n)-amplitudes[n-1])<1e-6);
  }
  assert.ok(component(x,280)<1e-7);
  assert.ok(Math.abs(rms(x)-Math.hypot(.13,.08,.1,.05))<1e-6);
});

test('a glide keeps a single phase accumulator through every frame boundary',()=>{
  const hz = Float32Array.from({length:350},(_,j)=>240+165*Math.sin(.043*j));
  const x = synthesize({frequency:hz,amplitudes:new Float32Array(hz.length).fill(.25)});
  let phase = 0;
  for (let j=0; j<hz.length; j++) {
    const from = sampleAt(j),to=sampleAt(j+1),delta=(hz[j+1]??hz[j])-hz[j];
    for (let i=from; i<to; i++) {
      const expected = .25*Math.SQRT2*Math.cos(phase);
      assert.ok(Math.abs(expected-x[i])<1e-6);
      phase += 2*Math.PI*(hz[j]+delta*(i-from)/(to-from))/SAMPLE_RATE;
    }
  }
});

test('high partials roll away before aliasing, and a closed mouth stays silent',()=>{
  const amplitudes = Float32Array.from({length:200*30},(_,i)=>i%30===29 ? .8 : 0);
  assert.equal(rms(synthesize({frequency:frequency(750),amplitudes})),0);
  assert.equal(rms(synthesize({frequency:frequency(295),amplitudes:amplitudes.fill(0)})),0);
});

test('a pulse offset changes waveform shape while retaining the note and its harmonic levels',()=>{
  const amplitudes = Float32Array.from({length:400},(_,i)=>i%2 ? .1 : .18);
  const input = {frequency:frequency(275),amplitudes};
  const before = synthesize(input);
  const offsets = Float32Array.from(amplitudes,(_,i)=>i%2 ? Math.PI/2 : 0);
  const changed = synthesize({...input,offsets,phaseScale:0});
  assert.ok(Math.abs(changed[0]-.18*Math.SQRT2)<1e-6);
  assert.ok(Math.abs(component(changed,275)-.18)<1e-6);
  assert.ok(Math.abs(component(changed,550)-.1)<1e-6);
  assert.notDeepEqual(changed,before);
  assert.deepEqual(synthesize(input),before);
  assert.throws(()=>synthesize({...input,offsets:offsets.slice(1)}),/pulse shape/);
  assert.throws(()=>synthesize({...input,phaseScale:NaN}),/pulse shape/);
});

test('each singer has a repeatable phase response with smooth transitions into rests',()=>{
  const segments = [
    {phone:'sp',start:0,stop:6}, {phone:'ao',start:6,stop:55},
    {phone:'gs',start:55,stop:60}, {phone:'iy',start:60,stop:83},
  ];
  const render = (id,seed)=>pulseShape({id,order:30},92,segments,seed);
  const take = render('pop',7);
  assert.deepEqual(take,render('pop',7));
  assert.notDeepEqual(take.offsets,render('pop',8).offsets);
  assert.notDeepEqual(take.offsets,render('tenor',7).offsets);
  const frame = i=>take.offsets.slice(i*30,i*30+30);
  assert.deepEqual(frame(0),frame(6));
  assert.deepEqual(frame(55),frame(60));
  assert.deepEqual(frame(83),frame(91));
  assert.notDeepEqual(frame(61),frame(81));
  for (let i=30; i<take.offsets.length; i++) {
    assert.ok(Math.abs(take.offsets[i]-take.offsets[i-30])<.43);
  }
});

test('seeded fricatives respect the requested noise band and energy',()=>{
  const bands = [200,3600,3800,5600,5800,14500];
  const air = Float32Array.from({length:200*bands.length},(_,i)=>[2,3].includes(i%bands.length) ? .01 : 0);
  const render = seed=>synthesize({frequency:frequency(440),bands,air,seed});
  const a = render(814), b = render(815);
  assert.deepEqual(a,render(814));
  assert.notDeepEqual(a,b);
  const level = rms(a);
  // A flat 1,800 Hz band with two 200 Hz linear tapers.
  const expected = .01*Math.sqrt((1800+400/3)/100);
  assert.ok(Math.abs(level/expected-1)<.08,String(level));
  assert.ok(component(a,800)<.00003);
  assert.ok(component(a,9400)<.00003);
  for (let i=0; i<10; i++) {
    const r = rms(a.subarray(i*4410,(i+1)*4410))/expected;
    assert.ok(r>.75 && r<1.26);
  }
});

test('rejects bad pitch values, unsorted bands and incomplete frames',()=>{
  assert.throws(()=>synthesize({frequency:[0,NaN]}),/frequency/);
  assert.throws(()=>synthesize({frequency:[310],bands:[400,200],air:[.1,.1]}),/bands/);
  assert.throws(()=>synthesize({frequency:[310,310],amplitudes:[.1]}),/harmonic/);
  assert.throws(()=>synthesize({frequency:[310,310],bands:[400],air:[.1]}),/noise/);
});

test('Indie varies the second harmonic across syllables without pulling the fundamental',()=>{
  const segments = Array.from({length:32},(_,i)=>({phone:'aa',start:i*50,stop:(i+1)*50}));
  const spread = (id,j)=>{
    const {offsets} = pulseShape({id,order:30},1600,segments,7);
    const phases = segments.map(({stop})=>offsets[30*(stop-1)+j]);
    return Math.max(...phases)-Math.min(...phases);
  };
  assert.ok(spread('indie',1)>4 && spread('indie',1)<5);
  assert.ok(spread('indie',0)<1);
  assert.ok(spread('belt',1)<2);
});
