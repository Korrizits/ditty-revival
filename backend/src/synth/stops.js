import { noise } from './dsp.js';
import { isVowel } from './g2p.js';
import { SAMPLE_RATE, sampleAt } from './pulse.js';

// In the high voice a voiced stop often opens in under 2 ms. A 5 ms
// acoustic frame and a 23 ms noise window smear that transient into the
// following vowel. Shape only the closure and release at sample rate.
// Entries give centre frequency, time before the vowel and decay in ms,
// then level and the amount of broadband noise. Air continues for longer
// on /p/, /k/ and /t/ than on their voiced counterparts.
const stops = {
  b:[1370,16,1.21,.184,.72],
  d:[3530,14,2.15,.107,.40],
  g:[2550,20,2.0,.112,.37],
  p:[1420,23,3.85,.108,1.01],
  k:[2290,26,4.12,.108,.96],
  t:[5430,26,4.02,.082,.97],
};

// The tongue releases farther forward before "key" than "car".
const front = new Set(['iy','ih','ey','eh','ae','y']);
const lowerStops = {
  ...stops,
  b:[819,8,1.68,.147,.22],
  k:[1720,32,4.6,.119,.51],
};

export function releaseStops(samples,segments,seed,lower=false) {
  const random = noise(seed);
  const bursts = lower ? lowerStops : stops;
  for (const [i,{phone,start,stop}] of segments.entries()) {
    const settings = bursts[phone];
    if (!settings) continue;
    const next = segments[i+1]?.phone;
    if (next===phone) continue;
    const [hz,lead,decay,level,air] = settings;
    const first = sampleAt(start), end = sampleAt(stop);
    const length = Math.min(Math.round(.43*(end-first)),Math.round(lead*SAMPLE_RATE/1000));
    const onset = end-length;
    const attack = isVowel(next) || next==='r' || next==='l' || next==='w';
    const aspirated = phone==='p' || phone==='k' || phone==='t';
    const center = lower && phone==='k' && front.has(next) ? 2510 : hz;
    const amplitude = level*(attack ? 1 : .51)*(lower ? .63 : .95);
    for (let j=first; j<end; j++) {
      const open = Math.max(0,(j-onset)/length);
      const fade = Math.min(1,(j-first)/390);
      samples[j] *= 1-.278*fade*(1-open**3);
    }
    // A brief pressure impulse excites a damped resonance. The vowels
    // that follow it keep their original clock, envelope and phase.
    const damp = phone==='k' ? (lower ? .945 : .89) : aspirated ? .81 : .953;
    const coefficient = 2*Math.cos(2*Math.PI*center/SAMPLE_RATE)*damp;
    const fall = 1000/(decay*SAMPLE_RATE);
    let previous = 0, older = 0, wide = 0;
    for (let j=0; j<length; j++) {
      const x = random();
      const y = x+(j===0 ? 2.65 : 0)+coefficient*previous-damp**2*older;
      const resonant = (y-older)*.411;
      older = previous;
      previous = y;
      wide = aspirated ? x : .72*x+.28*wide;
      const envelope = Math.min(1,(j+4)/13)*Math.exp(-j*fall)*Math.min(1,(length-j)/32);
      samples[onset+j] += amplitude*envelope*(resonant+wide*air);
    }
  }
}
