import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FfmpegMissingError, runFfmpeg } from '../audio.js';
import { findFfmpeg } from '../ffmpeg.js';
import { toTiming } from '../timing.js';
import { FONTS_DIR } from './style.js';
import { FPS, buildScene } from './scene.js';
import { singerCredit } from '../synth/index.js';

// Renders the 480x480, 30 fps H.264/AAC clip Ditty produced on the phone,
// from a render plan and its mixed WAV. `background` is an optional user
// video or GIF ({ data: Buffer, ext: 'mp4' | 'mov' | 'webm' | 'gif' }).
export async function renderVideo(plan, wav, { background } = {}) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) throw new FfmpegMissingError();

  const timing = toTiming(plan);
  const scene = buildScene({
    timing,
    message: plan.messageWords.map((w) => w.word),
    totalSec: plan.totalSec,
    hasMedia: Boolean(background),
    seed: plan.id,
    credit: singerCredit(),
  });

  // ffmpeg runs inside the temp dir so font and text paths need no escaping.
  const dir = await mkdtemp(join(tmpdir(), 'ditty-video-'));
  try {
    await writeFile(join(dir, 'audio.wav'), wav);
    await writeFile(join(dir, 'graph.txt'), scene.graph);
    for (const { file, text } of scene.textFiles) await writeFile(join(dir, file), text);
    for (const f of new Set(scene.fontFiles)) await copyFile(join(FONTS_DIR, f), join(dir, f));

    const inputs = [];
    if (background) {
      const name = `background.${background.ext}`;
      await writeFile(join(dir, name), background.data);
      inputs.push(...(background.ext === 'gif' ? ['-ignore_loop', '0'] : ['-stream_loop', '-1']), '-i', name);
    }
    inputs.push('-i', 'audio.wav');
    const audioIndex = background ? 1 : 0;

    await runFfmpeg(
      ffmpeg,
      [
        '-y', '-loglevel', 'error',
        ...inputs,
        '-/filter_complex', 'graph.txt',
        '-map', '[vout]', '-map', `${audioIndex}:a`,
        '-t', plan.totalSec.toFixed(3),
        '-r', String(FPS),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
        '-movflags', '+faststart',
        'out.mp4',
      ],
      { cwd: dir },
    );
    return await readFile(join(dir, 'out.mp4'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
