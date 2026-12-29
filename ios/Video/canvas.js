// Offscreen WebKit uses the editor's actual drawing routines and typefaces.
// Invoke from native code with structured arguments. A message is always data.
import { buildScene, drawFrame, FPS, SIZE } from '../../backend/src/video/scene.js';
import { FONT_FILES } from '../../backend/src/video/style.js';
import { lookById } from '../../backend/src/video/filters.js';
import { prepareWebM } from './webm.js';

globalThis.prepareCanvas = async ({timing, options, hasBackground, fonts, crop}) => {
  if (crop) return { ...await prepareWebM(crop, FPS, SIZE), fps: FPS };
  await Promise.all(Object.entries(FONT_FILES).map(async ([name, file]) => {
    const source = 'url(data:font/ttf;base64,' + fonts[file] + ') format("truetype")';
    const font = new FontFace(name, source);
    document.fonts.add(await font.load());
  }));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d');
  const scene = buildScene({
    ...timing,
    loop: options.loop || timing.loop,
    credit: timing.credit || options.credit,
  }, hasBackground);
  const matrix = lookById(options.look)?.matrix ?? [];
  globalThis.renderFrame = frame => {
    drawFrame(context, scene, frame / FPS);
    // Lossless transparency preserves shadows and antialiased text edges.
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
  };
  return { size: SIZE, fps: FPS, matrix };
};
