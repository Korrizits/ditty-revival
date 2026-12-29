// Launch a packaged build with an isolated profile. No use of the developer's
// normal library, microphone, camera or audio output. Only the test process
// enables the local debugging endpoint.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';

if (!process.argv[2]) throw Error('Pass an unpacked .app or Windows executable path only.');
const profile = await mkdtemp(join(tmpdir(),'ditty app test '));
const app = resolve(process.argv[2]);
const executable = app.endsWith('.app') ? join(app,'Contents/MacOS/Ditty Revival') : app;
const child = spawn(executable, ['--remote-debugging-port=0','--mute-audio','--user-data-dir='+profile], {
  stdio:['ignore','ignore','pipe'],
});
const closed = new Promise(done => child.once('close',done));
let output = '';
child.stderr.setEncoding('utf8').on('data',chunk=>{output += chunk;});
let browser, page;
try {
  for (let i=0; i<300 && !output.includes('ws://') && child.exitCode == null; i++) await wait(100);
  const endpoint = output.match(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+/)?.[0];
  assert.ok(endpoint,'Couldn’t connect to the packaged app. '+output.slice(-1200));
  browser = await chromium.connectOverCDP(endpoint,{timeout:30000});
  const context = browser.contexts()[0];
  for (let i=0; i<300 && child.exitCode == null; i++) {
    page = context.pages().find(p=>p.url().startsWith('ditty:'));
    if (page) break;
    await wait(100);
  }
  assert.ok(page,'No app window found. '+output.slice(-1200));
  console.log('Opened',page.url());
  await page.waitForLoadState('domcontentloaded');
  assert.equal(page.url().split('#')[0],'ditty://studio/');
  assert.ok(await page.evaluate(()=>!window.dittyDesktop && !window.require && !window.singers && !window.process));
  const info = await page.evaluate(async()=>{
    const studio = await (await fetch('/studio')).json();
    const songs = await (await fetch('/song/list')).json();
    const preview = await fetch('/featured.mp4',{headers:{range:'bytes=0-9'}});
    const bytes = await preview.arrayBuffer();
    const url = URL.createObjectURL(new Blob(['test'],{type:'audio/wav'}));
    const download = url.startsWith('blob:ditty://studio/');
    URL.revokeObjectURL(url);
    return {
      voices:studio.voices.map(v=>v.bank), songs:songs.data.length, encoder:studio.video,
      seek:[preview.status,bytes.byteLength], storage:Boolean(indexedDB), secure:isSecureContext,
      camera:Boolean(navigator.mediaDevices?.getUserMedia), download,
      mp4:document.createElement('video').canPlayType('video/mp4; codecs="avc1.4d401e, mp4a.40.2"'),
    };
  });
  console.log('Studio',info);
  assert.deepEqual(info.voices,Array(19).fill('classic'));
  assert.ok(info.songs>50 && info.encoder && info.storage && info.secure && info.camera && info.mp4 && info.download);
  assert.deepEqual(info.seek,[206,10]);
  if (page.url().endsWith('#intro')) await page.keyboard.press('Escape');
  await page.locator('nav button').first().waitFor({timeout:10000});
  const click = action => page.locator('[data-do="'+action+'"]').first().click();
  await click('new');
  await page.locator('#message').fill('Keep this line');
  await click('singers');
  const rows = page.locator('[data-do^="singer:"]:not([data-do="singer:auto"])');
  assert.equal(await rows.count(),19);
  await click('singer:tenor');
  assert.equal(await page.locator('#message').inputValue(),'Keep this line');
  assert.match(await page.locator('[data-do="singers"]').innerText(),/Tenor/);
  assert.equal(context.pages().length,1);
  console.log('Opened directly into the studio. Picking Tenor preserved the draft.');
  if (process.env.DITTY_TEST_RENDER) {
    const clips = await page.evaluate(async()=>{
      const path = '?song=textmeback&text=Tell+me+what+you+think&voice=pop&style=hardtune';
      const wav = await fetch('/song/play.wav'+path);
      if (!wav.ok) throw Error(await wav.text());
      const lower = await fetch('/song/play.wav'+path.replace('voice=pop','voice=tenor'));
      if (!lower.ok) throw Error(await lower.text());
      const tenor = new Uint8Array(await lower.arrayBuffer());
      const high = new Uint8Array(await wav.arrayBuffer());
      const different = high.some((byte,index)=>index>2048 && byte!==tenor[index]);
      const gif = await (await fetch('/gifs/bee.gif')).blob();
      const video = await fetch('/song/video.mp4'+path,{method:'POST',body:gif});
      if (!video.ok) throw Error(await video.text());
      const result = await video.blob();
      const player = document.createElement('video');
      player.muted = true;
      player.src = URL.createObjectURL(result);
      await new Promise((resolve,reject)=>{
        player.onloadedmetadata = resolve;
        player.onerror = ()=>reject(Error('The video is unreadable.'));
      });
      return {wav:high.length,lower:tenor.length,different,mp4:result.size,width:player.videoWidth,height:player.videoHeight,duration:player.duration};
    });
    console.log('Rendered',clips);
    assert.ok(clips.wav>900000 && clips.lower>900000 && clips.different && clips.mp4>10000 && clips.width===480 && clips.height===480 && clips.duration>8);
  }
  if (process.env.DITTY_TEST_SCREENSHOT) await page.screenshot({path:process.env.DITTY_TEST_SCREENSHOT});
  console.log('Packaged application check passed.');
} catch (error) {
  console.error(output.slice(-1000));
  if (page) console.error((await page.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(0,500));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  if (await Promise.race([closed.then(()=>true),wait(2500,false)]) === false) {
    child.kill();
    await Promise.race([closed,wait(2500)]);
  }
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
