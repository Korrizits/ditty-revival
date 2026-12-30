import test from 'node:test';
import assert from 'node:assert/strict';
import { modulatePitch, operaPacing } from '../src/synth/modulation.js';
import { FRAME_RATE } from '../src/synth/pulse.js';
import { pitchContour } from '../src/synth/phrasing.js';
import { HOP, RATE, leadPhrases } from '../src/synth/lead-timing.js';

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
  function width(layer,expression) {
    const cents = contour({layer,expression}).map(hz=>1200*Math.log2(hz/260));
    return Math.sqrt(cents.reduce((sum,c)=>sum+c*c,0)/length);
  }
  const light=width('light'), tenor=width('tenor'), alto=width('alto');
  assert.ok(light>2 && light<6,light);
  // Measure the steady component separately from the later tail
  // vibrato in pitchContour. The two opera voices use this layer alone.
  assert.ok(tenor>5 && tenor<9,tenor);
  assert.ok(alto>7 && alto<13 && alto>light*1.5,alto);
  const soprano=width('light','soprano');
  assert.ok(soprano>21 && soprano<30,soprano);
  assert.ok(width('opera')>soprano*1.7);
});

test('Soprano holds a continuous six Hz cycle across notes of different pitch',()=>{
  const notes = [{midi:72,startSec:0,endSec:.8},{midi:74,startSec:.8,endSec:2}];
  for (const style of ['natural','hardtune']) {
    const voice={layer:'light',expression:'soprano'};
    const lead=pitchContour(notes,style,0,voice.expression);
    for (const t of [.25,.38,.61,1.12,1.5,1.9]) {
      assert.ok(Math.abs(lead.pitchAt(t)-(t<.8 ? 72 : 74))<.001);
    }
    const f=Float32Array.from({length},(_,i)=>i<FRAME_RATE*.8 ? 523 : 587);
    const pitch=f.slice();
    modulatePitch(f,vowel,voice,style,864);
    const ratio=f.map((hz,i)=>hz/pitch[i]);
    const stable=contour(voice,style);
    assert.ok(ratio.every((r,i)=>Math.abs(r-stable[i]/260)<1e-6));
    const crossings=ratio.filter((p,i)=>p>1 && ratio[i-1]<=1).length;
    if (style==='natural') assert.ok(crossings>=11 && crossings<=14,crossings);
    else assert.deepEqual(f,pitch);
  }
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

test('R&B whole-tone rises ease in early and cross halfway on beat',()=>{
  const at = (layer,delta=2,style='natural',duration=.4)=>pitchContour([
    {startSec:0,endSec:.4,midi:65},
    {startSec:.4,endSec:.4+duration,midi:65+delta},
  ],style,0,'soul',layer).pitchAt;
  const rise = at('soul');
  assert.ok(Math.abs(rise(.4)-66)<1e-8);
  assert.ok(rise(.35)>65.09);
  assert.ok(rise(.45)>66.98);
  for (const [delta,style] of [[-2,'natural'],[1,'natural'],[2,'hardtune']]) {
    for (const t of [.35,.395,.4,.405,.45]) {
      assert.equal(at('soul',delta,style)(t),at('belt',delta,style)(t));
    }
  }
  assert.ok(at('belt')(.35)<65.06);
  const fast = at('soul',2,'natural',.18);
  assert.ok(fast(.35)>65.03);
  assert.ok(Math.abs(fast(.4)-66)<1e-8);
  for (const t of [.37,.39,.4,.43]) {
    assert.equal(at('soul',2,'natural',.12)(t),at('belt',2,'natural',.12)(t));
  }
});

test('the previous pitch settles before a fast connected glide takes over',()=>{
  for (const duration of [.088,.18]) {
    for (const delta of [2,-2]) {
      const notes = [65,65+delta,65].map((midi,i)=>({
        midi,startSec:i*duration,endSec:(i+1)*duration,
      }));
      const {pitchAt} = pitchContour(notes,'natural',0,'soul','belt');
      const handoff = 1.75*duration;
      assert.ok(Math.abs(pitchAt(handoff-1e-7)-pitchAt(handoff+1e-7))<1e-6);
      assert.ok((pitchAt(handoff-.02)-notes[1].midi)*delta>0);
    }
  }
});

test('Opera adjusts the continuous cycle to sung pacing, excluding breaks and sparse evidence',()=>{
  const groups=(frames,count)=>Array.from({length:count},(_,i)=>({
    at:i*frames, length:frames, phones:['ah'],
  }));
  const fast=groups(22,14), slow=groups(70,14);
  const loop=groups=> {
    const f=new Float32Array(length).fill(260);
    modulatePitch(f,vowel,opera,'natural',864,operaPacing([{groups}]));
    const c=f.map(hz=>1200*Math.log2(hz/260));
    return [c.filter((x,i)=>x>0 && c[i-1]<=0).length,Math.hypot(...c)/Math.sqrt(length)];
  };
  const [rapid,narrow]=loop(fast), [broad,wide]=loop(slow);
  assert.ok(rapid>=12 && rapid>broad && wide>narrow*1.6);
  assert.equal(operaPacing([{groups:fast.slice(0,3)}]),undefined);
  const detached=slow.flatMap(g=>[g,{phones:['SP','m'],length:50}]);
  assert.equal(operaPacing([{groups:detached}]),undefined);
  assert.deepEqual(operaPacing([{groups:detached},{groups:fast}]),operaPacing([{groups:fast}]));
  for (const [voice,style] of [[opera,'hardtune'],[opera,'rap'],[{layer:'light',expression:'soprano'},'natural']]) {
    const f=new Float32Array(length).fill(260);
    modulatePitch(f,vowel,voice,style,864,operaPacing([{groups:fast}]));
    assert.deepEqual(f,contour(voice,style));
  }
});

test('Opera pacing counts one vowel across a held note and skips a written rest',()=>{
  const notes=[30,50,70,90,110,158,198,238,278,318].map((at,i)=>({
    word:'ma',wordIndex:i,startSec:at*HOP/RATE,durationSec:(i<5 ? 20 : 40)*HOP/RATE,midi:63,
  }));
  // Divide one of the four longer notes without adding another syllable.
  notes[6].durationSec=20*HOP/RATE;
  notes.splice(7,0,{...notes[6],startSec:218*HOP/RATE,hold:true,midi:65});
  const phrases=leadPhrases({voice:opera,style:'natural',notes});
  const pacing=operaPacing(phrases);
  // Four 20-hop intervals and four 40-hop intervals flank the rest.
  assert.equal(pacing.weight,.6);
  assert.equal(pacing.seconds,30*HOP/RATE);
});
