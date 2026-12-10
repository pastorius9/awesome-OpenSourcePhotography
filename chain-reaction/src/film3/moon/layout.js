// The Moon (third film; site metres: x east, y up, z away from the Earth — the Earth hangs 3° above the horizon
// towards −z, the sun 9° up in the east, a little behind us when we face the Earth). TEASPOON-1's ship comes down
// on its engines; a hatch in its skirt pops a golf ball out; it floats down, bounces, and rolls into a line of moon
// slates that grow as they go (the second film's dominoes, again); the last and biggest drops onto a plank that
// flings a hammer and a feather; side by side they rise, hang and fall — and land together on a trigger plate;
// the plate trips a sprung golf club, which drives a second ball off its tee, towards the Earth.
// Everything moves under lunar gravity, in real time (screen time F).
import * as THREE from 'three';
import { ToppleLine, slabQuat, slabPoint } from '../../film2/topple.js';
import { clamp, lerp, smooth, invert, add3, sub3, norm3, len3, dot3, cross3, scale3 } from '../util.js';
import { groundY } from './ground.js';

export const GM = 1.62;
export const GOLF_R = 0.02135;
const g3 = [0, -GM, 0];

// ── the ship's descent and touchdown ──
export const SHIP = { x: 0, z: 0, footH: 1.05 };            // the bells' lips 1.05 m above the ground when landed
export const DESC = { F0: 63.4, F_TD: 70.2, H0: 260, F_CUT: 70.55 };
// height of the landing feet above the ground (m); speed (m/s, +up)
export function shipH(F) {
  if (F >= DESC.F_TD) return 0;
  const T = DESC.F_TD - DESC.F0, u = clamp((F - DESC.F0) / T, -2, 1), w = 1 - u;
  return DESC.H0 * w * w * w + 1.4 * w;
}
export const shipV = (F) => (shipH(F + 0.01) - shipH(F - 0.01)) / 0.02;
// the legs' shock absorbers: a little give at touchdown, then rest
export function legGive(F) { const t = F - DESC.F_TD; return t < 0 ? 0 : 0.09 * Math.sin(Math.min(t, 0.5) / 0.5 * Math.PI) * Math.exp(-t * 2); }
// engine thrust (0 … 1): on through the descent, throttled up near the ground, cut just after touchdown
export function shipThrust(F) { return F < DESC.F0 - 2 ? 0.8 : (F < DESC.F_CUT ? 0.75 + 0.25 * smooth(DESC.F_TD - 4, DESC.F_TD - 1, F) : Math.max(0, 1 - (F - DESC.F_CUT) / 0.15)); }

// ── the hatch and the first ball ──
// the hatch faces south-east (site azimuth −45°: x east, z away from the Earth), on the sunlit side of the hull
export const HATCH = { y: 4.15, r: 3.02, w: 0.46, h: 0.42, az: -Math.PI / 4, F_open: 75.0, T_open: 0.5, F_pop: 75.75 };
export const HATCH_N = [Math.cos(HATCH.az), 0, Math.sin(HATCH.az)];
export const hatchOpen = (F) => smooth(HATCH.F_open, HATCH.F_open + HATCH.T_open, F);
// the ball pops out along the hatch's normal with a little spring
const POP_V = [HATCH_N[0] * 1.42 + HATCH_N[2] * 0.07, 0.9, HATCH_N[2] * 1.42 - HATCH_N[0] * 0.07];
const E_N = 0.36, E_T = 0.74, ROLL_DEC = 0.42;

// the first ball's path: flight, bounces, roll (a list of segments with absolute start times)
export const BALL1 = (() => {
  const segs = [];
  const r0 = HATCH.r + GOLF_R + 0.02;
  let t = HATCH.F_pop, p = [SHIP.x + HATCH_N[0] * r0, HATCH.y + GOLF_R, SHIP.z + HATCH_N[2] * r0], v = POP_V.slice();
  const events = [];
  for (let b = 0; b < 6; b++) {
    // flight until the ball's centre is GOLF_R above the ground
    const p0 = p.slice(), v0 = v.slice(), t0 = t;
    const at = (tt) => [p0[0] + v0[0] * tt, p0[1] + v0[1] * tt - 0.5 * GM * tt * tt, p0[2] + v0[2] * tt];
    const hAt = (tt) => { const q = at(tt); return q[1] - groundY(q[0], q[2]) - GOLF_R; };
    let lo = 0.02, hi = 0.02; while (hAt(hi) > 0) hi += 0.02;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (hAt(m) > 0) lo = m; else hi = m; }
    const T = (lo + hi) / 2;
    segs.push({ kind: 'fly', t0, T, p0, v0, at });
    p = at(T); v = [v0[0], v0[1] - GM * T, v0[2]]; t = t0 + T;
    events.push({ kind: 'land', F: t, p: p.slice(), vy: v[1], vh: Math.hypot(v[0], v[2]) });
    const vy = -v[1] * E_N;
    v = [v[0] * E_T, vy, v[2] * E_T];
    if (vy < 0.35) break;
  }
  // roll: on along the ground, slowing, into the first slate
  const vh = Math.hypot(v[0], v[2]), dir = [v[0] / vh, 0, v[2] / vh];
  return { segs, events, rollFrom: { F: t, p: p.slice(), v: vh, dir } };
})();

// ── the slates: twelve flat moon rocks standing on edge in a curve, growing as they go (×1.13 each) ──
export const NS = 12;
const H0 = 0.16, HR = Math.pow(0.62 / 0.16, 1 / (NS - 1));
const RF = BALL1.rollFrom;
const V_HIT = 0.38;                                          // the ball meets the first slate at this speed
const S_ROLL = (RF.v * RF.v - V_HIT * V_HIT) / (2 * ROLL_DEC);
export const F_HIT1 = RF.F + (RF.v - V_HIT) / ROLL_DEC;
// the line: starts where the roll ends, heading on along the roll, curving towards +x (radius 4 m)
export const SLATES = (() => {
  const out = [];
  const h0 = RF.dir;                                         // horizontal heading of the roll
  let psi = Math.atan2(h0[0], h0[2]);                         // heading from +z towards +x
  // the first pivot: the front face of slate 0 a ball's radius beyond the roll's end
  let x = RF.p[0] + h0[0] * (S_ROLL + GOLF_R * 0.6), z = RF.p[2] + h0[2] * (S_ROLL + GOLF_R * 0.6);
  const Rc = 4.0;
  for (let i = 0; i < NS; i++) {
    const h = H0 * Math.pow(HR, i), t = 0.17 * h, w = 0.62 * h;
    // the pivot is the front-bottom edge: the slate occupies [−t, 0] behind it along the heading; place the slate's
    // rear face where we stand (x, z), so the pivot is t ahead
    const px = x + Math.sin(psi) * t, pz = z + Math.cos(psi) * t;
    out.push({ i, h, t, w, psi, px, pz, py: groundY(px, pz) });
    // on to the next slate's rear face (the gap: 0.6 h), the heading turning as we go (towards −x: west)
    x = px + Math.sin(psi) * (0.6 * h); z = pz + Math.cos(psi) * (0.6 * h);
    psi += 0.6 * h / Rc;
  }
  // pivot-to-pivot offsets for the toppler
  for (let i = 0; i < NS; i++) {
    const a = out[i], b = out[i + 1];
    if (b) { a.D = Math.hypot(b.px - a.px, b.pz - a.pz); a.dy = b.py - a.py; }
    else { a.D = 0.5; a.dy = 0; }
  }
  return out;
})();

// ── the see-saw: a plank on a rock, its near end raised where the last slate falls ──
export const PLANK = (() => {
  const L = 1.5, hF = 0.17, alpha = Math.asin(hF / (L / 2)), th = 0.03, w = 0.16;
  const s = SLATES[NS - 1];
  const hd = [Math.sin(s.psi), 0, Math.cos(s.psi)];         // the last slate's fall direction
  // the near end must sit where the slate's top meets it: at height hN = 2 hF − (thickness) … (near end up)
  const hN = 2 * hF + th * 0.5;
  const landAngle = Math.acos(Math.min(0.99, hN / s.h));
  const dN = s.h * Math.sin(landAngle);                    // ahead of the slate's pivot
  // the plank runs on along the fall direction: near end, fulcrum, far end
  const near = [s.px + hd[0] * dN, 0, s.pz + hd[2] * dN];
  const fx = near[0] + hd[0] * (L / 2) * Math.cos(alpha), fz = near[2] + hd[2] * (L / 2) * Math.cos(alpha);
  const fulcrum = [fx, groundY(fx, fz) + hF, fz];
  return { L, hF, alpha, th, w, dir: hd, near, fulcrum, landAngle, hN };
})();

export const LINE = new ToppleLine(SLATES.map(s => ({ h: s.h, t: s.t, w: s.w, D: s.D, dy: s.dy })), null, F_HIT1,
  { first: { th0: 0.0, w0: 0.42 }, push: 1.05, landAngle: PLANK.landAngle, g: GM });
export const F_PLANK = LINE.C[NS - 1];                       // the big slate meets the plank's near end
// the plank's tilt φ (near end up +α → down −α), driven by the falling slate: accelerating, then the far end flings
const T_PL = 0.3;
export function plankTilt(F) {
  const a = PLANK.alpha;
  if (F < F_PLANK) return a;
  const u = Math.min(1, (F - F_PLANK) / T_PL);
  if (u < 1) return a - 2 * a * u * u;
  // after: rests with its near end down (a small rebound)
  const t = F - F_PLANK - T_PL;
  return -a + 0.05 * a * Math.exp(-t * 6) * Math.abs(Math.sin(t * 14));
}
export const F_FLING = F_PLANK + T_PL;
// a point on the plank (s along it from the fulcrum, + towards the far end; y up on its top face) at tilt φ
export function plankPoint(s, y, phi) {
  const d = PLANK.dir, c = Math.cos(phi), sn = Math.sin(phi);
  // the far end is down when φ > 0
  const along = s * c - y * sn * -1, up = -s * sn + y * c;
  return [PLANK.fulcrum[0] + d[0] * along, PLANK.fulcrum[1] + up, PLANK.fulcrum[2] + d[2] * along];
}
// the big slate after it meets the plank: slaved to the plank's near end, leaning on it
export function lastSlateAngle(F, free) {
  if (F < F_PLANK) return free;
  const s = SLATES[NS - 1];
  const e = plankPoint(-PLANK.L / 2, PLANK.th, plankTilt(F));
  const hy = Math.max(0.02, e[1] - s.py);
  return Math.acos(Math.min(1, hy / s.h));
}

// ── the hammer and the feather: side by side on the far end; flung up together; they land together ──
export const PLATE = (() => {
  // the trigger plate: a board on springs, off to the side of the plank's far end (left of the fall direction)
  const d = PLANK.dir, side = [d[2], 0, -d[0]];
  const far = plankPoint(PLANK.L / 2 - 0.12, PLANK.th, -PLANK.alpha);
  const c = [far[0] + side[0] * 0.55 + d[0] * 0.25, 0, far[2] + side[2] * 0.55 + d[2] * 0.25];
  c[1] = groundY(c[0], c[2]) + 0.075;
  return { c, w: 0.42, d: 0.3, side, dir: d, travel: 0.03 };
})();
// how high the hammer's and the feather's origins sit above what they lie on
export const REST = { hammer: 0.016, feather: 0.005 };
// launch: the far end's speed, a nudge to the side towards the plate
export const FLIGHT = (() => {
  const v0y = 2.2;
  const tUp = v0y / GM;
  // starting points: on the far end at the fling (hammer nearer the end, the feather beside it)
  const d = PLANK.dir, side = PLATE.side;
  const pH = add3(plankPoint(PLANK.L / 2 - 0.16, PLANK.th + REST.hammer, -PLANK.alpha), side, -0.05);
  const pF = add3(plankPoint(PLANK.L / 2 - 0.16, PLANK.th + REST.feather, -PLANK.alpha), side, 0.07);
  // both must come down on the plate, at the same instant: land heights (the plate's top) and the times
  const yL = PLATE.c[1] + 0.007;
  const T = (v0y + Math.sqrt(v0y * v0y + 2 * GM * (pH[1] - yL - REST.hammer))) / GM;
  const targH = add3(PLATE.c, side, -0.07), targF = add3(PLATE.c, side, 0.07);
  const vH = [(targH[0] - pH[0]) / T, v0y, (targH[2] - pH[2]) / T];
  const vF = [(targF[0] - pF[0]) / T, v0y + (yL + REST.feather - pF[1] - (yL + REST.hammer - pH[1])) / T, (targF[2] - pF[2]) / T];
  return { pH, pF, vH, vF, T, F_land: F_FLING + T, tUp };
})();
// positions and spins of the hammer and the feather (resting on the plank before the fling, on the plate after)
export function flyer(which, F) {
  const S = FLIGHT, p0 = which === 'hammer' ? S.pH : S.pF, v = which === 'hammer' ? S.vH : S.vF;
  if (F < F_PLANK) return { pos: p0.slice(), spin: 0, phase: 'rest' };
  if (F < F_FLING) {
    // riding the far end up
    const s = PLANK.L / 2 - 0.16, y = PLANK.th + REST[which];
    const q = add3(plankPoint(s, y, plankTilt(F)), PLATE.side, which === 'hammer' ? -0.05 : 0.07);
    return { pos: q, spin: 0, phase: 'ride' };
  }
  const t = Math.min(F - F_FLING, S.T);
  const pos = [p0[0] + v[0] * t, p0[1] + v[1] * t - 0.5 * GM * t * t, p0[2] + v[2] * t];
  const spin = -2 * Math.PI * t / S.T;                        // one whole turn about the long axis in flight
  if (F - F_FLING > S.T) { pos[1] -= Math.min(PLATE.travel, (F - S.F_land) * 0.3); return { pos, spin, phase: 'landed' }; }
  return { pos, spin, phase: 'fly' };
}
// the plate pressed down by the landing, the latch let go
export const plateDown = (F) => smooth(FLIGHT.F_land, FLIGHT.F_land + 0.1, F) * PLATE.travel;
export const F_RELEASE = FLIGHT.F_land + 0.12;

// ── the club: a driver hanging from a tripod, cocked back on a bungee; released, it whips down through the tee ──
export const TEE = (() => {
  // the tee stands on beyond the plate, along the line towards the Earth (−z)
  const x = PLATE.c[0] + 0.35, z = PLATE.c[2] - 1.15;
  const y = groundY(x, z);
  return { p: [x, y, z], ball: [x, y + 0.012 + GOLF_R, z] };
})();
export const CLUB = (() => {
  const L = 1.02;                                            // pivot to the face's centre
  // the face's centre is 3 cm out from the shaft (towards +x, the toe), a little below the ball's centre; the sole
  // just clears the ground
  const pivot = [TEE.ball[0] - 0.03, TEE.ball[1] + L + 0.001, TEE.ball[2]];
  const cocked = 1.95;                                       // rad back from hanging (past horizontal)
  const T_SW = 0.24;                                         // the whip down to the ball
  const w = 2 * cocked / T_SW;                               // angular speed at the bottom (rad/s)
  const A = 2.3, tStop = 2 * A / w;                          // follow-through: up and over, stopped by the bungee
  return { L, pivot, cocked, T_SW, w, A, tStop, F_hit: F_RELEASE + T_SW * Math.sqrt(1 - 0.045 / cocked) };
})();
// the club's angle from hanging straight down (positive: back, towards +z)
export function clubAngle(F) {
  const C = CLUB;
  if (F < F_RELEASE) return C.cocked;
  const t = F - F_RELEASE;
  if (t < C.T_SW) { const u = t / C.T_SW; return C.cocked * (1 - u * u); }
  // follow-through: decelerating to a stop at −A (the stretched bungee), then swinging back and forth, dying away
  const t2 = t - C.T_SW;
  if (t2 < C.tStop) { const v = 1 - t2 / C.tStop; return -C.A * (1 - v * v); }
  const t3 = t2 - C.tStop, om = 1.46, k = 0.55;
  return -C.A * Math.exp(-k * t3) * (Math.cos(om * t3) + k / om * Math.sin(om * t3));
}
// the tee: knocked out by the club's sole, it spins away a little ahead (site metres; angle about x)
export function teeState(F) {
  const t = F - CLUB.F_hit;
  if (t < 0) return { pos: TEE.p.slice(), ang: 0 };
  const v = [0.08, 0.55, -1.1], T = 2 * v[1] / GM;
  const tt = Math.min(t, T);
  const pos = [TEE.p[0] + v[0] * tt, TEE.p[1] + v[1] * tt - 0.5 * GM * tt * tt, TEE.p[2] + v[2] * tt];
  if (t > T) { const r = Math.min(t - T, 0.6); pos[2] += v[2] * 0.25 * r * (1 - r / 1.2); }
  return { pos, ang: -9 * tt - (t > T ? 1.5 : 0), lying: t > T };
}
// the second ball: on the tee, then away towards the Earth (a straight, rising line — it is going home)
export const DRIVE = (() => {
  // aimed at the Earth's night side (its left part, as we see it: the sun is to the right), 3° up
  const el = 3.0 * Math.PI / 180, az = -0.32 * Math.PI / 180;
  return { dir: [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)], v: 62 };
})();
export function ball2(F) {
  if (F < CLUB.F_hit) return { pos: TEE.ball.slice(), phase: 'tee' };
  const t = F - CLUB.F_hit, s = DRIVE.v * t + 0.02 * t * t * DRIVE.v;
  return { pos: add3(TEE.ball, DRIVE.dir, s), phase: 'away' };
}

// ── dust: puffs where things meet the ground (each flies on clean parabolas) ──
export const DUST = (() => {
  const ev = [];
  for (const e of BALL1.events) ev.push({ F: e.F, p: [e.p[0], e.p[1] - GOLF_R, e.p[2]], n: Math.round(60 + 140 * Math.min(1, -e.vy / 4)), sp: 0.25 + 0.5 * Math.min(1, -e.vy / 4), size: 0.004 });
  return ev;
})();

export const EV = {};

// ── the first ball, all the way: in the hatch, pushed out, flying, bouncing, rolling into the first slate ──
const S_TOT = S_ROLL;
export function ball1State(F) {
  const n = HATCH_N;
  if (F < HATCH.F_pop) {
    // on the tray inside the opening; the plunger pushes it out over the last 0.08 s
    const k = smooth(HATCH.F_pop - 0.08, HATCH.F_pop, F);
    const rr = lerp(2.96, HATCH.r + GOLF_R + 0.02, k);
    return { pos: [SHIP.x + n[0] * rr, HATCH.y + GOLF_R, SHIP.z + n[2] * rr], spin: 0, axis: [0, 0, 1], phase: 'hatch' };
  }
  for (const s of BALL1.segs) if (F < s.t0 + s.T) {
    const t = F - s.t0;
    return { pos: s.at(t), spin: 2.2 * (F - HATCH.F_pop), axis: norm3([0.3, 0.2, 0.93]), phase: 'fly' };
  }
  const R0 = BALL1.rollFrom, t = Math.min(F, F_HIT1) - R0.F;
  let s = R0.v * t - 0.5 * ROLL_DEC * t * t;
  if (F > F_HIT1) s = S_TOT - 0.012 * (1 - Math.exp(-(F - F_HIT1) * 7));          // a little rebound off the slate
  const x = R0.p[0] + R0.dir[0] * s, z = R0.p[2] + R0.dir[2] * s;
  const flySpin = 2.2 * (R0.F - HATCH.F_pop);
  return { pos: [x, groundY(x, z) + GOLF_R, z], spin: s / GOLF_R, spin0: flySpin, axis: [R0.dir[2], 0, -R0.dir[0]], phase: 'roll', s };
}
// the marks it leaves: dents at its landings; the groove of its roll (start, end, F)
export const MARKS = BALL1.events.map((e) => ({ x: e.p[0], z: e.p[2], r: 0.022, F: e.F }));
export const ROLL_MARK = { a: [BALL1.rollFrom.p[0], BALL1.rollFrom.p[2]], b: [BALL1.rollFrom.p[0] + BALL1.rollFrom.dir[0] * S_TOT, BALL1.rollFrom.p[2] + BALL1.rollFrom.dir[2] * S_TOT], F: BALL1.rollFrom.F };

// the dust events (bursts)
export const DUST_EV = (() => {
  const ev = [];
  for (const e of BALL1.events) { const k = Math.min(1, -e.vy / 3); ev.push({ F: e.F, p: [e.p[0], e.p[1] - GOLF_R + 0.002, e.p[2]], sp: 0.2 + 0.5 * k, size: 0.0011, n: 0.3 + 0.55 * k, el: [0.5, 0.78], drift: [e.vh * 0.15 * BALL1.rollFrom.dir[0], e.vh * 0.15 * BALL1.rollFrom.dir[2]] }); }
  // the slates' feet as each one goes
  for (let i = 0; i < NS; i++) { const s = SLATES[i], F = i === 0 ? F_HIT1 : LINE.C[i - 1]; ev.push({ F: F + 0.05, p: [s.px, s.py + 0.002, s.pz], sp: 0.18 + 0.02 * i, size: 0.0012 + 0.0002 * i, n: 0.25 + 0.04 * i, el: [0.3, 1.0] }); }
  // the plank's near end slapping down
  { const p = plankPoint(-PLANK.L / 2, 0, -PLANK.alpha); ev.push({ F: F_FLING, p: [p[0], groundY(p[0], p[2]) + 0.002, p[2]], sp: 0.6, size: 0.0018, n: 1, el: [0.25, 0.9] }); }
  // the club's sole brushing the tee's ground
  ev.push({ F: CLUB.F_hit, p: [TEE.p[0], TEE.p[1] + 0.002, TEE.p[2]], sp: 0.5, size: 0.0012, n: 0.6, el: [0.3, 0.9], drift: [0, -0.4] });
  return ev;
})();
