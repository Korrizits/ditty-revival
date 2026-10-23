import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadCompat, loadSongs, resolveSong, toSongList } from './songs.js';
import { planRender, toTiming } from './timing.js';
import { RenderCache } from './render.js';
import { CONTENT_TYPES, FfmpegMissingError, transcode } from './audio.js';
import { renderVideo } from './video/render.js';

const MAX_TEXT_LENGTH = 500;
const MAX_MEDIA_BYTES = 50e6;
const MEDIA_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'image/gif': 'gif' };

// Routes match the original client's calls against apiUrl:
//   GET song/list
//   GET song/timing?text=&cleantext=&song=
//   GET song/play.{mp4|aac|wav}?text=&cleantext=&song=&language=
//   GET song/play/{id}.{mp4|aac|wav}
// plus the lyric video the original rendered on the phone:
//   GET|POST song/video.mp4?text=&cleantext=&song=   (POST body: background video/GIF)
export function createApp({ songsDir, apiKey, log = false } = {}) {
  const dir = songsDir ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'songs');
  const songs = loadSongs(dir);
  const compat = loadCompat(dir);
  const cache = new RenderCache();

  return createServer(async (req, res) => {
    const started = Date.now();
    if (log) {
      res.on('finish', () => {
        const song = res.getHeader('x-song-resolved');
        console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started} ms)${song ? ` [song: ${song}]` : ''}`);
      });
    }
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname.replace(/\/+$/, '');

      const isVideo = path === '/song/video.mp4';
      if (req.method !== 'GET' && !(req.method === 'POST' && isVideo)) {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }
      if (path === '/health') return sendJson(res, 200, { ok: true });

      // The original sent x-api-key on every call; only enforce it when configured.
      if (apiKey && req.headers['x-api-key'] !== apiKey) {
        return sendJson(res, 403, { error: 'Invalid x-api-key' });
      }

      if (path === '/song/list') return sendJson(res, 200, toSongList(songs));

      if (path === '/song/timing') {
        const plan = planFromQuery(url, songs, compat, res);
        if (plan.error) return sendJson(res, plan.status, { error: plan.error });
        return sendJson(res, 200, toTiming(plan));
      }

      let m = path.match(/^\/song\/play\.(mp4|aac|wav)$/);
      if (m) {
        const plan = planFromQuery(url, songs, compat, res);
        if (plan.error) return sendJson(res, plan.status, { error: plan.error });
        const wav = await cache.get(plan);
        return sendAudio(res, wav, m[1], plan.id);
      }

      if (isVideo) {
        const plan = planFromQuery(url, songs, compat, res);
        if (plan.error) return sendJson(res, plan.status, { error: plan.error });
        let background;
        if (req.method === 'POST') {
          const ext = MEDIA_TYPES[(req.headers['content-type'] ?? '').split(';')[0].trim()];
          if (!ext) return sendJson(res, 415, { error: `Background must be one of: ${Object.keys(MEDIA_TYPES).join(', ')}` });
          const data = await readBody(req, MAX_MEDIA_BYTES);
          if (!data) return sendJson(res, 413, { error: `Background larger than ${MAX_MEDIA_BYTES / 1e6} MB` });
          background = { data, ext };
        }
        const wav = await cache.get(plan);
        let mp4;
        try {
          mp4 = await renderVideo(plan, wav, { background });
        } catch (err) {
          if (err instanceof FfmpegMissingError) return sendJson(res, 501, { error: err.message });
          throw err;
        }
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': mp4.length, 'X-Render-Id': plan.id });
        return res.end(mp4);
      }

      m = path.match(/^\/song\/play\/([0-9a-f]+)\.(mp4|aac|wav)$/);
      if (m) {
        const wav = cache.byId(m[1]);
        if (!wav) return sendJson(res, 404, { error: 'Unknown or expired render id' });
        return sendAudio(res, wav, m[2], m[1]);
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Render failed' });
    }
  });
}

function planFromQuery(url, songs, compat, res) {
  const text = url.searchParams.get('text') ?? '';
  const cleanText = url.searchParams.get('cleantext') ?? '';
  const songId = url.searchParams.get('song') ?? '';

  if (!text.trim()) return { status: 400, error: 'Missing text' };
  if (text.length > MAX_TEXT_LENGTH) return { status: 400, error: `text longer than ${MAX_TEXT_LENGTH} characters` };
  const found = resolveSong(songs, compat, songId);
  if (!found) return { status: 404, error: `Unknown song: ${songId}` };
  const song = found.song;
  if (found.via !== 'exact') res?.setHeader('x-song-resolved', `${songId} (${found.via})`);

  const plan = planRender(song, text, cleanText);
  if (plan.numSyllables === 0) return { status: 400, error: 'Text has nothing singable' };
  return plan;
}

async function sendAudio(res, wav, format, id) {
  let body;
  try {
    body = await transcode(wav, format);
  } catch (err) {
    if (err instanceof FfmpegMissingError) return sendJson(res, 501, { error: err.message });
    throw err;
  }
  res.writeHead(200, {
    'Content-Type': CONTENT_TYPES[format],
    'Content-Length': body.length,
    'X-Render-Id': id,
  });
  res.end(body);
}

// Reads a request body, or returns null once it exceeds `limit` bytes.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        req.removeAllListeners('data');
        req.resume();
        resolve(null);
      } else {
        chunks.push(c);
      }
    });
    req.on('end', () => resolve(size > limit ? null : Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080);
  createApp({ apiKey: process.env.API_KEY, log: process.env.LOG_REQUESTS !== '0' }).listen(port, () => {
    console.log(`Ditty revival backend listening on http://localhost:${port}`);
  });
}
