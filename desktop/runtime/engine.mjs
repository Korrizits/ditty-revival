// This file runs in the independent Node runtime beside backend/, using
// the exact same worker, render cache, media tools and routes as the web app.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

if (!process.send) throw Error('Start the engine through Ditty Revival.');
const { createApp } = await import(pathToFileURL(join(process.cwd(), 'backend/src/server.js')));
if (!process.connected) process.exit(0);
const key = randomBytes(32).toString('hex');
const id = randomBytes(16).toString('hex');
const dir = process.platform === 'win32' ? null : mkdtempSync('/tmp/ditty-');
const socketPath = dir ? join(dir, 'studio') : '\\\\.\\pipe\\ditty-' + id;
if (dir) process.once('exit', () => rmSync(dir, {recursive:true, force:true}));
const server = createApp({ apiKey:key });
const stop = () => {
  server.close(() => process.exit(0));
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 1500).unref();
};
process.once('disconnect', stop);
process.once('SIGTERM', stop);
server.listen(socketPath, () => process.send({socketPath, key}));
