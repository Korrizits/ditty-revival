import { predictFrames } from './acoustic.js';
import { pulseShape } from './pulse-shape.js';
import { noise } from './dsp.js';
import { isVowel } from './g2p.js';

const linear = db=>10**(.05*db);
const limited = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const unvoiced = new Set(['p','k','t','s','sh','f','th','ch']);
const sonorants = new Set(['m','n','ng','l','r','y','w']);
const voicedStops = new Set(['b','d','g','jh']);

// Time of release as a fraction of the phone, peak level in dB and centre
// frequency in Hz. A stop closes first. An affricate sustains its hiss.
const release = {
  p:[.61,-28,1200], b:[.745,-20.5,1120],
  t:[.68,-26.5,5950], d:[.75,-25,3280],
  k:[.65,-25.5,2520], g:[.74,-24,2640],
  ch:[.53,-24,4750], jh:[.66,-26,3810],
};
const hiss = {s:-28,z:-29,sh:-28,zh:-29,f:-31,th:-32,v:-33,hh:-24,dh:-32};
const focus = {s:7560,z:7520,sh:4040,zh:4030,th:7950,f:7430,dh:4740,v:3540};
// As the mouth opens or closes, the adjacent vowel briefly takes on
// resonances from the consonant. The second formant moves towards here.
const locus = {p:840,b:840,m:980,f:1060,v:1060,t:1800,d:1850,n:1810,g:2110,k:2140,
  l:1270,r:1490,w:780,y:2260};

// Spectral contrast, presence around 3.65 kHz, shelf at 2.2–5.1 kHz,
// short-term variation in each harmonic and breath in voiced sounds.
// All except the contrast are dB adjustments.
const response = {
  pop:   [1.20, .10,5.65,2.16,  .3],
  force: [1.23,1.45,5.48,1.91,-3.45],
  light: [1.30, .05,6.80,2.83, 1.9],
  soul:  [1.27, .40,6.60,1.52,-4.1],
  alto:  [1.25,1.30,5.30,1.73,-4.0],
  tenor: [1.27,4.65,9.25,1.50,-5.1],
  opera: [1.16,3.30,4.30,1.41,-6.6],
  indie: [1.21,4.10,6.90,1.41,-6.5],
  belt:  [1.25,3.50,7.50,1.67,-6.4],
  brass: [1.19,2.40,6.50,1.79,-3.8],
};

function dynamics(y,phone,u,breath) {
  let level = limited(y[0]*9-19,-65,-9);
  let air = limited(y[1]*8-31,-62,-16);
  if (unvoiced.has(phone)) level = Math.min(-34,level-13);
  if (phone==='hh') level = Math.min(-40+17*u,level-5);
  if (phone==='v' || phone==='dh') level = Math.min(level,-35+17*u**2);
  if (phone==='z' || phone==='zh') level = Math.min(level,-25+2*u);
  if (phone==='w') level = Math.min(level,-22.5+7.5*u);
  if (hiss[phone]) {
    const peak = hiss[phone];
    const edge = 5*(2*u-1)**2;
    air = limited(air,peak-edge,peak+3.4-.6*edge);
  }
  if (release[phone]) {
    const [at,peak] = release[phone];
    const affricate = phone==='ch' || phone==='jh';
    const voiced = voicedStops.has(phone);
    const span = affricate ? .39 : voiced ? .115 : u<at ? .12 : .22;
    const burst = Math.exp(-(((u-at)/span)**2));
    level = voiced ? limited(level,-45+4*u,-39+10*u**6) : Math.min(-41,level-7);
    const aspiration = u<at ? 0 : (voiced ? .055 : .48)*Math.exp(-3*(u-at));
    const floor = linear(peak)*(burst+aspiration*(1-burst));
    air = 20*Math.log10(linear(limited(air,-62,peak-22))+floor);
  }
  if (breath) {
    air += Math.min(2.4*breath,Math.max(0,level-air+3));
    level -= breath*1.1;
  }
  if (isVowel(phone)) {
    level = limited(level,-25,-10.5);
    air = Math.min(air+3.55,level-14+breath);
  }
  return [linear(level),linear(air)];
}

function resonance(hz,centre,width) {
  return Math.exp(-.5*(Math.log2(hz/centre)/width)**2);
}

function transition(hz,left,right,attack,decay) {
  const low = 9*resonance(hz,300,.7);
  let change = 0;
  if (attack && left==='b') {
    // Rapidly raise the first resonance on opening the lips for /b/.
    const centre = 450+560*(1-attack);
    change += attack*(22*resonance(hz,centre,.50)+19*resonance(hz,1120,.39)-10*resonance(hz,3300,.63));
  } else if (attack) {
    change += attack*(low*.35+14.5*resonance(hz,locus[left],.30));
  }
  if (decay) change += decay*(low*.65+6*resonance(hz,locus[right],.36));
  return change;
}

function colourNoise(db,hz,phone,lower) {
  if (phone==='b') {
    return -46-.006*Math.max(0,hz-9200)+(lower ? 15 : 10)*resonance(hz,1120,.59)
      +2*resonance(hz,7900,.55);
  }
  if (release[phone]) {
    return .41*db-.59*(47+.004*Math.max(0,hz-9500))+9*resonance(hz,release[phone][2],.64);
  }
  if (focus[phone]) {
    return .74*db-.26*(51+.005*Math.max(0,hz-10800))+8*resonance(hz,focus[phone],.39);
  }
  // Air through an open mouth follows the vowel. Suppress the narrow
  // whistle that makes an /h/ before a front vowel sound like an /s/.
  if (phone==='hh') return db+9*resonance(hz,1810,.85)-10*limited((hz-3600)/2300,0,1);
  return db;
}

// Smooth amplitudes across phone boundaries. Use the same kernel on the
// way in and out, even when a phrase starts on the first sample of a clip.
function smooth(values,width,weights) {
  const out = new Float32Array(values.length);
  const span=(weights.length-1)/2;
  const sum=weights.reduce((a,b)=>a+b,0);
  for (let j=0; j<weights.length; j++) {
    const offset = (j-span)*width;
    const scale = weights[j]/sum;
    const end = Math.min(values.length,values.length-offset);
    for (let i=Math.max(0,-offset); i<end; i++) out[i] += scale*values[i+offset];
  }
  return out;
}

// Energy depends on the widths of the noise bands. Every level below
// uses RMS per 100 Hz, including the low-frequency end of the spectrum.
function widths(bands) {
  return bands.map((hz,i)=>{
    if (!i) return (bands[1]-hz)/100;
    if (i===bands.length-1) return (hz-bands[i-1])/100;
    return (bands[i+1]-bands[i-1])/200;
  });
}

export function spectrum(singer,frequency,segments,voice={},seed=1) {
  const {bands,order,lower} = singer;
  const count = frequency.length;
  const tonal = new Float32Array(order*count);
  const air = new Float32Array(bands.length*count);
  const power = widths(bands);
  const random = noise(seed);
  const movement = new Float32Array(order);
  const [contrast,presence,shelf,variation,airGain] = response[singer.id];
  const aspiration = linear(airGain);
  const airShelf = bands.map(hz=>7.12*limited(Math.log2(hz/2360)*.6,0,1));
  const tilt = (voice.color ?? 0)+(voice.tension ?? 0);
  let flutter = 0, brightness = 0;
  predictFrames(singer,frequency,segments,(i,y,segment,u,part)=>{
    const {phone,start,stop} = segment;
    const vowel = isVowel(phone);
    const voicedStop = voicedStops.has(phone);
    let [gain,breath] = dynamics(y,phone,u,voice.air ?? 0);
    if (segment.sound==='rr' || segment.sound==='dx') {
      const taps = segment.sound==='rr' ? 3 : 1;
      gain *= 1-.91*Math.sin(Math.PI*u*taps)**6;
    }
    const prior = segments[part-1], next = segments[part+1];
    const left = prior?.stop===start ? prior.phone : 'sp';
    const right = next?.start===stop ? next.phone : 'sp';
    const attack = vowel && locus[left] ? Math.exp(-(i-start+.5)/6.4) : 0;
    const approach = voicedStops.has(left) ? attack**1.28 : attack;
    const decay = vowel && locus[right] ? Math.exp(-(stop-i-.5)/5.5) : 0;
    flutter = flutter*.845+.855*random();
    brightness = brightness*.90+.555*random();
    if (vowel) {
      if (voicedStops.has(left)) gain *= 1-.25*attack**2;
      gain *= linear(flutter-.9*approach-2.8*decay);
    }
    if (lower) breath *= phone==='b' ? .63 : release[phone] ? .82 : hiss[phone] ? .88 : 1.06;
    if (vowel || sonorants.has(phone)) breath *= aspiration;
    // The airy preset can add breath to an already light timbre. Leave
    // at least 10 dB of headroom for pitch, even on a fading vowel.
    if (vowel) breath = Math.min(breath,.31*gain);
    const base = i*order;
    const band = i*bands.length;
    let weight = 0;
    for (let j=0; j<order; j++) {
      movement[j] = movement[j]*.817+random()*variation;
      const hz = (j+1)*frequency[i];
      let shape = contrast*(y[2+j]*13-26);
      shape += presence*Math.exp(-6*Math.log2(hz/3650)**2);
      shape += shelf*limited(Math.log2(hz/2200)*.83,0,1);
      shape += 1.45*limited(Math.log2(hz/4250),0,1.65);
      shape += tilt*Math.min(2.5,(j-1)*.42);
      shape += brightness*limited(Math.log2(hz/925),0,2);
      if (voicedStop) shape -= Math.min(14,6*j);
      if (approach>.01 || decay>.01) shape += transition(hz,left,right,approach,decay);
      const value = linear(limited(shape+movement[j],-75,3));
      tonal[base+j] = value;
      weight += value*value;
    }
    // A strong formant can mask the fundamental of a sustained vowel.
    if (vowel && tonal[base]**2<weight*.013) {
      weight -= tonal[base]**2;
      tonal[base] = Math.sqrt(weight*.013);
      weight += tonal[base]**2;
    }
    const amplitude = gain*(segment.emphasized ? 1.16 : 1)/Math.sqrt(Math.max(1e-12,weight));
    for (let j=0; j<order; j++) tonal[base+j] *= amplitude;

    weight = 0;
    for (let j=0; j<bands.length; j++) {
      const db = colourNoise(y[2+order+j]*10-59,bands[j],phone,lower);
      const value = linear(limited(db+(vowel ? airShelf[j] : 0),-90,-17));
      air[band+j] = value;
      weight += value*value*power[j];
    }
    const level = breath/Math.sqrt(Math.max(1e-12,weight));
    for (let j=0; j<bands.length; j++) air[band+j] *= level;
  });
  return {
    frequency, bands, seed,
    ...pulseShape(singer,count,segments,seed),
    amplitudes:smooth(tonal,order,[1,4,11,4,1]),
    air:smooth(air,bands.length,[1,7,1]),
  };
}
