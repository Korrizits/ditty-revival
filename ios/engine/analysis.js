import { Buffer } from 'buffer';
import { scoreMidi } from '../../backend/src/import/midi.js';
import { recordedNotes } from '../../backend/src/import/recording.js';

// JSCore already runs on a dedicated serial queue. Use the same pitch
// tracker and MIDI parser as the desktop's analysis worker.
export function analyze(data,{rate,track,start,vocal,video}) {
  return rate ? recordedNotes(data,rate) : scoreMidi(data,track,start,vocal,video);
}

export function decodeRecording(file,start,seconds,rate) {
  const data = globalThis.__dittyDecodeRecording(file.key,start,seconds,rate);
  if (typeof data === 'string') {
    const pcm = Buffer.from(data,'base64');
    if (pcm.length%4 === 0 && pcm.length/4 >= rate/4 && pcm.length/4 <= Math.ceil(seconds*rate)) {
      const samples = new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
      if (samples.every(Number.isFinite)) return samples;
    }
  }
  throw Error('Could not read audio at this start time. Check the file and the start time.');
}
