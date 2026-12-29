import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { recordTakes } from './record.mjs';
import { playerPage } from './page.mjs';

const folder = join(import.meta.dirname, '../../../dist');
const output = join(folder, 'Listen-to-Ditty.html');
const temporary = output + '.' + process.pid + '.tmp';
const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port<1 || port>65535) throw Error('Choose a port between 1 and 65535.');
const records = await recordTakes();
await mkdir(folder, {recursive:true});
try {
  await writeFile(temporary, playerPage(records, port));
  await rename(temporary, output);
  console.log('Built %s with %d presets', output, records.length);
} finally {
  await rm(temporary, {force:true});
}
