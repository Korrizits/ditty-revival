import { predictFrames } from './acoustic.js';
import { pulseShape } from './pulse-shape.js';
import { noise } from './dsp.js';
import { isVowel } from './g2p.js';

const linear = db=>10**(.05*db);
const limited = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));
// Vowel gains in dB for Indie harmonics 5-8, before energy normalization.
const indieVowel = [-.630,-.993,-.890,-.468];
// Opera gains in dB per pair of harmonics, from the fundamental through H12.
const operaVowel = [.226,.270,-.271,.032,-.547,-1.214];
const softFinalR = new Set(['indie','opera','force','alto']);
const unvoiced = new Set(['p','k','t','s','sh','f','th','ch']);
const nasals = new Set(['m','n','ng']);
const sonorants = new Set([...nasals,'l','r','y','w']);
const aspirated = new Set(['p','k','t']);
const voicedStops = new Set(['b','d','g','jh']);

// Time of release as a fraction of the phone, peak level in dB and centre
// frequency in Hz. A stop closes first. An affricate sustains its hiss.
const release = {
  p:[.65,-29,1160], b:[.7,-27,1120],
  t:[.68,-26.4,5700], d:[.74,-25.2,3330],
  k:[.652,-27,2670], g:[.74,-25.5,2640],
  ch:[.53,-24,4750], jh:[.66,-26,3810],
};
const hiss = {s:-28,z:-29,sh:-27.5,zh:-29,f:-31,th:-32,v:-33,hh:-23.4,dh:-32};
const focus = {s:6830,z:6520,sh:2870,zh:4030,th:7950,f:7430,dh:4740,v:3540};
// As the mouth opens or closes, the adjacent vowel briefly takes on
// resonances from the consonant. The second formant moves towards here.
const locus = {p:840,b:840,m:980,f:1060,v:1060,t:1800,d:1850,n:1810,g:2110,k:1760,
  l:1270,r:1490,w:780,y:2260};

// Spectral contrast, presence around 3.65 kHz, shelf at 2.2–5.1 kHz,
// short-term variation in each harmonic and breath in voiced sounds.
// All except the contrast are dB adjustments.
const response = {
  force: [1.23,1.45,5.48,1.91,-3.45],
  pop:   [1.21, .13,3.95,1.98,-1.97],
  light: [1.29, .05,5.95,2.47,-1.9],
  soul:  [1.27, .40,6.60,1.52,-4.1],
  alto:  [1.255,.43,4.11,1.82,-3.97],
  tenor: [1.27,3.15,6.48,1.50,-6.3],
  opera: [1.22,2.72,4.25,1.51,-6.22],
  indie: [1.25,4.12,6.52,1.59,-5.37],
  belt:  [1.25,3.50,7.50,1.67,-6.4],
  brass: [1.19,2.40,6.50,1.79,-3.8],
};

function dynamics(y,phone,u,breath,lower) {
  let level = limited(y[0]*9-19,-65,-9);
  let air = limited(y[1]*8-31,-62,-16);
  if (unvoiced.has(phone)) level = Math.min(-34,level-13);
  if (phone==='hh') level = Math.min(-41+19*u,level-3);
  if (phone==='v' || phone==='dh') level = Math.min(level,-35+17*u**2);
  if (phone==='z' || phone==='zh') level = Math.min(level,-22.5+2*u);
  if (phone==='w') level = Math.min(level,-22.5+7.5*u);
  if (hiss[phone]) {
    const peak = hiss[phone];
    const edge = 5*(2*u-1)**2;
    air = limited(air,peak-edge,peak+3.4-.6*edge);
    if (phone==='hh') air += (lower ? 13.5 : 8)*(u-1)+1.2;
    else if (phone==='sh') air += (lower ? 4.4 : 5.55)-3.86*(2*u-1)**2;
    else if (phone==='f' && !lower) air += 3.38*(u-.47)+1.77;
    else if (phone==='s' && !lower) air += 1.96-3.56*(2*u-1)**2;
    else if (phone==='f' || phone==='v' || phone==='th') air += 5.7*(u-.47);
    else air += .74-4.6*(2*u-1)**2;
  }
  if (release[phone]) {
    const [at,peak] = release[phone];
    const affricate = phone==='ch' || phone==='jh';
    const voiced = voicedStops.has(phone);
    const span = affricate ? .39 : voiced ? (u<at ? .11 : .18)
      : phone==='t' ? (u<at ? .098 : .21) : (u<at ? .06 : .142);
    const burst = Math.exp(-(((u-at)/span)**2));
    level = voiced ? limited(level,-45+4*u,-39+10*u**6) : Math.min(-41,level-7);
    const aspiration = u<at ? 0 : (voiced ? .055 : .39)*Math.exp(-3*(u-at));
    const floor = linear(peak-(lower ? 1.1 : 0))*(burst+aspiration*(1-burst));
    air = 20*Math.log10(linear(limited(air,-61,peak-17))+floor);
  }
  if (nasals.has(phone)) {
    // Closing both lips gives /m/ a more pronounced swell than /n/.
    if (phone==='m') level += (lower ? .74 : -.58)-5.68*(2*u-1)**2;
    else level += lower ? -.23-1.9*(2*u-1)**2 : -1.2-2.48*(2*u-1)**2;
  } else if (phone==='w') level += lower ? 1.1+.85*u : 1.14+1.56*u;
  else if (phone==='y' || phone==='r' || phone==='l') level -= (lower ? 1.49 : .28)+.68*(2*u-1)**2;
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

// A labial closure pulls the vowel's first two resonances down.
// They approach their vowel values as the lips open.
function labialOpening(hz,elapsed) {
  const position = (elapsed+.5)/10;
  if (position>=1) return 0;
  const amount = (1-position)**1.32;
  const first = resonance(hz,325+434*position,.56);
  const second = resonance(hz,816+985*position,.32);
  const suppression = 19*limited((hz-1280-position*680)/295,0,1);
  return amount*(19.1*first+20.8*second-suppression);
}

function transition(hz,left,right,attack,decay) {
  const low = 9*resonance(hz,300,.7);
  let change = 0;
  // The high voices release into upper harmonics much faster than the
  // lower ones. Too much bass here obscures the following vowel.
  if (attack && left==='b') {
    const opening = attack*attack;
    change += opening*(-4.1*resonance(hz,750,.61)+4.31*resonance(hz,1750,.45));
  } else if (attack && left==='w') {
    change += attack*(5*resonance(hz,1140+790*(1-attack),.39)+2*resonance(hz,2700,.76));
  } else if (attack) {
    change += attack*(low*.35+(left==='k' ? 9.4 : 14.5)*resonance(hz,locus[left],.30));
  }
  if (decay) change += decay*(low*.65+6*resonance(hz,locus[right],.36));
  return change;
}

function colourNoise(db,hz,phone,lower,u,brightness,opening) {
  if (phone==='b') {
    if (lower) return -45-.0038*Math.max(0,hz-1070)+11.3*resonance(hz,720,.5);
    return -45-.005*Math.max(0,hz-11100)+8.4*resonance(hz,1320,.49)
      -4.2*resonance(hz,8640,.57);
  }
  if (aspirated.has(phone)) {
    if (lower && phone==='k') return .43*db-.57*(46+.003*Math.max(0,hz-5400))
      +9.8*resonance(hz,2290,.38)-4.2*limited((hz-3900)/2100,0,1);
    return .18*db-.82*(46+.006*Math.max(0,hz-12900))
      +(lower ? 8.8 : 5.4)*resonance(hz,release[phone][2],.43)
      -(lower ? 7 : 2.35)*limited(Math.log2(hz/6150),0,1.36);
  }
  if (release[phone]) {
    return .41*db-.59*(47+.004*Math.max(0,hz-9500))+10*resonance(hz,release[phone][2],.57)
      -3*limited(Math.log2(hz/4250),0,1.3);
  }
  if (focus[phone]) {
    // Lip rounding leaves /sh/ a lower, broader peak than /s/.
    // Let the centre move slightly between vowels.
    if (phone==='sh') {
      const centre = (lower ? 2540 : focus.sh)+310*Math.sin(Math.PI*u)+210*brightness;
      return .26*db-.74*53+10.8*resonance(hz,centre,.34)+3.1*resonance(hz,5200,.3)
        -1.37*resonance(hz,6980,.37)-7.13*limited((hz-9000)/4500,0,1);
    }
    // In the high voices /f/ has a diffuse hiss below the /s/ band.
    if (!lower && phone==='f') {
      return .74*db-.26*58+3.92*resonance(hz,2430,.82)-1.37*limited((hz-8700)/3750,0,1);
    }
    const sibilant = phone==='s' || phone==='z';
    const movement = .83+.27*Math.sin(3.2*u)+.073*brightness;
    const formant = sibilant ? 8.15*resonance(hz,focus[phone]*movement,.32)
      -5.1*resonance(hz,7270,.38) : 4.7*resonance(hz,focus[phone],.41);
    return .69*db-.31*(51+.005*Math.max(0,hz-10800))+formant
      +(!lower && phone==='s' ? 2.54*resonance(hz,2240,.96) : 0);
  }
  // Air through an open mouth follows the vowel. Suppress the narrow
  // whistle that makes an /h/ before a front vowel sound like an /s/.
  if (phone==='hh') {
    if (!opening) return db+9*resonance(hz,1810,.85)-10*limited((hz-3600)/2300,0,1);
    const body = db+5.1*resonance(hz,1310,.92)-4.7*limited((hz-3600)/2300,0,1);
    return lower ? body : .28*body-.72*(48+.005*Math.max(0,hz-12200))+4.2*resonance(hz,7650,.5);
  }
  return db;
}

// Tenor /ay/ changes colour as the vowel closes. Rows are the opening,
// middle and close, in dB at octave intervals from 400 Hz to 6.4 kHz.
const tenorAy = [
  [-.629,-1.408,.802,1.45,-.272],
  [-.238,1.45,1.45,.516,-1.45],
  [1.45,1.45,.99,-1.116,-1.45],
];

function shapeTenorAy(amplitudes,frequency,order,segments) {
  for (const {phone,start,stop} of segments) {
    if (phone!=='ay' || stop-start<32) continue;
    for (let i=start+1; i<stop-1; i++) {
      // Fade inside the vowel so adjoining consonants retain their attack.
      const fade = Math.min(1,(i-start)/6,(stop-1-i)/6);
      const time = 2*(i-start+.5)/(stop-start);
      const row = Math.floor(time);
      const a = tenorAy[row], b = tenorAy[row+1];
      for (let h=0; h<order; h++) {
        const index = i*order+h;
        if (!amplitudes[index]) continue;
        const octave = limited(Math.log2(Math.max(1,frequency[i]*(h+1))/400),0,4);
        const j = Math.min(3,Math.floor(octave));
        const from = a[j]+(octave-j)*(a[j+1]-a[j]);
        const to = b[j]+(octave-j)*(b[j+1]-b[j]);
        amplitudes[index] *= linear(fade*(from+(time-row)*(to-from)));
      }
    }
  }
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


// The low partials of a vowel persist briefly while the lips or tongue
// close. Keep them under the consonant without moving the next vowel.
// Blend the previous voiced spectrum into the closure. Decay times use
// the 5 ms acoustic clock. Never bridge a rest or borrow a later frame.
const carry = { v:[.92,12], z:[.96,13], zh:[.9,10], f:[.43,4.3], b:[.85,7.5] };
function carryTone(tones, order, segments) {
  for (const [j, {phone,start,stop}] of segments.entries()) {
    const spec = carry[phone];
    const prior = segments[j-1];
    if (!spec || !prior || prior.stop!==start) continue;
    const left = prior.phone;
    if (!isVowel(left) && (phone==='v' || !sonorants.has(left))) continue;
    const source = Math.max(prior.start,start-5)*order;
    if (phone==='b' && !['iy','ih','ey'].includes(left)) continue;
    const time = Math.min(spec[1],(stop-start)*(phone==='v' ? .54 : .82));
    for (let i=start; i<stop && i-start<3*time; i++) {
      const mix = spec[0]*Math.exp(-(i-start+.5)/time);
      const base = i*order;
      for (let k=0; k<order; k++) {
        const carried = tones[source+k]*mix*(k<6 ? 1 : .27);
        tones[base+k] = Math.sqrt(tones[base+k]**2*(1-.39*mix)+carried*carried);
      }
    }
  }
}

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

// Air escaping through an open mouth carries the resonances of the
// following vowel. Build a wide noise envelope around its strongest
// partials. A breath continues into the voiced attack as it fades.
function aspirate(tonal,air,singer,power,frequency,segments) {
  const {bands,order,lower} = singer;
  const size = bands.length;
  const profile = new Float32Array(size);
  for (let i=1; i<segments.length; i++) {
    const {start,stop,phone} = segments[i];
    const prev = segments[i-1];
    if (prev.stop!==start || !isVowel(phone)) continue;
    const velar = lower && prev.phone==='k';
    if (!velar && prev.phone!=='hh') continue;
    const sample = Math.min(stop-1,start+3);
    const f = frequency[sample];
    profile.fill(0);
    for (let j=0; j<order; j++) {
      const hz = (j+1)*f;
      const value = tonal[sample*order+j];
      if (hz>9500 || value<.0001) continue;
      const boost = Math.min(3.6,Math.max(.52,hz/1280));
      const width = Math.max(220,.48*f,hz*.15);
      for (let k=0; k<size; k++) {
        const u = (bands[k]-hz)/width;
        profile[k] += value**1.72*boost*Math.exp(-.5*u*u)/width;
      }
    }
    const energy = profile.reduce((sum,x,k)=>sum+x*power[k],0);
    if (energy<1e-10) continue;
    const tail = Math.min(stop,start+13);
    for (let j=prev.start; j<tail; j++) {
      const rel = j-start;
      const base = j*size;
      const opening = Math.exp(-Math.max(0,rel)/4.6);
      const voiced = rel>=0;
      let original = 0;
      for (let k=0; k<size; k++) original += air[base+k]**2*power[k];
      if (velar) {
        // A shorter puff of unvoiced air bridges the release of /k/
        // and the start of the vowel. Keep it distinct from a voiced /g/.
        const rise = Math.min(1,(j-prev.start)/5,Math.max(0,1+rel/8));
        const flow = rise*Math.exp(-Math.max(0,rel)/4.92);
        const puff = (.066*flow)**2;
        for (let k=0; k<size; k++) {
          air[base+k] = Math.sqrt((.9-.42*flow)*air[base+k]**2+puff*profile[k]/energy);
        }
        continue;
      }
      const pressure = voiced ? (lower ? .054 : .044)**2*opening**2 : original;
      const weight = lower ? .75 : .62+.31*limited(1+rel/6,0,1);
      for (let k=0; k<size; k++) {
        air[base+k] = Math.sqrt(air[base+k]**2*(voiced ? 1 : 1-weight)
          +pressure*weight*profile[k]/energy);
      }
      const u = Math.max(0,1+rel/11);
      const gain = voiced ? 1-.35*opening : 1-.93*u;
      const onset = voiced ? 0 : .49*u**1.45;
      for (let k=0; k<order; k++) {
        tonal[j*order+k] = tonal[j*order+k]*gain+onset*tonal[sample*order+k];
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
    return (lower ? 1.5 : -.53)*resonance(hz,320,.72)+2.35*resonance(hz,1210,.72)
      +(11*u**5+7*(1-u)**5)*limited(Math.log2(hz/730),0,1);
  }
  if (phone==='r') return 6.7*resonance(hz,lower ? 1490 : 1810,.29)*Math.sin(Math.PI*u);
  if (phone==='y') return (lower ? 6.2 : 6.65)*resonance(hz,2170,.38)-2.4*resonance(hz,800,.45);
  if (phone==='l') return 5*resonance(hz,900+850*u,.43);
  return 0;
}

// In dB. A note loses more pressure before a closure than it does on
// the way into a liquid. A long note keeps a level middle section.
function vowelEdges(left,right,elapsed,remaining,u) {
  const closing = release[right] ? 4.1 : hiss[right] || right==='sp' || right==='gs' ? 3.85 : 1.4;
  const opening = sonorants.has(left) ? .28 : voicedStops.has(left) ? .92
    : aspirated.has(left) ? 3.55 : 2.12;
  const attack = Math.max(Math.exp(-elapsed/4.5),(1-u)**7);
  const decay = Math.max(Math.exp(-remaining/6),u**6);
  return closing*decay+opening*attack;
}

export function spectrum(singer,frequency,segments,voice={},seed=1) {
  const {bands,order,lower} = singer;
  const count = frequency.length;
  const tonal = new Float32Array(order*count);
  const air = new Float32Array(bands.length*count);
  const alto = singer.id==='alto';
  const soprano = voice.expression==='soprano';
  const power = widths(bands);
  const random = noise(seed);
  const movement = new Float32Array(order);
  const [contrast,presence,shelf,variation,airGain] = response[singer.id];
  const aspiration = linear(airGain);
  // Keep the diffuse lower noise of /f/ without the sharp top of /s/.
  const fShelf = bands.map(hz=>linear(3-8*limited((hz-1800)/3600,0,1)));
  // Soften sustained /t/ noise independently of the short release impulse.
  const tShelf = singer.id==='tenor' || singer.id==='indie'
    ? bands.map(hz=>linear(-6*limited((hz-3000)/3000,0,1))) : null;
  // Reduce /s/ by 2 dB below 3.5 kHz, reaching 4 dB above 7 kHz.
  const sShelf = singer.id==='opera' || singer.id==='indie'
    ? bands.map(hz=>linear(-2-2*limited((hz-3500)/3500,0,1))) : null;
  const noiseShelves = {f:fShelf, t:tShelf, s:sShelf};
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
    // A fresh Tenor /v/ needs the original high end through its vowel.
    // The softer response applies again at the next phone.
    const onsetV = phone==='v' && left==='sp';
    const brightOnset = singer.id==='tenor' && (onsetV ||
      (vowel && left==='v' && (segments[part-2]?.stop!==prior.start || segments[part-2]?.phone==='sp')));
    const attack = vowel && locus[left] ? Math.exp(-(i-start+.5)/6.4) : 0;
    const approach = voicedStops.has(left) ? attack**1.28 : attack;
    const opening = phone==='hh' && isVowel(right) && stop-i<=19;
    const decay = vowel && locus[right] ? Math.exp(-(stop-i-.5)/5.5) : 0;
    flutter = flutter*.845+.855*random();
    brightness = brightness*.90+.555*random();
    if (hiss[phone]) breath *= linear(1.23*flutter+(phone==='hh' ? .32 : -1.02));
    if (voicedStop) {
      const turbulence = Math.exp(-(((u-.69)/.24)**2));
      breath += (lower ? .0041 : .0115)*(phone==='b' ? 1 : .61)*turbulence;
    }
    // The folds keep moving briefly as the mouth closes, especially
    // after a vowel. The release lives in the noise bands above.
    if (release[phone] && phone!=='jh' && phone!=='ch') {
      const joined = isVowel(left) || sonorants.has(left);
      const base = voicedStop ? (lower ? -35 : -37) : (lower ? -52 : -49);
      const closing = joined ? Math.exp(-(i-start+.5)/2.31) : 0;
      const pressure = (voicedStop ? 4.3 : 1.8)*Math.sin(Math.PI*u);
      gain = Math.max(gain,linear(base+pressure)+.048*closing);
    }
    if (vowel) {
      if (voicedStops.has(left)) gain *= left==='b' || left==='d' ? 1+.32*attack : 1-.116*attack**2;
      // The high sustained notes otherwise bury the short vowels
      // at the bottom of the alto range.
      if (alto) {
        const h = limited((frequency[i]-315)/145,0,1);
        const short = limited((45-(stop-start))/27,0,1);
        gain *= (1.18-.317*h)*limited((gain/.16)**.34,.72,1.30)*(.93+.19*short);
      }
      const pressure = vowelEdges(left,right,i-start,stop-i-1,u);
      gain *= linear(1.07*flutter-.77*approach-1.96*decay-pressure);
    }
    if (lower && phone==='b') gain *= .39+.53*u**4;
    if (lower && phone==='k' && u>.55) breath *= .87;
    if (lower) breath *= phone==='b' ? .296 : release[phone] ? .74 : hiss[phone] ? .88 : 1.06;
    else if (release[phone]) breath *= phone==='d' || phone==='g' ? 1.12 : phone==='b' ? .92 : 1;
    if (alto && !vowel) {
      if (sonorant) gain *= 1.033;
      else if (release[phone]) {
        breath *= voicedStop ? .655 : .694;
        gain *= 1.28;
      } else if (hiss[phone]) breath *= .835;
    }
    if (soprano) {
      if (!vowel) gain *= 1.12;
      if (hiss[phone] || release[phone]) breath *= .83;
    }
    if (phone==='v') {
      // Short voiced fricatives need less hiss in the lower register.
      // Restore the full noise level between 100 and 170 ms.
      if (lower && !brightOnset) breath *= linear(-1.5*limited((34-(stop-start))/14,0,1));
      if (isVowel(left)) {
        // Keep the buzz audible in quick syllables. Ease the friction
        // down after a 100–140 ms vowel as the carried tone takes over.
        const held = limited((start-prior.start-20)/8,0,1);
        breath *= 1-.64*held;
      } else if (!onsetV) breath *= .58;
      else if (singer.id!=='tenor') {
        breath *= .35;
        gain *= 1.45;
      }
    } else if (phone==='z' || phone==='zh') {
      gain *= 1.26;
      breath *= .80;
    } else if (phone==='f') {
      breath *= .67;
    }
    // Let a held vowel and its final /r/ decay together over 220 ms.
    // Keep taps, trills and pickups into the next syllable intact.
    if ((phone==='r' || right==='r') && softFinalR.has(singer.id)) {
      const at = phone==='r' ? part : part+1;
      const tail = segments[at], from = segments[at-1], after = segments[at+1];
      const pause = after?.phone==='sp' ? after.stop : after?.start;
      if ((!tail.sound || tail.sound==='r') && from?.stop===tail.start && isVowel(from.phone)
          && tail.stop-from.start>=44 && (pause===undefined || pause-tail.stop>=12)) {
        const fade = Math.max(0,1-(tail.stop-i-.5)/44);
        gain *= linear(-8*fade*fade);
      }
    }
    if (vowel || sonorant) breath *= brightOnset ? linear(-5.1) : aspiration;
    if (vowel && aspirated.has(left) && !(lower && left==='k')) {
      breath += (lower ? .045 : .019)*Math.exp(-(i-start)/(lower ? 4.3 : 3.44));
    }
    // The burst at an unvoiced stop can briefly mask the fundamental.
    // Limit breath to 10 dB below the rest of the vowel.
    if (vowel && lower && aspirated.has(left)) {
      const startAir = Math.exp(-(i-start)/3.83);
      gain *= 1-(left==='k' ? .655 : .53)*startAir;
      breath = Math.min(breath,(.31+startAir)*gain);
    } else if (vowel) breath = Math.min(breath,.31*gain);
    const base = i*order;
    const band = i*bands.length;
    // Fade the Indie calibration above 360 Hz to preserve the top register.
    const indieMix = vowel && singer.id==='indie' ? limited((400-frequency[i])/40,0,1) : 0;
    // Blend by vowel duration from 110 to 180 ms, leaving quick syllables alone.
    const operaMix = vowel && singer.id==='opera' ? limited((stop-start-22)/14,0,1) : 0;
    // Upper notes already carry the vowel. Give quicker, lower syllables
    // more presence before the hall return masks their upper harmonics.
    const highAlto = alto && vowel ? limited((frequency[i]-330)/128,0,1) : 0;
    const altoLift = alto && vowel ? 1.88*limited((45-(stop-start))/28,0,1)-.11-1.02*highAlto : 0;
    let weight = 0;
    for (let j=0; j<order; j++) {
      movement[j] = movement[j]*.817+random()*variation;
      const hz = (j+1)*frequency[i];
      let shape = contrast*(y[2+j]*13-26);
      shape += (brightOnset ? 4.65 : presence)*Math.exp(-6*Math.log2(hz/3650)**2);
      shape += (brightOnset ? 9.25 : shelf)*limited(Math.log2(hz/2200)*.83,0,1);
      shape += 1.45*limited(Math.log2(hz/4250),0,1.65);
      if (vowel) {
        shape += (lower ? 3.91 : .22)*resonance(hz,2370,.23)
          -(lower ? .76 : 2.14)*resonance(hz,3820,.32);
      }
      if (sonorant) shape += sonorantShape(phone,hz,u,lower);
      shape += tilt*Math.min(2.5,(j-1)*.42);
      shape += brightness*limited(Math.log2(hz/925),0,2);
      // The fundamental dominates in the upper register. Balance
      // it against the lower formants, especially on /ih/ and /iy/.
      if (alto && vowel) {
        const front = phone==='iy' || phone==='ih';
        if (j===0) shape -= .9+.14*highAlto;
        shape += (front ? 1.91 : .956)*resonance(hz,1600,.37)
          +.30*resonance(hz,2490,.32)+.25*resonance(hz,4360,.39);
        shape += altoLift*limited(Math.log2(hz/1830),0,1.12);
      }
      if (soprano && vowel) {
        if (j===0) shape -= .97;
        shape += 1.95*resonance(hz,3080,.39)-.54*resonance(hz,700,.45);
      }
      if (alto && sonorant) shape += 1.38*resonance(hz,2170,.61)+3.1*limited(Math.log2(hz/2580),0,1.25);
      if (vowel && lower) {
        if (singer.id==='tenor') shape -= 3.6*resonance(hz,2480,.33);
        shape += 2.03*resonance(hz,1290,.51)+3.85*limited(Math.log2(hz/3900)*.82,0,1)
          -11.8*limited(Math.log2(hz/6160)*1.32,0,1);
      }
      if (phone==='v' && !onsetV) shape += 1.9*resonance(hz,1510,.52) - 3*limited(Math.log2(hz/2150),0,1.25);
      if (release[phone]) shape -= Math.min(lower ? 11 : 5,(lower ? 5.3 : 2.8)*j);
      if (vowel && lower && left==='b') shape += labialOpening(hz,i-start);
      else if (approach>.01 || decay>.01) shape += transition(hz,left,right,approach,decay);
      // Country vowels carry more of their energy in the low harmonics.
      // Apply the shelf before normalization, leaving consonant detail intact.
      if (vowel && singer.id==='brass') shape -= 4*limited((hz-550)/450,0,1);
      if (indieMix && j>=4 && j<8) shape += indieMix*indieVowel[j-4];
      if (operaMix && j<12) shape += operaMix*operaVowel[Math.floor(j/2)];
      // On held /uw/, H3 passes through a strong resonance near 915 Hz.
      if (operaMix && phone==='uw' && j===2) {
        shape += 8*operaMix*limited(1-Math.abs(hz-915)/150,0,1);
      }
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
      const db = colourNoise(y[2+order+j]*10-59,bands[j],phone,lower || alto,u,brightness,opening);
      const value = linear(limited(db+(vowel ? airShelf[j] : 0),-90,-17));
      air[band+j] = value;
      weight += value*value*power[j];
    }
    const level = breath/Math.sqrt(Math.max(1e-12,weight));
    const noiseShelf = noiseShelves[phone];
    for (let j=0; j<bands.length; j++) air[band+j] *= level * (noiseShelf?.[j] ?? 1);
    // Brief /z/ has less high hiss relative to its lower noise bands.
    // Fade the tilt from 50 to 70 ms without changing the voiced harmonics.
    if (phone==='z' && stop-start<14) {
      const tiltDb = 2*limited((14-(stop-start))/4,0,1);
      for (let j=0; j<bands.length; j++) {
        air[band+j] *= linear(tiltDb*(1-2*limited((bands[j]-2000)/3000,0,1)));
      }
    }
  });
  joinVowels(tonal,order,segments);
  carryTone(tonal,order,segments);
  aspirate(tonal,air,singer,power,frequency,segments);
  const amplitudes = smooth(tonal,order,[1,4,11,4,1]);
  if (singer.id==='tenor' && voice.id==='tenor') shapeTenorAy(amplitudes,frequency,order,segments);
  return {
    frequency, bands, seed,
    ...pulseShape(singer,count,segments,seed),
    amplitudes,
    air:smooth(air,bands.length,[1,7,1]),
  };
}
