import { build } from 'esbuild';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const require = createRequire(import.meta.url);
const modules = join(here, 'node_modules');
const deps = {
  'onnxruntime-node': join(here, 'inference.js'),
  'node:crypto': join(here, 'digest.js'),
  'node:fs': join(here, 'resources.js'),
  'node:path': join(here, 'paths.js'),
  'node:url': join(here, 'paths.js'),
  'node:child_process': join(here, 'platform.js'),
  'node:worker_threads': join(here, 'platform.js'),
  'node:fs/promises': join(here, 'platform.js'),
  'node:os': join(here, 'platform.js'),
  'node:util': join(here, 'platform.js'),
  'midi-file': require.resolve('midi-file'),
  'fft.js': require.resolve('fft.js'),
};

// The static scores ship inside the script. Web assets, instrument samples,
// dictionaries and user-installed voice files stay outside JavaScript.
async function scores() {
  const base = join(root, 'backend/songs');
  const names = (await readdir(base)).filter(name=>name.endsWith('.json') && !name.startsWith('_')).sort();
  const files = {};
  for (const name of names) files[name] = await readFile(join(base, name), 'utf8');
  return 'export default ' + JSON.stringify(files);
}

async function notices() {
  const entries = [];
  for (const [name, file] of Object.entries({
    '@noble/hashes':'LICENSE', buffer:'LICENSE', 'base64-js':'LICENSE',
    ieee754:'LICENSE', 'midi-file':'LICENSE.md', 'fft.js':'README.md',
  })) {
    const source = await readFile(join(modules, name, file), 'utf8');
    const license = name === 'fft.js' ? source.split('#### LICENSE')[1] : source;
    entries.push(name + '\n' + license.trim());
  }
  return '/*!\n' + entries.join('\n\n').replaceAll('*/','* /') + '\n*/';
}

const platform = {
  name:'javascriptcore',
  setup(bundler) {
    bundler.onResolve({filter:/^(node:|onnxruntime-node$|midi-file$|fft\.js$)/}, ({path}) => {
      if (!Object.hasOwn(deps, path)) throw Error('Unsupported iOS dependency ' + path);
      return {path:deps[path]};
    });
    bundler.onResolve({filter:/^embedded-scores$/}, () => ({path:'scores',namespace:'embedded'}));
    bundler.onLoad({filter:/.*/,namespace:'embedded'}, async () => ({contents:await scores()}));
    bundler.onResolve({filter:/^\.\/analysis\.js$/}, ({importer}) => {
      if (importer === join(root, 'backend/src/import/song.js')) return {path:join(here, 'analysis.js')};
    });
    // Preserve relative resource lookups when combining ESM files into an
    // IIFE. Never embed the build machine's absolute paths in the app.
    bundler.onLoad({filter:/\/backend\/src\/.*\.js$/}, async ({path})=>{
      const name = relative(root, path);
      const contents = (await readFile(path,'utf8'))
        .replaceAll('import.meta.dirname',JSON.stringify(dirname(name)))
        .replaceAll('import.meta.url',JSON.stringify(name));
      return {contents};
    });
  },
};

export async function buildEngine(outfile) {
  await mkdir(dirname(outfile), {recursive:true});
  const result = await build({
    absWorkingDir:root,
    entryPoints:[join(here, 'engine.js')],
    outfile,
    bundle:true,
    metafile:true,
    format:'iife',
    globalName:'DittyEngine',
    platform:'browser',
    target:'safari17',
    inject:[join(here, 'globals.js')],
    plugins:[platform],
    define:{
      'process.env':'{}',
      'process.env.SINGER_CMD':'undefined',
      'process.env.UTAU_VOICE':'undefined',
      'process.arch':'"arm64"',
      'process.platform':'"ios"',
    },
    banner:{js:await notices()},
    minifySyntax:true,
    legalComments:'inline',
    charset:'utf8',
  });
  // A desktop checkout may already have Node packages installed. Fail if
  // the app silently depends on one outside this standalone lockfile.
  for (const path of Object.keys(result.metafile.inputs)) {
    if (path.includes('node_modules/') && !path.startsWith('ios/engine/node_modules/')) {
      throw Error('Undeclared iOS dependency: '+path);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('Usage: node ios/engine/build.mjs /path/to/engine.js');
  const outfile = resolve(process.argv[2]);
  if (dirname(outfile)===here) throw Error('Use a build directory outside the engine sources.');
  await buildEngine(outfile);
}
