import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Package the existing web app icon at the sizes the two shells request.
export async function icon(project, stage, windows) {
  const source = join(project,'web','app-512.png');
  const folder = join(stage,'Ditty.iconset');
  await mkdir(folder);
  const resize = (n,path) => execFileSync('sips',['-z',String(n),String(n),source,'--out',path]);
  if (!windows) {
    for (const size of [16,32,128,256,512]) {
      const stem = join(folder,'icon_'+size+'x'+size);
      resize(size,stem+'.png');
      resize(size*2,stem+'@2x.png');
    }
    const file = join(stage,'Ditty.icns');
    execFileSync('iconutil',['-c','icns',folder,'-o',file]);
    return file;
  }
  const canvas = process.platform==='win32' ? await import('@napi-rs/canvas') : null;
  const image = canvas && await canvas.loadImage(source);
  const sizes = [16,24,32,48,64,128,256];
  const data = [];
  const header = Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset = header.length;
  for (const [i,size] of sizes.entries()) {
    const path = join(folder,size+'.png');
    let bytes;
    if (canvas) {
      const frame = canvas.createCanvas(size,size);
      frame.getContext('2d').drawImage(image,0,0,size,size);
      bytes = frame.toBuffer('image/png');
    } else {
      resize(size,path);
      bytes = await readFile(path);
    }
    const start = 6+i*16;
    header[start] = header[start+1] = size%256;
    header.writeUInt16LE(1,start+4);
    header.writeUInt16LE(32,start+6);
    header.writeUInt32LE(bytes.length,start+8);
    header.writeUInt32LE(offset,start+12);
    offset += bytes.length;
    data.push(bytes);
  }
  const file = join(stage,'Ditty.ico');
  await writeFile(file, Buffer.concat([header,...data]));
  return file;
}
