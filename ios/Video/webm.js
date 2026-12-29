// AVFoundation does not accept Matroska containers. When WebKit supports the
// codec, seek a muted local WebM without ever starting video or audio playback.
export async function prepareWebM({x, y, zoom, start, length, overview}, fps, side) {
  const video = document.createElement('video');
  if (!video.canPlayType('video/webm')) throw Error('WebM unavailable');
  video.preload = 'auto';
  video.muted = video.playsInline = true;
  document.body.append(video);

  function waitFor(event, begin) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(failed, 8000);
      function finish() {
        clearTimeout(timer);
        video.removeEventListener('error', failed);
        video.removeEventListener(event, ready);
      }
      function ready() { finish(); resolve(); }
      function failed() { finish(); reject(Error('WebM decode failed')); }
      video.addEventListener(event, ready);
      video.addEventListener('error', failed);
      begin();
    });
  }
  // WebKit can announce metadata before the WebM duration is known.
  // The first decoded frame gives us stable dimensions and trim bounds.
  await waitFor('loadeddata', () => {
    video.src = 'clip.webm';
    video.load();
  });
  const w = video.videoWidth, h = video.videoHeight;
  const duration = Math.min(length, video.duration - start);
  if (!w || !h || !Number.isFinite(video.duration) || !(duration > 0)) throw Error('Empty loop');
  const size = Math.min(w,h) / zoom;
  const crop = overview ? [0, 0, w, h] : [(w-size)*x, (h-size)*y, size, size];
  const even = dimension => Math.max(2, Math.floor(dimension * side / Math.max(w,h)) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = overview ? even(w) : side;
  canvas.height = overview ? even(h) : side;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  globalThis.renderFrame = async index => {
    // Ask for a seek even at time zero. The initial metadata event can
    // arrive before the first frame is available to the canvas.
    const at = Math.min(video.duration - 1e-6, Math.max(.001, start + index / fps));
    if (video.readyState < 2 || video.currentTime !== at) {
      await waitFor('seeked', () => { video.currentTime = at; });
    }
    ctx.drawImage(video, ...crop, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
  };
  return { width: canvas.width, height: canvas.height, duration };
}
