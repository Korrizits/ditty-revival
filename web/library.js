// Keep the grid cheap to load. Movie blobs are read only when played/shared.
const db = new Promise((resolve, reject) => {
  const open = indexedDB.open('ditty-revival', 3);
  open.onupgradeneeded = () => {
    for (const store of ['posts', 'videos', 'songs', 'sources', 'profile']) {
      if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store);
    }
  };
  open.onsuccess = () => {
    open.result.onversionchange = () => open.result.close();
    resolve(open.result);
  };
  open.onblocked = () => reject(Error('Close other Ditty tabs and reload to update your library.'));
  open.onerror = () => reject(open.error);
});
async function transact(stores, mode, run) {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(stores, mode);
    const request = run(...stores.map(name => tx.objectStore(name)));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}
// Blob-backed transactions can stall in private WebKit stores. Keep bytes
// in IndexedDB and construct object URLs only on the screens that need them.
// Read both the byte format and previously saved blobs.
async function pack(blob) {
  return blob ? { data:await blob.arrayBuffer(), type:blob.type } : null;
}
function unpack(value) {
  return value?.data instanceof ArrayBuffer ? new Blob([value.data], {type:value.type}) : value;
}
export async function all() {
  const items = await transact(['posts'], 'readonly', posts => posts.getAll());
  return items.map(post => ({ ...post, poster:unpack(post.poster) }));
}
export async function load(id) {
  return unpack(await transact(['videos'], 'readonly', videos => videos.get(id)));
}
export async function save(post, movie) {
  const [poster, clip] = await Promise.all([pack(post.poster), pack(movie)]);
  return transact(['posts', 'videos'], 'readwrite', (posts, videos) => {
    posts.put({ ...post, poster }, post.id);
    if (clip) videos.put(clip, post.id);
  });
}
export const remove = id => transact(['posts','videos'], 'readwrite', (posts, videos) => {
  posts.delete(id);
  videos.delete(id);
});

export const songs = () => transact(['songs'], 'readonly', store=>store.getAll());

export async function getPhoto() {
  return unpack(await transact(['profile'],'readonly',store=>store.get('photo')));
}
export async function setPhoto(blob) {
  const value = await pack(blob);
  return transact(['profile'],'readwrite',store=>value ? store.put(value,'photo') : store.delete('photo'));
}

export async function saveSong(song, form) {
  const entries = [];
  for (const [key,value] of form.entries()) {
    if (typeof value === 'string') entries.push([key,value]);
    else if (value.size) entries.push([key,await pack(value),value.name]);
  }
  return transact(['songs','sources'], 'readwrite', (songs, sources) => {
    songs.put(song,song.id);
    sources.put(entries,song.id);
  });
}
export async function songFiles(id) {
  const entries = await transact(['sources'],'readonly',store=>store.get(id));
  if (!entries) throw Error('This song is no longer in My Songs.');
  const form = new FormData();
  for (const [key,value,name] of entries) {
    if (name) form.append(key,unpack(value),name);
    else form.append(key,value);
  }
  return form;
}

// A short, versioned UTF-8 header followed by the original files. Blob slices
// keep a 50 MB recording out of JSON and avoid a second base64 copy on phones.
const signature = 'DITTY1\n';
const headerLimit = 8192;
export async function exportSong(song, singer) {
  const form = await songFiles(song.id);
  const source = form.get('source'), backing = form.get('backing');
  const meta = {
    title:song.title, singer, archive:song.archive || '', track:song.detail.track || '',
    tempo:song.tempo, start:Number(form.get('start')), mix:form.get('mix'),
    pitch:form.get('pitch') || 'singer',
    source:source.name, length:source.size, backing:backing?.name || '',
    backingLength:backing?.size || 0,
  };
  const header = new TextEncoder().encode(signature+JSON.stringify(meta)+'\n');
  if (header.length > headerLimit) throw Error('Shorten the file names before exporting.');
  return new Blob([header,source,...(backing?[backing]:[])],{type:'application/octet-stream'});
}

export async function unpackSong(file) {
  const invalid = Error('Invalid or incomplete .ditty file. Export the song again.');
  if (file.size > 50e6) throw Error('Choose a .ditty file under 50 MB.');
  const bytes = new Uint8Array(await file.slice(0,headerLimit).arrayBuffer());
  const end = bytes.indexOf(10,signature.length);
  if (end < 0) throw invalid;
  let meta;
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,end));
    if (!text.startsWith(signature)) throw invalid;
    meta = JSON.parse(text.slice(signature.length));
  } catch { throw invalid; }
  const validName = name => typeof name === 'string' && name.length > 0 && name.length <= 512 && !/[/\\\x00-\x1f]/.test(name);
  if (!meta || !validName(meta.source) || !Number.isInteger(meta.length) || meta.length < 1 ||
      !Number.isInteger(meta.backingLength) || meta.backingLength < 0 ||
      (meta.backingLength ? !validName(meta.backing) : meta.backing !== '') ||
      meta.length + meta.backingLength > 49.99e6 || end+1+meta.length+meta.backingLength !== file.size ||
      typeof meta.title !== 'string' || !meta.title.trim() || [...meta.title].length > 72 ||
      typeof meta.archive !== 'string' || meta.archive.length > 128 ||
      typeof meta.singer !== 'string' || meta.singer.length > 64 ||
      !Number.isFinite(meta.start) || meta.start < 0 || meta.start > 3600 ||
      !Number.isFinite(meta.tempo) || !['source','singer'].includes(meta.pitch)) throw invalid;
  const midi = /\.midi?$/i.test(meta.source);
  if (typeof meta.track !== 'string' || (midi
    ? !/^\d+-\d+$/.test(meta.track) || !['auto','solo'].includes(meta.mix)
    : meta.track || meta.tempo < 40 || meta.tempo > 280 || !['source','solo'].includes(meta.mix))) throw invalid;
  const split = end+1+meta.length;
  return {
    meta, source:new File([file.slice(end+1,split)],meta.source),
    backing:meta.backingLength ? new File([file.slice(split)],meta.backing) : null,
  };
}
export const removeSong = id => transact(['songs','sources'], 'readwrite', (songs,sources) => {
  songs.delete(id);
  sources.delete(id);
});
