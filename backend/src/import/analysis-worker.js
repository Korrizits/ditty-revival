import { parentPort, workerData } from 'node:worker_threads';
import { scoreMidi } from './midi.js';
import { recordedNotes } from './recording.js';

const {data,rate,track,start,vocal,video} = workerData;
try {
  const result = rate ? recordedNotes(data,rate) : scoreMidi(data,track,start,vocal,video);
  parentPort.postMessage({result});
} catch (error) {
  parentPort.postMessage({error:error.message || 'Could not read this song.'});
}
