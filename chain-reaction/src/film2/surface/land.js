// Land use of the valley, evaluated identically on the CPU (tree placement) and in shaders (terrain colour):
// a 256² random table sampled with exact texel fetches + smooth interpolation (value noise), a warped patchwork
// of fields with hedgerows, forests, and the country road that crosses the line at the "domino crossing".
import * as THREE from 'three';
import * as L from '../layout.js';

const N = 256;
const TBL = (() => { const a = new Float32Array(N * N); let s = 20240607; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; } return a; })();
export const landTex = (() => {
  const t = new THREE.DataTexture(TBL, N, N, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
})();
const wrap = (i) => ((i % N) + N) % N;
const at = (x, y) => TBL[wrap(y) * N + wrap(x)];
export function tn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
export function tfbm(x, y, oct) { let s = 0, a = 0.5; for (let i = 0; i < oct; i++) { s += a * tn(x, y); x = x * 2.03 + 17.3; y = y * 2.03 + 9.1; a *= 0.5; } return s; }

// ── the road: a gently curving country road crossing the line (perpendicular) at s = ROAD_S ──
// centre line P(u) = cross + dir·u + nrm·o(u); u: metres along the road (east +), nrm: the line's heading there
export const ROAD_S = 362;
export const ROAD = (() => {
  const c = L.pathAt(ROAD_S);
  const nrm = [Math.sin(c.psi), Math.cos(c.psi)], dir = [nrm[1], -nrm[0]];
  return { cross: [c.x, c.z], dir, nrm, psiLine: c.psi, width: 6.2 };
})();
export const roadO = (u) => 22 * Math.sin(u / 640) - 0.00007 * Math.max(0, Math.abs(u) - 300) ** 2;
export const roadO1 = (u) => 22 / 640 * Math.cos(u / 640) - 0.00014 * Math.sign(u) * Math.max(0, Math.abs(u) - 300);
export function roadPoint(u, lane = 0) {
  const o = roadO(u), o1 = roadO1(u), l = Math.hypot(1, o1);
  const tx = (ROAD.dir[0] + ROAD.nrm[0] * o1) / l, tz = (ROAD.dir[1] + ROAD.nrm[1] * o1) / l;   // tangent (east)
  const x = ROAD.cross[0] + ROAD.dir[0] * u + ROAD.nrm[0] * o, z = ROAD.cross[1] + ROAD.dir[1] * u + ROAD.nrm[1] * o;
  // lane > 0: to the left of the eastward direction (i.e. the right-hand lane for westbound traffic)
  return { x: x - tz * lane, z: z + tx * lane, tx, tz };
}
export function roadDist(x, z) {
  const px = x - ROAD.cross[0], pz = z - ROAD.cross[1];
  const u = px * ROAD.dir[0] + pz * ROAD.dir[1], n = px * ROAD.nrm[0] + pz * ROAD.nrm[1];
  return { d: Math.abs(n - roadO(u)) / Math.hypot(1, roadO1(u)), u };
}

// ── fields: warped patchwork (~160 × 115 m), hedgerows on most edges ──
export function field(x, z) {
  const wx = x + 140 * (tfbm(x / 900, z / 900, 2) - 0.5), wz = z + 140 * (tfbm(x / 900 + 37, z / 900 + 11, 2) - 0.5);
  const ang = 1.2 * (tn(x / 4000 + 3.3, z / 4000 + 7.7) - 0.5);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const qx = (ca * wx - sa * wz) / 160, qz = (sa * wx + ca * wz) / 115;
  const cx = Math.floor(qx), cz = Math.floor(qz), fx = qx - cx, fz = qz - cz;
  const id = at(cx, cz);
  const ex = Math.min(fx, 1 - fx) * 160, ez = Math.min(fz, 1 - fz) * 115;
  // hedge on this edge? (edge hash: the neighbour across the nearer edge)
  const nx = ex < ez ? (fx < 0.5 ? cx - 1 : cx + 1) : cx, nz = ex < ez ? cz : (fz < 0.5 ? cz - 1 : cz + 1);
  const eh = at(Math.min(cx, nx) * 7 + 3, Math.min(cz, nz) * 5 + (ex < ez ? 1 : 2));
  const hedge = eh > 0.28 ? Math.min(ex, ez) : 1e9;
  return { id, hedge, edge: Math.min(ex, ez) };
}
export function forest(x, z) {
  const v = tfbm(x / 650, z / 650, 4) + 0.18 * (tn(x / 160, z / 160) - 0.5);
  return v;
}
// distance from the line's corridor (the path), approximately: |x − path x at z| scaled by the heading
const PATHX = (() => { const n = 4000, a = new Float64Array(n); for (let i = 0; i < n; i++) { const z = i * 2.0; let lo = 0, hi = 9000; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (L.pathAt(m).z < z) lo = m; else hi = m; } a[i] = L.pathAt(lo).x; } return a; })();
export function corridor(x, z) { if (z < 0 || z > 7990) return 1e9; const f = z / 2.0, i = Math.floor(f), u = f - i; return Math.abs(x - (PATHX[i] * (1 - u) + PATHX[i + 1] * u)); }

// GLSL twins (needs: uniform sampler2D tLand; uniform vec2 uRoad[29];)
export const LAND_GLSL = /* glsl */`
  uniform sampler2D tLand;
  float lat(vec2 i){ return texelFetch(tLand, ivec2(mod(i, 256.0)), 0).r; }
  float ltn(vec2 p){ vec2 i = floor(p), f = p - i; vec2 u = f * f * (3.0 - 2.0 * f);
    float a = lat(i), b = lat(i + vec2(1.0, 0.0)), c = lat(i + vec2(0.0, 1.0)), d = lat(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
  float ltfbm(vec2 p, int oct){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * ltn(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; } return s; }
  // field: x = id (0..1), y = hedge distance (m, 1e9 if none), z = edge distance (m); q = local coords, dir
  vec3 lfield(vec2 p, out vec2 fq, out float fang){
    vec2 w = p + 140.0 * (vec2(ltfbm(p / 900.0, 2), ltfbm(p / 900.0 + vec2(37.0, 11.0), 2)) - 0.5);
    float ang = 1.2 * (ltn(p / 4000.0 + vec2(3.3, 7.7)) - 0.5);
    float ca = cos(ang), sa = sin(ang);
    vec2 q = vec2(ca * w.x - sa * w.y, sa * w.x + ca * w.y) / vec2(160.0, 115.0);
    vec2 c = floor(q), f = q - c;
    float id = lat(c);
    float ex = min(f.x, 1.0 - f.x) * 160.0, ez = min(f.y, 1.0 - f.y) * 115.0;
    vec2 n = ex < ez ? vec2(f.x < 0.5 ? c.x - 1.0 : c.x + 1.0, c.y) : vec2(c.x, f.y < 0.5 ? c.y - 1.0 : c.y + 1.0);
    float eh = lat(vec2(min(c.x, n.x) * 7.0 + 3.0, min(c.y, n.y) * 5.0 + (ex < ez ? 1.0 : 2.0)));
    float hedge = eh > 0.28 ? min(ex, ez) : 1e9;
    fq = f * vec2(160.0, 115.0); fang = ang;
    return vec3(id, hedge, min(ex, ez));
  }
  float lforest(vec2 p){ return ltfbm(p / 650.0, 4) + 0.18 * (ltn(p / 160.0) - 0.5); }
`;

// path x as a function of z (0 … 8190 m, 2 m steps) for shaders
export const pathXTex = (() => {
  const n = 4096, d = new Float32Array(n);
  for (let i = 0; i < n; i++) { const z = i * 2.0; d[i] = i < 3995 ? PATHX[Math.min(3999, i)] : PATHX[3999]; }
  const t = new THREE.DataTexture(d, n, 1, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
})();
// half-width of the strip kept clear for the falling line (grows with the slabs)
export const clearHalf = (z) => 0.17 * Math.max(0, z) + 14;
export const CORRIDOR_GLSL = /* glsl */`
  uniform sampler2D tPathX;
  float lcorridor(vec2 p){ if (p.y < 0.0 || p.y > 8180.0) return 1e9; float f = p.y / 2.0; float i = floor(f);
    float a = texelFetch(tPathX, ivec2(int(i), 0), 0).r, b = texelFetch(tPathX, ivec2(int(i) + 1, 0), 0).r; return abs(p.x - mix(a, b, f - i)); }
  float lclear(float z){ return 0.17 * max(0.0, z) + 14.0; }
`;
export function roadUniforms() { return { uRoadC: { value: new THREE.Vector2(...ROAD.cross) }, uRoadD: { value: new THREE.Vector2(...ROAD.dir) }, uRoadN: { value: new THREE.Vector2(...ROAD.nrm) } }; }
export const ROAD_GLSL = /* glsl */`
  uniform vec2 uRoadC, uRoadD, uRoadN;
  // distance to the road's centre line and the arc length along it
  vec2 lroad(vec2 p){ vec2 q = p - uRoadC; float u = dot(q, uRoadD), n = dot(q, uRoadN);
    float o = 22.0 * sin(u / 640.0) - 0.00007 * pow(max(0.0, abs(u) - 300.0), 2.0);
    float o1 = 22.0 / 640.0 * cos(u / 640.0) - 0.00014 * sign(u) * max(0.0, abs(u) - 300.0);
    return vec2(abs(n - o) / sqrt(1.0 + o1 * o1), u); }
`;
