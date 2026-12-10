// CHAIN REACTION II — the ending's kinematics. In the kitchen (table coordinates, cm): the desk orrery on the
// windowsill and the moth that clips its Moon; the sugar cube coming home through the window into the tea. In the
// surface set (metres): the fireball over the valley.
import * as THREE from 'three';
import * as TL from './timeline.js';
import * as L from './layout.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = TL.smooth;

// ── the orrery (props.orrery, s = 0.62, standing on the sill) ──
export const ORR = { x: -44, y: 6.0, z: 57, s: 0.62 };
export const BUMP_F = 83.25;
const S77 = TL.worldTime(77);
// earth arm pointing into the room, the Moon between the Earth and the window (the match cut's set-up)
const AE0 = Math.PI / 2 + 0.25, AM0 = Math.PI - 0.25 + 0.35;
const WHIRL = 15.5, WK = 0.85;
export function orreryPose(F, S = TL.worldTime(F)) {
  const ds = S - S77;
  const aE = AE0 + 0.05 * ds;
  let aM = AM0 + 0.11 * ds, wob = 0, eKick = 0;
  const t = F - BUMP_F;
  if (t > 0) {
    aM += WHIRL * (1 - Math.exp(-t * WK));
    wob = 0.2 * Math.exp(-t * 2.2) * Math.sin(t * 34);
    eKick = 0.06 * (1 - Math.exp(-t * 3)) + 0.012 * Math.exp(-t * 2) * Math.sin(t * 19);
  }
  return { arms: [aE + eKick, 2.3 + S * 0.08, 4.3 + S * 0.02], aE: aE + eKick, aM, wob };
}
const ry = (x, y, z, a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
// ball centres (table cm)
export function orreryBalls(F, S = TL.worldTime(F)) {
  const p = orreryPose(F, S), s = ORR.s;
  const e = ry(9 * s, 12.2 * s, 0, p.aE);
  const ml = ry(2.6 * s, 1.1 * s, 0, p.aM);
  const m = ry(9 * s + ml[0], 11.2 * s + ml[1], ml[2], p.aE);
  const at = (v) => [ORR.x + v[0], ORR.y + v[1], ORR.z + v[2]];
  // the Moon's direction of travel (horizontal unit vector)
  const phi = p.aE + p.aM;
  return { earth: at(e), moon: at(m), bulb: [ORR.x, ORR.y + 16.2 * s, ORR.z], tan: [-Math.sin(phi), 0, -Math.cos(phi)], phi };
}

// ── the moth: perched on the window frame; takes off for the bulb, circles it, clips the Moon, flutters out ──
export const MOTH = { perch: [-60.5, 26, 62.9], perchRot: [-1.45, 0, 0.25], takeoff: 80.95, exitF: 85.6 };
const MOTH_PATH = (() => {
  const B = orreryBalls(BUMP_F).bulb, hit = orreryBalls(BUMP_F), M = hit.moon, t = hit.tan;
  const w = [t[2], 0, -t[0]];                 // horizontal, across the Moon's path
  const P0 = MOTH.perch;
  const add = (a, ...vs) => { const o = a.slice(); for (const [v, k] of vs) { o[0] += v[0] * k; o[1] += v[1] * k; o[2] += v[2] * k; } return o; };
  const K = [
    [80.95, P0],
    [81.30, add(P0, [[2.0, -3.0, -3.6], 1])],
    [81.75, add(B, [[-4.8, 3.2, -2.0], 1])],
    [82.20, add(B, [[-1.2, 4.2, -4.6], 1])],
    [82.62, add(B, [[3.8, 2.4, -2.8], 1])],
    [82.98, add(M, [t, -3.4], [[0, 1.3, 0], 1], [w, 0.8])],
    [BUMP_F, add(M, [t, -0.2], [[0, 0.55, 0], 1], [w, 1.05])],
    [83.62, add(M, [t, 2.2], [[0, 2.6, 0], 1], [w, 2.0])],
    [84.10, add(M, [t, 4.0], [[0, 6.0, 0], 1], [w, 1.0])],
    [84.70, add(B, [[-6, 13, 4], 1])],
    [85.60, [-30, 40, 95]],
  ];
  return K;
})();
function catmull(K, F) {
  const n = K.length;
  if (F <= K[0][0]) return K[0][1].slice();
  if (F >= K[n - 1][0]) return K[n - 1][1].slice();
  let i = 0; while (F > K[i + 1][0]) i++;
  const P = (j) => K[Math.max(0, Math.min(n - 1, j))];
  const [t0, p0] = P(i - 1), [t1, p1] = P(i), [t2, p2] = P(i + 1), [t3, p3] = P(i + 2);
  const h = t2 - t1, u = (F - t1) / h, u2 = u * u, u3 = u2 * u;
  const out = [];
  for (let k = 0; k < 3; k++) {
    const m1 = i === 0 ? 0 : (p2[k] - p0[k]) / (t2 - t0) * h;
    const m2 = i + 2 >= n ? 0 : (p3[k] - p1[k]) / (t3 - t1) * h;
    out.push((2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2);
  }
  return out;
}
// erratic flutter on top of the path (cm), fading in after take-off and out at the hit
function jitter(F) {
  const a = smooth(MOTH.takeoff, MOTH.takeoff + 0.4, F) * (1 - 0.8 * Math.exp(-Math.pow((F - BUMP_F) / 0.12, 2)));
  return [a * (0.35 * Math.sin(F * 23.1) + 0.2 * Math.sin(F * 37.7 + 1)), a * (0.45 * Math.sin(F * 19.3 + 2) + 0.2 * Math.sin(F * 41.3)), a * (0.35 * Math.sin(F * 29.9 + 4) + 0.15 * Math.sin(F * 47.1 + 3))];
}
export function mothPos(F) { const p = catmull(MOTH_PATH, F), j = jitter(F); return [p[0] + j[0], p[1] + j[1], p[2] + j[2]]; }
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
// pose: position (table cm), orientation (quaternion in table space), wing phase (cycles) and spread
export function mothPose(F, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), phase: 0, spread: 0, visible: true }) {
  out.visible = F < MOTH.exitF;
  const perchQ = _qa.setFromEuler(new THREE.Euler(...MOTH.perchRot));
  if (F < MOTH.takeoff) {
    out.pos = MOTH.perch.slice(); out.quat.copy(perchQ);
    // resting: wings folded, a slow fan; a few quick strokes just before take-off
    const warm = smooth(MOTH.takeoff - 0.55, MOTH.takeoff, F);
    out.phase = 0.25 + 0.03 * Math.sin(F * 0.7) + warm * (F - (MOTH.takeoff - 0.55)) * 9;
    out.spread = warm * 0.8;
    return out;
  }
  const p = mothPos(F), dt = 1 / 120;
  const pa = mothPos(F - dt), pb = mothPos(F + dt);
  const v = [(pb[0] - pa[0]) / (2 * dt), (pb[1] - pa[1]) / (2 * dt), (pb[2] - pa[2]) / (2 * dt)];
  const acc = [(pb[0] - 2 * p[0] + pa[0]) / (dt * dt), (pb[1] - 2 * p[1] + pa[1]) / (dt * dt), (pb[2] - 2 * p[2] + pa[2]) / (dt * dt)];
  // heading along the horizontal velocity, body pitched up (moths fly nose-high), banked into the turn
  const hv = Math.hypot(v[0], v[2]) || 1;
  _z.set(v[0] / hv, 0, v[2] / hv);
  const pitch = 0.35 + 0.5 * Math.atan2(v[1], hv) * 0.5;
  const lat = (acc[0] * _z.z - acc[2] * _z.x);           // sideways acceleration (cm/s²), positive to the left
  const bank = Math.max(-0.9, Math.min(0.9, lat * 0.0016));
  _y.set(0, 1, 0);
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  _qb.setFromRotationMatrix(_m);
  _qb.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, 0, -bank, 'YXZ')));
  // tumble at the hit
  const th = F - BUMP_F;
  if (th > 0) _qb.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.3, 0.2, 1).normalize(), 1.4 * Math.exp(-th * 4) * Math.sin(th * 14)));
  const k = smooth(MOTH.takeoff, MOTH.takeoff + 0.25, F);
  out.pos = p; out.quat.copy(perchQ).slerp(_qb, k);
  // wing beat: 14 strokes a second on screen (a high-speed look), a missed stroke at the hit
  out.phase = 0.25 + (F - (MOTH.takeoff - 0.55)) * 9 + 0.55 * 9 + (F - MOTH.takeoff) * 5 + (th > 0 ? -0.2 * (1 - Math.exp(-th * 5)) : 0);
  out.spread = 1;
  return out;
}

// ── the sugar cube comes home: in through the window (dark now, glazed caramel), "tink" on the near rim, "plop" ──
// Real (world-time) ballistics, played in the slow-motion passage around the plop.
const W = (x, y, z) => new THREE.Vector3(...L.kitchenToWorld(x, y, z));
const K = TL.K;
export const HOME = (() => {
  const cup = K.cup;
  const F_in = 96.95;                                  // the cube appears at the window
  const S_in = TL.worldTime(F_in);
  const g = L.G;
  const pIn = new THREE.Vector3(0.21, 1.86, 0.40);
  const pRim = W(cup.x - 0.6, cup.rimY + TL.CUBE * 0.62, cup.z + cup.rimR - 0.35);
  const T1 = 0.155;
  const v1 = pRim.clone().sub(pIn).divideScalar(T1); v1.y += 0.5 * g * T1;
  // bounce off the rim: up a little and in towards the middle of the cup
  const pPlop = W(cup.x - 1.1, cup.rimY - 1.15 + TL.CUBE * 0.3, cup.z - 0.4);
  const apex = pRim.y + 0.022;
  const vy = Math.sqrt(2 * g * (apex - pRim.y)), T2 = vy / g + Math.sqrt(2 * (apex - pPlop.y) / g);
  const v2 = new THREE.Vector3((pPlop.x - pRim.x) / T2, vy, (pPlop.z - pRim.z) / T2);
  const S_rim = S_in + T1, S_plop = S_rim + T2;
  return { F_in, S_in, pIn, pRim, T1, v1, pPlop, T2, v2, S_rim, S_plop, g };
})();
// screen time of a world time (inverse of TL.worldTime, by bisection)
export function screenTime(S) { let a = 0, b = TL.DURATION; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (TL.worldTime(m) < S) a = m; else b = m; } return (a + b) / 2; }
HOME.F_rim = screenTime(HOME.S_rim);
HOME.F_plop = screenTime(HOME.S_plop);
// the plop: where it lands on the tea surface (tea-disc local cm: the disc is rotated −90° about x inside the cup,
// which itself is turned 0.5 rad about y)
{
  const c = K.cup, [px, , pz] = L.worldToKitchen(HOME.pPlop.x, HOME.pPlop.y, HOME.pPlop.z);
  const dx = px - c.x, dz = pz - c.z, a = -0.5;
  const lx = dx * Math.cos(a) + dz * Math.sin(a), lz = -dx * Math.sin(a) + dz * Math.cos(a);
  TL.setPlop({ F: HOME.F_plop, x: lx, y: -lz });
}
const _q1 = new THREE.Quaternion(), _ax = new THREE.Vector3();
export function cubeHome(F, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: true }) {
  const S = TL.worldTime(F), H = HOME, g = H.g;
  let p;
  if (S < H.S_rim) {
    const t = S - H.S_in;
    p = H.pIn.clone().addScaledVector(H.v1, t); p.y -= 0.5 * g * t * t;
    out.quat.setFromAxisAngle(_ax.set(0.5, 0.2, 0.84).normalize(), t * 24 + 0.6);
  } else if (S < H.S_plop) {
    const t = S - H.S_rim;
    p = H.pRim.clone().addScaledVector(H.v2, t); p.y -= 0.5 * g * t * t;
    out.quat.setFromAxisAngle(_ax.set(0.5, 0.2, 0.84).normalize(), H.T1 * 24 + 0.6).multiply(_q1.setFromAxisAngle(_ax.set(1, 0, 0.4).normalize(), -t * 38));
  } else {
    // sinks, slowing
    const t = S - H.S_plop;
    p = H.pPlop.clone(); p.y -= 0.035 * (1 - Math.exp(-t * 9));
    out.quat.setFromAxisAngle(_ax.set(0.5, 0.2, 0.84).normalize(), H.T1 * 24 + 0.6).multiply(_q1.setFromAxisAngle(_ax.set(1, 0, 0.4).normalize(), -H.T2 * 38 - 0.4 * (1 - Math.exp(-t * 6))));
  }
  out.pos = [p.x, p.y, p.z];
  out.visible = F >= H.F_in - 0.5 && S < H.S_plop + 0.4;
  return out;
}

// ── the fireball over the valley (surface metres): seen from the hills north of the line, looking south across
// the leaning giants to the mountains; it lights up high in the east and falls across the sky towards home ──
export const METEOR = {
  setup(cx, cz, hOff, yawDeg, pitch = 9, focal = 24) {
    const a = yawDeg * Math.PI / 180, T = L.terrain();
    this.C = [cx, T.sample(cx, cz) + hOff, cz];
    this.h0 = [Math.cos(a), 0, Math.sin(a)]; this.rt = [-this.h0[2], 0, this.h0[0]];
    this.pitch = pitch; this.focal = focal; this.yawOff = 0;
    const P = (fw, right, up) => [this.C[0] + this.h0[0] * fw + this.rt[0] * right, this.C[1] + up, this.C[2] + this.h0[2] * fw + this.rt[2] * right];
    this.A = P(60000, -36000, 33000); this.B = P(48000, 17000, 9000);
    this.treesAt = [Math.round((this.C[0] + this.h0[0] * 1800) / 100) * 100, Math.round((this.C[2] + this.h0[2] * 1800) / 100) * 100];
    return this;
  },
  F0: 92.35, T: 2.7,
};
METEOR.setup(5200, 2600, 120, 196);
globalThis.__METEOR = METEOR;
export function meteorState(F) {
  const M = METEOR, t = F - M.F0;
  if (t < 0) return null;
  const at = (tt) => { const u = Math.min(tt, M.T * 1.15) / M.T; const e = u * (1.12 - 0.12 * u);   // slowing a little
    return [M.A[0] + (M.B[0] - M.A[0]) * e, M.A[1] + (M.B[1] - M.A[1]) * e, M.A[2] + (M.B[2] - M.A[2]) * e]; };
  const tf = M.T * 0.78, tEnd = M.T * 1.02;
  const flare = Math.exp(-Math.pow((t - tf) / 0.09, 2));
  const life = smooth(0, 0.12, t) * (1 - smooth(M.T * 0.86, tEnd, t));
  // it ablates unevenly: a quick flicker on top of the burn
  const flick = 1 + 0.16 * Math.sin(t * 47.0) * Math.sin(t * 13.3 + 1.0) + 0.1 * Math.sin(t * 91.0 + 2.0);
  return {
    at, now: t, tHead: Math.min(t, tEnd), tEnd, flareT: tf, len: 3.4,
    // the train: thin and hot at the head, spreading with age; a knot of smoke where it flared
    width: (a, tt) => (210 + 950 * Math.pow(Math.max(0, a), 0.6)) * (1 + 1.1 * Math.exp(-Math.pow((tt - tf) / 0.07, 2)) * smooth(0, 0.5, a)),
    drift: [3, -6, 8],
    hot: life * (1 + 1.5 * flare) * flick, smoke: smooth(0, 0.6, t), head: life * (1 + 2.8 * flare) * flick,
    sparks: smooth(0.1, 0.4, t),
  };
}
