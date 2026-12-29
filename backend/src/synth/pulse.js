import FFT from 'fft.js';
import { noise } from './dsp.js';

// The singer estimates a new spectrum every 5 ms. A half-sample hop at
// 44.1 kHz matters over a whole phrase, so round positions, never lengths.
export const SAMPLE_RATE = 44100;
export const FRAME_RATE = 200;
export const sampleAt = frame => Math.round(frame*SAMPLE_RATE/FRAME_RATE);
const TAU = 2*Math.PI;
const phaseKernels = new Map();

// A minimum-phase pulse changes shape with the vowel. For equally spaced
// harmonics the cepstral transform reduces to a small linear map from log
// magnitudes to phase. Fold DC into bin 1 and mirror the positive spectrum.
function phaseKernel(order) {
  if (phaseKernels.has(order)) return phaseKernels.get(order);
  const matrix = new Float64Array(order*order);
  for (let k=1; k<=order; k++) {
    for (let j=0; j<=order; j++) {
      let coefficient = 0;
      for (let m=1; m<order; m++) {
        coefficient -= Math.sin(Math.PI*k*m/order)*Math.cos(Math.PI*j*m/order);
      }
      const index = (k-1)*order + Math.max(0,j-1);
      matrix[index] += coefficient*(j===0 || j===order ? 1 : 2)/order;
    }
  }
  phaseKernels.set(order,matrix);
  return matrix;
}

function pulse(frame,hz,amplitudes,order,kernel,logs,coefficients,offsets) {
  const offset = order*frame;
  for (let j=0; j<order; j++) logs[j] = Math.log(Math.max(.0001,amplitudes[offset+j]));
  for (let j=0; j<order; j++) {
    let phase = 0;
    for (let k=0; k<order; k++) phase += kernel[j*order+k]*logs[k];
    if (offsets) phase += offsets[offset+j];
    const fade = Math.max(0,Math.min(1,(18500-hz*(j+1))/1900));
    const a = Math.SQRT2*amplitudes[offset+j]*fade;
    coefficients[j*2] = a*Math.cos(phase);
    coefficients[j*2+1] = a*Math.sin(phase);
  }
}

// Keep one advancing phase across notes, consonants and pitch bends.
// Interpolating complex partials avoids clicks at the 2π wrap and prevents
// a fresh attack at every internal frame of a held note.
function voiced(samples,frequency,amplitudes,order,kernel,offsets) {
  const logs = new Float64Array(order);
  let current = new Float64Array(order*2);
  let next = new Float64Array(order*2);
  pulse(0,frequency[0],amplitudes,order,kernel,logs,current,offsets);
  let phase = 0;
  for (let frame=0; frame<frequency.length; frame++) {
    const ahead = Math.min(frame+1,frequency.length-1);
    const first = sampleAt(frame), last = sampleAt(frame+1);
    const hz = frequency[frame], step = frequency[ahead]-hz;
    pulse(ahead,frequency[ahead],amplitudes,order,kernel,logs,next,offsets);
    const count = Math.min(order,Math.floor(18500/Math.min(hz,frequency[ahead])));
    for (let i=first; i<last; i++) {
      const mix = (i-first)/(last-first);
      const c = Math.cos(phase), s = Math.sin(phase);
      let re = c, im = s, v = 0;
      for (let j=0; j<2*count; j+=2) {
        const r = current[j]+mix*(next[j]-current[j]);
        const a = current[j+1]+mix*(next[j+1]-current[j+1]);
        v += re*r-im*a;
        const temp = re*c-im*s;
        im = im*c+re*s;
        re = temp;
      }
      samples[i] = v;
      phase += (hz+step*mix)*TAU/SAMPLE_RATE;
      if (phase>=TAU) phase -= TAU;
    }
    [current,next] = [next,current];
  }
}

const SIZE = 1024;
const window = Float64Array.from({length:SIZE},(_,i)=>.5-.5*Math.cos(TAU*i/(SIZE-1)));
const transform = new FFT(SIZE);

// Noise levels are RMS per 100 Hz. Draw two independent quadratures per
// bin and normalize the squared overlap weights. Consonants retain their
// level even for the alternating 220 and 221 sample frame lengths.
function aperiodic(samples,levels,bands,seed) {
  const random = noise(seed);
  const extent = samples.length+SIZE;
  const wave = new Float32Array(extent), power = new Float32Array(extent);
  const bins = new Float64Array(SIZE*2), grain = new Float64Array(SIZE*2);
  const n = bands.length, gain = Math.sqrt(3*SIZE*SAMPLE_RATE/400);
  const edges = [75,...bands,17500];
  const envelope = new Float64Array(n+2);
  for (let frame=0; frame<levels.length/n; frame++) {
    const center = sampleAt(frame);
    for (let k=0; k<n; k++) envelope[k+1] = levels[n*frame+k];
    let j = 0;
    for (let k=1; k<SIZE/2; k++) {
      const hz = k*SAMPLE_RATE/SIZE;
      if (hz<=edges[0] || hz>=edges[n+1]) continue;
      while (edges[j+1]<hz) j++;
      const u = (hz-edges[j])/(edges[j+1]-edges[j]);
      const amplitude = gain*(envelope[j]+(envelope[j+1]-envelope[j])*u);
      bins[2*k] = amplitude*random();
      bins[2*k+1] = amplitude*random();
    }
    transform.completeSpectrum(bins);
    transform.inverseTransform(grain,bins);
    for (let k=0; k<SIZE; k++) {
      wave[center+k] += grain[2*k]*window[k];
      power[center+k] += window[k]**2;
    }
  }
  for (let i=0; i<samples.length; i++) {
    const j = i+SIZE/2;
    samples[i] += wave[j]/Math.sqrt(Math.max(.001,power[j]));
  }
}

// All amplitudes are linear RMS. The two components can also be auditioned
// in isolation. No sample library, device audio output or network is used.
export function synthesize({frequency,amplitudes,air,bands,seed=1,phaseScale=1,offsets}) {
  const count = frequency.length;
  if (!count) return new Float32Array(0);
  if (frequency.some(hz=>!(hz>0 && hz<SAMPLE_RATE/2))) throw Error('Invalid vocal frequency');
  const order = amplitudes?.length/count;
  if (amplitudes && (!Number.isInteger(order) || order<1 || order>96)) throw Error('Invalid harmonic frame size');
  if (!(phaseScale>=0 && phaseScale<=1) || (offsets && offsets.length!==amplitudes?.length)) {
    throw Error('Invalid pulse shape');
  }
  if (air && (!bands?.length || air.length!==bands.length*count)) throw Error('Invalid noise frame size');
  if (air && bands.some((hz,i)=>!(hz>(bands[i-1] ?? 75) && hz<17500))) throw Error('Invalid noise bands');
  const out = new Float32Array(sampleAt(count));
  // Scale a copy once per phrase. The cached full-strength kernel is
  // also used for uncoloured pulses, including the oscillator tests.
  let kernel;
  if (amplitudes) {
    kernel = phaseKernel(order);
    if (phaseScale!==1) kernel = kernel.map(v=>v*phaseScale);
  }
  if (globalThis.__dittyPulse && amplitudes && air) {
    // Supply the same phase kernel and seed as the scalar implementation.
    const ok = globalThis.__dittyPulse(frequency,amplitudes,kernel,
      offsets ?? new Float32Array(amplitudes.length),
      air,Float64Array.from(bands),seed>>>0,out);
    if (!ok) throw Error('Invalid singer spectrum');
    return out;
  }
  if (amplitudes) voiced(out,frequency,amplitudes,order,kernel,offsets);
  if (air) aperiodic(out,air,bands,seed);
  return out;
}
