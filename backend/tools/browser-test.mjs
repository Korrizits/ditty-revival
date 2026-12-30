// Browser-level regression suite. Each case uses its own private browser
// profile and a local server on a random port. Capture devices are simulated.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, realpathSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { createApp } from '../src/server.js';
import { midi } from '../test/fixtures/scale.js';
import { encodeWav } from '../src/audio.js';
import { SAMPLE_RATE } from '../src/render.js';
import { playerPage } from './listen/page.mjs';

const engine = process.env.BROWSER || 'chromium';
const browserType = { chromium, firefox, webkit }[engine];
// An uncached voice can take longer than a normal UI action. Only waits
// that cross a real render get a separate budget on CPU-only machines.
const renderWait = {timeout:120000};
// Mobile WebKit receives touch input in CSS pixels. Desktop mouse coordinates
// on macOS can be offset when screens have different scaling factors.
const activate = locator => engine === 'webkit' ? locator.tap() : locator.click();
const server = createApp();
let browser, url;
async function listen(app) {
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  return 'http://127.0.0.1:' + app.address().port;
}
before(async () => {
  url = await listen(server);
  const options = {};
  if (engine === 'chromium') {
    if (!existsSync(chromium.executablePath())) options.channel = 'chrome';
    if (process.env.CHROME_CHANNEL) options.channel = process.env.CHROME_CHANNEL;
    options.args = ['--mute-audio', '--use-fake-device-for-media-stream=device-count=2','--use-fake-ui-for-media-stream'];
  }
  if (engine === 'firefox') {
    options.firefoxUserPrefs = { 'media.volume_scale': '0.0' };
    // On macOS a symlink such as /tmp in the browser path can prevent
    // Firefox's audio decoder process from starting, even for PCM WAVs.
    if (process.platform === 'darwin' && existsSync(firefox.executablePath())) {
      options.executablePath = realpathSync(firefox.executablePath());
    }
  }
  browser = await browserType.launch(options);
});
after(async () => {
  await browser?.close();
  server.close();
});

async function open(t, base = url, width = 390, height = 844, intro = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: intro ? 'no-preference' : 'reduce',
    isMobile: engine !== 'firefox' && width < 500, hasTouch: width < 500 || engine === 'webkit',
    acceptDownloads: true,
  });
  page.setDefaultTimeout(15000);
  // Keep the automated preview silent without changing the Mac's settings.
  await page.addInitScript(() => {
    document.addEventListener('loadstart', e => {
      if (e.target instanceof HTMLMediaElement) e.target.volume = 0;
    }, true);
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    // WebKit reports the Android keyboard hint as a console error.
    if (engine === 'webkit' && msg.text() === 'Viewport argument key "interactive-widget" not recognized and ignored.') return;
    if (msg.type() === 'error' && !/Failed to load resource|Failed to fetch|NetworkError/.test(msg.text())) errors.push(msg.text());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const action = id => page.locator('[data-do="' + id + '"]').first();
  const click = id => activate(action(id));
  await page.goto(base);
  await page.waitForSelector(intro ? '.intro' : 'nav');
  return { page, action, click };
}

test('standalone web update can be deferred on Home and found again in Settings',async t=>{
  const local = createApp({checkUpdate:async ()=>'0.10.0'});
  t.after(()=>local.close());
  const {page,click} = await open(t,await listen(local));
  const link = page.locator('#webUpdate a');
  const download = 'https://github.com/Korrizits/ditty-revival/releases/download/v0.10.0/Ditty-Revival-0.10.0-Web.zip';
  assert.equal(await link.getAttribute('href'),download);
  assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
  await activate(page.locator('#webUpdate button'));
  await click('profile');
  await click('home');
  assert.equal(await link.count(),0);
  await click('profile');
  await click('settings');
  assert.equal(await link.getAttribute('href'),download);
});

async function waitAudio(page, seconds = 10) {
  await page.waitForFunction(min => {
    const a = document.querySelector('#audio');
    return a && !a.paused && a.duration > min && a.currentTime > .1;
  },seconds,renderWait);
}
async function waitVideo(page, seconds = 10) {
  await page.waitForSelector('#player',renderWait);
  await page.waitForFunction(min => {
    const v = document.querySelector('#player');
    return v.readyState >= 2 && v.videoHeight === 480 && v.videoWidth === 480 && v.duration > min;
  },seconds);
}
async function save(page, click) {
  const wait = page.waitForEvent('download');
  await click('save');
  const file = await wait;
  assert.equal(file.suggestedFilename(), 'ditty.mp4');
  const bytes = [];
  for await (const chunk of await file.createReadStream()) bytes.push(chunk);
  const movie = Buffer.concat(bytes);
  assert.equal(movie.toString('ascii', 4, 8), 'ftyp');
  assert(movie.length > 75000);
  await file.delete();
}

test('first launch, intro, main screens, display name, hide featured ditty', async t => {
  const {page, click} = await open(t, url, 340, 640, true);
  await click('begin');
  await page.waitForSelector('nav');
  await click('activity');
  assert.match(await page.innerText('main'), /no activity yet/);
  await click('profile');
  await click('settings');
  await page.fill('#name', 'New <Name> & Co.');
  await click('featured');
  await click('saveSettings');
  await page.waitForSelector('.bio');
  assert.equal(await page.innerText('.bio strong'), 'New <Name> & Co.');
  await click('home');
  await page.waitForSelector('.first .start');
  await page.reload();
  await page.waitForSelector('.first .start');
  await click('new');
  assert.equal(await page.inputValue('#message'), '');
});

test('direct Discover and remix links also work inside an open editor tab', async t=>{
  const {page,click} = await open(t);
  await click('new');
  await page.fill('#message','Keep this draft');
  await click('songs');
  await page.fill('#search','nothing here');
  await page.goto(url+'/#discover');
  await page.waitForSelector('.discover #search');
  assert.equal(await page.inputValue('#search'),'');
  await page.goBack();
  await page.waitForSelector('.songs #search');
  await click('back');
  await page.waitForSelector('#message');
  assert.equal(await page.inputValue('#message'),'Keep this draft');
  await page.goto(url+'/#example/1');
  await page.waitForFunction(()=>document.querySelector('#message')?.value==='Do not wake up the sleeping monster!');
  assert.equal((await page.locator('[data-do="singers"]').innerText()).trim(),'Spooky');
  await page.goto(url+'/#profile');
  await page.waitForSelector('.bio');
});

test('a listening link sets the singer and delivery without exposing or clearing the message', async t => {
  const {page} = await open(t);
  const voice = () => page.locator('[data-do="singers"]').innerText();
  await page.goto(url+'/#singer/tenor/hardtune');
  await page.waitForSelector('#message');
  assert.equal((await voice()).trim(),'Tenor');
  assert.equal((await page.locator('[data-do="voice"]').innerText()).trim(),'Hard tune');
  assert.equal(await page.inputValue('#message'),'');
  await page.fill('#message','Mi canción');
  await page.goto(url+'/#singer/spanish/natural');
  await page.waitForSelector('#message[lang="es"]');
  assert.equal((await voice()).trim(),'Español');
  assert.equal((await page.locator('[data-do="voice"]').innerText()).trim(),'Natural');
  assert.equal(await page.inputValue('#message'),'Mi canción');
  assert.equal(page.url(),url+'/#compose');
  await page.goto(url+'/#singer/missing/rap');
  await page.waitForSelector('#notice.visible');
  assert.match(await page.textContent('#notice'), /unavailable/);
  assert.equal((await voice()).trim(),'Español');
  assert.equal(await page.inputValue('#message'),'Mi canción');
});

test('standalone singer comparisons work offline and open the same preset in the studio', async t => {
  const folder = await mkdtemp(join(tmpdir(),'ditty-listen-'));
  const file = join(folder,'Listen to Ditty.html');
  t.after(()=>rm(folder,{recursive:true,force:true}));
  // Exercise the real Web Audio clock without making test sounds. Use a
  // small selection, as in a setup that omits the optional guest singers.
  const len = 7.5;
  const silence = Buffer.alloc(len*SAMPLE_RATE*2).toString('base64');
  const {voices} = await (await fetch(url+'/studio')).json();
  const takes = [];
  for(const id of ['pop','tenor']){
    const voice = voices.find(v=>v.id===id);
    const plan = await (await fetch(url+'/song/timing?song=textmeback&style=hardtune&text=Time+to+sing&voice='+id)).json();
    takes.push({...voice,plan,len,offset:.51,mix:silence,isolated:silence});
  }
  await writeFile(file, playerPage(takes,server.address().port));
  const {page} = await open(t);
  const network = [];
  const collect = r=>{if(r.url().startsWith('http')) network.push(r.url());};
  page.on('request', collect);
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector('.role');
  assert.equal(await page.locator('.role').count(),2);
  assert.equal(await page.getAttribute('#mainPlay','aria-label'),'Play');
  await activate(page.locator('#mainPlay'));
  await page.waitForFunction(()=>+document.querySelector('input').value>.4);
  const pos = Number(await page.inputValue('input'));
  await activate(page.locator('#solo'));
  assert.equal(await page.getAttribute('#solo','aria-pressed'),'true');
  await activate(page.locator('[data-id="tenor"]'));
  assert.equal(await page.innerText('#who'),'Tenor');
  assert.ok(Number(await page.inputValue('input'))>=pos-.02);
  await activate(page.locator('#again'));
  assert.equal(await page.innerText('#who'),'Pop');
  assert.equal(await page.getAttribute('#mainPlay','aria-label'),'Pause');
  await activate(page.locator('#mainPlay'));
  assert.equal(await page.innerText('#err'),'');
  assert.deepEqual(network,[]);
  page.off('request',collect);
  const href = await page.getAttribute('#compose','href');
  assert.equal(href,'http://localhost:'+server.address().port+'/#singer/pop/hardtune');
  await page.goto(href.replace('localhost','127.0.0.1'));
  await page.waitForSelector('#message');
  assert.equal((await page.innerText('[data-do="singers"]')).trim(),'Pop');
  assert.equal((await page.innerText('[data-do="voice"]')).trim(),'Hard tune');
});

test('a profile photo can be cropped, saved, restored, cancelled and removed', async t => {
  const {page,click}=await open(t,url,340,640);
  await click('profile');
  await click('settings');
  const picture=fileURLToPath(new URL('../../web/cat.jpg',import.meta.url));
  await page.setInputFiles('#newPhoto',picture);
  await page.waitForSelector('.portrait .apply:enabled');
  await changeRange(page,'#zoom',1.48);
  await activate(page.locator('.portrait .apply'));
  await page.waitForSelector('.profilePhoto img');
  await click('saveSettings');
  await page.waitForSelector('.bio img');
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('.bio img')?.naturalWidth===192);
  await click('settings');
  await activate(page.locator('.removePhoto'));
  await click('back');
  await page.waitForSelector('.bio img');
  await click('settings');
  await activate(page.locator('.removePhoto'));
  await click('saveSettings');
  await page.waitForSelector('.bio svg');
  await page.reload();
  await page.waitForSelector('.bio svg');
  assert.equal(await page.locator('.bio img').count(),0);
});

test('featured video, local comments, likes, reload, play and remix', async t => {
  const { page, click } = await open(t);
  await click('watch:featured');
  await waitVideo(page);
  await click('like:featured');
  await page.waitForSelector('.liked');
  await click('comments:featured');
  await page.fill('#comment', '<img src=bad> #fun');
  await activate(page.locator('.sheet form button'));
  await page.waitForSelector('.replies b');
  assert.equal(await page.locator('.replies img').count(), 0);
  await click('close');
  await click('back');
  await page.waitForSelector('nav');
  await page.reload();
  await click('activity');
  assert.equal(await page.locator('.event').count(), 2);
  await click('profile');
  await click('profileTab:LIKED');
  await click('watch:featured');
  await click('resing:featured');
  assert.match(await page.inputValue('#message'),/I taught my cat to sing/);
  await click('enhance');
  await page.waitForFunction(()=>document.querySelector('.stage img')?.naturalWidth>0);
  await click('back');
  await page.waitForSelector('#message');
  await click('back');
  await waitVideo(page);
  await click('remix:featured');
  await page.waitForSelector('textarea');
  assert.equal(await page.inputValue('#message'),'');
  await page.fill('#message','My own song');
  await click('enhance');
  await page.waitForSelector('.stage');
  assert.equal(await page.locator('.stage img').count(),0);
});

test('try different singers on the same message, close and keep the selected voice', async t => {
  const {page,click,action} = await open(t, url, 320, 640);
  await click('new');
  if (!await action('singers').count()) return t.skip('No additional voices installed');
  const message = 'My cat just stole my pizza!';
  await page.fill('#message',message);
  await click('singers');
  const role = await action('audition:tenor').count() ? 'tenor' : 'whisper';
  const request = page.waitForRequest(req => req.url().includes('/song/play.wav'));
  await click('audition:'+role);
  assert.equal(new URL((await request).url()).searchParams.get('text'),message);
  await waitAudio(page);
  await click('close');
  assert.ok(await page.locator('#audio').evaluate(el=>el.paused && !el.src));
  await click('singers');
  await click('singer:'+role);
  await click('voice');
  const compare = page.waitForRequest(req=>req.url().includes('/song/play.wav'));
  await click('tryStyle:rap');
  const take = new URL((await compare).url()).searchParams;
  assert.equal(take.get('text'),message);
  assert.equal(take.get('style'),'rap');
  assert.equal(take.get('voice'),role);
  await waitAudio(page);
  assert.equal(await action('style:auto').getAttribute('aria-pressed'),'true');
  await click('close');
  assert.ok(await page.locator('#audio').evaluate(el=>el.paused && !el.src));
  await click('voice');
  await click('style:hardtune');
  const play = page.waitForRequest(req=>req.url().includes('/song/play.wav'));
  await click('play');
  const q = new URL((await play).url()).searchParams;
  assert.equal(q.get('style'),'hardtune');
  assert.equal(q.get('voice'),role);
  assert.equal(q.get('text'),message);
  await waitAudio(page);
  await click('songs');
  await click('back');
  await page.waitForSelector('#message');
  assert.equal(await page.inputValue('#message'),message);
  assert(await page.locator('.counter').evaluate(el => el.scrollWidth <= el.clientWidth));
});

test('slow auditions show progress in the selected row and restore its hint on cancellation', async t => {
  const {page,click,action} = await open(t,url,320,640);
  await click('new');
  if (!await action('singers').count()) return t.skip('Custom singer configured');
  let finish;
  const slow = new Promise(resolve=>{ finish=resolve; });
  t.after(finish);
  await page.route('**/song/play.wav?*',async route=>{
    await slow;
    await route.abort('aborted');
  });
  const polls = [];
  await page.route('**/song/progress/*',async route=>{
    polls.push(new URL(route.request().url()));
    await route.fulfill({json:{phase:'singing'}});
  });
  const words = 'Which one of us can sing?';
  await page.fill('#message',words);
  await click('singers');
  const initial = await action('singer:pop').innerText();
  const plan = page.waitForResponse(r=>r.url().includes('/song/timing?'));
  await click('audition:pop');
  const response = await plan;
  assert.equal(new URL(response.url()).searchParams.get('text'),words);
  const id = (await response.json()).id;
  await page.waitForSelector('[data-do="singer:pop"] [role="status"]');
  assert.equal(await page.locator('.singers [role="status"]').innerText(),'Singing…');
  assert.ok(polls.length && polls.every(p=>p.pathname==='/song/progress/'+id && !p.search));
  await click('audition:pop');
  assert.equal(await action('singer:pop').innerText(),initial);
  assert.equal(await page.locator('.renderPhase').count(),0);
  await click('close');
  await click('play');
  await page.waitForSelector('.songBar .renderPhase');
  await page.fill('#message',words+' Me!');
  assert.equal(await page.locator('.renderPhase').count(),0);
  finish();
});

test('Android revival layout, song search, editor, vocals, GIF, save and private post', async t => {
  const { page, click, action } = await open(t);
  await click('profile');
  await click('settings');
  await page.selectOption('#layout','android');
  assert.equal(await page.locator('#featured').getAttribute('aria-checked'),'false');
  await click('saveSettings');
  await page.waitForSelector('.bio');
  await page.reload();
  assert.equal(await page.locator('nav button').count(),5);
  await click('home');
  await page.waitForSelector('.first .start');
  await click('new');
  assert.equal(await page.locator('.compose header h1').innerText(),'');
  assert.equal(await page.locator('.compose .titleCover').textContent(),'Left on Read');
  assert.equal(await page.locator('.compose .titleCover').evaluate(el=>el.clientWidth),72);
  assert.equal(await action('singers').isVisible(),false);
  await page.focus('#message');
  assert.equal(await action('singers').isVisible(),true);
  await click('back');
  await page.waitForSelector('nav');
  await click('discover');
  await click('category:Classical');
  await page.fill('#search', 'No matches for this');
  await page.waitForSelector('#results .empty');
  await click('all');
  await page.fill('#search', 'twinkle');
  await click('pick:twinkle');
  await page.waitForSelector('#message');
  assert(await action('enhance').isDisabled());
  await page.fill('#message', '!!!');
  assert(await action('enhance').isDisabled());
  await page.fill('#message', 'My cat just stole my PIZZA!');
  await click('songs');
  await click('songsTab:EXPLORE');
  await click('category:Originals');
  await click('sample:textmeback');
  await waitAudio(page);
  await click('sample:textmeback');
  await click('pick:textmeback');
  assert.equal(await page.inputValue('#message'), 'My cat just stole my PIZZA!');
  await click('voice');
  await click('style:hardtune');
  await click('play');
  await waitAudio(page);
  await click('play');
  assert(await page.locator('#audio').evaluate(a => a.paused));
  await click('enhance');
  await click('tool:GIFS');
  await click('gif:pizza');
  assert.equal(await action('gif:pizza').getAttribute('aria-pressed'), 'true');
  await click('clear');
  await click('gif:auto');
  await click('play');
  await waitAudio(page);
  const position = () => page.locator('#audio').evaluate(a => a.currentTime);
  const at = await position();
  await click('tool:RECORD');
  await click('tool:GIFS');
  await click('gif:ghost');
  await click('gif:auto');
  assert(await position() > at);
  await page.waitForFunction(() => document.querySelector('canvas').getContext('2d').getImageData(240,240,1,1).data[3] > 250);
  await click('make');
  await waitVideo(page);
  await save(page, click);
  await page.fill('#caption', 'Private #cat');
  await click('privacy');
  assert.equal(await action('post').textContent(), 'SAVE PRIVATE');
  await click('post');
  await page.waitForSelector('.gallery button');
  assert.equal(await page.locator('.gallery button').count(),1);
  await click('home');
  await page.waitForSelector('.first .start');
  assert.equal(await page.locator('article').count(),0);
  assert.doesNotMatch(await page.innerText('main'),/Private #cat/);
  await page.reload();
  await click('profile');
  await click('profileTab:PRIVATE');
  await activate(page.locator('.gallery button').first());
  await waitVideo(page);
  assert.equal(await page.innerText('.caption'), 'Private #cat');
  await click('delete');
  await click('confirmDelete');
  await page.waitForSelector('.profile .empty');
  await page.reload();
  await click('profileTab:PRIVATE');
  assert.match(await page.innerText('.empty'), /no private/);
});

test('2.9 picker and filters persist the exported look and keep private tags out of Discover',async t=>{
  const {page,click} = await open(t,url,360,640);
  await click('tag:#cat');
  await page.waitForSelector('.tagHeading');
  assert.equal(await page.locator('.gallery button').count(),1);
  await click('clearTag');
  await click('new');
  await page.fill('#message','The #pizza is mine!');
  let previews=0;
  page.on('request',req=>{ if (req.url().includes('/song/play.wav')) previews++; });
  await click('enhance');
  await page.waitForSelector('#seek:enabled',renderWait);
  await page.locator('#seek').evaluate(range=>{
    range.value='2.3';
    range.dispatchEvent(new Event('input'));
  });
  const preview = page.locator('#audio');
  assert.equal(await preview.evaluate(a=>a.paused && Math.abs(a.currentTime-2.3)<.03),true);
  await click('play');
  await waitAudio(page);
  await click('gifPicker');
  const position=await preview.evaluate(a=>a.paused && a.currentTime);
  assert(position>=2.29);
  const search=page.locator('.gifSearch input');
  assert.equal(await search.inputValue(),'#pizza');
  await search.fill('hungry');
  await click('gif:pizza');
  await page.waitForSelector('.enhance header .ready');
  await click('clear');
  await click('gif:auto');
  // WebKit may settle by a fraction of a millisecond after pause().
  assert(Math.abs(await preview.evaluate(a=>a.currentTime)-position)<1/30);
  assert.equal(previews,1);
  await click('make');
  await waitVideo(page);
  await click('nextLook');
  assert.equal(await page.innerText('.looks output'),'Pop');
  await activate(page.locator('[data-look="noir"]'));
  assert.equal(await page.locator('#player').evaluate(v=>getComputedStyle(v).filter),'grayscale(1)');
  const rendering=page.waitForRequest(req=>req.url().includes('song/video.mp4') && new URL(req.url()).searchParams.get('look')==='noir');
  await page.fill('#caption','A #privateTest');
  await click('privatePost');
  await rendering;
  await page.waitForSelector('.profile .gallery',{timeout:45000});
  await activate(page.locator('.gallery button'));
  await waitVideo(page);
  const saturation=await page.locator('#player').evaluate(v=>{
    const c=document.createElement('canvas').getContext('2d');
    c.drawImage(v,0,0,48,48);
    const pixels=c.getImageData(0,0,48,48).data;
    let total=0;
    for(let i=0;i<pixels.length;i+=4)total+=Math.abs(pixels[i]-pixels[i+2]);
    return total/2304;
  });
  assert(saturation<3,'expected a grayscale MP4');
  await click('back');
  await click('discover');
  await page.fill('#search','#privateTest');
  await page.waitForSelector('#results .empty');
  await click('profile');
  await click('profileTab:PRIVATE');
  await activate(page.locator('.gallery button'));
  await waitVideo(page);
  const path = await page.getAttribute('#player','src');
  await click('editPost');
  await page.fill('#newCaption','New #publicTest <img src=x>');
  await click('keepPrivate');
  await activate(page.locator('.editPost .next'));
  await page.waitForFunction(()=>document.querySelector('.caption')?.textContent?.startsWith('New'));
  assert.equal(await page.getAttribute('#player','src'),path);
  assert.equal(await page.locator('.caption img').count(),0);
  await click('back');
  await page.waitForSelector('.profile .gallery');
  await click('home');
  await page.reload();
  await page.waitForSelector('article .caption');
  assert.match(await page.innerText('article .caption'),/#publicTest/);
  await click('tag:#publictest');
  await activate(page.locator('.gallery button'));
  await waitVideo(page);
  await activate(page.locator('[data-do^="resing:"]'));
  assert.equal(await page.inputValue('#message'),'The #pizza is mine!');
  await click('enhance');
  assert.equal(await page.getAttribute('.textGif','aria-pressed'),'true');
  await click('make');
  await waitVideo(page);
  assert.equal(await page.innerText('.looks output'),'Noir');
  assert.equal(await page.inputValue('#caption'),'');
});

test('Discover searches the original catalog, matches a local file and remembers its singer', async t => {
  const {page,click,action} = await open(t,url,340,650);
  await click('discover');
  await click('category:Ditty archive');
  const playable = await page.locator('.song').count();
  assert.equal(await page.locator('#results>.row').count(),271);
  assert(playable > 50);
  await click('archiveMode:ready');
  assert.equal(await page.locator('#results>.row').count(),playable);
  assert.equal(await page.locator('.listing').count(),0);
  await page.fill('#search','fur elise');
  assert(await action('pick:furelise').isVisible());
  await click('all');
  await page.fill('#search','good day');
  await click('category:Ditty archive');
  assert.equal(await page.inputValue('#search'),'good day');
  await click('importSong:gooddayspanish');
  assert.equal(await page.inputValue('input[name=title]'),'Good Day');
  assert.equal(await page.inputValue('input[name=tempo]'),'90');
  await page.setInputFiles('input[name=source]',{name:'Scale.mid',mimeType:'audio/midi',buffer:midi});
  await page.waitForSelector('.importResult:not(:empty)');
  assert.match(await page.innerText('.importResult'),/120 BPM/);
  await activate(page.locator('.importer .next'));
  await page.waitForSelector('#message');
  assert.equal(await page.innerText('.change strong'),'Good Day');
  assert.equal(await page.getAttribute('#message','lang'),'es');
  // Simulate a default that belonged to a previous singer installation.
  // The archive now assigns this entry to the Spanish voice.
  await page.evaluate(async () => {
    const { songs, saveSong, songFiles } = await import('/library.js');
    const [track] = await songs();
    await saveSong({ ...track, voice:'tenor' }, await songFiles(track.id));
  });
  await page.goto(url);
  await click('new');
  await click('songs');
  await click('songsTab:EXPLORE');
  await click('category:Ditty archive');
  await click('archiveMode:ready');
  assert.equal(await page.locator('.song').count(),playable+1);
  await page.fill('#search','espanol');
  const pick = page.locator('.song .pick').filter({hasText:'Good Day'});
  assert.match(await pick.innerText(),/Español/);
  await activate(pick);
  await page.waitForSelector('#message');
  assert.equal(await page.getAttribute('#message','lang'),'es');
  await page.fill('#message','Hola, buenos días.');
  await click('play');
  await waitAudio(page,4);
});

test('Hum analyzes a recorded scale, frees the mic and cancels on dismissal', async t => {
  const {page,click} = await open(t,url,375,740);
  // Generate a scale in memory. The oscillator feeds the recorder only,
  // never the speakers or a live device.
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'mediaDevices',{value:{
      async getUserMedia(settings) {
        if (settings.video || !settings.audio) throw Error('Expected audio only');
        const ctx = new AudioContext();
        await ctx.resume();
        const bus = ctx.createMediaStreamDestination();
        const tone = ctx.createOscillator();
        const now=ctx.currentTime;
        for (let i=0;i<12;i++) tone.frequency.setValueAtTime([220,247,277,294,330,370][i%6],now+i*.35);
        tone.connect(bus);
        tone.start();
        window.testMic={ctx,track:bus.stream.getAudioTracks()[0]};
        return bus.stream;
      },
    }});
  });
  await click('new');
  await page.fill('#message','Hello');
  await click('songs');
  await click('songsTab:MY SONGS');
  await click('importSong');
  const hum=page.locator('.hum');
  if (!await hum.count()) return t.skip('No MediaRecorder audio format');
  await activate(hum);
  await page.waitForSelector('.hum.recording');
  await page.waitForFunction(()=>window.testMic?.ctx.currentTime>2.2);
  await activate(hum);
  await page.waitForFunction(()=>document.querySelector('.importResult').textContent || document.querySelector('.importer [role=alert]').textContent);
  assert.equal(await page.innerText('.importer [role=alert]'),'');
  assert.match(await page.innerText('.importResult'),/notes .* Vocals only/);
  assert.equal(await page.evaluate(()=>window.testMic.track.readyState),'ended');
  await page.evaluate(()=>window.testMic.ctx.close());
  await activate(hum);
  await page.waitForSelector('.hum.recording');
  await click('close');
  await page.waitForFunction(()=>window.testMic.track.readyState==='ended');
  await page.evaluate(()=>window.testMic.ctx.close());
  assert.equal(await page.locator('.song').count(),0);
});

test('My Songs imports, auditions and restores a score, then removes it without losing the video', async t => {
  const {page,click} = await open(t,url,350,667);
  const message = 'My cat just stole my pizza!';
  const title = 'Scale <A> & piano';
  await click('new');
  await page.fill('#message',message);
  await click('songs');
  await click('songsTab:MY SONGS');
  await click('importSong');
  await page.setInputFiles('input[name=source]',{name:'Scale.mid',mimeType:'audio/midi',buffer:midi});
  await page.waitForSelector('.importResult:not(:empty)');
  assert.match(await page.innerText('.importResult'),/8 notes .* MIDI accompaniment/);
  assert.equal(await page.inputValue('select[name=track]'),'2-0');
  await page.selectOption('select[name=track]','1-1');
  await page.fill('input[name=title]',title);
  await activate(page.locator('.importer .audition'));
  await waitAudio(page,4);
  await activate(page.locator('.importer .next'));
  await page.waitForSelector('#message');
  assert.equal(await page.innerText('.change strong'),title);
  assert.equal(await page.inputValue('#message'),message);
  await click('songs');
  await click('songsTab:MY SONGS');
  const id = (await page.locator('.song .pick').getAttribute('data-do')).slice(5);
  assert.match(id,/^local-[a-f0-9]+$/);
  const evict = await page.request.delete(url+'/song/import/'+id);
  assert.ok(evict.ok());
  await page.goto(url);
  await page.reload();
  await click('new');
  await page.fill('#message',message);
  await click('songs');
  await click('songsTab:MY SONGS');
  assert.equal(await page.innerText('.song .pick strong'),title);
  await click('pick:'+id);
  await page.waitForSelector('#message');
  const restored = page.waitForResponse(r=>r.url().endsWith('/song/import') && r.status()===200);
  await click('play');
  assert.equal((await (await restored).json()).detail.track,'1-1');
  await waitAudio(page,4);
  await click('enhance');
  await click('make');
  await waitVideo(page,7);
  await click('post');
  await page.waitForSelector('article .track[data-do^="remix:"]:not([data-do="remix:featured"])');
  await click('new');
  await click('songs');
  await click('songsTab:MY SONGS');
  await click('forget:'+id);
  await click('confirmForget:'+id);
  await page.waitForSelector('#results .empty');
  await page.goto(url);
  await page.reload();
  await click('profile');
  await activate(page.locator('.gallery button').first());
  await waitVideo(page,7);
});

test('My Songs transfers a MIDI track, separate backing and singer between private libraries', async t => {
  const {page,click} = await open(t,url,350,667);
  const start = async client => {
    for (const action of ['new','songs','songsTab:MY SONGS','importSong']) await client.click(action);
  };
  await start({click});
  const bed = encodeWav(Float32Array.from({length:32000},(_,i)=>.1*Math.sin(i*.12)),8000);
  await page.setInputFiles('input[name=source]',{name:'Scale.mid',mimeType:'audio/midi',buffer:midi});
  await page.waitForSelector('.importResult:not(:empty)');
  await page.selectOption('select[name=track]','1-1');
  await page.fill('input[name=title]','Scale & piano');
  await page.fill('input[name=start]','0.25');
  await page.setInputFiles('input[name=backing]',{name:'Backing.wav',mimeType:'audio/wav',buffer:bed});
  await page.waitForSelector('.importResult:not(:empty)');
  await activate(page.locator('.importer .next'));
  await page.waitForSelector('#message');
  await click('songs');
  await click('songsTab:MY SONGS');
  const id = (await page.locator('.song .pick').getAttribute('data-do')).slice(5);
  assert.equal(await page.locator('[data-do^="exportSong:"]').count(),1);
  await click('exportSong:'+id);
  await page.selectOption('#exportSinger','tenor');
  const download = page.waitForEvent('download');
  await click('saveSongFile:'+id);
  const file = await download;
  assert.equal(file.suggestedFilename(),'song.ditty');
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert.ok(bytes.includes(midi) && bytes.includes(bed));
  const other = await open(t);
  await start(other);
  const input = other.page.locator('input[name=source]');
  const load = buffer => input.setInputFiles({name:'song.ditty',mimeType:'application/octet-stream',buffer});
  await load(bytes.subarray(0,bytes.length-1));
  await other.page.waitForSelector('.importer [role=alert]:not(:empty)');
  assert.equal(await other.page.locator('.importer .next').isDisabled(),true);
  await load(bytes);
  await other.page.waitForSelector('.importResult:not(:empty)');
  assert.equal(await other.page.inputValue('input[name=title]'),'Scale & piano');
  assert.equal(await other.page.inputValue('input[name=start]'),'0.25');
  assert.equal(await other.page.inputValue('select[name=track]'),'1-1');
  assert.equal(await other.page.inputValue('select[name=pitch]'),'source');
  assert.match(await other.page.innerText('.importResult'),/Recorded backing/);
  await activate(other.page.locator('.importer .next'));
  await other.page.waitForSelector('#message');
  // Reopen in the receiving library to check the singer persisted. Clear the
  // engine cache first so the original browser's files cannot mask a failure.
  assert.ok((await other.page.request.delete(url+'/song/import/'+id)).ok());
  await other.page.goto(url);
  await other.page.reload();
  for (const action of ['new','songs','songsTab:MY SONGS','pick:'+id]) await other.click(action);
  const playback = other.page.waitForResponse(r=>r.url().includes('/song/play.wav') && r.ok(),renderWait);
  await other.click('play');
  const response = await playback;
  const params = new URL(response.url()).searchParams;
  assert.equal(params.get('song'),id);
  assert.equal(params.get('voice'),'tenor');
  const wav = await response.body();
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.ok(wav.length > SAMPLE_RATE*2*3);
  // Windows Playwright WebKit can leave even standalone PCM at readyState 0.
  if (engine !== 'webkit' || process.platform !== 'win32') await waitAudio(other.page,3);
});

test('a solo .ditty recording keeps its tempo and range without a separate backing', async t => {
  const {page,click} = await open(t);
  const lead = encodeWav(Float32Array.from({length:32000},(_,i)=>
    .3*Math.sin(2*Math.PI*[220,247,277,294][Math.floor(i/8000)]*i/16000)),16000);
  for (const action of ['new','songs','songsTab:MY SONGS','importSong']) await click(action);
  await page.setInputFiles('input[name=source]',{name:'Notes.wav',mimeType:'audio/wav',buffer:lead});
  await page.waitForSelector('.importResult:not(:empty)');
  await page.fill('input[name=tempo]','93');
  await page.selectOption('select[name=pitch]','singer');
  await page.selectOption('select[name=mix]','source');
  await activate(page.locator('.importer .next'));
  await page.waitForSelector('#message');
  const bytes = await page.evaluate(async () => {
    const {songs,exportSong} = await import('/library.js');
    const file = await exportSong((await songs())[0],'absent-guest');
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  });
  await click('songs');
  await click('songsTab:MY SONGS');
  await click('importSong');
  const load = buffer => page.setInputFiles('input[name=source]',{name:'melody.ditty',mimeType:'application/octet-stream',buffer});
  const invalid = Buffer.from(bytes);
  invalid[5] = 50; // Unknown version
  await load(invalid);
  await page.waitForSelector('.importer [role=alert]:not(:empty)');
  assert.equal(await page.locator('.importer .next').isDisabled(),true);
  await load(Buffer.from(bytes));
  await page.waitForSelector('.importResult:not(:empty)');
  assert.equal(await page.inputValue('input[name=tempo]'),'93');
  assert.equal(await page.inputValue('select[name=mix]'),'source');
  assert.equal(await page.inputValue('select[name=pitch]'),'singer');
  assert.equal(await page.locator('.backing button').isHidden(),true);
  assert.match(await page.innerText('.importResult'),/Recorded backing .* Singer unavailable/);
});

test('upload image, validate file type, cancel render, retry, post, back button', async t => {
  const {page, click} = await open(t, url, 1380, 850);
  await click('new');
  await page.fill('#message','Hello world! It is a sunny morning.');
  await click('enhance');
  await page.setInputFiles('#file',{ name: 'test.txt', mimeType:'text/plain', buffer:Buffer.from('no') });
  await page.waitForSelector('#notice.visible');
  assert.match(await page.innerText('#notice'), /Choose a JPG/);
  await page.setInputFiles('#file', fileURLToPath(new URL('../../web/cat.jpg', import.meta.url)));
  await page.waitForSelector('.stage img');
  await click('adjust');
  await page.waitForSelector('.frameEdit .apply:enabled');
  await changeRange(page,'#zoom',1.75);
  await page.locator('.cropSquare').press('ArrowRight');
  const expectedOffset=await page.locator('.cropSquare img').evaluate(e=>e.style.left);
  assert.ok(parseFloat(expectedOffset)<-37.5);
  await activate(page.locator('.frameEdit .apply'));
  await page.waitForSelector('#dialog[open]',{state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.stage img').naturalWidth===960);
  await click('adjust');
  await page.waitForSelector('.frameEdit .apply:enabled');
  assert.equal(await page.inputValue('#zoom'),'1.75');
  assert.equal(await page.locator('.cropSquare img').evaluate(e=>e.style.left),expectedOffset);
  await activate(page.locator('.frameEdit .reset'));
  assert.equal(await page.inputValue('#zoom'),'1');
  await click('close');
  await click('make');
  await click('close');
  await page.waitForSelector('.stage img');
  await click('make');
  await waitVideo(page);
  await page.fill('#caption', '<b>Test</b>');
  await click('post');
  await page.waitForSelector('article .caption');
  assert.equal(await page.innerText('article .caption'), '<b>Test</b>');
  await page.goBack();
  await page.waitForSelector('nav');
  await click('new');
  assert.equal(await page.inputValue('#message'), '');
});

test('server with API key, wrong key and correction', async t => {
  const app = createApp({ apiKey: 'demo-pass' });
  const secure = await listen(app);
  t.after(() => app.close());
  const {page, click} = await open(t, secure);
  await click('profile');
  await click('settings');
  await page.fill('#key','oops');
  await click('saveSettings');
  await page.waitForSelector('#notice.visible');
  await page.fill('#key','demo-pass');
  await click('saveSettings');
  await page.waitForSelector('.bio');
  await click('new');
  await page.waitForSelector('textarea');
});

async function changeRange(page, selector, value) {
  await page.locator(selector).evaluate((e,v)=>{
    e.value=v;
    e.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
}

test('a local GIF trims, pauses with the song and loops in the exported video', async t => {
  const {page,click} = await open(t);
  await click('new');
  await page.fill('#message', 'My cat just stole my PIZZA!');
  await click('enhance');
  await click('tool:GIFS');
  await page.setInputFiles('#file', fileURLToPath(new URL('../../web/gifs/pizza.gif', import.meta.url)));
  await page.waitForSelector('.stage video');
  await click('adjust');
  await page.waitForSelector('.frameEdit .apply:enabled');
  await changeRange(page,'#trimStart',.32);
  await changeRange(page,'#trimEnd',1.56);
  await changeRange(page,'#zoom',1.28);
  await activate(page.locator('.rangeTitle button'));
  await page.waitForFunction(()=>document.querySelector('.cropSquare video').currentTime>.36);
  await activate(page.locator('.frameEdit .apply'));
  await page.waitForSelector('#dialog[open]',{state:'hidden'});
  await page.waitForFunction(()=>Math.abs(document.querySelector('.stage video')?.duration-1.24)<.04);
  await click('play');
  await waitAudio(page);
  await page.waitForFunction(() => document.querySelector('.stage video').currentTime > .25);
  await click('play');
  // A media element queues its pause event after the click task.
  await page.waitForFunction(() => {
    const v = document.querySelector('.stage video');
    return document.querySelector('#audio').paused && v.paused && !v.seeking;
  });
  const [v, a, paused] = await page.evaluate(() => {
    const v = document.querySelector('.stage video');
    return [v.currentTime,document.querySelector('#audio').currentTime % v.duration, v.paused];
  });
  assert(paused);
  assert(Math.abs(v-a) < .2, 'media position: '+v+' and audio: '+a);
  await click('make');
  await waitVideo(page);
  assert(await page.locator('#player').evaluate(v=>v.duration > 14));
});

test('camera with simulated video, pause, resume, recording and MP4', async t => {
  const {page, click} = await open(t);
  if (engine !== 'chromium') {
    // Chromium supplies two virtual cameras at launch. On the other
    // engines, feed moving canvas frames to the browser's own recorder.
    const supported = await page.evaluate(()=>{
      if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) return false;
      const devices = ['front','back'].map(deviceId=>({kind:'videoinput',deviceId}));
      Object.defineProperty(navigator,'mediaDevices',{value:{
        enumerateDevices:async()=>devices,
        async getUserMedia({video,audio}) {
          if (audio!==false || !video) throw Error('Expected silent video');
          const deviceId = video.deviceId?.exact ?? 'front';
          if (!devices.some(device=>device.deviceId===deviceId)) throw Error('Unknown camera');
          const canvas = document.createElement('canvas');
          canvas.width=320;
          canvas.height=240;
          const ctx = canvas.getContext('2d');
          const stream = canvas.captureStream(20);
          const track = stream.getVideoTracks()[0];
          const settings = track.getSettings.bind(track);
          track.getSettings = ()=>({...settings(),deviceId});
          function frame(t) {
            if (track.readyState==='ended') return;
            ctx.fillStyle = deviceId==='front' ? '#ff4664' : '#0345ad';
            ctx.fillRect(0,0,320,240);
            ctx.fillStyle = '#fff';
            ctx.fillRect((t/4)%300,100,20,40);
            requestAnimationFrame(frame);
          }
          frame(0);
          return stream;
        },
      }});
      return true;
    });
    if (!supported) return t.skip('No canvas video capture or MediaRecorder');
  }
  // Even a cold singer cannot block lens selection. Hold every WAV request
  // until the test has switched cameras while the shutter is still locked.
  let release;
  const waiting = new Promise(resolve=>{ release=resolve; });
  t.after(release);
  await page.route('**/song/play.wav?*', async route=>{
    await waiting;
    await route.continue();
  });
  await click('new');
  await page.fill('#message','I can sing and dance');
  await click('enhance');
  await click('tool:RECORD');
  await click('record');
  await page.waitForSelector('.switchCamera:not([hidden]), #notice.visible');
  assert.equal(await page.locator('#notice.visible').count(),0,await page.locator('#notice').textContent());
  assert(await page.locator('.shutter').isDisabled());
  assert.match(await page.locator('.camera [role="status"]').textContent(),/Preparing|Getting ready/);
  const device = await page.locator('.camera video').evaluate(v=>{
    const stream=v.srcObject;
    if (stream.getAudioTracks().length) throw Error('Camera opened the microphone');
    window.firstTrack=stream.getVideoTracks()[0];
    return window.firstTrack.getSettings().deviceId;
  });
  await activate(page.locator('.switchCamera'));
  await page.waitForFunction(id=>{
    const v=document.querySelector('.camera video');
    return v?.srcObject && v.srcObject.getVideoTracks()[0]?.getSettings().deviceId!==id &&
      window.firstTrack.readyState==='ended';
  },device);
  await page.locator('.camera video').evaluate(v=>{window.lastTrack=v.srcObject.getVideoTracks()[0];});
  release();
  await page.waitForSelector('.shutter:enabled',renderWait);
  const shutter = page.locator('.shutter');
  await activate(shutter);
  await page.waitForSelector('.shutter.recording');
  assert.equal(await page.locator('.switchCamera').isVisible(),false);
  await page.waitForFunction(() => document.querySelector('.camera audio').currentTime >= .6);
  await activate(shutter);
  assert(await page.locator('.camera audio').evaluate(a => a.paused));
  await activate(shutter);
  await page.waitForFunction(() => document.querySelector('.camera audio').currentTime >= 1);
  await activate(page.locator('.camera .done'));
  await page.waitForSelector('.stage video');
  assert.equal(await page.evaluate(()=>window.lastTrack.readyState),'ended');
  await click('make');
  await waitVideo(page);
});

test('the product page plays one take at a time and opens a remix in the composer',async t=>{
  const {page,click,action}=await open(t,url,375,812);
  await click('help');
  await activate(page.locator('a[href="/about"]'));
  await page.waitForSelector('.take button:enabled');
  await page.waitForFunction(()=>document.querySelectorAll('.take button:enabled').length===9);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const originals=page.locator('#originals li a');
  assert.equal(await originals.count(),12);
  assert.equal(await page.locator('#originals ul[aria-label="Ditty channel"] li').count(),6);
  assert.equal(await page.locator('#originals ul[aria-label="Community uploads"] li').count(),6);
  assert.equal(await originals.first().getAttribute('href'),'https://www.youtube.com/watch?v=G6WGx5pVczk');
  assert(await originals.evaluateAll(links=>links.every(a=>a.target==='_blank' && a.relList.contains('noreferrer'))));
  assert.equal(await page.locator('iframe').count(),0);
  await activate(page.locator('#watch'));
  await page.waitForFunction(()=>document.querySelector('#featured').currentTime>.04);
  const takes=page.locator('.take');
  const play=async i=>{
    const took=takes.nth(i);
    await activate(took.locator('button'));
    await page.waitForFunction(i=>{
      const audios=[...document.querySelectorAll('audio')];
      return audios[i].currentTime>.1 && !audios[i].paused && audios.filter(a=>!a.paused).length===1;
    },i,renderWait);
  };
  await play(0);
  assert(await page.locator('#featured').evaluate(v=>v.paused));
  await play(1);
  assert(await takes.first().locator('audio').evaluate(a=>a.paused));
  const track=takes.nth(1);
  const title=await track.locator('strong').innerText();
  const role=await track.locator('small').innerText();
  await activate(track.locator('a'));
  await page.waitForSelector('.compose #message');
  assert.equal(await page.inputValue('#message'),'Do not wake up the sleeping monster!');
  assert.match(await page.innerText('.songBar'),new RegExp(title));
  assert.equal((await action('singers').innerText()).trim(),role);
  await click('enhance');
  await page.waitForSelector('#seek:enabled',renderWait);
  await page.goto(url+'/products/ditty/');
  await page.waitForSelector('.take button:enabled');
  await page.setViewportSize({width:1300,height:850});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1300);
  assert.equal(await page.locator('.devices .phone').count(),3);
});

test('landscape controls leave the whole preview visible and the keyboard leaves room for text',async t=>{
  const {page,click}=await open(t,url,360,640);
  for(const layout of ['classic','android']) {
    if(layout==='android') {
      await click('profile');
      await click('settings');
      await page.selectOption('#layout','android');
      // Opt in to the featured post for the landscape movie check below.
      await click('featured');
      assert.equal(await page.locator('#featured').getAttribute('aria-checked'),'true');
      await click('saveSettings');
      await page.waitForSelector('.bio');
    }
    await click('new');
    await page.setViewportSize({width:360,height:270});
    await page.fill('#message','I told the dog to fetch my phone. He brought a shoe!');
    assert((await page.locator('#message').boundingBox()).height>=48);
    await page.setViewportSize({width:844,height:390});
    await click('enhance');
    const bounds=async s=>page.locator(s).boundingBox();
    const stage=await bounds('.stage');
    const tabs=await bounds('.tabs');
    assert(Math.abs(stage.height-stage.width)<1);
    assert(stage.height>260 && stage.y+stage.height<391);
    assert(tabs.x>=stage.x+stage.width-1);
    await click('back');
    await page.waitForSelector('#message');
    await click('back');
    await page.waitForSelector('nav');
    await page.setViewportSize({width:360,height:640});
  }
  await page.setViewportSize({width:568,height:320});
  await click('home');
  await click('watch:featured');
  await waitVideo(page);
  assert((await page.locator('#player').boundingBox()).height>250);
});

test('Enhance saves the same credited WAV that drives the preview',async t=>{
  const {page,click}=await open(t);
  await click('new');
  await page.fill('#message','My cat is a rock star!');
  await click('singers');
  await click('singer:bright');
  const response=page.waitForResponse(r=>r.url().includes('/song/play.wav'),renderWait);
  await click('enhance');
  await page.waitForSelector('#seek:enabled',renderWait);
  assert.equal(await page.locator('.singingStatus').count(),0);
  const wav=await (await response).body();
  const saving=page.waitForEvent('download');
  await click('saveAudio');
  const saved=await saving;
  assert.equal(saved.suggestedFilename(),'ditty.wav');
  const copy=[];
  for await(const chunk of await saved.createReadStream()) copy.push(chunk);
  const audio=Buffer.concat(copy);
  assert.equal(audio.toString('ascii',0,4),'RIFF');
  assert.ok(audio.includes('voice: Ditty Revival Classic'));
  assert(audio.equals(wav),'audio file should be the original browser preview');
  await saved.delete();
});
