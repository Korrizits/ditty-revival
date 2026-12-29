import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lead, tenor } from '../backend/src/synth/lead.js';

// Package only the model manifest. The phone gets these ranges straight
// from the creators, or verifies the corresponding files from Files.
function release(id, files, prefix = '', target = '') {
  const filename = join(import.meta.dirname, '../backend/singers/diffsinger', id + '.json');
  const { url, size, blocks } = JSON.parse(readFileSync(filename, 'utf8'));
  return { url, size, files, prefix, target,
    blocks: blocks.map(([start, end, digest]) => ({ start, end, digest })) };
}

const notices = ['character.txt', 'dsconfig.yaml', 'dsdur/dsconfig.yaml', 'dsvariance/dsconfig.yaml'];
export const packs = [
  {
    id: lead.id, folder: lead.folder, name: 'Nishiren DS v2.1',
    releases: [release(lead.id, [...lead.required, ...notices, 'README.txt',
      'dsvocoder/credit.txt', 'dsvocoder/vocoder.yaml'], lead.folder + '/')],
  },
  {
    id: tenor.id, folder: tenor.folder, name: 'Aceloid 01',
    releases: [
      release(tenor.id, [...tenor.required.filter(file => file !== tenor.models.vocoder),
        ...notices, 'readme.txt']),
      release('vocoder', ['NOTICE.txt', 'NOTICE.zh-CN.txt', 'STATEMENTS.txt',
        'vocoder.yaml', tenor.models.vocoder.split('/').at(-1)], '', 'openvpi'),
    ],
  },
];
