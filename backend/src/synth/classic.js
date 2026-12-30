import ensemble from '../../assets/classic/ensemble.json' with {type:'json'};
import { compileSingers } from './acoustic.js';
import { midiToHz } from './dsp.js';
import { HOP, leadPhrases } from './lead-timing.js';
import { modulatePitch, operaPacing } from './modulation.js';
import { FRAME_RATE, SAMPLE_RATE, synthesize } from './pulse.js';
import { resample } from './resample.js';
import { spectrum } from './spectrum.js';
import { releaseStops } from './stops.js';

const singers = compileSingers(ensemble);

export function referencePitch(id) {
  return 69+12*Math.log2(singers[id].reference/440);
}

export function isLowerVoice(id) {
  return singers[id]?.lower ?? false;
}

const frames = hop=>Math.round(hop*HOP*FRAME_RATE/SAMPLE_RATE);

// Typical consonant lengths in milliseconds. For a cluster, reserve a
// vowel core first and compress the consonants together. A new syllable
// always starts at its own score boundary, regardless of earlier rounding.
// Values at fast and relaxed speeds. A single value stays fixed.
const durations = {
  b:[61,64], ch:[79,80], d:[55,67], dh:[47,63], f:[69,73], g:[54,55],
  hh:[65,86], jh:[70,80], k:[67,87], l:[74,96], m:[79,104], n:[68,98],
  ng:[68,99], p:[64,79], r:[69,91], s:[82,80], sh:[86,90], t:[63,87],
  th:[65,68], v:[62,86], w:[73,95], y:[61,91], z:[76,96], zh:[74,83],
  gs:[38], dx:[36], rr:[92], ny:[86], x:[79], yy:[61], dd:[47], tt:[61], vw:[61],
};
const stretch = new Set(['m','n','ng','l','r','y','w']);
// Maximum share of the interval available for zero, one, two, three
// or more consonants between successive vowel onsets.
const shares = [0,.397,.507,.58,.67];
const ramp = fraction=>Math.min(1,Math.max(0,fraction));

// Retain the Spanish articulation through scheduling. The timbre model
// shares sounds across languages, with distinct timing for a tap, a
// trill, and both halves of a palatal nasal.
const shared = {dx:'r',rr:'r',ny:'n',x:'hh',yy:'y',dd:'dh',tt:'t',vw:'b',SP:'sp'};

export function articulate(phrase,style,language='en') {
  const segments = [];
  const speed = style==='rap' ? .85 : 1;
  for (const [index,group] of phrase.groups.entries()) {
    const {phones} = group;
    const start = frames(group.at-phrase.start);
    const stop = frames(group.at-phrase.start+group.length);
    const count = stop-start;
    const silent = phones[0]==='SP';
    // An unpitched pickup keeps its normal length even after a long
    // rest. On slower lines the singer can sustain a nasal or glide.
    const span = silent || style==='rap' ? 0 : count*1000/FRAME_RATE;
    const space = ramp((span-187)/182);
    const extra = 22*ramp((span-416)/330);
    // Start the closure or glide earlier, keeping the next vowel on beat.
    // Leave the short /r/ intact on fast syllables.
    const next = phrase.groups[index+1];
    const linked = language==='en' && style==='natural' && !silent &&
      phones.length===2 && next && next.phones[0]!=='SP';
    const advance = !linked ? 0 : phones[1]==='p' ? 10 :
      phones[1]==='r' ? 10*ramp((span-240)/80) : 0;
    const tail = phones.slice(1).map(p=>{
      const [quick,slow=quick] = durations[p] ?? [60];
      const ms = quick+(slow-quick)*space+(stretch.has(p) ? extra : 0);
      return speed*(ms+advance)*FRAME_RATE/1000;
    });
    const demand = tail.reduce((a,b)=>a+b,0);
    const share = silent ? .88 : shares[Math.min(4,tail.length)];
    // Even a four-consonant handoff such as “sing spring” must let a
    // held vowel ring. Once the cluster has 330 ms, give the next
    // frames to the vowel until it has at least 320 ms of its own.
    const limit = silent ? count : Math.max(.33*FRAME_RATE,count-.32*FRAME_RATE);
    const available = Math.max(tail.length,Math.floor(Math.min(count*share,limit)));
    const ratio = Math.min(1,available/Math.max(1,demand));
    // Work back from the exact onset of the next vowel.
    const points = [stop];
    let used = 0;
    for (let j=tail.length-1; j>=0; j--) {
      used += tail[j]*ratio;
      points.unshift(Math.max(start+j+1,Math.min(points[0]-1,stop-Math.round(used))));
    }
    let at = start;
    for (let i=0; i<phones.length; i++) {
      const sound = phones[i];
      const phone = shared[sound] ?? sound;
      const stop = points[i];
      const emphasized = group.emphasized && i===0;
      if (sound==='ny' && stop-at>1) {
        const mid = at+Math.round(.6*(stop-at));
        segments.push({phone:'n',start:at,stop:mid},{phone:'y',start:mid,stop});
      } else {
        segments.push({phone,sound,start:at,stop,emphasized});
      }
      at = stop;
    }
  }
  return segments;
}

export function pitchFrames(phrase) {
  const midi=phrase.midi;
  return Float32Array.from({length:frames(phrase.frames)},(_,j)=>{
    // Both pitch clocks refer to frame centers.
    const at = Math.max(0,Math.min(midi.length-1,(j+.5)*SAMPLE_RATE/(FRAME_RATE*HOP)-.5));
    const left = Math.floor(at);
    const pitch = midi[left]+(at-left)*((midi[left+1] ?? midi[left])-midi[left]);
    return midiToHz(pitch);
  });
}

export function singClassic(score,sampleRate=SAMPLE_RATE,progress=()=>{}) {
  const voice = score.voice ?? {};
  const singer = singers[voice.layer ?? 'pop'];
  if (!singer) throw Error('Unknown singer profile '+voice.layer);
  const out = new Float32Array(Math.ceil((score.durationSec+1.5)*SAMPLE_RATE));
  progress('timing');
  const phrases = leadPhrases(score);
  const pacing = voice.expression==='opera' && score.style==='natural' ? operaPacing(phrases) : undefined;
  for (const phrase of phrases) {
    const segments = articulate(phrase,score.style,voice.language);
    const frequency = pitchFrames(phrase);
    modulatePitch(frequency,segments,voice,score.style,phrase.start+950,pacing);
    progress('expression');
    const frames = spectrum(singer,frequency,segments,voice,phrase.start+17879);
    progress('singing');
    const pcm = synthesize(frames);
    releaseStops(pcm,segments,phrase.start+950,singer.lower || singer.id==='alto');
    const start = phrase.start*HOP;
    const from = Math.max(0,-start), to = Math.min(pcm.length,out.length-start);
    for (let j=from; j<to; j++) {
      out[start+j] += pcm[j]*Math.min(1,(j-from)/96,(to-j-1)/180);
    }
  }
  return resample(out,SAMPLE_RATE,sampleRate);
}
