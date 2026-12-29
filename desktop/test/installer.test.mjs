import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { installArgs, installVoice, progress } from '../app/installer.mjs';
import { locateRuntime } from '../app/runtime.mjs';

test('the engine keeps the per-user voices outside the application', () => {
  const runtime = locateRuntime('application files','user settings');
  assert.equal(runtime.env.DITTY_SINGERS_DIR,join('user settings','Singers'));
  assert.equal(runtime.root,join('application files','runtime'));
  assert.equal(runtime.env.SINGER_CMD,undefined);
  assert.equal(runtime.env.UTAU_VOICE,undefined);
  assert.equal(runtime.env.NODE_OPTIONS,undefined);
});

test('only the standard singer installers can run and archive paths stay separate', () => {
  for (const id of ['all','test','--all','constructor','__proto__','../aceloid']) assert.throws(()=>installArgs(id));
  assert.throws(()=>installArgs('aceloid',{archive:'one.zip'}));
  const files = {archive:'folder & name/Aceloid 01.zip',vocoder:'voc.oudep'};
  assert.deepEqual(installArgs('aceloid',files).slice(1),['--aceloid','--file',files.archive,'--vocoder',files.vocoder]);
  assert.deepEqual(installArgs('nishiren').slice(1),['--nishiren']);
});

test('installer progress uses only well-formed cumulative bytes from the active singer', () => {
  assert.deepEqual(progress('DITTY_PROGRESS nishiren 11200 444000000','nishiren'),{received:11200,total:444000000});
  for (const line of ['DITTY_PROGRESS aceloid 1 2','DITTY_PROGRESS nishiren 0 0',
    'DITTY_PROGRESS nishiren 2 9223372036854775807','DITTY_PROGRESS nishiren 3 2',
    'DITTY_PROGRESS nishiren Infinity 0','other text']) {
    assert.equal(progress(line,'nishiren'),undefined);
  }
});

async function fixture(t, program) {
  const root = await mkdtemp(join(tmpdir(),'ditty setup '));
  t.after(() => rm(root,{recursive:true,force:true}));
  const folder = join(root,'backend','tools');
  await mkdir(folder,{recursive:true});
  await writeFile(join(folder,'voice.mjs'),program);
  return {node:process.execPath,root,env:{...process.env,DITTY_SINGERS_DIR:join(root,'Singers')}};
}

test('cancellation only removes the interrupted partial download', async t => {
  const runtime = await fixture(t,
    "import {mkdirSync} from 'node:fs';"+
    "mkdirSync(process.env.DITTY_SINGERS_DIR+'/diffsinger/voices/nishiren/.setup-NEW123');"+
    "console.log('DITTY_PROGRESS nishiren 1 2');setTimeout(()=>process.exit(1),5000);");
  const dest = join(runtime.env.DITTY_SINGERS_DIR,'diffsinger','voices','nishiren');
  await mkdir(join(dest,'.setup-OLD123'),{recursive:true});
  await mkdir(join(dest,'saved files'));
  const cancel = new AbortController();
  await assert.rejects(installVoice(runtime,'nishiren',null,cancel.signal,()=>cancel.abort()));
  assert.equal(cancel.signal.aborted,true);
  assert.deepEqual((await readdir(dest)).sort(),['.setup-OLD123','saved files']);
});

test('installation errors leave a clear choice to retry or use local files', async t => {
  const runtime = await fixture(t,"console.error('Model download unavailable (HTTP 503).');process.exitCode=1;");
  const signal = new AbortController().signal;
  await assert.rejects(installVoice(runtime,'aceloid',null,signal,()=>{}),/503.+Retry/);
  await assert.rejects(installVoice(runtime,'nishiren',{archive:'invalid.zip'},signal,()=>{}),/verification/);
});
