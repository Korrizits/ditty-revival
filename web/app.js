import { esc, icon, btn, empty } from './ui.js';
import { art, details, songList } from './song-list.js';
import { centerText, centeredComposer, enhancePanel, seekControl, socialNav, trending, wordmark } from './classic.js';
import { bindLooks, filterPlayer, publishButtons } from './looks.js';
import { editFrame } from './frame.js';
import * as library from './library.js';
import { matchSubject, searchSubjects } from '/video/loops.js';
import { canSing } from '/text.js';
import { api, animate, backgroundClip, camera, download, mediaType, movie, native, phone, playback, renderStatus, songApi, share, supported, thumbnail } from './media.js';
import { openImporter } from './importer.js';
import { example, localExample } from './example.js';

const $ = selector => document.querySelector(selector);
const app = $('#app'), dialog = $('#dialog');
const storage = native ? 'on this device' : 'in this browser';
const container = native ? 'the app' : 'this browser';
// Some mobile browsers move the visual viewport when the on-screen
// keyboard opens, leaving 100dvh and the layout viewport unchanged.
const screenArea = window.visualViewport;
function fitKeyboard() {
  const typing = document.activeElement?.matches('textarea,input:not([type=range])');
  const keyboard = typing && screenArea?.scale === 1 && innerHeight-screenArea.height > 95;
  const shell = $('#shell');
  shell.classList.toggle('keyboard',!!keyboard);
  if (keyboard) {
    shell.style.setProperty('--usable', screenArea.height+'px');
    shell.style.setProperty('--offset', screenArea.offsetTop+'px');
  }
}
screenArea?.addEventListener('resize',fitKeyboard);
screenArea?.addEventListener('scroll',fitKeyboard);
document.addEventListener('focusin',fitKeyboard);
document.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
const featured = { ...example, comments:[], cat:true };
let featuredPhoto;
const logo = '<span class="logo">ditty<span>.it</span></span>';
const sections = ['home','discover','activity','profile'];
const editor = ['compose','songs','enhance','share'];
const tabs = (items, selected, action) => '<div class="tabs">'+items.map(name => '<button data-do="'+action+':'+name+'" aria-pressed="'+(selected===name)+'">'+name+'</button>').join('')+'</div>';
const header = (title, action='', controls='', cls='') => '<header class="'+cls+'">'+(action ? btn(action,'arrow-left','Back') : '')+'<h1>'+title+'</h1>'+controls+'</header>';
const next = (action, label='NEXT', disabled=false) => '<button class="next" data-do="'+action+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const date = t => new Date(t).toLocaleDateString(undefined,{ day:'numeric',month:'short',year:'numeric' });
let songs = [], posts = [], studio = {}, failure = '', draft = {}, live = new AbortController();
let archive = [], playable = false;
let page = '', selectedId, profile = 'POSTS', category = '', tab = 'HOTTEST', search = '', tool = 'LIBRARY';
let noticeTimer, dialogLife, introTimer, preview, stageLife;
let webVersion, updateTimer;
let username = localStorage.getItem('username') || 'you';
let photo, photoEdit, portraitUrl;
let classic = localStorage.getItem('layout') !== 'android';
const featuredDefault = classic => (localStorage.getItem('showFeatured') ?? (classic?'yes':'no'))==='yes';
let showFeatured = featuredDefault(classic);
const postById = id => id === featured.id ? featured : posts.find(p => p.id === id);
const songById = id => songs.find(s => s.id === id);
const singer = id => studio.voices?.find(v => v.id === (id && id !== 'auto' ? id : draft.song?.voice));
const current = () => postById(selectedId);
const urlFor = (blob, signal = live.signal) => {
  const url = URL.createObjectURL(blob);
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), {once:true});
  return url;
};

function notify(message) {
  if (!message) return;
  const warning = dialog.querySelector('[role="alert"]');
  if (dialog.open && warning) {
    warning.textContent = message;
    return;
  }
  const output = $('#notice');
  output.textContent = message;
  output.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => output.classList.remove('visible'), 3400);
}
function report(e) {
  if (e?.name !== 'AbortError') notify(e?.name === 'QuotaExceededError' ? 'Storage full. Download the video before leaving.' : e?.message || 'Please try again.');
}
function modal(markup) {
  dialogLife?.abort();
  dialogLife = new AbortController();
  dialog.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  return dialogLife.signal;
}
function close() {
  dialogLife?.abort();
  dialog.close();
  dialog.replaceChildren();
}
dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });

function showWebUpdate() {
  $('#webUpdate')?.remove();
  if (!webVersion || !['home','settings'].includes(page)) return;
  const home = page==='home';
  if (home && localStorage.getItem('dismissedWebUpdate')===webVersion) return;
  const box = document.createElement('aside');
  box.id = 'webUpdate';
  box.setAttribute('aria-label','Web update available');
  const link = document.createElement('a');
  link.href = 'https://github.com/Korrizits/ditty-revival/releases/download/v'+webVersion+'/Ditty-Revival-'+webVersion+'-Web.zip';
  link.rel = 'noopener noreferrer';
  link.target = '_blank';
  link.textContent = 'Download Ditty Revival '+webVersion+' (ZIP)';
  box.append(link);
  if (home) {
    const dismiss = document.createElement('button');
    dismiss.textContent = 'Later';
    dismiss.onclick = () => {
      localStorage.setItem('dismissedWebUpdate',webVersion);
      box.remove();
    };
    box.append(dismiss);
    app.querySelector('header').after(box);
  } else {
    const note = document.createElement('p');
    note.textContent = 'Unzip in a new folder and restart the server at the same address to keep your library.';
    box.append(note);
    $('.preferences').prepend(box);
  }
}

async function checkWebUpdate() {
  if (native || !['http:','https:'].includes(location.protocol) || !studio.webUpdates) return;
  clearTimeout(updateTimer);
  updateTimer = setTimeout(checkWebUpdate,3600000);
  try {
    const {version} = await (await api('/web-update')).json();
    webVersion = /^\d+\.\d+\.\d+$/.test(version) ? version : null;
    showWebUpdate();
  } catch { /* Updates are optional while offline. */ }
}

async function catalog() {
  try {
    const [list, status, original] = await Promise.all(['/song/list','/studio','/song/archive'].map(async url => (await api(url)).json()));
    archive = original.data;
    studio = status;
    checkWebUpdate();
    // An optional singer may have been installed or removed since a local
    // import was saved. Match the current server's Auto choice on reload.
    const defaults = new Map(archive.map(item => [item.id, item.voice]));
    const pop = studio.voices?.find(voice => voice.id === 'pop')?.id;
    const imports = await library.songs().catch(()=>[]);
    songs = [...list.data,...imports.map(song => ({...song, voice:defaults.get(song.archive) ?? pop,
      savedSinger:studio.voices.some(v=>v.id===song.savedSinger) ? song.savedSinger : song.savedSinger && 'auto'}))];
    failure = '';
    if (!draft.song) draft.song = songById(example.songId) || songs[0];
  } catch (e) {
    failure = e.message;
  }
}

function nav() {
  if (classic) return socialNav(page);
  return '<nav aria-label="Main">'+[
    ['home','simple-home','Home'], ['discover','search','Discover'], ['new','note','New ditty'],
    ['activity','bell','Activity'], ['profile','person','My Profile'],
  ].map(([name, symbol, label]) => name === 'new' ? btn('new',symbol,label,'create') :
    '<button data-do="'+name+'" '+(page===name?'aria-current="page"':'')+'>'+icon(symbol)+label+'</button>').join('')+'</nav>';
}

function navigate(name, replace = false, id) {
  const state = { name, id, draftId:editor.includes(name)?draft.id:undefined, depth: replace ? 0 : (history.state?.depth ?? 0)+1 };
  history[replace?'replaceState':'pushState'](state, '', name === 'home' ? '/' : '#'+name);
  render(state);
}
function back() {
  if (history.state?.depth) history.back();
  else navigate('home', true);
}
// A pasted fragment or a link within this document has no history state.
// Resolve it the same way as a fresh visit, including gallery remixes.
function openLink() {
  const name = location.hash.slice(1);
  const sample = /^example\/(\d+)$/.exec(name);
  const take = sample && localExample(Number(sample[1]),songs,studio.voices);
  const preset = /^singer\/([a-z0-9]+)\/(natural|hardtune|rap)$/.exec(name);
  const available = preset && studio.voices?.some(v=>v.id===preset[1]);
  if (!draft.id || take) {
    draft = {id:crypto.randomUUID(),song:draft.song,text:'',voice:'auto',style:'auto',caption:'',...take};
    tool = classic || draft.loop ? 'GIFS' : 'LIBRARY';
  }
  // Only the preset travels in a listening link. Pasting one into an
  // open editor keeps the user's words, song and media on this device.
  if (available) {
    draft.voice = preset[1];
    draft.style = preset[2];
    draft.movie = draft.filtered = null;
  }
  if (name==='discover') {
    search = category = '';
    playable = false;
  }
  const compose = (name==='compose' || take || preset) && draft.song;
  navigate(sections.includes(name) ? name : compose ? 'compose' : 'home',true);
  if (preset && !available) notify('This singer is unavailable here. Choose an installed voice.');
}
window.addEventListener('popstate', event => event.state?.name ? render(event.state) : openLink());
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !dialog.open && !sections.includes(page)) page === 'intro' ? finishIntro() : back();
});
function render(state = history.state) {
  if (dialog.open) close();
  clearTimeout(introTimer);
  live.abort();
  live = new AbortController();
  photoEdit = photo;
  portraitUrl = photo ? urlFor(photo) : '';
  app.querySelectorAll('video,audio').forEach(el => el.pause());
  page = state?.name ?? 'home';
  selectedId = state?.id;
  if ((page === 'watch' && !current()) || (page === 'share' && !draft.movie) ||
      (page === 'enhance' && !draft.text) || (editor.includes(page) && (!draft.song || !draft.id || state.draftId !== draft.id))) {
    return navigate('home', true);
  }
  const views = { intro, home, discover, activity, profile: profilePage, settings, compose, songs: chooser, enhance, share: sharePage, watch };
  document.body.classList.toggle('classic',classic);
  app.className = page;
  app.innerHTML = views[page]() + (sections.includes(page) ? nav() : '');
  showWebUpdate();
  if ($('#audio')) preview = playback($('#audio'), live.signal, paintPlayButton, report);
  document.title = (page === 'home' ? '' : ($('h1')?.textContent || 'Ditty Revival')+' · ')+'ditty.it';
  if (page === 'intro') introTimer = setTimeout(finishIntro, 4400);
  if (page === 'compose') bindComposer();
  if (page === 'settings') bindSettings();
  if (page === 'enhance') bindEnhance();
  if (page === 'watch') openVideo(current(), live.signal).catch(report);
  if (page === 'share') {
    if (draft.poster) $('#player').poster = urlFor(draft.poster);
    $('#player').src = urlFor(draft.movie);
    bindLooks(app,draft,live.signal);
    $('#player').play().catch(() => {});
    $('#caption').oninput = e => { draft.caption = e.target.value; };
  }
  if ($('#search')) $('#search').oninput = e => {
    preview.stop();
    search = e.target.value;
    $('#results').innerHTML = results();
    $('#results').scrollTop = 0;
  };
}

function intro() {
  const words = ['type','anything','at all','and ditty','sings it'];
  return '<div class="splash">'+logo+'<strong>you text. it sings!</strong></div>'+
    '<div class="onboarding">'+words.map((w,i) => '<div style="--i:'+i+'">'+w+'</div>').join('')+
    '<em style="--i:5">srsly.<br>stupid.</em></div>'+next('begin');
}
function finishIntro() {
  localStorage.setItem('intro', 'yes');
  navigate('home', true);
}

function home() {
  const feed = posts.filter(p => !p.private);
  if (showFeatured) feed.push(featured);
  if (!feed.length) return header('Home')+'<section class="scroll first"><div class="start">'+
    '<strong>You text. It sings!</strong><p>Make every message a hit.</p><button data-do="new">MAKE A DITTY</button></div></section>';
  return (classic ? '<header class="brand"><h1>'+wordmark+'</h1>'+btn('help','circle-help','How it works')+'</header>' : header('Home'))+
    '<section class="scroll feed">'+feed.map(feedCard).join('')+'</section>';
}
function heart(p) {
  return btn('like:'+p.id,'heart',p.liked?'Unlike':'Like',p.liked?'liked':'');
}
function avatar() {
  return '<span class="avatar">'+(portraitUrl?'<img src="'+portraitUrl+'" alt="">':icon('user-round'))+'</span>';
}
function feedCard(p) {
  const demo = p === featured;
  return '<article><div class="author">'+(demo?'<span class="avatar demo">d</span>':avatar())+
    '<div><strong>'+(demo?'ditty'+icon('badge-check'):esc(username))+'</strong><small>'+(demo?'Featured Ditty':date(p.created))+'</small></div>'+
    '<button class="remix" data-do="remix:'+p.id+'">'+icon('music-2')+'Use song</button></div>'+
    '<button class="thumb" data-do="watch:'+p.id+'" aria-label="Play '+esc(p.text)+'">'+
    (demo?'<img src="/cat.jpg" alt=""><span class="poster">YOU TEXT.<br><b>IT SINGS!</b></span>':
      p.poster?'<img src="'+urlFor(p.poster)+'" alt="">':'<strong>'+esc(p.text)+'</strong>')+
    '<span class="play">'+icon('play')+'</span>'+(demo?logo:'')+'</button>'+
    '<div class="actions">'+heart(p)+btn('comments:'+p.id,'message-circle','Comments')+(p.comments.length || '')+btn('sharePost:'+p.id,'send','Share')+
    '<button class="track" data-do="remix:'+p.id+'">'+icon('music')+esc(p.title)+'</button></div>'+
    (p.caption && !demo?'<p class="caption">'+tagged(p.caption)+'</p>':'')+
    (demo && classic?'<p class="featuredTags">'+tagged(p.caption)+'</p>':'')+
    (demo && !classic?'<div class="start"><button data-do="new">'+icon('music')+'MAKE A DITTY</button></div>':'')+'</article>';
}
function tagged(text) {
  return text.split(/(#[\p{L}\p{N}_]+)/gu).map((part,i)=>i%2
    ? '<button class="tag" data-do="tag:'+part.toLowerCase()+'">'+part+'</button>' : esc(part)).join('');
}

function activity() {
  const events = [featured,...posts].flatMap(p => [
    ...(p.created ? [[p.created, p.private?'lock-keyhole':'film', p.private?'You saved a private ditty':'You posted a ditty']] : []),
    ...(p.liked ? [[p.liked, 'heart', 'You liked a ditty']] : []),
    ...p.comments.map(c => [c.time, 'message-circle', 'You commented “'+c.text+'”']),
  ].map(([time, symbol, label]) => ({ time, symbol, label, p }))).sort((a,b) => b.time-a.time);
  return header('Activity') + (events.length ? '<section class="scroll">'+events.map(({time,symbol,label,p}) =>
    '<button data-do="watch:'+p.id+'" class="row event">'+icon(symbol)+'<span><b>'+esc(label)+'</b><small>'+esc(p.title)+' · '+date(time)+'</small></span>'+icon('chevron-right')+'</button>'
  ).join('')+'</section>' : empty('bell','no activity yet'));
}

function cover(p) {
  return '<button data-do="watch:'+p.id+'" aria-label="Play '+esc(p.text)+'">'+
    (p===featured || p.poster?'<img src="'+(p===featured?'/cat.jpg':urlFor(p.poster))+'" alt="">':esc(p.text))+'</button>';
}
function profilePage() {
  const visible = posts.filter(p => !p.private);
  const hidden = posts.filter(p => p.private);
  const list = profile === 'POSTS' ? visible : profile === 'PRIVATE' ? hidden : [...posts,featured].filter(p => p.liked);
  return header('My Profile','',btn('settings','settings','Settings'))+
    '<div class="bio"><button data-do="settings" aria-label="Edit profile">'+avatar()+'</button><strong>'+esc(username)+'</strong>'+
    '<small>'+visible.length+' posts · '+hidden.length+' private</small></div>'+tabs(['POSTS','PRIVATE','LIKED'],profile,'profileTab')+
    (list.length?'<section class="scroll gallery">'+list.map(cover).join('')+'</section>'
     :empty(profile === 'LIKED'?'heart':profile === 'PRIVATE'?'lock-keyhole':'film',profile === 'LIKED'?'no likes yet':profile === 'PRIVATE'?'no private dittys yet':'no posts yet'));
}
function credits() {
  const banks = new Set(studio.voices?.map(v => v.bank));
  if (!banks.size) return '<p>'+esc(studio.credit || studio.voice || '')+'</p>';
  const extra = [...banks].some(bank => bank !== 'classic');
  return '<h3>Ditty Revival Classic</h3><p>The high and lower singers are built in. Each one can sing your message with a different delivery.</p>' +
    (extra ? '<h3>Guest voices</h3>' : '') +
    (banks.has('canary') ? '<p><a href="https://jaevocalproject.weebly.com/canary.html" target="_blank" rel="noreferrer">Canary Arpasing by JAE VOCAL PROJECT and Mina Moonrise</a>. No redistribution, voice changers or AI training.</p>' : '') +
    (banks.has('jlyn') ? '<p><a href="https://vlbonnieutauvoice.carrd.co/" target="_blank" rel="noreferrer">J-LYN by vlbonnie</a>. Credit J-LYN, check the terms for commercial use and keep the recordings out of AI systems.</p>' : '') +
    (banks.has('ser0') ? '<p><a href="https://jaevocalproject.weebly.com/ser0.html" target="_blank" rel="noreferrer">Ser0 by Purpled and JAE VOCAL PROJECT</a> supports Spanish. No hate speech, AI voices or voice changers. Check the terms for self-published work.</p>' : '') +
    (extra ? '<p>Keep voice credits when publishing. Check each voicebank’s terms before commercial use. Canary also restricts political, hateful and illegal content.</p>' : '');
}

function bindSettings() {
  window.dittyPhone?.bindUpdates?.(document.querySelector('.preferences'));
  const featured = $('#featured');
  $('#layout').onchange = event=>{
    // Respect a user's saved choice or a toggle made in this same dialog.
    if (!featured.dataset.changed) featured.setAttribute('aria-checked',String(featuredDefault(event.target.value==='classic')));
  };
  const input = $('#newPhoto');
  const select = file => {
    photoEdit = file;
    if (portraitUrl) URL.revokeObjectURL(portraitUrl);
    portraitUrl = file ? urlFor(file) : '';
    $('.profilePhoto .avatar').outerHTML = avatar();
    $('.removePhoto').hidden = !file;
  };
  $('.removePhoto').onclick = () => select(null);
  $('.changePhoto').onclick = () => input.click();
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(mediaType(file)) || file.size > 25*1024*1024) {
      return notify('Choose a JPEG, PNG or WebP photo under 25 MB.');
    }
    editFrame({draft:{original:file},portrait:true,modal,urlFor,apply:async (file,frame)=>{
      const {signal} = dialogLife;
      try {
        const result = await backgroundClip(file,signal,frame,192);
        if (!signal.aborted) { select(result); close(); }
      } catch (error) { if (!signal.aborted) report(error); }
    }}).catch(report);
  };
}
function settings() {
  return header('Settings','back')+
    '<section class="scroll preferences"><div class="row profilePhoto">'+avatar()+
    '<button class="changePhoto">Change photo</button><button class="removePhoto" '+(photo?'':'hidden')+'>Remove</button>'+
    '<input type="file" id="newPhoto" accept="image/jpeg,image/png,image/webp" hidden></div>'+
    '<label>Display name<input id="name" maxlength="32" value="'+esc(username)+'"></label>'+
    '<label>App layout<select id="layout"><option value="classic" '+(classic?'selected':'')+'>Ditty 2.9</option><option value="android" '+(classic?'':'selected')+'>Android revival</option></select></label>'+
    (native ? '' : '<label>Server key (optional)<input id="key" type="password" autocomplete="off" placeholder="For protected servers" value="'+esc(sessionStorage.getItem('key')||'')+'"></label>')+
    '<button id="featured" role="switch" class="row toggle" data-do="featured" aria-checked="'+showFeatured+'">Show featured ditty on Home<i></i></button>'+
    '<h3>Ditty Revival</h3><p>'+esc(failure || songs.length+' songs · '+(studio.video?'MP4 ready':'FFmpeg missing'))+'</p>'+
    credits()+'<h3>About</h3>'+
    '<p>Posts, likes and comments stay '+storage+'. '+(native?'Save your favorites before deleting the app.':'Download your favorites before clearing site data.')+'</p>'+
    '<p>Independent fan revival. Unaffiliated with Zya.</p><a class="textLink" href="/about">About Ditty</a><button class="textLink" data-do="intro">Replay intro</button></section>'+next('saveSettings','SAVE');
}

function results() {
  if (failure) return empty('circle-alert',failure)+'<button data-do="retry" class="textLink">TRY AGAIN</button>';
  const showTags = page==='discover' && !category && (classic || search.trim().startsWith('#'));
  const tags = showTags ? trending([...posts.filter(p=>!p.private),...(showFeatured?[featured]:[])],search,cover) : '';
  if (showTags && search.trim().startsWith('#')) return tags;
  return tags+(showTags && !search.trim()?'<h2 class="songsTitle">Songs</h2>':'')+songList({
    songs,archive,voices:studio.voices || [],used:new Set(posts.map(p=>p.songId)),
    selected:page==='songs'?draft.song?.id:null,category,tab:page==='discover'?'EXPLORE':tab,search,playable,titleCovers:!classic,
  });
}
function browse() {
  const trends = classic && page==='discover' && !category;
  return '<div class="search">'+icon('search')+'<input type="search" id="search" aria-label="Search songs" placeholder="'+(trends?'Search songs and #tags':'Search songs')+'" value="'+esc(search)+'">'+
    (trends?btn('importSong','mic','Hum or import a melody'):'')+'</div>'+
    '<section class="scroll" id="results">'+results()+'</section><audio id="audio"></audio>';
}
function discover() {
  return (classic && !category?'':header(esc(category || 'Discover'),category?'all':''))+browse();
}
function chooser() {
  return header(esc(category || 'CHOOSE YOUR SONG'),category?'all':'back')+tabs(['HOTTEST','EXPLORE','MY SONGS'],tab,'songsTab')+browse();
}

async function newDraft(song, source, text='') {
  if (!song) return notify(failure || 'No songs loaded yet.');
  const voice = source?.voice && singer(source.voice) ? source.voice : song.savedSinger || 'auto';
  const take = { id:crypto.randomUUID(), song, text, voice, style:source?.style || 'auto', caption:'', private:false };
  // Sing again restores reusable artwork. Use song begins with a blank canvas.
  if (text && source) {
    take.loop = source.loop;
    take.look = source.look;
    if (source.cat) {
      const { signal } = live;
      featuredPhoto ??= await (await api('/cat.jpg',{signal})).blob();
      take.original = featuredPhoto;
      take.crop = source.crop;
      take.background = await backgroundClip(featuredPhoto,signal,take.crop);
      if (signal.aborted) return;
    }
  }
  draft = take;
  tool = classic || take.loop ? 'GIFS':'LIBRARY';
  navigate('compose');
}
function compose() {
  const song = draft.song;
  const voice = singer(draft.voice) ?? (studio.voices?.length ? {name:'Choose'} : null);
  const spanish = voice?.language === 'es';
  const textarea = '<textarea id="message" maxlength="140" aria-label="Message" lang="'+(spanish?'es':'en')+'" placeholder="'+(spanish?'escribe tu mensaje':'type your message')+'">'+esc(draft.text)+'</textarea>';
  if (classic) return centeredComposer({draft,voice,style:styleLabel(),textarea,playIcon:'<span class="play">'+icon('play')+'</span>'});
  return header('','back')+
    '<div class="row selection"><button class="preview" data-do="play" aria-label="Play preview">'+art(song,true)+'<span class="play">'+icon('play')+'</span></button>'+
    '<button class="change" data-do="songs">'+details(song)+'<small>tap to change song</small></button>'+btn('songs','chevron-right','Choose song')+'</div>'+
    '<div class="message">'+textarea+
    '<div class="counter">'+
      (voice ? '<button class="voice" data-do="singers" title="Choose singer">'+icon('mic')+esc(voice.name)+icon('chevron-down')+'</button>' : '')+
      '<button class="voice" data-do="voice" title="Singing style">'+icon('audio-lines')+styleLabel()+icon('chevron-down')+'</button><span id="count"></span></div></div>'+
    next('enhance')+'<audio id="audio" preload="none"></audio>';
}
const styles = [
  {id:'auto',name:'Auto',hint:'Match the rhythm of your song'},
  {id:'hardtune',name:'Hard tune',hint:'Quick jumps and flat, clipped notes'},
  {id:'natural',name:'Natural',hint:'Smooth slides and vibrato on long notes'},
  {id:'rap',name:'Rap',hint:'Spoken rhythm with a strong attack'},
];
function styleLabel() {
  return styles.find(s=>s.id===draft.style)?.name || 'Auto';
}
function soundPicker(title, rows, footer) {
  preview.stop();
  const signal = modal('<section class="sheet singers"><h2>'+esc(title)+btn('close','x','Close')+'</h2>'+
    '<div role="alert"></div>'+rows+'<p>'+esc(footer)+'</p></section>');
  dialog.scrollTop = 0;
  signal.addEventListener('abort', preview.stop, { once:true });
}
function soundRow({id,name,hint}, field) {
  const style = field === 'style';
  const active = id === draft[field];
  return '<div class="row"><button class="audition" data-do="'+(style?'tryStyle':'audition')+':'+id+'" data-title="'+esc(name)+'" aria-label="Play '+esc(name)+'">'+
    '<span class="play">'+icon('play')+'</span></button>'+
    '<button class="pick" data-do="'+(style?'style':'singer')+':'+id+'" aria-pressed="'+active+'"><span><b>'+esc(name)+'</b><small>'+esc(hint)+'</small></span>'+
    (active ? icon('check') : '')+'</button></div>';
}
function chooseSinger() {
  const match = singer('auto');
  const row = item => soundRow(item,'voice');
  const groups = [...new Set(studio.voices.map(v => v.group))].map(group => {
    const voices = studio.voices.filter(v => v.group === group);
    return '<h3>'+esc(group)+'</h3>'+voices.map(row).join('');
  });
  const automatic = match ? row({ id:'auto', name:'Match the song', hint:match.name+' · '+draft.song.title }) : '';
  soundPicker('Choose a singer',automatic+groups.join(''),'Play a sample with your own words before you choose.');
}
function trySound(button, changes) {
  dialog.querySelector('[role="alert"]').textContent = '';
  const take = {...draft,...changes};
  if (!take.text.trim() && !take.song.local && singer(take.voice)?.language === 'es') {
    take.text = 'Hola, buenos días. ¿Cómo estás?';
  }
  return preview.toggle(button,take);
}
function bindComposer() {
  const input = $('#message');
  function change() {
    if (draft.text !== input.value) draft.movie = null;
    draft.text = input.value;
    $('#count').textContent = draft.text.length+'/140';
    if (classic) $('.remaining').style.setProperty('--progress', (100*draft.text.length/140)+'%');
    $('.next').disabled = !canSing(draft.text);
    preview.stop();
  }
  input.oninput = change;
  change();
  if (classic) centerText(input,live.signal);
  else input.addEventListener('focus',()=>input.parentElement.classList.add('editing'),{once:true});
}

function paintPlayButton(button, state) {
  const target = button.querySelector('.play');
  const title = button.classList.contains('sample') ? songById(button.dataset.do.split(':')[1])?.title : button.dataset.title || 'preview';
  target.innerHTML = state === 'loading'?'<i class="spin"></i>':icon(state);
  button.setAttribute('aria-label', state === 'loading'?'Stop loading':(state === 'pause'?'Pause ':'Play ')+title);
  button.classList.toggle('playing',state === 'pause');
}

function gifOption(id,label,content) {
  return '<button data-do="gif:'+id+'" aria-pressed="'+(id===draft.loop)+'" aria-label="'+esc(label)+'">'+content+'</button>';
}
function gifGrid(search='') {
  const matches = searchSubjects(search);
  if (!matches.length) return empty('search','No matching GIFs. Try a different word or add your own.');
  return '<div class="gifGrid">'+matches.map(id=>gifOption(id,id+' GIF','<img loading="lazy" src="/gifs/'+id+'.gif" alt="">')).join('')+'</div>';
}
function openGifs() {
  preview.pause();
  const tag = draft.text.match(/#[\p{L}\p{N}_]+/u)?.[0] || '';
  const suggested = tag && matchSubject(tag) ? tag : '';
  modal('<section class="searchGifs">'+header('Gif Picker','close',btn('gifSearch','search','Search GIFs'))+
    '<div class="gifSearch"><input type="search" aria-label="Search GIFs" placeholder="Search GIFs" value="'+esc(suggested)+'">'+
    '<button data-do="upload">'+icon('plus')+'Your GIF</button></div>'+
    '<div class="gifs scroll">'+gifGrid(suggested)+'</div></section>');
  const input = $('.gifSearch input');
  input.oninput = () => { $('.searchGifs .gifs').innerHTML = gifGrid(input.value); };
}
function gifPicker() {
  return '<div class="gifs"><div class="gifTop">'+
    gifOption('auto','Match GIFs to words',icon('sparkles')+'Auto GIFs')+
    '<button data-do="upload">'+icon('plus')+'Your GIF</button></div>'+gifGrid()+'</div>';
}

function enhance() {
  const saveAudio = '<button class="audioDownload" data-do="saveAudio" aria-label="Save audio as WAV" title="Save audio as WAV">'+icon('download')+'WAV</button>';
  const head = classic ? header('Enhance','back',saveAudio+btn('make','forward','Next')) : header('enhance!', 'back',saveAudio);
  const bar = classic ? tabs(['GIFS','LIBRARY','RECORD'],tool,'tool') : tabs(['LIBRARY','GIFS','RECORD'],tool,'tool');
  const panel = '<div class="panel"></div>';
  return head+'<div class="scroll studio"><div class="stage">'+
    '<div class="background"></div><canvas width="480" height="480"></canvas>'+
    '<div class="marquee"><div><b>'+esc(draft.song.title)+' &nbsp; • &nbsp; '+esc(draft.song.artist)+'</b></div><span class="mark"></span></div>'+
    '<button data-do="play" aria-label="Play preview"><span class="play">'+icon('play')+'</span></button>'+
    (classic?'<input id="seek" type="range" aria-label="Preview position" step="0.01" disabled>':'')+
    '</div>'+(classic?panel+bar:bar+panel)+
    '<input id="file" type="file" hidden><audio id="audio"></audio></div>'+(classic?'':next('make'));
}

function showTools() {
  const [symbol,label,action] = tool==='RECORD'?['video','record a new one','record']:['images','pick a photo or video from your library','upload'];
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed',String(b.dataset.do === 'tool:'+tool));
  $('.panel').innerHTML = classic ? enhancePanel(tool,draft) : tool==='GIFS'?gifPicker():'<div class="tools"><button data-do="'+action+'">'+icon(symbol)+label+'</button></div>';
  $('#file').accept = tool==='GIFS'?'image/gif':'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime';
}

function showStage() {
  stageLife?.abort();
  stageLife = new AbortController();
  const {signal} = stageLife;
  const bg = draft.background;
  const poster = draft.still && bg ? ' poster="'+urlFor(draft.still,signal)+'"' : '';
  const media = !bg ? '' : mediaType(bg).startsWith('image/') ? '<img alt="" src="'+urlFor(bg,signal)+'">' :
    '<video muted playsinline loop preload="auto"'+poster+' src="'+urlFor(bg,signal)+'"></video>';
  let label = '';
  if (draft.loop === 'auto') label = 'Auto GIFs';
  else if (draft.loop || draft.isGif) label = 'GIF';
  else if (bg) label = 'background';
  $('.background').innerHTML = media;
  const adjustment = draft.original ? btn('adjust','crop','Edit background') : '';
  $('.mark').innerHTML = label && !classic ? '<span class="added">'+label+'</span>'+adjustment+btn('clear','x','Remove background'):'';
  if (classic) $('.enhance header [data-do="make"]').classList.toggle('ready',!!label);
  animate($('canvas'),$('#audio'),draft,signal).catch(report);
  showTools();
}

function bindEnhance() {
  if (classic) seekControl($('#audio'),$('#seek'),live.signal);
  const name = $('.marquee b');
  const observer = new ResizeObserver(() => {
    const offset = name.parentElement.clientWidth - name.offsetWidth;
    name.style.setProperty('--offset', offset+'px');
    name.classList.toggle('moving', offset < 0);
  });
  observer.observe(name.parentElement);
  live.signal.addEventListener('abort', () => {
    observer.disconnect();
    stageLife?.abort();
  }, {once:true});
  showStage();
  if (classic) preview.prepare($('.stage [data-do="play"]'),draft);
  $('#file').onchange = e => chooseMedia(e.target.files[0]);
  const onDrop = e => {
    e.preventDefault();
    if (e.type === 'drop') chooseMedia(e.dataTransfer.files[0]);
  };
  for (const name of ['drop','dragover']) app.addEventListener(name,onDrop,{signal:live.signal});
}
async function chooseMedia(blob,crop) {
  if (!blob) return;
  preview.pause();
  if (!blob.size || !supported.includes(mediaType(blob))) return notify('Choose a JPG, PNG, WebP, GIF, MP4, MOV or WebM.');
  if (blob.size > 50e6) return notify('Choose a file smaller than 50 MB.');
  const signal = modal('<div class="loading"><i class="spin"></i><strong>preparing your background</strong><button data-do="close">Cancel</button></div>');
  try {
    const background = await backgroundClip(blob, signal, crop);
    const still = mediaType(background).startsWith('video/') ? await thumbnail(background,.015) : null;
    if (signal.aborted) return;
    close();
    draft.background = background;
    draft.still = still;
    draft.original = blob;
    draft.crop = crop;
    draft.isGif = mediaType(blob) === 'image/gif';
    draft.loop = '';
    draft.movie = draft.filtered = null;
    showStage();
  } catch (e) {
    if (!signal.aborted) { close(); report(e); }
  }
}

async function record(deviceId) {
  preview.pause();
  const signal = modal('<div class="camera"><div class="viewfinder"><video playsinline muted autoplay></video>'+
    '<b class="cue"></b><progress value="0" max="1"></progress>'+btn('close','x','Cancel recording')+
    '<button class="switchCamera iconBtn" aria-label="Switch camera" hidden>'+icon('flip-camera')+'</button></div>'+
    '<audio preload="auto"></audio><p role="status">Opening camera…</p><div class="capture">'+
    btn('record','rotate-ccw','Retake')+'<button class="shutter" disabled aria-label="Start recording"></button>'+
    '<button class="done" disabled>Done</button></div></div>');
  const info = $('.camera p'), button = $('.shutter'), done = $('.camera .done'), cue = $('.camera .cue');
  const meter = $('.camera progress'), audio = $('.camera audio');
  const retry = $('.capture .iconBtn');
  const flip = $('.switchCamera');
  window.addEventListener('pagehide',close,{signal});
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) return;
    if (!done.disabled) done.click();
    else close();
  },{signal});
  retry.disabled = true;
  try {
    // Framing and switching lenses can start immediately. Only the shutter
    // needs to wait for the track, so the first beat lines up with capture.
    let stopStatus;
    const [session, track, timing] = await Promise.all([
      camera($('.camera video'), signal, deviceId).then(session=>{
        if (signal.aborted) return;
        if (session.next) {
          flip.hidden = false;
          flip.onclick = () => record(session.next);
        }
        info.textContent = 'Preparing the song…';
        stopStatus = renderStatus($('.stage canvas'),signal,label=>{ info.textContent = label; });
        return session;
      }),
      songApi('/song/play.wav',draft,{signal}).then(r => r.blob()),
      songApi('/song/timing',draft,{signal}).then(r => r.json()),
    ]);
    if (signal.aborted) return;
    stopStatus();
    const { recorder, result } = session;
    retry.onclick = e => { e.stopPropagation(); record(deviceId); };
    const url = URL.createObjectURL(track);
    audio.src = url;
    audio.oncanplay = () => {
      if (recorder.state !== 'inactive') return;
      info.textContent = 'Tap to record along with the song';
      button.disabled = false;
    };
    function progress() {
      const t = audio.currentTime;
      meter.value = t / timing.duration;
      const current = timing.words.find(w => t >= w.startTime && t < w.endTime);
      cue.textContent = current?.display || current?.word || '';
      if (recorder.state === 'recording') {
        info.textContent = 'Tap to pause · '+Math.ceil(Math.max(0, timing.duration-t))+'s';
      }
    }
    const timer = setInterval(progress, 33);
    signal.addEventListener('abort', () => {
      clearInterval(timer);
      audio.pause();
      URL.revokeObjectURL(url);
    }, {once:true});
    function pause() {
      if (recorder.state !== 'recording') return;
      recorder.pause();
      audio.pause();
      button.classList.remove('recording');
      button.setAttribute('aria-label','Resume recording');
      info.textContent = 'Paused · Tap to continue';
    }
    function finish() {
      if (recorder.state === 'inactive') return;
      recorder.stop();
      audio.pause();
      button.disabled = done.disabled = true;
    }
    audio.onended = done.onclick = finish;
    audio.onplaying = () => {
      if (signal.aborted) return;
      if (recorder.state === 'inactive') recorder.start();
      else if (recorder.state === 'paused') recorder.resume();
      flip.hidden = true;
      button.disabled = retry.disabled = done.disabled = false;
      button.classList.add('recording');
      button.setAttribute('aria-label','Pause recording');
      progress();
    };
    button.onclick = () => {
      if (recorder.state === 'recording') return pause();
      button.disabled = true;
      audio.play().catch(() => {
        info.textContent = 'Tap to start the song';
        button.disabled = false;
      });
    };
    const blob = await result;
    if (signal.aborted) return;
    close();
    chooseMedia(blob);
  } catch (e) {
    if (signal.aborted) return;
    close();
    notify(e.name === 'Error' ? e.message : 'Camera unavailable. Allow camera access or pick a video from your library.');
  }
}

async function make() {
  preview.pause();
  if (draft.movie) return navigate('share');
  const signal = modal('<div class="loading"><i class="spin"></i><strong>making your ditty</strong><p>preview loading, please wait…</p><button data-do="close">Cancel</button></div>');
  try {
    const output = await movie(draft, signal);
    if (signal.aborted) return;
    const poster = await thumbnail(output);
    if (signal.aborted) return;
    draft.poster = poster;
    draft.movie = output;
    draft.filtered = null;
    navigate('share');
  } catch (e) {
    if (!signal.aborted) { close(); report(e); }
  }
}
const player = '<video id="player" controls playsinline loop></video>';
function sharePage() {
  const caption = '<input id="caption" aria-label="Caption" value="'+esc(draft.caption)+'" placeholder="caption and #tag #ditty" maxlength="200">';
  const hint = '<p class="hint">Posts and private videos are saved '+storage+'.</p>';
  if (classic) return header('Filter + Share','back',btn('save','download','Save video')+btn('shareFile','share-2','Share'))+
    '<section class="scroll">'+filterPlayer(player)+caption+hint+'</section>'+publishButtons();
  return header('Share','back')+'<section class="scroll">'+filterPlayer(player)+
    '<button role="switch" aria-checked="'+!draft.private+'" class="row toggle" data-do="privacy">post to your profile<i></i></button>'+
    '<button role="switch" aria-checked="'+draft.private+'" class="row toggle" data-do="privacy">keep it private<i></i></button>'+
    caption+
    '<div class="exports"><button data-do="save">'+icon('download')+'Save video</button><button data-do="shareFile">'+icon('share-2')+'Share</button></div>'+
    hint+'</section>'+next('post',draft.private?'SAVE PRIVATE':'POST');
}

// Preview color changes instantly, then encode just the chosen look once.
// The export is built from the original frames, not a previously filtered MP4.
async function finishMovie(action,button) {
  const item = draft;
  const look = item.look || 'fresh';
  let clip = item.movie;
  if (look !== 'fresh') {
    if (item.filtered?.look !== look) {
      $('#player').pause();
      const signal = modal('<div class="loading"><i class="spin"></i><strong>Applying filter…</strong><button data-do="close">Cancel</button></div>');
      try {
        const file = await movie(item,signal,look);
        if (signal.aborted) return;
        item.filtered = {look,file};
      } finally { if (!signal.aborted) close(); }
    }
    clip = item.filtered.file;
  }
  if (action === 'save') return download(clip,'ditty.mp4');
  if (action === 'shareFile') {
    if (dialog.open) close();
    if (!phone && navigator.share && navigator.userActivation?.isActive===false) {
      return modal('<div class="sheet"><h2>Ready to share'+btn('close','x','Close')+'</h2>'+next('shareFile','SHARE VIDEO')+'</div>');
    }
    return notify(await share(clip,item.song.title));
  }
  const controls = app.querySelectorAll('[data-do="post"],[data-do="privatePost"]');
  controls.forEach(el=>{ el.disabled=true; });
  try {
    const post = { id:crypto.randomUUID(), songId:item.song.id, title:item.song.title, text:item.text,
      voice:item.voice === 'auto' ? item.song.voice || 'auto' : item.voice, style:item.style, look,
      loop:item.loop,
      caption:item.caption.trim(), private:classic?action==='privatePost':item.private,
      created:Date.now(), comments:[], poster:look==='fresh' && item.poster ? item.poster : await thumbnail(clip) };
    // Keep a reference to the bundled picture only. User media is part of
    // the exported film and is never saved as a separate source file here.
    if (featuredPhoto && item.original === featuredPhoto) {
      post.cat = true;
      post.crop = item.crop;
    }
    await library.save(post,clip);
    posts.unshift(post);
    if (button.isConnected) {
      draft = {song:item.song};
      profile = post.private?'PRIVATE':'POSTS';
      navigate(post.private?'profile':'home',true);
    }
    notify(post.private?'Saved privately':'Posted to your profile');
  } finally { controls.forEach(el=>{ el.disabled=false; }); }
}
async function fileFor(p) {
  const file = p === featured ? await (await api('/featured.mp4')).blob() : await library.load(p.id);
  if (!file) throw Error('This ditty is no longer saved.');
  return file;
}
function byline(p) {
  const song = songById(p.songId);
  const voice = studio.voices?.find(v=>v.id===(p.voice==='auto'?song?.voice:p.voice));
  return '<div class="byline">'+
    (p.private ? '<span>'+icon('lock-keyhole')+'Private</span>' : '')+
    (voice ? '<span>'+icon('mic')+esc(voice.name)+'</span>' : '')+
    (song ? '<button data-do="resing:'+p.id+'">Sing again</button>' : '')+
    '</div>';
}
function watch() {
  const p = current();
  return header(esc(p.title),'back',btn('savePost','download','Download')+btn('sharePost:'+p.id,'share-2','Share')+
    (p === featured?'':btn('delete','trash-2','Delete')))+
    '<div class="theater">'+player+'</div>'+byline(p)+'<p class="caption">'+esc(p.caption)+'</p>'+
    '<div class="actions">'+heart(p)+btn('comments:'+p.id,'message-circle','Comments')+
    (p === featured?'':btn('editPost','ellipsis','Edit caption and privacy'))+
    '<button data-do="remix:'+p.id+'" class="track">'+icon('music')+'Use song</button></div>';
}
function editPost(p) {
  if (!p || p===featured) return;
  $('#player').pause();
  const signal = modal('<section class="sheet editPost"><h2>Edit ditty'+btn('close','x','Close')+'</h2>'+
    '<label>Caption<textarea id="newCaption" maxlength="200" placeholder="caption and #tag #ditty">'+esc(p.caption)+'</textarea></label>'+
    '<button class="row toggle" role="switch" data-do="keepPrivate" aria-checked="'+!!p.private+'">Keep it private<i></i></button>'+
    '<p>Private videos stay off Home and Discover. All posts are local to '+container+'.</p>'+
    '<p role="alert"></p><button class="next">SAVE</button></section>');
  const save = dialog.querySelector('.next');
  save.onclick = async () => {
    const updated = { caption:$('#newCaption').value.trim(),
      private:dialog.querySelector('[role="switch"]').getAttribute('aria-checked')==='true' };
    save.disabled = true;
    try {
      await library.save({...p,...updated});
      Object.assign(p,updated);
      if (signal.aborted) return;
      profile = p.private ? 'PRIVATE' : 'POSTS';
      $('.byline').outerHTML = byline(p);
      $('.caption').textContent = p.caption;
      close();
      notify('Changes saved');
    } catch (error) {
      if (!signal.aborted) { save.disabled=false; report(error); }
    }
  };
}
async function openVideo(p,signal) {
  if (p === featured) $('#player').poster = '/cat.jpg';
  else if (p.poster) $('#player').poster = urlFor(p.poster);
  const blob = await fileFor(p);
  if (signal.aborted) return;
  $('#player').src = urlFor(blob);
  $('#player').play().catch(() => {});
}
function comments(p) {
  modal('<div class="sheet"><h2>Comments'+btn('close','x','Close')+'</h2><section class="replies">'+
    (p.comments.map(c => '<p><b>'+esc(username)+'</b> '+esc(c.text)+'</p>').join('') || '<p>No comments yet</p>')+
    '</section><form><input id="comment" aria-label="Comment" placeholder="Add a comment…" maxlength="200" required><button aria-label="Send comment">'+icon('send')+'</button></form><small>Only visible '+storage+'</small></div>');
  dialog.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const text = $('#comment').value.trim();
    if (!text) return;
    p.comments.push({text,time:Date.now()});
    try {
      await library.save(p);
      comments(p);
    } catch (error) { p.comments.pop(); close(); report(error); }
  };
}

async function act(button) {
  const [action, value] = button.dataset.do.split(':');
  if (sections.includes(action)) {
    category = search = '';
    profile = 'POSTS';
    navigate(action,true);
    return;
  }
  const p = postById(value);
  switch (action) {
    case 'back': return back();
    case 'begin': return finishIntro();
    case 'close': return close();
    case 'intro': return navigate('intro');
    case 'settings': return navigate('settings');
    case 'keepPrivate':
    case 'featured':
      button.setAttribute('aria-checked', String(button.getAttribute('aria-checked') !== 'true'));
      if (action==='featured') button.dataset.changed = 'yes';
      return;
    case 'saveSettings':
      if (photoEdit !== photo) {
        const updated = photoEdit;
        await library.setPhoto(updated);
        photo = updated;
        if (!button.isConnected) return;
      }
      username = $('#name').value.trim() || 'you';
      localStorage.setItem('username', username);
      classic = $('#layout').value === 'classic';
      localStorage.setItem('layout',$('#layout').value);
      if (!native) sessionStorage.setItem('key',$('#key').value.trim());
      showFeatured = $('#featured').getAttribute('aria-checked') === 'true';
      if ($('#featured').dataset.changed) localStorage.setItem('showFeatured',showFeatured?'yes':'no');
      await catalog();
      if (failure) notify(failure);
      else { back(); notify('Settings saved'); }
      return;
    case 'help':
      modal('<div class="sheet"><h2>Make a ditty'+btn('close','x','Close')+'</h2><p>Type a message and tap the cover to hear it sung. Tap the song title to pick another tune.</p><p>Add a GIF, photo or video, or let Ditty animate the words. Then save your MP4 or share it.</p><small>Independent revival · Posts stay on this device</small>'+next('new','MAKE A DITTY')+'<a class="textLink" href="/about">Hear more examples</a><a class="textLink" href="/about#originals">Watch original Ditty videos</a></div>');
      return;
    case 'profileTab': profile = value; return render();
    case 'tag':
      category = '';
      search = value;
      return page === 'discover' ? render() : navigate('discover',true);
    case 'clearTag': search = ''; return render();
    case 'new': return newDraft(draft.song || songById(example.songId));
    case 'editPost': return editPost(current());
    case 'resing':
    case 'remix':
      if (!songById(p.songId) && p.songId.startsWith('local-')) return notify('Import this song again in My Songs to reuse it.');
      return newDraft(songById(p.songId), p, action==='resing'?p.text:'');
    case 'like': {
      const previous = p.liked;
      button.disabled=true;
      p.liked = p.liked ? 0 : Date.now();
      try { await library.save(p); }
      catch(e) { p.liked = previous; button.disabled=false; throw e; }
      button.outerHTML = heart(p);
      return;
    }
    case 'comments': return comments(p);
    case 'songs':
      category = search = ''; tab = 'HOTTEST';
      return navigate('songs');
    case 'songsTab': tab = value; category = search = ''; return render();
    case 'importSong': {
      const item = value && archive.find(r=>r.id===value && !r.listedOnly);
      const context = page === 'discover' ? {text:'',style:'auto',voice:'auto'} : draft;
      return openImporter({modal,dialog,btn,icon,preview,draft:context,item,voices:studio.voices,match:item && singer(item.voice),onSave(song,active) {
        songs = [...songs.filter(s=>s.id!==song.id),song];
        if (active) {
          close();
          notify('Added to My Songs');
          if (page === 'discover') return newDraft(song);
          draft.song = song;
          if (song.savedSinger) draft.voice = song.savedSinger;
          draft.movie = null;
          back();
        }
      }});
    }
    case 'exportSong': {
      const song = songById(value);
      if (!song?.local) return;
      preview.stop();
      modal('<section class="sheet importer"><h2>Export song'+btn('close','x','Close')+'</h2>'+
        '<p>“'+esc(song.title)+'” includes the full melody file and any backing file, even outside the selected section. Only share files you have permission to share.</p>'+
        '<label>Singer<select id="exportSinger"></select></label><p role="alert"></p>'+
        next('saveSongFile:'+value,'SAVE .DITTY FILE')+'</section>');
      const select = dialog.querySelector('#exportSinger');
      select.add(new Option('Match the song','auto'));
      for (const v of studio.voices) select.add(new Option(v.name,v.id));
      select.value = page==='songs' && draft.song.id===value ? draft.voice : song.savedSinger || 'auto';
      return;
    }
    case 'saveSongFile': {
      const song = songById(value);
      if (!song?.local) return;
      button.disabled = true;
      try {
        const file = await library.exportSong(song,dialog.querySelector('#exportSinger').value);
        if (button.isConnected) await download(file,'song.ditty');
        if (button.isConnected) close();
      } finally {
        button.disabled = false;
      }
      return;
    }
    case 'forget':
      preview.stop();
      return modal('<div class="sheet"><h2>Remove this song?</h2><p>Remove “'+esc(songById(value).title)+'” from '+container+'? Your original file and saved videos will stay on this device.</p>'+
        '<div role="alert"></div>'+next('confirmForget:'+value,'REMOVE')+'<button class="textLink" data-do="close">Cancel</button></div>');
    case 'confirmForget':
      if (!songById(value)?.local) return close();
      await library.removeSong(value);
      songs = songs.filter(s=>s.id!==value);
      if (draft.song?.id === value) {
        draft.song = songById(example.songId) || songs[0];
        draft.movie = null;
      }
      api('/song/import/'+value,{method:'DELETE'}).catch(()=>{});
      close();
      return render();
    case 'category': category = value; playable = false; return render();
    case 'archiveMode': playable = value === 'ready'; return render();
    case 'all': category = search = ''; return render();
    case 'pick':
      if (page === 'discover') return newDraft(songById(value));
      if (draft.song.id !== value) {
        draft.movie = null;
        if (songById(value).savedSinger) draft.voice = songById(value).savedSinger;
      }
      draft.song = songById(value);
      return back();
    case 'retry': await catalog(); return render();
    case 'play': return preview.toggle(button, draft);
    case 'sample': return preview.toggle(button, {
      song:songById(value), text:page==='songs'?draft.text:'', style:page==='songs'?draft.style:'auto',
      voice:page==='songs' && draft.song.id===value ? draft.voice : songById(value).savedSinger || (page==='songs'?draft.voice:'auto')
    });
    case 'singers': return chooseSinger();
    case 'audition': return trySound(button,{voice:value});
    case 'tryStyle': return trySound(button,{style:value});
    case 'singer': draft.voice = value; draft.movie = null; return render();
    case 'voice': return soundPicker('Singing style',styles.map(s=>soundRow(s,'style')).join(''),
      singer(draft.voice)?.credit || studio.credit || studio.voice);
    case 'style': draft.style = value; draft.movie = null; return render();
    case 'enhance': return navigate('enhance');
    case 'tool': tool = value; return showTools();
    case 'gifPicker': return openGifs();
    case 'gifSearch': return $('.gifSearch input').focus();
    case 'upload':
      preview.pause();
      if (dialog.open) close();
      $('#file').value = ''; return $('#file').click();
    case 'adjust':
      preview.pause();
      return editFrame({draft,modal,urlFor,apply:chooseMedia});
    case 'record': return record();
    case 'gif':
    case 'clear':
      if (dialog.open) close();
      draft.loop = value || '';
      draft.isGif = false;
      draft.still = draft.original = draft.crop = draft.background = draft.movie = draft.filtered = null;
      return showStage();
    case 'make': return make();
    case 'saveAudio': {
      const {signal} = live;
      button.disabled = true;
      try {
        const wav = await (await songApi('/song/play.wav',draft,{signal})).blob();
        if (!signal.aborted) await download(wav,'ditty.wav');
      } finally { button.disabled = false; }
      return;
    }
    case 'privacy':
      draft.private = !draft.private;
      document.querySelectorAll('.toggle').forEach((b,i) => b.setAttribute('aria-checked',String(i?draft.private:!draft.private)));
      $('.next').textContent = draft.private?'SAVE PRIVATE':'POST';
      return;
    case 'save':
    case 'shareFile':
    case 'privatePost':
    case 'post': return finishMovie(action,button);
    case 'watch': return navigate('watch',false,value);
    case 'savePost': return download(await fileFor(current()),'ditty.mp4');
    case 'sharePost': return notify(await share(await fileFor(p),p.title));
    case 'delete':
      modal('<div class="sheet"><h2>Delete this ditty?</h2><p>This removes the saved video and its comments from '+container+'.</p>'+next('confirmDelete','DELETE')+'<button class="textLink" data-do="close">Cancel</button></div>');
      return;
    case 'confirmDelete':
      await library.remove(selectedId);
      posts = posts.filter(item => item.id !== selectedId);
      close(); back();
  }
}
document.addEventListener('click', e => {
  $('#notice').classList.remove('visible');
  const target = e.target.closest('[data-do]');
  if (target) act(target).catch(report);
  else if (e.target === dialog) close();
});

async function start() {
  const loading = catalog();
  const local = Promise.all([library.all(),library.getPhoto()]).then(([items,portrait]) => {
    photo = portrait;
    const saved = items.find(p => p.id === featured.id);
    if (saved) { featured.liked = saved.liked; featured.comments = saved.comments; }
    posts = items.filter(p => p.id !== featured.id).sort((a,b) => b.created-a.created);
  }).catch(() => notify(native?'Storage unavailable. You can still export MP4s.':'Browser storage unavailable. You can still download MP4s.'));
  if (!localStorage.getItem('intro') && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    navigate('intro',true);
  }
  await Promise.all([loading,local]);
  if (page !== 'intro') openLink();
  if (failure) notify(failure);
}
start().catch(report);
