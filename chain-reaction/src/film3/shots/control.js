// Shots in the launch control centre (surface set, metres; the room's own clock S = lccTime(F), with a slow-motion
// passage for the pop and the clack). Out of the diner's tube into the firing room at T−5 and holding: the pneumatic
// tube's station on the launch console spits out the red gumball — CLACK into the Newton's cradle — the last ball
// shoves a doughnut off the cradle's base; it rolls down the desk, slows, leans, curls in, and spins itself down like
// a coin on top of the big red button nobody covered: DO NOT PRESS. Click. The clock runs: T−4.
import * as C from '../lcc/layout.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const S = (F) => C.lccTime(F);
const dw = C.dw, lw = (p) => C.lw(p[0], p[1], p[2]);
const EV = C.EV;
export const LCC_EV = EV;
const donutAt = (F) => C.donutState(S(F)).pos;           // desk cm
const ROOM = { lcc: true, kitchen: false, garden: false, ball: false, haze: 1 };
const deskShadow = (c, r = 0.6) => ({ center: dw(c), radius: r, depth: 5, bias: -0.00015 });
const BTN = [C.BUTTON.x, 0, C.BUTTON.z];

export const SHOTS_C = [
  // the firing room, from behind the second row: the consoles, the low sun through the glass, the landscape and the
  // pad on the horizon, the countdown clock over the windows — T−00:00:05, HOLD blinking — and the launch console
  { name: 'lcc', f0: C.L_START, f1: 40.4, set: 'surface', S, ...ROOM, nMax: 5, beams: 0.4,
    cam: (F, u) => { const k = easeIO(u); return { pos: lw(lerp3([2.6, 2.75, -8.6], [2.15, 2.5, -7.5], k)), target: lw(lerp3([-0.6, 1.35, -2.0], [-0.45, 1.15, -2.4], k)), focal: 26 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, lw([-0.3, 0.9, -3.5])), fstop: 5.6 }),
    look: (F) => ({ fade: smooth(C.L_START, C.L_START + 0.45, F) }),
    shadow: () => ({ center: lw([0, 1.0, -5]), radius: 9, depth: 40, bias: -0.0001 }) },
  // the tube's station on the launch console: the flap knocks, the gumball shoots out — slow motion — CLACK
  { name: 'outlet', exposure: 1.3, f0: 40.4, f1: 41.35, set: 'surface', S, ...ROOM, aoR: 0.012, aoMax: 0.3,
    cam: (F, u) => {
      const t = lerp3(lerp3([176, 5.5, -18], [164, 5.5, -18], smooth(40.42, 40.82, F)), [151, 6, -18], smooth(40.82, 41.3, F));
      return { pos: dw(lerp3([167, 10.5, -62], [161, 10, -60], easeIO(u))), target: dw(t), focal: 50 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, dw(lerp3(lerp3([177, 5.5, -18], [164, 5.5, -18], smooth(40.5, 40.8, F)), [150, 6, -18], smooth(40.85, 41.25, F)))), fstop: 4 }),
    shadow: () => deskShadow([162, 8, -20], 0.5) },
  // the doughnut rolls away down the desk, over the checklist
  { name: 'roll', exposure: 1.3, f0: 41.35, f1: 43.3, set: 'surface', S, ...ROOM, aoR: 0.012, aoMax: 0.3,
    cam: (F, u) => {
      const d = follow(donutAt, F, 0.25);
      return { pos: dw([d[0] - 14, 8.5, -46]), target: dw([d[0] - 4, 5, d[2]]), focal: 50 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, dw(donutAt(F))), fstop: 4 }),
    shadow: (F) => deskShadow([donutAt(F)[0] - 5, 6, -15], 0.55) },
  // from beyond the red button, its guard flipped open: the doughnut comes on, slows, leans and curls in
  { name: 'approach', exposure: 1.3, f0: 43.3, f1: 44.9, set: 'surface', S, ...ROOM, aoR: 0.01, aoMax: 0.25,
    cam: (F, u) => { const k = easeIO(u); return { pos: dw(lerp3([4, 7.5, -27], [10, 6.5, -24], k)), target: dw(lerp3([72, 4, -12], [52, 3.5, -8], k)), focal: 45 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, dw(donutAt(F))), fstop: 4.5 }),
    shadow: () => deskShadow([50, 6, -8], 0.45) },
  // close: spinning on the button like a coin, lower and faster, the wobble rising to a buzz — slap — CLICK
  { name: 'wobble', exposure: 1.3, f0: 44.9, f1: 47.35, set: 'surface', S, ...ROOM, aoR: 0.008, aoMax: 0.2, nMax: 9,
    cam: (F, u) => {
      const k = easeIO(u), a = lerp(-0.75, -0.35, k), r = lerp(30, 24, k);
      const pos = [BTN[0] + Math.sin(a) * r, lerp(9.5, 6.5, k), BTN[2] - Math.cos(a) * r];
      return { pos: dw(add3(pos, shake(F, EV.press, 0.08, 12))), target: dw([BTN[0], lerp(4.5, 3, k), BTN[2]]), focal: lerp(60, 70, k) };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, dw([BTN[0], 3, BTN[2]])), fstop: 5.6 }),
    shadow: () => deskShadow([BTN[0], 6, BTN[2]], 0.35) },
  // the room: the clock runs — T−00:00:04, 03 — every screen says AUTO SEQUENCE START, the lamp is green; out there,
  // the rocket
  { name: 'go', f0: 47.35, f1: C.L_END, set: 'surface', S, ...ROOM, nMax: 5, beams: 0.4,
    cam: (F, u) => { const k = easeIO(u); return { pos: lw(lerp3([2.0, 2.0, -6.5], [1.75, 1.95, -6.0], k)), target: lw(lerp3([-1.3, 2.75, 0], [-1.4, 2.8, 0], k)), focal: 28 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, lw([-0.9, 3.5, 0])), fstop: 5.6 }),
    shadow: () => ({ center: lw([0, 1.0, -4.5]), radius: 8, depth: 40, bias: -0.0001 }) },
];
