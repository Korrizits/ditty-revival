import { buildScene, drawFrame } from '/video/scene.js';
import { FONT_FILES } from '/video/style.js';
import { songFiles } from './library.js';

// The iPhone host uses an in-process bridge for renders and the native
// share sheet for exports. The browser and desktop keep their normal APIs.
export const phone = globalThis.dittyPhone;
export const desktop = location.protocol === 'ditty:' && location.hostname === 'studio';
export const native = desktop || Boolean(phone);
export const supported = ['video/mp4','video/quicktime','video/webm','image/gif','image/jpeg','image/png','image/webp'];
export function mediaType(blob) {
  const type = blob.type.split(';')[0].toLowerCase();
  if (type && type !== 'application/octet-stream') return type;
  return ({ mov:'video/quicktime', webm:'video/webm', mp4:'video/mp4', gif:'image/gif',
    jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp' })[blob.name?.split('.').pop().toLowerCase()];
}

export async function api(url, options = {}) {
  const key = sessionStorage.getItem('key');
  const res = await (phone?.fetch ?? fetch)(url, {
    ...options,
    headers: { ...options.headers, ...(key && { 'x-api-key': key }) },
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    const error = Error(res.status === 403 ? 'Enter your server key in My Profile → Settings.' : info.error || 'Please try again.');
    error.status = res.status;
    throw error;
  }
  return res;
}

function query(draft) {
  const song = draft.song;
  const voice = !draft.voice || draft.voice === 'auto' ? song.voice : draft.voice;
  const spanish = ['spanish','tenores','ser0'].includes(voice);
  // Imported filenames may be all punctuation or much longer than a
  // short melody. Keep the demo singable in the selected language.
  const demo = !song.local ? song.title : song.detail.capacity < 6 ?
    (spanish?'Sí':'Hey') : (spanish?'Hola, buenos días.':'You text. It sings!');
  return new URLSearchParams({ song: song.id, text: draft.text.trim() || demo,
    style: draft.style, voice: draft.voice || 'auto', loop: draft.loop || '' });
}
export const registerSong = async (body,signal) => (await api('/song/import', { method:'POST',body,signal })).json();

// Imported scores are private to this browser. The local worker keeps only
// a short cache, so restore from IndexedDB on the first miss after a restart.
const restoring = new Map();
export async function songApi(route, draft, options = {}, look) {
  const {id,local} = draft.song;
  const params = query(draft);
  if (look) params.set('look',look);
  const url = route+'?'+params;
  try {
    return await api(url,options);
  } catch (error) {
    if (!local || error.status !== 404 || options.signal?.aborted) throw error;
    if (!restoring.has(id)) {
      const load = songFiles(id).then(form=>registerSong(form)).finally(()=>restoring.delete(id));
      restoring.set(id,load);
    }
    const restored = await restoring.get(id);
    if (restored.id !== id) throw Error('This song has changed. Import it again in My Songs.');
    return api(url,options);
  }
}
export async function movie(draft, signal, look = 'fresh') {
  const body = draft.background;
  const options = body ? { method: 'POST', headers: { 'Content-Type': mediaType(body) }, body } : {};
  return (await songApi('/song/video.mp4', draft, { ...options, signal },look)).blob();
}

// Make an applied adjustment from the source every time. Repeated edits
// never magnify an older 480px preview or re-encode the filtered movie.
export async function backgroundClip(file, signal, crop, pixels = 960) {
  const type = mediaType(file);
  if (type.startsWith('image/') && type !== 'image/gif') {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      if (img.naturalWidth * img.naturalHeight > 64e6) throw Error('Choose a smaller photo.');
      if (crop) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = pixels;
        const w = img.naturalWidth, h = img.naturalHeight;
        const size = Math.min(w,h) / crop.zoom;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img,(w-size)*crop.x,(h-size)*crop.y,size,size,0,0,pixels,pixels);
        const result = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        if (!result) throw Error('Could not crop this photo.');
        return result;
      }
      return file;
    } catch (e) {
      if (e.name === 'EncodingError') throw Error('Could not read that image. Choose another photo.');
      throw e;
    } finally {
      URL.revokeObjectURL(img.src);
    }
  }
  const query = crop ? '?'+new URLSearchParams(crop) : '';
  const response = await api('/media/loop.mp4'+query, { method:'POST', headers:{'Content-Type':type}, body:file, signal });
  return response.blob();
}

// The stage already has a timing ID. For an audio-only preview, resolve
// it once, and only if the recording is still pending after half a second.
// Subsequent polls use the ID alone.
export function renderStatus(canvas,signal,show,draft) {
  if (!canvas && !draft) return ()=>{};
  const labels = {
    queued:'Waiting for the singer…', preparing:'Getting ready…',
    timing:'Fitting words to notes…', expression:'Shaping the vocals…',
    singing:'Singing…', vocal:'Finishing the vocals…',
    band:'Adding the music…', mix:'Mixing…', ready:'Loading audio…',
  };
  let done = false, previous, id;
  async function refresh() {
    if (done || signal.aborted) return;
    // One serial render queue runs on the iPhone. A second timing query
    // would wait behind the very take whose progress we need to show.
    if (phone) id = 'current';
    else if (canvas) id = canvas.dataset.render;
    else if (draft) {
      const params = query(draft);
      draft = null;
      try { id = (await (await api('/song/timing?'+params,{signal})).json()).id; }
      catch { /* Do not retry a failed timing request on each poll. */ }
    }
    if (done || signal.aborted) return;
    let phase;
    if (id) {
      try { phase = (await (await api('/song/progress/'+id,{signal})).json()).phase; }
      catch { /* The audio request handles errors. */ }
    }
    if (done || signal.aborted) return;
    const label = labels[phase] || labels.preparing;
    if (label!==previous) show(label);
    previous = label;
    timer = setTimeout(refresh,900);
  }
  let timer = setTimeout(refresh,500);
  return () => {
    done = true;
    clearTimeout(timer);
  };
}

function followRender(button,signal,draft) {
  const player = button.closest('.stage') || button.closest('.take button');
  const hint = button.closest('.row,.songBar')?.querySelector('.pick small,.change>small:last-child');
  if (!player && !hint) return ()=>{};
  const status = document.createElement(hint ? 'small' : 'span');
  status.className = hint ? 'renderPhase' : 'singingStatus';
  status.setAttribute('role','status');
  const stop = renderStatus(player?.querySelector('canvas'), signal, label=>{
    status.textContent = label;
    if (status.parentElement) return;
    if (hint) hint.replaceWith(status);
    else player.append(status);
  }, draft);
  const finish = () => {
    stop();
    if (hint) status.replaceWith(hint);
    else status.remove();
    signal.removeEventListener('abort',finish);
  };
  // Restore the row immediately so the next audition has its own hint,
  // even if the cancelled request has not settled yet.
  signal.addEventListener('abort',finish,{once:true});
  return finish;
}

// A screen owns one transport. Selecting another cover, editing the message
// or leaving the screen also cancels a preview that is still being generated.
export function playback(audio, signal, paint, report) {
  let button, pending, url, wantsPlay;
  const update = state => { if (button) paint(button, state); };
  const stop = () => {
    pending?.abort();
    pending = null;
    wantsPlay = false;
    audio.pause();
    if (url) {
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      url = null;
    }
    update('play');
    button = null;
  };
  signal.addEventListener('abort', stop, {once:true});
  audio.onwaiting = () => { if (!audio.paused) update('loading'); };
  audio.onplaying = () => { if (!audio.paused) update('pause'); };
  audio.onpause = audio.onended = () => { if (audio.paused && !pending) update('play'); };
  audio.onerror = () => {
    if (!url || signal.aborted) return;
    stop();
    report(Error(native ? 'Could not play the preview. Try exporting the video.' : 'Your browser couldn’t play the preview. Try another browser or download the video.'));
  };
  function pause() {
    wantsPlay = false;
    audio.pause();
    update('play');
  }
  async function play() {
    const playing = url;
    try {
      await audio.play();
    } catch (error) {
      if (playing !== url || signal.aborted || error.name === 'AbortError') return;
      update('play');
      if (error.name === 'NotAllowedError') {
        report(Error('Tap play to start the preview.'));
      } else report(error);
    }
  }
  // Enhance can prepare its seek bar even when the user wants a silent
  // preview. A tap during synthesis joins the same request.
  async function prepare(target, draft, autoplay = false) {
    stop();
    button = target;
    wantsPlay = autoplay;
    const controller = pending = new AbortController();
    if (autoplay) update('loading');
    const finishProgress = followRender(target,controller.signal,draft);
    try {
      const response = await songApi('/song/play.wav',draft,{signal:controller.signal});
      const clip = await response.blob();
      if (controller.signal.aborted || signal.aborted) return;
      pending = null;
      audio.preload = 'auto';
      audio.src = url = URL.createObjectURL(clip);
      if (wantsPlay) return play();
    } catch (error) {
      if (controller.signal.aborted) return;
      stop();
      report(error);
    } finally {
      finishProgress();
    }
  }
  function toggle(target, draft) {
    if (button !== target) return prepare(target,draft,true);
    if (pending) {
      if (wantsPlay) return stop();
      wantsPlay = true;
      return update('loading');
    }
    return audio.paused ? play() : pause();
  }
  return { toggle, prepare, pause, stop };
}

let fonts;
export async function animate(canvas, audio, draft, signal) {
  fonts ??= Promise.all(Object.keys(FONT_FILES).map(name => document.fonts.load('48px ' + name)));
  const [timing] = await Promise.all([
    songApi('/song/timing', draft, { signal }).then(r => r.json()), fonts,
  ]);
  if (signal.aborted) return;
  canvas.dataset.render = timing.id;
  const ctx = canvas.getContext('2d');
  const scene = buildScene(timing, !!draft.background);
  const track = canvas.parentElement.querySelector('video');
  let raf;
  const still = () => drawFrame(ctx, scene, audio.currentTime || scene.ending + .3);
  function alignTrack(force = false) {
    if (!track?.duration || !Number.isFinite(track.duration)) return;
    // Browser video loops can lose a frame each time they restart. The
    // sound clock drives the preview, just as it drives the MP4 renderer.
    const offset = audio.currentTime % track.duration;
    const delta = Math.abs(track.currentTime - offset);
    if (force || (!track.seeking && Math.min(delta, track.duration - delta) > .09)) {
      track.currentTime = offset;
    }
  }
  function tick() {
    if (signal.aborted || audio.paused) return;
    alignTrack();
    drawFrame(ctx, scene, audio.currentTime);
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    alignTrack(true);
    if (audio.paused) {
      track?.pause();
      still();
      return;
    }
    track?.play().catch(() => {});
    cancelAnimationFrame(raf);
    tick();
  }
  audio.addEventListener('playing', sync, { signal });
  audio.addEventListener('seeked', sync, { signal });
  audio.addEventListener('pause', sync, { signal });
  audio.addEventListener('waiting', () => track?.pause(), { signal });
  audio.addEventListener('ended', still, { signal });
  if (track) track.addEventListener('loadeddata', sync, { signal, once:true });
  signal.addEventListener('abort', () => {
    track?.pause();
    cancelAnimationFrame(raf);
  }, { once: true });
  if (audio.paused) still();
  else sync();
}

export async function thumbnail(blob, fromStart) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = URL.createObjectURL(blob);
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(reject, 3000);
      video.onloadedmetadata = () => { video.currentTime = Math.min(video.duration*.95,fromStart ?? Math.max(.015,video.duration-1)); };
      video.onseeked = () => { clearTimeout(timeout); resolve(); };
      video.onerror = () => { clearTimeout(timeout); reject(); };
    });
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.canvas.width = ctx.canvas.height = 480;
    ctx.drawImage(video, 0, 0);
    return await new Promise(resolve => ctx.canvas.toBlob(resolve, 'image/jpeg', .86));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(video.src);
  }
}

export function download(blob, name) {
  if (phone) return phone.download(blob, name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function share(blob, title) {
  if (phone) return phone.share(blob);
  const files = [new File([blob], 'ditty.mp4', { type:'video/mp4' })];
  if (!navigator.canShare?.({ files })) {
    download(blob, 'ditty.mp4');
    return 'Downloaded the MP4 to share.';
  }
  await navigator.share({ title, files });
}

// Firefox can clear recorder.mimeType before the stop event. The data
// chunks still identify the format actually produced by the encoder.
function recordingBlob(chunks, recorder, fallback = '') {
  const type = chunks.find(chunk => chunk.type)?.type || recorder.mimeType || fallback;
  return new Blob(chunks,{type});
}

// Camera clips are silent. Melody capture is a separate, explicit action.
export async function camera(video, signal, deviceId) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('Camera unavailable. Try HTTPS or upload a video.');
  const source = deviceId ? {deviceId:{exact:deviceId}} : {facingMode:'user'};
  const stream = await navigator.mediaDevices.getUserMedia({ video:{ ...source, width:{ideal:960}, height:{ideal:720} }, audio:false });
  const close = () => stream.getTracks().forEach(t => t.stop());
  if (signal.aborted) { close(); return; }
  signal.addEventListener('abort', close, { once:true });
  video.srcObject = stream;
  try {
    // Ask for the device list only after capture permission has been granted.
    // Device IDs are never stored or sent to the server.
    const cameras = (await navigator.mediaDevices.enumerateDevices().catch(()=>[]))
      .filter(item=>item.kind==='videoinput' && item.deviceId);
    if (signal.aborted) return;
    const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
    const index = cameras.findIndex(item=>item.deviceId===current);
    const next = cameras.length>1 ? cameras[(index+1)%cameras.length].deviceId : null;
    const recorder = new MediaRecorder(stream, {
      videoBitsPerSecond: 3500000,
      ...(phone && MediaRecorder.isTypeSupported('video/mp4') ? {mimeType:'video/mp4'} : {}),
    });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const result = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(recordingBlob(chunks,recorder));
      recorder.onerror = e => reject(e.error || Error('Unable to record. Try choosing a video.'));
    });
    signal.addEventListener('abort',()=>{
      if (recorder.state !== 'inactive') recorder.stop();
      video.srcObject = null;
    }, {once:true});
    return { recorder, result, next };
  } catch (e) {
    close();
    throw e;
  }
}

const audioFormats = phone ? ['audio/mp4'] : ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'];
export const humType = navigator.mediaDevices?.getUserMedia && window.MediaRecorder &&
  audioFormats.find(type=>MediaRecorder.isTypeSupported(type));

// Capture only after a tap. Stop on dismissal, backgrounding, error, or
// after one vocal section. Never route the live mic to a speaker.
export async function recordTune(signal, onStart) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video:false, audio:{channelCount:1,noiseSuppression:false,echoCancellation:false,autoGainControl:false},
  });
  const life = new AbortController();
  let timer;
  try {
    signal.throwIfAborted();
    if (document.hidden) throw new DOMException('Hidden','AbortError');
    const recorder = new MediaRecorder(stream,{mimeType:humType,audioBitsPerSecond:96000});
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const chunks = [];
    const data = await new Promise((resolve,reject)=>{
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = () => reject(Error('Unable to record. Try choosing a file.'));
      recorder.onstop = () => resolve(recordingBlob(chunks,recorder,humType));
      const cancel = () => {
        stop();
        reject(new DOMException('Capture ended','AbortError'));
      };
      signal.addEventListener('abort',cancel,{signal:life.signal});
      document.addEventListener('visibilitychange',()=>{ if (document.hidden) cancel(); },{signal:life.signal});
      window.addEventListener('pagehide',cancel,{signal:life.signal});
      recorder.start();
      timer = setTimeout(stop,12400);
      onStart(stop);
    });
    if (!data.size) throw Error('No sound recorded. Try humming a few notes.');
    const suffix = humType.split('/')[1].split(';')[0];
    return new File([data],'My melody.'+suffix,{type:data.type});
  } finally {
    clearTimeout(timer);
    life.abort();
    stream.getTracks().forEach(t=>t.stop());
  }
}
