import { isVowel } from './g2p.js';

const CONTROLS = 26;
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

export function compileSinger(model) {
  const {phones,bands,order,reference,layers} = model;
  if (model.version!==1 || !phones.includes('sp') || !layers.length ||
      !Number.isInteger(order) || order<1 || order>96 || !(reference>0)) {
    throw Error('Unknown singer format');
  }
  let width = 3*phones.length+CONTROLS;
  const network = layers.map(raw=>{
    const value = layer(raw,width);
    width = value.outputs;
    return value;
  });
  if (width!==2+order+bands.length) throw Error('Singer spectrum does not match its bands');
  return {phones,bands,order,reference,network,index:new Map(phones.map((p,i)=>[p,i]))};
}

// Encode a phone in context. Time from a boundary is independent of
// fractional progress: the first 20 ms of a long vowel still form an attack.
// Pitch features saturate outside the training register. The oscillator
// always plays the actual requested frequency.
function controls(x,offset,hz,reference,j,length,phone,previous,next) {
  const elapsed = j+.5, remaining = length-elapsed;
  const u = elapsed/length;
  const key = clamp(12*Math.log2(hz/reference),-10,5.25);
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
  x[offset+12] = key/5;
  x[offset+13] = (key/6)**2-.4;
  for (let i=0; i<10; i++) {
    const distance = (key+9-1.5*i)/1.18;
    x[offset+14+i] = 1.84*Math.exp(-.5*distance*distance);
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

// Visit only active frames. The prediction buffer is reused after each call.
// Each row contains normalized harmonic and noise levels, then partial and
// noise-band envelopes. No words, note sequences or source audio are stored.
export function predictFrames(singer,frequency,segments,visit) {
  const {network,reference,index,phones} = singer;
  const n = phones.length;
  const x = new Float32Array(3*n+CONTROLS);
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
    x[index.get(phone)] = 4;
    for (let frame=start; frame<stop; frame++) {
      const j = frame-start, length = stop-start;
      x[n+index.get(prev)] = 1.48*Math.exp(-(j+.5)/18)+.21;
      x[2*n+index.get(next)] = 1.48*Math.exp(-(length-j-.5)/18)+.21;
      controls(x,3*n,frequency[frame],reference,j,length,phone,prev,next);
      if (batch) batch.set(x,frame*x.length);
      else visit(frame,forward(x,network,buffers),segment,(j+.5)/length);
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
  for (const segment of segments) {
    const {phone,start,stop} = segment;
    if (phone==='sp' || phone==='gs') continue;
    for (let frame=start; frame<stop; frame++) {
      visit(frame,input.subarray(frame*width,(frame+1)*width),segment,(frame-start+.5)/(stop-start));
    }
  }
}
