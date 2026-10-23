import { ACCENT_FONTS, PRIMARY_FONTS, fitSize, fonts, palettesFor, rng } from './style.js';

// Builds an ffmpeg filtergraph that draws a Ditty-style lyric video
// (REFERENCE_ANALYSIS.md sections 3-4): one animated word card per sung word,
// quick shape transitions, an end card with the whole message and a giant
// last word, and a corner watermark. Input 0 is the background video when
// `hasMedia`, otherwise a flat color is generated.

export const SIZE = 480;
export const FPS = 30;
const MARGIN = 20;
const MAX_W = SIZE - 2 * MARGIN;
const WATERMARK = process.env.WATERMARK ?? 'ditty revival';

const FUNCTION_WORDS = new Set(['a', 'an', 'the', 'i', 'to', 'of', 'and', 'is', 'so', 'it', 'in', 'on', 'at', 'my', 'me', 'be', 'or', 'we', 'you']);

// `message` is the text as typed (the end card shows it without the sung
// repeats that appear in timing.words).
// `credit` (optional) is a small line the voice's terms ask for, shown with
// the watermark.
export function buildScene({ timing, message, totalSec, hasMedia, seed, credit }) {
  const r = rng(seed);
  const F = fonts();
  const palette = r.pick(palettesFor(timing.mood));
  const [bg, accent, highlight, deep] = palette;
  const texts = new Map(); // text -> file name
  const textFile = (s) => {
    if (!texts.has(s)) texts.set(s, `t${texts.size}.txt`);
    return texts.get(s);
  };

  const statements = [];
  let cur = 'base';
  let n = 0;
  const chain = (filter) => {
    const next = `v${n++}`;
    statements.push(`[${cur}]${filter}[${next}]`);
    cur = next;
  };
  const shape = (color, w, h) => {
    const label = `s${n++}`;
    statements.push(`color=c=${color}:s=${Math.round(w)}x${Math.round(h)}:r=${FPS}:d=${totalSec.toFixed(3)}[${label}]`);
    return label;
  };
  const overlay = (src, x, y, a, b) => {
    const next = `v${n++}`;
    statements.push(`[${cur}][${src}]overlay=x='${x}':y='${y}':enable='${win(a, b)}'[${next}]`);
    cur = next;
  };
  const box = (x, y, w, h, color, a, b, thickness = 'fill') =>
    chain(`drawbox=x=${Math.round(x)}:y=${Math.round(y)}:w=${Math.round(w)}:h=${Math.round(h)}:color=${color}:t=${thickness}:enable='${win(a, b)}'`);
  const text = (font, s, { size, color = 'white', x = '(w-text_w)/2', y = '(h-text_h)/2', a, b, border }) => {
    let f = `drawtext=fontfile=${font.file}:textfile=${textFile(s)}:expansion=none:fontsize='${size}':fontcolor=${color}:x='${x}':y='${y}':enable='${win(a, b)}'`;
    if (border) f += `:borderw=${border.w}:bordercolor=${border.color}`;
    chain(f);
  };

  if (hasMedia) {
    statements.push(
      `[0:v]scale=${SIZE}:${SIZE}:force_original_aspect_ratio=increase,crop=${SIZE}:${SIZE},fps=${FPS},setsar=1,format=yuv420p,trim=duration=${totalSec.toFixed(3)},setpts=PTS-STARTPTS[base]`,
    );
  } else {
    statements.push(`color=c=${bg}:s=${SIZE}x${SIZE}:r=${FPS}:d=${totalSec.toFixed(3)},format=yuv420p[base]`);
  }

  // Word cards: each word stays up until the next one starts.
  const words = timing.words;
  const vocalEnd = words.length ? words[words.length - 1].endTime + 0.1 : 0;
  const cardColors = [bg, deep, highlight, accent];
  let lastColor = bg;
  words.forEach((w, i) => {
    const a = w.startTime;
    const b = i < words.length - 1 ? words[i + 1].startTime : vocalEnd;
    const label = w.word.toUpperCase();

    let textColor = 'white';
    if (!hasMedia) {
      const color = r.pick(cardColors.filter((c) => c !== lastColor));
      lastColor = color;
      box(0, 0, SIZE, SIZE, color, a, b);
      if (luminance(color) > 0.6) textColor = deep;
    }
    const pop = textColor === 'white' ? accent : highlight;

    if (r.next() < 0.45) transition(r.pick(['wipeLetter', 'curtains', 'slits', 'plus', 'ripple']), label, a);

    const font = F[r.pick(PRIMARY_FONTS)];
    const isSmall = FUNCTION_WORDS.has(w.word.toLowerCase());
    const anim = isSmall && r.next() < 0.5 ? 'label' : r.pick(['popin', 'slide', 'stack', 'grid', 'echo', 'glitch', 'vibrate', 'popin']);
    wordCard(anim, font, label, a, b, textColor, pop);
  });

  endCard(vocalEnd, totalSec);
  text(F.archivo, WATERMARK, { size: 16, color: 'white@0.9', x: 'w-text_w-14', y: 'h-text_h-12', a: 0, b: totalSec });
  if (credit) text(F.archivo, credit, { size: 11, color: 'white@0.75', x: '14', y: 'h-text_h-14', a: 0, b: totalSec });

  statements.push(`[${cur}]null[vout]`);
  return { graph: statements.join(';\n'), textFiles: [...texts].map(([s, file]) => ({ file, text: s })), fontFiles: Object.values(F).map((f) => f.file) };

  // --- word animations (moodDefs.json WordTweenAnimations, approximated) ---

  function wordCard(anim, font, label, a, b, color, pop) {
    const S = a.toFixed(3);
    const size = fitSize(font, label, MAX_W, 190);
    switch (anim) {
      case 'popin':
        text(font, label, { size: `${size}*if(lt(t-${S},0.05),0.55,if(lt(t-${S},0.1),1.12,1))`, color, a, b });
        break;
      case 'slide': {
        const dir = r.next() < 0.5 ? 1 : -1;
        text(font, label, { size, color, x: `(w-text_w)/2+if(lt(t-${S},0.12),${dir}*(${S}+0.12-t)*3200,0)`, a, b });
        break;
      }
      case 'stack': {
        const s = Math.min(size, Math.floor(SIZE / (3 * font.lineHeight * 0.95)));
        const step = s * font.lineHeight * 0.9;
        [-1, 0, 1].forEach((k, i) => {
          text(font, label, { size: s, color: i === 1 ? pop : color, y: `(h-text_h)/2+${(k * step).toFixed(1)}`, a: a + i * 0.05, b });
        });
        break;
      }
      case 'grid': {
        const s = fitSize(font, label, SIZE / 3 - 8, 60);
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3; col++) {
            const cx = (col + 0.5) * (SIZE / 3);
            const cy = (row + 0.5) * (SIZE / 3);
            text(font, label, { size: s, color: (row + col) % 2 ? pop : color, x: `${cx.toFixed(1)}-text_w/2`, y: `${cy.toFixed(1)}-text_h/2`, a: a + row * 0.04, b });
          }
        }
        break;
      }
      case 'echo':
        // Outline trails behind a solid word ("EMMY", "THEM" in the refs).
        [-14, -7].forEach((o, i) => {
          text(font, label, { size, color: `${color}@0`, x: `(w-text_w)/2+${o}`, y: `(h-text_h)/2+${o}`, a: a + i * 0.04, b, border: { w: 3, color: pop } });
        });
        text(font, label, { size, color, a: a + 0.08, b });
        break;
      case 'glitch':
        // RGB-split jitter ("SUBSCRIBE", "FUNNY").
        text(font, label, { size, color: '#FF2A2A@0.85', x: `(w-text_w)/2-6+if(lt(mod(n,4),2),3,-3)`, a, b: Math.min(b, a + 0.35) });
        text(font, label, { size, color: '#2BE8E0@0.85', x: `(w-text_w)/2+6-if(lt(mod(n,4),2),3,-3)`, a, b: Math.min(b, a + 0.35) });
        text(font, label, { size, color, a, b });
        break;
      case 'vibrate':
        text(font, label, { size, color, x: `(w-text_w)/2+9*sin((t-${S})*90)*max(0,1-(t-${S})*3)`, a, b });
        break;
      case 'label': {
        // Small caps on a colored bar ("ACTUALLY", "BLESSING").
        const s = 30;
        const tw = F.archivo.measure(label) * s;
        const bw = tw + 28;
        const bh = s * 1.5;
        box((SIZE - bw) / 2, (SIZE - bh) / 2, bw, bh, pop, a, b);
        text(F.archivo, label, { size: s, color: '#111111', a, b });
        const bar = shape(pop, bw * 0.8, 10);
        overlay(bar, `(W-w)/2+if(lt(t-${S},0.15),(${S}+0.15-t)*2000,0)`, `${((SIZE + bh) / 2 + 16).toFixed(0)}`, a, b);
        break;
      }
    }
  }

  // --- background transitions (moodDefs.json BackgroundAnimations, approximated) ---

  function transition(kind, label, a) {
    const S = a.toFixed(3);
    switch (kind) {
      case 'wipeLetter': {
        // Giant letter sweeping across (the big "E" in ref2).
        const letter = label[0];
        text(F.anton, letter, { size: 560, color: `${highlight}`, x: `w-(t-${S})*2600`, y: '(h-text_h)/2', a, b: a + 0.28 });
        break;
      }
      case 'curtains': {
        const left = shape(accent, SIZE / 2, SIZE);
        const right = shape(accent, SIZE / 2, SIZE);
        overlay(left, `-(t-${S})*3200`, '0', a, a + 0.16);
        overlay(right, `W/2+(t-${S})*3200`, '0', a, a + 0.16);
        break;
      }
      case 'slits':
        for (let k = 0; k < 6; k++) {
          const bar = shape(k % 2 ? accent : highlight, SIZE / 6, SIZE);
          overlay(bar, String(Math.round((k * SIZE) / 6)), `max(0,(t-${S}-${(k * 0.02).toFixed(2)})*3600)`, a, a + 0.3);
        }
        break;
      case 'plus': {
        const thick = [150, 80];
        thick.forEach((th, i) => {
          const t0 = a + i * 0.07;
          box(0, (SIZE - th) / 2, SIZE, th, accent, t0, t0 + 0.07);
          box((SIZE - th) / 2, 0, th, SIZE, accent, t0, t0 + 0.07);
        });
        break;
      }
      case 'ripple':
        [110, 250, 400].forEach((sz, i) => {
          const t0 = a + i * 0.05;
          box((SIZE - sz) / 2, (SIZE - sz) / 2, sz, sz, accent, t0, t0 + 0.06, 12);
        });
        break;
    }
  }

  // --- end card: whole message, last word huge, one accent word in script ---

  function endCard(a, b) {
    if (!words.length || b - a < 0.2) return;
    if (!hasMedia) box(0, 0, SIZE, SIZE, bg, a, b);
    const ink = !hasMedia && luminance(bg) > 0.6 ? deep : 'white';

    const all = message.map((w) => w.toUpperCase());
    const last = all.pop();
    const accentIndex = all.reduce((best, w, i) => (w.replace(/\W/g, '').length > (all[best] ?? '').replace(/\W/g, '').length ? i : best), -1);

    const body = F.archivo;
    const script = F[r.pick(ACCENT_FONTS)];
    const fontOf = (i) => (i === accentIndex ? script : body);

    // Greedy line wrap at a size where no line exceeds the width.
    let size = 46;
    let lines;
    for (; size >= 18; size -= 2) {
      lines = wrap(all, size);
      if (lines.length <= 5) break;
    }
    const lastFont = F.anton;
    const lastSize = fitSize(lastFont, last, MAX_W, 170);
    const lineStep = size * 1.08;
    const lastH = lastSize * 1.05;
    let y = (SIZE - (lines.length * lineStep + lastH)) / 2;

    for (const line of lines) {
      const widths = line.map((i) => fontOf(i).measure(all[i]) * size);
      const space = body.measure(' ') * size;
      let x = (SIZE - (widths.reduce((s, w) => s + w, 0) + space * (line.length - 1))) / 2;
      line.forEach((i, k) => {
        const isAccent = i === accentIndex;
        text(fontOf(i), all[i], { size: isAccent ? Math.round(size * 1.1) : size, color: isAccent ? accent : ink, x: x.toFixed(1), y: (y - (isAccent ? size * 0.12 : 0)).toFixed(1), a, b });
        x += widths[k] + space;
      });
      y += lineStep;
    }
    const S = a.toFixed(3);
    text(lastFont, last, { size: `${lastSize}*if(lt(t-${S},0.06),0.6,if(lt(t-${S},0.12),1.08,1))`, color: ink, y: y.toFixed(1), a, b });

    function wrap(list, s) {
      const out = [];
      let line = [];
      let width = 0;
      list.forEach((word, i) => {
        const wpx = fontOf(i).measure(word) * s;
        if (line.length && width + body.measure(' ') * s + wpx > MAX_W) {
          out.push(line);
          line = [];
          width = 0;
        }
        width += (line.length ? body.measure(' ') * s : 0) + wpx;
        line.push(i);
      });
      if (line.length) out.push(line);
      return out;
    }
  }
}

function win(a, b) {
  return `between(t,${a.toFixed(3)},${b.toFixed(3)})`;
}

function luminance(hex) {
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}
