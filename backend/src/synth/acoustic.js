import { isVowel } from './g2p.js';

const CONTROLS = 26;
const MAX_DURATION = 25*Math.exp(1.65/.64);
const clamp = (x,lo,hi)=>Math.min(hi,Math.max(lo,x));

// Decode each layer once per worker. Columns have independent scales,
// keeping small weights on quiet consonants as well as loud vowels.
function layer(params,inputs) {
  const {bias,scale} = params;
  const quantized = Buffer.from(params.weights,'base64');
  const outputs = bias.length;
  if (!outputs || scale.length!==outputs || quantized.length!==inputs*outputs ||
      !scale.every(x=>x>0 && Number.isFinite(x)) || !bias.every(Number.isFinite)) {
    throw Error('Invalid singer layer');
  }
  const matrix = new Float32Array(inputs*outputs);
  for (let i=0; i<matrix.length; i++) {
    const signed = quantized[i]<<24>>24;
    matrix[i] = signed*scale[i%outputs];
  }
  return {matrix,bias:Float32Array.from(bias),outputs};
}

function ascending(frequencies) {
  return frequencies.length>1 && frequencies.every((hz,i)=>
    Number.isFinite(hz) && hz>(i ? frequencies[i-1] : 0));
}

// All voices share the same articulation network. A separate input column
// for each timbre lets infrequent consonants benefit from the whole cast.
export function compileSingers(model) {
  const {phones,bands,knots,profiles,layers,condition} = model;
  const vowels = phones.filter(isVowel);
  if (model.version!==3 || vowels.length!==16 ||
      vowels.some((p,i)=>p!==phones[i]) || !phones.includes('sp') || !phones.includes('gs') ||
      new Set(phones).size!==phones.length || !layers.length ||
      !profiles.length || !Number.isFinite(condition) || condition<=0 ||
      !ascending(bands) || !ascending(knots)) {
    throw Error('Unknown singer format');
  }
  const index = new Map(phones.map((p,i)=>[p,i]));
  const axis = 3*phones.length+CONTROLS+profiles.length;
  const inputs = axis+2*phones.length+vowels.length;
  let width = inputs;
  const network = layers.map(raw=>{
    const value = layer(raw,width);
    width = value.outputs;
    return value;
  });
  if (width!==2+knots.length+bands.length) throw Error('Singer spectrum does not match its bands');
  const singers = Object.create(null);
  for (const [i,{id,reference,order}] of profiles.entries()) {
    if (typeof id!=='string' || !/^[a-z]+$/.test(id) || singers[id] ||
        !Number.isInteger(order) || order<1 || order>96 ||
        !Number.isFinite(reference) || reference<=0) {
      throw Error('Invalid singer profile');
    }
    // Lower voices use a longer harmonic series to reach the same bandwidth.
    singers[id] = {id,phones,bands,knots,order,reference,network,index,inputs,condition,lower:order===46,
      axis,column:axis-profiles.length+i};
  }
  return singers;
}

// Interpolate the predicted envelope at the pitch of each partial. On a
// slide, harmonics move through the vocal tract resonances instead of
// carrying those resonances up and down the scale with them.
function harmonics(response,output,frequency,{knots,order}) {
  response[0] = output[0];
  response[1] = output[1];
  let k = 0;
  for (let n=1; n<=order; n++) {
    const hz = frequency*n;
    while (k<knots.length-2 && knots[k+1]<hz) k++;
    const u = clamp((hz-knots[k])/(knots[k+1]-knots[k]),0,1);
    response[1+n] = output[2+k]+(output[3+k]-output[2+k])*u;
  }
  response.set(output.subarray(2+knots.length),2+order);
  return response;
}

// Encode a phone in context. Time from a boundary is independent of
// fractional progress: the first 20 ms of a long vowel still form an attack.
// Pitch features saturate outside the training register. The oscillator
// always plays the actual requested frequency.
function controls(x,offset,hz,reference,j,length,phone,previous,next) {
  const elapsed = j+.5, remaining = length-elapsed;
  const u = elapsed/length;
  const key = clamp(12*Math.log2(Math.max(100,hz)/reference),-10,5.25);
  x[offset] = (u-.5)*2.2;
  x[offset+1] = Math.sin(Math.PI*u)*1.35-.55;
  x[offset+2] = Math.sin(2*Math.PI*u)*.74;
  x[offset+3] = Math.cos(3*Math.PI*u)*.54;
  x[offset+4] = Math.min(elapsed/8,1)-.5;
  x[offset+5] = Math.min(remaining/8,1)-.5;
  x[offset+6] = Math.exp(-elapsed/5)*1.35;
  x[offset+7] = Math.exp(-remaining/5)*1.35;
  x[offset+8] = clamp(Math.log(length/25)*.64,-1.45,1.65);
  x[offset+9] = isVowel(phone) ? 1 : -.5;
  x[offset+10] = isVowel(previous) ? 1 : -.5;
  x[offset+11] = isVowel(next) ? 1 : -.5;
  x[offset+12] = key/6;
  x[offset+13] = (key/7)**2-.4;
  for (let i=0; i<10; i++) {
    const distance = (key+9-1.5*i)/2.4;
    x[offset+14+i] = .42*Math.exp(-.5*distance*distance);
  }
  x[offset+24] = Math.min(1,Math.min(elapsed,remaining)/16);
  x[offset+25] = previous==='sp' ? Math.exp(-elapsed/32) : 0;
}

function forward(input,network,buffers) {
  for (let i=0; i<network.length; i++) {
    const {matrix,bias,outputs} = network[i];
    const out = buffers[i];
    out.set(bias);
    for (let k=0; k<input.length; k++) {
      const x = input[k];
      if (!x) continue;
      const offset = k*outputs;
      for (let j=0; j<outputs; j++) out[j] += matrix[offset+j]*x;
    }
    if (i!==network.length-1) {
      for (let j=0; j<outputs; j++) if (out[j]<0) out[j] *= .07;
    }
    input = out;
  }
  return input;
}

const diphthongs = {
  ow:['ao','uw'], aw:['aa','uw'], oy:['ao','iy'], ey:['eh','iy'], ay:['aa','ih'],
};

// Two time curves for each sound let a nasal closure follow a different
// envelope from a released vowel. A long diphthong also holds its first
// vowel longer. The last columns describe the slide between vowels.
function articulation(x,singer,phone,u,centre) {
  const {index,axis,phones} = singer;
  const phase = 2*u-1;
  function sound(name,weight) {
    const i = index.get(name);
    const amount = 4*weight;
    x[i] = amount;
    const level = amount*(isVowel(name) ? 1.28 : .73);
    x[axis+i] = phase*level*.487;
    x[axis+phones.length+i] = (2*phase*phase-.63)*level*.371;
    const pair = diphthongs[name];
    if (pair) {
      const offset = axis+2*phones.length;
      const slide = amount*.59*.77*Math.tanh((u-centre)*6);
      x[offset+index.get(pair[0])] = -slide;
      x[offset+index.get(pair[1])] = slide;
    }
  }

  // Blend neighbours for the sparsely observed vowels in “book” and
  // “boy”. The blend changes without restarting the acoustic clock.
  if (phone==='uh') {
    sound('uh',.12);
    sound('uw',.36);
    sound('ah',.28);
    sound('ow',.24);
  } else if (phone==='oy') {
    const t = clamp((u-.37)*2.32,0,1);
    const slide = t*t*(3-2*t);
    sound('ao',.53*(1-slide));
    sound('ow',.47*(1-slide));
    sound('iy',.85*slide);
    sound('ih',.15*slide);
  } else sound(phone,1);
}

// Visit only active frames. The prediction buffer is reused after each call.
// Each row contains normalized harmonic and noise levels, then partial and
// noise-band envelopes. No words, note sequences or source audio are stored.
export function predictFrames(singer,frequency,segments,visit) {
  const {network,reference,index,phones} = singer;
  const n = phones.length;
  const x = new Float32Array(singer.inputs);
  const response = new Float32Array(2+singer.order+singer.bands.length);
  // A system matrix kernel can process every frame in one call per layer.
  // Preserve the streaming path for browsers, workers and command-line use.
  const dense = globalThis.__dittyDense;
  const batch = dense && new Float32Array(frequency.length*x.length);
  const buffers = dense ? null : network.map(row=>new Float32Array(row.outputs));
  let end = 0;
  for (const [i,segment] of segments.entries()) {
    const {start,stop,phone} = segment;
    if (!Number.isInteger(start) || !Number.isInteger(stop) || start<end ||
        stop>frequency.length || stop<=start) throw Error('Invalid singer timing');
    end = stop;
    if (phone==='sp' || phone==='gs') continue;
    if (!index.has(phone)) throw Error('Unknown singing phoneme '+phone);
    const prev = segments[i-1]?.stop===start ? segments[i-1].phone : 'sp';
    const next = segments[i+1]?.start===stop ? segments[i+1].phone : 'sp';
    x.fill(0);
    x[singer.column] = singer.condition;
    const length = stop-start;
    const centre = .58+.32*Math.max(0,1-52/Math.min(length,MAX_DURATION));
    for (let frame=start; frame<stop; frame++) {
      const j = frame-start;
      articulation(x,singer,phone,(j+.5)/length,centre);
      x[n+index.get(prev)] = 1.75*Math.exp(-(j+.5)/10)+.10;
      x[2*n+index.get(next)] = 1.75*Math.exp(-(length-j-.5)/10)+.10;
      controls(x,3*n,frequency[frame],reference,j,length,phone,prev,next);
      if (batch) batch.set(x,frame*x.length);
      else {
        const output = forward(x,network,buffers);
        visit(frame,harmonics(response,output,frequency[frame],singer),segment,(j+.5)/length,i);
      }
    }
  }
  if (!batch || !frequency.length) return;
  let input = batch;
  for (let i=0; i<network.length; i++) {
    const {matrix,bias,outputs} = network[i];
    const out = new Float32Array(frequency.length*outputs);
    if (!dense(input,matrix,bias,out,i<network.length-1)) throw Error('Invalid singer matrix');
    input = out;
  }
  const width = network.at(-1).outputs;
  for (const [i,segment] of segments.entries()) {
    const {phone,start,stop} = segment;
    if (phone==='sp' || phone==='gs') continue;
    for (let frame=start; frame<stop; frame++) {
      const output = input.subarray(frame*width,(frame+1)*width);
      visit(frame,harmonics(response,output,frequency[frame],singer),segment,(frame-start+.5)/(stop-start),i);
    }
  }
}
