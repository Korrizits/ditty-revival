import { hasLowercase, singledOut } from '../text.js';

// Measure ink instead of using fillText's horizontal compression. A narrow
// headline, a script overhang and a color emoji can have very different boxes.
const layouts = new WeakMap();
const cardSizes = new WeakMap();
const segmenter = new Intl.Segmenter(undefined, { granularity:'grapheme' });
const graphemes = word => Array.from(segmenter.segment(word), g => g.segment);

export function measure(ctx, text, font, size = 100) {
  ctx.font = size + 'px ' + font;
  const metrics = ctx.measureText(text);
  const left = metrics.actualBoundingBoxLeft;
  const right = metrics.actualBoundingBoxRight;
  return {
    width:Math.max(1, metrics.width, left + right),
    height:Math.max(1, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent),
    dy:(metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    dx:(left - right) / 2,
  };
}

// Single words in the later Ditty clips generally fill just over half the
// square, even when a condensed typeface and a wide font alternate. Fit
// actual glyphs inside the box, leaving short, narrow words room to grow.
export function cardSize(ctx, card) {
  const cached = cardSizes.get(card);
  if (cached?.ctx === ctx) return cached.size;
  const box = measure(ctx,card.label,card.font);
  const size = 100 * Math.min(273/box.width,170/box.height) * card.size;
  cardSizes.set(card,{ctx,size});
  return size;
}

// One of the block-letter treatments raises the O and puts a short
// underline beneath it. Measure the unbroken word first so this detail
// does not change its position, fitting or line breaks.
function raisedO(ctx,text,x,baseline,size) {
  const advance = ctx.measureText(text).width;
  const cap = ctx.measureText('H').actualBoundingBoxAscent;
  const width = ctx.measureText('O').width;
  let from = 0;
  ctx.save();
  ctx.textAlign = 'left';
  const left = x-advance/2;
  for (const match of text.matchAll(/O/g)) {
    const i = match.index;
    if (from<i) ctx.fillText(text.slice(from,i),left+ctx.measureText(text.slice(0,from)).width,baseline);
    const at = left+ctx.measureText(text.slice(0,i)).width;
    ctx.save();
    ctx.translate(at+width*.11,baseline-cap*.24);
    ctx.scale(.78,.76);
    ctx.fillText('O',0,0);
    ctx.restore();
    ctx.fillRect(at+.09*width,baseline-size*.12,width*.82,size*.12);
    from = i+1;
  }
  if (from<text.length) ctx.fillText(text.slice(from),left+ctx.measureText(text.slice(0,from)).width,baseline);
  ctx.restore();
}

export function print(ctx, text, font, size, color, x, y, width = 440, outline = 0) {
  let box = measure(ctx, text, font, size);
  if (box.width > width) {
    size *= width / box.width;
    box = measure(ctx,text,font,size);
  }
  if (ctx.textAlign === 'center') x += box.dx;
  if (outline) {
    ctx.lineWidth = outline;
    ctx.strokeStyle = color;
    ctx.strokeText(text, x, y + box.dy);
  } else {
    ctx.fillStyle = color;
    if (font==='archivo' && text.includes('O') && ctx.textAlign==='center') {
      raisedO(ctx,text,x,y+box.dy,size);
    } else ctx.fillText(text, x, y + box.dy);
  }
}

// A single unspaced message can include 140 characters. Keep emoji sequences
// whole and split only runs that would otherwise become tiny in a square.
export function wrapRun(text, limit = 17) {
  if (text.length <= limit) return [text];
  const letters = graphemes(text);
  if (letters.length <= limit) return [text];
  const length = Math.ceil(letters.length / Math.ceil(letters.length / limit));
  const pieces = [];
  for (let i = 0; i < letters.length; i += length) pieces.push(letters.slice(i,i+length).join(''));
  return pieces;
}

export function titleWords(text,brush=true) {
  const mixed = hasLowercase(text) && /\p{Lu}/u.test(text);
  const raw = text.trim().split(/\s+/);
  const message = raw.map(word => word.toUpperCase());
  let emphasis = mixed ? raw.findIndex(singledOut) : -1;
  if (brush && emphasis === -1 && message.length > 4) {
    const skip = /^(THE|THIS|THAT|THERE|JUST|WITH|YOUR|FROM|HAVE|WHAT|WHEN|THEN|WERE|EVERY|PARA|ESTA)$/;
    emphasis = message.findIndex((word,i) => i < message.length-1 &&
      !skip.test(word) && /^\p{L}{4,9}[!?,.]?$/u.test(word));
  }
  return { message, emphasis, mixed };
}

// Find balanced rows for a specific line count. If a word is too wide it
// still has a line of its own. Optimise the row widths before scaling the
// type, so an uneven last word never forces the whole title to shrink.
function rows(words,count,space) {
  const n = words.length;
  const widths = [0];
  for (const word of words) widths.push(widths.at(-1)+word.w+space);
  const ideal = widths[n]/count-space;
  const back = [];
  let costs = Array(n+1).fill(Infinity);
  costs[0] = 0;
  for (let k=1; k<=count; k++) {
    const line = Array(n+1).fill(Infinity);
    const starts = [];
    for (let j=k; j<=n-count+k; j++) {
      for (let i=j-1; i>=k-1; i--) {
        const w = widths[j]-widths[i]-space;
        const delta = (w-ideal)/ideal;
        const penalty = delta<0 && j===n ? .58 : 1;
        const score = costs[i]+penalty*delta**2;
        if (score<line[j]) {
          line[j] = score;
          starts[j] = i;
        }
      }
    }
    costs = line;
    back.push(starts);
  }
  const result = [];
  let end = n;
  for (let k=count-1; k>=0; k--) {
    const start = back[k][end];
    result.unshift({words:words.slice(start,end),width:widths[end]-widths[start]-space});
    end = start;
  }
  return result;
}

function sizeTitle(ctx,{message,emphasis,body,accent}) {
  const words = message.flatMap((word,index)=>wrapRun(word,15).map(text=>{
    const font = index===emphasis ? accent : body;
    const box = measure(ctx,text,font);
    return {text,font,w:box.width/100,h:box.height/100};
  }));
  if (!words.length) return [];
  const letters = words.reduce((sum,word)=>sum+graphemes(word.text).length,0);
  const width = Math.min(404,345+letters*.79);
  const height = words.length<=4 ? 279 : Math.min(397,128+3.22*letters);
  const space = body==='bebas' ? .19 : .225;
  const total = words.reduce((sum,w)=>sum+w.w+space,0);
  const maximum = words.length<=4 && letters<19 ? Math.min(words.length,2) : words.length;
  const count = Math.min(maximum,Math.max(1,Math.round(Math.sqrt(total*height/(width*.93)))));
  const lines = rows(words,count,space);
  const average = width*count/total;
  // On a long message each line almost touches both margins. A short
  // final phrase has more room to grow, up to the line-height limit.
  let block = 0;
  for (const [i,line] of lines.entries()) {
    const final = i===count-1;
    const h = Math.max(...line.words.map(word=>word.h));
    const cap = count===1 ? 173 : count<=3 ? 138 : 84;
    line.size = Math.min(width/line.width,cap/h,average*(final ? 1.65 : 1.28));
    line.height = line.size*h;
    block += line.height;
  }
  const gap = Math.min(16,block/count*.19);
  block += gap*(count-1);
  const scale = Math.min(1,height/block);
  let y = 231-block*scale/2;
  const output = [];
  for (const line of lines) {
    const size = line.size*scale;
    const centre = y+line.height*scale/2;
    let x = 240-line.width*size/2;
    for (const {text,font,w} of line.words) {
      const width = w*size;
      output.push({text,font,size,width,x:x+width/2,y:centre});
      x += width+space*size;
    }
    y += (line.height+gap)*scale;
  }
  return output;
}

export function layoutTitle(ctx, scene) {
  const cached = layouts.get(scene);
  if (cached?.ctx === ctx) return cached.runs;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const runs = sizeTitle(ctx,scene);
  ctx.restore();
  layouts.set(scene,{ctx,runs});
  return runs;
}
