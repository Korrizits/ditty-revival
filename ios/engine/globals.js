export { Buffer } from 'buffer';
export { ResourceURL as URL } from './paths.js';

// The catalog clones plain score objects before applying each arrangement.
export const structuredClone = score => JSON.parse(JSON.stringify(score));
