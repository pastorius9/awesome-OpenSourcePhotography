// CHAIN REACTION II — the world plan (surface set, metres, y up).
// The house's front wall is the plane z = 0 (garden on +z). The kitchen table stands against that wall under an
// open window; a sugar cube flicked out of it lands on a 30 cm domino on the garden path. From there a line of
// dominoes, each 1.5 × taller than the last (Whitehead's ratio), runs out across the garden, the valley, the
// mountains, and on across the continent (space set) to a 5 000 km slab.
import * as THREE from 'three';
import { makeNoise } from './noise.js';

export const G = 9.81;
const D2R = Math.PI / 180;

// morning sun: elevation 28°, shining in through the kitchen window (light travels towards −z, a little −x)
export const SUN_EL = 28 * D2R, SUN_AZ = 32 * D2R;
export const SUN_DIR = new THREE.Vector3(-Math.sin(SUN_AZ) * Math.cos(SUN_EL), -Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL)).normalize();

// ── house and kitchen ──
export const HOUSE = { x0: -5.4, x1: 5.4, z1: 0, depth: 8.6, wallT: 0.28, plinth: 0.32, eaves: 5.9, ridge: 8.9 };
export const WINDOW = { x0: -0.64, x1: 0.64, y0: 1.13, y1: 2.28 };          // opening in the front wall
export const TABLE = { x: 0, y: 1.07, z: -0.73, w: 1.40, d: 0.90 };          // table top centre (kitchen group origin)
// kitchen content is modelled in centimetres in "table coordinates": x right, y up from the table top, z towards
// the window. kitchenToWorld maps them into the surface set.
export const KSCALE = 0.01;
export const kitchenToWorld = (x, y, z) => [TABLE.x + x * KSCALE, TABLE.y + y * KSCALE, TABLE.z + z * KSCALE];
export const worldToKitchen = (x, y, z) => [(x - TABLE.x) / KSCALE, (y - TABLE.y) / KSCALE, (z - TABLE.z) / KSCALE];

// ── the growing line ──
export const LINE = { h0: 0.30, ratio: 1.5, n: 42, wR: 0.5, tR: 0.156, gapR: 0.543, start: [0.0, 0.0, 0.56] };
// heading (radians from +z towards +x) along the line: a meander that repeats at every scale (log-periodic)
export function heading(s) { return 0.40 * Math.sin(1.32 * Math.log(1 + s / 4.0) + 0.0) - 0.06 * Math.log(1 + s / 400); }

// path table (arc length → x, z, heading), adaptive steps up to 9 000 km
const PATH = (() => {
  const S = [0], X = [LINE.start[0]], Z = [LINE.start[2]], PSI = [heading(0)];
  let s = 0, x = LINE.start[0], z = LINE.start[2];
  while (s < 9.0e6) {
    const ds = Math.max(0.005, s * 0.0015);
    const psi = heading(s + ds / 2);
    x += Math.sin(psi) * ds; z += Math.cos(psi) * ds; s += ds;
    S.push(s); X.push(x); Z.push(z); PSI.push(heading(s));
  }
  return { S: Float64Array.from(S), X: Float64Array.from(X), Z: Float64Array.from(Z), PSI: Float64Array.from(PSI) };
})();
export function pathAt(s) {
  const S = PATH.S; let lo = 0, hi = S.length - 1;
  if (s <= 0) return { x: PATH.X[0] + Math.sin(PATH.PSI[0]) * s, z: PATH.Z[0] + Math.cos(PATH.PSI[0]) * s, psi: PATH.PSI[0] };
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
  const u = (s - S[lo]) / (S[hi] - S[lo]);
  return { x: PATH.X[lo] + (PATH.X[hi] - PATH.X[lo]) * u, z: PATH.Z[lo] + (PATH.Z[hi] - PATH.Z[lo]) * u, psi: PATH.PSI[lo] + (PATH.PSI[hi] - PATH.PSI[lo]) * u };
}

// ── terrain (heightmap generated once, sampled bilinearly on the CPU and in shaders) ──
export const TERRAIN = { size: 96000, res: 1024 };    // metres across, texels
let _terrain = null;
export function terrain() {
  if (_terrain) return _terrain;
  const N = TERRAIN.res, SZ = TERRAIN.size, nz = makeNoise(11), nz2 = makeNoise(23);
  const data = new Float32Array(N * N);
  const fn = (x, z) => {
    const r = Math.hypot(x, z - 300);
    // valley floor: flat around the house, gently undulating fields further out
    let h = 0;
    const und = smooth(250, 900, r);
    h += und * (6 * nz.fbm2(x / 700, z / 700, 3) + 3 * nz.fbm2(x / 180, z / 180, 2));
    // foothills and mountains, warped ridged noise; heights grow with distance from the valley
    const wx = x + 2500 * nz2.fbm2(x / 9000, z / 9000, 3), wz = z + 2500 * nz2.fbm2(x / 9000 + 7.1, z / 9000 - 3.3, 3);
    const hills = smooth(700, 4000, r);
    const mount = smooth(3000, 11000, r);
    h += hills * (220 * (0.5 + 0.5 * nz.fbm2(wx / 2200, wz / 2200, 4)) + 380 * nz.ridged2(wx / 3800, wz / 3800, 5));
    h += mount * (2700 * Math.pow(nz.ridged2(wx / 11000 + 3.7, wz / 11000 - 1.9, 7), 1.35) + 600 * (0.5 + 0.5 * nz.fbm2(wx / 16000, wz / 16000, 3)));
    // keep the sun's side (+z, +x) lower so the morning sun clears the ridges from the garden
    const sunSide = smooth(-0.2, 0.9, (x * Math.sin(SUN_AZ) + z * Math.cos(SUN_AZ)) / Math.max(r, 1));
    h *= 1 - 0.45 * sunSide * smooth(2000, 9000, r) * (1 - smooth(14000, 30000, r));
    // the garden is level
    h *= smooth(70, 190, Math.hypot(x, z - 10));
    return h;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) - 0.5) * SZ, z = (j / (N - 1) - 0.5) * SZ;
    data[j * N + i] = fn(x, z);
  }
  const sample = (x, z) => {
    const fx = (x / SZ + 0.5) * (N - 1), fz = (z / SZ + 0.5) * (N - 1);
    const i0 = Math.max(0, Math.min(N - 2, Math.floor(fx))), j0 = Math.max(0, Math.min(N - 2, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - i0)), v = Math.min(1, Math.max(0, fz - j0));
    const a = data[j0 * N + i0], b = data[j0 * N + i0 + 1], c = data[(j0 + 1) * N + i0], d = data[(j0 + 1) * N + i0 + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  _terrain = { N, SZ, data, sample, fn };
  return _terrain;
}
export function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ── the dominoes of the growing line (surface part: those whose base lies within the terrain) ──
// Each domino: h, w, t; s = arc length of its FRONT-bottom edge (the pivot); pivot position; heading.
export function lineDominoes() {
  const T = terrain();
  const out = [];
  let s = 0;
  for (let i = 0; i < LINE.n; i++) {
    const h = LINE.h0 * Math.pow(LINE.ratio, i), w = h * LINE.wR, t = h * LINE.tR;
    if (i === 0) s = t; else s += out[i - 1].h * LINE.gapR + t;
    const p = pathAt(s);
    const onMap = Math.abs(p.x) < T.SZ / 2 - 500 && Math.abs(p.z) < T.SZ / 2 - 500;
    out.push({ i, h, w, t, s, x: p.x, z: p.z, psi: p.psi, y: onMap ? T.sample(p.x, p.z) : 0, onMap });
  }
  return out;
}

// landmarks along the line
export const ROAD = { s: 300 };          // country road crossing (with the railway level crossing)
export const RAIL = { s0: 120, s1: 900 };  // the railway follows the line through the valley
