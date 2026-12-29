import { predictFrames } from './acoustic.js';
import { noise } from './dsp.js';
import { isVowel } from './g2p.js';

const linear = db=>10**(.05*db);
const limited = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const unvoiced = new Set(['p','k','t','s','sh','f','th','ch']);
// Position in the phone, peak noise in dB and a broad area of emphasis.
// The closure is longer for a velar stop, and dental releases are brighter.
const release = {
  p:[.81,-23,1150], b:[.71,-23,900],
  t:[.66,-22,6500], d:[.78,-22,3500],
  k:[.74,-21,2450], g:[.86,-22,2000],
  ch:[.52,-21,4900], jh:[.74,-22,3750],
};
const hiss = {s:-23,z:-23,sh:-23,zh:-24,f:-28,th:-30,v:-31,hh:-27};

// The model works in decibels. A brief release after a stop can vanish
// when several pronunciations are averaged. Keep the closure quiet, then
// let the surrounding consonant spectrum open up just before the vowel.
function dynamics(y,phone,u,voice) {
  let level = limited(y[0]*9-19,-65,-9);
  let air = limited(y[1]*8-31,-62,-16);
  if (unvoiced.has(phone)) level -= 9;
  if (Object.hasOwn(hiss,phone)) {
    const edge = 5*(2*u-1)**2;
    air = Math.max(air,hiss[phone]-edge);
  }
  if (release[phone]) {
    const [at,peak] = release[phone];
    const span = phone==='ch' || phone==='jh' ? .41 : u<at ? .19 : .26;
    const burst = Math.exp(-(((u-at)/span)**2));
    if (!unvoiced.has(phone)) level = Math.max(level,-36+6*u);
    else level -= (1-burst)*4;
    air = Math.max(air-4*(1-burst),-48+(peak+48)*burst);
  }
  const breath = voice.air ?? 0;
  if (breath) {
    air += Math.min(2.4*breath,Math.max(0,level-air+3));
    level -= breath*1.1;
  }
  // A little aspiration travels with sustained vowels. Leave headroom
  // for the pitch even on the softest delivery, without dulling /s/ or /f/.
  if (isVowel(phone)) air = Math.min(air,level-17+1.25*breath);
  return [linear(level),linear(air)];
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
  const {bands,order} = singer;
  const count = frequency.length;
  const tonal = new Float32Array(order*count);
  const air = new Float32Array(bands.length*count);
  const power = widths(bands);
  const random = noise(seed);
  const movement = new Float32Array(order);
  const lower = voice.layer==='tenor';
  const tension = voice.tension ?? 0;
  const tilt = (voice.color ?? 0)+tension;
  predictFrames(singer,frequency,segments,(i,y,segment,u)=>{
    let [gain,breath] = dynamics(y,segment.phone,u,voice);
    if (segment.sound==='rr' || segment.sound==='dx') {
      const taps = segment.sound==='rr' ? 3 : 1;
      gain *= 1-.91*Math.sin(Math.PI*u*taps)**6;
    }
    if (lower) breath *= .76;
    const base = i*order;
    const band = i*bands.length;
    let weight = 0;
    for (let j=0; j<order; j++) {
      // Preserve differences between adjacent overtones while allowing
      // small, continuous changes of colour within a sustained syllable.
      movement[j] = movement[j]*.84+random()*1.19;
      const db = y[2+j]*13-26;
      const brightness = tilt*Math.min(2.5,(j-1)*.42);
      // Keep the lower vowels concentrated around their dominant partials.
      const hz = (j+1)*frequency[i];
      const shape = lower ? 1.38*db-4*Math.exp(-9*Math.log2(hz/2880)**2) : 1.16*db;
      const value = linear(limited(shape+movement[j]+brightness,-75,3));
      tonal[base+j] = value;
      weight += value*value;
    }
    // A strong formant can mask the fundamental of a sustained vowel.
    if (isVowel(segment.phone) && tonal[base]**2<weight*.019) {
      weight -= tonal[base]**2;
      tonal[base] = Math.sqrt(weight*.019);
      weight += tonal[base]**2;
    }
    const amplitude = gain*(segment.emphasized ? 1.16 : 1)/Math.sqrt(Math.max(1e-12,weight));
    for (let j=0; j<order; j++) tonal[base+j] *= amplitude;

    weight = 0;
    const emphasis = release[segment.phone]?.[2];
    for (let j=0; j<bands.length; j++) {
      const focus = emphasis ? 5.5*Math.exp(-1.35*Math.log2(bands[j]/emphasis)**2) : 0;
      const value = linear(limited(y[2+order+j]*10-59+focus,-90,-21));
      air[band+j] = value;
      weight += value*value*power[j];
    }
    const level = breath/Math.sqrt(Math.max(1e-12,weight));
    for (let j=0; j<bands.length; j++) air[band+j] *= level;
  });
  return {
    frequency, bands, seed,
    amplitudes:smooth(tonal,order,[1,4,11,20,24,20,11,4,1]),
    air:smooth(air,bands.length,[1,4,8,4,1]),
  };
}
