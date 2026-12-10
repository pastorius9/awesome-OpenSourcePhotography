// The ground of the Moon shots (site metres: x east, y up, z away from the Earth): the second film's regolith —
// craters from 30 cm to 200 m, swells, ripples and grains — except in the landing field round the chain, which is
// level (its grain is only shaded; the gentle swells are kept at 15 %). Pure maths, shared by the layout and the set.
import { smooth } from '../util.js';

export const RMOON_M = 1737400;
// the landing field: flat inside r0, the full relief beyond r1
export const FLAT = { c: [4.5, -6.0], r0: 18, r1: 38 };
export const GROUND_GLSL = /* glsl */`
  float ch2(vec2 p, float S, float seed){
    vec2 c = floor(p / S); float h = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      ivec2 ic = ivec2(c) + ivec2(i, j);
      float e = ih2(ic + ivec2(int(seed), 7));
      if (e > 0.5) continue;
      vec2 cp = (vec2(ic) + vec2(ih2(ic + ivec2(3, int(seed))), ih2(ic + ivec2(int(seed), 11)))) * S;
      float r = S * (0.15 + 0.35 * pow(ih2(ic + ivec2(13, int(seed))), 2.0));
      float d = length(p - cp) / r;
      if (d > 2.0) continue;
      float bowl = d < 1.0 ? (d * d - 1.0) * 0.22 : 0.0;
      float rim = 0.07 * exp(-(d - 1.0) * (d - 1.0) * 12.0);
      h += (bowl + rim) * r * mix(0.35, 1.0, ih2(ic + ivec2(17, 5)));
    }
    return h;
  }
  float vn2(vec2 p){ vec2 i = floor(p), f = p - i; vec2 u = f * f * (3.0 - 2.0 * f); ivec2 c = ivec2(i);
    return mix(mix(ih2(c), ih2(c + ivec2(1, 0)), u.x), mix(ih2(c + ivec2(0, 1)), ih2(c + ivec2(1, 1)), u.x), u.y); }
  float flatMask(vec2 p){ return smoothstep(${FLAT.r0.toFixed(1)}, ${FLAT.r1.toFixed(1)}, length(p - vec2(${FLAT.c[0].toFixed(2)}, ${FLAT.c[1].toFixed(2)}))); }
  // the relief: craters and swells everywhere but the landing field; its grain (the fine octaves) only in the
  // shading there (grain 1) or also in the geometry (grain 0: the field stays level for the things standing on it)
  float siteH(vec2 p, float lod, float grain){
    float m = flatMask(p);
    float h = 0.0;
    if (m > 0.0) {
      h += ch2(p, 160.0, 31.0) + ch2(p, 40.0, 57.0) + ch2(p, 9.0, 83.0);
      if (lod < 2.0) h += ch2(p, 1.6, 101.0);
      if (lod < 0.4) h += ch2(p, 0.32, 131.0);
      h *= m;
    }
    float mLo = max(m, 0.15), mHi = mix(m, 1.0, grain);
    float a = 0.5, f = 0.7, n = 0.0;
    for (int k = 0; k < 9; k++) { if (f * lod > 3.0) break; n += a * (k >= 3 ? mHi : mLo) * (vn2(p * f + float(k) * 7.1) - 0.5); f *= 2.1; a *= 0.5; }
    h += n * 0.35;
    float r = length(p);
    return h * smoothstep(1500.0, 1100.0, r) - r * r / (2.0 * ${RMOON_M.toFixed(1)});
  }
  float siteG(vec2 p, float lod){ return siteH(p, lod, 0.0); }
  float siteN(vec2 p, float lod){ return siteH(p, lod, 1.0); }
`;

// ── CPU twin ──
const ihash = (x) => { x = (x ^ (x >>> 16)) >>> 0; x = Math.imul(x, 0x7feb352d) >>> 0; x = (x ^ (x >>> 15)) >>> 0; x = Math.imul(x, 0x846ca68b) >>> 0; return (x ^ (x >>> 16)) >>> 0; };
const ih2 = (cx, cy) => (ihash(((cx >>> 0) ^ ihash(((cy >>> 0) + 0x85ebca6b) >>> 0)) >>> 0) >>> 8) / 16777216;
function ch2(px, py, S, seed) {
  const cx0 = Math.floor(px / S), cy0 = Math.floor(py / S); let h = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const icx = cx0 + i, icy = cy0 + j;
    if (ih2(icx + seed, icy + 7) > 0.5) continue;
    const cpx = (icx + ih2(icx + 3, icy + seed)) * S, cpy = (icy + ih2(icx + seed, icy + 11)) * S;
    const r = S * (0.15 + 0.35 * Math.pow(ih2(icx + 13, icy + seed), 2));
    const d = Math.hypot(px - cpx, py - cpy) / r;
    if (d > 2) continue;
    const bowl = d < 1 ? (d * d - 1) * 0.22 : 0, rim = 0.07 * Math.exp(-(d - 1) * (d - 1) * 12);
    h += (bowl + rim) * r * (0.35 + 0.65 * ih2(icx + 17, icy + 5));
  }
  return h;
}
function vn2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = ih2(ix, iy), b = ih2(ix + 1, iy), c = ih2(ix, iy + 1), d = ih2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
export const flatMask = (x, z) => smooth(FLAT.r0, FLAT.r1, Math.hypot(x - FLAT.c[0], z - FLAT.c[1]));
export function groundY(x, z, lod = 0.002) {
  const m = flatMask(x, z);
  let h = 0;
  if (m > 0) {
    h = ch2(x, z, 160, 31) + ch2(x, z, 40, 57) + ch2(x, z, 9, 83);
    if (lod < 2) h += ch2(x, z, 1.6, 101);
    if (lod < 0.4) h += ch2(x, z, 0.32, 131);
    h *= m;
  }
  const mLo = Math.max(m, 0.15);
  let a = 0.5, f = 0.7, n = 0;
  for (let k = 0; k < 9; k++) { if (f * lod > 3) break; n += a * (k >= 3 ? m : mLo) * (vn2(x * f + k * 7.1, z * f + k * 7.1) - 0.5); f *= 2.1; a *= 0.5; }
  const r = Math.hypot(x, z);
  return (h + n * 0.35) * (r > 1100 ? Math.max(0, (1500 - r) / 400) : 1) - r * r / (2 * RMOON_M);
}
// the ground's normal (finite differences)
export function groundN(x, z, e = 0.02) {
  const h0 = groundY(x, z), hx = groundY(x + e, z), hz = groundY(x, z + e);
  const nx = -(hx - h0) / e, nz = -(hz - h0) / e, l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}
