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

test('melody is moved into the female vocal range with chords to match', async () => {
  const q = new URLSearchParams({ text: 'Pizza pasta', song: 'twinkle' });
  const t = await (await fetch(`${base}/song/timing?${q}`, { headers })).json();
  // Twinkle's median note is F4 (65); the vocal center is 66, so +1 semitone.
  assert.equal(t.chords[0].chord, 'C#');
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
  const replay = await fetch(`${base}/song/play/${id}.wav`, { headers });
  assert.equal(replay.status, 200);
  assert.equal(Buffer.from(await replay.arrayBuffer()).length, wav.length);
});

test("original app's song ids resolve: exact, alias, mood fallback", async () => {
  const get = (song) => fetch(`${base}/song/timing?${new URLSearchParams({ text: 'hi there', song })}`, { headers });
  let res = await get('jinglebells');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-song-resolved'), null);
  res = await get('vivaldispringmicro');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('x-song-resolved'), /alias vivaldispring/);
  res = await get('bigpoppa'); // copyrighted in Ditty's catalog -> same-mood song
  assert.equal(res.status, 200);
  assert.match(res.headers.get('x-song-resolved'), /mood wacky/);
});

test('validation errors', async () => {
  let res = await fetch(`${base}/song/timing?song=twinkle`, { headers });
  assert.equal(res.status, 400);
  res = await fetch(`${base}/song/timing?text=hi&song=nope`, { headers });
  assert.equal(res.status, 404);
  res = await fetch(`${base}/song/play/abc123.wav`, { headers });
  assert.equal(res.status, 404);
});
