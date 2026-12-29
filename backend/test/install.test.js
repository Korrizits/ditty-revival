import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import AdmZip from 'adm-zip';
import { lead, tenor } from '../src/synth/lead.js';
import { verifiedZip } from '../tools/models.mjs';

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
    assert.equal(total,bank===lead ? 443853547 : 181974022);
    assert.match(result.stderr,/changed/);
    assert.deepEqual(readdirSync(dirname(dest)),[bank.folder]);
    assert.deepEqual(readdirSync(dest),['readme.txt']);
  }
});

test('resume a truncated model block without requesting excluded ZIP members', async t=>{
  const source = new AdmZip();
  source.addFile('extra',Buffer.from('skip this'));
  source.addFile('model',Buffer.from('singer'));
  const data = source.toBuffer();
  const start = data.indexOf(Buffer.from('PK\x03\x04'),4);
  assert.ok(start>0);
  const size = data.length;
  const sha = createHash('sha256').update(data.subarray(start)).digest('hex');
  const requests = [];
  let incorrectHeader = false;
  const server = createServer((req,res)=>{
    requests.push(req.headers.range);
    const offset = Number(req.headers.range?.match(/^bytes=(\d+)-/)?.[1] ?? 0);
    res.writeHead(206,{'Content-Range':'bytes '+(incorrectHeader?0:offset)+'-'+(size-1)+'/'+size});
    res.end(data.subarray(offset,requests.length===1 ? offset+8 : size));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const manifest = {size,url:'http://127.0.0.1:'+server.address().port,blocks:[[start,size,sha]]};
  let progress = 0;
  const zip = await verifiedZip(manifest,null,n=>progress+=n);
  assert.equal(zip.readAsText('model'),'singer');
  assert.deepEqual(requests,[start,start+8].map(n=>'bytes='+n+'-'+(size-1)));
  assert.equal(progress,size-start);
  await assert.rejects(verifiedZip({...manifest,blocks:[[start,size,'bad']]}),/incomplete or changed/);
  incorrectHeader = true;
  await assert.rejects(verifiedZip(manifest),/unavailable or changed/);
  assert.equal(requests.length,4);
});
