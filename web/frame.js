import { btn, icon } from './ui.js';
import { backgroundClip, mediaType } from './media.js';

const clamp = (v, low=0, high=1) => Math.max(low, Math.min(high,v));
const clock = seconds => Math.floor(seconds/60)+':'+(seconds%60).toFixed(1).padStart(4,'0');

function controls(video, portrait) {
  return '<section class="frameEdit'+(portrait?' portrait':'')+'">'+
    '<header>'+btn('close','arrow-left','Cancel edit')+'<h1>'+(portrait?'Profile photo':'Edit background')+'</h1><button class="apply" disabled>Done</button></header>'+
    '<div class="scroll"><div class="cropSquare" tabindex="0" role="group" aria-label="Reposition with arrow keys">'+
      (video?'<video playsinline muted preload="auto"></video>':'<img alt="Crop preview" draggable="false">')+
      '<i class="spin"></i></div>'+
    '<div class="adjust"><div class="instructions"><span>Drag to reposition</span><button class="reset">Reset</button></div>'+
    '<label>Zoom<input id="zoom" type="range" min="1" max="3" step="0.01" value="1"><output>1.0×</output></label>'+
    (video?'<div class="trim"><div class="rangeTitle">Loop <button aria-label="Play loop">'+icon('play')+'</button><span></span></div>'+
      '<label>Start<input type="range" id="trimStart" min="0" step="0.01"><output></output></label>'+
      '<label>End<input type="range" id="trimEnd" min="0" step="0.01"><output></output></label></div>':'')+
    '<p role="alert"></p></div></div></section>';
}

// A pair of normalized offsets works for either a phone in portrait
// orientation or a wide landscape photo, at any size of the editor.
function position(square, media, frame, zoom) {
  const w = media.videoWidth || media.naturalWidth;
  const h = media.videoHeight || media.naturalHeight;
  const crop = () => Math.min(w,h)/frame.zoom;
  const points = new Map();
  function paint() {
    const size = crop();
    media.style.width = (w / size) * 100 + '%';
    media.style.height = (h / size) * 100 + '%';
    media.style.left = (1-w / size)*frame.x*100 + '%';
    media.style.top = (1-h / size)*frame.y*100 + '%';
    zoom.value = frame.zoom;
    zoom.nextElementSibling.textContent = frame.zoom.toFixed(1)+'×';
  }
  // Keep the source point under the gesture's center as the image scales.
  function move(factor, dx=0, dy=0, x=.5, y=.5) {
    const old = crop();
    frame.zoom = clamp(factor,1,3);
    const size = crop();
    const at = (v,span,anchor,step) => span<=size ? .5 :
      clamp((v*(span-old) + (old-size)*anchor - step*size)/(span-size));
    frame.x = at(frame.x,w,x,dx);
    frame.y = at(frame.y,h,y,dy);
    paint();
  }
  zoom.oninput = () => move(Number(zoom.value));
  square.onkeydown = e => {
    const shift = e.shiftKey ? .2 : .05;
    const arrows = {ArrowLeft:[shift,0],ArrowRight:[-shift,0],ArrowUp:[0,shift],ArrowDown:[0,-shift]};
    if (Object.hasOwn(arrows,e.key)) {
      e.preventDefault();
      move(frame.zoom,...arrows[e.key]);
    }
  };
  const gesture = () => {
    const [a,b=a] = points.values();
    return { x:(a.x+b.x)/2, y:(a.y+b.y)/2, span:Math.hypot(a.x-b.x,a.y-b.y) };
  };
  square.onpointerdown = e => {
    if (points.size>=2 || e.button!==0) return;
    square.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    square.classList.add('dragging');
  };
  square.onpointermove = e => {
    if (!points.has(e.pointerId)) return;
    const prev = gesture(), box = square.getBoundingClientRect();
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const next = gesture();
    const factor = prev.span>1 ? next.span/prev.span : 1;
    move(frame.zoom*factor,(next.x-prev.x)/box.width,(next.y-prev.y)/box.height,
      (prev.x-box.left)/box.width,(prev.y-box.top)/box.height);
  };
  square.onlostpointercapture = square.onpointercancel = square.onpointerup = e => {
    points.delete(e.pointerId);
    if (!points.size) square.classList.remove('dragging');
  };
  paint();
  return paint;
}

function trimClip(root, video, frame, signal) {
  const start = root.querySelector('#trimStart'), end = root.querySelector('#trimEnd');
  const play = root.querySelector('.trim button'), label = root.querySelector('.rangeTitle span');
  const duration = Math.min(video.duration,86400);
  const min = Math.min(.25,duration);
  const stop = () => frame.start + frame.length;
  start.max = Math.max(0,duration-min);
  end.max = duration;
  function paint() {
    start.value = frame.start;
    end.value = stop();
    start.nextElementSibling.textContent = clock(frame.start);
    end.nextElementSibling.textContent = clock(stop());
    label.textContent = frame.length.toFixed(1)+'s / 20s max';
  }
  function reset() {
    frame.start = clamp(frame.start,0,duration-min);
    frame.length = clamp(frame.length,min,Math.min(20,duration-frame.start));
    video.pause();
    video.currentTime = frame.start;
    paint();
  }
  start.oninput = () => {
    const oldEnd = stop();
    frame.start = Number(start.value);
    frame.length = oldEnd-frame.start < min ? Math.min(20,duration-frame.start) : oldEnd-frame.start;
    reset();
  };
  end.oninput = () => {
    const to = Math.max(min,Number(end.value));
    frame.start = clamp(frame.start,Math.max(0,to-20),to-min);
    frame.length = to-frame.start;
    reset();
    video.currentTime = Math.max(0,stop()-.04);
  };
  play.onclick = () => {
    if (!video.paused) return video.pause();
    video.currentTime = frame.start;
    video.play().catch(()=>{ if (!signal.aborted) label.textContent='Unable to preview loop'; });
  };
  let raf = 0;
  const tick = () => {
    if (video.paused || signal.aborted) return;
    if (video.currentTime >= stop()-.015 && !video.seeking) video.currentTime = frame.start;
    raf = requestAnimationFrame(tick);
  };
  video.onplaying = () => {
    play.innerHTML = icon('pause');
    play.setAttribute('aria-label','Pause loop');
    cancelAnimationFrame(raf);
    tick();
  };
  video.onpause = () => {
    cancelAnimationFrame(raf);
    play.innerHTML = icon('play');
    play.setAttribute('aria-label','Play loop');
  };
  video.onended = () => { if (!signal.aborted) play.click(); };
  signal.addEventListener('abort',()=>{cancelAnimationFrame(raf);video.pause();},{once:true});
  reset();
  return reset;
}

async function loadVideo(video, file, signal, urlFor) {
  function load(blob) {
    return new Promise((resolve,reject) => {
      video.onloadedmetadata = () => video.videoWidth && Number.isFinite(video.duration) && video.duration>=.03
        ? resolve() : reject(Error('Video duration unavailable.'));
      video.onerror = () => reject(Error('Cannot preview video.'));
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      video.muted = true;
      video.src = urlFor(blob,signal);
    });
  }
  if (video.canPlayType(mediaType(file))) {
    try { await load(file); return; }
    catch { signal.throwIfAborted(); }
  }
  // Use a silent, seekable copy for animated GIFs and unsupported camera formats.
  const overview = await backgroundClip(file,signal,{view:'full'});
  signal.throwIfAborted();
  await load(overview);
}

export async function editFrame({draft,modal,urlFor,apply,portrait=false}) {
  const file = draft.original;
  const video = !mediaType(file).startsWith('image/') || draft.isGif;
  const signal = modal(controls(video,portrait));
  const root = document.querySelector('.frameEdit');
  const square = root.querySelector('.cropSquare');
  const media = square.firstElementChild;
  const done = root.querySelector('.apply');
  const initial = {x:.5,y:.5,zoom:1,start:0,length:20};
  const frame = {...initial,...draft.crop};
  root.querySelector('.adjust').inert = true;
  try {
    if (video) await loadVideo(media,file,signal,urlFor);
    else {
      media.src = urlFor(file,signal);
      await media.decode();
    }
    if (signal.aborted) return;
    square.querySelector('.spin').remove();
    const move = position(square,media,frame,root.querySelector('#zoom'));
    const resetTrim = video ? trimClip(root,media,frame,signal) : null;
    root.querySelector('.reset').onclick = () => {
      Object.assign(frame,initial);
      move();
      resetTrim?.();
    };
    root.querySelector('.adjust').inert = false;
    done.disabled = false;
    done.onclick = () => apply(file,frame);
  } catch (error) {
    if (signal.aborted) return;
    square.querySelector('.spin')?.remove();
    root.querySelector('[role="alert"]').textContent = error.message;
  }
}
