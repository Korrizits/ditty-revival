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
export const removeSong = id => transact(['songs','sources'], 'readwrite', (songs,sources) => {
  songs.delete(id);
  sources.delete(id);
});
