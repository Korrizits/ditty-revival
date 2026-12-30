// The browser and MP4 encoder seek the same choreography by song time.
import { lettering, palettesFor, rng } from './style.js';
import { createLoops, matchSubject } from './loops.js';
import { cardSize, layoutTitle, print, titleWords, wrapRun } from './title.js';
import { wordmark } from './wordmark.js';
import { singledOut } from '../text.js';

export const SIZE = 480;
export const FPS = 30;
const white = '#fff';
const black = '#100b1c';
// A 2018 footage grid holds the type still and swaps the ink in three
// steps. Each row of nine colors describes one complete frame.
const gridInk = ['#090504','#ec6100','#f04100','#ea8300'];
const gridFrames = [
  [1,0,0, 0,2,1, 1,0,0],
  [0,1,0, 1,1,0, 0,2,0],
  [0,3,2, 3,1,2, 2,0,3],
];
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => 1 - (1 - clamp(x)) ** 3;
const pop = x => 1 + (clamp(x) - 1) ** 2 * (2.6 * (clamp(x) - 1) + 1.6);
const basic = ['pop','fly','bounce','slide','zoom','reveal','offset','inout','unwipe','center'];
const effects = ['echo','stack','glitch','grid','shake','vibrate','flash','flyby','data','poster','expand','trail'];
const footage = ['pop','fly','bounce','zoom','offset','center','reveal','stack','glitch','glitch','poster','expand','trail','grid','slide'];
const shapes = ['wheel','cross','bars','plus','square','slits','target','dots','curtain','asterisk','rain','crossSlits','tiles','ball','ripple'];
const small = /^(the|it|at|of|is|by|a|to|my|i|on|in|and|an|me|are|la|el|de|mi|tu|yo|un|y|por|con|es)$/i;
function bright(color) {
  const n = parseInt(color.slice(1), 16);
  return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 > 180;
}

function chooseMove(r,word,loud,previous,duration,media) {
  if (loud) return 'loud';
  if (word.length > 13) return 'pop';
  if (media) return r.pick(footage.filter(m=>m!==previous && (m!=='grid' || word.length<=5)));
  if (duration < .19) return r.pick(['pop','offset','bounce','center']);
  if (small.test(word) && r.next() < .24) return 'label';
  if (word.length >= 5 && r.next() < .06) return 'label';
  const pool = r.next() < .28 ? effects : basic;
  const move = r.pick(pool.filter(m => m !== previous));
  if (word.length > 7 && ['grid','stack','data'].includes(move)) return 'unwipe';
  return move;
}

export function buildScene(timing, hasMedia = false) {
  const loop = timing.loop;
  hasMedia ||= Boolean(loop);
  let active = loop === 'auto' ? (matchSubject(timing.text) ?? 'disco') : loop;
  const r = rng(timing.id);
  const palette = r.pick(palettesFor(timing.mood));
  const { body, accent, brush } = lettering(timing.mood, r);
  // Some footage performances cut directly between full-size words for
  // the entire phrase. Pick this treatment once so even fast beats align.
  // Use the seed directly to preserve existing animated sequences.
  const cuts = hasMedia && (parseInt(String(timing.id).slice(0, 8), 16) & 1) === 1;
  const { message, mixed, emphasis } = titleWords(timing.text,brush);
  const release = timing.words.at(-1).endTime;
  // Some late clips sustain the final word over the backing before
  // dissolving to the message. Give longer messages more reading time.
  const reading = Math.min(3.45,1.08+message.length*.115);
  const hold = Math.max(.08,Math.min(2.35,(timing.duration ?? release)-release-reading));
  const ending = release+hold;
  let prev = palette[0], previousMove;
  const cards = timing.words.map(({ word, display:spelling, startTime: start, endTime }, i) => {
    const next = timing.words[i + 1]?.startTime ?? ending;
    // Let the background play by itself in an instrumental break.
    const end = i===timing.words.length-1 || next-endTime<.32 ? next : endTime+.08;
    const bg = prev = r.pick(palette.filter(c => c !== prev));
    const ink = !hasMedia && bright(bg) ? black : white;
    const contrasting = palette.filter(c => c !== bg && bright(bg) !== bright(c));
    const color = r.pick(contrasting.length ? contrasting : palette.filter(c=>c !== bg));
    const loud = mixed && singledOut(word);
    const label = (spelling ?? word).toUpperCase();
    const font = emphasis>=0 && label===message[emphasis] ? accent : body;
    const move = previousMove = cuts && !loud ? 'cut' : chooseMove(r, word, loud, previousMove, end-start, hasMedia);
    if (loop === 'auto') active = matchSubject(word) ?? active;
    return {
      loop:active, start, end, last:i===timing.words.length-1, label, lines:wrapRun(label,13), bg, ink, color, font, move,
      direction:r.next() > .5 ? 1 : -1, size:.98 + .04*r.next(),
      shape:!hasMedia && r.next()<.60 ? r.pick(shapes) : null,
    };
  });
  return { cards, palette, hasMedia, ending, spb:timing.spb, body, accent, message, emphasis,
    credit:timing.showCredit===false ? null : timing.credit, watermark:timing.watermark ?? 'ditty.it' };
}

function circle(ctx,x,y,r) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fill();
}

function shape(ctx, name, p, color, bg) {
  ctx.save();
  ctx.translate(240, 240);
  ctx.fillStyle = color;
  const v = 1 - ease(p);
  switch (name) {
    case 'wheel':
      ctx.rotate(p * 1.5);
      for (let k = 0; k < 10; k++) {
        ctx.rotate(Math.PI / 5);
        ctx.beginPath();
        ctx.lineTo(0, 0);
        ctx.lineTo(-65*v, 380);
        ctx.lineTo(65*v, 380);
        ctx.fill();
      }
      break;
    case 'asterisk':
    case 'cross':
    case 'plus': {
      const spokes = name === 'asterisk' ? 5 : 2;
      ctx.rotate((name === 'cross' ? .785 : 0) + v * .5);
      for (let i=0;i<spokes;i++) {
        ctx.rotate(Math.PI/spokes);
        const width = (spokes===2 ? 145 : 60)*v;
        ctx.fillRect(-width,-340,2*width,680);
      }
      break;
    }
    case 'tiles':
    case 'dots':
      for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
        const radius = 56*(1-ease(p*1.65-.05*(j+k+6)));
        if (name === 'dots') circle(ctx,j*80,k*80,radius);
        else ctx.fillRect(j*80-radius,k*80-radius,radius*2,radius*2);
      }
      break;
    case 'ripple':
    case 'square':
    case 'target':
      ctx.rotate(p * 1.6);
      for (let i = 3; i >= 1; i--) {
        const radius = (i+1)*95*(name === 'ripple' ? 1-ease(p*1.6-(3-i)*.25) : v);
        ctx.fillStyle = i%2 ? color : bg;
        if (name === 'target') circle(ctx,0,0,radius);
        else ctx.fillRect(-radius,-radius,radius*2,radius*2);
      }
      break;
    case 'rain':
      for (let i=0;i<44;i++) {
        const fall = (i*83%313+80)*(1-p);
        ctx.fillRect((i*157)%490-245,280-1.65*fall,9,fall*.18);
      }
      break;
    case 'ball':
      circle(ctx,-285+570*p,155-345*Math.abs(Math.sin(p*Math.PI*2)),64*(1-p));
      break;
    case 'curtain':
      ctx.fillRect(-240,-240,240*v,480);
      ctx.fillRect(240*(1-v),-240,240*v,480);
      break;
    case 'crossSlits':
      ctx.rotate(Math.PI/4);
      for (let i=0;i<2;i++) {
        for (let k=-1;k<=1;k++) ctx.fillRect(k*142-62*v,-340,124*v,680);
        ctx.rotate(Math.PI/2);
      }
      break;
    default:
      if (name === 'bars') ctx.rotate(Math.PI / 2);
      for (let i=0; i<8; i++) ctx.fillRect(-240+60*i,-240+(i%2?1:-1)*480*(1-v),61,480);
  }
  ctx.restore();
}

function shadow(ctx, media) {
  if (!media) return;
  ctx.shadowColor = '#100b1cbe';
  ctx.shadowOffsetY = 3;
  ctx.shadowBlur = 6;
}

function drawCard(ctx, card, elapsed, media) {
  const { label, lines, ink, bg, color, font, direction, move } = card;
  const duration = card.end - card.start;
  const t = elapsed / Math.min(.19, duration * .53);
  const p = elapsed / duration;
  const v = move==='cut' ? 0 : 1 - ease(t);
  const out = card.last ? 0 : 1 - ease((duration-elapsed)/Math.min(.10, duration*.25));
  const size = cardSize(ctx,card);
  if (card.shape && t < 1.35) shape(ctx, card.shape, t/1.35, color, bg);
  shadow(ctx,media);
  const word = (x=240, y=240, c=ink, s=size, width=396, stroke=0) => print(ctx,label,font,s,c,x,y,width,stroke);
  if (lines.length > 1) {
    const step = Math.min(37, 376/lines.length)*(1-.35*v);
    for (let i=0;i<lines.length;i++) {
      print(ctx,lines[i],'montserrat',step*.91,ink,240,240+(i-(lines.length-1)/2)*step,410);
    }
    return;
  }
  switch (move) {
    case 'cut': word(); break;
    case 'loud': {
      ctx.translate(240,240);
      ctx.rotate(-.06+.13*v);
      const pulse = .98 + .045*Math.cos(elapsed*20) + .7*v;
      ctx.scale(pulse,pulse);
      print(ctx,label,'anton',191,black,4,6,390,14);
      print(ctx,label,'anton',191,'#ffe430',0,0,390);
      break;
    }
    case 'stack': {
      const distance = 156*ease(t+.15);
      const scale = Math.min(size,128);
      word(240,240-distance,ink,scale);
      word(240,240,ink,scale);
      word(240,240+distance,color,scale);
      break;
    }
    case 'trail':
    case 'expand': {
      // Shadows separate during the attack, then converge on a single
      // sharp word. Opacity is relative to the enclosing crossfade.
      const fade = 1-clamp(elapsed/Math.min(duration*.88,.37));
      if (fade>0) {
        ctx.save();
        const opacity = ctx.globalAlpha;
        ctx.shadowColor = 'transparent';
        for (let i=4; i>0; i--) {
          ctx.globalAlpha = opacity*fade*(5-i)*.13;
          const shift = i*direction*fade;
          word(240-shift*(move==='trail' ? 19 : 49),
            240+(move==='trail' ? 11*shift : 0));
          if (move==='expand') word(240+shift*49);
        }
        ctx.restore();
      }
      word();
      break;
    }
    case 'poster': {
      const entrance = clamp(elapsed/Math.min(.32,duration*.8));
      if (entrance<1) {
        ctx.save();
        ctx.globalAlpha *= .63*(1-entrance);
        ctx.shadowColor = 'transparent';
        const scale = 3.2+4*entrance;
        word(240+direction*(entrance-.35)*320,240,ink,size*scale,2600);
        ctx.restore();
      }
      word();
      break;
    }
    case 'grid':
      if (media) {
        const frame = gridFrames[p<.10 ? 0 : p<.55 ? 1 : 2];
        ctx.shadowColor = 'transparent';
        for (let i=0;i<9;i++) {
          word(80+i%3*160,80+Math.floor(i/3)*160,gridInk[frame[i]],88,132);
        }
        break;
      }
      for (let i=0;i<9;i++) {
        const row = Math.floor(i/3);
        word(80+i%3*160+(row%2?-1:1)*120*v,85+row*151,i%2?color:ink,77,144);
      }
      break;
    case 'echo':
      for (let i=3;i;i--) word(240-i*(6+14*v),240-i*(7+15*v),color,size,385,3);
      word();
      break;
    case 'glitch': {
      const x = 3.5+Math.sin(elapsed*78)*2.5;
      ctx.shadowColor = 'transparent';
      word(240-x,242,'#ff2844');
      word(240+x,238,'#24fba0');
      word();
      break;
    }
    case 'label': {
      ctx.fillStyle = color;
      const w = Math.min(387,70+34*label.length);
      ctx.fillRect(240-w/2,205,w,70);
      ctx.fillRect(240-w/2+340*v,286,w,6);
      print(ctx,label,'montserrat',51,bright(color)?black:white,240,240,w-24);
      break;
    }
    case 'data':
      if (t < 1) {
        const step = Math.floor(t*(label.length+2));
        const scrambled = Array.from(label,(letter,i)=>i<step ? letter : String.fromCharCode(65+(i*7+step*11)%26)).join('');
        print(ctx,scrambled,font,size,ink,240,240,396);
      } else word();
      break;
    case 'vibrate': {
      const s = 1+.05*Math.sin(elapsed*61)*Math.max(0,1-elapsed);
      word(240,240,ink,size*s,396*s);
      break;
    }
    case 'flash':
      // One accent moving through the letterforms, without strobing the frame.
      word();
      ctx.beginPath();
      ctx.rect(510*clamp(p*2)-82,0,79,480);
      ctx.clip();
      word(240,240,color);
      break;
    case 'flyby':
      word(240+direction*(390*v-400*out+25*(.5-p)));
      break;
    case 'center':
      word(240+Math.pow(v,1.45)*470*direction,240+v*130);
      break;
    case 'shake': word(240+Math.sin(elapsed*93)*13*(1-clamp(elapsed*3))); break;
    case 'slide': word(240+380*direction*v); break;
    case 'fly': word(240,240+320*direction*v); break;
    case 'unwipe':
    case 'reveal':
      ctx.beginPath();
      if (move === 'reveal') ctx.rect(0,0,480*(1-v),480);
      else ctx.rect(0,240*v,480,480*(1-v));
      ctx.clip();
      word();
      break;
    default: {
      ctx.translate(240+ (move==='offset'?162*v*direction:0),240);
      let scale = .5+.5*pop(t);
      if (move === 'zoom') scale=1+3*v;
      if (move === 'inout') scale=(1-.7*v)*(1-.87*out);
      if (move === 'bounce') ctx.rotate(direction*.23*Math.sin(t*3.8)*(1-clamp(t/2)));
      ctx.scale(scale,scale);
      word(0,0);
    }
  }
}

function endCard(ctx, scene) {
  const { hasMedia } = scene;
  const ink = hasMedia ? white : scene.cards.at(-1).ink;
  if (hasMedia) shadow(ctx,true);
  for (const run of layoutTitle(ctx,scene)) {
    print(ctx,run.text,run.font,run.size,ink,run.x,run.y,run.width+1);
  }
}

const loopPainters = new WeakMap();

export function drawFrame(ctx, scene, time, Paths = globalThis.Path2D) {
  const { cards, palette, hasMedia } = scene;
  const current = cards.findLast(c => c.start <= time);
  const card = current && time < current.end ? current : null;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const loop = (current ?? cards[0])?.loop;
  if (loop) {
    if (!loopPainters.has(ctx)) loopPainters.set(ctx, createLoops(ctx, Paths));
    loopPainters.get(ctx)(loop, (time / (scene.spb * 4)) % 1);
  } else if (!hasMedia) {
    ctx.fillStyle = card?.bg ?? (time>=scene.ending ? cards.at(-1).bg : palette[0]);
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  ctx.save();
  if (card) drawCard(ctx,card,time-card.start,hasMedia);
  else if (time>=scene.ending) {
    const mix = clamp((time-scene.ending)/.16);
    if (mix<1) {
      const last = cards.at(-1);
      ctx.save();
      ctx.globalAlpha = 1-mix;
      drawCard(ctx,last,last.end-last.start,hasMedia);
      ctx.restore();
    }
    ctx.globalAlpha = mix;
    endCard(ctx,scene);
  } else if (!hasMedia) {
    const beat = time/scene.spb;
    const i = Math.floor(beat);
    shape(ctx, shapes[i % shapes.length], (beat-i)*.75, palette[1+i%3], palette[0]);
  }
  ctx.restore();
  ctx.shadowColor = '#1115';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.textAlign = 'right';
  if (scene.watermark==='ditty.it') wordmark(ctx);
  else if (scene.watermark) print(ctx, scene.watermark, 'montserrat', 25, white, 466, 453, 200);
  if (scene.credit) {
    ctx.textAlign = 'left';
    print(ctx, scene.credit, 'montserrat', 12, white, 12, 456, 242);
  }
  ctx.restore();
}
