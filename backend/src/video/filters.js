// Each preset has a single color transform. CSS uses these matrices for
// the live preview, and FFmpeg receives the same weights on export.
const sat = s => [
  [.213+.787*s, .715-.715*s, .072-.072*s],
  [.213-.213*s, .715+.285*s, .072-.072*s],
  [.213-.213*s, .715-.715*s, .072+.928*s],
];
const vintage = t => [
  [1-.607*t,.769*t,.189*t],
  [.349*t,1-.314*t,.168*t],
  [.272*t,.534*t,1-.869*t],
];
function rotate(deg) {
  const c = Math.cos(deg*Math.PI/180), s = Math.sin(deg*Math.PI/180);
  return [
    [.213+.787*c-.213*s, .715-.715*c-.715*s, .072-.072*c+.928*s],
    [.213-.213*c+.143*s, .715+.285*c+.140*s, .072-.072*c-.283*s],
    [.213-.213*c-.787*s, .715-.715*c+.715*s, .072+.928*c+.072*s],
  ];
}
const preset = (id,name,css,matrix) => ({id,name,css,matrix});
export const looks = [
  preset('fresh','Fresh','none',null),
  preset('pop','Pop','saturate(1.6)',sat(1.6)),
  preset('noir','Noir','grayscale(1)',sat(0)),
  preset('honey','Honey','sepia(.78)',vintage(.78)),
  preset('mint','Mint','hue-rotate(-44deg)',rotate(-44)),
  preset('berry','Berry','hue-rotate(46deg)',rotate(46)),
];
export const lookById = id => looks.find(l=>l.id===id);

export function videoFilter(id) {
  const matrix = lookById(id)?.matrix;
  if (!matrix) return '';
  const tags = ['r','g','b'];
  return 'format=gbrp,colorchannelmixer='+matrix.flatMap((row,i)=>
    row.map((n,j)=>tags[i]+tags[j]+'='+n.toFixed(6))).join(':');
}
