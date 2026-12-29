import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { electron, node, ort } from './materials.mjs';

const copy = (source,destination) => cp(source,destination,{recursive:true,force:true});

async function projectFiles(project, studio) {
  // Never walk a working tree's singers, captures, downloads or dist folder.
  const files = execFileSync('git',['ls-files','-z','--','web','backend/assets',
    'backend/instruments','backend/src','backend/songs','backend/tools/voice.mjs',
    'backend/tools/models.mjs','backend/singers/diffsinger/*.json',
    'backend/singers/diffsinger/README.md','backend/singers/utau/README.md',
    'song_catalog.csv','LICENSE'],{cwd:project,encoding:'utf8'}).split('\0').filter(Boolean);
  for (const file of files) {
    if (/\/voices\/|\.(onnx|emb|wav|oudep|zip)$/i.test(file)) throw Error('Unexpected singer asset '+file);
    await copy(join(project,file),join(studio,file));
  }
  for (const id of ['aceloid','nishiren','vocoder']) {
    if (!files.includes('backend/singers/diffsinger/'+id+'.json')) throw Error('Missing '+id+' manifest');
  }
}

async function packages(project, stage, runtime, platform, arch) {
  const deps = join(stage,'dependencies');
  for (const name of ['package.json','package-lock.json']) await copy(join(project,name),join(deps,name));
  execFileSync('npm',['ci','--ignore-scripts','--omit=dev','--no-fund','--no-audit','--no-bin-links',
    '--os='+platform,'--cpu='+arch],{cwd:deps,stdio:'inherit'});
  const os = platform+'-'+arch+(platform==='win32' ? '-msvc' : '');
  const names = ['@napi-rs/canvas','@napi-rs/canvas-'+os,'adm-zip','fft.js','midi-file','onnxruntime-common'];
  const src = join(deps,'node_modules'), dest = join(runtime,'node_modules');
  for (const name of names) await copy(join(src,name),join(dest,name));
  const binding = join('bin','napi-v6',platform,arch);
  const model = join(src,'onnxruntime-node');
  const pkg = JSON.parse(await readFile(join(model,'package.json')));
  if (pkg.version !== ort) throw Error('Update the ONNX Runtime notices for '+pkg.version);
  // The Windows worker runs on CPU. DirectML and its shader compiler are
  // delay-loaded by the optional GPU provider and are unnecessary here.
  const native = platform === 'win32' ? ['onnxruntime.dll','onnxruntime_binding.node'] :
    ['libonnxruntime.1.dylib','onnxruntime_binding.node'];
  for (const path of ['package.json','dist',...native.map(file=>join(binding,file))]) {
    await copy(join(model,path),join(dest,'onnxruntime-node',path));
  }
  await rm(deps,{recursive:true,force:true});
  return names;
}

async function licenses(runtime, release, libs) {
  const notices = join(runtime,'Notices');
  await mkdir(notices,{recursive:true});
  await copy(release.ortLicense,join(notices,'ONNX-LICENSE.txt'));
  await copy(release.ortNotices,join(notices,'ONNX-ThirdPartyNotices.txt'));
  const source = name => readFile(join(runtime,name),'utf8');
  const lead = (await source('backend/singers/diffsinger/README.md')).split('## Install')[0];
  const guest = (await source('backend/singers/utau/README.md')).split('## Available guests').at(-1).split('## How it sings')[0];
  await writeFile(join(notices,'Singers.txt'),lead+'\nGuest singers\n'+guest);
  const details = [
    'Ditty Revival • Third-party software',
    'Ditty Revival is independent of Zya. The MIT license covers the project code.',
    await source('LICENSE'),
    'Singer model files are installed separately under their creators’ terms. See Singers.txt.',
    'The bundled FFmpeg 8.1.4 command-line program uses x264 (GPLv2) and zlib 1.4.',
    'The exact upstream archives, their licenses and our build script are in media/Source. See Help → FFmpeg Source.',
    'Electron '+electron+' and Chromium • see Electron-LICENSE.txt and LICENSES.chromium.html.',
    'Node.js '+node+' and its components • see bin/LICENSE.',
    'ONNX Runtime '+ort+' • see ONNX-LICENSE.txt and ONNX-ThirdPartyNotices.txt.',
    'GeneralUser GS by S. Christian Collins • see backend/instruments/generaluser-gs/LICENSE.txt.',
    'English dictionary and typefaces • see backend/assets/english and backend/assets/fonts.',
    'Lucide icons • see web/LICENSE-lucide.',
  ];
  for (const name of libs) {
    const dir = join('node_modules',name);
    const info = JSON.parse(await source(join(dir,'package.json')));
    details.push('\n'+name+' '+info.version+' • '+info.license);
    const license = (await readdir(join(runtime,dir))).find(f=>/^license(?:\.md|\.txt)?$/i.test(f));
    if (license) details.push(await source(join(dir,license)));
    if (name === 'fft.js') details.push((await source(join(dir,'README.md'))).split('\n').slice(-22).join('\n'));
  }
  await writeFile(join(notices,'Software.txt'),details.join('\n'));
}

export async function stageStudio({project,stage,target,cache,release,version,downloads}) {
  const runtime = join(stage,'runtime');
  const [platform, arch] = target.split('-');
  await projectFiles(project,runtime);
  await copy(join(project,'desktop/runtime/engine.mjs'), join(runtime,'engine.mjs'));
  await writeFile(join(runtime,'package.json'),JSON.stringify({name:'ditty-engine',private:true,version,type:'module'}));
  const names = await packages(project,stage,runtime,platform,arch);
  await copy(join(cache,'media',target),join(runtime,'media'));
  await copy(join(project,'desktop/build/BUILD.txt'),join(runtime,'media','Source','BUILD.txt'));
  const bin = join(runtime,'bin');
  await mkdir(bin);
  const nodeExe = platform === 'darwin' ? 'bin/node' : 'node.exe';
  execFileSync('tar',['xf',release.nodeFile,'-C',bin,'--strip-components','1',
    release.nodeDir+'/'+nodeExe,release.nodeDir+'/LICENSE']);
  if (platform === 'darwin') {
    await rename(join(bin,'bin','node'),join(bin,'node'));
    await rm(join(bin,'bin'),{recursive:true});
  }
  await licenses(runtime,release,names);
  const legal = join(runtime,'Notices');
  execFileSync('tar',['xf',join(downloads,'electron-v'+electron+'-'+target+'.zip'),'-C',legal,'LICENSE','LICENSES.chromium.html']);
  await rename(join(legal,'LICENSE'),join(legal,'Electron-LICENSE.txt'));
  console.log('Prepared',relative(project,runtime));
  return runtime;
}
