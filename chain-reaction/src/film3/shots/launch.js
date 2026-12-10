// Shots of the launch (surface set, metres; real time). T−4 on the clock: TEASPOON-1 on the pad, venting; the
// engines light at T−3 and the cloud blasts out over the apron; the clamps let go at T−0 and it climbs, slowly,
// past the tower — while at home, 1.2 km away, the tea shivers in its cup.
import * as TL from '../timeline.js';
import * as L from '../../film2/layout.js';
import * as LL from '../launch/layout.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const PAD = LL.PAD;
const pw = (p) => [PAD.x + p[0], PAD.y + p[1], PAD.z + p[2]];
// a point on the compass round the pad: azimuth from +z towards +x (degrees), distance, height
const around = (az, d, h) => { const a = az * Math.PI / 180; return pw([Math.sin(a) * d, h, Math.cos(a) * d]); };
const OUT = { kitchen: false, garden: false, ball: false, plume: true };
const kv = (p) => L.kitchenToWorld(p[0], p[1], p[2]);
const rk = (F, y) => { const b = LL.rocketBase(F); return [b[0], b[1] + y, b[2]]; };
const S = (F) => F;

export const SHOTS_L = [
  // TEASPOON-1 on the pad in the low morning sun: frost on the tanks, the arm swung away; the engines light
  { name: 'pad', f0: LL.F_IGN - 0.8, f1: 50.6, set: 'surface', ...OUT, S, nMax: 3, haze: 0.6,
    cam: (F, u) => { const k = easeIO(u); return { pos: around(lerp(-41, -39, k), lerp(330, 305, k), 6), target: pw([0, lerp(42, 43, k), 0]), focal: 70 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, pw([0, 30, 0])), fstop: 8 }),
    shadow: () => ({ center: pw([0, 45, 0]), radius: 70, depth: 400 }) },
  // close, from the tower: the flame pounds the deflector, steam boils up round the table; the clamps let go
  { name: 'tower', f0: 50.6, f1: 53.6, set: 'surface', ...OUT, S, nMax: 3,
    cam: (F, u) => { const k = easeIO(u), b = rk(F, 6);
      return { pos: add3(around(-50, 44, 52), shake(F, LL.F_IGN + 1.4, 0.05, 9), smooth(50.6, 51.4, F) * 0.6), target: lerp3(pw([0, 20, 0]), b, k * 0.6), focal: 28 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, pw([0, 16, 0])), fstop: 8 }),
    shadow: () => ({ center: pw([0, 25, 0]), radius: 40, depth: 300 }) },
  // from the ground: it rises out of its own cloud, slowly, on a column of fire
  { name: 'rise', f0: 53.6, f1: 55.4, set: 'surface', ...OUT, S, nMax: 3,
    cam: (F, u) => { const k = easeIO(u); return { pos: around(lerp(-73, -71, k), 260, 40), target: lerp3(rk(F, 8), rk(F, 22), k), focal: 50 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, pw([0, 20, 0])), fstop: 8 }),
    shadow: (F) => ({ center: pw([0, 40, 0]), radius: 120, depth: 600 }) },
  // at home: the tea shivers in the cup, the teaspoon chatters on the saucer; out of the window, far down the
  // valley, a star of fire climbs over the trees
  // (looking down into the tea as the rings start, then up and out of the window as the focus racks to the hills)
  { name: 'rumble', f0: 55.4, f1: 58.0, set: 'surface', interior: true, kitchen: true, garden: true, plume: true, S: (F) => TL.worldTime(F), nMax: 5,
    cam: (F, u) => {
      const k = easeIO(smooth(55.95, 57.4, F));
      const pA = kv([6.5, 17.5, 0.5]), tA = kv([6.0, 5.6, 20.0]);
      const pB = kv([10.0, 9.6, -20.0]), tB = [40, 74, 1170];
      const pos = lerp3(pA, pB, k);
      const dA = norm3(sub3(tA, pA)), dB = norm3(sub3(tB, pB));
      const d = norm3(lerp3(dA, dB, k));
      return { pos, target: add3(pos, [d[0] * 10, d[1] * 10, d[2] * 10]), focal: lerp(50, 60, k), near: 0.015 };
    },
    // (no steam over the tea while we look down into it: from above its sheets read as blotches on the surface)
    dyn: { steamAmt: (F) => smooth(56.6, 57.3, F) }, teaCalm: 0.2,
    lens: (F, u, c) => { const k = smooth(56.5, 57.6, F), dA = dist(c.pos, kv([6.0, 5.6, 20.0]));
      return { focus: 1 / lerp(1 / dA, 1 / 1100, k), fstop: lerp(4, 8, k) }; },
    shadow: () => ({ center: [0, 1.1, -0.75], radius: 0.95, depth: 12 }) },
  // clear of the tower: the long lens follows it up out of the cloud
  { name: 'clear', f0: 58.0, f1: 60.0, set: 'surface', ...OUT, S, nMax: 3, haze: 0.6,
    cam: (F, u) => { const c = follow((t) => rk(t, -14), F, 0.4); return { pos: around(-40, 320, 6), target: c, focal: 45 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, rk(F, 30)), fstop: 8 }),
    shadow: (F) => ({ center: rk(F, 10), radius: 140, depth: 800 }) },
];
