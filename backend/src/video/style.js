// Browser imports shared by the local server and the iPhone bundle.
export const VIDEO_MODULES = ['scene','style','title','wordmark','loops','characters','filters'];

export const FONT_FILES = {
  bebas: 'BebasNeue-Regular.ttf',
  anton: 'Anton-Regular.ttf',
  archivo: 'ArchivoBlack-Regular.ttf',
  alfaslab: 'AlfaSlabOne-Regular.ttf',
  bungee: 'Bungee-Regular.ttf',
  marker: 'PermanentMarker-Regular.ttf',
  pacifico: 'Pacifico-Regular.ttf',
  montserrat: 'Montserrat-ExtraBold.ttf',
  creepster: 'Creepster-Regular.ttf',
  jolly: 'JollyLodger-Regular.ttf',
  pirata: 'PirataOne-Regular.ttf',
};

export function lettering(mood, random) {
  const festive = mood === 'christmas' || mood === 'hanukkah';
  const spooky = mood === 'halloween';
  const body = random.pick(['bebas', 'montserrat', 'bebas', 'archivo']);
  const accent = spooky ? random.pick(['creepster', 'pirata', 'jolly'])
    : mood === 'stpatricksday' ? 'pirata' : random.pick(['marker', 'marker', 'pacifico']);
  const main = spooky ? ['creepster', 'anton', 'jolly', 'bebas']
    : festive ? ['bebas', 'montserrat', 'alfaslab', 'bungee']
    : ['montserrat', 'bebas', 'montserrat', 'bebas', 'anton', 'archivo', body, body];
  const display = spooky ? accent : body === 'bebas' ? 'bebas' : random.pick(['montserrat', 'anton', 'bebas']);
  return { main, body, accent, display };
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
    ['#F2D45A', '#FB2834', '#55D3EB', '#031F9D'],
    ['#E50079', '#009F29', '#1213C2', '#FA6100'],
    ['#00A772', '#AC005C', '#F5363E', '#4A1BAC'],
    ['#FF6B9A', '#FFE45C', '#2E7BFF', '#1B1B3A'],
    ['#14B8A6', '#FFD23F', '#EE4266', '#1B1B3A'],
  ],
  sad: [
    ['#2D0830', '#78C6A4', '#6E748E', '#462C60'],
    ['#1C2541', '#5BC0BE', '#3A506B', '#0B132B'],
  ],
  angry: [
    ['#0D0D0D', '#E01E1E', '#FF7A00', '#3B3B3B'],
    ['#14213D', '#FC3D3D', '#FCA311', '#000000'],
  ],
  wacky: [
    ['#0B0F14', '#00B4FF', '#FF2E88', '#C6FF00'],
    ['#19C3BE', '#B44BDB', '#15A01A', '#0D0A0B'],
    ['#FE5100', '#123FFF', '#C6004F', '#009239'],
  ],
  romantic: [
    ['#2B00D6', '#FF2E63', '#FF6FB5', '#FFA41B'],
    ['#7A0F3A', '#FF8FAB', '#FFD6E0', '#3D0A1F'],
  ],
  halloween: [
    ['#1A1423', '#F2762E', '#9FD356', '#0E0E0E'],
    ['#2E282A', '#E94F37', '#FCF6B1', '#0E0E0E'],
  ],
  stpatricksday: [
    ['#009B44', '#E78F2C', '#004736', '#FFF6C8'],
    ['#285148', '#EDCC62', '#F26B28', '#167D55'],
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
