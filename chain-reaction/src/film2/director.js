// CHAIN REACTION II — the director: shot list, cameras, lenses, looks. Every shot maps film time F to a camera
// (position/target in its set's units, focal length in mm), a lens (focus distance in set units, f-stop), the
// shadow frustum and terrain centre for the surface set, look overrides for the post-processing, and the line
// clock τ (the growing line's physical time) — continuous within a shot, free to jump at a cut.
import * as THREE from 'three';
import * as TL from './timeline.js';
import * as L from './layout.js';
import { slabPoint } from './topple.js';
import { roadPoint } from './surface/land.js';
import { carPose, CROSS } from './surface/crossing.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const easeIO = (t) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const smooth = TL.smooth;
const K2W = (x, y, z) => L.kitchenToWorld(x, y, z);
const kv = (p) => K2W(p[0], p[1], p[2]);
const cubeAt = (F, tau = null) => { const c = TL.cubeSurface(F, null, tau); return [c.pos.x, c.pos.y, c.pos.z]; };
// line clock from rate knots [[F, rate], …] (rate linear between knots), starting at the previous shot's τ
function rateTau(knots) {
  return (F, u, tau0) => {
    let t = tau0;
    for (let i = 0; i < knots.length - 1; i++) {
      const [a, ra] = knots[i], [b, rb] = knots[i + 1];
      if (F <= a) break;
      const e = Math.min(F, b), x = e - a, k = (rb - ra) / (b - a);
      t += ra * x + 0.5 * k * x * x;
    }
    return t;
  };
}
// critically damped follow of a moving point (looks like an operator keeping it in frame)
function follow(fn, F, lag = 0.25, n = 12) {
  let w = 0, acc = [0, 0, 0];
  for (let i = 0; i < n; i++) { const t = F - lag * 2.5 * i / n; const k = Math.exp(-i / n * 2.5); const p = fn(t); acc[0] += p[0] * k; acc[1] += p[1] * k; acc[2] += p[2] * k; w += k; }
  return [acc[0] / w, acc[1] / w, acc[2] / w];
}
const K = TL.K;
const LD = TL.LINE.D, LL = TL.LINE.line, LC = TL.LINE.C;
// a point in slab i's frame (lx across, ly up, lz along the heading; origin at the front-bottom pivot) at angle th
const slabLocal = (i, th, lx, ly, lz) => { const d = LD[i]; const p = slabPoint(d.x, d.y, d.z, d.psi, th, lx, ly, lz); return [p.x, p.y, p.z]; };
const headingAt = (i) => [Math.sin(LD[i].psi), 0, Math.cos(LD[i].psi)];
const leftAt = (i) => [Math.cos(LD[i].psi), 0, -Math.sin(LD[i].psi)];
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
// cube-cam: a small drone flying with the sugar cube; offsets in the frame of the line's heading at the cube
// (side: to the left of the line, back: behind, up), looking at the cube moved by (lead ahead, drop down)
function cubeCam(F, tauAt, { side = 0.3, back = 0.15, up = 0.08, lead = 0.3, drop = 0, lag = 0.03, focal = 24 }) {
  const fr = (f) => { const tt = tauAt(f), c = cubeAt(f, tt), st = TL.cubeOnLine(tt, null); const psi = st.psi ?? 0;
    return { c, h: [Math.sin(psi), 0, Math.cos(psi)], l: [Math.cos(psi), 0, -Math.sin(psi)] }; };
  const P = (f) => { const { c, h, l } = fr(f); return add3(add3(add3(c, l, side), h, -back), [0, 1, 0], up); };
  const T = (f) => { const { c, h } = fr(f); return add3(add3(c, h, lead), [0, 1, 0], -drop); };
  return { pos: follow(P, F, lag), target: follow(T, F, lag * 0.5), focal };
}
// hand-held shake after an impact at line time t0 (decaying, deterministic)
function shake(tau, t0, amp, decay = 5) {
  const t = tau - t0; if (t < 0) return [0, 0, 0];
  const e = amp * Math.exp(-t * decay);
  return [e * Math.sin(t * 71 + 1.3) * Math.sin(t * 13), e * Math.sin(t * 83 + 0.4), e * Math.sin(t * 59 + 2.1) * Math.cos(t * 17)];
}
const kx = (k) => K.slabs[k].x;

const INTERIOR = { interior: true, kitchen: true };
// the dandelion (its head) and the direction it faces the line from
const DAND = (() => { const p = [-900, L.terrain().sample(-900, 1450), 1450], h = [p[0] + 0.018, p[1] + 0.322, p[2] - 0.004];
  const tgt = [139, 400, 1500]; const d = [tgt[0] - h[0], 0, tgt[2] - h[2]]; const l = Math.hypot(d[0], d[2]);
  return { head: () => h, dir: [d[0] / l, 0, d[2] / l] }; })();
const kShadow = { center: [0, 1.1, -0.75], radius: 0.95, depth: 12 };

const SHOTS = [
  // ── ACT I: the kitchen, 7:00 a.m. ──
  { name: 'steam', f0: 0, f1: 3.2, set: 'surface', ...INTERIOR,
    cam: (F, u) => ({ pos: kv(lerp3([-10.5, 11.0, -13.5], [-6.0, 9.6, -4.5], easeIO(u))), target: kv(lerp3([6, 11.5, 21], [6, 10.2, 21.5], easeIO(u))), focal: 75 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([6, 9, 20])), fstop: 4 }),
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
  { name: 'launch', f0: 12.35, f1: 14.3, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const t = follow((f) => cubeAt(f), F, 0.3); return { pos: [t[0] + 0.42 - 0.05 * u, t[1] + 0.035, t[2] - 0.09], target: t, focal: 85 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, cubeAt(F)), fstop: 5.6 }), shadow: () => kShadow },
  { name: 'rim', f0: 14.3, f1: 17.0, set: 'surface', ...INTERIOR,
    cam: (F, u) => { const rim = [0.058, 1.148, -0.488]; const t = follow((f) => cubeAt(f), F, 0.35);
      const k = 0.35 + 0.45 * smooth(15.2, 16.6, F);
      return { pos: lerp3([-0.085, 1.205, -0.80], [-0.05, 1.235, -0.76], easeIO(u)), target: lerp3(rim, t, k), focal: 48 }; },
    lens: (F, u, c) => ({ focus: lerp(dist(c.pos, [0.058, 1.148, -0.488]), dist(c.pos, cubeAt(F)), smooth(15.4, 16.4, F)), fstop: 6.3 }), shadow: () => kShadow },
  { name: 'window', f0: 17.0, f1: 19.85, set: 'surface', interior: false, kitchen: true,
    cam: (F, u) => { const t = follow((f) => cubeAt(f), F, 0.32);
      return { pos: lerp3([0.80, 1.05, 1.75], [0.36, 0.42, 1.12], easeIO(smooth(17.0, 19.6, F))), target: lerp3([0.02, 1.15, 0.0], t, smooth(17.1, 17.9, F)), focal: lerp(32, 50, smooth(17.3, 19.5, F)) }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, cubeAt(F)), fstop: 5.6 }), shadow: () => ({ center: [0, 0.8, 0.5], radius: 2.0, depth: 30 }) },
  { name: 'beat', f0: 19.85, f1: 22.6, set: 'surface', interior: false, kitchen: true,
    tau: rateTau([[19.85, 1], [21.15, 1], [21.45, 0.35], [22.6, 0.35]]),
    cam: (F, u, tau) => { const t = follow((f) => cubeAt(f, f < 21.15 ? f : null), F, 0.3);
      const t2 = cubeAt(F, tau);
      const k = smooth(21.2, 22.4, F);
      return { pos: lerp3([0.46, 0.37, 0.78], [0.95, 0.62, 1.05], k), target: lerp3([0.0, 0.31, 0.60], [t2[0] * 0.5, t2[1] * 0.7, t2[2] * 0.7 + 0.3], k), focal: lerp(70, 40, k) }; },
    lens: (F, u, c, tau) => ({ focus: dist(c.pos, cubeAt(F, tau)), fstop: 5.0 }), shadow: () => ({ center: [0, 0.5, 1.2], radius: 1.8, depth: 30 }) },
  // ── ACT II: the garden ──
  // chase: alongside the sugar cube as it surfs the wave from slab to slab (2 m → 5 m), slow motion
  { name: 'chase', f0: 22.6, f1: 25.0, set: 'surface', kitchen: false, tau: rateTau([[22.6, 0.33], [25.0, 0.3]]),
    cam: (F, u, tau, tauAt) => cubeCam(F, tauAt, { side: 0.40, back: -0.06, up: 0.05, lead: 0.1, lag: 0.008, focal: 28 }),
    lens: (F, u, c, tau) => ({ focus: dist(c.pos, cubeAt(F, tau)), fstop: 11 }),
    shadow: (F, u, tau) => { const c = cubeAt(F, tau); return { center: [c[0], c[1] * 0.6, c[2] + 1.5], radius: 8, depth: 80 }; }, nMax: 7 },
  // the gnome: the ground shakes with every landing; the 11.5 m slab is one too many
  { name: 'gnome', f0: 25.0, f1: 27.3, set: 'surface', kitchen: false, tau: rateTau([[25.0, 0.6], [27.3, 0.6]]),
    cam: (F, u, tau) => {
      const sh = add3(shake(tau, LC[8], 0.004, 4), shake(tau, LC[9], 0.007, 4));
      return { pos: add3(lerp3([-0.66, 0.13, 3.74], [-0.62, 0.12, 3.70], u), sh), target: lerp3([-1.16, 0.24, 4.44], [-1.25, 0.12, 4.52], ease(smooth(26.75, 27.15, F))), focal: 32 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, [-1.18, 0.22, 4.38]), fstop: 3.2 }),
    shadow: () => ({ center: [0.5, 2.0, 6.0], radius: 10, depth: 80 }), nMax: 7, grass: [-1.0, 4.2] },
  // the reveal: craning up out of the garden — the line runs on into the valley, each slab half as tall again
  { name: 'crane', f0: 27.3, f1: 32.4, set: 'surface', kitchen: false, tau: rateTau([[27.3, 0.55], [29.5, 0.8], [32.4, 0.95]]),
    cam: (F, u) => { const k = easeIO(u);
      return { pos: [lerp(-3.2, -52, k), lerp(1.5, 88, Math.pow(k, 1.25)), lerp(10.5, -18, k)], target: [lerp(4.0, -18, k), lerp(4.8, 70, Math.pow(k, 0.9)), lerp(26, 420, k)], focal: lerp(28, 30, k) }; },
    lens: (F, u, c) => ({ focus: lerp(22, 330, easeIO(u)), fstop: 8 }), beams: 0.0005, volMax: 700,
    shadow: (F, u) => ({ center: lerp3([2, 4, 22], [-40, 60, 330], easeIO(u)), radius: lerp(30, 380, easeIO(u)), depth: lerp(200, 2000, easeIO(u)) }), nMax: 5 },
  // vertigo: the cube on top of the 88 m slab as it goes over; it is thrown to the next one
  { name: 'vertigo', f0: 32.4, f1: 35.0, set: 'surface', kitchen: false, tau: rateTau([[32.4, 0.42], [35.0, 0.42]]),
    cam: (F, u, tau, tauAt) => { const c = cubeCam(F, tauAt, { side: 0.12, back: -0.46, up: 0.13, lead: -0.3, drop: 0.07, lag: 0.008, focal: 24 });
      c.pos = add3(c.pos, shake(tau, LC[14], 0.015, 6)); return c; },
    lens: (F, u, c, tau) => ({ focus: Math.max(0.2, dist(c.pos, cubeAt(F, tau))), fstop: 11 }),
    shadow: (F, u, tau) => { const c = cubeAt(F, tau); return { center: [c[0], c[1] * 0.6, c[2]], radius: 150, depth: 900 }; }, nMax: 5 },
  // ── ACT III: the valley ──
  // the domino crossing: lamps, bells, the barrier comes down; the car stops; the "train" is a 197 m domino
  { name: 'crossing', f0: 35.0, f1: 37.8, set: 'surface', kitchen: false, grassMode: 1, tau: rateTau([[35.0, 1.0], [37.8, 1.0]]),
    cam: (F, u) => { const p = roadPoint(lerp(87, 84, u), 5.3), t = roadPoint(8, 0);
      return { pos: [p.x, 0.95, p.z], target: [t.x, lerp(9, 16, easeIO(u)), t.z], focal: 30 }; },
    lens: (F) => { const c = carPose(F); return { focus: Math.max(4, Math.hypot(c.x - roadPoint(86, 5.3).x, c.z - roadPoint(86, 5.3).z)), fstop: 5.6 }; },
    shadow: () => { const c = roadPoint(30, 0); return { center: [c.x, 40, c.z], radius: 230, depth: 1400 }; }, treesAt: [-100, 400], nMax: 5 },
  // it comes over: from beside the waiting car, looking up as the slab sweeps across the sky
  { name: 'overhead', f0: 37.8, f1: 41.0, set: 'surface', kitchen: false, grassMode: 1, tau: rateTau([[37.8, 1.25], [41.0, 1.4]]),
    cam: (F, u, tau) => { const p = roadPoint(lerp(66.5, 67.5, u), -1.2), t = roadPoint(lerp(10, 25, u), 8);
      const sh = add3(shake(tau, 33.2, 0.02, 2), shake(tau, LC[16], 0.03, 3));
      return { pos: add3([p.x, 0.75, p.z], sh), target: [t.x, lerp(42, 30, easeIO(u)), t.z], focal: 20 }; },
    lens: (F) => ({ focus: 6, fstop: 8 }),
    shadow: () => { const c = roadPoint(20, 0); return { center: [c.x, 60, c.z], radius: 260, depth: 1500 }; }, treesAt: [-100, 400], nMax: 5 },
  // and drives on, under the fallen giant (the barrier lifts; a little toot)
  { name: 'underpass', f0: 41.0, f1: 44.2, set: 'surface', kitchen: false, grassMode: 1, tau: (F) => 40.6 + 0.6 * (F - 41.0),
    cam: (F, u) => { const p = roadPoint(lerp(76, 64, easeIO(u)), 0.6), t = roadPoint(-20, 1.5);
      return { pos: [p.x, lerp(1.3, 1.6, u), p.z], target: [t.x, lerp(7, 9, u), t.z], focal: 30 }; },
    lens: (F) => { const c = carPose(F), p = roadPoint(81, 0.4); return { focus: Math.max(5, Math.hypot(c.x - p.x, c.z - p.z)), fstop: 5.6 }; },
    shadow: () => { const c = roadPoint(10, 0); return { center: [c.x, 40, c.z], radius: 200, depth: 1400 }; }, treesAt: [-100, 400], nMax: 5 },
  // a dandelion in a foothill meadow; behind it, out of focus, a kilometre of domino comes down — and the gust
  { name: 'dandelion', f0: 44.2, f1: 48.5, set: 'surface', kitchen: false, grassMode: 2, dandelion: true,
    tau: rateTau([[44.2, 1.6], [46.5, 1.2], [46.9, 0.45], [48.5, 0.45]]),
    cam: (F, u) => { const h = DAND.head(), d = DAND.dir;
      const k = easeIO(u), r = lerp(0.16, 0.145, k);
      return { pos: [h[0] - d[0] * r - d[2] * 0.02, h[1] - 0.035, h[2] - d[2] * r + d[0] * 0.02], target: [h[0] + d[0] * 0.05, h[1] + 0.012, h[2] + d[2] * 0.05], focal: 45 }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, DAND.head()), fstop: 11 }),
    shadow: () => ({ center: DAND.head(), radius: 0.6, depth: 40 }), treesAt: [-700, 1500], grass: [-900.1, 1449.95], nMax: 5 },
  // above the clouds: the line strides on through the mountains (2 km, 3 km, 5 km slabs)
  { name: 'peaks', f0: 48.5, f1: 53.0, set: 'surface', kitchen: false, tau: rateTau([[48.5, 1.0], [53.0, 1.1]]),
    cam: (F, u) => { const k = easeIO(u);
      return { pos: [lerp(2700, 2450, k), lerp(1500, 1700, k), lerp(5600, 5300, k)], target: [lerp(250, 330, k), lerp(1150, 1250, k), lerp(2700, 2900, k)], focal: 26 }; },
    lens: () => ({ focus: 4000, fstop: 8 }),
    shadow: () => ({ center: [400, 1300, 3600], radius: 3000, depth: 16000 }), treesAt: [1300, 3700], treesR: 2200, nMax: 3 },
  // the sugar cube's leap from the 1.5 km slab to the 2.2 km one, over the clouds
  { name: 'skyhop', f0: 53.0, f1: 57.0, set: 'surface', kitchen: false, tau: rateTau([[53.0, 0.95], [57.0, 0.95]]),
    cam: (F, u, tau, tauAt) => cubeCam(F, tauAt, { side: 0.55, back: 0.25, up: 0.16, lead: 0.4, drop: 0.12, lag: 0.008, focal: 30 }),
    lens: (F, u, c, tau) => ({ focus: dist(c.pos, cubeAt(F, tau)), fstop: 11 }),
    shadow: (F, u, tau) => { const c = cubeAt(F, tau); return { center: [c[0], c[1] * 0.6, c[2]], radius: 1600, depth: 9000 }; }, treesAt: [400, 2800], nMax: 3 },
  // ── (placeholders for the later acts, being built) ──
  { name: 'test-aerial', f0: 57.0, f1: 60, set: 'surface', kitchen: false,
    cam: (F) => ({ pos: [380, 260, -250], target: [-60, 60, 600], focal: 24 }),
    lens: () => ({ focus: 900, fstop: 8 }), shadow: () => ({ center: [-50, 80, 500], radius: 700, depth: 3000 }) },
  { name: 'test-mountain', f0: 60, f1: 120, set: 'surface', kitchen: false,
    cam: (F) => ({ pos: [3500, 4200, 1500], target: [-300, 1500, 9000], focal: 24 }),
    lens: () => ({ focus: 8000, fstop: 8 }), shadow: () => ({ center: [-300, 2000, 8000], radius: 9000, depth: 30000 }) },
];

// line clock per shot: tau: (F, u, tau0) => τ, or 'real' (τ = F); τ0 = the previous shot's τ at the cut
export function makeDirector(sets) {
  const shots = SHOTS;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    s.tau0 = i === 0 ? 0 : tauOf(shots[i - 1], shots[i - 1].f1);
  }
  // grass centre, fixed for a whole shot (blades are laid out around it): given, or under the camera at mid-shot,
  // a little ahead of it
  for (const s of shots) {
    if (s.grass) { s.grassC = s.grass; continue; }
    const Fm = (s.f0 + s.f1) / 2, c = s.cam(Fm, 0.5, tauOf(s, Fm), (f) => tauOf(s, f));
    const dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1;
    const ah = Math.min(2.5, Math.max(0.3, c.pos[1] * 0.8));
    s.grassC = [c.pos[0] + dx / l * ah, c.pos[2] + dz / l * ah];
  }
  // tree centre: a little ahead of the camera at mid-shot, on a 100 m grid (neighbouring shots share their trees)
  for (const s of shots) {
    if (s.trees === false) continue;
    if (s.treesAt) { s.treesC = s.treesAt; continue; }
    const Fm = (s.f0 + s.f1) / 2, c = s.cam(Fm, 0.5, tauOf(s, Fm), (f) => tauOf(s, f));
    const dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1;
    const ah = Math.min(500, Math.max(50, c.pos[1] * 1.5));
    s.treesC = [Math.round((c.pos[0] + dx / l * ah) / 100) * 100, Math.round((c.pos[2] + dz / l * ah) / 100) * 100];
  }
  function tauOf(shot, F) {
    if (!shot.tau) return F;
    return shot.tau(F, (F - shot.f0) / (shot.f1 - shot.f0), shot.tau0);
  }
  function frame(F, shotName = null) {
    let shot = shotName ? shots.find(s => s.name === shotName) : null;
    if (!shot) shot = shots.find(s => F >= s.f0 && F < s.f1) || shots[shots.length - 1];
    const u = (F - shot.f0) / (shot.f1 - shot.f0);
    const S = TL.worldTime(F);
    const tau = tauOf(shot, F);
    const tauAt = (f) => tauOf(shot, f);
    const cam = shot.cam(F, u, tau, tauAt);
    const lens = shot.lens ? shot.lens(F, u, cam, tau) : { focus: dist(cam.pos, cam.target), fstop: 8 };
    return {
      shot: shot.name, set: shot.set, F, S, u, tau, cam, lens,
      interior: !!shot.interior, kitchen: shot.kitchen !== false, beams: shot.beams,
      look: shot.look ? shot.look(F, u, tau) : null, shadow: shot.shadow ? shot.shadow(F, u, tau) : null, terrain: shot.terrain ? shot.terrain(F, u) : null,
      shutter: shot.shutter, nMax: shot.nMax, hideCube: shot.hideCube, garden: shot.garden, grass: shot.grassC, maxSlab: shot.maxSlab, volMax: shot.volMax, trees: shot.trees, treesC: shot.treesC, treesR: shot.treesR, grassMode: shot.grassMode, clouds: shot.clouds, dandelion: shot.dandelion,
    };
  }
  return { FPS: TL.FPS, DURATION: TL.DURATION, frames: Math.round(TL.DURATION * TL.FPS), shots, frame };
}
