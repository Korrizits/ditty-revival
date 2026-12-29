import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

export const electron = '45.8.2';
export const node = '24.24.0';
export const ort = '1.31.1';

// Upstream release checksums are pinned here so a build never resolves a
// floating latest version. Runtime packages use the root package-lock.json.
const checksums = {
  'darwin-arm64':{
    electron:'4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
    node:'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  },
  'win32-x64':{
    electron:'995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
    node:'97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
  },
};

export async function download(dir, file, url, expected) {
  await mkdir(dir,{recursive:true});
  const path = join(dir,file);
  if (!existsSync(path)) {
    console.log('Downloading',file);
    execFileSync('curl',['--proto','=https','--proto-redir','=https','-fsSL','--retry','3','-o',path+'.part',url],{stdio:'inherit'});
    await rename(path+'.part',path);
  }
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(path)) sha.update(chunk);
  if (sha.digest('hex') !== expected) throw Error('Release checksum mismatch for '+path);
  return path;
}

export async function materials(dir, target) {
  const hash = checksums[target];
  const chrome = 'electron-v'+electron+'-'+target+'.zip';
  const nodeDir = 'node-v'+node+'-'+(target === 'win32-x64' ? 'win-x64' : target);
  const file = nodeDir + (target === 'win32-x64' ? '.zip' : '.tar.gz');
  const notices = 'https://raw.githubusercontent.com/microsoft/onnxruntime/v'+ort+'/';
  await download(dir,chrome,'https://github.com/electron/electron/releases/download/v'+electron+'/'+chrome,hash.electron);
  return {
    nodeDir,
    nodeFile:await download(dir,file,'https://nodejs.org/dist/v'+node+'/'+file,hash.node),
    ortLicense:await download(dir,'ort-LICENSE',notices+'LICENSE','2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'),
    ortNotices:await download(dir,'ort-ThirdPartyNotices.txt',notices+'ThirdPartyNotices.txt','143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3'),
  };
}
