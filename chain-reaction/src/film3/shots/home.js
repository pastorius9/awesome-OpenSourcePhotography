// Shots at home: the kitchen at 7 a.m., the red ball's flight out of the window, the garden (surface set, metres).
import * as TL from '../timeline.js';
import * as L from '../../film2/layout.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const kv = (p) => L.kitchenToWorld(p[0], p[1], p[2]);
const ballAt = (F) => TL.ballState(F).pos;
const INTERIOR = { interior: true, kitchen: true };
const kShadow = { center: [0, 1.1, -0.75], radius: 0.95, depth: 12 };
const B = TL.BALL;
const GN = [TL.GNOME.pos[0], 0, TL.GNOME.pos[1]];

export const SHOTS_A = [
  // ── ACT I: the kitchen, 7:00 a.m. ──
  // tea, steam against the bright window; beside the cup a small teaspoon rests across the saucer's rim with a sugar
  // cube in its bowl (it will matter at the very end)
  { name: 'steam', f0: 0, f1: 3.2, set: 'surface', ...INTERIOR, steam: 3,
    cam: (F, u) => ({ pos: kv(lerp3([-16.5, 15.0, -9.5], [-12.5, 12.6, -4.5], easeIO(u))), target: kv(lerp3([2.0, 3.6, 15.0], [2.5, 4.4, 16.0], easeIO(u))), focal: 46 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([0.5, 2.0, 15.0])), fstop: 5.6 }),
    look: (F) => ({ fade: smooth(0.0, 1.6, F) }), shadow: () => kShadow },
  { name: 'clock', f0: 3.2, f1: 5.5, set: 'surface', ...INTERIOR,
    cam: (F, u) => ({ pos: kv(lerp3([-32.5, 8.6, -28.0], [-36.0, 7.6, -26.0], easeIO(u))), target: kv([-49.6, 6.5, -22.4]), focal: 70 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([-49.6, 6.3, -22.0])), fstop: 5.6 }), shadow: () => kShadow },
  { name: 'walk', f0: 5.5, f1: 7.3, set: 'surface', ...INTERIOR,
    cam: (F, u) => ({ pos: kv(lerp3([-35.5, 3.6, -41], [-37.5, 3.0, -39], easeIO(u))), target: kv(lerp3([-47.5, 3.4, -22], [-45.5, 2.2, -22], easeIO(u))), focal: 40 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([-47.0, 2.0, -22])), fstop: 8 }), shadow: () => kShadow },
  { name: 'chain', f0: 7.3, f1: 9.7, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const x = lerp(-46.5, -33.0, easeIO(u)); return { pos: kv([x + 4.0, 3.4 + 2.5 * u, -37]), target: kv([x - 1.0, 2.0 + 1.6 * u, -22]), focal: 45 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([lerp(-46.5, -33.0, easeIO(u)), 2.0, -22])), fstop: 8 }), shadow: () => kShadow },
  { name: 'books', f0: 9.7, f1: 12.35, set: 'surface', ...INTERIOR,
    cam: (F, u) => ({ pos: kv(lerp3([-2.0, 10.5, -68], [1.5, 12.5, -63], easeIO(u))), target: kv(lerp3([-14, 7.5, -27], [-9, 6.0, -27], easeIO(u))), focal: 32 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([-12, 7, -26])), fstop: 8 }), shadow: () => kShadow },
  // the flick, in slow motion: tracking alongside the red ball as it sails over the cup and the waiting sugar cube
  // towards the bright window (copper pans on the far wall)
  { name: 'launch', f0: 12.35, f1: 14.0, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const b = follow(ballAt, F, 0.3);
      return { pos: [-0.62, 1.20 + 0.6 * (b[1] - 1.17), b[2] - 0.20], target: [0.0, b[1] - 0.03, b[2] + 0.06], focal: 55 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, ballAt(F)), fstop: 5.6 }), shadow: () => kShadow, nMax: 7 },
  // from behind: the ball floats out through the open casement into the bright garden — the gnome and the putting
  // green waiting down there
  { name: 'window', f0: 14.0, f1: 15.9, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const b = follow(ballAt, F, 0.25); const k = easeIO(u);
      return { pos: lerp3([0.22, 1.56, -0.78], [0.17, 1.60, -0.52], k), target: lerp3(lerp3([-0.05, 1.42, 0.5], b, 0.5), [-0.35, 0.9, 2.0], smooth(15.0, 15.9, F) * 0.5), focal: 34 }; },
    lens: (F, u, c) => ({ focus: Math.min(3, dist(c.pos, ballAt(F))), fstop: 5.6 }),
    shadow: () => kShadow, grass: [-0.4, 2.8], nMax: 7 },
  // the garden, from the putting green: the ball drops from the window behind the gnome, bounces on the path and
  // comes up over it…
  { name: 'gnome', f0: 15.9, f1: 17.3, set: 'surface', kitchen: false,
    cam: (F, u) => { const k = easeIO(u);
      const dir = [0.2785, 0, -0.9604];          // camera to gnome, horizontally
      const D = lerp(2.05, 1.85, k);
      return { pos: [GN[0] - dir[0] * D, 0.24, GN[2] - dir[2] * D], target: [GN[0], lerp(0.40, 0.42, k), GN[2]], focal: 52 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, B.H), fstop: 5.6 }),
    shadow: () => ({ center: [-1.0, 0.5, 3.6], radius: 2.8, depth: 40 }), grass: [-1.45, 5.0], nMax: 7 },
  // …BONK: close on the jolly face — the ball drops onto the tip of the hat, springs off, and the gnome nods
  { name: 'bonk', f0: 17.3, f1: 18.3, set: 'surface', kitchen: false,
    cam: (F, u) => { const k = easeIO(u);
      const sh = shake(F, B.EF.bonk, 0.0012, 7);
      const dir = [0.2785, 0, -0.9604], side = [0.9604, 0, 0.2785];
      const D = lerp(0.78, 0.72, k), S = 0.32;    // three-quarter from its left: the hat in profile against the wall
      return { pos: add3([GN[0] - dir[0] * D + side[0] * S, 0.31, GN[2] - dir[2] * D + side[2] * S], sh), target: [GN[0] + side[0] * 0.02, 0.335, GN[2] + side[2] * 0.02], focal: 70 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, [GN[0] - 0.015, 0.30, GN[2] + 0.05]), fstop: 5.6 }),
    shadow: () => ({ center: [GN[0], 0.3, GN[2]], radius: 0.6, depth: 20 }), grass: [-1.4, 4.7], nMax: 9 },
  // the cup: on the short grass it hops, rolls up to the hole, hangs on the lip — and drops in; we lean over the hole
  { name: 'cup', f0: 18.3, f1: 20.6, set: 'surface', kitchen: false,
    cam: (F, u) => { const c = TL.GREEN.cup, k = easeIO(clamp((F - 18.3) / 1.8));
      const pos0 = [c[0] - lerp(0.20, 0.16, k), lerp(0.058, 0.05, k), c[1] + lerp(0.30, 0.25, k)];
      const tgt0 = [c[0] + lerp(0.10, 0.03, k), 0.0, c[1] - lerp(0.30, 0.12, k)];
      const w = smooth(20.15, 20.6, F);
      return { pos: lerp3(pos0, [c[0] - 0.045, 0.10, c[1] + 0.05], w), target: lerp3(tgt0, [c[0] + 0.01, -0.3, c[1] - 0.01], w), focal: 50 }; },
    lens: (F, u, c) => ({ focus: lerp(dist(c.pos, ballAt(Math.min(F, 20.0))), dist(c.pos, [TL.GREEN.cup[0], 0, TL.GREEN.cup[1]]), smooth(19.5, 19.95, F)), fstop: 8 }),
    shadow: () => ({ center: [TL.GREEN.cup[0] + 0.2, 0.1, TL.GREEN.cup[1] - 0.3], radius: 1.0, depth: 30 }), grass: [TL.GREEN.cup[0] + 0.05, TL.GREEN.cup[1] - 0.05], nMax: 7 },
];
