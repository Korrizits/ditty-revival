import { Buffer } from 'buffer';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';

// Keep the desktop's render IDs, arrangement seeds and import cache keys
// when a draft moves between platforms.
export function createHash(name) {
  const algorithm = name==='sha1' ? sha1 : name==='sha256' ? sha256 : null;
  if (!algorithm) throw Error('Unknown cache key format');
  const hash = algorithm.create();
  return {
    update(input) {
      const view = typeof input==='string' ? Buffer.from(input)
        : new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
      hash.update(view);
      return this;
    },
    digest(encoding) {
      return Buffer.from(hash.digest()).toString(encoding);
    },
  };
}
