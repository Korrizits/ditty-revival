import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {lstat,mkdtemp,rm} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {verified} from './updates.mjs';

const run=promisify(execFile);
const bundle='Ditty Revival.app';

// Paths are positional arguments, never shell source. Keep the previous app
// until the replacement is in place and Launch Services accepts the restart.
export const swapMac=`
set -eu
pid=$1
live=$2
stage=$3
restart=$4
for i in {1..120}; do
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  /bin/sleep 0.5
done
if kill -0 "$pid" 2>/dev/null; then exit 1; fi
old="$stage/previous.app"
new="$stage/Ditty Revival.app"
[ -d "$live" ] && [ -d "$new" ] || exit 1
/bin/mv "$live" "$old"
if ! /bin/mv "$new" "$live"; then
  /bin/mv "$old" "$live"
  exit 1
fi
if [ "$restart" = yes ] && ! /usr/bin/open "$live"; then
  /bin/mv "$live" "$new"
  /bin/mv "$old" "$live"
  /usr/bin/open "$live"
  exit 1
fi
/bin/rm -rf "$old"
/bin/rmdir "$stage" || true
`;

export async function stageMac(file,live,version) {
  if (basename(live)!==bundle || !(await lstat(live)).isDirectory()) throw Error('Move Ditty Revival to Applications first.');
  const stage=await mkdtemp(join(dirname(live),'.ditty-update-'));
  try {
    await run('/usr/bin/ditto',['-x','-k',file,stage]);
    const replacement=join(stage,bundle);
    if (!(await lstat(replacement)).isDirectory()) throw Error('Missing app bundle');
    const plist=join(replacement,'Contents','Info.plist');
    for (const [key,expected] of [['CFBundleIdentifier','com.github.korrizits.dittyrevival'],
      ['CFBundleShortVersionString',version]]) {
      const {stdout}=await run('/usr/bin/plutil',['-extract',key,'raw','-o','-',plist]);
      if (stdout.trim()!==expected) throw Error('Unexpected app identity');
    }
    await run('/usr/bin/codesign',['--verify','--deep','--strict',replacement]);
    return stage;
  } catch (error) {
    await rm(stage,{recursive:true,force:true});
    throw error;
  }
}

export async function install({file,update},restart) {
  if (!await verified(file,update)) throw Error('Update verification failed.');
  const mac=process.platform==='darwin';
  const options={detached:true,stdio:'ignore',cwd:dirname(file)};
  const live=mac && resolve(process.execPath,'../../..');
  const stage=mac && await stageMac(file,live,update.version);
  try {
    const child=mac
      ? spawn('/bin/bash',['-c',swapMac,'ditty-update',String(process.pid),live,stage,restart?'yes':'no'],options)
      : spawn(file,['/UPDATEPID='+process.pid,...(restart?[]:['/NORESTART'])],options);
    await once(child,'spawn');
    child.unref();
  } catch (error) {
    if (stage) await rm(stage,{recursive:true,force:true});
    throw error;
  }
}
