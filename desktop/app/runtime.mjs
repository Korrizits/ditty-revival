import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { routeToEngine } from './transport.mjs';

export function locateRuntime(resources, userData) {
  const root = join(resources, 'runtime');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const env = { ...process.env };
  // Desktop always uses the built-in renderer, even when launched from a
  // developer's terminal with custom voice commands, flags or search paths.
  for (const key in env) {
    if (/^(?:NODE_|NAPI_RS_|ELECTRON_|DYLD_|DITTY_|VOICE_|SINGER_CMD$|SINGING_STYLE$|UTAU_VOICE$|SOUNDFONT$|BAND$|SAMPLE_RATE$|OUTRO_SEC$|WATERMARK$|FILL_SEC$|INTRO_BARS$|VOCAL_CENTER_MIDI$)/i.test(key)) delete env[key];
  }
  env.DITTY_SINGERS_DIR = join(userData, 'Singers');
  env.FFMPEG_PATH = join(root, 'media', 'ffmpeg'+exe);
  return { node:join(root,'bin','node'+exe), root, env };
}

export async function launchEngine(runtime, crashed) {
  const child = spawn(runtime.node, ['engine.mjs'], {
    cwd:runtime.root, env:runtime.env, windowsHide:true,
    stdio:['ignore','ignore','pipe','ipc'],
  });
  let diagnostic = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic+chunk).slice(-800); });
  let expected = false, connected = false;
  const exited = new Promise(resolve => child.once('exit', resolve));
  const stop = () => {
    expected = true;
    if (child.connected) child.disconnect();
    return exited;
  };
  try {
    const connection = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('The local engine took too long to start.')), 45000);
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('close', () => {
        clearTimeout(timeout);
        if (expected) return;
        const error = Error(diagnostic.trim() || 'The local engine stopped unexpectedly.');
        if (!connected) reject(error);
        else crashed(error);
      });
      child.once('message', message => {
        clearTimeout(timeout);
        if (!message?.socketPath || !message.key) return reject(Error('The local engine could not open.'));
        connected = true;
        resolve(message);
      });
    });
    const request = req => routeToEngine(connection, req);
    const check = async () => {
      const response = await request(new Request('ditty://studio/studio'));
      if (!response.ok) throw Error('Cannot read the singer list.');
      const studio = await response.json();
      if (!studio.video) throw Error('Ditty couldn’t start the bundled video encoder.');
      if (!['pop','tenor'].every(id=>studio.voices.some(v=>v.id===id && v.bank==='classic'))) {
        throw Error('The built-in voices are missing from this copy of Ditty.');
      }
    };
    return {request,check,stop};
  } catch (error) {
    stop();
    throw error;
  }
}
