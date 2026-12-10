// The launch control centre of the third film (surface set, metres): the firing room on the fourth floor of the
// LCC, 1.6 km from the pad. Its window wall is the plane z = LCC.z, facing the pad (the room lies on the −z side;
// the morning sun comes in through the glass from the front right). Room-local coordinates: x right (world +x),
// y up from the lowest floor, z towards the windows (0 = the glass).
//
// The chain on the launch console's desk is worked out in DESK CENTIMETRES: origin on the desk top, x along the
// desk (world +x), y up, z towards the windows. The gumball comes out of the pneumatic tube's receiving nozzle and
// hits the first ball of a Newton's cradle; the last ball swings out against a glazed doughnut standing on its edge
// at the cradle's end; the doughnut rolls away down the desk, slows, leans, curls in — and comes to spin like a coin
// on top of the big red button whose guard someone left open: DO NOT PRESS. Its last wobble slaps it flat. Click.
// The countdown clock, held at T−5, starts to run: liftoff is at TL.LIFTOFF.
import { clamp, lerp, smooth, rateClock, invert } from '../util.js';
import * as TL from '../timeline.js';

const D2R = Math.PI / 180;
export const G = 981;                                   // cm/s²

// ── where it is ──
export const LCC = { x: 318, y: 13.5, z: -406 };
export const ROOM = {
  x0: -9.0, x1: 9.0, zBack: -13.5, ceil: 4.8,
  sill: 0.45, winTop: 3.9, winX0: -8.2, winX1: 8.2, mullPitch: 2.05, mullW: 0.045, transom: 2.25,
  // floor tiers [z from, z to, height]
  tiers: [[-5.0, 0.0, 0.0], [-8.6, -5.0, 0.45], [-13.5, -8.6, 0.9]],
};
// the console rows: tier, desk front edge z (where the turret starts), x extent
export const ROWS = [
  { tier: 0, zf: -3.05, x0: -6.6, x1: 6.6 },
  { tier: 1, zf: -6.65, x0: -6.6, x1: 6.6 },
  { tier: 2, zf: -10.25, x0: -6.6, x1: 6.6 },
];
export const CONSOLE = { deskH: 0.76, deskT: 0.03, deskD: 0.75, turretH: 0.31, turretSlant: 0.25, turretTop: 0.22 };
export const lw = (x, y, z) => [LCC.x + x, LCC.y + y, LCC.z + z];
// the launch console's desk frame (row 0), room local
export const DESK = { x: -1.45, y: CONSOLE.deskH + CONSOLE.deskT, z: ROWS[0].zf - CONSOLE.deskD / 2 };
export const dl = (p) => [DESK.x + p[0] * 0.01, DESK.y + p[1] * 0.01, DESK.z + p[2] * 0.01];    // desk cm → room
export const dw = (p) => lw(...dl(p));                                                             // desk cm → world

// ── the LCC's clock: screen time F → LCC world time S (s); a slow-motion passage for the pop and the clack ──
export const L_START = 38.9, L_END = 48.4;
const KNOTS = [[L_START, 1.0], [40.42, 1.0], [40.55, 0.1], [40.85, 0.1], [41.3, 1.0]];
export const lccTime = rateClock(KNOTS, 0);
export const screenOfLcc = (S) => invert(lccTime, S, L_START - 1, L_END + 30);

// ── the props on the desk (desk cm) ──
export const GUM_R = 1.2;
export const ZA = -18;                                  // the line of the action along the desk
export const NOZZLE = { x: 178, y: 5.4, r: 3.3, rOut: 3.75, len: 8, bend: 9 };   // the mouth (its axis along −x, the ball rolls on the bore's floor)
export const CRADLE = { x0: 136, x1: 176, zc: ZA, zHalf: 6, baseT: 1.2, railY: 17, railZ: 5, ballR: 1.25, ballY: 3.45, balls: [164, 161.5, 159, 156.5, 154] };
CRADLE.L = CRADLE.railY - CRADLE.ballY;                // pendulum length
export const DONUT = { Rc: 3.05, ar: 1.75, az: 1.6 };  // tube centre radius, radial and axial half-thickness
DONUT.R = DONUT.Rc + DONUT.ar;
export const BUTTON = { r: 2.5, h: 2.0, ring: 3.3, travel: 0.6 };              // cap radius, height, bezel, travel
// the cap's top: (radius, height), nearly flat, rounding over at its edge
export const CAP_TOP = [[0, 2.0], [1.8, 1.965], [2.2, 1.9], [2.42, 1.76], [2.5, 1.56]];
function capTop(r) {
  for (let i = 1; i < CAP_TOP.length; i++) if (r <= CAP_TOP[i][0]) { const [r0, h0] = CAP_TOP[i - 1], [r1, h1] = CAP_TOP[i]; return h0 + (h1 - h0) * (r - r0) / (r1 - r0); }
  return CAP_TOP[CAP_TOP.length - 1][1];
}
// (the button's centre is where the doughnut ends up: BUTTON.x, BUTTON.z, filled in below)

// ── the gumball: out of the nozzle at speed, into ball 1 — clack — and off to the side ──
const V_GUM = 480;                                      // cm/s
export const S_POP = 1.594;                             // world time its centre passes the nozzle's mouth
const P_EXIT = [NOZZLE.x - GUM_R, NOZZLE.y - NOZZLE.r + GUM_R, ZA];
const VG = [-V_GUM, 6, 0];
const tHit = (() => {                                   // first contact with ball 1
  for (let t = 0; t < 0.1; t += 1e-6) { const x = P_EXIT[0] + VG[0] * t, y = P_EXIT[1] + VG[1] * t - 0.5 * G * t * t; if (Math.hypot(x - CRADLE.balls[0], y - CRADLE.ballY) <= GUM_R + CRADLE.ballR) return t; }
  return 0.02;
})();
export const S_CLACK = S_POP + tHit;
const P_HIT = [P_EXIT[0] + VG[0] * tHit, P_EXIT[1] + VG[1] * tHit - 0.5 * G * tHit * tHit, ZA];
// the ricochet: up and back towards the operator's side, two bounces on the desk, a roll to the desk's back edge
const RIC = (() => {
  const segs = [];
  let p = P_HIT.slice(), v = [40, 70, -60];
  const floorY = (x, z) => (x > CRADLE.x0 && x < CRADLE.x1 && Math.abs(z - CRADLE.zc) < CRADLE.zHalf ? CRADLE.baseT : 0) + GUM_R;
  for (let b = 0; b < 3; b++) {
    // flight until the centre comes down to the surface under it
    let t = 0; const dt = 1e-4;
    for (; t < 1; t += dt) { const y = p[1] + v[1] * t - 0.5 * G * t * t; const x = p[0] + v[0] * t, z = p[2] + v[2] * t; if (t > 0.002 && y <= floorY(x, z)) break; }
    const p0 = p.slice(), v0 = v.slice();
    segs.push({ kind: 'fly', T: t, at: (u) => [p0[0] + v0[0] * u, p0[1] + v0[1] * u - 0.5 * G * u * u, p0[2] + v0[2] * u] });
    p = [p0[0] + v0[0] * t, 0, p0[2] + v0[2] * t]; p[1] = floorY(p[0], p[2]);
    v = [v0[0] * 0.8, -(v0[1] - G * t) * 0.45, v0[2] * 0.8];
  }
  // rolling on, slowing to a stop right at the desk's back edge
  const p0 = p.slice(), dir = [v[0], 0, v[2]], sp = Math.hypot(dir[0], dir[2]); dir[0] /= sp; dir[2] /= sp;
  const edgeZ = -37.5 + GUM_R * 0.35;                   // it stops with its centre just over the edge's round
  const L = Math.max(0.1, (p0[2] - edgeZ) / -dir[2]), T = 2 * L / sp;
  segs.push({ kind: 'roll', T, at: (u) => { const w = Math.min(u, T), s = sp * w - 0.5 * (sp / T) * w * w; return [p0[0] + dir[0] * s, GUM_R, p0[2] + dir[2] * s]; } });
  let tt = 0; for (const s of segs) { s.t0 = tt; tt += s.T; }
  return { segs, T: tt, end: segs[segs.length - 1].at(T) };
})();
export function gumState(S) {
  const t = S - S_POP;
  if (t < -0.06) return { pos: [NOZZLE.x + 8, P_EXIT[1], ZA], visible: false, spin: 0, phase: 'tube' };
  if (t < tHit) { const u = t; return { pos: [P_EXIT[0] + VG[0] * u, P_EXIT[1] + VG[1] * u - 0.5 * G * u * u, ZA], visible: true, spin: -u * V_GUM / GUM_R, phase: 'out' }; }
  const u = t - tHit;
  for (const s of RIC.segs) if (u < s.t0 + s.T || s === RIC.segs[RIC.segs.length - 1]) return { pos: s.at(Math.max(0, u - s.t0)), visible: true, spin: -tHit * V_GUM / GUM_R + Math.min(u, RIC.T) * 55, phase: s.kind };
  return { pos: RIC.end, visible: true, spin: 0, phase: 'rest' };
}
// the nozzle's flap (hinged at the top of the mouth, hanging shut): pushed open by the gumball, falls back, bounces
export function flapAngle(S) {
  const t = S - S_POP + 2 * GUM_R / V_GUM;              // the ball's front reaches the mouth
  if (t < 0) return 0;
  const open = 1.25;
  const tOpen = 0.004;
  if (t < tOpen) return open * Math.sin(t / tOpen * Math.PI / 2);
  const u = t - tOpen;
  return open * Math.abs(Math.cos(u * 14)) * Math.exp(-u * 9);
}

// ── the cradle: ball 1 passes the knock along; ball 5 shoves the doughnut, swings back; the rest is clacking ──
const OMEGA = Math.sqrt(G / CRADLE.L);
const HALF = Math.PI / OMEGA;
const A5 = 0.33;                                        // ball 5's first swing (rad) after the doughnut took its share
const DECAY = 0.88;
export function cradleAngles(S, out = [0, 0, 0, 0, 0]) {
  out.fill(0);
  const t = S - S_CLACK;
  if (t < 0) return out;
  const n = Math.floor(t / HALF), u = t - n * HALF, A = A5 * Math.pow(DECAY, n);
  const s = Math.sin(u * OMEGA) * A;
  if (n % 2 === 0) out[4] = -s; else out[0] = s;
  return out;
}
export const cradleClacks = (S0, S1) => { const r = []; for (let n = 1; n < 40; n++) { const s = S_CLACK + n * HALF; if (s >= S0 && s < S1) r.push({ S: s, amp: A5 * Math.pow(DECAY, n - 1) / A5 }); } return r; };
// a ball's centre (desk cm) at its swing angle
export function ballPos(k, th) { return [CRADLE.balls[k] + CRADLE.L * Math.sin(th), CRADLE.railY - CRADLE.L * Math.cos(th), CRADLE.zc]; }

// ── the doughnut ──
// It stands on its edge on the cradle's base, glazed face towards the operator's side (−z), touching ball 5.
const D0 = (() => {
  const yc = CRADLE.baseT + DONUT.R;
  const dy = yc - CRADLE.ballY, dx = Math.sqrt(Math.pow(DONUT.R + CRADLE.ballR, 2) - dy * dy);
  return [CRADLE.balls[4] - dx, yc, ZA];
})();
// the motion as tables over its own time t = S − S_CLACK: centre (x, z), heading turn φ (about +y), tilt α from the
// horizontal (90° = upright), spin ψ about its axis; the height comes from the supports (desk, cradle base, button)
const MOT = (() => {
  const dt = 1 / 2000;
  const V_SLIP = 67, V0 = 45, VH = 18, D_ROLL = 98, T_SLIP = 0.04;
  const A_ROLL = (V0 * V0 - VH * VH) / (2 * D_ROLL), T_ROLL = (V0 - VH) / A_ROLL;
  const T_HOOK = 0.9, KG = 1 / 520;                     // a gentle drift to the left, then the curl
  const ALPHA_T = 50 * D2R, OMEGA_T = 2 * Math.PI * 1.25;
  const tH = T_SLIP + T_ROLL, tT = tH + T_HOOK;
  // the Euler phase lasts until the press lands on TL.LIFTOFF − 5
  const S_PRESS = lccTime(TL.LIFTOFF - 5);
  const tF = S_PRESS - S_CLACK;
  const T_EULER = tF - tT;
  const n = Math.ceil((tF + 1.5) / dt) + 1;
  const X = new Float64Array(n), Z = new Float64Array(n), PHI = new Float64Array(n), AL = new Float64Array(n), PSI = new Float64Array(n), V = new Float64Array(n);
  let x = D0[0], z = D0[2], phi = 0, psi = 0;
  const speed = (t) => t < T_SLIP ? lerp(V_SLIP, V0, t / T_SLIP) : t < tH ? V0 - A_ROLL * (t - T_SLIP) : t < tT ? VH * Math.pow(1 - (t - tH) / T_HOOK, 1.6) : 0;
  const alphaE = (t) => ALPHA_T * Math.pow(Math.max(0, 1 - (t - tT) / T_EULER), 0.6);
  const omegaE = (t) => OMEGA_T * Math.pow(ALPHA_T / Math.max(alphaE(t), 0.035), 0.75);
  const turn = (t) => {
    if (t < tH) return KG * speed(t);
    if (t < tT) { const u = (t - tH) / T_HOOK; return lerp(KG * VH, OMEGA_T, Math.pow(u, 1.4)); }
    return t < tF ? omegaE(t) : 0;
  };
  const alpha = (t) => {
    if (t < tH) return 90 * D2R - (0.6 + 1.6 * Math.sin(t * 2.3) * smooth(0, 0.6, t)) * D2R * (1 - smooth(tH - 0.5, tH, t)) - 1.0 * D2R * smooth(tH - 0.6, tH, t);
    if (t < tT) { const u = (t - tH) / T_HOOK; return lerp(89 * D2R, ALPHA_T, u * u * (3 - 2 * u)); }
    return t < tF ? alphaE(t) : 0;
  };
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    const v = speed(t);
    X[i] = x; Z[i] = z; PHI[i] = phi; AL[i] = alpha(t); PSI[i] = psi; V[i] = v;
    // heading: −x turned by φ about +y (towards +z)
    const hx = -Math.cos(phi), hz = Math.sin(phi);
    x += hx * v * dt; z += hz * v * dt;
    phi += turn(t + dt / 2) * dt;
    const rRoll = DONUT.R * 0.96;
    psi += (t < tT ? -v / rRoll : t < tF ? -0.08 * turn(t) : 0) * dt;
  }
  return { dt, n, X, Z, PHI, AL, PSI, V, tH, tT, tF, T_EULER, S_PRESS, end: [X[Math.round(tT / dt)], Z[Math.round(tT / dt)]] };
})();
export const DONUT_MOT = MOT;
BUTTON.x = MOT.end[0]; BUTTON.z = MOT.end[1];
export const S_PRESS = MOT.S_PRESS;
// the guard: a clear flip-up cover over the button, hinged along x behind it (towards the turret), standing open
export const GUARD = { w: 7.6, l: 12.0, h: 3.2, hingeZ: BUTTON.z + 6.2, hingeY: 0.7, open: 112 * D2R };

function mot(t) {
  const M = MOT, f = clamp(t / M.dt, 0, M.n - 1.001), i = Math.floor(f), u = f - i;
  const L = (A) => A[i] + (A[i + 1] - A[i]) * u;
  return { x: L(M.X), z: L(M.Z), phi: L(M.PHI), alpha: L(M.AL), psi: L(M.PSI), v: L(M.V) };
}
// the button's cap: down by its travel at the press (it latches)
export function buttonDepth(S) { return BUTTON.travel * smooth(S_PRESS - 0.004, S_PRESS + 0.03, S); }
export const buttonLit = (S) => smooth(S_PRESS + 0.01, S_PRESS + 0.06, S);

// the doughnut's surface, sampled (its own frame: y = axis, glazed face +y)
const SURF = (() => {
  const pts = [];
  const NU = 144, NV = 64;
  for (let a = 0; a < NU; a++) for (let b = 0; b < NV; b++) {
    const u = a / NU * 2 * Math.PI, v = b / NV * 2 * Math.PI;
    const r = DONUT.Rc + DONUT.ar * Math.cos(v);
    pts.push(r * Math.cos(u), DONUT.az * Math.sin(v) * (Math.sin(v) < 0 ? 0.9 : 1), r * Math.sin(u), r);
  }
  return new Float64Array(pts);
})();
// orientation basis: the axis tilted from vertical by (90° − α) towards −(low side); low side n_low = rotY(φ)·(0,0,−1)
function basis(phi, alpha) {
  const nl = [-Math.sin(phi), 0, -Math.cos(phi)];       // rotY(φ) (0, 0, −1)
  const ca = Math.cos(alpha), sa = Math.sin(alpha);
  const a = [nl[0] * sa, ca, nl[2] * sa];               // the glazed face's normal
  const h = [-Math.cos(phi), 0, Math.sin(phi)];         // heading = up × n_low
  // e3 = h × a
  const e3 = [h[1] * a[2] - h[2] * a[1], h[2] * a[0] - h[0] * a[2], h[0] * a[1] - h[1] * a[0]];
  return { a, h, e3, nl };
}
// lift needed above the supports for a doughnut centred (horizontally) at (cx, cz) in the given pose
function support(cx, cz, phi, alpha, psi, S) {
  const B = basis(phi, alpha);
  const cp = Math.cos(psi), sp = Math.sin(psi);
  const depth = buttonDepth(S);
  let need = -1e9;
  for (let k = 0; k < SURF.length; k += 4) {
    // spin about the local y axis, then into the world
    const lx = SURF[k] * cp + SURF[k + 2] * sp, ly = SURF[k + 1], lz = -SURF[k] * sp + SURF[k + 2] * cp;
    const wx = B.h[0] * lx + B.a[0] * ly + B.e3[0] * lz, wy = B.h[1] * lx + B.a[1] * ly + B.e3[1] * lz, wz = B.h[2] * lx + B.a[2] * ly + B.e3[2] * lz;
    const px = cx + wx, pz = cz + wz;
    let floor = 0;
    if (px > CRADLE.x0 && px < CRADLE.x1 && Math.abs(pz - CRADLE.zc) < CRADLE.zHalf) floor = CRADLE.baseT;
    const rb = Math.hypot(px - BUTTON.x, pz - BUTTON.z);
    if (rb < BUTTON.r) floor = Math.max(floor, capTop(rb) - depth);
    need = Math.max(need, floor - wy);
  }
  return need;
}
// the height table (smoothed a touch: the sampled surface gives a little grain)
const HT = (() => {
  const dt = 1 / 500, n = Math.ceil((MOT.tF + 1.5) / dt) + 1, H = new Float64Array(n);
  for (let i = 0; i < n; i++) { const t = i * dt, m = mot(t); H[i] = support(m.x, m.z, m.phi, m.alpha, m.psi, S_CLACK + t); }
  const H2 = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -2; j <= 2; j++) { const k = clamp(i + j, 0, n - 1); const q = 1 - Math.abs(j) / 3; s += H[k] * q; w += q; } H2[i] = Math.max(s / w, H[i] - 0.02); }
  return { dt, n, H: H2 };
})();
export function donutState(S) {
  const t = Math.max(0, S - S_CLACK);
  const m = mot(t);
  const f = clamp(t / HT.dt, 0, HT.n - 1.001), i = Math.floor(f), y = HT.H[i] + (HT.H[i + 1] - HT.H[i]) * (f - i);
  const B = basis(m.phi, m.alpha);
  const phase = S < S_CLACK ? 'stand' : t < MOT.tH ? 'roll' : t < MOT.tT ? 'curl' : t < MOT.tF ? 'spin' : 'flat';
  return { pos: [m.x, y, m.z], basis: B, psi: m.psi, alpha: m.alpha, phi: m.phi, v: m.v, phase, t };
}

// ── the countdown clock: holding at T−5 until the press, then running to liftoff ──
export const F_PRESS = TL.LIFTOFF - 5;
export function countdown(F) {
  if (F < F_PRESS) return { hold: true, T: 5, blink: (Math.floor((F - L_START) * 2) % 2) === 0 };
  return { hold: false, T: Math.max(0, TL.LIFTOFF - F), blink: false };
}
// "AUTO SEQUENCE START": the screens switch over just after the press
export const startK = (F) => smooth(F_PRESS + 0.05, F_PRESS + 0.25, F);

// ── events (screen time) for the shots and the sound ──
export const EV = (() => {
  const s = (S) => screenOfLcc(S);
  const e = {
    pop: s(S_POP), clack: s(S_CLACK), stepDown: 0, curl: s(S_CLACK + MOT.tH), spin: s(S_CLACK + MOT.tT), press: s(S_PRESS),
  };
  // the doughnut's rim leaves the cradle's base
  for (let t = 0; t < MOT.tH; t += 0.002) { const m = mot(t); if (m.x - DONUT.R * 0.2 < CRADLE.x0) { e.stepDown = s(S_CLACK + t); break; } }
  e.ric = RIC.segs.filter(g => g.kind === 'fly').map(g => s(S_CLACK + g.t0 + g.T));
  return e;
})();
