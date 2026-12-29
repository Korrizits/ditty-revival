import { registerSong, humType, native, recordTune } from './media.js';
import { saveSong } from './library.js';

const audioTypes = '.wav,.mp3,.flac,.m4a,.aac,.ogg,.mp4,.webm';
const modes = [
  ['auto','Use MIDI instruments'],
  ['solo','Vocals only'],
  ['source','Keep this recording underneath'],
];

// One form handles a score with several MIDI tracks, a solo recording,
// and an optional separate instrumental in the same timeline.
export function openImporter({modal, dialog, btn, icon, preview, draft, item, match, onSave}) {
  preview.stop();
  const fileInput = (name, label, accept, symbol) =>
    '<label class="chooseFile">'+icon(symbol)+'<span>'+label+'</span><input type="file" aria-label="'+label+'" name="'+name+'" accept="'+accept+'"></label>';
  const signal = modal('<section class="sheet importer"><h2>Import a song'+btn('close','x','Close')+'</h2>'+
    (item?'<p class="archiveNote"></p>':'<p>Pick a MIDI file or a recording of a solo voice or instrument. Ditty will sing your message to that tune.</p>')+
    '<form id="importSong"><div class="melodyInput">'+fileInput('source','Choose melody','.mid,.midi,'+audioTypes,'music')+
    (humType?'<button class="hum" type="button">'+icon('mic')+'<span>Hum</span></button>':'')+'</div>'+
    '<div class="recordingTime" role="status"></div>'+
    '<label>Song title<input name="title" maxlength="72" placeholder="Name your song"></label>'+
    '<label hidden>Melody track<select name="track"></select></label>'+
    '<div class="fields"><label>Start (seconds)<input name="start" type="number" min="0" max="3600" value="0" step="any" inputmode="decimal"></label>'+
    '<label>Tempo (BPM)<input name="tempo" type="number" min="40" max="280" value="120" inputmode="numeric"></label></div>'+
    '<label>Accompaniment<select name="mix"></select></label>'+
    '<div class="backing">'+fileInput('backing','Add backing audio (optional)',audioTypes,'audio-lines')+
    '<button hidden type="button" class="iconBtn" aria-label="Remove backing audio">'+icon('x')+'</button></div>'+
    '<p class="fileHelp">Up to 50 MB combined. Use files you have permission to use. Saved '+(native?'on this device':'in this browser')+'.</p>'+
    '<div class="importResult" aria-live="polite"></div><div role="alert"></div>'+
    '<div class="importActions"><button type="button" class="audition" aria-label="Play imported song" disabled>'+
    '<span class="play">'+icon('play')+'</span></button><button class="next" type="submit" disabled>ADD TO MY SONGS</button></div>'+
    '</form></section>');
  dialog.scrollTop = 0;
  const form = dialog.querySelector('form');
  const field = name => form.elements.namedItem(name);
  if (item) {
    dialog.querySelector('.archiveNote').textContent = 'The archive has no audio for “'+item.title+'”. Pick a MIDI file or solo recording.'+
      (match ? ' The matching singer is '+match.name+'.' : '');
    field('tempo').value = item.tempo;
    field('title').value = item.title;
  }
  const result = form.querySelector('.importResult'), warning = form.querySelector('[role=alert]');
  const play = form.querySelector('.audition'), save = form.querySelector('.next');
  const source = field('source'), backing = field('backing'), track = field('track');
  const removeBacking = form.querySelector('.backing button');
  const hum = form.querySelector('.hum'), clock = form.querySelector('.recordingTime');
  let active, prepared, busy = false, capture, stop, recorded, autoTitle = '';
  const melody = () => recorded || source.files[0];
  const error = e => {
    if (e?.name === 'AbortError' || signal.aborted) return;
    result.textContent = '';
    warning.textContent = e.name === 'QuotaExceededError' ? 'Not enough storage. Try a shorter file.' : e.message;
  };
  const buttons = () => {
    play.disabled = save.disabled = busy || !!capture || !melody();
    save.textContent = busy ? 'READING SONG…' : 'ADD TO MY SONGS';
  };
  const reset = () => {
    active?.abort();
    active = prepared = null;
    preview.stop();
    busy = false;
    warning.textContent = result.textContent = '';
    buttons();
  };
  function configure() {
    const f = melody(), isMidi = /\.midi?$/i.test(f?.name);
    if (!item && (!field('title').value || field('title').value===autoTitle)) {
      autoTitle = f?.name.replace(/\.[^.]+$/,'').slice(0,72) || '';
      field('title').value = autoTitle;
    }
    field('tempo').parentElement.hidden = isMidi;
    field('tempo').disabled = isMidi;
    track.parentElement.hidden = true;
    track.replaceChildren();
    field('mix').replaceChildren(...modes.filter(([key]) => isMidi ? key !== 'source' : key !== 'auto')
      .map(([value,label])=>new Option(label,value)));
  }
  async function prepare() {
    if (prepared) return prepared;
    if (!melody()) throw Error('Choose a melody first.');
    if (melody().size + (backing.files[0]?.size || 0) > 49.99e6) throw Error('Keep the two files under 50 MB combined.');
    warning.textContent = '';
    const controller = active = new AbortController();
    const body = new FormData(form);
    if (recorded) body.set('source',recorded);
    if (item) body.set('archive',item.id);
    if (!backing.files.length) body.delete('backing');
    busy = true;
    buttons();
    try {
      const song = await registerSong(body,controller.signal);
      controller.signal.throwIfAborted();
      const {tracks,track:chosen,count,mix,origin,capacity} = song.detail;
      track.replaceChildren(...tracks.map(t => new Option(t.name+' · '+t.notes+' notes',t.id,false,t.id===chosen)));
      track.parentElement.hidden = tracks.length <= 1;
      result.textContent = count+' notes · '+song.tempo+' BPM · '+mix+(origin > .5?' · starts at '+origin.toFixed(1)+'s':'')+
        ' · up to '+capacity+' syllable'+(capacity===1?'':'s');
      play.dataset.title = song.title;
      return prepared = {song,body};
    } finally {
      if (active === controller) {
        busy = false;
        buttons();
      }
    }
  }
  signal.addEventListener('abort', () => { active?.abort(); preview.stop(); }, {once:true});
  if (hum) hum.onclick = async () => {
    if (stop) return stop();
    if (capture) return;
    reset();
    let ticker, recording;
    const label = hum.querySelector('span');
    const locked = [...form.elements].filter(el=>el!==hum && !el.disabled);
    capture = true;
    for (const el of locked) el.disabled = true;
    hum.disabled = true;
    clock.textContent = 'Opening microphone…';
    try {
      recording = await recordTune(signal,finish=>{
        stop = finish;
        hum.disabled = false;
        hum.classList.add('recording');
        label.textContent = 'Stop';
        const start = performance.now();
        const tick = () => {
          const t = (performance.now()-start)/1000;
          clock.textContent = 'Hum your tune · '+Math.min(t,12.4).toFixed(1)+' / 12.4 s';
        };
        tick();
        ticker = setInterval(tick,100);
      });
    } catch (e) {
      error(e.name==='NotAllowedError' || e.name==='NotFoundError' ?
        Error('Microphone unavailable. Allow microphone access or choose a file.') : e);
    } finally {
      clearInterval(ticker);
      stop = capture = null;
      hum.classList.remove('recording');
      label.textContent = 'Hum';
      clock.textContent = '';
      hum.disabled = false;
      for (const el of locked) el.disabled = false;
      buttons();
    }
    if (!recording || signal.aborted) return;
    recorded = recording;
    source.value = '';
    source.previousElementSibling.textContent = 'My melody';
    field('start').value = 0;
    configure();
    prepare().catch(error);
  };
  form.oninput = e => { if (e.target.type !== 'file') reset(); };
  removeBacking.onclick = () => {
    backing.value = '';
    backing.dispatchEvent(new Event('change',{bubbles:true}));
  };
  form.onchange = e => {
    const el = e.target;
    if (el.type !== 'file') return;
    reset();
    el.previousElementSibling.textContent = el.files[0]?.name || el.getAttribute('aria-label');
    if (el === source) {
      recorded = null;
      configure();
    }
    field('mix').parentElement.hidden = !!backing.files.length;
    removeBacking.hidden = !backing.files.length;
    if (melody()) prepare().catch(error);
  };
  play.onclick = async () => {
    if (!form.reportValidity()) return;
    try {
      const {song} = await prepare();
      if (!signal.aborted) await preview.toggle(play,{...draft,song,loop:''});
    } catch (e) { error(e); }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy || capture) return;
    try {
      const {song,body} = await prepare();
      if (signal.aborted) return;
      busy = true;
      buttons();
      await saveSong(song,body);
      onSave(song,!signal.aborted);
    } catch (e) {
      busy = false;
      buttons();
      error(e);
    }
  };
  configure();
}
