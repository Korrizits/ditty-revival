import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {selectRelease, download, latest, verified} from '../app/updates.mjs';

const bytes=Buffer.from('test update');
const digest='sha256:'+createHash('sha256').update(bytes).digest('hex');
const asset=target=>{
  const name='Ditty-Revival-0.10.0-'+target;
  return {name,size:bytes.length,digest,state:'uploaded',
    browser_download_url:'https://github.com/Korrizits/ditty-revival/releases/download/v0.10.0/'+name};
};
const release={tag_name:'v0.10.0',draft:false,prerelease:false,
  assets:[asset('Windows-x64.exe'),asset('macOS-arm64.zip')]};
const select=(r=release,v='0.9.9')=>selectRelease(r,v,'win32','x64');

test('only newer stable, matching Korrizits assets qualify',()=>{
  assert.equal(select().version,'0.10.0');
  assert.match(selectRelease(release,'0.9.9','darwin','arm64').name,/arm64.zip$/);
  for (const v of ['0.10.0','1.0.0']) assert.equal(select(release,v),null);
  for (const patch of [{draft:true},{prerelease:true},{tag_name:'v1.0.0-beta'},{assets:[]}])
    assert.throws(()=>select({...release,...patch}));
  for (const patch of [{size:0},{size:2**32},{digest:null},{state:'new'},
    {browser_download_url:'https://example.com/setup.exe'}])
    assert.throws(()=>select({...release,assets:[{...release.assets[0],...patch}]}));
  assert.throws(()=>selectRelease(release,'0.4.0','darwin','x64'));
});

test('fixed metadata endpoint and fail-closed redirects',async()=>{
  const update=await latest('0.4.0','win32','x64',async (url,options)=>{
    assert.equal(String(url),'https://api.github.com/repos/Korrizits/ditty-revival/releases/latest');
    assert.equal(options.redirect,'error');
    return Response.json(release);
  });
  assert.deepEqual(update,select());
  await assert.rejects(latest('0.4.0','win32','x64',async()=>new Response('',{status:403})));
});

test('download verifies bytes, reuses valid cache and rejects corrupt or redirected installers',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'ditty-test-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const update=select();
  const file=await download(update,folder,async()=>new Response(bytes));
  assert.deepEqual(await readFile(file),bytes);
  assert.equal(await download(update,folder,()=>assert.fail('redownload')),file);
  await writeFile(file,'bad');
  assert.equal(await verified(file,update),false);
  for (const res of [new Response('short'),new Response(Buffer.alloc(bytes.length)),
    new Response(Buffer.alloc(bytes.length+1)),Response.redirect('https://example.org/evil')]) {
    await assert.rejects(download(update,folder,async()=>res));
    assert.deepEqual(await readdir(folder),[]);
  }
  let count=0;
  await download(update,folder,async()=>++count===1 ?
    Response.redirect('https://release-assets.githubusercontent.com/file') : new Response(bytes));
  assert.equal(count,2);
});

import {EventEmitter} from 'node:events';
import {desktopUpdates} from '../app/update-menu.mjs';
import {swapMac} from '../app/install.mjs';
import {mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

test('on-quit install waits for engine shutdown and disabling it cancels a pending install',async t=>{
  for (const disable of [false,true]) {
    const dir=await mkdtemp(join(tmpdir(),'ditty-menu-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const app=new EventEmitter();
    const events=[];
    Object.assign(app,{getPath:()=>dir,getVersion:()=>'0.9.9',quit:()=>events.push('quit')});
    const dialog={showMessageBox:async()=>({response:1})};
    const services={latest:async()=>select(),download:async()=>'test.exe',
      install:async({file},restart)=>events.push([file,restart])};
    const updater=desktopUpdates({app,dialog},services);
    await updater.start({stop:async()=>events.push('stop')});
    await updater.items[0].click();
    if (disable) {
      await updater.items[1].click({checked:false});
      assert.equal(desktopUpdates({app,dialog},services).items[1].checked,false);
    }
    app.emit('will-quit',{preventDefault:()=>events.push('defer')});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(events,disable?[]:['defer','stop',['test.exe',false],'quit']);
  }
});

test('Mac helper swaps a staged bundle with spaces and quotes without restarting', {skip:process.platform!=='darwin'}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),"Ditty's update "));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const stage=join(dir,'stage');
  const live=join(dir,'Ditty Revival.app');
  const fresh=join(stage,'Ditty Revival.app');
  await mkdir(live);
  await mkdir(fresh,{recursive:true});
  await writeFile(join(live,'version'),'old');
  await writeFile(join(fresh,'version'),'new');
  execFileSync('/bin/bash',['-c',swapMac,'test','99999999',live,stage,'no']);
  assert.equal(await readFile(join(live,'version'),'utf8'),'new');
  assert.deepEqual(await readdir(dir),['Ditty Revival.app']);
});
