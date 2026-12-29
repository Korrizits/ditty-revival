import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { lead, tenor } from '../src/synth/lead.js';

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(),'Ditty Voices '));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const env = {...process.env,DITTY_SINGERS_DIR:dir};
  delete env.UTAU_VOICE;
  delete env.SINGER_CMD;
  delete env.DITTY_INSTALL_PROGRESS;
  const run = (...args)=>spawnSync(process.execPath,args,{
    cwd:join(import.meta.dirname,'..'),env,encoding:'utf8',windowsHide:true,timeout:10000,
  });
  return {dir,env,run};
}

test('setup and the singer menu find the same installation outside the app', t=>{
  const {dir,run} = sandbox(t);
  function touch(path) {
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,'test');
  }
  for (const bank of [lead,tenor]) {
    for (const path of bank.required) touch(join(dir,'diffsinger','voices',bank.id,bank.folder,path));
  }
  touch(join(dir,'utau','voices','canary','Canary Arpasing 1.0','oto.ini'));
  const menu = run('--input-type=module','-e',
    "import {installedVoices} from './src/voices.js';console.log(JSON.stringify(installedVoices().map(v=>v.id)))");
  assert.equal(menu.status,0,menu.stderr);
  const ids = JSON.parse(menu.stdout);
  assert.ok(ids.includes('pop') && ids.includes('tenor') && ids.includes('canary'));
  assert.ok(!ids.includes('jlyn') && !ids.includes('ser0'));
  // A missing local archive would fail if setup tried to reinstall anything.
  for (const id of ['nishiren','aceloid','canary']) {
    const setup = run('tools/voice.mjs','--'+id,'--file',join(dir,'missing.zip'));
    assert.equal(setup.status,0,setup.stderr);
    assert.match(setup.stdout,/already installed/);
    assert.doesNotMatch(setup.stdout,/DITTY_PROGRESS/);
  }
});

test('installer progress is opt-in and never accepts a corrupt or partial bank', t=>{
  const {dir,env,run} = sandbox(t);
  const file = join(dir,'bad archive.zip');
  writeFileSync(file,Buffer.alloc(24000));
  env.DITTY_INSTALL_PROGRESS = '1';
  for (const bank of [lead,tenor]) {
    const dest = join(dir,'diffsinger','voices',bank.id,bank.folder);
    mkdirSync(dest,{recursive:true});
    writeFileSync(join(dest,'readme.txt'),'keep me');
    const result = run('tools/voice.mjs','--'+bank.id,'--file',file);
    assert.equal(result.status,1,result.stderr);
    const line = result.stdout.split(/\r?\n/).find(s=>s.startsWith('DITTY_PROGRESS '));
    assert.ok(line?.startsWith('DITTY_PROGRESS '+bank.id+' 0 '));
    const total = Number(line.split(' ')[3]);
    if (bank === lead) assert.equal(total,24000);
    else assert.ok(total>180_000_000 && total<183_000_000);
    assert.match(result.stderr,/changed/);
    assert.deepEqual(readdirSync(dirname(dest)),[bank.folder]);
    assert.deepEqual(readdirSync(dest),['readme.txt']);
  }
});
