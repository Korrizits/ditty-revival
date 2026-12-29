import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

export const banks = {
  nishiren:{label:'Nishiren DS v2.1', mb:444},
  aceloid:{label:'Aceloid 01', mb:182},
};

export function progress(line, id) {
  const fields = line.match(/^DITTY_PROGRESS (nishiren|aceloid) (\d+) (\d+)$/);
  if (!fields || id !== fields[1]) return;
  const received = Number(fields[2]), total = Number(fields[3]);
  if (Number.isSafeInteger(total) && total > 0 && received <= total) return {received,total};
}

function explain(line, local) {
  if (/ENOSPC|space left/i.test(line)) return 'Free up 1 GB of disk space and try again.';
  if (/permission denied|EACCES|EPERM/i.test(line)) return 'Allow Ditty to write to your singer folder and try again.';
  if (local) return 'Those files didn’t pass verification. Choose the original release files.';
  const status = line.match(/HTTP \d+/)?.[0];
  if (status) return 'Download failed ('+status+'). Retry or choose the original files.';
  if (/changed|digest|match|corrupt|incomplete/i.test(line)) return 'The download didn’t pass verification. Retry or choose the original files.';
  return 'Couldn’t download this singer. Check your connection or choose the original files.';
}

// The renderer can request a bank, never a filesystem path or command. Both
// local files (from a native chooser) and downloads use the same pinned checks.
export function installArgs(id, files) {
  if (!Object.hasOwn(banks,id)) throw Error('Choose a singer.');
  const args = [join('backend','tools','voice.mjs'), '--'+id];
  if (!files) return args;
  if (!files.archive || (id === 'aceloid' && !files.vocoder)) throw Error('Select the original files.');
  args.push('--file', files.archive);
  if (id === 'aceloid') args.push('--vocoder', files.vocoder);
  return args;
}

export async function installVoice(runtime, id, files, signal, update) {
  const args = installArgs(id, files);
  const dir = join(runtime.env.DITTY_SINGERS_DIR, 'diffsinger', 'voices', id);
  const pending = async () => (await readdir(dir).catch(()=>[])).filter(name=>/^\.setup-\w{6}$/.test(name));
  const existing = new Set(await pending());
  signal.throwIfAborted();
  const child = spawn(runtime.node, args, {
    cwd:runtime.root, windowsHide:true, stdio:['ignore','pipe','pipe'],
    env:{ ...runtime.env, DITTY_INSTALL_PROGRESS:'1' },
  });
  const cancel = () => child.kill();
  signal.addEventListener('abort', cancel, {once:true});
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', text => {
    if (stderr.length < 4096) stderr += text;
  });
  createInterface({input:child.stdout}).on('line', line => {
    const reported = progress(line, id);
    if (reported) update(reported);
  });
  try {
    const code = await new Promise((resolve,reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    if (code !== 0) throw Error(explain(stderr, Boolean(files)));
  } finally {
    signal.removeEventListener('abort', cancel);
    // When the child was terminated it couldn't run its own finally block.
    if (signal.aborted) {
      for (const name of await pending()) {
        if (!existing.has(name)) await rm(join(dir,name),{recursive:true, force:true});
      }
    }
  }
}
