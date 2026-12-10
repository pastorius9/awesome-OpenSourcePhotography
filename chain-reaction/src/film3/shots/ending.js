// The ending (surface set, metres): the golf ball comes home out of the morning sky — over the roof, BONK on the
// gnome's hat, up in an arc through the open kitchen window, down on the teaspoon's handle: the sugar cube flips up
// and drops into the tea. The ball comes to rest by the sugar bowl, smoking; the alarm clock rings again (7:02);
// the Moon hangs pale over the valley.
import * as TL from '../timeline.js';
import * as L from '../../film2/layout.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const kv = (p) => L.kitchenToWorld(p[0], p[1], p[2]);
const INTERIOR = { interior: true, kitchen: true };
const kShadow = { center: [0, 1.1, -0.75], radius: 0.95, depth: 12 };
const GN = [TL.GNOME.pos[0], 0, TL.GNOME.pos[1]];
const golfAt = (F) => TL.golfState(F).pos;
const cubeAt = (F) => { const c = TL.cubeEnd(F).pos; return kv(c); };
const G = TL.GOLF, EF = TL.GOLF.EF;
const trail = { meteor: (F) => TL.golfTrail(F) };
// close to the ground the smoke line is a thin thread that thins out as it hangs in the air
const thread = { meteor: (F) => { const m = TL.golfTrail(F); if (!m) return m; const w = m.width;
  return { ...m, smoke: 0.55, decay: 1.0, width: (a, tt) => w(a, tt) * 0.55 }; } };
const D2R = Math.PI / 180;
// a camera aimed by elevation/azimuth (degrees). Outside, facing the house: azimuth 0 = towards −z, + = towards +x.
// Inside, facing the window: azimuth 0 = towards +z, + = towards −x (screen right)
const aim = (pos, el, az, d = 10) => [pos[0] + Math.sin(az * D2R) * Math.cos(el * D2R) * d, pos[1] + Math.sin(el * D2R) * d, pos[2] - Math.cos(az * D2R) * Math.cos(el * D2R) * d];
const aimIn = (pos, el, az, d = 2) => [pos[0] - Math.sin(az * D2R) * Math.cos(el * D2R) * d, pos[1] + Math.sin(el * D2R) * d, pos[2] + Math.cos(az * D2R) * Math.cos(el * D2R) * d];
const MOON = TL.moonDir();

// (the launch's exhaust cloud has drifted off by now: it is not drawn in the ending)
export const SHOTS_E = [
  // the front garden, looking up past the eaves: a white-hot point high over the ridge, its smoke train unrolling
  // behind it, cooling as it slows — a golf ball coming home, straight at us
  { name: 'sky', f0: 94.5, f1: 95.45, set: 'surface', kitchen: false, birch: false, dyn: trail,
    cam: (F, u) => { const k = easeIO(u);
      const pos = add3(lerp3([0.35, 0.95, 10.9], [0.3, 0.9, 10.6], k), drift(F, 0.01, 3));
      return { pos, target: aim(pos, lerp(47, 35, easeIO(smooth(94.55, 95.45, F))), lerp(1, -3, k)), focal: 22 }; },
    lens: () => ({ focus: 40, fstop: 8 }),
    shadow: () => ({ center: [0, 3.5, 0], radius: 12, depth: 80 }), grass: [0.0, 7.6], nMax: 9 },
  // the gnome, as in the first act — calm, in the sun, the kitchen window behind it. Then a smoke line drops in
  // from the sky: BONK (high-speed camera), it nods, and the ball springs off in a long arc into the open window
  { name: 'bonk2', f0: 95.45, f1: 97.55, set: 'surface', kitchen: true, dyn: thread,
    cam: (F, u) => {
      const dir = [0.2785, 0, -0.9604], side = [0.9604, 0, 0.2785];
      const sh = shake(F, EF.bonk, 0.002, 6);
      const k = easeIO(smooth(96.35, 97.55, F));
      const D = lerp(1.3, 1.05, easeIO(u)), S = 0.3;
      const pos = add3([GN[0] - dir[0] * D + side[0] * S, lerp(0.34, 0.37, k), GN[2] - dir[2] * D + side[2] * S], sh);
      const t0 = [GN[0] + 0.02, 0.56, GN[2]], t1 = [-0.25, 1.48, 0.0];
      return { pos, target: lerp3(t0, t1, k * 0.85), focal: lerp(28, 38, k) };
    },
    lens: (F, u, c) => ({ focus: lerp(dist(c.pos, [GN[0], 0.4, GN[2]]), dist(c.pos, golfAt(F)), smooth(96.4, 97.0, F)), fstop: 5.6 }),
    shadow: () => ({ center: [-0.8, 0.7, 2.4], radius: 3.0, depth: 40 }), grass: [-1.15, 4.75], nMax: 9 },
  // inside, low on the table behind the teaspoon and its sugar cube, the bright window ahead: the ball comes in
  // through it, drops — and lands on the handle's end: the spoon flicks, the cube jumps
  { name: 'entry', f0: 97.55, f1: 98.75, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const k = easeIO(u);
      const pos = lerp3([-0.065, 1.108, -0.87], [-0.058, 1.104, -0.84], k);
      const tg = lerp3([-0.064, 1.243, -0.3], [0.0, 1.15, -0.55], easeIO(smooth(97.7, 98.45, F)));
      return { pos, target: tg, focal: 28 }; },
    lens: (F, u, c) => ({ focus: Math.max(0.15, dist(c.pos, F < 98.36 ? golfAt(F) : G.hitPos)), fstop: 5.6 }),
    shadow: () => kShadow, nMax: 9 },
  // the cube's flight, against the window: up, over, tumbling — and plop, into the tea
  { name: 'sugar', f0: 98.75, f1: 101.7, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const k = easeIO(u);
      const pos = lerp3([0.325, 1.17, -0.86], [0.31, 1.163, -0.845], k);
      return { pos, target: [0.022, lerp(1.168, 1.158, k), -0.562], focal: 35 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, F < 100.98 ? cubeAt(F) : [0.05, 1.13, -0.536]), fstop: 5.6 }),
    shadow: () => kShadow, nMax: 9 },
  // the golf ball at rest against the sugar bowl, low along the table: sunlit, singed on top, a thread of smoke
  // going up from it against the dark doorway; a slow push in
  { name: 'rest', f0: 101.7, f1: 104.4, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const k = easeIO(u);
      const b = G.rest;
      const pos = lerp3([0.13, 1.127, -0.725], [0.085, 1.121, -0.713], k);
      return { pos, target: [b[0], b[1] + 0.004, b[2]], focal: 50 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, G.rest) - 0.01, fstop: 3.2 }),
    shadow: () => kShadow, nMax: 7 },
  // the kitchen, wide and still: the tea steaming against the window, the ball, the sugar bowl, the sunbeam
  { name: 'calm', f0: 104.4, f1: 108.3, set: 'surface', ...INTERIOR, steam: 3,
    cam: (F, u) => ({ pos: kv(lerp3([-60, 21, -42], [-54, 19, -36], easeIO(u))), target: kv(lerp3([-8, 5, 14], [-7, 5, 14], easeIO(u))), focal: 35 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([-6, 4, 16])), fstop: 5.6 }), shadow: () => kShadow },
  // …and the alarm clock goes off again: 7:02. The whole clock, bells and hammer, the fallen dominoes leading to it
  { name: 'alarm2', f0: 108.3, f1: 111.7, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const x = -52 + TL.clockPose(F).dx;
      return { pos: kv(lerp3([-12.0, 10.0, -36.0], [-14.5, 9.4, -34.2], easeIO(u))), target: kv([x, 6.8, -22.4]), focal: 45 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([-52 + TL.clockPose(F).dx, 6.3, -22.0])), fstop: 8 }), shadow: () => kShadow },
  // the last look: past the steaming cup, out of the window — the garden, the valley, and the Moon, pale in the
  // morning sky; the focus goes out to it and the lens slowly closes in on it. Fade; the title
  { name: 'moon', f0: 111.7, f1: 115.9, set: 'surface', ...INTERIOR, steam: 3,
    cam: (F, u) => { const k = easeIO(u), z = easeIO(smooth(112.2, 115.9, F));
      const pos = lerp3([0.16, 1.215, -1.02], [0.12, 1.232, -0.9], k);
      const d = norm3([MOON[0], MOON[1] - lerp(0.06, 0.03, z), MOON[2]]);
      return { pos, target: add3(pos, d.map((x) => x * 5)), focal: lerp(34, 75, z) }; },
    lens: (F, u, c) => ({ focus: lerp(0.55, 40, easeIO(smooth(112.0, 113.8, F))), fstop: 5.6 }),
    look: (F) => ({ fade: 1 - smooth(114.9, 115.9, F) }), shadow: () => kShadow },
  { name: 'title2', f0: 115.9, f1: 120.0, set: 'surface', ...INTERIOR, noBlur: true,
    cam: () => { const pos = [0.12, 1.232, -0.9]; return { pos, target: add3(pos, norm3([MOON[0], MOON[1] - 0.03, MOON[2]]).map((x) => x * 5)), focal: 75 }; },
    look: () => ({ fade: 0 }), dyn: { title: (F) => smooth(116.2, 117.2, F) * (1 - smooth(119.0, 119.85, F)) }, shadow: () => kShadow },
].map((s) => ({ plume: false, ...s }));
