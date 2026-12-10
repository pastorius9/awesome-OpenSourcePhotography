// The diner of the third film: shared geometry, the diner's own clock and the whole chain on the counter, as
// analytic functions of the diner's world time S (seconds; slow motion is a property of the clock, not of the
// motions). The props on the counter live in COUNTER CENTIMETRES: origin on the counter top at world (0, TOP_Y, 0),
// x along the counter (the gumball machine at +x), y up, z towards the customers' side (the windows).
//
// The chain: a red gumball rattles out of the machine's spout, rolls down the counter, dips through a teaspoon
// that rests across the rim of an empty plate, clinks the heel of a salt shaker someone balanced on its edge (on a
// few grains of salt), and drops back into the spoon. The shaker falls on the pepper, the pepper on the sugar
// pourer, the sugar pourer on the ketchup bottle, the ketchup bottle on the raised handle of a turner whose blade
// lies under a pancake. The pancake flies all the way back up the counter, flips, and lands on the plate — on the
// teaspoon's handle — and the gumball flies off the spoon, over the plate, into the pneumatic tube in the counter.
import { ToppleLine, slabQuat } from '../../film2/topple.js';
import { clamp, lerp, smooth, invert, arcT, chain, roll, add3, sub3, norm3, len3, dot3, cross3, scale3 } from '../util.js';

export const TOP_Y = 1.07;                 // counter top (m)
export const G = 981;                      // cm/s²
const D2R = Math.PI / 180;
// counter cm → world metres
export const cw = (p) => [p[0] * 0.01, TOP_Y + p[1] * 0.01, p[2] * 0.01];

// ── the diner's clock: screen time F → diner world time S. The speed is given as a function of S (knots [S, v],
// linear between), so the slow passages sit on the chain's events whatever their exact times ──
export const D_START = 29.75;
const VS = [[0, 0.55], [0.24, 0.55], [0.30, 0.30], [0.62, 0.30], [0.72, 0.75], [1.02, 0.75], [1.10, 0.30], [1.69, 0.30],
  [1.73, 0.21], [2.27, 0.21], [2.31, 0.32], [2.62, 0.32], [2.66, 0.45], [2.88, 0.45], [2.96, 1.0], [6.0, 1.0]];
const vOfS = (S) => { if (S <= VS[0][0]) return VS[0][1]; for (let i = 0; i < VS.length - 1; i++) { const [a, va] = VS[i], [b, vb] = VS[i + 1]; if (S <= b) return lerp(va, vb, (S - a) / (b - a)); } return VS[VS.length - 1][1]; };
const CLK = (() => { const dS = 1 / 2000, n = Math.ceil(6.0 / dS) + 1; const F = new Float64Array(n); F[0] = D_START; for (let i = 1; i < n; i++) F[i] = F[i - 1] + dS / vOfS((i - 0.5) * dS); return { dS, F, n }; })();
export const screenOfDiner = (S) => { if (S <= 0) return D_START + S / VS[0][1]; const x = S / CLK.dS, i = Math.min(CLK.n - 2, Math.floor(x)); return CLK.F[i] + (CLK.F[i + 1] - CLK.F[i]) * (x - i); };
export function dinerTime(F) {
  if (F <= D_START) return (F - D_START) * VS[0][1];
  let lo = 0, hi = CLK.n - 1; if (F >= CLK.F[hi]) return (hi * CLK.dS) + (F - CLK.F[hi]);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (CLK.F[m] < F) lo = m; else hi = m; }
  return (lo + (F - CLK.F[lo]) / (CLK.F[hi] - CLK.F[lo])) * CLK.dS;
}

// ── the counter, the gumball and its line ──
export const COUNTER = { x0: -330, x1: 132, zBack: -34, zFront: 33, endR: 33 };
export const GUM_R = 1.2;
export const ZG = 14;                      // the gumball's line along the counter (and the condiments')

// the gumball machine: base centre, spout mouth facing −x
export const MACHINE = { x: 99, z: ZG, mouthX: 88.2, mouthY: 3.05, mouthW: 3.3, mouthH: 3.2, flapHinge: [88.0, 6.55] };

// ── the teaspoon: lying across the rim of an empty plate, bowl on the counter (tip towards the customers), the
// handle over the plate ──
export const TSP = { bowlL: 4.6, handleL: 8.8, halfW: 1.42, depth: 0.5, thick: 0.15, x: 52.0 };
export const PLATE = { R: 13.0, rimH: 1.7, wellH: 0.62, wellR: 8.6 };
// spoon-local shape (z from −bowlL (tip) to handleL (end), x across, y up; the bowl's top surface dips)
export function tspHalfW(z) {
  const { bowlL, handleL, halfW } = TSP;
  if (z < 0) { const u = (z + bowlL) / bowlL; const e = Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.47) / 0.53, 2))); return Math.max(0.2, halfW * e * (u < 0.47 ? 1 : 1 - 0.5 * (u - 0.47) / 0.53)); }
  const u = z / handleL; return 0.22 + 0.36 * Math.pow(u, 1.5) * (u > 0.92 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.92) / 0.08, 2))) : 1);
}
export function tspTop(x, z) {
  const { bowlL, handleL, halfW, depth } = TSP;
  if (z < 0) { const u = (z + bowlL) / bowlL; const r2 = Math.pow((u - 0.5) / 0.5, 2) + Math.pow(x / halfW, 2); return -depth * Math.max(0, 1 - r2); }
  return 0.45 * Math.pow(z / handleL, 2);
}
// the spoon's pose: rotation about x by tilt (handle end up) around a hinge point; in counter cm. We place the spoon
// with its local −z (the tip) towards the customers (+z), the bowl centred on (TSP.x, ZG).
// local (x, y, z) → counter: X = TSP.x − x (turned half round), and in the y–z plane rotated by tilt.
function tspPoint(lx, ly, lz, tilt, hinge) {
  // hinge: { l: [ly, lz] local point that sits at world [hy, hz] }
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const dy = ly - hinge.l[0], dz = lz - hinge.l[1];
  // rotating handle (local +z) up: the local +z axis maps to counter (−z) direction; a positive tilt lifts +z
  const y = dy * c + dz * s, zz = -dz * c + dy * s;
  return [TSP.x - lx, hinge.w[0] + y, hinge.w[1] + zz];
}
// rest pose: the bowl's underside on the counter, the handle's underside on the plate's rim; solved numerically
export const TSP_POSE = (() => {
  const { bowlL, thick } = TSP;
  const under = (z) => { let m = 1e9; for (let i = -10; i <= 10; i++) { const x = i / 10 * tspHalfW(z) * 0.95; m = Math.min(m, tspTop(x, z) - thick); } return m; };
  const rimZ = ZG - 4.6;                              // where the plate's rim crosses under the handle
  // find tilt so that the lowest bowl point touches y = 0 while the handle's underside rests on the rim top
  let best = null;
  for (let it = 0; it < 60; it++) {
    const tilt = (it / 59) * 25 * D2R;
    // the bowl's lowest point when the bowl centre is at counter z = ZG (rotation about the bowl centre)
    const hinge = { l: [0, -bowlL / 2], w: [0, ZG] };
    let lowY = 1e9, lowZ = 0;
    for (let k = 0; k <= 120; k++) { const z = -bowlL + bowlL * k / 120; const p = tspPoint(0, under(z), z, tilt, hinge); if (p[1] < lowY) { lowY = p[1]; lowZ = p[2]; } }
    // handle underside height over the rim (z where counter z = rimZ)
    let hy = null;
    for (let k = 0; k <= 400; k++) { const z = TSP.handleL * k / 400; const p = tspPoint(0, under(z), z, tilt, hinge); if (p[2] <= rimZ) { hy = p[1] - lowY; break; } }
    const err = hy - PLATE.rimH;
    if (!best || Math.abs(err) < Math.abs(best.err)) best = { tilt, err, lowY };
  }
  // refine by bisection around best
  let a = Math.max(0, best.tilt - 1 * D2R), b = best.tilt + 1 * D2R;
  const f = (tilt) => {
    const hinge = { l: [0, -bowlL / 2], w: [0, ZG] };
    let lowY = 1e9; for (let k = 0; k <= 200; k++) { const z = -bowlL + bowlL * k / 200; lowY = Math.min(lowY, tspPoint(0, under(z), z, tilt, hinge)[1]); }
    let hy = 0; for (let k = 0; k <= 800; k++) { const z = TSP.handleL * k / 800; const p = tspPoint(0, under(z), z, tilt, hinge); if (p[2] <= rimZ) { hy = p[1] - lowY; break; } }
    return { e: hy - PLATE.rimH, lowY };
  };
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m).e < 0) a = m; else b = m; }
  const tilt = (a + b) / 2, lowY = f(tilt).lowY;
  // the pose: hinge at the bowl centre, lifted so the lowest point is on the counter
  const hinge = { l: [0, -bowlL / 2], w: [-lowY, ZG] };
  // the rim contact (local z of the handle over the rim)
  let rimLz = 0; for (let k = 0; k <= 800; k++) { const z = TSP.handleL * k / 800; const p = tspPoint(0, under(z), z, tilt, hinge); if (p[2] <= rimZ) { rimLz = z; break; } }
  const plateC = [TSP.x, 0, rimZ - PLATE.R];
  return { tilt, hinge, rimZ, rimLz, under, plateC };
})();
export const PLATE_C = TSP_POSE.plateC;
export function tspWorld(lx, ly, lz, tilt = TSP_POSE.tilt, hinge = TSP_POSE.hinge) { return tspPoint(lx, ly, lz, tilt, hinge); }
// the handle end (top surface) at the rest tilt
export const TSP_END = tspWorld(0, tspTop(0, TSP.handleL), TSP.handleL);

// the gumball resting in the bowl (lowest point of the inner surface + the ball on it): the bowl as a sphere cap
export const GUM_REST = (() => {
  let best = null;
  for (let i = -8; i <= 8; i++) for (let k = 4; k <= 60; k++) {
    // candidate ball centre above the inner surface: search over bowl points for the lowest ball centre that clears
    const lz = -TSP.bowlL + TSP.bowlL * k / 64, lx = i / 8 * 0.6;
    const p = tspWorld(lx, tspTop(lx, lz), lz);
    if (!best || p[1] < best.p[1]) best = { p, lx, lz };
  }
  // the ball centre: up the local normal (approx. world up tilted) by r, nudged so it clears the bowl rim
  const c = best.p;
  return [c[0], c[1] + GUM_R * 0.97, c[2] + 0.15];
})();

// ── the condiments: a line of ever bigger toppling cylinders on z = ZG, falling towards −x ──
// (each pivots about the −x edge of its base; the side view is a slab of thickness = diameter)
export const CONDS = (() => {
  const defs = [
    { kind: 'salt', h: 8.2, d: 4.0 },
    { kind: 'pepper', h: 8.2, d: 4.0 },
    { kind: 'sugar', h: 13.4, d: 6.8 },
    { kind: 'ketchup', h: 20.5, d: 5.8 },
  ];
  const D = [10.2, 13.2, 15.4];
  let x = 45.25;                        // the salt shaker's pivot (the −x edge of its base, balanced on it)
  return defs.map((d, k) => { const o = { ...d, t: d.d, w: d.d, px: x, z: ZG, D: D[k] ?? 0, dy: 0 }; x -= D[k] ?? 0; return o; });
})();
const BAL = Math.atan2(CONDS[0].d * 0.5, CONDS[0].h * 0.44);      // the salt's balance angle (low centre of mass)
export const SALT_BAL = BAL;

// ── the turner (an offset spatula): blade flat on the counter under the pancake, handle up at 22° ──
export const TURNER = (() => {
  const k = CONDS[3];
  const alpha0 = 22 * D2R, handleL = 18.0;
  const H = [k.px - 15.0, 0, ZG];                       // its handle end, under the falling ketchup bottle
  // the launch direction: from the pancake towards the landing spot on the plate (horizontal)
  const land = [TSP.x - 0.6, 0, TSP_END[2] - 2.4];
  const dHor = norm3([land[0] - H[0], 0, land[2] - H[2]]);
  const heel = [H[0] - dHor[0] * handleL * Math.cos(alpha0), 0, H[2] - dHor[2] * handleL * Math.cos(alpha0)];
  H[1] = handleL * Math.sin(alpha0) + 0.55;            // the end's top surface
  const bladeL = 10.4, bladeW = 7.6;
  const cakeC = [heel[0] - dHor[0] * 5.6, 0, heel[2] - dHor[2] * 5.6];
  const yaw = Math.atan2(dHor[0], dHor[2]);           // heading of +d from +z towards +x
  return { alpha0, handleL, H, heel, d: dHor, bladeL, bladeW, cakeC, land, yaw };
})();
export const CAKE = { R: 6.3, T: 1.05 };

// the ketchup bottle's front face meets the turner's handle end at this angle
const KET_HIT = Math.atan2(CONDS[3].px - TURNER.H[0], TURNER.H[1]);
const KET_REST = Math.atan2(CONDS[3].px - TURNER.H[0] + 1.0, 1.25);

// ── the gumball's way down the counter: the spout, a hop, a roll, a dip through the spoon's bowl, the clink ──
// the height of the ball's centre when it rolls across the spoon along z = ZG at counter x (the envelope of the
// spoon's surface under a ball of radius GUM_R), sampled once
const SPOON_ENV = (() => {
  const xs = [], ys = [];
  const pts = [];
  for (let i = -24; i <= 24; i++) for (let k = 0; k <= 80; k++) {
    const lz = -TSP.bowlL + (TSP.bowlL + 1.0) * k / 80, w = tspHalfW(lz), lx = i / 24 * w;
    pts.push(tspWorld(lx, tspTop(lx, lz), lz));
  }
  for (let j = 0; j <= 160; j++) {
    const x = TSP.x - 4 + 8 * j / 160;
    let y = GUM_R;
    for (const p of pts) { const dx = p[0] - x, dz = p[2] - ZG; const r2 = GUM_R * GUM_R - dx * dx - dz * dz; if (r2 > 0) y = Math.max(y, p[1] + Math.sqrt(r2)); }
    xs.push(x); ys.push(y);
  }
  return { xs, ys, at(x) { if (x <= xs[0] || x >= xs[xs.length - 1]) return GUM_R; const u = (x - xs[0]) / (xs[1] - xs[0]); const i = Math.floor(u); return ys[i] + (ys[i + 1] - ys[i]) * (u - i); } };
})();
// the salt's heel (its +x base edge) at the balance angle: [x, y]
const HEEL = [CONDS[0].px + CONDS[0].d * Math.cos(BAL), CONDS[0].d * Math.sin(BAL)];
const CLINK_X = HEEL[0] + Math.sqrt(GUM_R * GUM_R - Math.pow(HEEL[1] - GUM_R, 2));

export const GUM = (() => {
  const T0 = 0.30;                                       // its front shows in the mouth
  const pIn = [MACHINE.mouthX + 7.0, MACHINE.mouthY + GUM_R + 2.2, ZG];
  const pMouth = [MACHINE.mouthX - 0.4, MACHINE.mouthY + GUM_R, ZG];
  const tChute = 0.16;
  const vOut = [-64, -10, 0];
  // flight from the mouth down to the counter
  const a = 0.5 * G, b = -vOut[1], c = -(pMouth[1] - GUM_R);
  const tDrop = (-(-b) + Math.sqrt(b * b + 4 * a * (pMouth[1] - GUM_R))) / (2 * a);
  const pLand = [pMouth[0] + vOut[0] * tDrop, GUM_R, ZG];
  const vyLand = vOut[1] - G * tDrop;
  const vyB = -vyLand * 0.32, tHop = 2 * vyB / G;
  const vx1 = vOut[0] * 0.9;
  const pHop = [pLand[0] + vx1 * tHop, GUM_R, ZG];
  // rolling: speed decays (rolling resistance), across the spoon, to the clink
  const v0 = -vx1, kRoll = 0.28;
  const L = pHop[0] - CLINK_X;
  const tRoll = -Math.log(1 - L * kRoll / v0) / kRoll;
  const vClink = v0 * Math.exp(-kRoll * tRoll);
  const E = { appear: T0, mouth: T0 + tChute, land: T0 + tChute + tDrop, hop: T0 + tChute + tDrop + tHop };
  E.clink = E.hop + tRoll;
  // after the clink: back into the bowl, a few damped rocks, rest
  const xb = GUM_REST[0], x0 = CLINK_X - xb, vb = 0.36 * vClink;    // rebound (towards +x)
  const om = 26.5, beta = 5.2;
  const Bc = (vb + beta * x0) / om;
  return { r: GUM_R, pIn, pMouth, vOut, tChute, tDrop, pLand, tHop, vyB, vx1, pHop, v0, kRoll, L, tRoll, vClink, E, x0, vb, om, beta, Bc, T0 };
})();
// the flick and the flight into the tube (filled in below, once the pancake's landing is known)
export const TUBE = { x: 46.5, z: -24.5, rIn: 3.3, rOut: 4.3, lidH: 7.5 };

// ── the condiment line: physical schedule from the clink ──
export const LINE = new ToppleLine(CONDS.map(c => ({ h: c.h, t: c.t, w: c.w, D: c.D, dy: c.dy })), null, GUM.E.clink + 0.004,
  { first: { th0: BAL + 0.004, w0: 0.055 }, push: 0.95, landAngle: KET_REST, g: G });
// when the ketchup bottle's face meets the turner's handle end
export const KET = (() => {
  const i = 3, T3 = LINE.T[3];
  const tHit = invert((t) => LINE.free(i, t), KET_HIT, T3, LINE.C[3] + 1);
  const tRest = LINE.C[3];
  return { tHit, tRest, hit: KET_HIT, rest: KET_REST };
})();
// the turner's angle (offset of its handle from the flat): 22° until hit, then pressed flat in a few ms (the bottle's
// face carries the handle end down), then rests
export function turnerAlpha(S) {
  const A = TURNER.alpha0;
  if (S < KET.tHit) return A;
  // the bottle's face angle → the handle end's height on that face (the end stays on the face, sliding)
  const th = Math.min(LINE.free(3, S), KET.rest);
  const r = Math.hypot(CONDS[3].px - TURNER.H[0], TURNER.H[1]);
  // height of the face at the handle end's horizontal reach (approx.: the end follows the face's height there)
  const hx = CONDS[3].px - TURNER.H[0];
  const yFace = hx / Math.tan(Math.max(th, 1e-3)), yRest = hx / Math.tan(KET.rest);
  const k = clamp((yFace - yRest) / (TURNER.H[1] - yRest));
  return Math.max(0, A * k);
}
export const SNAP = (() => {
  // the moment the handle reaches the counter: the blade stops, the pancake flies on
  return { t: KET.tRest };
})();

// ── the pancake: launched off the blade, a flip and a half, down onto the plate (onto the spoon's handle) ──
export const PANCAKE = (() => {
  const d = TURNER.d, h = TURNER.heel, a = TURNER.alpha0;
  const flat = [TURNER.cakeC[0], 0.12 + CAKE.T / 2, TURNER.cakeC[2]];
  const r = Math.hypot(flat[0] - h[0], flat[2] - h[2]);
  // where the blade leaves it: tipped up about the heel by the full offset angle
  const start = [h[0] - d[0] * r * Math.cos(a), r * Math.sin(a) + flat[1], h[2] - d[2] * r * Math.cos(a)];
  // land: centred over the spoon's handle end, its underside on the plate's well
  const land = [TURNER.land[0], PLATE.wellH + CAKE.T / 2 + 0.05, TURNER.land[2]];
  const T = 0.58;
  const fl = arcT(start, land, T, G);
  const spin0 = TURNER.alpha0, spin1 = 3 * Math.PI;           // a flip and a half: lands the other side up
  const tLaunch = SNAP.t;
  // the moment its underside meets the handle end (its top at TSP_END[1]) — on the way down
  const yHit = TSP_END[1] + CAKE.T / 2;
  const tTouch = invert((t) => -fl.at(t)[1], -yHit, T * 0.6, T);
  return { flat, r, start, land, T, fl, spin0, spin1, tLaunch, tTouch: tLaunch + tTouch, tLand: tLaunch + T };
})();
// the spoon's tilt through the flick: pressed from its rest tilt until its handle lies in the plate's well; the
// bowl comes up off the counter
const TSP_FLICK = (() => {
  // pivot now about the rim contact: find the tilt where the handle end's underside meets the well
  const hingeRim = { l: [TSP_POSE.under(TSP_POSE.rimLz), TSP_POSE.rimLz], w: [PLATE.rimH, TSP_POSE.rimZ] };
  const endY = (tilt) => tspPoint(0, TSP_POSE.under(TSP.handleL), TSP.handleL, tilt, hingeRim)[1];
  const tiltLow = invert((t) => endY(t), PLATE.wellH + 0.05, -40 * D2R, TSP_POSE.tilt);
  return { hingeRim, tiltLow, endY };
})();
export function tspPose(S) {
  // returns { tilt, hinge }
  const P = PANCAKE;
  if (S < P.tTouch) {
    // a nervous little rattle when the gumball drops back in
    const t = S - GUM.E.clink;
    const j = t > 0 ? 0.012 * Math.exp(-t * 9) * Math.sin(t * 60) : 0;
    return { tilt: TSP_POSE.tilt + j, hinge: TSP_POSE.hinge };
  }
  const u = clamp((S - P.tTouch) / (P.tLand - P.tTouch));
  const tilt = lerp(TSP_POSE.tilt, TSP_FLICK.tiltLow, 1 - (1 - u) * (1 - u));
  // after: a small recoil
  const v = S - P.tLand;
  const rec = v > 0 ? -0.04 * Math.exp(-v * 10) * Math.sin(v * 40) : 0;
  return { tilt: tilt + rec, hinge: TSP_FLICK.hingeRim };
}

// ── the gumball off the spoon, over the plate, into the tube ──
export const FLIGHT = (() => {
  const t0 = PANCAKE.tLand - 0.004;
  // where the gumball sits when the bowl comes up (the bowl at the low tilt)
  const p0 = (() => { const rest = GUM_REST; return [rest[0], rest[1] + 1.4, rest[2] - 0.6]; })();
  const pTube = [TUBE.x, -0.4, TUBE.z];                    // just inside the mouth
  const T = 0.47;
  const fl = arcT(p0, pTube, T, G);
  return { t0, p0, pTube, T, fl, tIn: t0 + T };
})();

const _v = [0, 0, 0];
// the gumball at diner time S: { pos, quat-axis/angle, phase }
export function gumState(S) {
  const g = GUM, E = g.E;
  let pos, ang = 0, axis = [0, 0, 1], phase;
  if (S < E.appear) { pos = g.pIn.slice(); phase = 'hidden'; }
  else if (S < E.mouth) {
    const u = (S - E.appear) / g.tChute; const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
    pos = [lerp(g.pIn[0], g.pMouth[0], e), lerp(g.pIn[1], g.pMouth[1], e), ZG]; phase = 'chute';
    ang = (g.pIn[0] - pos[0]) / g.r;
  } else if (S < E.land) {
    const t = S - E.mouth; pos = [g.pMouth[0] + g.vOut[0] * t, g.pMouth[1] + g.vOut[1] * t - 0.5 * G * t * t, ZG]; phase = 'drop';
    ang = (g.pIn[0] - g.pMouth[0]) / g.r + 64 * t / g.r;
  } else if (S < E.hop) {
    const t = S - E.land; pos = [g.pLand[0] + g.vx1 * t, GUM_R + g.vyB * t - 0.5 * G * t * t, ZG]; phase = 'hop';
    ang = (g.pIn[0] - g.pLand[0]) / g.r + 60 * t / g.r;
  } else if (S < E.clink) {
    const t = S - E.hop; const s = g.v0 / g.kRoll * (1 - Math.exp(-g.kRoll * t)); const x = g.pHop[0] - s;
    pos = [x, SPOON_ENV.at(x), ZG]; phase = 'roll';
    ang = (g.pIn[0] - x) / g.r;
  } else if (S < FLIGHT.t0) {
    const t = S - E.clink;
    const xr = g.x0 * Math.cos(g.om * t) + g.Bc * Math.sin(g.om * t);
    const x = GUM_REST[0] + Math.exp(-g.beta * t) * xr;
    const k = smooth(0, 0.35, t);
    const yEnv = SPOON_ENV.at(x);
    pos = [x, lerp(yEnv, GUM_REST[1], k * smooth(0.0, 0.5, t)), lerp(ZG, GUM_REST[2], k)]; phase = 'spoon';
    ang = (g.pIn[0] - CLINK_X) / g.r - (x - CLINK_X) / g.r;
    // carried by the spoon when it starts to flick
    if (S > PANCAKE.tTouch) { const u = clamp((S - PANCAKE.tTouch) / (FLIGHT.t0 - PANCAKE.tTouch)); pos = [lerp(pos[0], FLIGHT.p0[0], u), lerp(pos[1], FLIGHT.p0[1], u), lerp(pos[2], FLIGHT.p0[2], u)]; }
  } else if (S < FLIGHT.tIn) {
    const t = S - FLIGHT.t0; pos = FLIGHT.fl.at(t); phase = 'fly';
    ang = (g.pIn[0] - CLINK_X) / g.r + t * 38; axis = [1, 0, 0.3];
  } else {
    // down the tube: it rattles off the bore (a damped swing about the axis, never through the wall) and is sucked away
    const t = S - FLIGHT.tIn, v = FLIGHT.fl.vel(FLIGHT.T), p1 = FLIGHT.pTube;
    const y = Math.max(-45, p1[1] + v[1] * t - 0.5 * G * t * t - 2600 * Math.max(0, t - 0.12) ** 2);
    const om = 39.5, e = Math.exp(-9 * t), sn = Math.sin(om * t) / om;
    let ox = v[0] * sn * e, oz = v[2] * sn * e;
    const r = Math.hypot(ox, oz), rMax = TUBE.rIn - GUM_R - 0.06;
    if (r > rMax) { ox *= rMax / r; oz *= rMax / r; }
    pos = [TUBE.x + ox, y, TUBE.z + oz]; phase = 'tube';
    ang = (g.pIn[0] - CLINK_X) / g.r + FLIGHT.T * 38 + t * 60; axis = [1, 0, 0.3];
  }
  return { pos, ang, axis, phase };
}
// the spout's flap: pushed open by the gumball, swings shut with a clack and a rattle (radians, + = open outwards)
export function flapAngle(S) {
  const E = GUM.E;
  // anticipation: rattles as the gumball comes down inside
  let a = 0;
  if (S < E.appear) a = 0.05 * smooth(0.06, 0.18, S) * Math.abs(Math.sin(S * 70)) * (1 - smooth(0.22, 0.3, S) * 0.4);
  else if (S < E.mouth + 0.02) a = lerp(0.06, 1.05, smooth(E.appear, E.mouth + 0.02, S));
  else { const t = S - E.mouth - 0.02; a = 1.05 * Math.exp(-t * 7) * Math.abs(Math.cos(t * 17)) ; }
  return a;
}
// the crank turns by itself — once round, in two ratcheting halves — before the gumball comes down inside
export function crankAngle(S) { return (smooth(0.02, 0.115, S) * 0.5 + smooth(0.13, 0.235, S) * 0.5) * Math.PI * 2; }
// the condiments' angles at S (radians from vertical, falling towards −x); before the clink the salt stands balanced
export function condAngles(S, out = new Float64Array(4)) {
  LINE.angles(S, out, (i) => (i === 0 ? BAL : 0));
  if (S >= KET.tHit) out[3] = Math.min(LINE.free(3, S), KET.rest);
  return out;
}
// the pancake at S: { pos, spin (about the axis), squash, wob }
export function cakeState(S) {
  const P = PANCAKE;
  if (S < P.tLaunch) {
    // riding the blade as it tilts up
    const a = TURNER.alpha0 - turnerAlpha(S);
    const h = TURNER.heel, d = TURNER.d, r = P.r;
    const pos = [h[0] - d[0] * r * Math.cos(a), r * Math.sin(a) + P.flat[1], h[2] - d[2] * r * Math.cos(a)];
    return { pos, spin: a, squash: 0, wob: 0, phase: 'blade' };
  }
  const t = S - P.tLaunch;
  if (t < P.T) {
    const u = t / P.T;
    const spin = lerp(P.spin0, P.spin1, u);
    return { pos: P.fl.at(t), spin, squash: 0, wob: Math.sin(u * Math.PI * 3.0) * 0.6 * (1 - u * 0.5), phase: 'fly' };
  }
  const v = t - P.T;
  return { pos: P.land.slice(), spin: P.spin1, squash: 0.22 * Math.exp(-v * 16) * Math.cos(v * 34), wob: 0.8 * Math.exp(-v * 9) * Math.sin(v * 38 + 1.2), phase: 'plate' };
}
// the turner's pose: its heel stays on the counter, the whole spatula rotated by (alpha0 − alpha) about the heel line
export const turnerTilt = (S) => TURNER.alpha0 - turnerAlpha(S);

// the tube's lid: open (standing, leaning back) until the gumball has gone in, then it drops shut — clack
export function lidAngle(S) {
  const t0 = FLIGHT.tIn + 0.03, T = 0.07;
  if (S < t0) return -1.92;
  const u = (S - t0) / T;
  if (u < 1) return -1.92 * (1 - u * u);
  const v = S - t0 - T;
  return -0.14 * Math.exp(-v * 28) * Math.abs(Math.sin(v * 55));
}
// events in screen time, for the shots and the sound
export const EV = (() => {
  const s = (x) => screenOfDiner(x);
  return {
    crank0: s(0.02), crankHalf: s(0.115), crank1: s(0.13), crankEnd: s(0.235),
    rattle: s(0.06), appear: s(GUM.E.appear), out: s(GUM.E.mouth), land: s(GUM.E.land), clink: s(GUM.E.clink),
    salt: s(LINE.C[0]), pepper: s(LINE.C[1]), sugar: s(LINE.C[2]), ketchup: s(KET.tHit), snap: s(SNAP.t),
    cakeTouch: s(PANCAKE.tTouch), cakeLand: s(PANCAKE.tLand), tubeIn: s(FLIGHT.tIn), whoosh: s(FLIGHT.tIn + 0.14), lidShut: s(FLIGHT.tIn + 0.1),
  };
})();
export const D_END = 38.9;
