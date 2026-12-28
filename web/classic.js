// Markup that differs between the 2.9 social app and the Android revival.
// Both use the same project, playback, navigation and export code.
import { esc, icon, btn, empty } from './ui.js';
import { art } from './song-list.js';

export const wordmark = '<svg class="wordmark" role="img" aria-label="Ditty"><use href="/icons.svg#ditty"/></svg>';

export function socialNav(page) {
  return '<nav aria-label="Main">'+[
    ['home','simple-home','Home'],['discover','search','Discover'],
    ['activity','flash','Activity'],['profile','account','My Profile'],
  ].map(([name,symbol,label]) =>
    '<button data-do="'+name+'" '+(page===name?'aria-current="page"':'')+'>'+icon(symbol)+label+'</button>'
  ).join('')+btn('new','plus','New ditty','create')+'</nav>';
}

export function centeredComposer({draft,voice,style,textarea,playIcon}) {
  const s = draft.song;
  return '<div class="songBar">'+btn('back','x','Close')+
    '<button class="change" data-do="songs"><strong>'+esc(s.title)+'</strong>'+
    (s.local?'<small>My Songs</small>':'<small>As made famous by</small>')+
    '<small>'+esc(s.local?s.detail.mix:s.artist)+'</small></button>'+btn('songs','chevron-down','Choose song')+
    '<button class="preview" data-do="play" aria-label="Play preview">'+art(s)+playIcon+'</button></div>'+
    '<div class="message">'+textarea+'</div>'+
    '<div class="counter"><span id="count"></span><div class="remaining"></div>'+
    (voice?'<button class="voice" data-do="singers" title="Choose singer">'+icon('mic')+esc(voice.name)+'</button>':'<span></span>')+
    '<button class="next" data-do="enhance">NEXT</button>'+
    '<button class="voice" data-do="voice" title="Singing style">'+icon('audio-lines')+esc(style)+'</button>'+
    '</div><audio id="audio" preload="none"></audio>';
}

// Maintain the centered editor when the keyboard changes the usable height.
// Long messages can scroll inside the editor without moving the toolbar.
export function centerText(input,signal) {
  const box = input.parentElement;
  const size = () => {
    if (signal.aborted) return;
    const scroll = input.scrollTop;
    input.style.height = '0px';
    input.style.height = input.scrollHeight+'px';
    input.scrollTop = scroll;
  };
  const observer = new ResizeObserver(size);
  observer.observe(box);
  signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  input.addEventListener('input',size,{signal});
  box.addEventListener('click',()=>input.focus(),{signal});
  document.fonts.ready.then(size);
  size();
}

// Trends are computed from actual visible videos in this browser.
function hashtags(post) {
  const raw = [post.caption,post.text].join(' ').toLowerCase();
  return new Set(raw.match(/#[\p{L}\p{N}_]+/gu) || []);
}
export function trending(posts,search,cover) {
  const tags = new Map();
  for (const post of posts) {
    for (const tag of hashtags(post)) {
      if (!tags.has(tag)) tags.set(tag,[]);
      tags.get(tag).push(post);
    }
  }
  const query = search.trim().toLowerCase();
  if (query.startsWith('#') && tags.has(query)) {
    return '<div class="tagHeading"><h2>'+esc(query)+'</h2>'+btn('clearTag','x','Clear tag')+'</div>'+
      '<div class="gallery">'+tags.get(query).map(cover).join('')+'</div>';
  }
  const matches = [...tags].filter(([tag])=>tag.includes(query)).sort((a,b)=>b[1].length-a[1].length).slice(0,6);
  if (!matches.length) return query.startsWith('#')?empty('search','No dittys with that tag'):'';
  return '<section class="trends"><h2>'+(query?'Tags':'Trending')+'</h2>'+
    matches.map(([tag,items]) => '<button data-do="tag:'+esc(tag)+'"><b>'+esc(tag)+'</b>'+
      '<small>'+items.length+' ditt'+(items.length===1?'y':'ys')+'</small></button>').join('')+'</section>';
}

export function enhancePanel(tool,draft) {
  const hasMedia = Boolean(draft.loop || draft.background);
  const isGif = draft.loop || draft.isGif;
  const adjust = draft.original ? '<button class="removeMedia" data-do="adjust">'+icon('crop')+' EDIT</button>' : '';
  const remove = hasMedia ? '<div class="mediaActions">'+adjust+'<button class="removeMedia" data-do="clear">'+icon('x')+' DELETE</button></div>' : '';
  let options;
  if (tool==='GIFS') {
    options = '<button data-do="gifPicker">'+icon('search')+(isGif?'NEW GIF':'GIF PICKER')+'</button>'+
      '<button class="textGif" data-do="gif:auto" aria-pressed="'+(draft.loop==='auto')+'">'+icon('shuffle')+'TEXT 2 GIF</button>';
  } else if (tool==='RECORD') {
    options = '<button class="newTake" data-do="record" aria-label="Record a video">'+icon('video')+'</button>';
  } else {
    options = '<button data-do="upload">'+icon('images')+(draft.background?'REPLACE':'PHOTO OR VIDEO')+'</button>';
  }
  return '<div class="choices">'+options+'</div>'+remove;
}

export function seekControl(audio,range,signal) {
  const update = () => {
    const ready = Number.isFinite(audio.duration) && audio.duration>0;
    range.disabled = !ready;
    range.max = ready ? audio.duration : 1;
    range.value = audio.currentTime;
    range.style.setProperty('--position',100*range.value/range.max+'%');
  };
  for (const name of ['loadedmetadata','timeupdate','emptied']) audio.addEventListener(name,update,{signal});
  range.oninput = () => { audio.currentTime=Number(range.value); update(); };
  update();
}
