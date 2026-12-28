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
    ctx.fillText(text, x, y + box.dy);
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

const isUpper = text => /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
export const singledOut = word => word.replace(/[^\p{L}]/gu,'').length > 1 && isUpper(word);

export function titleWords(text) {
  const mixed = /\p{Ll}/u.test(text) && /\p{Lu}/u.test(text);
  const raw = text.trim().split(/\s+/);
  const message = raw.map(word => word.toUpperCase());
  let emphasis = mixed ? raw.findIndex(singledOut) : -1;
  if (emphasis === -1 && message.length > 4) {
    const skip = /^(THE|THIS|THAT|THERE|JUST|WITH|YOUR|FROM|HAVE|WHAT|WHEN|THEN|WERE|EVERY|PARA|ESTA)$/;
    emphasis = message.findIndex((word,i) => i < message.length-1 &&
      !skip.test(word) && /^\p{L}{4,9}[!?,.]?$/u.test(word));
  }
  return { message, emphasis, mixed };
}

const WIDTH = 390, HEIGHT = 376;
function lineWidth(runs, gap) {
  return runs.reduce((sum, run)=>sum+run.w,0) + Math.max(0,runs.length-1)*gap;
}

// Pick line breaks that balance the centered block without leaving a single
// short word on a line of its own. The final line has its own scale.
function rows(runs, gap, width) {
  const table = new Array(runs.length+1);
  table[runs.length] = { cost:0, lines:[] };
  for (let i = runs.length - 1; i >= 0; i--) {
    let used = 0;
    for (let j = i; j < runs.length; j++) {
      used += runs[j].w + (j > i ? gap : 0);
      if (used > width && j > i) break;
      const cost = (width-used)**2 + table[j+1].cost;
      if (!table[i] || cost < table[i].cost) {
        table[i] = { cost, lines:[runs.slice(i,j+1), ...table[j+1].lines] };
      }
    }
  }
  return table[0].lines;
}

function buildRuns(ctx, message, emphasis, body, accent, display) {
  const words = message.flatMap((word,i) => wrapRun(word).map(text=>({text,index:i})));
  const simple = words.length <= 4 && emphasis < 0;
  let finalLength = 1;
  if (simple && words.length >= 3) {
    const parts = words.map(word=>measure(ctx,word.text,display).width);
    const upper = parts.slice(0,-2).reduce((a,b)=>a+b,0);
    // Short social messages often have two almost equally wide lines.
    if (upper >= .55*(parts.at(-1)+parts.at(-2))) finalLength = 2;
  }
  const split = words.length - finalLength;
  const top = words.slice(0,split).map(({text,index})=>{
    const font = index===emphasis ? accent : simple ? display : body;
    const box = measure(ctx,text,font);
    return {text,font,w:box.width/100,h:box.height/100};
  });
  const last = words.slice(split).map(w=>w.text).join(' ');
  const font = words.length === 1 && last.length > 7 ? 'montserrat' : display;
  const box = measure(ctx,last,font);
  const final = {text:last,font,w:box.width/100,h:box.height/100};
  return {top,final,simple};
}

function sizeTitle(ctx, scene) {
  const { message, emphasis, body, accent, display } = scene;
  const {top,final,simple} = buildRuns(ctx,message,emphasis,body,accent,display);
  const maxLast = Math.min(WIDTH/final.w, (top.length ? 136 : 178) / final.h);
  const maxSize = Math.min(simple ? 118 : body === 'bebas' ? 85 : 67, ...top.map(run=>WIDTH/run.w));
  let chosen;
  for (let size = maxSize; size > 6; size -= 1) {
    const space = body==='bebas' ? .21 : .25;
    const lines = rows(top,space,WIDTH / size);
    const gap = size * .18;
    const heights = lines.map(line=>size * Math.max(.72,...line.map(run=>run.h)));
    const upperHeight = heights.reduce((sum,height)=>sum+height+gap,0);
    const lastSize = Math.min(maxLast,top.length ? size*(simple?2.6:3.4) : Infinity);
    const height = upperHeight + lastSize * final.h;
    chosen = {size, lines, gap, space, heights, lastSize, height};
    if (height <= HEIGHT) break;
  }
  const {size, lines, gap, space, heights, lastSize, height} = chosen;
  const output = [];
  let y = 232 - height/2;
  for (const [i,line] of lines.entries()) {
    let x = 240 - lineWidth(line,space)*size/2;
    for (const run of line) {
      const width = run.w * size;
      output.push({text:run.text,font:run.font,size,width,x:x+width/2,y:y+heights[i]/2});
      x += width + space*size;
    }
    y += heights[i] + gap;
  }
  output.push({text:final.text,font:final.font,size:lastSize,width:lastSize*final.w,x:240,y:y+lastSize*final.h/2});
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
