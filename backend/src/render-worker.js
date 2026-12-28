// Keep pitch tracking, synthesis and band mixing off the HTTP event loop.
// Serial jobs reuse the same voice, pronunciation and sample caches.
import { parentPort } from 'node:worker_threads';
import { monitorRender, renderWav } from './render.js';

const accompaniment = new Map();
parentPort.on('message', async ({plan,state}) => {
  try {
    const wav = await renderWav(plan,accompaniment,monitorRender(state));
    parentPort.postMessage({ wav }, [wav.buffer]);
  } catch (err) {
    parentPort.postMessage({ error: err.message });
  }
});
