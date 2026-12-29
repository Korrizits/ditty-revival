import { Worker } from 'node:worker_threads';
export { decodeRecording } from './recording.js';

// Analyze one file at a time per worker. Parsing a dense score and
// estimating pitches should not delay page loads or ongoing previews.
export async function analyze(data, options, signal) {
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./analysis-worker.js',import.meta.url), {
    workerData:{data,...options}, transferList:[data.buffer],
    resourceLimits:{maxOldGenerationSizeMb:96}, execArgv:[],
  });
  let timeout, cancel;
  try {
    return await new Promise((resolve,reject)=>{
      cancel = () => reject(signal.reason);
      signal?.addEventListener('abort',cancel,{once:true});
      timeout = setTimeout(()=>reject(Error('This file took too long to read. Choose a smaller section.')),12000);
      worker.once('message',({result,error})=>error ? reject(Error(error)) : resolve(result));
      worker.once('error',()=>reject(Error('Could not analyze the melody. Try a smaller file.')));
      worker.once('exit',()=>reject(Error('Could not finish reading this file.')));
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',cancel);
    await worker.terminate();
  }
}
