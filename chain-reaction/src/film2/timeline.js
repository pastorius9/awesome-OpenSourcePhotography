// CHAIN REACTION II — master timeline. Screen time F (s). Every designed motion (slabs, spoon, sugar cube) is a
// function of F; ambient motion (steam, wind, water, clouds) runs on world time S(F), which slows down in the
// slow-motion passages.
import * as THREE from 'three';
import * as L from './layout.js';
import { ToppleLine, slabPoint, slabQuat } from './topple.js';

export const FPS = 24, DURATION = 120;
export const G = L.G;
export const CUBE = 1.5;            // sugar cube edge (cm)
const D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ── world time: slow motion passages (speed v(F) < 1) ──
const SLOW = [
  // [F0, F1, speed, ramp]
  [6.2, 12.0, 0.35, 0.5],   // the table chain (miniature: high-speed camera)
  [12.0, 19.8, 0.10, 0.4],  // the sugar cube's flight
  [19.8, 22.0, 0.35, 0.5],  // the landing
  [97.2, 99.9, 0.13, 0.45], // the sugar cube comes home: tink, plop
];
function speed(F) {
  let v = 1;
  for (const [a, b, s, r] of SLOW) { const w = smooth(a - r, a, F) * (1 - smooth(b, b + r, F)); v = Math.min(v, lerp(1, s, w)); }
  return v;
}
const ST = (() => { const dt = 1 / 240, n = Math.ceil(DURATION / dt) + 2; const a = new Float64Array(n); for (let i = 1; i < n; i++) a[i] = a[i - 1] + speed((i - 0.5) * dt) * dt; return { a, dt }; })();
export function worldTime(F) { const x = F / ST.dt; const i = Math.max(0, Math.min(ST.a.length - 2, Math.floor(x))); return ST.a[i] + (ST.a[i + 1] - ST.a[i]) * (x - i); }

// ── the kitchen (table coordinates, cm; see layout.kitchenToWorld) ──
export const K = (() => {
  const clock = { x: -52, z: -22, alarm: 5.0, walkEnd: 6.25 };
  // the table line: 1.5 × growing slabs, k5 is the last wooden domino, k6 a paperback, k7 a hardcover
  const hs = [0, 1, 2, 3, 4, 5, 6, 7].map(k => 1.2 * Math.pow(1.5, k));
  const slabs = hs.map((h, k) => {
    if (k === 6) return { h, w: 9.2, t: 2.3, kind: 'paperback' };
    if (k === 7) return { h, w: 14.4, t: 3.3, kind: 'hardcover' };
    return { h, w: h * 0.5, t: h * 0.156, kind: 'domino' };
  });
  let x = clock.x + 5.15 + slabs[0].t;     // the walking clock's bezel reaches the first domino's back at walkEnd
  for (let k = 0; k < slabs.length; k++) {
    const s = slabs[k];
    s.x = x; s.y = 0; s.z = clock.z; s.psi = Math.PI / 2;   // heading +x
    if (k < slabs.length - 1) { s.D = s.h * 0.543 + slabs[k + 1].t; s.dy = 0; x += s.D; } else { s.D = 0; s.dy = 0; }
  }
  // spoon catapult: along +z at x = sx, pencil fulcrum across it; struck at the handle end by the hardcover's edge
  const hc = slabs[7];
  const spoon = { x: hc.x + hc.h * Math.sin(80.5 * D2R), zPivot: -31.0, bowlL: 6.2, handleL: 8.4, pencilR: 0.42, tilt0: 0, tilt1: 0 };
  // geometry of the resting spoon: bowl end touching the table, handle end raised on the pencil
  spoon.yPivot = spoon.pencilR * 2 + 0.12;
  spoon.tilt0 = Math.atan2(spoon.yPivot - 0.15, spoon.bowlL);        // bowl down, handle up (rad, handle end up)
  spoon.tilt1 = -Math.atan2(spoon.yPivot - 0.2, spoon.handleL);      // handle down on the table, bowl up
  const cup = { x: 6.0, z: 20.0, rimR: 4.45, rimY: 6.85, saucerR: 7.6 };
  // contact times of the table line (C[k]: k touches k+1; C[7]: the hardcover lands on the spoon handle)
  const C = [7.30, 7.78, 8.30, 8.86, 9.46, 10.12, 10.92, 11.90];
  const line = new ToppleLine(slabs, C, clock.walkEnd, { first: { th0: 0.0, w0: 0.42 }, push: 1.3, landAngle: 79 * D2R });
  return { clock, slabs, line, spoon, cup, C, hit: C[7] };
})();

// spoon angle (rad, + = handle end up) over time: rests, is struck, flips, settles with a small rebound
export function spoonTilt(F) {
  const s = K.spoon;
  if (F < K.hit) return s.tilt0;
  const u = (F - K.hit) / 0.22;                         // the flip, in slow motion
  if (u < 1) return lerp(s.tilt0, s.tilt1, 1 - Math.pow(1 - u, 2));
  const v = F - K.hit - 0.22;
  return s.tilt1 + 0.09 * Math.exp(-v * 5) * Math.sin(v * 22);
}
// book (k7) extra press after landing on the handle: it keeps falling as the handle goes down
export function hardcoverAngle(F, base) {
  if (F < K.hit) return base;
  const u = clamp((F - K.hit) / 0.22);
  return base + (86.5 * D2R - base) * (1 - Math.pow(1 - u, 2));
}

// ── the growing line (surface metres) ──
// The line runs on its own PHYSICAL clock τ ("line time", s): every slab falls in its real time, so a 2 km slab
// takes seconds to fall, as it must to look 2 km tall. The director maps screen time F to τ per shot (slow motion
// in the garden, real time beside the giants, cuts that skip ahead, time-lapse from orbit).
export const LINE = (() => {
  const D = L.lineDominoes();
  for (let i = 0; i < D.length; i++) {
    const a = D[i], b = D[i + 1];
    if (b) { a.D = b.s - a.s; a.dy = (b.y || 0) - (a.y || 0); } else { a.D = 0; a.dy = 0; }
  }
  const T0 = 20.55;                  // slab 0 (30 cm, the sugar cube on top) starts to tip, τ = F up to here
  const line = new ToppleLine(D, null, T0, { first: { th0: 0.03, w0: 0.16 }, push: 1.25, landAngle: 88 * D2R });
  return { D, C: line.C, T0, line };
})();
// ── the sugar cube ──
// flight 1: spoon → far rim of the teacup ("tink"); flight 2: rim → out of the window → top of slab 0
function ballistic(p0, p1, apexY, g) {
  const vy = Math.sqrt(2 * g * Math.max(1e-6, apexY - p0.y));
  const t1 = vy / g, t2 = Math.sqrt(2 * Math.max(1e-6, apexY - p1.y) / g), T = t1 + t2;
  const v = new THREE.Vector3((p1.x - p0.x) / T, vy, (p1.z - p0.z) / T);
  return { p0: p0.clone(), v, T, g, at(t, out = new THREE.Vector3()) { return out.set(p0.x + v.x * t, p0.y + v.y * t - 0.5 * g * t * t, p0.z + v.z * t); } };
}
const W = (x, y, z) => new THREE.Vector3(...L.kitchenToWorld(x, y, z));
// the cube resting in the spoon bowl (spoon frame: origin at the fulcrum, +z towards the handle), carried by the tilt
const CUBE_IN_BOWL = [0, 0.3, -3.1];
export function cubeInSpoon(F, out = new THREE.Vector3(), q = new THREE.Quaternion()) {
  const s = K.spoon, tilt = spoonTilt(F);
  const [lx, ly, lz] = CUBE_IN_BOWL, c = Math.cos(-tilt), sn = Math.sin(-tilt);
  const y = ly * c - lz * sn, z = ly * sn + lz * c;          // rotation about x by −tilt
  out.set(...L.kitchenToWorld(s.x + lx, s.yPivot + y, s.zPivot + z));
  q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt);
  return out;
}
// the alarm clock's time: seconds after 7:00:00 (it rings at F = 5.0); it reads 7:02 when it rings again at the end
export const RING2 = 108.7;
export function clockSeconds(F) {
  if (F < 30) return F - 5.0;
  return 25 + (F - 30) * (120 - 25) / (RING2 - 30);
}
// the plop of the returning cube into the tea (set when the ending is built): { F, x, y } in tea-surface cm
export let PLOP = null;
export function setPlop(p) { PLOP = p; }

export const FLIGHT = (() => {
  const s = K.spoon;
  const launchF = K.hit + 0.16;
  const p0 = cubeInSpoon(launchF);
  const rim = W(K.cup.x - 0.2, K.cup.rimY + CUBE * 0.62, K.cup.z + K.cup.rimR - 0.25);
  const d0 = LINE.D[0];
  const land = slabPoint(d0.x, d0.y, d0.z, d0.psi, 0, 0, d0.h + 0.0075, -d0.t / 2);
  const f1 = ballistic(p0, rim, rim.y + 0.29, G);
  const f2 = ballistic(rim, land, rim.y + 0.19, G);
  return { launchF, rimF: 15.35, landF: 19.62, f1, f2, land };
})();
// slow-motion warp inside a flight segment: fraction of real flight time at fraction u of screen time
function warp(u, a = 0.55) { return clamp((1 - a) * u + a * u * u * (3 - 2 * u)); }

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3();
// where the cube sits on a slab's top (along the heading from the front edge, metres): just behind the rounded
// edge (its radius scales with the slab: 2.2 % of the height), on the flat of the top face
export const cubeLz = (d) => -Math.min(d.t / 2, 0.022 * d.h + 0.35);
// cube on top of a slab of the growing line: centre position and orientation at angle th
function onSlab(d, th, out, q) {
  slabPoint(d.x, d.y, d.z, d.psi, th, 0, d.h + 0.0075, cubeLz(d), out);
  slabQuat(d.psi, th, q);
}
// state of the sugar cube in the surface set (metres) at film time F
export function cubeSurface(F, angles, tau = null) {
  const st = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), visible: true, phase: '' };
  const s = K.spoon;
  if (F < FLIGHT.launchF) {
    cubeInSpoon(F, st.pos, st.quat);
    st.phase = 'spoon';
    return st;
  }
  if (F < FLIGHT.rimF) {
    const u = (F - FLIGHT.launchF) / (FLIGHT.rimF - FLIGHT.launchF);
    const t = warp(u) * FLIGHT.f1.T;
    FLIGHT.f1.at(t, st.pos);
    st.quat.setFromAxisAngle(_ax.set(0.8, 0.15, 0.3).normalize(), -(FLIGHT.f1.T - t) * 26);
    st.phase = 'flight1';
    return st;
  }
  if (F < FLIGHT.landF) {
    const u = (F - FLIGHT.rimF) / (FLIGHT.landF - FLIGHT.rimF);
    const t = warp(u, 0.35) * FLIGHT.f2.T;
    FLIGHT.f2.at(t, st.pos);
    const d0 = LINE.D[0];
    slabQuat(d0.psi, 0, _q);
    _q2.setFromAxisAngle(_ax.set(1, 0, 0.25).normalize(), -(FLIGHT.f2.T - t) * 3 * Math.PI / FLIGHT.f2.T);
    st.quat.copy(_q).multiply(_q2);
    st.phase = 'flight2';
    return st;
  }
  // riding the growing line (line time τ): it rides slab i−1 until that slab strikes slab i (C[i−1]), then hops
// onto slab i's top, landing at HOP of slab i's fall, and rides it until it strikes the next.
  return cubeOnLine(tau ?? F, angles, st);
}
const HOP_F = 0.8;
// horizontal progress of a hop (0 … 1) at u: none until the rising branch clears the next slab's top by 3 % of the
// lower slab's height (h0, h1: apex above the take-off and the landing), then eased across
export function hopAcross(u, k, h0, h1, hA) {
  const uc = k * (1 - Math.sqrt(Math.max(0, h1 - 0.03 * hA) / h0));
  if (u <= uc) return 0;
  const x = Math.min(1, (u - uc) / (1 - uc));
  return x * x * (3 - 2 * x);
}
export function cubeOnLine(tau, angles, st = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), visible: true, phase: '' }) {
  const C = LINE.C, D = LINE.D;
  let i = 0;
  while (i < D.length - 1 && tau >= C[i]) i++;
  if (i > 0) {
    const hop0 = C[i - 1], hopDur = HOP_F * (C[i] - C[i - 1]);
    if (tau < hop0 + hopDur) {
      const u = (tau - hop0) / hopDur;
      const a = D[i - 1], b = D[i];
      const pA = new THREE.Vector3(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
      onSlab(a, LINE.line.thc[i - 1], pA, qA);
      onSlab(b, LINE.line.free(i, hop0 + hopDur), pB, qB);
      const apex = Math.max(pA.y, pB.y) + 0.16 * a.h;
      const h0 = apex - pA.y, h1 = apex - pB.y;
      const k = Math.sqrt(h0) / (Math.sqrt(h0) + Math.sqrt(h1));     // fraction of the hop to the apex
      // it climbs straight up past the face of the taller slab ahead, and only once clear of its top arcs over
      st.pos.lerpVectors(pA, pB, hopAcross(u, k, h0, h1, a.h));
      st.pos.y = u < k ? apex - h0 * Math.pow(1 - u / k, 2) : apex - h1 * Math.pow((u - k) / (1 - k), 2);
      st.quat.copy(qA).slerp(qB, u);
      _q2.setFromAxisAngle(_ax.set(1, 0, 0), u * Math.PI * 2 * (i % 3 === 0 ? 2 : 1));
      st.quat.multiply(_q2);
      st.phase = 'hop' + i; st.slab = i; st.u = u; st.psi = a.psi + (b.psi - a.psi) * u;
      return st;
    }
  }
  onSlab(D[i], angles ? angles[i] : LINE.line.angles(tau)[i], st.pos, st.quat);
  st.phase = 'ride' + i; st.slab = i; st.psi = D[i].psi;
  return st;
}

// table line wobble before a slab is hit (k0 only: nudged by the walking clock)
export function clockPose(F) {
  // the alarm walks the clock towards +x by small hops; returns { dx (cm), hop (cm), rot (rad), ring (0..1) }
  const c = K.clock;
  if (F < c.alarm) return { dx: 0, hop: 0, rot: 0, ring: 0 };
  if (F >= RING2) {
    // 7:02, the snooze is over: it rings again and shuffles on a little
    const t = F - RING2, ring = Math.min(1, t * 8);
    const jit = ring * (0.08 * Math.sin(t * 2 * Math.PI * 17) + 0.05 * Math.sin(t * 2 * Math.PI * 23.3));
    return { dx: 2.6 + 0.9 * smooth(0, 4.0, t), hop: Math.abs(jit) * 1.5, rot: jit * 0.04, ring };
  }
  const t = F - c.alarm;
  const walk = Math.min(t, c.walkEnd - c.alarm);
  const dx = 2.6 * smooth(0, c.walkEnd - c.alarm, walk);
  const ring = F < 11.95 ? 1 : Math.max(0, 1 - (F - 11.95) * 3);
  const jit = ring * (0.08 * Math.sin(t * 2 * Math.PI * 17) + 0.05 * Math.sin(t * 2 * Math.PI * 23.3));
  return { dx, hop: Math.abs(jit) * 1.5, rot: jit * 0.04, ring };
}
