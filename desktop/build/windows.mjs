import { execFileSync } from 'node:child_process';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Uninstall only files the installer actually created. Leave downloads,
// per-user voices, posts, custom songs and any other additions untouched.
async function removalList(base, dir = '') {
  const output = [];
  for (const entry of await readdir(join(base,dir),{withFileTypes:true})) {
    const file = join(dir,entry.name);
    if (entry.isSymbolicLink() || /[":$\r\n]/.test(file)) throw Error('Unsupported installer entry '+file);
    const path = '"$INSTDIR\\'+file.replaceAll('/','\\')+'"';
    if (entry.isDirectory()) {
      output.push(...await removalList(base,file), 'RMDir '+path);
    } else output.push('Delete '+path);
  }
  return output;
}

export async function installer({stage,packageDir,version,artwork,output}) {
  const remove = join(stage,'remove.nsh');
  await writeFile(remove,(await removalList(packageDir)).join('\r\n')+'\r\n');
  const flags = [
    '-V2', '-DVERSION='+version, '-DAPPDIR='+packageDir,
    '-DREMOVAL='+remove,'-DARTWORK='+artwork, '-DOUTPUT='+output,
    join(import.meta.dirname,'windows.nsi'),
  ];
  if (process.platform==='win32') flags.forEach((flag,i)=>{ flags[i]=flag.replace(/^-/, '/'); });
  execFileSync('makensis',flags,{stdio:'inherit'});
}
