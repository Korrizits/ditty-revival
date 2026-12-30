import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,mkdir,open,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';

const endpoint='https://api.github.com/repos/Korrizits/ditty-revival/releases/latest';
const releases='https://github.com/Korrizits/ditty-revival/releases/download/';
const headers={'User-Agent':'Ditty-Revival-Desktop',Accept:'application/vnd.github+json'};

function parts(version) {
  if (!/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(version))
    throw Error('Invalid release version');
  return version.split('.').map(Number);
}

export function selectRelease(release,current,platform,arch) {
  if (release.draft!==false || release.prerelease!==false || !release.tag_name?.startsWith('v'))
    throw Error('No stable release');
  const version=release.tag_name.slice(1);
  const installed=parts(current);
  const difference=parts(version).map((n,i)=>n-installed[i]).find(n=>n!==0);
  if (!difference || difference<0) return null;
  const target={'win32-x64':'Windows-x64.exe','darwin-arm64':'macOS-arm64.zip'}[platform+'-'+arch];
  if (!target) throw Error('Unsupported update platform');
  const name='Ditty-Revival-'+version+'-'+target;
  const url=releases+release.tag_name+'/'+name;
  const asset=release.assets.find(a=>a.name===name);
  if (asset?.state!=='uploaded' || asset.browser_download_url!==url ||
      !Number.isSafeInteger(asset.size) || asset.size<=0 || asset.size>1024**3 ||
      !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw Error('Missing verified release asset');
  return {version,name,url,size:asset.size,digest:asset.digest};
}

export async function latest(current,platform,arch,request=fetch) {
  const response=await request(endpoint,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Release metadata unavailable');
  return selectRelease(await response.json(),current,platform,arch);
}

export async function verified(file,update) {
  try {
    const stat=await lstat(file);
    if (!stat.isFile() || stat.size!==update.size) return false;
    const hash=createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return 'sha256:'+hash.digest('hex')===update.digest;
  } catch { return false; }
}

export async function download(update,folder,request=fetch,signal=AbortSignal.timeout(30*60*1000)) {
  await mkdir(folder,{recursive:true,mode:0o700});
  const file=join(folder,update.name);
  const partial=file+'.part';
  if (await verified(file,update)) return file;
  await rm(file,{force:true});
  await rm(partial,{force:true});
  const options={signal,redirect:'manual',headers:{'User-Agent':headers['User-Agent']}};
  let response=await request(update.url,options);
  if ([301,302,303,307,308].includes(response.status)) {
    await response.body?.cancel();
    const target=new URL(response.headers.get('location'));
    if (target.origin!=='https://release-assets.githubusercontent.com' || target.username || target.password)
      throw Error('Unexpected release redirect');
    response=await request(target.href,options);
  }
  if (response.status!==200 || !response.body) throw Error('Download unavailable');
  try {
    const handle=await open(partial,'wx',0o600);
    let count=0;
    await pipeline(response.body,async function* (source) {
      for await (const chunk of source) {
        count+=chunk.length;
        if (count>update.size) throw Error('Oversized update');
        yield chunk;
      }
    },handle.createWriteStream(),{signal}).finally(()=>handle.close());
    if (!await verified(partial,update)) throw Error('Release verification failed');
    await rename(partial,file);
    return file;
  } finally {
    await rm(partial,{force:true});
  }
}
