// Run on the macOS build host with 7-Zip. Validate the actual published
// installer payload byte for byte without a second unpacked application.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const seven = process.env.SEVEN_ZIP ?? '7zz';
if (!process.argv[2] || !process.argv[3]) throw Error('Pass the setup .exe and its unpacked Windows folder.');
const installer = resolve(process.argv[2]);
const folder = resolve(process.argv[3]);

async function pe(file) {
  const handle = await open(file);
  const data = Buffer.alloc(192*1024);
  try { await handle.read(data); }
  finally { await handle.close(); }
  assert.equal(data.toString('ascii',0,2),'MZ',file);
  const off = data.readUInt32LE(60);
  assert.equal(data.readUInt32LE(off),0x4550,file);
  const isInstaller = file===installer;
  // NSIS has a 32-bit asInvoker stub. All installed binaries are x64.
  assert.equal(data.readUInt16LE(off+4),isInstaller ? 0x14c : 0x8664,file);
  assert.equal(data.readUInt16LE(off+24),isInstaller ? 0x10b : 0x20b,file);
  if (isInstaller || file===join(folder,'Ditty Revival.exe')) {
    assert.equal(data.readUInt16LE(off+24+68),2,'Expected a GUI executable.');
  }
  if (isInstaller) {
    assert.ok(data.includes('requestedExecutionLevel level="asInvoker"'));
    const cert = off+24+96+4*8;
    console.log('Installer signature table:', data.readUInt32LE(cert+4) ? 'present' : 'unsigned');
  }
}

await pe(installer);
const listing = execFileSync(seven,['l','-slt',installer],{encoding:'utf8'});
assert.match(listing,/Type = Nsis/);
const paths = listing.split('----------').at(-1).split(/\r?\n/)
  .filter(line=>line.startsWith('Path = ')).map(line=>line.slice(7).replaceAll('\\','/'));
const uninstaller = 'Uninstall Ditty Revival.exe';
assert.ok(paths.includes(uninstaller),'Missing uninstaller.');
// Windows 7-Zip exposes a virtual disassembly of the NSIS script as a
// separate stream. Compare only the files actually installed on disk.
const script = '[NSIS].nsi';
const payload = paths.filter(path => path !== script && path !== uninstaller && !path.startsWith('$PLUGINSDIR/'));
const members = new Set(payload);
const disk = await readdir(folder,{recursive:true,withFileTypes:true});
const staged = new Set(disk.filter(item=>item.isFile())
  .map(item=>join(item.parentPath,item.name).slice(folder.length+1).replaceAll('\\','/')));
assert.deepEqual(members,staged);
for (const file of ['Ditty Revival.exe','resources/app.asar','resources/runtime/bin/node.exe',
  'resources/runtime/media/ffmpeg.exe','resources/runtime/media/Source/media.sh','resources/runtime/engine.mjs',
  'resources/runtime/backend/instruments/generaluser-gs/GeneralUser-GS.sf2',
  'resources/runtime/node_modules/@napi-rs/canvas-win32-x64-msvc/skia.win32-x64-msvc.node',
  'resources/runtime/backend/assets/classic/ensemble.json',
]) assert.ok(members.has(file),file);

let longest = 0;
const expected = createHash('sha256');
for (const file of payload) {
  longest = Math.max(longest,file.length);
  assert.doesNotMatch(file,/\/voices\/|onnxruntime|\/singers\/diffsinger|\.(onnx|emb|oudep|wav)$/i);
  if (/\.(exe|dll|node)$/i.test(file)) await pe(join(folder,file));
  for await (const chunk of createReadStream(join(folder,file))) expected.update(chunk);
}
assert.ok(longest<165,'Stay within typical Win32 path limits.');
const child = spawn(seven,['x','-so','-mmt=1',installer,'-x!$PLUGINSDIR/*','-x!'+script,'-x!'+uninstaller],
  {stdio:['ignore','pipe','inherit']});
const status = new Promise((done,reject) => { child.once('error',reject); child.once('close',done); });
const extracted = createHash('sha256');
for await (const chunk of child.stdout) extracted.update(chunk);
assert.equal(await status,0);
assert.equal(extracted.digest('hex'),expected.digest('hex'));
console.log('Verified',payload.length,'files. Longest relative path:',longest,'characters.');
