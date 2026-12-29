import { join } from 'node:path';

// Packaged apps keep downloaded voices in writable per-user storage.
// Setup and the renderer must agree even if launched from different folders.
export const singersDir = process.env.DITTY_SINGERS_DIR || join(import.meta.dirname,'../../singers');
