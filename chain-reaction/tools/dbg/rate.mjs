const D = await import('../../src/film2/director.js');
const dir = D.makeDirector({});
const norm = (a) => { const l = Math.hypot(...a); return a.map(x => x / l); };
const F0 = +process.argv[2], F1 = +process.argv[3], step = 1 / 24;
let prev = null;
for (let F = F0; F <= F1 + 1e-9; F += step * 4) {
  const fr = dir.frame(F), c = fr.cam;
  const d = norm([c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]]);
  const fr2 = dir.frame(F + step), c2 = fr2.cam;
  const d2 = norm([c2.target[0] - c2.pos[0], c2.target[1] - c2.pos[1], c2.target[2] - c2.pos[2]]);
  const ang = Math.acos(Math.min(1, d[0] * d2[0] + d[1] * d2[1] + d[2] * d2[2])) * 180 / Math.PI;
  const up = c.up || [0, 1, 0], up2 = c2.up || [0, 1, 0];
  const angU = Math.acos(Math.min(1, up[0] * up2[0] + up[1] * up2[1] + up[2] * up2[2])) * 180 / Math.PI;
  console.log(F.toFixed(3), fr.shot, 'tau', fr.tau.toFixed(2), 'dir deg/frame', ang.toFixed(3), 'up deg/frame', angU.toFixed(3));
}
