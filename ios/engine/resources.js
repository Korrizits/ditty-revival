import { Buffer } from 'buffer';
import scores from 'embedded-scores';

const folder = 'backend/songs';
const resources = new Map(Object.entries(scores).map(([name,data])=>[folder+'/'+name,data]));

export function readdirSync(path) {
  if (path !== folder) throw Error('Unknown resource folder');
  return Object.keys(scores);
}

export function statSync(path) {
  const size = globalThis.__dittyFileSize(String(path));
  return size != null && size >= 0 ? {size, isFile:()=>true} : undefined;
}

export function existsSync(path) {
  return path === folder + '/scorebook.js' || resources.has(path) || Boolean(statSync(path));
}

export function readFileSync(resource, encoding) {
  const path = String(resource);
  if (resources.has(path)) return resources.get(path);
  if (encoding==='utf8') {
    const text = globalThis.__dittyReadText(path);
    if (typeof text==='string') return text;
  } else {
    // The native typed array avoids a very large temporary base64 string
    // when reading the SoundFont. Preserve the slice's offset and length.
    const bytes = globalThis.__dittyReadBytes?.(path);
    if (bytes) {
      const data = Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return encoding ? data.toString(encoding) : data;
    }
    const text = globalThis.__dittyReadBase64(path);
    if (typeof text==='string') {
      const data = Buffer.from(text,'base64');
      return encoding ? data.toString(encoding) : data;
    }
  }
  throw Error('A required resource is missing from this installation.');
}
