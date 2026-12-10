// Shots in the diner (diner set, metres; the diner's own clock S = dinerTime(F)). Out of the scoring screen's
// STRIKE! into the dark spout of a gumball machine: the flap rattles, a red gumball pushes it open, drops, rolls down
// the counter, dips through a teaspoon and clinks a salt shaker balanced on its edge — which goes, and the pepper,
// the sugar and the ketchup after it; the ketchup bottle comes down on the turner's handle, the pancake flies the
// length of the counter, flips, lands on the plate — on the teaspoon's handle — and the gumball sails off the spoon
// into the pneumatic tube: WHOOSH.
import * as D from '../diner/layout.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const S = (F) => D.dinerTime(F);
const cw = D.cw;
const gumAt = (F) => cw(D.gumState(S(F)).pos);
const cakeAt = (F) => cw(D.cakeState(S(F)).pos);
const EV = D.EV;
export const DINER_EV = EV;

export const SHOTS_D = [
  // the gumball machine on the sunny counter: its crank turns by itself, once round (nobody there); the flap rattles,
  // and the camera rushes in to the spout as a red gumball pushes it open, drops, lands, rolls away
  { name: 'chute', f0: D.D_START, f1: 31.55, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const k = easeIO(smooth(D.D_START, 30.86, F));
      const g = follow(gumAt, F, 0.12), gc = [g[0] * 100, (g[1] - D.TOP_Y) * 100, g[2] * 100];
      const after = smooth(30.9, 31.5, F);
      const pos = add3(lerp3([50, 13, 57], [73, 6.5, 30], k), [(Math.min(gc[0], 84) - 84) * 0.55 * after, 0, 0]);
      const tgt = lerp3(lerp3([86, 13, 13], [87, 4.6, 14.5], k), [gc[0] - 1.0, gc[1] + 0.8, gc[2]], smooth(30.86, 31.18, F) * 0.9);
      return { pos: cw(add3(pos, shake(F, EV.land, 0.06, 10))), target: cw(tgt), focal: lerp(30, 50, k) };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, F < EV.appear ? cw(lerp3([90.5, 8, 14], [88, 5, 14], smooth(30.1, 30.4, F))) : gumAt(F)), fstop: lerp(5.6, 8, smooth(30.3, 30.8, F)) }),
    shadow: (F) => ({ center: cw(lerp3([70, 15, 5], [80, 5, 14], smooth(D.D_START, 30.86, F))), radius: lerp(0.75, 0.35, smooth(D.D_START, 30.86, F)), depth: 6 }) },
  // down the counter, low beside it: the gumball rolls up, dips through the teaspoon, CLINK — the shaker on its edge
  { name: 'roll', f0: 31.55, f1: 32.62, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const g = follow(gumAt, F, 0.18);
      const gx = clamp(g[0] * 100, 50.5, 80);
      const x = lerp(gx + 4, 50.5, smooth(31.95, 32.45, F));
      return { pos: cw([x + 3, 4.2, 46]), target: cw([lerp(gx, 48.5, smooth(31.95, 32.45, F)), 3.2, 13]), focal: 62 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, cw([lerp(gumAt(F)[0] * 100, 49, smooth(32.0, 32.4, F)), 2, 14])), fstop: 5.6 }),
    shadow: () => ({ center: cw([58, 4, 12]), radius: 0.42, depth: 6 }) },
  // the line goes: salt, pepper, sugar, ketchup — falling towards us, onto the turner's handle in the foreground
  { name: 'line', f0: 32.62, f1: 34.2, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const k = easeIO(u);
      return { pos: cw(lerp3([-36, 8.5, 40], [-33, 7.5, 37], k)), target: cw(lerp3([28, 7.5, 13], [4, 5.5, 14], smooth(32.9, 34.1, F))), focal: lerp(44, 40, k) };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, cw(lerp3([38, 6, 14], [6, 6, 14], smooth(32.9, 34.0, F)))), fstop: 6.3 }),
    shadow: () => ({ center: cw([22, 8, 8]), radius: 0.7, depth: 6 }) },
  // the pancake flies: the turner snaps, the cake goes up — past the menu board, under the neon — flipping, all the
  // way up the counter (tracking with it, from the customers' side)
  { name: 'flip', f0: 34.2, f1: 36.95, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const c = follow(cakeAt, F, 0.18), cc = [c[0] * 100, (c[1] - D.TOP_Y) * 100, c[2] * 100];
      const pos = [cc[0] - 8, cc[1] * 0.5 + 13, cc[2] + 50];
      const tgt = [cc[0] + 2, cc[1] + 1.5, cc[2]];
      return { pos: cw(pos), target: cw(tgt), focal: 40 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, cakeAt(F)), fstop: 8 }),
    shadow: () => ({ center: cw([12, 18, 4]), radius: 0.75, depth: 6 }) },
  // SLAP: it lands on the plate, on the teaspoon's handle — the bowl flicks up and the gumball sails off over the
  // plate, towards the tube and its sign
  { name: 'flick', f0: 36.95, f1: 37.78, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const g = gumAt(F), gy = (g[1] - D.TOP_Y) * 100;
      const pos = lerp3([69, 17, 42], [67, 19, 40], easeIO(u));
      const tgt = add3(lerp3([50, 5, -5], [48, 7, -10], easeIO(u)), [0, Math.max(0, gy - 5) * 0.7 * smooth(37.0, 37.35, F), 0]);
      return { pos: cw(add3(pos, shake(F, EV.cakeLand, 0.1, 9))), target: cw(tgt), focal: 30 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, lerp3(cw([52, 3, 6]), gumAt(F), smooth(37.05, 37.4, F) * 0.6)), fstop: 8 }),
    shadow: () => ({ center: cw([50, 8, -8]), radius: 0.5, depth: 6 }) },
  // …and down into the tube; the lid drops shut — clack — WHOOSH, and the sign says where it went:
  // PNEUMATIC ORDERS → LAUNCH CONTROL
  { name: 'tube', f0: 37.78, f1: D.D_END, set: 'diner', S, nMax: 9,
    cam: (F, u) => {
      const k = easeIO(smooth(38.45, 38.86, F));
      const sign = [57.4, 9.0, -26.5];
      const pos = lerp3([42, 14, 5], [52, 10.5, -10.5], k);
      const tgt = lerp3([48.5, 4.5, -26], sign, k);
      return { pos: cw(add3(pos, shake(F, EV.lidShut, 0.05, 12))), target: cw(tgt), focal: lerp(38, 52, k) };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, cw(lerp3([46.5, 2.5, -25.5], [57.4, 9.0, -26.5], smooth(38.4, 38.75, F)))), fstop: 8 }),
    look: (F) => ({ fade: 1 - smooth(38.8, D.D_END, F) }),
    shadow: () => ({ center: cw([50, 4, -24]), radius: 0.38, depth: 6 }) },
];
