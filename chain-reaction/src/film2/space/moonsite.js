// The landing site on the Moon (space set, km; modelled in metres in its own tangent frame): a ring-meshed patch
// 1.5 km across, finest at its centre (2 mm), displaced by regolith relief — craters from 10 cm to 200 m, ripples,
// grains — and bent down with the Moon's curvature; scattered rocks; the dust a landing throws up, flying on
// clean parabolas (no air) under lunar gravity.
import * as THREE from 'three';
import { HASH_GLSL } from './earth.js';
import { SITE, RMOON } from './flight.js';

const GLSL = /* glsl */`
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
  float site(vec2 p, float lod){
    float h = 0.0;
    h += ch2(p, 160.0, 31.0) + ch2(p, 40.0, 57.0) + ch2(p, 9.0, 83.0);
    if (lod < 2.0) h += ch2(p, 1.6, 101.0);
    if (lod < 0.4) h += ch2(p, 0.32, 131.0);
    float a = 0.5, f = 0.7, n = 0.0;
    for (int k = 0; k < 9; k++) { if (f * lod > 3.0) break; n += a * (vn2(p * f + float(k) * 7.1) - 0.5); f *= 2.1; a *= 0.5; }
    h += n * 0.35;
    return h;
  }
`;

// the regolith material: relief displaced per vertex (detail by distance from uApex), normals per pixel
function siteMaterial(U) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    const head = 'uniform float uRm; uniform mat3 uRot; uniform vec2 uApex; uniform float uLodK; varying vec2 vP; varying float vR;\n' + HASH_GLSL + GLSL;
    sh.vertexShader = head + sh.vertexShader
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = position;
        vP = position.xz; vR = length(position.xz);
        float lodV = max(0.002, length(position.xz - uApex) * uLodK);
        transformed.y = site(position.xz, lodV) * smoothstep(1500.0, 1100.0, vR) - vR * vR / (2.0 * uRm);
      `)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = head + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        float lodF = max(1e-4, length(fwidth(vP)));
        float e = max(lodF * 0.7, 0.0005);
        float fade = smoothstep(1500.0, 1100.0, vR);
        float h0 = site(vP, lodF) * fade, hx = site(vP + vec2(e, 0.0), lodF) * fade, hz = site(vP + vec2(0.0, e), lodF) * fade;
        vec3 nL = normalize(vec3(-(hx - h0) / e - vP.x / uRm, 1.0, -(hz - h0) / e - vP.y / uRm));
        float g = vn2(vP * 140.0) * 0.5 + vn2(vP * 37.0) * 0.5;
        float tone = 0.85 + 0.3 * vn2(vP * 0.9) + 0.15 * (g - 0.5);
        diffuseColor.rgb = vec3(0.140, 0.136, 0.128) * tone;
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize((viewMatrix * vec4(uRot * nL, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;
      `);
  };
  mat.customProgramCacheKey = () => 'moonsite2';
  return mat;
}

export function buildMoonSite() {
  // rings: radius r_k = r0 q^k out to 1500 m, 360 segments
  const segs = 360, r0 = 0.002, q = 1.045, rMax = 1500;
  const radii = [0];
  for (let r = r0; r < rMax; r *= q) radii.push(r);
  radii.push(rMax);
  const pos = [], idx = [];
  for (let k = 0; k < radii.length; k++) for (let s = 0; s < (k === 0 ? 1 : segs); s++) {
    const a = s / segs * Math.PI * 2 + (k % 2) * Math.PI / segs; pos.push(Math.cos(a) * radii[k], 0, Math.sin(a) * radii[k]);
  }
  const base = (k) => k === 0 ? 0 : 1 + (k - 1) * segs;
  for (let s = 0; s < segs; s++) idx.push(0, base(1) + (s + 1) % segs, base(1) + s);
  for (let k = 1; k < radii.length - 1; k++) for (let s = 0; s < segs; s++) {
    const a = base(k) + s, b = base(k) + (s + 1) % segs, c = base(k + 1) + s, d = base(k + 1) + (s + 1) % segs;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), rMax * 1.1);
  const rot = new THREE.Matrix3();
  const U = { uRm: { value: RMOON * 1000 }, uRot: { value: rot }, uApex: { value: new THREE.Vector2(0, 0) }, uLodK: { value: 0.03 } };
  const mat = siteMaterial(U);
  const mesh = new THREE.Mesh(geo, mat);
  // the ground only receives (the cube's shadow): a small shadow frustum would cut its own relief shadows off
  mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.userData.noVel = true;
  // the wedge: for the telephoto landing shot a fan from just behind the camera towards the Earth, 0.1° and 1 %
  // steps (the radial patch is far too coarse for a 180 mm lens on its horizon)
  const W = { apex: SITE.apex, dir: -Math.PI / 2, half: 11 * Math.PI / 180, segs: 220, rMin: 0.25, rMax: 1500, q: 1.01 };
  const wp = [], wi = [];
  const wr = []; for (let r = W.rMin; r < W.rMax; r *= W.q) wr.push(r); wr.push(W.rMax);
  for (let k = 0; k < wr.length; k++) for (let j = 0; j <= W.segs; j++) {
    const a = W.dir - W.half + 2 * W.half * j / W.segs;
    wp.push(W.apex[0] + Math.cos(a) * wr[k], 0, W.apex[1] + Math.sin(a) * wr[k]);
  }
  const row = W.segs + 1;
  for (let k = 0; k < wr.length - 1; k++) for (let j = 0; j < W.segs; j++) {
    const a = k * row + j, b = a + 1, c = a + row, d = c + 1;
    wi.push(a, b, c, b, d, c);
  }
  const wgeo = new THREE.BufferGeometry();
  wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wgeo.setIndex(wi);
  wgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), W.rMax * 1.1);
  const UW = { uRm: U.uRm, uRot: U.uRot, uApex: { value: new THREE.Vector2(W.apex[0], W.apex[1]) }, uLodK: { value: 0.01 } };
  const wedge = new THREE.Mesh(wgeo, siteMaterial(UW));
  wedge.receiveShadow = true; wedge.castShadow = false; wedge.userData.noVel = true; wedge.visible = false;
  // tangent frame at the site (metres → km); y up = surface normal
  const m = new THREE.Matrix4().makeBasis(SITE.east, SITE.n, SITE.toE.clone().negate());
  const group = new THREE.Group();
  group.position.copy(SITE.pos);
  group.quaternion.setFromRotationMatrix(m);
  rot.setFromMatrix4(m);
  group.scale.setScalar(0.001);
  group.add(mesh, wedge);
  // rocks: a few dozen, scattered, half buried
  const rockGeo = new THREE.IcosahedronGeometry(1, 4);
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(rp, i); const n = 1 + 0.22 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7) + 0.08 * Math.sin(v.x * 7 + v.z * 6) + 0.03 * Math.sin(v.y * 17 + v.x * 13); rp.setXYZ(i, v.x * n, v.y * n * 0.62, v.z * n); }
  rockGeo.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.16, 0.155, 0.15), roughness: 0.95 }), 60);
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion();
  for (let i = 0; i < 60; i++) {
    let r = 0.15 + Math.pow(rnd(), 1.5) * 25; const a = rnd() * Math.PI * 2, sz = 0.004 + Math.pow(rnd(), 3) * 0.12 * (r / 5 + 0.3);
    if (r < 1.2) r += 1.2;                       // keep the landing area clear
    qq.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    const rx = Math.cos(a) * r, rz = Math.sin(a) * r;
    mm.compose(new THREE.Vector3(rx, siteHeight(rx, rz, Math.max(0.002, r * 0.03)) - sz * 0.3, rz), qq, new THREE.Vector3(sz, sz, sz));
    rocks.setMatrixAt(i, mm);
  }
  rocks.castShadow = false; rocks.receiveShadow = true;
  group.add(rocks);
  // landing dust: grains thrown out radially at the touchdown, parabolas under 1.62 m/s²
  const NG = 5000;
  const dg = new THREE.InstancedBufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  dg.setIndex([0, 1, 2, 0, 2, 3]);
  const v0 = new Float32Array(NG * 4);
  for (let i = 0; i < NG; i++) { const a = rnd() * Math.PI * 2, sp = 0.05 + Math.pow(rnd(), 2) * 0.9, el = 0.25 + rnd() * 0.9; v0.set([Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp, rnd()], i * 4); }
  dg.setAttribute('aV', new THREE.InstancedBufferAttribute(v0, 4));
  dg.instanceCount = NG;
  const DU = { uT: { value: -1 }, uO: { value: new THREE.Vector3() }, uSz: { value: 0.00035 } };
  const dmat = new THREE.ShaderMaterial({
    uniforms: DU, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    vertexShader: /* glsl */`
      uniform float uT, uSz; uniform vec3 uO; attribute vec4 aV; varying vec2 vQ; varying float vA;
      void main(){
        float t = max(uT - aV.w * 0.04, 0.0);
        vec3 p = uO + aV.xyz * t + vec3(0.0, -0.81 * t * t, 0.0);
        p.y = max(p.y, uO.y - 0.002);
        vA = (uT > 0.0 && p.y > uO.y - 0.0015) ? 1.0 - smoothstep(0.4, 1.8, t) * 0.0 : 0.0;
        vA *= step(0.0, uT - aV.w * 0.04);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float s = uSz * 0.001 * (0.5 + aV.w);          // metres → view-space kilometres (the group is scaled 1/1000)
        mv.xy += position.xy * s;
        vQ = position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying float vA;
      void main(){ float r = dot(vQ, vQ); if (r > 1.0 || vA <= 0.0) discard; gl_FragColor = vec4(vec3(0.30, 0.29, 0.275), vA * (1.0 - r) * 0.85); }`,
  });
  const dust = new THREE.Mesh(dg, dmat); dust.frustumCulled = false; dust.userData.noVel = true; dust.renderOrder = 3;
  group.add(dust);
  return { group, mesh, wedge, rocks, dust, DU, U };
}

// ── CPU twin of the site's relief (metres), for placing the cube and the rocks on the ground ──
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
    const mx = 0.35 + 0.65 * ih2(icx + 17, icy + 5);
    h += (bowl + rim) * r * mx;
  }
  return h;
}
function vn2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = ih2(ix, iy), b = ih2(ix + 1, iy), c = ih2(ix, iy + 1), d = ih2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
export function siteHeight(px, py, lod = 0.002) {
  let h = ch2(px, py, 160, 31) + ch2(px, py, 40, 57) + ch2(px, py, 9, 83);
  if (lod < 2) h += ch2(px, py, 1.6, 101);
  if (lod < 0.4) h += ch2(px, py, 0.32, 131);
  let a = 0.5, f = 0.7, n = 0;
  for (let k = 0; k < 9; k++) { if (f * lod > 3) break; n += a * (vn2(px * f + k * 7.1, py * f + k * 7.1) - 0.5); f *= 2.1; a *= 0.5; }
  const r = Math.hypot(px, py);
  return (h + n * 0.35) * (r > 1100 ? Math.max(0, (1500 - r) / 400) : 1) - r * r / (2 * RMOON * 1000);
}
