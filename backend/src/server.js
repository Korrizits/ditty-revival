import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadSongs, toSongList } from './songs.js';
import { archiveRows } from './catalog.js';
import { planRender } from './timing.js';
import { RenderBusyError, RenderCache } from './render.js';
import { CONTENT_TYPES, FfmpegMissingError, transcode } from './audio.js';
import { subjects } from './video/loops.js';
import { lookById } from './video/filters.js';
import { serveWeb } from './web.js';
import { singerName, singerCredit } from './synth/index.js';
import { installedVoices, missingSinger, roleFor, voiceList } from './voices.js';
import { ImportError, LocalScores } from './import/song.js';
import { findFfmpeg } from './ffmpeg.js';
import { framing, prepareBackground, renderVideo, videoTiming } from './video/render.js';

const MAX_TEXT_LENGTH = 500;
const MAX_MEDIA_BYTES = 50e6;
const MEDIA_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'image/gif': 'gif', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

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
  const archive = archiveRows(songs);
  const aliases = new Map(archive.filter(row=>row.playableId && row.id!==row.playableId)
    .map(row=>[row.id,row.playableId]));
  const cache = new RenderCache();
  const local = new LocalScores(id=>cache.forgetSong(id));
  function lookup(id) {
    const song = local.get(id) ?? songs.get(id);
    if (song) return {song,via:'exact'};
    const alias = aliases.get(id);
    return alias ? {song:songs.get(alias),via:'alias '+alias} : null;
  }

  let videos = 0, imports = 0;
  const server = createServer(async (req, res) => {
    const started = Date.now();
    if (log) {
      res.on('finish', () => {
        const song = res.getHeader('x-song-resolved');
        console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.url.split('?')[0]} -> ${res.statusCode} (${Date.now() - started} ms)${song ? ` [song: ${song}]` : ''}`);
      });
    }
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname.replace(/\/+$/, '') || '/';
      if (await serveWeb(path, req, res)) return;
      res.setHeader('Cache-Control', 'no-store');

      const preview = path === '/media/loop.mp4';
      const isVideo = preview || path === '/song/video.mp4';
      const importing = path === '/song/import';
      const remove = path.match(/^\/song\/import\/(local-[0-9a-f]{32})$/);
      if (remove ? req.method !== 'DELETE' : preview || importing ? req.method !== 'POST'
        : req.method !== 'GET' && !(req.method === 'POST' && isVideo)) {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }
      if (path === '/health') return sendJson(res, 200, { ok: true });

      // The original sent x-api-key on every call; only enforce it when configured.
      if (apiKey && req.headers['x-api-key'] !== apiKey) {
        return sendJson(res, 403, { error: 'Invalid x-api-key' });
      }

      if (remove || importing) {
        if (req.headers['sec-fetch-site'] === 'cross-site') return sendJson(res,403,{error:'Use the local app to import songs.'});
        if (remove) {
          local.remove(remove[1]);
          return sendJson(res,200,{ok:true});
        }
        if (imports >= 2) throw new RenderBusyError();
        const type = req.headers['content-type'] || '';
        if (!/^multipart\/form-data;/i.test(type)) return sendJson(res,415,{error:'Choose a local melody file.'});
        imports++;
        const controller = new AbortController();
        res.once('close',()=>{ imports--; controller.abort(); });
        const data = await readBody(req,MAX_MEDIA_BYTES);
        if (!data) return sendJson(res,413,{error:'Keep your files under 50 MB combined.'});
        if (res.destroyed) return;
        const song = await local.add(data,type,controller.signal);
        return sendJson(res,200,{
          id:song._id,title:song.Song.title,artist:song.Song.artist,category:'My Songs',mood:song.Song.mood,
          tempo:song.melody.tempo,voice:roleFor(song)?.id,local:true,detail:song.detail,archive:song.reference?.id,
        });
      }

      if (path === '/studio') return sendJson(res, 200, {
        voice: singerName(), credit: singerCredit(), voices: voiceList(), video: Boolean(findFfmpeg()),
      });
      if (path === '/song/list') {
        const voices = installedVoices();
        const list = toSongList(songs);
        for (const row of list.data) row.voice = roleFor(songs.get(row.id), 'auto', voices)?.id;
        return sendJson(res, 200, list);
      }
      if (path === '/song/archive') {
        const voices = installedVoices();
        return sendJson(res, 200, {data:archive.map(row=>({
          ...row, voice:roleFor({reference:row}, 'auto', voices)?.id,
        }))});
      }

      if (path === '/song/timing') {
        const plan = planFromQuery(url, lookup, res);
        if (plan.error) return sendJson(res, plan.status, { error: plan.error });
        return sendJson(res, 200, videoTiming(plan));
      }

      const progress = path.match(/^\/song\/progress\/([0-9a-f]{16,24})$/);
      if (progress) return sendJson(res,200,{phase:cache.phase(progress[1])});

      let m = path.match(/^\/song\/play\.(mp4|aac|wav)$/);
      if (m) {
        const plan = planFromQuery(url, lookup, res);
        if (plan.error) return sendJson(res, plan.status, { error: plan.error });
        const controller = new AbortController();
        res.once('close',()=>controller.abort());
        const wav = await cache.get(plan,controller.signal);
        if (res.destroyed) return;
        return await sendAudio(res, wav, m[1], plan.id);
      }

      if (isVideo) {
        const crop = preview && framing(url.searchParams);
        if (preview && !crop) return sendJson(res,400,{error:'Invalid crop or trim range.'});
        if (videos >= 2) throw new RenderBusyError();
        const controller = new AbortController();
        videos++;
        res.once('close', () => { videos--; controller.abort(); });
        const plan = preview ? null : planFromQuery(url, lookup, res);
        if (plan?.error) return sendJson(res, plan.status, { error: plan.error });
        let background;
        if (req.method === 'POST') {
          const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
          if (!Object.hasOwn(MEDIA_TYPES, type)) return sendJson(res, 415, { error: `Background must be one of: ${Object.keys(MEDIA_TYPES).join(', ')}` });
          if (plan?.loop) return sendJson(res, 400, { error: 'Choose one background.' });
          const data = await readBody(req, MAX_MEDIA_BYTES);
          if (!data) return sendJson(res, 413, { error: `Background larger than ${MAX_MEDIA_BYTES / 1e6} MB` });
          if (!data.length) return sendJson(res, 400, { error: 'The background file is empty.' });
          background = { data, ext:MEDIA_TYPES[type] };
        }
        const wav = preview ? null : await cache.get(plan,controller.signal);
        let mp4;
        try {
          if (res.destroyed) return;
          mp4 = preview ? await prepareBackground(background, controller.signal, crop)
            : await renderVideo(plan, wav, { background, signal: controller.signal });
        } catch (err) {
          if (err instanceof FfmpegMissingError) return sendJson(res, 501, { error: err.message });
          if (res.destroyed) return;
          if (background && err.message.startsWith('ffmpeg failed')) return sendJson(res, 422, { error: 'Could not read that clip. Try another video, image or GIF.' });
          throw err;
        }
        if (plan) res.setHeader('X-Render-Id', plan.id);
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': mp4.length });
        return res.end(mp4);
      }

      m = path.match(/^\/song\/play\/([0-9a-f]+)\.(mp4|aac|wav)$/);
      if (m) {
        const wav = cache.byId(m[1]);
        if (!wav) return sendJson(res, 404, { error: 'Unknown or expired render id' });
        return await sendAudio(res, wav, m[2], m[1]);
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (res.destroyed) return;
      if (err instanceof RenderBusyError) return sendJson(res, 503, { error: err.message });
      if (err instanceof FfmpegMissingError) return sendJson(res, 501, { error:err.message });
      if (err instanceof ImportError) return sendJson(res, 422, { error:err.message });
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Render failed' });
    }
  });
  server.once('close', () => cache.close());
  return server;
}

function planFromQuery(url, lookup, res) {
  const text = url.searchParams.get('text') ?? '';
  const cleanText = url.searchParams.get('cleantext') ?? '';
  const songId = url.searchParams.get('song') ?? '';

  if (!text.trim()) return { status: 400, error: 'Missing text' };
  if (Math.max(text.length, cleanText.length) > MAX_TEXT_LENGTH) return { status: 400, error: `text longer than ${MAX_TEXT_LENGTH} characters` };
  const found = lookup(songId);
  if (!found) return { status: 404, error: `Unknown song: ${songId}` };
  const song = found.song;
  if (found.via !== 'exact') res?.setHeader('x-song-resolved', `${songId} (${found.via})`);

  const style = url.searchParams.get('style') || 'auto';
  if (!['auto', 'natural', 'hardtune', 'rap'].includes(style)) return { status: 400, error: 'Unknown singing style' };
  const selected = url.searchParams.get('voice') || 'auto';
  const voice = roleFor(song, selected);
  if (!voice && selected === 'auto' && singerName() === 'diffsinger') return {status:503,error:missingSinger(song)};
  if (!voice && selected !== 'auto') return { status: 400, error: 'Unknown or unavailable singer' };
  const plan = planRender(song, text, cleanText, style, voice);
  const loop = url.searchParams.get('loop');
  if (loop && loop !== 'auto' && !Object.hasOwn(subjects, loop)) return { status: 400, error: 'Unknown GIF' };
  plan.loop = loop;
  plan.look = url.searchParams.get('look') || 'fresh';
  if (!lookById(plan.look)) return {status:400,error:'Unknown video filter'};
  if (plan.numSyllables > 90) return { status: 400, error: 'Too many syllables. Shorten the message to fit the song.' };
  if (plan.numSyllables > plan.capacity) {
    const limit = plan.capacity+' syllable'+(plan.capacity===1?'':'s');
    return {status:400,error:'This clip fits '+limit+'. Shorten the message or choose a longer section.'};
  }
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
    req.on('aborted', () => reject(new Error('Upload cancelled')));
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
  const app = createApp({ apiKey: process.env.API_KEY, log: process.env.LOG_REQUESTS !== '0' });
  app.once('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is in use. Close the other server or set PORT to a different number.`
      : error.message);
    process.exitCode = 1;
  });
  app.listen(port, process.env.HOST ?? '127.0.0.1', () => {
    const url = `http://localhost:${app.address().port}/`;
    console.log(`Ditty Revival (${singerName()}) listening on ${url}`);
    if (process.platform === 'darwin' && process.argv.includes('--open')) {
      execFile('open', [url], error => {
        if (error) console.warn('Open ' + url + ' in your browser.');
      });
    }
  });
}
