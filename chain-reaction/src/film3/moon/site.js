// The Moon's ground for the third film (site metres): one fan-shaped mesh laid out from a point just behind each
// shot's camera (1 % steps outwards, so it is as fine near the lens as far away it is coarse), displaced by the
// regolith relief of ground.js and shaded per pixel with its grain; the landing field stays level under the things
// standing on it. The blast of the landing scours and brightens the dust round the ship; the golf ball leaves its
// dents and a rolling groove. Pebbles and boulders, half buried, cast their long shadows.
import * as THREE from 'three';
import { HASH_GLSL } from '../../film2/space/earth.js';
import { GROUND_GLSL, groundY, FLAT } from './ground.js';
import { rockMat } from './props.js';
import { rng } from '../util.js';

// the fan: rings r = rMin·q^k, segments over [−1, 1] (mapped to dir ± half in the shader)
function fanGeometry({ rMin = 0.3, rMax = 1600, q = 1.012, segs = 512 } = {}) {
  const radii = []; for (let r = rMin; r < rMax; r *= q) radii.push(r); radii.push(rMax);
  const pos = new Float32Array(radii.length * (segs + 1) * 3);
  let o = 0;
  for (const r of radii) for (let j = 0; j <= segs; j++) { pos[o++] = r; pos[o++] = 0; pos[o++] = -1 + 2 * j / segs; }
  const idx = [];
  const row = segs + 1;
  for (let k = 0; k < radii.length - 1; k++) for (let j = 0; j < segs; j++) {
    const a = k * row + j, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export const MARKS_N = 3;
function groundMaterial(U) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const head = /* glsl */`
      uniform vec2 uApex; uniform float uDir, uHalf, uLodK, uBlast, uF; uniform mat3 uRot;
      uniform vec4 uMarks[${MARKS_N}]; uniform vec4 uRoll; uniform vec2 uRollE;
      varying vec2 vP;
      ` + HASH_GLSL + GROUND_GLSL;
    sh.vertexShader = head + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', /* glsl */`
        float angF = uDir + uHalf * position.z;
        vec2 xz = uApex + position.x * vec2(cos(angF), sin(angF));
        vP = xz;
        vec3 transformed = vec3(xz.x, siteG(xz, max(0.002, position.x * uLodK)), xz.y);
      `);
    sh.fragmentShader = head + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        float lodF = max(2e-4, length(fwidth(vP)));
        float e = max(lodF * 0.7, 0.0004);
        float h0 = siteN(vP, lodF), hx = siteN(vP + vec2(e, 0.0), lodF), hz = siteN(vP + vec2(0.0, e), lodF);
        // craterlets in the level field (shading only)
        float fl = 1.0 - flatMask(vP);
        if (lodF < 0.05 && fl > 0.0) {
          float k = 0.5 * fl;
          h0 += k * ch2(vP, 0.32, 131.0); hx += k * ch2(vP + vec2(e, 0.0), 0.32, 131.0); hz += k * ch2(vP + vec2(0.0, e), 0.32, 131.0);
        }
        // the golf ball's dents and the groove it rolled
        float dent = 0.0, rim = 0.0;
        for (int i = 0; i < ${MARKS_N}; i++) {
          vec4 m = uMarks[i];
          if (uF < m.w) continue;
          float d = length(vP - m.xy) / m.z;
          dent += smoothstep(1.0, 0.45, d); rim += exp(-(d - 1.15) * (d - 1.15) * 30.0);
        }
        if (uF > uRoll.w) {
          vec2 a = uRoll.xy, b = uRollE; float L = length(b - a); vec2 dr = (b - a) / max(L, 1e-5);
          float s = clamp(dot(vP - a, dr), 0.0, min(L, uRoll.z));
          float d = length(vP - (a + dr * s)) / 0.0105;
          float on = step(0.0, dot(vP - a, dr)) * step(dot(vP - a, dr), uRoll.z);
          dent += on * smoothstep(1.0, 0.3, d) * 0.6; rim += on * exp(-(d - 1.25) * (d - 1.25) * 12.0) * 0.6;
        }
        vec3 nL = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));
        float g = vn2(vP * 140.0) * 0.5 + vn2(vP * 37.0) * 0.5;
        float tone = 0.85 + 0.3 * vn2(vP * 0.9) + 0.15 * (g - 0.5) + 0.08 * (vn2(vP * 9.0) - 0.5);
        vec3 alb = vec3(0.140, 0.136, 0.128) * tone;
        // the blast zone: scoured, a little brighter, with rays
        float rS = length(vP);
        float ray = 0.6 + 0.4 * vn2(vec2(atan(vP.y, vP.x) * 40.0, rS * 0.15));
        alb *= 1.0 + 0.2 * uBlast * (1.0 - smoothstep(5.0, 16.0, rS)) * ray;
        alb *= 1.0 - 0.28 * clamp(dent, 0.0, 1.0);
        alb *= 1.0 + 0.25 * clamp(rim, 0.0, 1.0);
        diffuseColor.rgb = alb;
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize((viewMatrix * vec4(uRot * nL, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;
      `);
  };
  mat.customProgramCacheKey = () => 'moonground3';
  return mat;
}

// a rock: a squashed, lumpy icosahedron (seeded)
function rockGeo(seed, detail = 3, flat = 0.62) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, r = rng(seed);
  const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = 1 + 0.22 * Math.sin(v.x * 3.1 + v.y * 2.3 + ph[0]) * Math.cos(v.z * 2.7 + ph[1]) + 0.08 * Math.sin(v.x * 7 + v.z * 6 + ph[2]) + 0.03 * Math.sin(v.y * 17 + v.x * 13 + ph[3]);
    p.setXYZ(i, v.x * n, v.y * n * flat, v.z * n);
  }
  g.computeVertexNormals();
  return g;
}

// keep-out zones: segments [x0, z0, x1, z1, clearance] (the chain's paths)
function clearOf(x, z, keep) {
  for (const [ax, az, bx, bz, c] of keep) {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < c) return false;
  }
  return true;
}

export function buildGround({ keep = [], shipR = 7.5 } = {}) {
  const group = new THREE.Group(); group.name = 'moonGround';
  const U = {
    uApex: { value: new THREE.Vector2(0, 8) }, uDir: { value: -Math.PI / 2 }, uHalf: { value: Math.PI }, uLodK: { value: 0.006 },
    uBlast: { value: 0 }, uF: { value: 0 }, uRot: { value: new THREE.Matrix3() },
    uMarks: { value: Array.from({ length: MARKS_N }, () => new THREE.Vector4(0, 0, 0.02, 1e9)) },
    uRoll: { value: new THREE.Vector4(0, 0, 0, 1e9) }, uRollE: { value: new THREE.Vector2() },
  };
  const mesh = new THREE.Mesh(fanGeometry(), groundMaterial(U));
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.noVel = true;
  group.add(mesh);
  // pebbles in the level field: many small, a few fist-sized; none on the chain's paths or under the ship
  const r = rng(71);
  const variants = [0, 1, 2, 3].map((k) => rockGeo(101 + k, 2, 0.55 + 0.15 * k));
  const pmat = rockMat({ tint: [0.2, 0.19, 0.18], key: 'moonpebble', scale: 40 });
  const NP = 1800;
  const pebbles = variants.map((g) => { const m = new THREE.InstancedMesh(g, pmat, NP); m.count = 0; m.castShadow = true; m.receiveShadow = true; group.add(m); return m; });
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), ss = new THREE.Vector3();
  for (let i = 0; i < NP * 4; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 30;
    const x = FLAT.c[0] + Math.cos(a) * rr, z = FLAT.c[1] + Math.sin(a) * rr;
    const s = 0.003 + 0.055 * Math.pow(r(), 4.5);
    if (Math.hypot(x, z) < shipR || !clearOf(x, z, keep)) continue;
    const m = pebbles[i & 3]; if (m.count >= NP) continue;
    qq.setFromEuler(new THREE.Euler(r() * 0.6, r() * 6.3, r() * 0.6));
    vv.set(x, groundY(x, z) - s * 0.25, z); ss.set(s * (0.8 + 0.4 * r()), s, s * (0.8 + 0.4 * r()));
    m.setMatrixAt(m.count++, mm.compose(vv, qq, ss));
  }
  for (const m of pebbles) m.instanceMatrix.needsUpdate = true;
  // boulders further out (a few within reach of the action, most towards the horizon)
  const bmat = rockMat({ tint: [0.21, 0.2, 0.19], key: 'moonboulder', scale: 3 });
  const bgeo = [rockGeo(301, 4, 0.6), rockGeo(302, 4, 0.75)];
  const boulders = bgeo.map((g) => { const m = new THREE.InstancedMesh(g, bmat, 160); m.count = 0; m.castShadow = true; m.receiveShadow = true; group.add(m); return m; });
  for (let i = 0; i < 600; i++) {
    const a = r() * Math.PI * 2, rr = 14 + Math.pow(r(), 2.2) * 500;
    const x = FLAT.c[0] + Math.cos(a) * rr, z = FLAT.c[1] + Math.sin(a) * rr;
    const s = (0.08 + 0.7 * Math.pow(r(), 3)) * (0.6 + rr / 120);
    if (Math.hypot(x, z) < shipR + 6 || !clearOf(x, z, keep.map((k) => [...k.slice(0, 4), k[4] + 2.5]))) continue;
    const m = boulders[i & 1]; if (m.count >= 160) continue;
    qq.setFromEuler(new THREE.Euler(r() * 0.5, r() * 6.3, r() * 0.5));
    vv.set(x, groundY(x, z, Math.max(0.002, rr * 0.006)) - s * 0.3, z); ss.setScalar(s);
    m.setMatrixAt(m.count++, mm.compose(vv, qq, ss));
  }
  for (const m of boulders) m.instanceMatrix.needsUpdate = true;
  return {
    group, mesh, U, pebbles, boulders,
    // the fan for a shot: { apex: [x, z], dir (rad, direction (cos, sin) in x–z), half (rad) }
    setFan(f) { U.uApex.value.set(f.apex[0], f.apex[1]); U.uDir.value = f.dir; U.uHalf.value = f.half; },
  };
}

// a fan that covers what a shot's camera sees: sample its pose through the shot (site metres; cam(F) → {pos, target,
// focal}) and take in every view ray's direction from an apex behind the cameras
export function fanFor(cam, f0, f1, aspect = 1920 / 804) {
  const S = [];
  for (let k = 0; k <= 8; k++) { const F = f0 + (f1 - f0) * k / 8; S.push(cam(F)); }
  const cx = S.reduce((a, c) => a + c.pos[0], 0) / S.length, cz = S.reduce((a, c) => a + c.pos[2], 0) / S.length;
  // mean viewing direction (horizontal)
  let vx = 0, vz = 0;
  for (const c of S) { const dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1; vx += dx / l; vz += dz / l; }
  const vl = Math.hypot(vx, vz);
  // a camera looking almost straight down, or turning a lot: a full circle round the cameras
  const spread = Math.max(...S.map((c) => Math.hypot(c.pos[0] - cx, c.pos[2] - cz)));
  const back = 1.5 + spread * 2;
  const apex = vl > 1e-3 ? [cx - vx / vl * back, cz - vz / vl * back] : [cx, cz];
  let lo = Infinity, hi = -Infinity;
  const ref = Math.atan2(vz, vx);
  for (const c of S) {
    const dx = c.target[0] - c.pos[0], dy = c.target[1] - c.pos[1], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz);
    const hf = Math.atan(Math.tan(Math.atan(12 / c.focal)) * aspect) + 0.06;   // half the horizontal field (+ margin)
    const steep = Math.atan2(Math.abs(dy), l);
    const a0 = Math.atan2(dz, dx);
    for (const s of [-1, 0, 1]) for (const D of [0.5, 3, 30, 1500]) {
      const a = a0 + s * (hf + (steep > 1.0 ? 1.0 : steep * 0.5));
      const px = c.pos[0] + Math.cos(a) * D - apex[0], pz = c.pos[2] + Math.sin(a) * D - apex[1];
      let d = Math.atan2(pz, px) - ref; d = Math.atan2(Math.sin(d), Math.cos(d));
      lo = Math.min(lo, d); hi = Math.max(hi, d);
    }
  }
  const half = (hi - lo) / 2 + 0.05;
  if (half > 1.45 || vl < 1e-3) return { apex: [cx, cz], dir: 0, half: Math.PI };
  return { apex, dir: ref + (hi + lo) / 2, half };
}
