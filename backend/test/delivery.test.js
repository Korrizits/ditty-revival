import { test } from 'node:test';
import assert from 'node:assert/strict';
import ensemble from '../assets/classic/ensemble.json' with { type:'json' };
import { compileSingers } from '../src/synth/acoustic.js';
import { spectrum } from '../src/synth/spectrum.js';
import { releaseStops } from '../src/synth/stops.js';
import { sampleAt } from '../src/synth/pulse.js';
import { articulate, pitchFrames, singClassic } from '../src/synth/classic.js';
import { leadPhrases } from '../src/synth/lead-timing.js';

const singers = compileSingers(ensemble);
const energy = seq=>seq.reduce((a,v)=>a+v*v,0);

function sound(layer,phone='aa',overrides={},emphasized=false,frequency=294) {
  const singer = singers[layer];
  const f0 = new Float32Array(150).fill(frequency);
  const segments = [
    {phone:'sp',start:0,stop:25},
    {phone:'s',start:25,stop:38},
    {phone:'t',start:38,stop:54},
    {phone,start:54,stop:114,emphasized},
    {phone:'p',start:114,stop:130},
    {phone:'sp',start:130,stop:150},
  ];
  const {amplitudes,air} = spectrum(singer,f0,segments,{layer,...overrides});
  return {
    tone:(a,b)=>amplitudes.subarray(a*singer.order,b*singer.order),
    noise:(a,b)=>air.subarray(a*singer.bands.length,b*singer.bands.length),
    // Noise magnitudes are per 100 Hz. A wide upper band contains more
    // energy than a low band of the same magnitude.
    noisePower(a,b,minimumHz=0) {
      const bands=singer.bands;
      return this.noise(a,b).reduce((sum,value,i)=>{
        const j=i%bands.length;
        if (bands[j]<minimumHz) return sum;
        const width=j===0 ? bands[1]-bands[0] : j===bands.length-1 ?
          bands[j]-bands[j-1] : (bands[j+1]-bands[j-1])/2;
        return sum+value*value*width/100;
      },0);
    },
  };
}

test('Indie softens vowel harmonics five through eight and fades the correction by 400 Hz',()=>{
  // Relative to the fundamental in the steady portion of /aa/, in dB.
  for (const [hz,expected] of [
    [330,[-.55,-12.58,-13.80,-2.43]],
    [380,[-10.47,-15.80,-6.67,-22.16]],
    [420,[-15,-11.51,-24.20,-15.44]],
  ]) {
    const frame = sound('indie','aa',{},false,hz).tone(80,81);
    expected.forEach((db,i)=>{
      const actual = 20*Math.log10(frame[i+4]/frame[0]);
      assert.ok(Math.abs(actual-db)<.05, `${hz} Hz, harmonic ${i+5} measured ${actual} dB`);
    });
  }
});

test('all ten voices keep the rest silent and articulate the initial /st/ and final /p/',()=>{
  for (const layer in singers) {
    const take=sound(layer);
    for (const [a,b] of [[0,19],[136,150]]) {
      assert.equal(energy(take.tone(a,b)),0);
      assert.equal(energy(take.noise(a,b)),0);
    }
    assert.ok(energy(take.noise(27,36))>1e-7);
    assert.ok(energy(take.noise(47,52))>energy(take.noise(40,45)));
    assert.ok(energy(take.noise(124,130))>energy(take.noise(116,122)));
    assert.ok(energy(take.tone(71,101))>.01);
  }
});

test('an emphatic word strengthens its vowel without boosting adjacent releases',()=>{
  for (const layer in singers) {
    const a=sound(layer), b=sound(layer,'aa',{},true);
    for (const [start,stop] of [[0,50],[118,150]]) {
      assert.deepEqual(a.tone(start,stop),b.tone(start,stop));
      assert.deepEqual(a.noise(start,stop),b.noise(start,stop));
    }
    assert.ok(energy(b.tone(64,102))>energy(a.tone(64,102))*1.25);
  }
});

test('an airy vowel preserves its pitch, and /h/ and /s/ have their own noise levels',()=>{
  for (const layer in singers) {
    const ratio=x=>x.noisePower(65,101)/energy(x.tone(65,101));
    const soft=sound(layer,'iy',{air:4});
    assert.ok(ratio(soft)>ratio(sound(layer,'iy')));
    assert.ok(ratio(soft)<.15);
    const hiss=sound(layer,'s'),breath=sound(layer,'hh');
    assert.ok(hiss.noisePower(65,101,5500)>2*breath.noisePower(65,101,5500),layer);
  }
});

test('a breath takes the colour of the next vowel only when they touch',()=>{
  for (const singer of [singers.pop,singers.tenor]) {
    const {order,bands,reference}=singer;
    const pitch = new Float32Array(96).fill(reference);
    const onset = (vowel,start)=>spectrum(singer,pitch,[
      {phone:'hh',start:7,stop:22},
      {phone:vowel,start,stop:96},
    ]);
    const air = take=>take.air.subarray(9*bands.length,19*bands.length);
    const hay = onset('ey',22), who = onset('uw',22);
    assert.notDeepEqual(air(hay),air(who));
    assert.ok(energy(air(hay))>0);
    assert.ok(energy(hay.amplitudes.subarray(16*order,20*order))>0);
    const gap = onset('ey',46);
    assert.deepEqual(air(gap),air(onset('uw',46)));
    assert.equal(energy(gap.air.subarray(25*bands.length,43*bands.length)),0);
    assert.equal(energy(gap.amplitudes.subarray(25*order,43*order)),0);
  }
});

test('registers use different spectra on the same fundamental and the same phoneme',()=>{
  for (const ph of ['aa','iy','ah','ow']) {
    const a=sound('pop',ph).tone(87,88), b=sound('tenor',ph).tone(87,88);
    const n=Math.min(a.length,b.length);
    const dot=a.subarray(0,n).reduce((v,x,k)=>v+x*b[k],0);
    const cosine=dot/Math.sqrt(energy(a)*energy(b));
    assert.ok(cosine<.99,ph+' '+cosine);
  }
});

test('Pop rounds /w/ before opening into the vowel in went',()=>{
  const singer = singers.pop;
  const {order,reference} = singer;
  const f0 = new Float32Array(145).fill(reference);
  function centre(phone,frame) {
    const {amplitudes} = spectrum(singer,f0,[
      {phone:'aa',start:0,stop:54},
      {phone,start:54,stop:76},
      {phone:'eh',start:76,stop:145},
    ]);
    const row = amplitudes.subarray(frame*order,(frame+1)*order);
    return row.reduce((sum,a,i)=>sum+(i+1)*reference*a*a,0)/energy(row);
  }
  // /w/ begins much darker than /l/. Most of the rise happens before
  // the vowel, while /m/ stays closed until much closer to the beat.
  assert.ok(centre('w',62)<.6*centre('l',62));
  assert.ok(centre('w',73)>2*centre('w',62));
  assert.ok(centre('w',73)>1.4*centre('m',73));
});

test('nasals swell and release without carrying a vowel across a gap',()=>{
  for (const singer of [singers.pop,singers.tenor]) {
    const {order,reference} = singer;
    const f0 = new Float32Array(145).fill(reference);
    const start = [{phone:'aa',start:0,stop:54},{phone:'m',start:54,stop:76}];
    const take = (phone,at)=>spectrum(singer,f0,[...start,{phone,start:at,stop:145}]).amplitudes;
    const power = (row,i)=>energy(row.subarray(i*order,(i+1)*order));
    const joined = take('eh',76);
    assert.ok(power(joined,62)>1.5*power(joined,56));
    assert.ok(power(joined,62)>1.5*power(joined,73));
    // A final /m/ can start fading earlier than the one between vowels.
    const a = take('eh',89), b = take('uw',89);
    assert.ok(power(a,62)>1.5*power(a,73));
    assert.equal(power(a,83),0);
    assert.deepEqual(a.subarray(0,83*order),b.subarray(0,83*order));
    assert.ok(power(a,110)>power(a,143));
  }
});

test('voiced and aspirated stop attacks end at the vowel boundary and repeat deterministically',()=>{
  function render(phone,frames,next='aa',lower=false) {
    const samples = new Float32Array(sampleAt(frames+10));
    const segments = [{start:5,stop:5+frames,phone},{start:5+frames,stop:10+frames,phone:next}];
    releaseStops(samples,segments,895,lower);
    return samples;
  }
  for (const phone of ['b','d','g','p','k','t']) {
    for (const frames of [1,4,12,18]) {
      const take = render(phone,frames);
      assert.ok(take.every(Number.isFinite));
      assert.equal(energy(take.subarray(0,sampleAt(5))),0);
      assert.equal(energy(take.subarray(sampleAt(5+frames))),0);
      assert.ok(energy(take)>0);
      assert.deepEqual(take,render(phone,frames));
      assert.ok(energy(render(phone,frames,'aa',true))<energy(take));
      assert.ok(energy(render(phone,frames,'sp'))<energy(take)*.4);
    }
  }
  assert.notDeepEqual(render('b',12),render('g',12));
  const twice = render('b',12,'b');
  assert.equal(energy(twice.subarray(0,sampleAt(17))),0);
  assert.ok(energy(twice.subarray(sampleAt(17)))>0);
  assert.equal(energy(render('m',12)),0);
});

test('lower voices open /b/ below /d/ and pass air through /k/ before voicing',()=>{
  for (const singer of Object.values(singers).filter(s=>s.lower)) {
    const {reference,order,bands,id} = singer;
    const f0 = new Float32Array(120).fill(reference);
    const take = (phone,next)=>spectrum(singer,f0,[
      {phone:'sp',start:0,stop:25},
      {phone,start:25,stop:42},
      {phone:next,start:42,stop:120},
    ]);
    // First 20 ms of /ae/ in "bad" and "dad".
    const centre = phone=>{
      const {amplitudes} = take(phone,'ae');
      const first = amplitudes.subarray(42*order,46*order);
      return first.reduce((n,x,i)=>n+x*x*(i%order+1),0)/energy(first);
    };
    assert.ok(centre('b')<.92*centre('d'),id);
    // The aspiration in "key" overlaps the start of the vowel. A
    // voiced /g/ opens directly into the same sung pitch.
    const k = take('k','iy'), g = take('g','iy');
    const start = (x,width)=>energy(x.subarray(41*width,46*width));
    assert.ok(start(k.air,bands.length)>4*start(g.air,bands.length),id);
    assert.ok(start(k.amplitudes,order)<.7*start(g.amplitudes,order),id);
  }
});

test('a held final nasal and a tightly packed pickup share a fixed time budget',()=>{
  const notes=[
    {word:'sing',wordIndex:0,midi:66,startSec:.1,durationSec:.18},
    {word:'sing',wordIndex:0,midi:69,startSec:.28,durationSec:.48,hold:true},
    {word:'spring',wordIndex:1,midi:65,startSec:.76,durationSec:.19},
  ];
  const [phrase]=leadPhrases({notes,style:'natural'});
  const phones=articulate(phrase,'natural');
  const spoken=phones.filter(p=>p.phone!=='sp');
  assert.deepEqual(spoken.map(p=>p.phone),['s','ih','ng','s','p','r','ih','ng']);
  assert.ok(spoken.every(p=>p.stop>p.start));
  assert.ok(spoken[1].stop-spoken[1].start>60);
  assert.equal(phones.at(-1).stop,pitchFrames(phrase).length);
});

test('rap clips a long vowel, preserves the pickup and leaves the next note in place',()=>{
  const notes=['sun','moon'].map((word,i)=>({word,wordIndex:i,midi:59,startSec:.24+i,durationSec:.75}));
  const score={notes,durationSec:2.1,voice:{bank:'classic',layer:'tenor',shift:-10}};
  const natural=singClassic({...score,style:'natural'}), rap=singClassic({...score,style:'rap'});
  const area=(x,a,b)=>energy(x.subarray(Math.round(44100*a),Math.round(44100*b)));
  assert.ok(area(rap,.16,.24)>0);
  assert.ok(area(natural,.6,.82)>0);
  assert.equal(area(rap,.6,.82),0);
  assert.ok(area(rap,1.26,1.39)>0);
});

test('Tenor colours sustained /ay/ without moving its edges or changing breath and short notes',()=>{
  const singer=singers.tenor;
  const frequency=new Float32Array(150).fill(220);
  const segments=[
    {phone:'ay',start:0,stop:80},
    {phone:'ay',start:80,stop:105},
    {phone:'aa',start:105,stop:150},
  ];
  const take=id=>spectrum(singer,frequency,segments,{id,layer:'tenor'});
  const original=take('tenores');
  const fitted=take('tenor');
  assert.deepEqual(fitted.air,original.air);
  assert.deepEqual(fitted.frequency,new Float32Array(150).fill(220));
  const {order}=singer;
  assert.deepEqual(fitted.amplitudes.slice(0,order),original.amplitudes.slice(0,order));
  assert.deepEqual(fitted.amplitudes.slice(79*order),original.amplitudes.slice(79*order));
  let changed=0;
  for(let i=order;i<79*order;i++){
    const a=original.amplitudes[i], b=fitted.amplitudes[i];
    if(a===0) assert.equal(b,0);
    else {
      const db=Math.abs(20*Math.log10(b/a));
      assert.ok(db<=1.501);
      if(db>.1) changed++;
    }
  }
  assert.ok(changed>100,'sustained vowel should have a changing harmonic envelope');
  for(const id of ['spooky','bass']) assert.deepEqual(take(id).amplitudes,original.amplitudes);
});

test('held vowels release into a final English r only before a pause in calibrated voices',()=>{
  for (const id of ['indie','opera','force','alto','tenor','light','soul','pop']) {
    const singer = singers[id];
    function tail(gap,sound='r',length=68,rest=false) {
      const pitch = new Float32Array(150).fill(singer.reference);
      const segments = [
        {phone:'ao',start:0,stop:length-16},
        {phone:'r',sound,start:length-16,stop:length},
        ...(rest ? [{phone:'sp',sound:'SP',start:length,stop:length+gap}] : []),
        {phone:'iy',start:length+gap,stop:145},
      ];
      const a = spectrum(singer,pitch,segments).amplitudes;
      return a.subarray(0,length*singer.order);
    }
    const short = tail(6), held = tail(25);
    assert.deepEqual(tail(25,'r',68,true),held);
    assert.deepEqual(tail(6,'r',68,true),short);
    if (['indie','opera','force','alto'].includes(id)) {
      const at = 56*singer.order;
      assert.ok(energy(held.subarray(at))<.55*energy(short.subarray(at)),id);
      assert.deepEqual(held.subarray(0,20*singer.order),short.subarray(0,20*singer.order));
    } else assert.deepEqual(held,short);
    for (const sound of ['rr','dx']) assert.deepEqual(tail(25,sound),tail(6,sound));
    assert.deepEqual(tail(25,'r',32),tail(6,'r',32));
  }
});
