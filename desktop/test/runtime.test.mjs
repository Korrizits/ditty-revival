import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { copyFile, mkdtemp, readdir, rm, symlink } from 'node:fs/promises';
import { launchEngine, locateRuntime } from '../app/runtime.mjs';

test('runtime resolves its own binaries and ignores shell voice overrides',()=>{
  const runtime=locateRuntime('application files','user settings');
  assert.equal(runtime.env.DITTY_SINGERS_DIR,join('user settings','Singers'));
  assert.equal(runtime.root,join('application files','runtime'));
  assert.ok(runtime.node.startsWith(join(runtime.root,'bin')));
  assert.ok(runtime.env.FFMPEG_PATH.startsWith(join(runtime.root,'media')));
  for (const key of ['SINGER_CMD','UTAU_VOICE','NODE_OPTIONS','SINGING_STYLE']) {
    assert.equal(runtime.env[key],undefined);
  }
});

test('the private desktop engine sings high and lower parts with an empty profile', async t=>{
  const root=await mkdtemp(join(tmpdir(),'Ditty Studio '));
  let engine;
  t.after(async ()=>{
    // Windows locks the renderer's working directory until it exits.
    await engine?.stop();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const project=resolve(import.meta.dirname,'../..');
  await copyFile(join(project,'desktop/runtime/engine.mjs'),join(root,'engine.mjs'));
  await symlink(join(project,'backend'),join(root,'backend'),'junction');
  const runtime=locateRuntime(root,join(root,'profile'));
  engine=await launchEngine({...runtime,root,node:process.execPath},error=>assert.fail(error.message));
  const get=async path=>{
    const r=await engine.request(new Request('ditty://studio/'+path));
    assert.ok(r.ok,'Request failed '+r.status);
    return r;
  };
  const info=await (await get('studio')).json();
  assert.deepEqual(info.voices.map(v=>v.bank),Array(19).fill('classic'));
  const clips=[];
  for (const id of ['pop','tenor']) {
    const res=await get('song/play.wav?song=textmeback&text=My+cat+can+sing&voice='+id);
    const wav=Buffer.from(await res.arrayBuffer());
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.ok(wav.includes('voice: Ditty Revival Classic'));
    clips.push(wav);
  }
  assert.ok(!clips[0].equals(clips[1]));
  assert.deepEqual((await readdir(root)).sort(),['backend','engine.mjs']);
});
