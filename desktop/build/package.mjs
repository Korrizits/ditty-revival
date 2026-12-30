import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options as fuse } from '@electron/fuses';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { icon } from './icon.mjs';
import { download, materials, electron } from './materials.mjs';
import { stageStudio } from './studio.mjs';
import { installer } from './windows.mjs';

const project = resolve(import.meta.dirname,'../..');
const target = process.argv[2];
const nativeWindows = process.platform==='win32' && process.arch==='x64' && target==='win32-x64';
if (!nativeWindows && (process.platform !== 'darwin' || process.arch !== 'arm64'))
  throw Error('Build on Apple silicon or target Windows from Windows x64.');
if (!['darwin-arm64','win32-x64'].includes(target)) throw Error('Choose darwin-arm64 or win32-x64.');
const [platform,arch] = target.split('-');
const windows = platform === 'win32';
const {version} = JSON.parse(await readFile(join(project,'package.json')));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Use a three-component release version.');
const product = 'Ditty Revival';
const cache = resolve(process.env.DITTY_BUILD_CACHE || join(tmpdir(),'ditty-desktop-build'));
const dist = join(project,'dist','desktop');
const downloads = join(cache,'downloads');
const dest = join(dist,'Ditty-Revival-'+version+(windows ? '-Windows-x64.exe' : '-macOS-arm64.zip'));
await mkdir(dist,{recursive:true});
await mkdir(cache,{recursive:true,mode:0o700});
const stage = await mkdtemp(join(cache,'package-'));
try {
  if (nativeWindows) {
    // Reuse only the codec and its corresponding GPL sources from the pinned
    // release. Never copy an installed app or the developer's local library.
    const name='Ditty-Revival-0.4.0-Windows-x64.exe';
    const archive=await download(downloads,name,
      'https://github.com/Korrizits/ditty-revival/releases/download/v0.4.0/'+name,
      '705aa97d96bed08f20cf7d93c4bb6b14ea9315e82feebebc598573cce9a3fc63');
    execFileSync('7z',['x','-o'+stage,archive,'resources/runtime/media/*'],{stdio:'inherit'});
    await mkdir(join(stage,'media'));
    await rename(join(stage,'resources/runtime/media'),join(stage,'media',target));
  } else execFileSync('bash',[join(import.meta.dirname,'media.sh'),target,cache],{stdio:'inherit'});
  const release = await materials(downloads,target);
  const app = join(stage,'app');
  await cp(join(project,'desktop/app'),app,{recursive:true});
  await writeFile(join(app,'package.json'), JSON.stringify({
    name:'ditty-revival', productName:product, main:'main.mjs', version, type:'module', private:true,
  }));
  const runtime = await stageStudio({project,stage,target,cache:nativeWindows ? stage : cache,release,version,downloads});
  const artwork = await icon(project,stage,windows);
  const [packageDir] = await packager({
    dir:app, name:product, out:join(cache,'unpacked'), overwrite:true, platform, arch,
    appBundleId:'com.github.korrizits.dittyrevival', appVersion:version, appCategoryType:'public.app-category.music',
    appCopyright:'Ditty Revival contributors',
    asar:true, asarIntegrityDigest:true, prune:false, icon:artwork,
    electronVersion:electron, electronZipDir:downloads,
    extendInfo:{
      LSMinimumSystemVersion:'14.0',
      NSCameraUsageDescription:'Record a silent video background for your ditty.',
      NSMicrophoneUsageDescription:'Record a short melody for a song on this Mac.',
    },
    win32metadata:{CompanyName:'Ditty Revival contributors','requested-execution-level':'asInvoker'},
  });
  const executable = join(packageDir,product+(windows ? '.exe' : '.app'));
  // The runtime and the unpacked app share a staging volume. Move the large
  // dependency tree into place before signing or enumerating the installer.
  const resources = windows ? join(packageDir,'resources') : join(executable,'Contents','Resources');
  await rename(runtime,join(resources,'runtime'));
  await flipFuses(executable,{
    version:FuseVersion.V1,
    [fuse.RunAsNode]:false, [fuse.EnableNodeOptionsEnvironmentVariable]:false,
    [fuse.EnableNodeCliInspectArguments]:false, [fuse.OnlyLoadAppFromAsar]:true,
    [fuse.EnableEmbeddedAsarIntegrityValidation]:true, [fuse.GrantFileProtocolExtraPrivileges]:false,
  });
  const output = join(stage,windows ? 'package.exe' : 'package.zip');
  if (windows) await installer({stage,packageDir,version,artwork,output});
  else {
    execFileSync('codesign',['--force','--deep','--timestamp=none','--sign','-',executable],{stdio:'inherit'});
    execFileSync('codesign',['--verify','--deep','--strict',executable],{stdio:'inherit'});
    execFileSync('ditto',['-c','-k','--norsrc','--noextattr','--keepParent',executable,output]);
  }
  // Publish atomically. Only a build cache on another volume needs a copy.
  try {
    await rename(output,dest);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    const partial = await mkdtemp(join(dist,'package-'));
    try {
      const local = join(partial,'artifact');
      await cp(output,local);
      await rename(local,dest);
    } finally {
      await rm(partial,{recursive:true,force:true});
    }
  }
  console.log('Built '+dest);
} finally {
  await rm(stage,{recursive:true,force:true});
}
