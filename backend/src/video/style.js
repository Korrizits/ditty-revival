import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadFontMetrics } from './ttf.js';

// The Ditty look (REFERENCE_ANALYSIS.md section 4), rebuilt with open fonts
// and our own palettes: heavy display fonts for word cards, a script accent
// font for one word on the end card, and 4-color palettes chosen by mood.

export const FONTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts');

const FONT_FILES = {
  bebas: 'BebasNeue-Regular.ttf',
  anton: 'Anton-Regular.ttf',
  archivo: 'ArchivoBlack-Regular.ttf',
  alfaslab: 'AlfaSlabOne-Regular.ttf',
  bungee: 'Bungee-Regular.ttf',
  marker: 'PermanentMarker-Regular.ttf',
  pacifico: 'Pacifico-Regular.ttf',
};

export const PRIMARY_FONTS = ['bebas', 'anton', 'archivo', 'alfaslab', 'bungee'];
export const ACCENT_FONTS = ['marker', 'pacifico'];

let metrics;
export function fonts() {
  metrics ??= Object.fromEntries(
    Object.entries(FONT_FILES).map(([id, file]) => [id, { id, file, ...loadFontMetrics(join(FONTS_DIR, file)) }]),
  );
  return metrics;
}

// Each palette: [background, accent, highlight, deep]. Text is white unless
// an animation uses a palette color.
const PALETTES = {
  default: [
    ['#D9A95B', '#2BE8E0', '#1F2752', '#4B2340'],
    ['#1F2752', '#D9A95B', '#3A86A8', '#4B2340'],
    ['#4B2340', '#2BE8E0', '#D9A95B', '#1F2752'],
  ],
  happy: [
    ['#F2C94C', '#FF3B3B', '#4FD1E8', '#102A9E'],
    ['#FF6B9A', '#FFE45C', '#2E7BFF', '#1B1B3A'],
    ['#14B8A6', '#FFD23F', '#EE4266', '#1B1B3A'],
  ],
  sad: [
    ['#2A1036', '#7BD3B0', '#6E7494', '#45306A'],
    ['#1C2541', '#5BC0BE', '#3A506B', '#0B132B'],
  ],
  angry: [
    ['#0D0D0D', '#E01E1E', '#FF7A00', '#3B3B3B'],
    ['#14213D', '#FC3D3D', '#FCA311', '#000000'],
  ],
  wacky: [
    ['#0B0F14', '#00B4FF', '#FF2E88', '#C6FF00'],
    ['#19C3BE', '#B44BDB', '#15A01A', '#0D0A0B'],
  ],
  romantic: [
    ['#2B00D6', '#FF2E63', '#FF6FB5', '#FFA41B'],
    ['#7A0F3A', '#FF8FAB', '#FFD6E0', '#3D0A1F'],
  ],
  halloween: [
    ['#1A1423', '#F2762E', '#9FD356', '#0E0E0E'],
    ['#2E282A', '#E94F37', '#FCF6B1', '#0E0E0E'],
  ],
  christmas: [
    ['#0B6E2E', '#E63946', '#F1FAEE', '#073B1C'],
    ['#9B1D20', '#3DDC97', '#F1FAEE', '#3D0C0E'],
  ],
};

export function palettesFor(mood) {
  return PALETTES[mood] ?? PALETTES.default;
}

// Deterministic randomness per render, so the same message and song always
// produce the same video.
export function rng(seedHex) {
  let a = parseInt(String(seedHex).slice(0, 8), 16) >>> 0 || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

// Largest font size (px) at which `text` fits `maxWidth`, capped at maxSize.
export function fitSize(font, text, maxWidth, maxSize) {
  const em = font.measure(text);
  return Math.max(10, Math.floor(Math.min(maxSize, em > 0 ? maxWidth / em : maxSize)));
}
