import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { packs } from './voices.mjs';

if (!process.argv[2]) throw Error('Usage: node ios/verify.mjs dist/Ditty-iOS-unsigned.ipa');
const ipa = resolve(process.argv[2]);
const root = 'Payload/Ditty.app/';
const unzip = (...flags) => execFileSync('/usr/bin/unzip', flags, {maxBuffer:128*1024*1024});
const names = unzip('-Z1',ipa).toString().trim().split('\n');
const read = name => unzip('-p',ipa,root+name);
unzip('-tq',ipa);
assert.equal(names.length,new Set(names).size,'Duplicate IPA file');
for (const name of names) {
  assert(name==='Payload/' || name.startsWith(root),'Unexpected package file ' + name);
  assert(!name.includes('..') && !name.includes('\\'),'Unsafe archive path');
  assert(!/(?:node_modules|\.onnx$|\.emb$|\.env|\.mobileprovision|_CodeSignature|\.dSYM|\/voices\/|\.DS_Store)/.test(name),
    'Unexpected content ' + name);
}
for (const file of [
  'Ditty','Assets.car','Info.plist','PrivacyInfo.xcprivacy',
  'backend/assets/english/cmudict.dict','backend/assets/english/LICENSE-cmudict',
  'backend/instruments/generaluser-gs/GeneralUser-GS.sf2','backend/instruments/generaluser-gs/LICENSE.txt',
  'Notices/ONNXRuntime-ThirdPartyNotices.txt','Notices/ONNXRuntime-LICENSE.txt','Notices/Ditty-LICENSE.txt',
  'engine.js','song_catalog.csv','singers.json','phone.js','web/index.html','web/app.js','web/featured.mp4',
  'web/export-canvas.js','web/fonts/ArchivoBlack-Regular.ttf','web/video/scene.js',
]) assert(names.includes(root+file),'Missing '+file);
const plist = JSON.parse(execFileSync('/usr/bin/plutil',['-convert','json','-o','-','-'],{input:read('Info.plist')}));
assert.equal(plist.CFBundleExecutable, 'Ditty');
assert.equal(plist.CFBundleShortVersionString, '0.3.0');
assert.equal(plist.CFBundleSupportedPlatforms[0], 'iPhoneOS');
assert.equal(plist.MinimumOSVersion, '17.0');
assert(plist.NSCameraUsageDescription && plist.NSMicrophoneUsageDescription && plist.NSPhotoLibraryAddUsageDescription);
assert.deepEqual(JSON.parse(read('singers.json')),packs);
const temp = mkdtempSync(join(tmpdir(),'ditty-ipa-'));
try {
  const path = join(temp,'Ditty');
  const binary = read('Ditty');
  writeFileSync(path,binary);
  assert.equal(execFileSync('/usr/bin/lipo',['-archs',path]).toString().trim(),'arm64');
  const libraries = execFileSync('/usr/bin/otool',['-L',path]).toString().trim().split('\n').slice(1);
  for (const line of libraries) {
    assert(/^\s*(\/System\/Library\/|\/usr\/lib\/|@rpath\/libswift)/.test(line),'Unexpected dependency ' + line);
  }
  for (const data of [binary,read('engine.js'),read('web/export-canvas.js')]) {
    assert(!data.includes(homedir()+'/'),'Found an absolute local home path in the app.');
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
console.log('Verified unsigned ARM64 iPhone package, version '+plist.CFBundleShortVersionString+
  ', iOS '+plist.MinimumOSVersion+'+, '+names.length+' entries, no external model files.');
