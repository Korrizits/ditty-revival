import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

let server;
let base;

before(async () => {
  server = createApp({ apiKey: 'test-key' });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

const headers = { 'x-api-key': 'test-key' };

test('embedded servers never enable the standalone web update endpoint',async () => {
  assert.equal((await (await fetch(base+'/studio',{headers})).json()).webUpdates,undefined);
  assert.equal((await fetch(base+'/web-update',{headers})).status,404);
});

test('the app, launcher icons and shortcuts work before the API key is entered', async () => {
  const response = await fetch(base + '/ditty.webmanifest');
  assert.equal(response.headers.get('content-type'), 'application/manifest+json');
  const manifest = await response.json();
  for (const item of manifest.icons) {
    const icon = await fetch(base + item.src);
    assert.equal(icon.headers.get('content-type'), item.type);
    if (item.type !== 'image/png') continue;
    const bytes = Buffer.from(await icon.arrayBuffer());
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), item.sizes);
  }
  for (const path of [manifest.start_url, ...manifest.shortcuts.map(item => item.url)]) {
    const page = await fetch(base + path);
    assert.ok(page.ok, path);
    assert.match(await page.text(), /rel="manifest" href="\/ditty.webmanifest"/);
  }
});

test('rejects a wrong api key', async () => {
  const res = await fetch(`${base}/song/list`, { headers: { 'x-api-key': 'nope' } });
  assert.equal(res.status, 403);
});

test('song/list returns the SongList shape', async () => {
  const body = await (await fetch(`${base}/song/list`, { headers })).json();
  assert.ok(Array.isArray(body.data));
  const twinkle = body.data.find((s) => s.id === 'twinkle');
  assert.equal(twinkle.title, 'Twinkle Twinkle Little Star');
  assert.ok(twinkle.category && 'mood' in twinkle && 'artist' in twinkle);
  assert.equal(body.data.find((s) => s.id === 'jinglebells').category, 'Holiday');
  assert.equal(body.data.find((s) => s.id === 'furelise').category, 'Classical');
});

test('song/timing returns the Timing shape', async () => {
  const q = new URLSearchParams({ text: 'Pizza, pasta!', song: 'twinkle' });
  const res = await fetch(`${base}/song/timing?${q}`, { headers });
  assert.equal(res.status, 200);
  const t = await res.json();
  for (const key of ['tempo', 'spb', 'id', 'title', 'chords', 'text', 'mood', 'words']) assert.ok(key in t, key);
  // Short messages are filled Ditty-style: each sentence's last word repeated.
  assert.deepEqual(t.words.slice(0, 5).map((w) => w.word), ['Pizza', 'Pizza', 'Pizza', 'pasta', 'pasta']);
  assert.equal(t.words[t.words.length - 1].isEnd, true);
  for (let i = 1; i < t.words.length; i++) assert.ok(t.words[i - 1].endTime <= t.words[i].startTime);
  for (const key of ['word', 'pos', 'breathMark', 'isEnd', 'startTime', 'endTime', 'noteLength']) {
    assert.ok(key in t.words[0], key);
  }
});

test('chords run through the vocal and the end-card outro', async () => {
  const long = Array.from({ length: 20 }, () => 'la').join(' ');
  const q = new URLSearchParams({ text: long, song: 'twinkle' });
  const t = await (await fetch(`${base}/song/timing?${q}`, { headers })).json();
  const lastWord = t.words[t.words.length - 1];
  assert.equal(t.chords[t.chords.length - 1].endTime, t.duration);
  assert.ok(Math.abs(t.duration - lastWord.endTime - 3.5) < 0.01);
});

test('catalog keys and tempos apply to melody and accompaniment together', async () => {
  const q = new URLSearchParams({ text: 'Pizza pasta', song: 'twinkle' });
  const t = await (await fetch(`${base}/song/timing?${q}`, { headers })).json();
  assert.equal(t.chords[0].chord, 'G');
  assert.equal(t.tempo, 66);
});

test('cleantext is what gets sung', async () => {
  const q = new URLSearchParams({ text: 'darn it', cleantext: '**** it', song: 'twinkle' });
  const t = await (await fetch(`${base}/song/timing?${q}`, { headers })).json();
  assert.equal(t.text, '**** it');
});

test('song/play.wav returns audio and replays by id', async () => {
  const q = new URLSearchParams({ text: 'Happy birthday to you', song: 'twinkle', language: 'en' });
  const res = await fetch(`${base}/song/play.wav?${q}`, { headers });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'audio/wav');
  const wav = Buffer.from(await res.arrayBuffer());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.ok(wav.length > 44 + 22050); // more than a second of audio

  const id = res.headers.get('x-render-id');
  const phaseUrl = base+'/song/progress/'+id;
  assert.equal((await fetch(phaseUrl)).status,403);
  assert.deepEqual(await (await fetch(phaseUrl,{headers})).json(),{phase:'ready'});
  const replay = await fetch(`${base}/song/play/${id}.wav`, { headers });
  assert.equal(replay.status, 200);
  assert.ok(Buffer.from(await replay.arrayBuffer()).equals(wav));
});

test('archive identifiers resolve to the advertised score or return 404', async () => {
  const get = (song) => fetch(`${base}/song/timing?${new URLSearchParams({ text: 'hi there', song })}`, { headers });
  let res = await get('jinglebells');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-song-resolved'), null);
  res = await get('vivaldispringmicro');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-song-resolved'), null);
  assert.ok((await res.json()).duration<10);
  res = await get('beethoven5th_trigger');
  assert.match(res.headers.get('x-song-resolved'), /alias beethoven5th/);
  res = await get('bigpoppa');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('x-song-resolved'), null);
});

test('validation errors', async () => {
  let res = await fetch(`${base}/song/timing?song=twinkle`, { headers });
  assert.equal(res.status, 400);
  res = await fetch(`${base}/song/timing?text=hi&song=nope`, { headers });
  assert.equal(res.status, 404);
  res = await fetch(`${base}/song/play/abc123.wav`, { headers });
  assert.equal(res.status, 404);
});

test('only installed singers are selectable and the timing credits the selected voice', async t => {
  const status = await (await fetch(base+'/studio', {headers})).json();
  const text = 'I love my cat';
  const get = (voice, style = 'auto') => fetch(base+'/song/timing?'+new URLSearchParams({
    voice, style, song:'textmeback', text,
  }),{headers});
  assert.equal((await get('not-installed')).status, 400);
  assert.equal((await get('auto','not-a-style')).status, 400);
  if (!status.voices.length) return t.skip('Using an external singer or the fallback synth');
  const auto = await (await get('auto')).json();
  const ids = new Set();
  for (const {id,credit} of status.voices) {
    const take = await (await get(id)).json();
    assert.equal(take.voice, id);
    assert.equal(take.credit, credit);
    assert.equal(take.id.slice(0,8), auto.id.slice(0,8));
    assert.equal(take.duration,auto.duration);
    assert.deepEqual(take.words.map(w=>w.word),auto.words.map(w=>w.word));
    ids.add(take.id);
  }
  assert.equal(ids.size, status.voices.length);
  assert.ok(ids.has(auto.id));
  const natural = await (await get(auto.voice,'natural')).json();
  const hard = await (await get(auto.voice,'hardtune')).json();
  assert.notEqual(natural.id,hard.id);
  assert.equal(hard.style,'hardtune');
});
