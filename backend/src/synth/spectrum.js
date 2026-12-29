import { predictFrames } from './acoustic.js';
import { pulseShape } from './pulse-shape.js';
import { noise } from './dsp.js';
import { isVowel } from './g2p.js';

const linear = db=>10**(.05*db);
const limited = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const unvoiced = new Set(['p','k','t','s','sh','f','th','ch']);
const nasals = new Set(['m','n','ng']);
const sonorants = new Set([...nasals,'l','r','y','w']);
const voicedStops = new Set(['b','d','g','jh']);

// Time of release as a fraction of the phone, peak level in dB and centre
// frequency in Hz. A stop closes first. An affricate sustains its hiss.
const release = {
  p:[.61,-28,1200], b:[.696,-26.1,1120],
  t:[.68,-26.5,5950], d:[.72,-23.9,3280],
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
  force: [1.23,1.45,5.48,1.91,-3.45],
  pop:   [1.20, .10,4.05,2.16,  .3],
  light: [1.30, .05,6.80,2.83, 1.9],
  soul:  [1.27, .40,6.60,1.52,-4.1],
  alto:  [1.25,1.30,5.30,1.73,-4.0],
  tenor: [1.27,4.65,9.25,1.50,-5.1],
  opera: [1.16,3.30,4.30,1.41,-6.6],
  indie: [1.21,4.10,6.90,1.41,-6.5],
  belt:  [1.25,3.50,7.50,1.67,-6.4],
  brass: [1.19,2.40,6.50,1.79,-3.8],
};

function dynamics(y,phone,u,breath,lower) {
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
    if (phone==='hh') air += 3.3*(u-.46);
    else if (phone==='f' || phone==='v' || phone==='th') air += 5.7*(u-.47);
    else air += .28-5.6*(2*u-1)**2;
  }
  if (release[phone]) {
    const [at,peak] = release[phone];
    const affricate = phone==='ch' || phone==='jh';
    const voiced = voicedStops.has(phone);
    const span = affricate ? .39 : voiced ? (u<at ? .11 : .18) : (u<at ? .12 : .22);
    const burst = Math.exp(-(((u-at)/span)**2));
    level = voiced ? limited(level,-45+4*u,-39+10*u**6) : Math.min(-41,level-7);
    const aspiration = u<at ? 0 : (voiced ? .055 : .48)*Math.exp(-3*(u-at));
    const floor = linear(peak)*(burst+aspiration*(1-burst));
    air = 20*Math.log10(linear(limited(air,-62,peak-22))+floor);
  }
  if (nasals.has(phone)) {
    level += lower ? .28-3.71*(2*u-1)**2 : -.64-4.84*(2*u-1)**2;
  } else if (phone==='w') level += lower ? 1.1+.85*u : 1.14+1.56*u;
  else if (phone==='y' || phone==='r' || phone==='l') level -= .5+1.38*(2*u-1)**2;
  else if (phone==='b') level += lower ? 3.8 : 4.1;
  else if (phone==='d' || phone==='g') level += lower ? 4.8 : 7.5;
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

function transition(hz,left,right,attack,decay,lower) {
  const low = 9*resonance(hz,300,.7);
  let change = 0;
  // The high voices release into upper harmonics much faster than the
  // lower ones. Too much bass here obscures the following vowel.
  if (attack && left==='b') {
    const opening = attack*attack;
    change += opening*(lower ? 9.2*resonance(hz,440,.62)+8.1*resonance(hz,1160,.42) :
      -4.1*resonance(hz,750,.61)+4.31*resonance(hz,1750,.45));
  } else if (attack && left==='w') {
    change += attack*(5*resonance(hz,1140+790*(1-attack),.39)+2*resonance(hz,2700,.76));
  } else if (attack) {
    change += attack*(low*.35+14.5*resonance(hz,locus[left],.30));
  }
  if (decay) change += decay*(low*.65+6*resonance(hz,locus[right],.36));
  return change;
}

function colourNoise(db,hz,phone,lower) {
  if (phone==='b') {
    return -45-.005*Math.max(0,hz-11100)+(lower ? 14 : 8.4)*resonance(hz,1320,.49)
      +(lower ? -3 : 1.85)*resonance(hz,8650,.55);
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

// Transfer part of the vowel's harmonic distribution into a neighbouring
// nasal or glide. /w/ opens earlier than /m/. Interpolate squared amplitudes
// after matching energy, so the consonant keeps its own loudness.
const joinWeights = {
  m:[.14,.47], n:[.29,.44], ng:[.32,.44], l:[.27,.38],
  w:[.07,.97], y:[.12,.66], r:[.30,.43],
};

function energy(tones,start,order) {
  let sum = 0;
  for (let k=start; k<start+order; k++) sum += tones[k]**2;
  return sum;
}

function joinVowels(tones,order,segments) {
  for (const [j,{start,stop,phone}] of segments.entries()) {
    const weights = joinWeights[phone];
    if (!weights) continue;
    for (let side=0; side<2; side++) {
      const next = segments[side ? j+1 : j-1];
      if (!next || !isVowel(next.phone)) continue;
      if (side ? next.start!==stop : next.stop!==start) continue;
      const sample = side ? Math.min(next.stop-1,stop+2) : Math.max(next.start,start-3);
      const source = sample*order;
      const power = energy(tones,source,order);
      if (power<1e-10) continue;
      const span = Math.min(Math.ceil((stop-start)*.61),side && phone==='w' ? 15 : 10);
      for (let i=0; i<span; i++) {
        const base = (side ? stop-1-i : start+i)*order;
        const weight = weights[side]*(1-(i+.5)/span)**1.75;
        const amount = weight*energy(tones,base,order)/power;
        for (let k=0; k<order; k++) {
          tones[base+k] = Math.sqrt(tones[base+k]**2*(1-weight)+tones[source+k]**2*amount);
        }
      }
    }
  }
}

// Move the resonances as the lips unround, the nose closes or the tongue
// pulls away. The vowel on the other side has its own attack and pitch.
function sonorantShape(phone,hz,u,lower) {
  if (phone==='w') {
    return -7.8*limited(Math.log2(hz/1040),0,1)*(1-u)**.7
      +10.5*resonance(hz,640+1020*u**3,.36);
  }
  if (nasals.has(phone)) {
    return 4.1*resonance(hz,320,.72)*(lower ? 1 : -.2)
      +(11*u**5+7*(1-u)**5)*limited(Math.log2(hz/730),0,1);
  }
  if (phone==='r') return 6.7*resonance(hz,lower ? 1490 : 1810,.29)*Math.sin(Math.PI*u);
  if (phone==='l') return 5*resonance(hz,900+850*u,.43);
  return 0;
}

// In dB. A note loses more pressure before a closure than it does on
// the way into a liquid. A long note keeps a level middle section.
function vowelEdges(left,right,elapsed,remaining,u) {
  const closing = release[right] ? 4.1 : hiss[right] || right==='sp' || right==='gs' ? 3.85 : 1.4;
  const opening = sonorants.has(left) ? .28 : voicedStops.has(left) ? .92 : 2.12;
  const attack = Math.max(Math.exp(-elapsed/4.5),(1-u)**7);
  const decay = Math.max(Math.exp(-remaining/6),u**6);
  return closing*decay+opening*attack;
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
    const sonorant = sonorants.has(phone);
    const voicedStop = voicedStops.has(phone);
    let [gain,breath] = dynamics(y,phone,u,voice.air ?? 0,lower);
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
    if (voicedStop) {
      const turbulence = Math.exp(-(((u-.63)/.32)**2));
      breath += (lower ? .009 : .013)*(phone==='b' ? 1 : .61)*turbulence;
    }
    if (vowel) {
      if (voicedStops.has(left)) gain *= left==='b' || left==='d' ? 1+.32*attack : 1-.116*attack**2;
      const pressure = vowelEdges(left,right,i-start,stop-i-1,u);
      gain *= linear(1.22*flutter-.77*approach-1.96*decay-pressure);
    }
    if (lower) breath *= phone==='b' ? .66 : release[phone] ? .74 : hiss[phone] ? .88 : 1.06;
    else if (release[phone]) breath *= phone==='d' || phone==='g' ? 1.12 : phone==='b' ? .92 : 1;
    if (vowel || sonorant) breath *= aspiration;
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
      if (vowel) {
        shape += (lower ? 3.91 : .22)*resonance(hz,2370,.23)
          -(lower ? .76 : 2.14)*resonance(hz,3820,.32);
      }
      if (sonorant) shape += sonorantShape(phone,hz,u,lower);
      if (vowel && lower) shape += 2.03*resonance(hz,1290,.51);
      shape += tilt*Math.min(2.5,(j-1)*.42);
      shape += brightness*limited(Math.log2(hz/925),0,2);
      if (vowel && lower) shape += 3.85*limited(Math.log2(hz/3900)*.82,0,1);
      if (voicedStop) shape -= Math.min(lower ? 8 : 5,(lower ? 4 : 2.8)*j);
      if (approach>.01 || decay>.01) shape += transition(hz,left,right,approach,decay,lower);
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
  joinVowels(tonal,order,segments);
  return {
    frequency, bands, seed,
    ...pulseShape(singer,count,segments,seed),
    amplitudes:smooth(tonal,order,[1,4,11,4,1]),
    air:smooth(air,bands.length,[1,7,1]),
  };
}
