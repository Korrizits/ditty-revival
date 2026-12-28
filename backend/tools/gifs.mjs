// Small, original, looping backgrounds for the offline GIF picker.
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { findFfmpeg } from '../src/ffmpeg.js';

import { createLoops, subjects } from '../src/video/loops.js';
const size = 128;
const canvas = createCanvas(size, size);
const c = canvas.getContext('2d');
c.scale(size/480,size/480);
const paint = createLoops(c, Path2D);
for (const name of Object.keys(subjects)) {
  const frames = [];
  for (let i=0; i<24; i++) {
    paint(name, i/24);
    frames.push(Buffer.from(canvas.data()));
  }
  const enc = spawnSync(findFfmpeg(), ['-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgba','-s','128x128','-r','12','-i','pipe:0',
    '-vf','split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none','-loop','0',
    join(import.meta.dirname,'../../web/gifs',name+'.gif')], { input:Buffer.concat(frames) });
  if (enc.status !== 0) throw Error(enc.stderr);
}
