import { esc, icon, btn, empty } from './ui.js';

const colors = {
  happy:['#ff8863','#eb296a'], wacky:['#00c4f8','#a13de4'], christmas:['#22b47a','#046379'],
  halloween:['#48234d','#f76532'], sad:['#233667','#33b1c9'], angry:['#ef542d','#38135f'],
  stpatricksday:['#72bc25','#096454'], romantic:['#ef3798','#6827ad'], chill:['#26b4bc','#3e41a4'],
  valentines:['#fc72ba','#ce3063'], excited:['#fab433','#ea4439'], fun:['#a478ff','#4d35c7'],
};
function tint(s) {
  const [a,b] = s.id==='latenightglow'?['#3b2095','#df4092']:colors[s.mood] || colors.happy;
  return 'style="--a:'+a+';--b:'+b+'"';
}
// Square grids of record sleeves. Alternate cuts share a cover. A small
// inset keeps the next sleeve out of view even at fractional zoom.
const sleeves = new Map();
const sheets = [
  [
    'textmeback','latenightglow','happybirthday','beethoven5th',
    'twinkle','furelise','jinglebells','bingo',
    'odetojoy','amazinggrace','rowrowrow','yankeedoodle',
    'takemeout','oldmacdonald','vivaldispring','havanagila',
  ],
  [
    'baldmountain','toccatafugue','hallofmountainking','witchessabbath',
    'carolofthebells','silentnight','joytotheworld','ochristmastree',
    'twelvedaysofchristmas','deckthehalls','wewishyou','wethreekings',
    'angels','danceofthesugarplum','waltzoftheflowers','harugakita',
  ],
  [
    '1812overture','alouette','cancan','frerejacques',
    'dannyboy','washerwoman','ohmydarlinclementine','popgoestheweasel',
    'doesyourhanglow','farmerinthedell','ifyourehappy','jackandjill',
    'einprosit','germananthem','pompcircumstance','taps',
  ],
  [
    'rigoletto','opera1','symphonyforty','tarantella',
    'funiculi','habanera','lacumparsita','cielitolindo',
    'lacucaracha','brazilanthem','prnationalanthem','alohaoe',
    'archiveRecord','MIDI accompaniment','Vocals only','Recorded backing',
  ],
  ['readreceipt','lasttrainhome','echoroom','curtaincall'],
];
sheets.forEach((ids,page) => {
  const side = Math.sqrt(ids.length);
  const size = 103.5*side+'%';
  const pos = j => ((1.75+100*j)/(100*side-96.5)*100).toFixed(2)+'%';
  const image = 'background-image:url(/covers/'+(page+1)+'.webp);background-size:'+size+' '+size;
  ids.forEach((id,i) => {
    sleeves.set(id,image+';background-position:'+pos(i%side)+' '+pos(Math.floor(i/side)));
  });
});
const cuts = {
  curtaincallshort:'curtaincall',
  beethoven5thaca:'beethoven5th',amazinggraceaca:'amazinggrace',
  bingomicro:'bingo',bingoshort:'bingo',lacucarachabeat:'lacucaracha',lacucarachalow:'lacucaracha',
  rigolettomicro:'rigoletto',rigolettoshort:'rigoletto',vivaldispringmicro:'vivaldispring',vivaldispringshort:'vivaldispring',
};
// The earlier Android client used title lettering on a two-color cover.
const androidColors = {
  christmas:['#0b6e2e','#e63946'], halloween:['#1a1423','#f2762e'],
  sad:['#1c2541','#5bc0be'], angry:['#14213d','#fc3d3d'],
  wacky:['#00b4ff','#ff2e88'], stpatricksday:['#152e00','#8ad500'],
};
export function art(s, titleCover=false) {
  if (titleCover) {
    const [a,b] = androidColors[s.mood] || ['#f56c62','#e24c82'];
    return '<span class="art titleCover" aria-hidden="true" style="--a:'+a+';--b:'+b+'"><span>'+esc(s.title)+'</span></span>';
  }
  const sleeve = sleeves.get(s.local ? s.detail.mix : cuts[s.id] ?? s.id);
  if (sleeve) return '<span class="art sleeve" aria-hidden="true" style="'+sleeve+'"></span>';
  return '<span class="art" '+tint(s)+'><span>'+esc(s.title)+'</span></span>';
}
export function details(s, extra) {
  const byline = s.local ? s.detail.mix+' · '+s.tempo+' BPM' : 'As made famous by '+s.artist;
  return '<span class="details"><strong>'+esc(s.title)+'</strong><small>'+esc(byline)+'</small>'+
    (extra?'<small class="credits">'+esc(extra)+'</small>':'')+'</span>';
}

export const ARCHIVE = 'Ditty archive';
const fold = text => text.normalize('NFKD').toLowerCase().replace(/[\p{Mark}’ʻ']/gu,'');
const top = [
  'readreceipt','lasttrainhome','echoroom','curtaincall','curtaincallshort','textmeback','latenightglow',
  'happybirthday','beethoven5th','twinkle','furelise','jinglebells','bingo',
];
const rank = s => top.includes(s.id)?top.indexOf(s.id):top.length;
function tiles(songs, archive) {
  const categories = [...new Set(songs.map(s => s.category))].sort();
  const symbols = { 'Sing-Alongs':'mic', Classical:'music', Originals:'disc-3', Spooky:'smile', Holiday:'sparkles' };
  return '<div class="categories">'+categories.map(cat => {
    const items = songs.filter(s => s.category === cat);
    const count = items.length+' song'+(items.length===1?'':'s');
    return '<button class="tile" data-do="category:'+esc(cat)+'" '+tint(items[0])+'>'+icon(symbols[cat] || 'music')+
      '<span>'+esc(cat)+'</span><small>'+count+'</small></button>';
  }).join('')+(archive.length?'<button class="tile archiveTile" data-do="category:'+ARCHIVE+'">'+icon('music-2')+
    '<span>'+ARCHIVE+'</span><small>'+archive.length+' titles</small></button>':'')+'</div>';
}

function listing(item, credits) {
  const label = item.listedOnly ? 'Listing only' : 'IMPORT';
  const action = item.listedOnly ? 'disabled' : 'data-do="importSong:'+esc(item.id)+'"';
  return '<button class="row listing" '+action+'>'+art({id:'archiveRecord'})+'<span class="details"><strong>'+esc(item.title)+'</strong>'+
    (item.artist?'<small>'+esc(item.artist)+'</small>':'')+'<small class="credits">'+esc(credits)+'</small></span>'+
    '<b>'+label+'</b></button>';
}
export function songList({songs, archive, voices, used, selected, category, tab, search, playable, titleCovers=false}) {
  const isArchive = category === ARCHIVE;
  const mine = tab === 'MY SONGS';
  const query = fold(search.trim());
  if (!category && !query && tab === 'EXPLORE') return tiles(songs,archive);
  const names = new Map(voices.map(v=>[v.id,v.name]));
  const matches = s => !query || fold([s.title,s.artist,s.category,names.get(s.voice),s.mood].join(' ')).includes(query);
  const credits = s => [names.get(s.voice),s.tempo+' BPM'].filter(Boolean).join(' · ');
  function songRow(s, more) {
    return '<div class="row song '+(selected===s.id?'selected':'')+'">'+
      '<button class="sample" data-do="sample:'+esc(s.id)+'" aria-label="Preview '+esc(s.title)+'">'+art(s,titleCovers)+'<span class="play">'+icon('play')+'</span></button>'+
      '<button class="pick" data-do="pick:'+esc(s.id)+'">'+details(s,more)+(s.local?'':'<b>FREE</b>')+'</button>'+
      (s.local && mine ? btn('exportSong:'+s.id,'download','Export '+s.title)+btn('forget:'+s.id,'trash-2','Remove '+s.title):'')+'</div>';
  }
  const noResults = empty('search','No songs found');
  // Keep unplayable entries out of the regular list. A missing archive
  // score gains a real play button only after a matching local import.
  const byId = new Map(songs.map(s=>[s.id,s]));
  const imported = new Map(songs.filter(s=>s.archive).map(s=>[s.archive,s]));
  const localScore = item => byId.get(item.playableId) || imported.get(item.id);
  if (isArchive) {
    const rows = archive.filter(s=>matches(s) || (localScore(s) && matches(localScore(s))));
    const ready = rows.filter(localScore);
    const controls = '<div class="archiveFilters">'+[false,true].map(on =>
      '<button data-do="archiveMode:'+(on?'ready':'all')+'" aria-pressed="'+(playable===on)+'">'+
      (on?'Playable · '+ready.length:'All · '+rows.length)+'</button>').join('')+'</div>';
    const list = (playable ? ready : rows).map(item => {
      const s = localScore(item);
      return s ? songRow(s,credits(s)) : listing(item,credits(item));
    });
    return controls+(list.join('') || noResults);
  }
  const add = mine ? '<button class="row addSong" data-do="importSong">'+icon('plus')+
    '<span><b>Import a song</b><small>MIDI, solo recording or .ditty file</small></span></button>' : '';
  const filtered = songs.filter(s => (!category || s.category === category) && (!mine || s.local || used.has(s.id)) && matches(s));
  if (tab === 'HOTTEST') filtered.sort((a,b) => rank(a)-rank(b));
  if (mine) filtered.sort((a,b)=>Number(!!b.local)-Number(!!a.local));
  let extra = '';
  if (query && !category && !mine) {
    const hits = archive.filter(s=>matches(s) && !filtered.includes(localScore(s)));
    if (hits.length) extra = '<button class="row archiveLink" data-do="category:'+ARCHIVE+'">'+icon('music-2')+
      '<span><b>'+ARCHIVE+'</b><small>'+hits.length+' more '+(hits.length===1?'match':'matches')+'</small></span>'+icon('chevron-right')+'</button>';
  }
  if (!filtered.length && !extra) return add+(mine && !query ? empty('music-2','Songs you import or use in a ditty will appear here.') : noResults);
  return add+filtered.map(s=>songRow(s)).join('')+extra;
}
