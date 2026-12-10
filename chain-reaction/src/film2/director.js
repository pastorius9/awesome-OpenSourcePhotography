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
import { R as RE, GLOBE, cubeOnGlobe, globeAngles, slabQuatG } from './space/globe.js';
import { FL, FLING, cubeLast, cubeFlight, SITE, EARTH_Q_MOON, MOON_POS } from './space/flight.js';
import { siteHeight } from './space/moonsite.js';
import { orreryBalls, mothPos, BUMP_F, HOME, cubeHome, meteorState, METEOR } from './ending.js';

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
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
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


// ── space helpers (km) ──
// monotone cubic through knots [[F, value], …] (Fritsch–Carlson): smooth time-lapse ramps
function mono(knots) {
  const n = knots.length, x = knots.map(k => k[0]), y = knots.map(k => k[1]);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] > 0 ? 2 / (1 / d[i - 1] + 1 / d[i]) : 0;
  return (F) => {
    if (F <= x[0]) return y[0] + m[0] * (F - x[0]);
    if (F >= x[n - 1]) return y[n - 1] + m[n - 1] * (F - x[n - 1]);
    let i = 0; while (F > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (F - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const v3 = (v) => [v.x, v.y, v.z];
// cube-cam on the globe: offsets (km) in the frame of the slab the cube is on (across, up = radial, forward). The
// camera is rigidly attached to the cube (it moves at hundreds of m/s: a lagging follow would lose it); only the
// frame's orientation is smoothed
function cubeFrameG(tau) {
  const st = cubeOnGlobe(tau); const i = st.slab;
  const A = GLOBE.fr[st.hop ? i - 1 : i], B = GLOBE.fr[i], u = st.hop ? st.u : 1;
  const fw = A.fw.clone().lerp(B.fw, u).normalize(), upv = st.pos.clone().normalize();
  fw.addScaledVector(upv, -fw.dot(upv)).normalize();
  return { c: v3(st.pos), fw: v3(fw), up: v3(upv) };
}
function smoothFrame(frameAt, F, lag) {
  const fw = new THREE.Vector3(...follow((f) => frameAt(f).fw, F, lag)), up = new THREE.Vector3(...follow((f) => frameAt(f).up, F, lag));
  up.normalize(); fw.addScaledVector(up, -fw.dot(up)).normalize();
  const ac = new THREE.Vector3().crossVectors(up, fw);
  return { fw: v3(fw), up: v3(up), ac: v3(ac) };
}
function cubeCamG(F, tauAt, { side = 0, back = 0, up = 0, lead = 0, drop = 0, lag = 0.15, focal = 24 }) {
  const c = cubeFrameG(tauAt(F)).c, fr = smoothFrame((f) => cubeFrameG(tauAt(f)), F, lag);
  const pos = add3(add3(add3(c, fr.ac, side), fr.fw, -back), fr.up, up);
  const target = add3(add3(c, fr.fw, lead), fr.up, -drop);
  return { pos, target, focal, up: fr.up };
}
// cube-cam looking in a fixed direction of the cube's frame (yaw towards +across, pitch up, degrees)
function cubeCamDir(F, tauAt, { side = 0, back = 0, up = 0, yaw = 0, pitch = 0, focal = 16, lag = 0.15, frameAt = (t) => cubeFrameG(t) }) {
  const c = frameAt(tauAt(F)).c, fr = smoothFrame((f) => frameAt(tauAt(f)), F, lag);
  const pos = add3(add3(add3(c, fr.ac, side), fr.fw, -back), fr.up, up);
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  const d = add3(add3(add3([0, 0, 0], fr.fw, Math.cos(y) * Math.cos(p)), fr.ac, Math.sin(y) * Math.cos(p)), fr.up, Math.sin(p));
  return { pos, target: add3(pos, d, 0.001), focal, up: fr.up };
}
// the top of the last slab as a moving frame (up = its top face normal), frozen at the fling
function topFrame41(tau) {
  const t = Math.min(tau, FL.tauF), a = globeAngles(t)[41], f = GLOBE.fr[41];
  const up = f.up.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.fw, Math.sin(a));
  const fw = f.fw.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.up, -Math.sin(a));
  return { up, fw, ac: f.ac.clone() };
}
const cubeL = (tau) => v3(cubeLast(tau).pos);
// the Moon site: local metres (x east, y up, z away from the Earth) → km
const siteW = (x, y, z) => v3(SITE.pos.clone().addScaledVector(SITE.east, x / 1000).addScaledVector(SITE.n, y / 1000).addScaledVector(SITE.toE, -z / 1000));
// a slow screen-time tumble for the coasting cube (its position runs on time-lapse, its spin does not)
const TUMBLE_AX = new THREE.Vector3(0.6, 0.3, 0.74).normalize();
const tumble = (F) => new THREE.Quaternion().setFromAxisAngle(TUMBLE_AX, 0.4 + (F - 69.6) * 0.75);
// ground-following point at the site: height above the regolith (metres)
const siteG = (x, y, z) => siteW(x, siteHeight(x, z) + y, z);
// flight seconds since the fling during the coast shot: D41 lands at T ≈ 520 s (F ≈ 70.2), then nine hours in two seconds
function coastT(F) {
  return 560 * Math.pow(26000 / 560, Math.pow(smooth(69.6, 72.6, F) * 0.35 + (F - 69.6) / 3.0 * 0.65, 1.15));
}
// the landing: falls in, bounces twice in lunar gravity, settles (local metres)
const LAND = { Ftd: 73.45, g: 1.62, vin: [-0.30, -1.15, -0.05], b1: [-0.13, 0.52, -0.02], b2: [-0.05, 0.19, -0.01] };
function landPath(F) {
  const g = LAND.g, hc = 0.0075;
  const gy = (x, z) => siteHeight(x, z, Math.max(0.002, Math.hypot(x - SITE.apex[0], z - SITE.apex[1]) * 0.01)) + hc;
  const t = F - LAND.Ftd;
  const p0 = [SITE.spot[0], gy(SITE.spot[0], SITE.spot[1]), SITE.spot[1]];
  const T1 = 2 * LAND.b1[1] / g, T2 = 2 * LAND.b2[1] / g;
  const p1 = [p0[0] + LAND.b1[0] * T1, 0, p0[2] + LAND.b1[2] * T1]; p1[1] = gy(p1[0], p1[2]);
  const p2 = [p1[0] + LAND.b2[0] * T2, 0, p1[2] + LAND.b2[2] * T2]; p2[1] = gy(p2[0], p2[2]);
  let p, spin;
  if (t < 0) { p = [p0[0] + LAND.vin[0] * t, p0[1] + LAND.vin[1] * t - 0.5 * g * t * t, p0[2] + LAND.vin[2] * t]; spin = t * 5.5; }
  else if (t < T1) { const v = LAND.b1; p = [p0[0] + v[0] * t, p0[1] + v[1] * t - 0.5 * g * t * t + (p1[1] - p0[1]) * t / T1, p0[2] + v[2] * t]; spin = t * 2.2; }
  else if (t < T1 + T2) { const v = LAND.b2, u = t - T1; p = [p1[0] + v[0] * u, p1[1] + v[1] * u - 0.5 * g * u * u + (p2[1] - p1[1]) * u / T2, p1[2] + v[2] * u]; spin = T1 * 2.2 + u * 0.9; }
  else { const u = Math.min(1, (t - T1 - T2) / 0.25); p = [p2[0] + LAND.b2[0] * 0.04 * u, p2[1], p2[2] + LAND.b2[2] * 0.04 * u]; spin = T1 * 2.2 + T2 * 0.9; }
  // orientation: tumbling in, then settling flat with a final yaw
  const settle = smooth(-0.05, T1 + T2 + 0.2, t);
  const qT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.7, 0.2, 0.68).normalize(), spin);
  const qS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.35);
  const q = qT.clone().slerp(qS, settle);
  return { p, q, t, T1, T2, p0 };
}
const LAND_END = landPath(LAND.Ftd + 5).p;
const SITE_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(SITE.east, SITE.n, SITE.toE.clone().negate()));
function landCube(F) {
  const L = landPath(F);
  return { pos: siteW(L.p[0], L.p[1], L.p[2]), quat: SITE_Q.clone().multiply(L.q) };
}

// the moonquake: stillness; a jolt, and the cube does a little hop and lands; a second, harder jolt flings it up
// past the Earth (it seems to fall upwards, towards home) and out of the frame
const QUAKE = { F0: 85.3, Fk: 85.8, h1: 0.014 };
function quakeShake(F) {
  const t = F - QUAKE.F0; if (t < 0) return [0, 0, 0];
  const tk = F - QUAKE.Fk;
  const e = 0.0013 * Math.exp(-t * 2.6) + (tk > 0 ? 0.0019 * Math.exp(-tk * 2.4) : 0);
  return [e * Math.sin(t * 61 + 1.1) * Math.sin(t * 9), e * Math.sin(t * 77 + 0.3), e * Math.sin(t * 53 + 2.0) * Math.cos(t * 13)];
}
function quakeCube(F) {
  const rest = landCube(LAND.Ftd + 5), t = F - QUAKE.F0;
  if (t <= 0) return rest;
  const L0 = LAND_END, tk = F - QUAKE.Fk, T = QUAKE.Fk - QUAKE.F0;
  let y, x = 0.003 * Math.min(t, T), z = -0.004 * Math.min(t, T), q;
  if (tk <= 0) {
    // the hop: up and down again in T, tipping a little in the air and landing flat
    const u = t / T; y = 4 * QUAKE.h1 * u * (1 - u);
    q = rest.quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.8, 0.3, 0.5).normalize(), 0.22 * Math.sin(Math.PI * u)));
  } else {
    // flung: rising faster and faster, tumbling, drifting away towards the Earth
    y = 0.05 * tk + 0.16 * tk * tk; z -= 0.45 * tk * tk; x += 0.01 * tk;
    q = rest.quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.7, 0.2, -0.6).normalize(), tk * (2 + 5 * Math.min(1, tk * 3))));
  }
  return { pos: siteW(L0[0] + x, L0[1] + y, L0[2] + z), quat: q };
}
// homeward (space set, km): straight down the sky towards the start of the line, from the east-south-east
const HOMEW = (() => {
  const gam = 24 * Math.PI / 180, h = new THREE.Vector3(-0.325, 0, 0.946).normalize();
  const dir = new THREE.Vector3(-h.x * Math.cos(gam), -Math.sin(gam), -h.z * Math.cos(gam)).normalize();
  const V = new THREE.Vector3(0, RE, 0).addScaledVector(h, 40);
  const ls = mono([[87.6, Math.log(380000)], [89.2, Math.log(30000)], [90.0, Math.log(2200)], [90.5, Math.log(330)], [91.8, Math.log(100)]]);
  return { dir, V, ls };
})();
function homeState(F) {
  const s = Math.exp(HOMEW.ls(F));
  const p = HOMEW.V.clone().addScaledVector(HOMEW.dir, -s);
  return { pos: v3(p), dir: v3(HOMEW.dir), alt: p.length() - RE, s };
}
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const INTERIOR = { interior: true, kitchen: true };
// the line where it climbs out of the valley: the 1.5 km and 2.2 km slabs (21, 22), its heading and its left
const LMID = [(LD[21].x + LD[22].x) / 2, 0, (LD[21].z + LD[22].z) / 2];
const LHEAD = (() => { const p = (LD[21].psi + LD[22].psi) / 2; return [Math.sin(p), 0, Math.cos(p)]; })();
const LLEFT = [LHEAD[2], 0, -LHEAD[0]];
const PEAKS = globalThis.__PEAKS = { side: -5600, along: 900, alt: 2600, ahead: 900, ty: 1250, focal: 32, drift: 700 };
const SKY = globalThis.__SKY = { az0: -105, az1: -70, el0: 6, el1: 14, dist: 0.2, focal: 28, sx: 0.12, sy: -0.06, fstop: 11 };
// stratos: looking across the slab's top, the limb of the Earth and the stars at left, the 57 km slab's wall at right
const STRAT = globalThis.__STRAT = { yaw: 75, pitch: -4, focal: 16 };
// the centre of the alarm clock's dial (world), wherever its walk has taken it
const clockDial = (F) => { const cp = TL.clockPose(F); return kv([TL.K.clock.x + cp.dx + 1.75, 6.3 + cp.hop, TL.K.clock.z]); };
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
  // above a sea of cloud: side-on to the line, the 1.5 km domino (the cube riding its top) tips onto the 2.2 km one;
  // beyond them the 3 km, 5 km and 7 km slabs stand out of the cloud tops, marching off to the mountains
  { name: 'peaks', f0: 48.5, f1: 53.0, set: 'surface', kitchen: false, tau: rateTau([[48.5, 1.0], [53.0, 1.1]]), clouds: 500, haze: 0.35,
    cam: (F, u) => { const P = PEAKS, k = easeIO(u), m = LMID, h = LHEAD, l = LLEFT;
      const pos = add3(add3(add3(m, l, P.side), h, P.along + P.drift * (k - 0.5)), [0, 1, 0], P.alt);
      const target = add3(add3(m, h, P.ahead + 0.6 * P.drift * (k - 0.5)), [0, 1, 0], P.ty);
      return { pos, target, focal: P.focal }; },
    lens: () => ({ focus: 5000, fstop: 8 }), look: () => ({ contrast: 1.16, saturation: 1.12, exposure: 0.96 }),
    shadow: () => ({ center: [200, 1400, 3800], radius: 6500, depth: 20000 }), treesAt: [1300, 3700], treesR: 2200, nMax: 3 },
  // the sugar cube is flung off the top of the 1.5 km slab as it strikes, and sails up over the 2.2 km one:
  // the camera rides with it, the sea of cloud a kilometre and a half below
  { name: 'skyhop', f0: 53.0, f1: 57.0, set: 'surface', kitchen: false, tau: rateTau([[53.0, 0.95], [57.0, 0.95]]), clouds: 500, haze: 0.35,
    cam: (F, u, tau) => { const S = SKY, k = easeIO(u), c = cubeAt(F, tau), h = LHEAD, l = LLEFT;
      const a = lerp(S.az0, S.az1, k) * Math.PI / 180, e = lerp(S.el0, S.el1, k) * Math.PI / 180;
      const d = [h[0] * Math.cos(a) * Math.cos(e) + l[0] * Math.sin(a) * Math.cos(e), Math.sin(e), h[2] * Math.cos(a) * Math.cos(e) + l[2] * Math.sin(a) * Math.cos(e)];
      const pos = add3(c, d, S.dist);
      const fwd = norm3([-d[0], -d[1], -d[2]]), rt = norm3(cross3(fwd, [0, 1, 0])), up2 = cross3(rt, fwd);
      const target = add3(add3(add3(c, fwd, 1.0), rt, S.sx), up2, S.sy);
      return { pos, target, focal: S.focal }; },
    lens: (F, u, c, tau) => ({ focus: dist(c.pos, cubeAt(F, tau)) * 1.04, fstop: SKY.fstop }), look: () => ({ contrast: 1.16, saturation: 1.12, exposure: 0.96 }),
    shadow: (F, u, tau) => { const c = cubeAt(F, tau); return { center: [c[0], c[1] * 0.6, c[2]], radius: 1600, depth: 9000 }; }, treesAt: [400, 2800], nMax: 3 },
  // ── ACT IV: space ──
  // the edge of space: the cube on top of the 57 km slab, looking back down the fallen line towards the valley
  { name: 'stratos', f0: 57.0, f1: 61.0, set: 'space', trees: false, deck: true, tau: mono([[57.0, 206.0], [59.0, 216.0], [61.0, 245.0]]),
    cam: (F, u, tau, tauAt) => cubeCamDir(F, tauAt, { side: -0.00006, back: 0.0001, up: 0.00002, yaw: STRAT.yaw, pitch: STRAT.pitch, focal: STRAT.focal }),
    look: () => ({ exposure: 1.35 }),
    lens: (F, u, c, tau) => ({ focus: Math.max(1e-4, dist(c.pos, v3(cubeOnGlobe(tau).pos))), fstop: 16 }),
    shadow: (F, u, tau) => { const c = v3(cubeOnGlobe(tau).pos); return { center: c, radius: 0.0015, depth: 0.02 }; }, nMax: 5 },
  // from orbit, time-lapse: the line marches over the curve of the Earth, each slab half as tall again
  { name: 'orbit', f0: 61.0, f1: 66.0, set: 'space', trees: false, hideCube: true,
    tau: (F) => 245 * Math.pow(1455 / 245, Math.pow((F - 61.0) / 5.0, 1.1)),
    cam: (F, u) => { const k = easeIO(u);
      return { pos: lerp3([2600, 7600, -700], [5200, 11800, -2600], k), target: lerp3([-300, 6250, 700], [-1500, 5200, 2300], k), focal: lerp(28, 30, k) }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, c.target), fstop: 8 }),
    shadow: () => ({ center: [-1500, 5600, 2200], radius: 4500, depth: 30000 }), nMax: 3,
    envAt: () => { const p = new THREE.Vector3(-1500, 5600, 2200).setLength(RE + 150); return [p.x, p.y, p.z]; } },
  // the last one: 5 000 km, seen from 20 000 km out with its foot on the limb. It tips over like a clock hand; the
  // glint at its top is the sugar cube — at the fling it keeps going, 12 km/s, while the domino comes down
  { name: 'fling', f0: 66.0, f1: 69.6, set: 'space', trees: false, minSlab: 22, hideCube: true,
    tau: mono([[66.0, 1545], [67.4, 1660], [68.1, 1702], [69.6, 2211]]),
    glint: (F, u, tau) => 9.0 * (1 - 0.4 * smooth(1690, 2200, tau)),
    cam: (F, u) => { const f = GLOBE.fr[41], B = v3(f.pos), k = easeIO(u);
      const pos = add3(add3(add3(B, v3(f.ac), lerp(11500, 12500, k)), v3(f.fw), lerp(-3600, -2600, k)), v3(f.up), lerp(-900, -400, k));
      const target = add3(add3(B, v3(f.up), lerp(1700, 1200, k)), v3(f.fw), lerp(2300, 3300, k));
      return { pos, target, focal: 32, up: v3(f.up) }; },
    lens: (F, u, c) => ({ focus: dist(c.pos, c.target), fstop: 8 }),
    cubePath: (F, tau) => { const s = cubeLast(tau); return { pos: v3(s.pos), quat: s.quat }; },
    envAt: () => { const f = GLOBE.fr[41]; return add3(v3(f.pos), v3(f.up), 400); },
    shadow: () => { const f = GLOBE.fr[41]; return { center: add3(v3(f.pos), v3(f.up), 1500), radius: 5500, depth: 40000 }; }, nMax: 7 },
  // looking back past the tumbling cube: the last domino comes down across the planet; then nine hours of coasting
  // in two seconds, the Earth falling away
  { name: 'coast', f0: 69.6, f1: 72.6, set: 'space', trees: false, minSlab: 30,
    tau: (F) => FL.tauF + coastT(F),
    cam: (F, u, tau) => { const T = coastT(F), c = v3(cubeFlight(T).pos);
      const toE = new THREE.Vector3(-c[0], -c[1], -c[2]).normalize();
      const side = new THREE.Vector3().crossVectors(toE, new THREE.Vector3(0.2, 1, 0.1).normalize()).normalize();
      const k = smooth(69.6, 71.8, F);
      const pos = add3(add3(c, v3(toE), -0.00016), v3(side), 0.00005);
      return { pos, target: add3(add3(c, v3(toE), 0.0001), v3(side), lerp(-0.00004, 0, k)), focal: lerp(20, 35, k) }; },
    lens: (F, u, c) => ({ focus: 0.00017, fstop: 32 }),
    cubePath: (F) => { const s = cubeFlight(coastT(F)); return { pos: v3(s.pos), quat: tumble(F) }; },
    shadow: (F) => { const c = v3(cubeFlight(coastT(F)).pos); return { center: c, radius: 0.0005, depth: 10 }; }, nMax: 5 },
  // the Moon: it comes down in the dust, bounces twice in one-sixth gravity, and settles; the Earth has risen
  { name: 'moon', f0: 72.6, f1: 77.0, set: 'space', trees: false, tau: () => 2300, moonSite: 'wedge',
    earthQ: EARTH_Q_MOON, sunDir: v3(SITE.sun),
    cam: (F, u) => { const k = easeIO(smooth(73.8, 77.0, F)), P2 = LAND_END;
      const px = P2[0], pz = P2[2] + lerp(1.7, 1.45, k), hc = siteHeight(px, pz) + 0.03, D = 6.0;
      return { pos: siteW(px, hc, pz), target: siteW(px, hc + D * Math.tan(1.0 * Math.PI / 180), pz - D), focal: 180, up: v3(SITE.n) }; },
    lens: (F, u, c) => ({ focus: Math.max(0.0005, dist(c.pos, landCube(F).pos)), fstop: 64 }),
    cubePath: (F) => { const s = landCube(F); return { pos: s.pos, quat: s.quat }; },
    look: () => ({ exposure: 1.15 }),
    shadow: () => ({ center: siteW(LAND_END[0] - 0.2, 0.03, LAND_END[2]), radius: 0.0007, depth: 0.01 }), nMax: 5 },
  // ── ACT V: home ──
  // match cut: a little painted Moon, a painted Earth behind it — the desk orrery on the windowsill; pull back
  { name: 'toymoon', f0: 77.0, f1: 80.4, set: 'surface', ...INTERIOR, hideCube: true, tau: () => 3000,
    cam: (F, u) => { const b = orreryBalls(F), m = b.moon, e = b.earth;
      const d = norm3(sub3(m, e)), k = easeIO(smooth(77.7, 80.4, F));
      const near = add3(add3(m, d, 7.6), [0, 1, 0], 1.25), far = [-33.5, 23.0, 21.0];
      const p = lerp3(near, far, k);
      const t = lerp3(add3(lerp3(m, e, 0.6), [0, 1, 0], 0.2), [-47.0, 16.5, 58.0], easeIO(smooth(77.9, 80.4, F)));
      return { pos: kv(p), target: kv(t), focal: lerp(50, 42, k) }; },
    lens: (F, u, c) => { const k = easeIO(smooth(77.7, 80.4, F)); const b = orreryBalls(F);
      const focus = lerp(dist(c.pos, kv(lerp3(b.moon, b.earth, 0.3))), dist(c.pos, kv(b.bulb)), k);
      // focused under two focal lengths away: the renderer frames as if focused at infinity (no focus breathing),
      // and its thin-lens blur would then be (1 + a) / (1 - a) times what a real lens framing this picture gives
      const a = Math.min(0.9, c.focal * 1e-3 / focus);
      return { focus, fstop: lerp(32, 11, k) * (1 + a) / (1 - a) }; },
    shadow: () => ({ center: kv([-44, 14, 57]), radius: 0.35, depth: 12 }), nMax: 5 },
  // the moth leaves the frame for the bulb, circles it, and clips the Moon — which whirls round the Earth
  { name: 'moth', f0: 80.4, f1: 84.4, set: 'surface', ...INTERIOR, hideCube: true, tau: () => 3000,
    cam: (F, u) => { const m = mothPos(Math.min(F, 84.0)), k = easeIO(u);
      const base = lerp3([-31.0, 22.5, 22.0], [-33.0, 20.5, 25.5], k);
      const tg = lerp3([-50.5, 17.5, 57.5], [-46.5, 15.5, 55.0], smooth(80.6, 83.0, F));
      const t2 = lerp3(tg, m, 0.25 * smooth(80.9, 82.0, F) * (1 - smooth(83.0, 83.6, F)));
      return { pos: kv(base), target: kv(t2), focal: lerp(55, 70, k) }; },
    lens: (F, u, c) => ({ focus: lerp(dist(c.pos, kv(mothPos(Math.min(F, 83.25)))), dist(c.pos, kv(orreryBalls(F).moon)), smooth(82.7, 83.2, F)), fstop: 11 }),
    shadow: () => ({ center: kv([-48, 18, 57]), radius: 0.4, depth: 12 }), nMax: 7 },
  // …and on the Moon the ground jolts: the cube hops, and is kicked off into the sky
  { name: 'quake', f0: 84.4, f1: 87.6, set: 'space', trees: false, tau: () => 2300, moonSite: 'wedge',
    earthQ: EARTH_Q_MOON, sunDir: v3(SITE.sun),
    cam: (F, u) => { const P2 = LAND_END, px = P2[0], pz = P2[2] + 1.45 + 0.03 * u, hc = siteHeight(px, pz) + 0.03, D = 6.0;
      const sh = quakeShake(F), sh2 = quakeShake(F + 0.37);
      const tilt = 0.9 * easeIO(smooth(QUAKE.Fk + 0.05, QUAKE.Fk + 0.75, F));
      return { pos: siteW(px + sh[0], hc + sh[1], pz + sh[2]), target: siteW(px + sh2[0] * 3, hc + D * Math.tan((1.0 + tilt) * Math.PI / 180) + sh2[1] * 3, pz - D), focal: 180, up: v3(SITE.n) }; },
    lens: (F, u, c) => ({ focus: Math.max(0.0005, dist(c.pos, siteW(LAND_END[0], LAND_END[1], LAND_END[2]))), fstop: 64 }),
    cubePath: (F) => quakeCube(F),
    look: () => ({ exposure: 1.15 }),
    dustT: (F) => F - QUAKE.F0, dustO: () => [LAND_END[0], LAND_END[1] - 0.0075, LAND_END[2]],
    shadow: () => ({ center: siteW(LAND_END[0] - 0.2, 0.05, LAND_END[2]), radius: 0.0007, depth: 0.01 }), nMax: 7 },
  // homeward: behind the tumbling cube the Earth swells from a marble to a wall; it hits the air above the line
  // it set off along, glowing, glazing into caramel
  { name: 'homeward', f0: 87.6, f1: 91.8, set: 'space', trees: false, tau: () => 3000, minSlab: 22,
    cam: (F, u) => { const st = homeState(F), c = st.pos, d = st.dir;
      const side = norm3([d[2], 0, -d[0]]), up = norm3(cross3(d, side));
      const pos = add3(add3(add3(c, d, -0.00021), side, 0.000075), up, 0.00004);
      const look = norm3(add3(d, up, lerp(0.0, -0.05, smooth(90.6, 91.8, F))));
      return { pos, target: add3(pos, look, 0.002), focal: lerp(26, 30, smooth(88, 91.8, F)), up: up }; },
    lens: (F, u, c) => ({ focus: 0.00022, fstop: 22 }),
    cubePath: (F) => { const st = homeState(F); return { pos: st.pos, quat: tumble(F + 8) }; },
    caramel: (F) => smooth(118, 62, homeState(F).alt), glow: (F) => smooth(120, 66, homeState(F).alt),
    plasma: (F) => { const st = homeState(F); const a = smooth(125, 70, st.alt); return { dir: st.dir, amt: a, len: 0.00045 * (0.3 + 0.7 * a), wid: 0.00004 }; },
    look: (F) => ({ exposure: lerp(1.0, 0.9, smooth(90.5, 91.8, F)) }),
    shadow: (F) => ({ center: homeState(F).pos, radius: 0.0004, depth: 10 }), nMax: 7 },
  // the valley, the morning after: the fallen line runs out to the mountains; a fireball falls across the sky
  { name: 'meteor', f0: 91.8, f1: 96.4, set: 'surface', kitchen: false, tau: () => 3000, hideCube: true,
    cam: (F, u) => { const M = METEOR, k = easeIO(u);
      const pos = add3(M.C, M.rt, lerp(0, 25, k));
      const tgt = add3(add3(add3(M.C, M.h0, 1000), M.rt, lerp(M.yawOff, M.yawOff + 25, k)), [0, 1, 0], Math.tan(M.pitch * Math.PI / 180) * 1000);
      return { pos, target: tgt, focal: M.focal }; },
    lens: () => ({ focus: 5000, fstop: 8 }), meteor: (F) => meteorState(F), look: () => ({ bloom: 0.065 }),
    shadow: () => { const M = METEOR; return { center: add3(M.C, M.h0, 5000), radius: 6000, depth: 30000 }; }, treesAt: METEOR.treesAt, treesR: 2500, nMax: 5 },
  // home: through the window — "tink" on the rim, as before; this time it drops in. Plop.
  { name: 'plop', f0: 96.4, f1: 101.0, set: 'surface', ...INTERIOR, tau: () => 3000,
    cam: (F, u) => { const k = easeIO(u);
      const t = cubeHome(Math.min(F, HOME.F_plop)).pos;
      const rim = [0.052, 1.142, -0.50];
      // the cup holds the frame; the cube drops into it from above, and the camera only leans a little after it
      const w = smooth(97.45, 97.85, F) * (1 - smooth(98.3, 99.0, F));
      return { pos: lerp3([-0.090, 1.212, -0.805], [-0.062, 1.202, -0.775], k), target: lerp3(rim, t, 0.18 * w), focal: lerp(50, 58, k) }; },
    lens: (F, u, c) => ({ focus: lerp(dist(c.pos, cubeHome(Math.min(F, HOME.F_plop)).pos), dist(c.pos, [0.055, 1.13, -0.52]), smooth(97.9, 98.9, F)), fstop: 6.3 }),
    cubePath: (F) => cubeHome(F), caramel: () => 1, glow: (F) => 0.12 * (1 - smooth(97.0, 98.6, F)),
    shadow: () => kShadow, nMax: 9 },
  // the opening shot again: tea, steam — sweet tea now
  { name: 'steam2', f0: 101.0, f1: 107.0, set: 'surface', ...INTERIOR, tau: () => 3000, hideCube: true,
    cam: (F, u) => ({ pos: kv(lerp3([-6.5, 9.8, -5.5], [-10.5, 11.0, -13.5], easeIO(u))), target: kv(lerp3([6, 10.0, 21.5], [6, 11.2, 21], easeIO(u))), focal: 75 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, kv([6, 9, 20])), fstop: 4 }), shadow: () => kShadow },
  // 7:02. The snooze is over.
  { name: 'alarm', f0: 107.0, f1: 113.6, set: 'surface', ...INTERIOR, tau: () => 3000, hideCube: true,
    cam: (F, u) => ({ pos: kv(lerp3([-36.5, 7.8, -27.0], [-34.0, 8.3, -28.5], easeIO(u))), target: kv([-47.2, 6.2, -22.4]), focal: 70 }),
    // focus on the dial itself (it walks towards the lens; at this distance the focus is millimetres deep)
    lens: (F, u, c) => ({ focus: dist(c.pos, clockDial(F)), fstop: 8 }),
    look: (F) => ({ fade: 1 - smooth(112.6, 113.6, F) }), shadow: () => kShadow },
  { name: 'title', f0: 113.6, f1: 120.0, set: 'surface', ...INTERIOR, tau: () => 3000, hideCube: true, noBlur: true,
    cam: () => ({ pos: kv([-36.0, 8.0, -28.0]), target: kv([-47.2, 6.2, -22.4]), focal: 70 }),
    lens: () => ({ focus: 0.2, fstop: 5.6 }), shadow: () => kShadow,
    look: () => ({ fade: 0 }), title: (F) => smooth(114.4, 115.6, F) * (1 - smooth(118.6, 119.8, F)) },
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
      shutter: shot.shutter, nMax: shot.nMax, hideCube: shot.hideCube, garden: shot.garden, grass: shot.grassC, maxSlab: shot.maxSlab, volMax: shot.volMax, trees: shot.trees, treesC: shot.treesC, treesR: shot.treesR, grassMode: shot.grassMode, clouds: shot.clouds, haze: shot.haze, dandelion: shot.dandelion,
      glint: shot.glint ? shot.glint(F, u, tau) : 0, deck: !!shot.deck, envAt: shot.envAt ? shot.envAt(F, u, tau) : null, minSlab: shot.minSlab, cubePath: shot.cubePath ? (f, t) => shot.cubePath(f, t) : null, earthQ: shot.earthQ, sunDir: shot.sunDir, moonSite: shot.moonSite,
      caramel: shot.caramel ? shot.caramel(F, u, tau) : 0, glow: shot.glow ? shot.glow(F, u, tau) : 0, title: shot.title ? shot.title(F, u) : 0,
      plasma: shot.plasma ? shot.plasma(F) : null, meteor: shot.meteor ? shot.meteor(F) : null, noBlur: shot.noBlur,
      landT: shot.dustT ? shot.dustT(F) : (shot.moonSite ? F - LAND.Ftd : null), landO: shot.dustO ? shot.dustO() : (shot.moonSite ? landPath(LAND.Ftd).p0 : null),
    };
  }
  return { FPS: TL.FPS, DURATION: TL.DURATION, frames: Math.round(TL.DURATION * TL.FPS), shots, frame };
}
