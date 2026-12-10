// Procedural textures (no image files): wood, brushed metal, rope, paper, noise.
import * as THREE from 'three';

// ── noise ───────────────────────────────────────────────────────────────────
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function makeNoise(seed = 1) {
  const rnd = mulberry(seed);
  const p = new Uint8Array(512), g = new Float32Array(512);
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) { p[i] = perm[i & 255]; g[i] = rnd() * 2 - 1; }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  // 2D gradient-ish value noise (smooth), periodic in x with period px if given
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = g[p[p[X] + Y]], b = g[p[p[X + 1] + Y]], c = g[p[p[X] + Y + 1]], d = g[p[p[X + 1] + Y + 1]];
    const u = fade(xf), v = fade(yf);
    return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
  }
  function fbm(x, y, oct = 5, lac = 2.0, gain = 0.5) {
    let s = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += amp * n2(x * f, y * f); f *= lac; amp *= gain; }
    return s;
  }
  return { n2, fbm, rnd };
}

function tex(data, w, h, { srgb = false, repeat = true, format = THREE.RGBAFormat } = {}) {
  const t = new THREE.DataTexture(data, w, h, format, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// height field → tangent-space normal map
function normalFromHeight(hf, w, h, strength, wrap = true) {
  const out = new Uint8Array(w * h * 4);
  const H = (x, y) => {
    if (wrap) { x = (x + w) % w; y = (y + h) % h; } else { x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y)); }
    return hf[y * w + x];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4;
    out[i] = (nx * 0.5 + 0.5) * 255; out[i + 1] = (ny * 0.5 + 0.5) * 255; out[i + 2] = (nz * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  return out;
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ── wood ────────────────────────────────────────────────────────────────────
// Grain runs along +u (texture x). planks: number of planks across v (0 = single board).
export function woodTextures({ w = 1024, h = 1024, seed = 3, light = [0.62, 0.43, 0.27], dark = [0.36, 0.22, 0.12], ringFreq = 26, planks = 0, knots = 2, rough = [0.42, 0.62], stretch = 10, seams = 0.0, ringAmp = 0.55, warp = 2.2 } = {}) {
  const N = makeNoise(seed);
  const col = new Uint8Array(w * h * 4), rgh = new Uint8Array(w * h * 4), hf = new Float32Array(w * h);
  const plankOffsets = [];
  const np = Math.max(1, planks);
  for (let i = 0; i < np; i++) plankOffsets.push([N.rnd() * 100, N.rnd() * 100, 0.85 + N.rnd() * 0.3, N.rnd()]);
  const knotList = [];
  for (let i = 0; i < knots; i++) knotList.push([N.rnd(), N.rnd(), 0.004 + N.rnd() * 0.01]);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const pi = planks ? Math.min(np - 1, Math.floor(v * np)) : 0;
    const [ox, oy, tone, shift] = plankOffsets[pi];
    const pv = planks ? (v * np - pi) : v;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      // distortion field
      const d = N.fbm(u * 3 + ox, pv * 3 * stretch / 10 + oy, 4) * 1.6;
      let ring = (pv + shift) * ringFreq + d * warp + N.fbm(u * 1.5 + oy, pv * 0.5, 3) * 3;
      // knots warp the rings locally
      for (const [kx, ky, kr] of knotList) {
        const dx = (u - kx) * 0.35, dy = (v - ky);
        const dd = Math.sqrt(dx * dx + dy * dy);
        ring += 0.9 * Math.exp(-dd / (kr * 3)) * Math.cos(Math.atan2(dy, dx) * 2) * 3;
      }
      const fr = ring - Math.floor(ring);
      const late = smooth(0.55, 0.95, fr) * (1 - smooth(0.95, 1.0, fr));
      const fine = N.fbm(u * 6 * stretch + ox, pv * 220 + oy, 3);                  // fibres along grain
      const pores = Math.max(0, N.n2(u * 90 * stretch / 10, pv * 900) - 0.55) * 2.2; // dark pores
      let t = clamp01(0.25 + late * ringAmp + fine * 0.35 + pores * 0.35 + N.fbm(u * 2, pv * 2 + 5, 3) * 0.25);
      let r = mix(light[0], dark[0], t) * tone, gg = mix(light[1], dark[1], t) * tone, b = mix(light[2], dark[2], t) * tone;
      // knot darkening
      for (const [kx, ky, kr] of knotList) {
        const dx = (u - kx) * 0.35, dy = (v - ky), dd = Math.sqrt(dx * dx + dy * dy);
        const k = Math.exp(-dd / kr) * 0.7; r *= 1 - k; gg *= 1 - k * 1.05; b *= 1 - k * 1.1;
      }
      // plank seam
      let seam = 0;
      if (planks) { const e = Math.min(pv, 1 - pv) * np * h / 1; seam = Math.exp(-e / 1.2); r *= 1 - seam * 0.75; gg *= 1 - seam * 0.75; b *= 1 - seam * 0.75; }
      const i = (y * w + x) * 4;
      col[i] = clamp01(r) * 255; col[i + 1] = clamp01(gg) * 255; col[i + 2] = clamp01(b) * 255; col[i + 3] = 255;
      const ro = clamp01(mix(rough[0], rough[1], t * 0.7 + pores * 0.3) + N.fbm(u * 8, v * 8 + 9, 3) * 0.12 + seam * 0.3);
      rgh[i] = rgh[i + 1] = rgh[i + 2] = ro * 255; rgh[i + 3] = 255;
      hf[y * w + x] = -late * 0.35 - pores * 0.6 - seam * 3.0 + fine * 0.15;
    }
  }
  const nrm = normalFromHeight(hf, w, h, 1.6);
  return { map: tex(col, w, h, { srgb: true }), roughnessMap: tex(rgh, w, h), normalMap: tex(nrm, w, h) };
}

// ── brushed / worn metal roughness+normal ───────────────────────────────────
export function metalTextures({ w = 512, h = 512, seed = 7, base = 0.22, var_ = 0.12, brush = 1.0, scratches = 40 } = {}) {
  const N = makeNoise(seed);
  const rgh = new Uint8Array(w * h * 4), hf = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    const br = N.fbm(u * 2, v * 260 * brush, 3) * 0.5 + 0.5;
    const blot = N.fbm(u * 4 + 3, v * 4, 4);
    hf[y * w + x] = br * 0.4;
    const r = clamp01(base + (br - 0.5) * var_ + blot * var_ * 0.8);
    const i = (y * w + x) * 4; rgh[i] = rgh[i + 1] = rgh[i + 2] = r * 255; rgh[i + 3] = 255;
  }
  // scratches
  for (let s = 0; s < scratches; s++) {
    let x = N.rnd() * w, y = N.rnd() * h; const a = N.rnd() * Math.PI, len = 20 + N.rnd() * 120;
    for (let k = 0; k < len; k++) {
      const xi = ((Math.round(x) % w) + w) % w, yi = ((Math.round(y) % h) + h) % h;
      const i = (yi * w + xi) * 4; rgh[i] = rgh[i + 1] = rgh[i + 2] = Math.min(255, rgh[i] + 40); hf[yi * w + xi] -= 0.8;
      x += Math.cos(a); y += Math.sin(a);
    }
  }
  return { roughnessMap: tex(rgh, w, h), normalMap: tex(normalFromHeight(hf, w, h, 0.6), w, h) };
}

// ── rope (twisted strands) ──────────────────────────────────────────────────
export function ropeTextures({ w = 256, h = 512 } = {}) {
  const N = makeNoise(11);
  const col = new Uint8Array(w * h * 4), hf = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    const s = (u * 3 + v * 12) % 1;               // 3 strands twisted
    const strand = Math.sin(s * Math.PI);
    const fib = N.fbm(u * 40 + v * 160, v * 40, 3) * 0.5 + 0.5;
    const hgt = strand * 0.8 + fib * 0.2;
    hf[y * w + x] = hgt;
    const t = clamp01(0.55 + 0.45 * strand) * (0.8 + fib * 0.3);
    const i = (y * w + x) * 4;
    col[i] = clamp01(0.62 * t) * 255; col[i + 1] = clamp01(0.5 * t) * 255; col[i + 2] = clamp01(0.33 * t) * 255; col[i + 3] = 255;
  }
  return { map: tex(col, w, h, { srgb: true }), normalMap: tex(normalFromHeight(hf, w, h, 3.0), w, h) };
}

// ── generic grain (plastic micro-roughness, paper, cloth) ───────────────────
export function grainTextures({ w = 512, h = 512, seed = 5, base = 0.4, amp = 0.15, scale = 20, normal = 0.3, color = null, colorAmp = 0.06, weave = 0 } = {}) {
  const N = makeNoise(seed);
  const rgh = new Uint8Array(w * h * 4), hf = new Float32Array(w * h), col = color ? new Uint8Array(w * h * 4) : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    let n = N.fbm(u * scale, v * scale, 4);
    if (weave) n += weave * (Math.sin(u * w * 0.8) * Math.sin(v * h * 0.8)) * 0.5;
    hf[y * w + x] = n;
    const i = (y * w + x) * 4;
    const r = clamp01(base + n * amp); rgh[i] = rgh[i + 1] = rgh[i + 2] = r * 255; rgh[i + 3] = 255;
    if (col) { const k = 1 + n * colorAmp * 2; col[i] = clamp01(color[0] * k) * 255; col[i + 1] = clamp01(color[1] * k) * 255; col[i + 2] = clamp01(color[2] * k) * 255; col[i + 3] = 255; }
  }
  const out = { roughnessMap: tex(rgh, w, h), normalMap: tex(normalFromHeight(hf, w, h, normal), w, h) };
  if (col) out.map = tex(col, w, h, { srgb: true });
  return out;
}

// ── book page edges (fine horizontal lines) ─────────────────────────────────
export function pagesTexture({ w = 64, h = 512 } = {}) {
  const N = makeNoise(17);
  const col = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const line = 0.88 + 0.12 * Math.sin(y * 1.9) * (N.n2(y * 0.3, 1) * 0.5 + 0.5);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, k = line * (0.95 + 0.05 * N.n2(x * 0.2, y * 0.05));
      col[i] = 0.93 * k * 255; col[i + 1] = 0.88 * k * 255; col[i + 2] = 0.76 * k * 255; col[i + 3] = 255;
    }
  }
  return tex(col, w, h, { srgb: true });
}

// ── soft radial sprite (bokeh lights, dust) ─────────────────────────────────
export function radialSprite(size = 64, hard = 0.6) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
    const a = clamp01((1 - r) / (1 - hard));
    const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * a * 255;
  }
  return tex(d, size, size, { repeat: false });
}
