// CHAIN REACTION II — ONE SMALL PUSH: the master timeline of the kitchen and the garden (screen time F, s).
// Everything that happens at home — the alarm clock, the table line, the spoon catapult, the red rubber ball's
// flight out of the window, its bounce off the gnome into the putting cup, the rocket's rumble, the golf ball's
// return and the sugar cube's plop — is a function of F or of the world time S(F), which slows down in the
// slow-motion passages. The other places keep their own clocks (see their set modules).
import * as THREE from 'three';
import * as L from '../film2/layout.js';
import { ToppleLine, slabQuat } from '../film2/topple.js';
import { clamp, smooth, lerp, arc, arcT, roll, chain, invert, add3, sub3, norm3, len3, dot3 } from './util.js';
import { hatSamples } from './surface/gnome.js';

export const FPS = 24, DURATION = 120;
export const G = L.G;
export const CUBE = 1.5;            // sugar cube edge (cm)
export const BALL_R = 0.016;        // the red rubber ball (m)
export const GOLF_R = 0.02135;      // a golf ball (m)
const D2R = Math.PI / 180;
export { clamp, smooth, lerp };

// ── world time: slow-motion passages (speed v(F) < 1) ──
const SLOW = [
  // [F0, F1, speed, ramp]
  [6.2, 12.0, 0.35, 0.5],    // the table chain (miniature: high-speed camera)
  [12.0, 15.55, 0.10, 0.4],  // the red ball's flight across the kitchen and out of the window
  [15.55, 20.6, 0.5, 0.35],  // the garden: bounce, the gnome, the putting green
  [96.0, 96.4, 0.1, 0.12],   // the golf ball comes home: BONK on the gnome's hat…
  [97.3, 103.6, 0.13, 0.35], // …in through the window: the teaspoon, the sugar cube, plop
];
function speed(F) {
  let v = 1;
  for (const [a, b, s, r] of SLOW) { const w = smooth(a - r, a, F) * (1 - smooth(b, b + r, F)); v = Math.min(v, lerp(1, s, w)); }
  return v;
}
const ST = (() => { const dt = 1 / 240, n = Math.ceil((DURATION + 2) / dt) + 2; const a = new Float64Array(n); for (let i = 1; i < n; i++) a[i] = a[i - 1] + speed((i - 0.5) * dt) * dt; return { a, dt }; })();
export function worldTime(F) { const x = F / ST.dt; const i = Math.max(0, Math.min(ST.a.length - 2, Math.floor(x))); return ST.a[i] + (ST.a[i + 1] - ST.a[i]) * (x - i); }
export const screenTime = (S) => invert(worldTime, S, 0, DURATION + 1);

// ── the kitchen (table coordinates, cm; see layout.kitchenToWorld) — as in the second film ──
export const K = (() => {
  const clock = { x: -52, z: -22, alarm: 5.0, walkEnd: 6.25 };
  const hs = [0, 1, 2, 3, 4, 5, 6, 7].map(k => 1.2 * Math.pow(1.5, k));
  const slabs = hs.map((h, k) => {
    if (k === 6) return { h, w: 9.2, t: 2.3, kind: 'paperback' };
    if (k === 7) return { h, w: 14.4, t: 3.3, kind: 'hardcover' };
    return { h, w: h * 0.5, t: h * 0.156, kind: 'domino' };
  });
  let x = clock.x + 5.15 + slabs[0].t;
  for (let k = 0; k < slabs.length; k++) {
    const s = slabs[k];
    s.x = x; s.y = 0; s.z = clock.z; s.psi = Math.PI / 2;
    if (k < slabs.length - 1) { s.D = s.h * 0.543 + slabs[k + 1].t; s.dy = 0; x += s.D; } else { s.D = 0; s.dy = 0; }
  }
  const hc = slabs[7];
  const spoon = { x: hc.x + hc.h * Math.sin(80.5 * D2R), zPivot: -31.0, bowlL: 6.2, handleL: 8.4, pencilR: 0.42, tilt0: 0, tilt1: 0 };
  spoon.yPivot = spoon.pencilR * 2 + 0.12;
  spoon.tilt0 = Math.atan2(spoon.yPivot - 0.15, spoon.bowlL);
  spoon.tilt1 = -Math.atan2(spoon.yPivot - 0.2, spoon.handleL);
  const cup = { x: 6.0, z: 20.0, rimR: 4.45, rimY: 6.85, saucerR: 7.6 };
  const C = [7.30, 7.78, 8.30, 8.86, 9.46, 10.12, 10.92, 11.90];
  const line = new ToppleLine(slabs, C, clock.walkEnd, { first: { th0: 0.0, w0: 0.42 }, push: 1.3, landAngle: 79 * D2R });
  return { clock, slabs, line, spoon, cup, C, hit: C[7] };
})();

export function spoonTilt(F) {
  const s = K.spoon;
  if (F < K.hit) return s.tilt0;
  const u = (F - K.hit) / 0.22;
  if (u < 1) return lerp(s.tilt0, s.tilt1, 1 - Math.pow(1 - u, 2));
  const v = F - K.hit - 0.22;
  return s.tilt1 + 0.09 * Math.exp(-v * 5) * Math.sin(v * 22);
}
export function hardcoverAngle(F, base) {
  if (F < K.hit) return base;
  const u = clamp((F - K.hit) / 0.22);
  return base + (86.5 * D2R - base) * (1 - Math.pow(1 - u, 2));
}

const W = (x, y, z) => L.kitchenToWorld(x, y, z);
const Wv = (x, y, z) => new THREE.Vector3(...L.kitchenToWorld(x, y, z));

// ── the red rubber ball ──
// in the bowl of the catapult spoon (spoon frame: origin at the fulcrum, +z towards the handle), carried by the tilt
const BALL_IN_BOWL = [0, BALL_R * 100 - 0.42, -3.15];
export function ballInSpoon(F) {
  const s = K.spoon, tilt = spoonTilt(F);
  const [lx, ly, lz] = BALL_IN_BOWL, c = Math.cos(-tilt), sn = Math.sin(-tilt);
  const y = ly * c - lz * sn, z = ly * sn + lz * c;
  return W(s.x + lx, s.yPivot + y, s.zPivot + z);
}
// the garden: the putting green with its cup and flag, and the gnome's hat the ball bounces off
export const GREEN = { c: [-2.35, 5.65], r: 1.25, cup: [-2.62, 5.98], cupR: 0.054, depth: 0.32 };
// the gnome faces the putting green (and the camera there); its hat's surface, in world metres, for the bonk
export const GNOME = { pos: [-1.25, 4.3], yaw: -0.284 };
const HAT_W = (() => { const c = Math.cos(GNOME.yaw), s = Math.sin(GNOME.yaw);
  const w = (v, t) => [t * GNOME.pos[0] + v[0] * c + v[2] * s, v[1], t * GNOME.pos[1] - v[0] * s + v[2] * c];
  return hatSamples().map(h => ({ p: w(h.p, 1), n: w(h.n, 0), s: h.s })); })();
export const BALL = (() => {
  const r = BALL_R;
  const launchF = K.hit + 0.16;
  const S0 = worldTime(launchF);
  const P0 = ballInSpoon(launchF);
  // 1: over the cup and the waiting sugar cube, out of the open window, down onto the garden path
  const B1 = [-0.22, r, 1.85];
  const a1 = arc(P0, B1, 1.47);
  // 2: off the gravel, onto the gnome's hat; 3: BONK — up and off to the left, onto the green. The contact is where
  // the hat's normal is along the change of the ball's velocity (a glancing bounce): found by iterating.
  const B2 = [-2.06, r, 5.18];
  let H = [-1.22, 0.36, 4.25], a2, a3, hatN, hatS = 0;
  for (let it = 0; it < 12; it++) {
    a2 = arc(B1, H, 0.66); a3 = arc(H, B2, 0.60);
    const n = norm3(sub3(a3.vel(0), a2.vel(a2.T)));
    let best = HAT_W[0], bd = -2;
    for (const h of HAT_W) { const d = dot3(h.n, n); if (d > bd) { bd = d; best = h; } }
    hatN = best.n; hatS = best.s; H = add3(best.p, best.n, r);
  }
  // 4: a little hop on the short grass
  const B3 = [-2.42, r, 5.70];
  const a4 = arc(B2, B3, r + 0.07);
  // 5: rolls up to the lip of the cup…
  const lip = [GREEN.cup[0] + 0.045 * (B3[0] - GREEN.cup[0]) / Math.hypot(B3[0] - GREEN.cup[0], B3[2] - GREEN.cup[1]), r, GREEN.cup[1] + 0.045 * (B3[2] - GREEN.cup[1]) / Math.hypot(B3[0] - GREEN.cup[0], B3[2] - GREEN.cup[1])];
  const r5 = roll(B3, lip, 1.05, 0.9);
  // 6: …and drops in: over the edge, down into the dark
  const v5 = r5.speed(r5.T), dir = norm3(sub3(lip, B3));
  const floor = -GREEN.depth + 0.02 + r;
  const drop = { T: 0.42, at(t) { const tt = Math.max(0, t);
    // over the edge, down the cup, a small bounce off its bottom and rest
    let y = r - 0.5 * G * Math.max(0, tt - 0.02) ** 2 - 0.002 * Math.min(1, tt / 0.02);
    if (y < floor) { const tf = 0.02 + Math.sqrt(2 * (r - floor) / G), vf = G * (tf - 0.02), tb = tt - tf, vb = vf * 0.3; y = floor + Math.max(0, vb * tb - 0.5 * G * tb * tb); }
    return [lip[0] + dir[0] * v5 * Math.min(tt, 0.05) * 0.8, y, lip[2] + dir[2] * v5 * Math.min(tt, 0.05) * 0.8]; } };
  const path = chain([a1, a2, a3, a4, r5, drop]);
  const ev = (k) => S0 + path.t0[k];
  const E = { launch: S0, bounce1: ev(1), bonk: ev(2), bounce2: ev(3), bounce3: ev(4), lip: ev(5), drop: ev(5) + 0.03, gone: ev(5) + 0.42 };
  const EF = {}; for (const k in E) EF[k] = screenTime(E[k]);
  // the window: when the ball crosses the outer face of the wall
  const tWin = invert((t) => path.at(t)[2], 0, 0, a1.T);
  EF.window = screenTime(S0 + tWin);
  return { r, launchF, S0, P0, B1, H, hatN, hatS, B2, B3, lip, path, E, EF, a1, a2, a3 };
})();
const _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
// state of the red ball at screen time F (world metres)
export function ballState(F, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: true, phase: '' }) {
  if (F < BALL.launchF) { out.pos = ballInSpoon(F); out.quat.identity(); out.visible = true; out.phase = 'spoon'; return out; }
  const t = worldTime(F) - BALL.S0;
  out.pos = BALL.path.at(t);
  const q = BALL.path.seg(Math.max(0, t));
  // spin: a fast forward roll after the flick, re-spun at each bounce, rolling without slipping on the green
  let ang = 0, axis = [1, 0, 0];
  const v = q.g.vel ? q.g.vel(q.u) : [0, 0, 0];
  const hz = Math.hypot(v[0], v[2]) || 1;
  axis = q.i < 4 ? [v[2] / hz, 0, -v[0] / hz] : (() => { const d = norm3(sub3(BALL.lip, BALL.B3)); return [d[2], 0, -d[0]]; })();
  const spins = [18, 26, -22, 30, 0, 0];
  if (q.i < 4) ang = spins[q.i] * q.u + q.i * 1.7;
  else if (q.i === 4) ang = (BALL.r5d ?? 0) + Math.hypot(...sub3(BALL.path.at(BALL.path.t0[4] + q.u), BALL.B3)) / BALL.r;
  else ang = Math.hypot(...sub3(BALL.lip, BALL.B3)) / BALL.r + q.u * 20;
  _ax.set(axis[0], axis[1], axis[2]).normalize();
  out.quat.setFromAxisAngle(_ax, ang);
  out.visible = true;
  out.phase = ['flight', 'hop', 'bonk', 'hop2', 'roll', 'drop'][q.i];
  return out;
}

// ── the gnome: the bonk sets it rocking on its base (a damped rocking about the back edge, then the front) ──
export function gnomeRock(F) {
  const S = worldTime(F);
  let a = 0;
  const t = S - BALL.E.bonk;
  if (t > 0) a += 0.16 * Math.exp(-t * 2.2) * Math.sin(t * 13.0) * (1 - Math.exp(-t * 60));
  // …and again at the very end, when the golf ball comes down on it out of the sky
  const t2 = S - GOLF.E.bonk;
  if (t2 > 0) a += 0.2 * Math.exp(-t2 * 2.0) * Math.sin(t2 * 13.0) * (1 - Math.exp(-t2 * 60));
  return a;
}

// ── the Moon in the morning sky (degrees; azimuth from +z, the garden side, towards +x): seen through the window ──
export const MOON_SKY = { az: -14, el: 12.5, size: 1.5 };
export const moonDir = () => { const a = MOON_SKY.az * Math.PI / 180, e = MOON_SKY.el * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };

// ── the alarm clock: seconds after 7:00:00 (it rings at F = 5.0); it reads 7:02 when it rings again ──
export const RING2 = 108.6;
export function clockSeconds(F) {
  if (F < 30) return F - 5.0;
  return 25 + (F - 30) * (120 - 25) / (RING2 - 30);
}
export function clockPose(F) {
  const c = K.clock;
  if (F < c.alarm) return { dx: 0, hop: 0, rot: 0, ring: 0 };
  if (F >= RING2) {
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

// ── the launch, heard from the kitchen: the rocket lifts off 1.2 km away; the roar arrives 3.5 s later ──
export const LIFTOFF = 52.2;                 // screen time of T-0 (see the launch shots)
export const SOUND_DELAY = 3.5;
export function rumble(F) {
  const t = F - LIFTOFF - SOUND_DELAY;
  if (t < 0) return 0;
  // (the rocket climbs away: the roar thins out and is gone long before the golf ball comes home)
  return smooth(0, 0.9, t) * (1 - 0.65 * smooth(4.0, 12.0, t)) * (1 - smooth(14.0, 30.0, t)) * (0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
}

// ── the waiting sugar cube: in the bowl of a small teaspoon that rests across the saucer's rim ──
// The spoon lies along a chord of the saucer, its bowl on the table outside, its neck on the rim, its handle end
// in the air over the saucer. Strike the handle and the bowl flicks up: the cube flies over the rim into the tea.
export const TSP = (() => {
  const cup = K.cup, bowlL = 5.0, handleL = 7.6;
  const rimY = 1.62, saucerR = 7.55;
  const chordD = 5.2;                     // distance of the spoon's line from the cup's axis
  const phi = 1.37;                       // direction of the spoon's line (bowl → handle), radians from +x
  const u = [Math.cos(phi), 0, Math.sin(phi)];
  const n = [-u[2], 0, u[0]];             // the side of the line away from the cup (−x: the cup's left)
  // the line: points cup + n·chordD + u·s; the rim crossing on the bowl's side: s = −sqrt(R² − d²)
  const s0 = -Math.sqrt(saucerR * saucerR - chordD * chordD);
  const base = [cup.x + n[0] * chordD, 0, cup.z + n[2] * chordD];
  const pivot = [base[0] + u[0] * s0, rimY, base[2] + u[2] * s0];
  // the resting tilt: the bowl's underside touching the table (bowl down: + = handle end up)
  const tilt0 = Math.atan2(rimY - 0.55, bowlL * 0.62);
  const tilt1 = -Math.atan2(rimY + 0.25 - 0.62, handleL * 0.95);    // handle end down in the saucer's well
  return { bowlL, handleL, u, n, pivot, tilt0, tilt1, phi, yaw: Math.atan2(u[0], u[2]) };
})();
// the golf ball's way home (world metres): down out of the morning sky over the roof — glowing while it is fast,
// smoking as it slows — BONK on the gnome's hat (the red ball's bounce of the first act, the other way round), up in
// an arc through the open window, down onto the teaspoon's handle end, then off across the table to the sugar bowl
export const GOLF = (() => {
  const r = GOLF_R;
  const tip = handleEnd(TSP.tilt0);
  const hitPos = W(tip[0], tip[1] + r * 100 + 0.2, tip[2]);
  const S_hit = worldTime(98.358);                  // the ending (flick, cube, plop) is timed from this moment
  const T_r = 0.85;                                 // the ricochet: hat → window → handle
  const S_bonk = S_hit - T_r;
  const az = 172 * D2R, el = 60 * D2R;              // where it comes from: steeply, over the ridge, from behind the house
  const src = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const V_END = 28, V_HI = 330, KD = 0.5, T_SLOW = 0.75, T0 = 3.0;
  const v_in = src.map((x) => -x * V_END);
  // the contact on the hat: where its normal lies along the change of velocity (iterated), the ball touching it
  let H = [-1.258, 0.442, 4.371], a1 = null, hatN = null;
  for (let it = 0; it < 20; it++) {
    a1 = arcT(H, hitPos, T_r);
    const n = norm3(sub3(a1.vel(0), v_in));
    let best = HAT_W[0], bd = -2;
    for (const h of HAT_W) { const d = dot3(h.n, n); if (d > bd) { bd = d; best = h; } }
    hatN = best.n; H = add3(best.p, best.n, r);
  }
  // the fall: along a straight line, slowing from ~350 m/s to 28 m/s, which it keeps for the last three quarters of
  // a second (tau: seconds before the bonk); the hat takes most of that out of it
  const speedAt = (tau) => V_END + V_HI * (1 - Math.exp(-Math.max(0, tau - T_SLOW) / KD));
  const dBack = (tau) => { const t = Math.max(0, tau), u = Math.max(0, t - T_SLOW); return V_END * t + V_HI * (u - KD * (1 - Math.exp(-u / KD))); };
  const a0 = { T: T0, at(t) { const d = dBack(T0 - t); return [H[0] + src[0] * d, H[1] + src[1] * d, H[2] + src[2] * d]; } };
  // off the handle: a dull bounce up and on across the table, then rolling to a stop by the sugar bowl
  const land = W(-12.0, r * 100, 12.5);
  const a2 = arc(hitPos, land, hitPos[1] + 0.035);
  const rest = W(-19.5, r * 100, 9.0);
  const r3 = roll(land, rest, 0.55, 1.6);
  const path = chain([a0, a1, a2, r3]);
  const S0 = S_bonk - T0;
  let tWin = 0; { let lo = 0, hi = T_r; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (a1.at(m)[2] > 0) lo = m; else hi = m; } tWin = lo; }
  const E = { start: S0, bonk: S_bonk, window: S_bonk + tWin, hit: S_hit, land: S_hit + a2.T, rest: S_hit + a2.T + r3.T };
  const EF = {}; for (const k in E) EF[k] = screenTime(E[k]);
  return { r, hitPos, H, hatN, src, path, speedAt, T0, S0, T_r, E, EF, a0, a1, a2, r3, land, rest, entry: a1.at(tWin) };
})();
// the teaspoon's handle end (table cm) at tilt
function handleEnd(tilt) {
  const p = TSP.pivot, u = TSP.u, L = TSP.handleL;
  return [p[0] + u[0] * L * Math.cos(tilt), p[1] + L * Math.sin(tilt) + 0.3, p[2] + u[2] * L * Math.cos(tilt)];
}
export function tspTilt(F) {
  const tH = GOLF.EF.hit;
  if (F < tH) {
    // trembling with the launch rumble (a few hundredths of a degree is enough to see on the cube)
    const rb = rumble(F);
    return TSP.tilt0 + rb * 0.012 * Math.sin(F * 97) * Math.sin(F * 31.7);
  }
  const t = worldTime(F) - GOLF.E.hit;
  const T = 0.018;                       // the flick: under two hundredths of a second
  if (t < T) { const u = t / T; return lerp(TSP.tilt0, TSP.tilt1, u * u * (3 - 2 * u)); }
  const v = t - T;
  return TSP.tilt1 + 0.05 * Math.exp(-v * 9) * Math.sin(v * 60);
}
export function golfState(F, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: false, heat: 0 }) {
  const t = worldTime(F) - GOLF.S0;
  out.visible = t >= 0;
  if (!out.visible) return out;
  out.pos = GOLF.path.at(t);
  const q = GOLF.path.seg(t), t2 = GOLF.path.t0[2], t3 = GOLF.path.t0[3];
  let ang;
  _ax.set(0.3, 0.2, 0.93).normalize();
  if (q.i <= 1) ang = t * 30;
  else if (q.i === 2) ang = t2 * 30 + q.u * 22;
  else {
    _ax.set(-(GOLF.rest[2] - GOLF.land[2]), 0, GOLF.rest[0] - GOLF.land[0]).normalize().negate();
    ang = t2 * 30 + GOLF.a2.T * 22 + Math.hypot(...sub3(q.g.at(q.u), GOLF.land)) / GOLF.r;
  }
  out.quat.setFromAxisAngle(_ax, ang);
  // how hot it still is from the way down: white-hot while it is fast, then an ember that cools over the hat, the
  // garden and the window (a glowing point is what the eye can follow against the white house)
  const ember = 0.22 * (q.i === 0 ? 1 : Math.exp(-(t - GOLF.path.t0[1]) / 0.45));
  out.heat = q.i === 0 ? Math.max(ember, smooth(60, 240, GOLF.speedAt(GOLF.T0 - t))) : ember;
  return out;
}
// the golf ball's trail for the meteor ribbon (film 2's): a hot wake high up, a thin white smoke line lower down that
// stays in the air behind it — down to the hat, back up and in through the window
export function golfTrail(F) {
  const S = worldTime(F), now = S - GOLF.S0;
  if (now < 0) return null;
  const sp = (tt) => (tt < GOLF.T0 ? GOLF.speedAt(GOLF.T0 - tt) : 7);
  const heat = smooth(60, 240, sp(now));
  return {
    at: (tt) => GOLF.path.at(Math.max(0, tt)), now, tHead: now, tEnd: 1e9, flareT: -10, len: Math.min(now, 4.0),
    width: (a, tt) => { const v = sp(tt); return 0.0035 + 0.0012 * v + Math.pow(Math.max(0, a), 0.7) * (v > 60 ? 0.6 : 0.03); },
    drift: [0.12, 0.18, -0.05], hot: heat, smoke: 1, head: heat * 1.2, sparks: 0,
  };
}
// the sugar cube (table cm in the kitchen group): in the bowl; flicked up over the rim; plop into the tea; sinks
const CUBE_IN_TSP = [0, CUBE * 0.5 - 0.05, -TSP.bowlL * 0.52];
function cubeInTsp(tilt) {
  const p = TSP.pivot, u = TSP.u;
  const [lx, ly, lz] = CUBE_IN_TSP;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  // spoon frame: +z along u (towards the handle), y up; tilt raises the handle end
  const along = lz * c - ly * s, up = lz * s + ly * c;
  return [p[0] + u[0] * along + TSP.n[0] * lx, p[1] + up, p[2] + u[2] * along + TSP.n[2] * lx];
}
export const PLOPC = (() => {
  const cup = K.cup;
  const launchS = GOLF.E.hit + 0.012;
  const p0 = cubeInTsp(lerp(TSP.tilt0, TSP.tilt1, 0.45));
  // into the tea, a little off-centre (table cm); the tea surface is 1.15 below the rim
  const teaY = cup.rimY - 1.15;
  const pIn = [cup.x - 1.0, teaY + CUBE * 0.35, cup.z - 0.6];
  const apex = 17.5;
  const g = G * 100;
  const vy = Math.sqrt(2 * g * (apex - p0[1])), t1 = vy / g, t2 = Math.sqrt(2 * (apex - pIn[1]) / g), T = t1 + t2;
  const v = [(pIn[0] - p0[0]) / T, vy, (pIn[2] - p0[2]) / T];
  const S_plop = launchS + T;
  return { launchS, p0, pIn, T, v, g, S_plop, F_plop: screenTime(S_plop), F_launch: screenTime(launchS), teaY };
})();
const _q1 = new THREE.Quaternion();
export function cubeEnd(F, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: true }) {
  const P = PLOPC, S = worldTime(F);
  const baseQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), TSP.yaw + 0.3);
  if (S < P.launchS) {
    const tilt = tspTilt(F);
    out.pos = cubeInTsp(tilt);
    out.quat.copy(baseQ).multiply(_q1.setFromAxisAngle(_ax.set(-TSP.u[2], 0, TSP.u[0]).normalize().applyQuaternion(baseQ.clone().invert()), tilt));
    out.visible = true;
    return out;
  }
  if (S < P.S_plop) {
    const t = S - P.launchS;
    out.pos = [P.p0[0] + P.v[0] * t, P.p0[1] + P.v[1] * t - 0.5 * P.g * t * t, P.p0[2] + P.v[2] * t];
    out.quat.copy(baseQ).multiply(_q1.setFromAxisAngle(_ax.set(0.8, 0.25, 0.55).normalize(), t * 24));
    out.visible = true;
    return out;
  }
  const t = S - P.S_plop;
  out.pos = [P.pIn[0], P.pIn[1] - 3.2 * (1 - Math.exp(-t * 6)), P.pIn[2]];
  out.quat.copy(baseQ).multiply(_q1.setFromAxisAngle(_ax.set(0.8, 0.25, 0.55).normalize(), P.T * 24 + 0.5 * (1 - Math.exp(-t * 5))));
  out.visible = t < 0.5;
  return out;
}
// where the cube enters the tea, in the tea disc's own frame (the disc is rotated −90° about x inside the cup group,
// which is turned 0.5 rad about y): { F, x, y }
export const PLOP = (() => {
  const c = K.cup, dx = PLOPC.pIn[0] - c.x, dz = PLOPC.pIn[2] - c.z, a = -0.5;
  const lx = dx * Math.cos(a) + dz * Math.sin(a), lz = -dx * Math.sin(a) + dz * Math.cos(a);
  return { F: PLOPC.F_plop, S: PLOPC.S_plop, x: lx, y: -lz };
})();
