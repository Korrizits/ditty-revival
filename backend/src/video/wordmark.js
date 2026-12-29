// The small late-era movie mark uses a circular d and a pair of joined
// crossbars. Draw once in a single path so the shadow has no internal seams.
// The original square leaves about 2% at the right and 3% below the mark.
export function wordmark(ctx) {
  ctx.save();
  ctx.translate(372,430);
  ctx.scale(.222,.222);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  const dot = (x,y,r) => {
    ctx.moveTo(x+r,y);
    ctx.arc(x,y,r,0,2*Math.PI);
  };
  const i = x => {
    dot(x,23,11);
    ctx.rect(x-9,46,18,78);
  };
  const t = x => {
    ctx.moveTo(x,26);
    ctx.lineTo(x+19,16);
    ctx.lineTo(x+19,46);
    ctx.lineTo(x+39,46);
    ctx.lineTo(x+39,62);
    ctx.lineTo(x+19,62);
    ctx.lineTo(x+19,96);
    ctx.bezierCurveTo(x+19,108,x+27,112,x+41,106);
    ctx.lineTo(x+45,122);
    ctx.bezierCurveTo(x+20,132,x,123,x,99);
    ctx.lineTo(x,62);
    ctx.lineTo(x-14,62);
    ctx.lineTo(x-14,46);
    ctx.lineTo(x,46);
    ctx.closePath();
  };
  // The counter winds in the opposite direction to the bowl.
  dot(41,85,41);
  ctx.moveTo(66,85);
  ctx.arc(43,85,23,0,-2*Math.PI,true);
  ctx.rect(66,0,20,124);
  i(111);
  t(145);
  t(197);
  ctx.moveTo(234,46);
  ctx.lineTo(255,46);
  ctx.lineTo(276,101);
  ctx.lineTo(298,46);
  ctx.lineTo(320,46);
  ctx.lineTo(273,156);
  ctx.lineTo(252,156);
  ctx.lineTo(266,124);
  ctx.lineTo(240,62);
  ctx.lineTo(234,62);
  ctx.closePath();
  dot(328,114,11);
  i(369);
  t(401);
  ctx.fill();
  ctx.restore();
}
