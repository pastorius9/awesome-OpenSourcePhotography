// The bowling alley (metres; y up; origin at the centre of lane 7's foul line; the lane runs towards −z). The broken
// ball return fires the red ball along its chrome track; it flies off the bent end, lands on the lane with a THUD,
// hooks into the 1-3 pocket — strike — and drops into the pit. The ball's way down the lane is analytic; from just
// before the pins the physics bake (sim/bowl.mjs → bake/bowl.json) takes over the ball and the ten pins.
// Shared by the set, the shots and the bake.
import { clamp, lerp, smooth, invert, norm3, sub3, add3, len3 } from '../util.js';

export const G = 9.81;
export const IN = 0.0254;
export const LANE = {
  w: 41.5 * IN,                 // 1.054 m between the gutters
  pitch: 1.75,                  // lane centre to lane centre
  gutterW: 0.235, gutterD: 0.085,
  len: 19.156,                  // foul line to the end of the pin deck
  head: -18.288,                // the head pin (60 ft)
  deck0: -17.42,                // the pin deck begins (maple, lighter)
  pitY: -0.32, pitZ: -20.05,    // the pit floor and the back cushion
  approach: 4.9,                // approach length behind the foul line
  maskZ: -17.62, maskY0: 0.74, maskY1: 1.72,
  number: 7,
};
export const half = LANE.w / 2;
export const BALL_R = 0.1085;
export const BALL_M = 7.0;
export const PIN_M = 1.53;
// the ten pins (number, x, z): rows 10.39 in apart, 12 in between centres
export const PINS = (() => {
  const dz = 12 * Math.cos(Math.PI / 6) * IN, dx = 6 * IN, z1 = LANE.head;
  const rows = [[1], [2, 3], [4, 5, 6], [7, 8, 9, 10]];
  const out = [];
  rows.forEach((row, r) => row.forEach((n, k) => out.push({ n, x: (k - (row.length - 1) / 2) * 2 * dx, z: z1 - r * dz })));
  return out;
})();
// pin profile [radius, height] (USBC dimensions, inches → m): 15 in tall, 4.766 in at the belly, 1.797 at the neck
export const PIN_PROFILE = [
  [0.0, 0], [1.015, 0], [1.22, 0.06], [1.42, 0.375], [1.81, 1.25], [2.13, 2.25], [2.32, 3.375], [2.383, 4.5], [2.32, 5.6], [2.12, 6.6],
  [1.78, 7.6], [1.36, 8.6], [1.03, 9.4], [0.899, 10.0], [0.93, 10.6], [1.06, 11.4], [1.2, 12.3], [1.273, 13.2], [1.24, 13.9], [1.08, 14.45],
  [0.75, 14.82], [0.35, 14.98], [0.0, 15.0],
].map(([r, h]) => [r * IN, h * IN]);
export const PIN_H = 15 * IN;

// ── the ball return (on the right of lane 7, between it and lane 8) and its chrome track ──
export const RETURN = {
  x: LANE.pitch / 2, hoodZ0: 3.40, hoodZ1: 4.42, hoodW: 0.56, hoodH: 0.84, skirt: 0.12, mouthR: 0.14,
  // the track: two rails (centre line), from the hood to its bent, broken end above the approach of lane 7
  p0: [LANE.pitch / 2, 0.42, 3.42], p1: [0.30, 0.40, 1.75], p2: [0.30, 0.37, 0.42],
  railGap: 0.118,
};
// the hood: a unit upper hemisphere (sx, sy, sz) mapped to a long streamlined dome, lower at its nose (−z)
export function hoodMap(sx, sy, sz) {
  const R = RETURN, L = R.hoodZ1 - R.hoodZ0, Hd = R.hoodH - R.skirt;
  const k = Math.pow(Math.abs(sx) ** 3 + Math.abs(sz) ** 3, 1 / 3) / (Math.hypot(sx, sz) || 1);
  const q = 1 / Math.max(k, 0.6);
  const taper = 0.8 + 0.2 * smooth(-1, 0.4, sz);
  return [sx * q * R.hoodW / 2, R.skirt + sy * Hd * taper, (R.hoodZ0 + R.hoodZ1) / 2 + sz * q * L / 2];
}
// where the front meridian of the hood is at height y (its z and its outward normal in the y-z plane)
export function hoodFront(y) {
  let a = 0, b = Math.PI / 2;
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; const p = hoodMap(0, Math.cos(m), -Math.sin(m)); if (p[1] > y) a = m; else b = m; }
  const th = (a + b) / 2, p = hoodMap(0, Math.cos(th), -Math.sin(th)), e = 1e-4;
  const p1 = hoodMap(0, Math.cos(th + e), -Math.sin(th + e));
  const t = norm3(sub3(p1, p)), n = norm3([0, -t[2], t[1]]);
  return { z: p[2], n: n[2] < 0 ? n : n.map(v => -v) };
}
// ball centre height above the rails' line when it rides between them
export const RIDE = Math.sqrt(BALL_R * BALL_R - (RETURN.railGap / 2) ** 2);
// the mouth: centred on the ball as it rides the rails' start
RETURN.exitY = RETURN.p0[1] + RIDE;
RETURN.mouth = hoodFront(RETURN.exitY);
RETURN.mouthZ = RETURN.mouth.z;
const bez = (a, b, c, t) => a.map((_, k) => (1 - t) * (1 - t) * a[k] + 2 * (1 - t) * t * b[k] + t * t * c[k]);
const bezD = (a, b, c, t) => a.map((_, k) => 2 * (1 - t) * (b[k] - a[k]) + 2 * t * (c[k] - b[k]));
// the broken end: over its last 7 % the rails bend up (a little ski jump) and twist
export const CURL = { t0: 0.93, rise: 0.0185, twist: 0.006 };
export const curlAt = (t) => { const c = Math.max(0, (t - CURL.t0) / (1 - CURL.t0)); return c * c; };
export const trackAt = (t) => bez(RETURN.p0, RETURN.p1, RETURN.p2, t);
export const trackTan = (t) => norm3(bezD(RETURN.p0, RETURN.p1, RETURN.p2, t));
// arc length table of the track
const TRK = (() => { const n = 400, s = [0]; let p = trackAt(0); for (let i = 1; i <= n; i++) { const q = trackAt(i / n); s.push(s[i - 1] + len3(sub3(q, p))); p = q; } return { n, s, L: s[n] }; })();
export const TRACK_L = TRK.L;
function trackParam(sd) { const s = clamp(sd, 0, TRK.L); let i = 0; while (i < TRK.n - 1 && TRK.s[i + 1] < s) i++; return (i + (s - TRK.s[i]) / (TRK.s[i + 1] - TRK.s[i] || 1)) / TRK.n; }

// ── the ball's way, on the alley's own clock (s): peek out of the hood, CLUNK, WHOOSH along the track, off the bent
// end, THUD on the lane, a hook into the pocket ──
export const BALL_OPTS = { xP: 0.066, entry: 4.0, vTrack: 6.7, seed: 115 };   // seed: the pins' placement jitter in the bake
export function makeBallPath({ xP: xPocket = 0.066, entry = 4.0, vTrack: vT = 6.7 } = {}) {
  const R = BALL_R;
  const tPeek = 0.85;                 // emerging from the hood's mouth
  const tClunk = 1.05;                // the accelerator kicks
  const acc = 34, vTrack = vT;
  const tAcc = vTrack / acc, sAcc = 0.5 * acc * tAcc * tAcc;
  const tTrack = tAcc + (TRACK_L - sAcc) / vTrack;
  const pEnd = add3(trackAt(1), [0, RIDE + CURL.rise, 0]);
  const tanEnd = trackTan(1);
  // the bent end throws it up a little
  const v0 = [tanEnd[0] * vTrack, 1.15, tanEnd[2] * vTrack];
  const tFly = (v0[1] + Math.sqrt(v0[1] * v0[1] + 2 * G * (pEnd[1] - R))) / G;
  const pLand = [pEnd[0] + v0[0] * tFly, R, pEnd[2] + v0[2] * tFly];
  const vyLand = v0[1] - G * tFly;
  const e = 0.12, vyUp = -vyLand * e, tHop = 2 * vyUp / G;
  const vRoll0 = Math.hypot(v0[0], v0[2]) * 0.94;            // the landing costs some speed
  const pHop = [pLand[0] + v0[0] * 0.94 * tHop, R, pLand[2] + v0[2] * 0.94 * tHop];
  // the hook: x(z) from the hop's end to the 1-3 pocket, entering at 5.5° (moving to −x)
  const zA = pHop[2], xA = pHop[0], sA = v0[0] / v0[2];
  const zP = LANE.head + 0.16, xP = xPocket, sP = Math.tan(entry * Math.PI / 180);
  const hx = (z) => { const h = zP - zA, t = (z - zA) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * xA + (t3 - 2 * t2 + t) * h * sA + (-2 * t3 + 3 * t2) * xP + (t3 - t2) * h * sP; };
  const hxD = (z) => (hx(z + 1e-4) - hx(z - 1e-4)) / 2e-4;
  // speed down the lane: a slow decay (oil, then the dry back end)
  const kRoll = 0.035;
  const zBake = -16.35;                                     // the physics takes over here
  const Lr = zA - zBake;
  // distance along z as a function of time: s(t) = v/k (1 − e^{−kt})
  const tRoll = -Math.log(1 - Lr * kRoll / vRoll0) / kRoll;
  const t1 = tPeek, t2 = tClunk, t3 = t2 + tTrack, t4 = t3 + tFly, t5 = t4 + tHop, t6 = t5 + tRoll;
  const T = { peek: 0, clunk: t2, trackEnd: t3, land: t4, hopEnd: t5, bake: t6 };
  function at(S) {
    // out of the dark of the tunnel, along the rails' straight start, to rest just outside the mouth; a little rock
    const pRest = add3(trackAt(0), [0, RIDE, 0]);
    if (S < t1) { const w = clamp((S - 0.3) / (t1 - 0.3)), u = 1 - Math.pow(1 - w, 2.2); return [RETURN.x, pRest[1], lerp(RETURN.mouthZ + 0.30, pRest[2], u)]; }
    if (S < t2) { const v = S - t1; return [pRest[0], pRest[1], pRest[2] + 0.006 * Math.sin(v * 26) * Math.exp(-v * 9)]; }
    if (S < t3) { const t = S - t2; const sd = t < tAcc ? 0.5 * acc * t * t : sAcc + (t - tAcc) * vTrack; const tp = trackParam(sd); return add3(trackAt(tp), [0, RIDE + CURL.rise * curlAt(tp), 0]); }
    if (S < t4) { const t = S - t3; return [pEnd[0] + v0[0] * t, pEnd[1] + v0[1] * t - 0.5 * G * t * t, pEnd[2] + v0[2] * t]; }
    if (S < t5) { const t = S - t4; return [pLand[0] + v0[0] * 0.94 * t, R + vyUp * t - 0.5 * G * t * t, pLand[2] + v0[2] * 0.94 * t]; }
    const t = Math.min(S, t6) - t5;
    const dz = vRoll0 / kRoll * (1 - Math.exp(-kRoll * t));
    const z = zA - dz;
    return [hx(z), R, z];
  }
  function vel(S) { const e = 1e-3; const a = at(S - e), b = at(S + e); return [(b[0] - a[0]) / (2 * e), (b[1] - a[1]) / (2 * e), (b[2] - a[2]) / (2 * e)]; }
  // the hand-off to the physics: position, velocity, rolling spin
  const pB = at(t6), vB = (() => { const vz = vRoll0 * Math.exp(-kRoll * tRoll); return [-hxD(pB[2]) * vz, 0, -vz]; })();
  return { at, vel, T, pEnd, v0, pLand, pHop, tFly, vRoll0, hx, zBake, pB, vB, zP, xP };
}
export const BALLPATH = makeBallPath(BALL_OPTS);

// ── the alley's clock: the strike in slow motion ──
export const B_START = 20.6;                // screen time of the cut into the alley
export const STRIKE_F = 28.92;              // the scoring screen lights up: STRIKE!
export const B_END = 29.75;                 // the cut out of the alley
const SLOWB = [
  // [S0 (alley seconds), S1, speed, ramp (alley seconds)]: the strike, then the 7-pin teetering in the corner
  [BALLPATH.T.bake + 0.12, BALLPATH.T.bake + 0.46, 0.2, 0.10],
  [BALLPATH.T.bake + 0.46, BALLPATH.T.bake + 1.04, 0.33, 0.10],
];
export const speedAt = (S) => speedB(S);
function speedB(S) { let v = 1; for (const [a, b, s, r] of SLOWB) { const w = smooth(a - r, a, S) * (1 - smooth(b, b + r * 2, S)); v = Math.min(v, lerp(1, s, w)); } return v; }
// screen seconds elapsed for alley time S, integrated; then inverted
const TB = (() => { const dt = 1 / 960, n = 12 * 960; const a = new Float64Array(n + 1); for (let i = 1; i <= n; i++) a[i] = a[i - 1] + dt / speedB((i - 0.5) * dt); return { a, dt, n }; })();
export function screenOfAlley(S) { const x = S / TB.dt, i = Math.max(0, Math.min(TB.n - 1, Math.floor(x))); return B_START + TB.a[i] + (TB.a[i + 1] - TB.a[i]) * (x - i); }
export function alleyTime(F) { return invert(screenOfAlley, F, 0, 11.9); }
