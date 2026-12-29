// Only repo-relative, trusted resource paths reach the native reader.
export function join(...parts) {
  const segments = [];
  for (const part of parts.join('/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!segments.length) throw Error('Invalid resource path');
      segments.pop();
    } else segments.push(part);
  }
  return segments.join('/');
}

export const dirname = path => path.slice(0,Math.max(0,path.lastIndexOf('/')));
export const extname = path => path.match(/(\.[^./]*)$/)?.[1] ?? '';
export const fileURLToPath = value => String(value);

export class ResourceURL {
  constructor(path, base) {
    this.path = join(dirname(base),path);
  }
  toString() {
    return this.path;
  }
}
