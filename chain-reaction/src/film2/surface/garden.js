// The garden in front of the house (metres): a lawn of instanced grass blades (dense around a per-shot centre,
// thinning and widening with distance), daisies, the gravel path the line runs along, flower beds under the
// window, a picket fence with a gate, an apple tree and a birch, hedges, a bench and a garden gnome.
import * as THREE from 'three';
import * as L from '../layout.js';
import { NOISE_GLSL } from '../glsl.js';
import { lin, smoothProfile, latheGeo, tubeGeo } from './props.js';
import { landTex, roadUniforms, LAND_GLSL, ROAD_GLSL } from './land.js';

const TAU = Math.PI * 2;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// the path's centre x as a function of z (the line meanders right): sampled into a small texture
const PATH_Z1 = 60;
function pathTable() {
  const n = 256, data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const z = i / (n - 1) * PATH_Z1;
    // find s with pathAt(s).z = z (monotone here)
    let lo = 0, hi = 120;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (L.pathAt(m).z < z) lo = m; else hi = m; }
    const p = L.pathAt(lo);
    data[i * 4] = p.x; data[i * 4 + 1] = p.psi;
  }
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { tex: t, xAt: (z) => { const f = Math.min(n - 1, Math.max(0, z / PATH_Z1 * (n - 1))); const i = Math.min(n - 2, Math.floor(f)), u = f - i; return data[i * 4] * (1 - u) + data[(i + 1) * 4] * u; } };
}
export const GARDEN = { fenceZ: 22.4, pathW: 0.95, bedZ0: 0.12, bedZ1: 0.95, gnome: [-1.25, 4.3], gnomeYaw: 2.0, tree: [-6.5, 8.0], birch: [7.5, 6.0] };

const GRASS_GLSL = /* glsl */`
  uniform vec2 uCenter; uniform float uTime, uR0, uWind; uniform sampler2D tPath; uniform float uFenceZ, uPathW;
  float pathX(float z){ return texture2D(tPath, vec2(clamp(z / ${PATH_Z1.toFixed(1)}, 0.0, 1.0), 0.5)).r; }
`;

export function buildGrass({ n = 160000, R = 48, r0 = 1.4 } = {}) {
  const path = pathTable();
  // blade: 5 levels, tapered strip; x across [-0.5, 0.5], y up [0, 1]
  const LV = 5, pos = [], uvs = [], idx = [];
  for (let k = 0; k < LV; k++) { const y = k / (LV - 1), w = 0.5 * (1 - y * 0.92); pos.push(-w, y, 0, w, y, 0); uvs.push(0, y, 1, y); }
  for (let k = 0; k < LV - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const base = new THREE.InstancedBufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 0, 1]), 3));
  base.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  base.setIndex(idx);
  const a0 = new Float32Array(n * 4), a1 = new Float32Array(n * 4);
  const r = rng(91);
  const lnR = Math.log(1 + (R / r0) ** 2);
  for (let i = 0; i < n; i++) {
    const u = r(), rr = r0 * Math.sqrt(Math.exp(u * lnR) - 1), th = r() * TAU;
    // clumps: pull some blades towards tuft centres
    const ox = Math.cos(th) * rr, oz = Math.sin(th) * rr;
    const dens = 1 + (rr / r0) ** 2;
    a0[i * 4] = ox; a0[i * 4 + 1] = oz; a0[i * 4 + 2] = r() * TAU; a0[i * 4 + 3] = 0.6 + 0.8 * r();         // offset, yaw, height factor
    a1[i * 4] = Math.min(4.0, Math.sqrt(dens) * 0.55); a1[i * 4 + 1] = r(); a1[i * 4 + 2] = r(); a1[i * 4 + 3] = r(); // width factor, colour, lean, phase
  }
  base.setAttribute('iA', new THREE.InstancedBufferAttribute(a0, 4));
  base.setAttribute('iB', new THREE.InstancedBufferAttribute(a1, 4));
  base.instanceCount = n;
  const U = { uCenter: { value: new THREE.Vector2(0, 4) }, uTime: { value: 0 }, uR0: { value: r0 }, uWind: { value: 1 }, tPath: { value: path.tex }, uFenceZ: { value: GARDEN.fenceZ }, uPathW: { value: GARDEN.pathW },
    uMode: { value: 0 }, uLift: { value: 0 }, tLand: { value: landTex }, ...roadUniforms() };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = GRASS_GLSL + NOISE_GLSL + LAND_GLSL + ROAD_GLSL + 'uniform float uMode, uLift; attribute vec4 iA, iB; varying float vY; varying float vCol; varying vec2 vWXZ; varying vec3 vBase, vTip;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec2 wxz = uCenter + iA.xy;
        vWXZ = wxz;
        // height: lawn 6–11 cm (mown), meadow beyond the fence 25–45 cm; none on the path, in the beds or indoors
        float meadow = smoothstep(uFenceZ - 0.5, uFenceZ + 1.0, wxz.y);
        float H = mix(0.075, 0.34, meadow) * iA.w * (0.85 + 0.3 * vnoise(wxz * 0.7));
        float onPath = (1.0 - smoothstep(uPathW * 0.5 - 0.05, uPathW * 0.5 + 0.08, abs(wxz.x - pathX(wxz.y)))) * step(0.0, wxz.y) * (1.0 - step(uFenceZ + 0.2, wxz.y));
        float bed = step(wxz.y, ${GARDEN.bedZ1.toFixed(2)}) * step(abs(wxz.x), 5.3);
        float inside = step(wxz.y, 0.02) * step(abs(wxz.x), 5.5);
        H *= (1.0 - onPath) * (1.0 - bed) * (1.0 - inside);
        vBase = vec3(0.045, 0.11, 0.018); vTip = vec3(0.30, 0.34, 0.10);
        if (uMode > 0.5) {
          // countryside: verges along the road, then whatever grows in the field
          vec2 rd = lroad(wxz);
          vec2 fq; float fang; vec3 fi = lfield(wxz, fq, fang);
          float id = fi.x;
          float h = 0.14; vec3 b = vec3(0.05, 0.11, 0.02), t = vec3(0.28, 0.34, 0.1);
          if (rd.x > 7.5 && fi.z > 1.6) {
            if (id < 0.16) { h = 0.78; b = vec3(0.30, 0.22, 0.07); t = vec3(0.80, 0.64, 0.30); }
            else if (id < 0.26) { h = 0.1; b = vec3(0.35, 0.30, 0.16); t = vec3(0.75, 0.68, 0.45); }
            else if (id < 0.42) { h = 0.3; b = vec3(0.06, 0.14, 0.03); t = vec3(0.30, 0.45, 0.12); }
            else if (id < 0.58) { h = 0.13; }
            else if (id < 0.68) { h = 0.0; }
            else if (id < 0.78) { h = 0.42; b = vec3(0.16, 0.2, 0.06); t = vec3(0.55, 0.56, 0.25); }
            else if (id < 0.83) { h = 0.95; b = vec3(0.10, 0.2, 0.03); t = vec3(0.95, 0.80, 0.08); }
            else if (id < 0.86) { h = 0.45; b = vec3(0.12, 0.16, 0.08); t = vec3(0.45, 0.33, 0.62); }
            else { h = 0.13; b = vec3(0.04, 0.12, 0.02); t = vec3(0.22, 0.36, 0.1); }
          } else if (fi.y < 2.0) h = 0.4;
          if (uMode > 1.5) { h = 0.3; b = vec3(0.05, 0.12, 0.025); t = vec3(0.36, 0.42, 0.14); rd.x = 99.0; }
          float verge = smoothstep(3.6, 4.6, rd.x);
          H = h * iA.w * (0.8 + 0.4 * vnoise(wxz * 0.9)) * verge;
          vBase = b; vTip = t;
        }
        float yaw = iA.z;
        vec2 fw = vec2(cos(yaw), sin(yaw));
        // wind: slow gusts travelling across the lawn + flutter
        float gust = gnoise(wxz * 0.18 - vec2(uTime * 0.55, uTime * 0.2)) * 0.5 + 0.5;
        float bendA = (0.25 + 0.55 * iB.z) + uWind * (0.35 * gust + 0.08 * sin(uTime * 3.1 + iB.w * 6.28 + wxz.x * 2.0));
        vec2 windDir = normalize(vec2(1.0, 0.35));
        float hy = position.y;
        float b = bendA * hy * hy;                 // bend grows towards the tip
        vec2 lean = fw * sin(b) * 0.6 + windDir * uWind * gust * 0.35 * hy * hy;
        vec3 objectNormal = normalize(vec3(-fw.y, 0.25, fw.x));`)
      .replace('#include <begin_vertex>', /* glsl */`
        float wdt = 0.0042 * iB.x * (0.8 + 0.4 * iB.y);
        vec2 side = vec2(-fw.y, fw.x);
        vec3 transformed = vec3(wxz.x + side.x * position.x * wdt + lean.x * H, uLift + H * hy * cos(b * 0.6), wxz.y + side.y * position.x * wdt + lean.y * H);
        vY = hy; vCol = iB.y;`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition = viewMatrix * modelMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = 'varying float vY; varying float vCol; varying vec2 vWXZ; varying vec3 vBase, vTip;\n' + NOISE_GLSL + s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        vec3 g0 = vBase, g2 = vTip, g1 = mix(vBase, vTip, 0.45) * 1.1;
        vec3 gc = mix(g0, g1, smoothstep(0.0, 0.7, vY));
        gc = mix(gc, g2, smoothstep(0.55, 1.0, vY) * (0.3 + 0.7 * vCol));
        gc *= 0.75 + 0.5 * vCol;
        gc *= 0.8 + 0.4 * vnoise(vWXZ * 0.35);
        diffuseColor.rgb = gc;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.0);');
  };
  mat.customProgramCacheKey = () => 'grass3';
  const mesh = new THREE.Mesh(base, mat);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.noVel = true;
  return { mesh, U, path };
}

// daisies scattered in the lawn and poppies/cornflowers in the meadow (instanced heads on thin stems)
export function buildFlowers(path) {
  const g = new THREE.Group();
  const r = rng(17);
  const N = 2600;
  const stemG = new THREE.CylinderGeometry(0.0012, 0.0016, 1, 4, 1); stemG.translate(0, 0.5, 0);
  const headG = new THREE.CircleGeometry(1, 10); headG.rotateX(-Math.PI / 2);
  const stems = new THREE.InstancedMesh(stemG, new THREE.MeshStandardMaterial({ color: lin(0.2, 0.35, 0.1), roughness: 0.7 }), N);
  const petals = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }), N);
  const hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: lin(0.95, 0.72, 0.1), roughness: 0.6 }), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  let k = 0;
  while (k < N) {
    const x = (r() - 0.5) * 34, z = 1.0 + r() * 38;
    if (Math.abs(x - path.xAt(z)) < 0.7 && z < GARDEN.fenceZ + 0.5) continue;
    const meadow = z > GARDEN.fenceZ + 0.5;
    if (!meadow && r() < 0.4) continue;
    const h = meadow ? 0.25 + r() * 0.3 : 0.04 + r() * 0.06;
    const tilt = (r() - 0.5) * 0.3;
    e.set(tilt, r() * TAU, (r() - 0.5) * 0.3); q.setFromEuler(e);
    m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, h, 1)); stems.setMatrixAt(k, m);
    const top = new THREE.Vector3(0, h, 0).applyQuaternion(q).add(new THREE.Vector3(x, 0, z));
    const s = meadow ? 0.018 + r() * 0.012 : 0.009 + r() * 0.005;
    e.set(tilt - 0.2 + (r() - 0.5) * 0.5, r() * TAU, (r() - 0.5) * 0.5); q.setFromEuler(e);
    m.compose(top, q, new THREE.Vector3(s, s, s)); petals.setMatrixAt(k, m);
    const kind = meadow ? r() : 0;
    petals.setColorAt(k, kind < 0.5 ? col.setRGB(0.95, 0.95, 0.92) : kind < 0.8 ? col.setRGB(0.85, 0.06, 0.04) : col.setRGB(0.25, 0.35, 0.95));
    m.compose(top.clone().add(new THREE.Vector3(0, s * 0.15, 0)), q, new THREE.Vector3(s * 0.32, s * 0.2, s * 0.32)); hearts.setMatrixAt(k, m);
    hearts.setColorAt(k, kind < 0.5 ? col.setRGB(0.95, 0.72, 0.1) : col.setRGB(0.08, 0.06, 0.04));
    k++;
  }
  for (const im of [stems, petals, hearts]) { im.castShadow = false; im.receiveShadow = true; im.userData.noVel = true; g.add(im); }
  return g;
}

// gravel path along the line (ribbon on the ground) — from the house wall through the gate
function buildPath(path) {
  const n = 160, w = GARDEN.pathW, z1 = GARDEN.fenceZ + 1.2;
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= n; i++) {
    const z = 0.0 + (z1 - 0.0) * (i / n), x = path.xAt(z);
    const dz = 0.2, dx = path.xAt(z + dz) - path.xAt(z - dz);
    const l = Math.hypot(dx, 2 * dz), nx = 2 * dz / l, nz = -dx / l;
    for (const sd of [-1, 1]) { pos.push(x + sd * nx * w / 2, 0.004, z + sd * nz * w / 2); uv.push((sd + 1) / 2, z); }
  }
  for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vW; varying vec2 vPU;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vPU = uv;');
    s.fragmentShader = 'varying vec3 vW; varying vec2 vPU;\n' + NOISE_GLSL + /* glsl */`
      // gravel: voronoi pebbles
      vec3 pebble(vec2 p, out float hgt){
        vec2 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = h22(i + g); float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) d2 = d; }
        hgt = smoothstep(0.0, 0.25, d2 - d1);
        float t = h12(id);
        return mix(vec3(0.42, 0.39, 0.34), vec3(0.62, 0.58, 0.52), t) * (t > 0.85 ? 0.7 : 1.0) * (t < 0.1 ? vec3(0.8, 0.7, 0.6) : vec3(1.0));
      }
    ` + s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        float ph; vec3 pc = pebble(vW.xz * 55.0, ph);
        float ph2; vec3 pc2 = pebble(vW.xz * 23.0 + 3.1, ph2);
        float edge = smoothstep(0.0, 0.12, min(vPU.x, 1.0 - vPU.x));
        diffuseColor.rgb = mix(pc * mix(0.35, 1.0, ph), pc2 * mix(0.4, 1.0, ph2), step(0.6, vnoise(vW.xz * 9.0)));
        diffuseColor.rgb *= mix(0.55, 1.0, edge);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { float e = 0.004; float a; pebble(vW.xz * 55.0, a); float bx; pebble((vW.xz + vec2(e, 0.0)) * 55.0, bx); float bz; pebble((vW.xz + vec2(0.0, e)) * 55.0, bz);
          vec3 nw = normalize(vec3(-(bx - a) * 0.9, 1.0, -(bz - a) * 0.9)); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`);
  };
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.userData.noVel = true;
  return m;
}

// procedural tree: branching tubes + alpha-tested leaf cards (instanced); kind 'apple' | 'birch'
function leafTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = '#fff';
  g.beginPath();
  if (kind === 'birch') { g.moveTo(64, 6); g.bezierCurveTo(110, 40, 104, 92, 64, 122); g.bezierCurveTo(24, 92, 18, 40, 64, 6); }
  else { g.moveTo(64, 4); g.bezierCurveTo(118, 34, 112, 100, 64, 124); g.bezierCurveTo(16, 100, 10, 34, 64, 4); }
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 10); g.lineTo(64, 120); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function buildTree({ kind = 'apple', seed = 3, height = 5.5 } = {}) {
  const g = new THREE.Group();
  const r = rng(seed);
  const barkMat = new THREE.MeshStandardMaterial({ color: kind === 'birch' ? lin(0.86, 0.84, 0.8) : lin(0.30, 0.22, 0.16), roughness: 0.9 });
  if (kind === 'birch') barkMat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = 'varying vec3 vP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat bk = step(0.72, vnoise(vec2(atan(vP.z, vP.x) * 2.0, vP.y * 14.0)) * (0.6 + 0.6 * vnoise(vP.xz * 30.0)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.04), bk);');
  };
  const tubes = [], tips = [];
  function branch(p0, dir, len, rad, depth) {
    const pts = [p0.clone()]; let p = p0.clone(), d = dir.clone();
    const segs = 6;
    for (let i = 1; i <= segs; i++) {
      d.add(new THREE.Vector3((r() - 0.5) * 0.35, (r() - 0.5) * 0.2 + (kind === 'birch' ? 0.05 : 0.02), (r() - 0.5) * 0.35)).normalize();
      p = p.clone().addScaledVector(d, len / segs); pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    tubes.push(tubeGeo(curve, 12, rad, 8, (t) => 1 - 0.65 * t));
    if (depth >= (kind === 'birch' ? 3 : 4)) { tips.push(...pts.slice(2)); return; }
    const nk = kind === 'birch' ? 4 : 3 + (r() < 0.5 ? 1 : 0);
    for (let k = 0; k < nk; k++) {
      const t = 0.35 + 0.6 * (k + r() * 0.8) / nk;
      const q = curve.getPointAt(Math.min(1, t)), tang = curve.getTangentAt(Math.min(1, t));
      const side = new THREE.Vector3(r() - 0.5, kind === 'birch' ? -0.1 : 0.25, r() - 0.5).normalize();
      const nd = tang.clone().multiplyScalar(0.5).add(side).normalize();
      branch(q, nd, len * (kind === 'birch' ? 0.55 : 0.62) * (0.7 + 0.5 * r()), rad * 0.55, depth + 1);
    }
  }
  const trunkH = kind === 'birch' ? height * 0.55 : height * 0.35;
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), trunkH, kind === 'birch' ? 0.11 : 0.17, 1);
  const tg = mergeTubes(tubes);
  const bark = sh(new THREE.Mesh(tg, barkMat)); g.add(bark);
  // leaves
  const leafG = new THREE.PlaneGeometry(1, 1); leafG.translate(0, 0.5, 0);
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTexture(kind), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, color: 0xffffff });
  const nl = Math.min(14000, tips.length * (kind === 'birch' ? 60 : 70));
  const leaves = new THREE.InstancedMesh(leafG, leafMat, nl);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < nl; i++) {
    const tp = tips[Math.floor(r() * tips.length)];
    const spread = kind === 'birch' ? 0.35 : 0.55;
    const p = tp.clone().add(new THREE.Vector3((r() - 0.5) * spread, (r() - 0.5) * spread * (kind === 'birch' ? 1.6 : 0.8) - (kind === 'birch' ? 0.15 : 0), (r() - 0.5) * spread));
    e.set(r() * TAU, r() * TAU, r() * TAU); q.setFromEuler(e);
    const s = kind === 'birch' ? 0.045 + 0.02 * r() : 0.07 + 0.03 * r();
    m.compose(p, q, new THREE.Vector3(s * 0.65, s, s)); leaves.setMatrixAt(i, m);
    const tone = 0.75 + 0.4 * r();
    if (kind === 'birch') c.setRGB(0.20 * tone, 0.36 * tone, 0.08 * tone); else c.setRGB(0.12 * tone, 0.26 * tone, 0.06 * tone);
    leaves.setColorAt(i, c);
  }
  leaves.castShadow = true; leaves.receiveShadow = true;
  g.add(leaves);
  if (kind === 'apple') {
    const na = 70; const ap = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshPhysicalMaterial({ color: lin(0.75, 0.1, 0.06), roughness: 0.35, clearcoat: 0.6 }), na);
    for (let i = 0; i < na; i++) { const tp = tips[Math.floor(r() * tips.length)]; m.compose(tp.clone().add(new THREE.Vector3((r() - 0.5) * 0.3, -0.12 - r() * 0.1, (r() - 0.5) * 0.3)), q.identity(), new THREE.Vector3(1, 1, 1)); ap.setMatrixAt(i, m); }
    ap.castShadow = true; g.add(ap);
  }
  return g;
}
function mergeTubes(list) {
  let n = 0, ni = 0; for (const g of list) { n += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = new Uint32Array(ni);
  let o = 0, oi = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx[oi + i] = ix[i] + o; o += g.attributes.position.count; oi += ix.length; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

// garden gnome (~38 cm): red hat, white beard, blue coat, a lantern
function gnome() {
  const g = new THREE.Group();
  const mat = (c, r = 0.45) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const body = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.001, 0], [0.085, 0], [0.09, 0.02], [0.08, 0.12], [0.065, 0.18], [0.001, 0.19]], 30), 32), mat(lin(0.12, 0.25, 0.62)))); g.add(body);
  const belt = sh(new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.008, 8, 32), mat(lin(0.15, 0.08, 0.04)))); belt.rotation.x = Math.PI / 2; belt.position.y = 0.11; g.add(belt);
  const head = sh(new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 18), mat(lin(0.95, 0.72, 0.6)))); head.position.y = 0.225; g.add(head);
  const nose = sh(new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), mat(lin(0.95, 0.55, 0.45)))); nose.position.set(0, 0.22, 0.05); g.add(nose);
  const beard = sh(new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 24, 1, true), mat(lin(0.95, 0.95, 0.93), 0.8))); beard.rotation.x = Math.PI; beard.position.set(0, 0.17, 0.025); beard.scale.set(1, 1, 0.6); g.add(beard);
  const hat = sh(new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.17, 24), mat(lin(0.78, 0.04, 0.03)))); hat.position.set(0, 0.32, -0.005); hat.rotation.x = -0.25; g.add(hat);
  for (const x of [-0.018, 0.018]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), mat(lin(0.02, 0.02, 0.02), 0.2)); e.position.set(x, 0.238, 0.046); g.add(e); }
  return g;
}

export function buildGarden() {
  const g = new THREE.Group(); g.name = 'garden';
  const grass = buildGrass();
  g.add(grass.mesh);
  g.add(buildFlowers(grass.path));
  g.add(buildPath(grass.path));
  // flower beds under the front windows (soil + blooms), both sides of the path
  const soil = new THREE.MeshStandardMaterial({ color: lin(0.20, 0.13, 0.08), roughness: 1 });
  for (const [x0, x1] of [[-5.3, -0.55], [0.55, 5.3]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.06, GARDEN.bedZ1 - GARDEN.bedZ0), soil); b.position.set((x0 + x1) / 2, 0.0, (GARDEN.bedZ0 + GARDEN.bedZ1) / 2); b.receiveShadow = true; g.add(b);
  }
  const r = rng(29), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  const nB = 2400;
  const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), nB);
  for (let i = 0; i < nB; i++) {
    const side = r() < 0.5 ? -1 : 1, x = side * (0.65 + r() * 4.6), z = GARDEN.bedZ0 + 0.05 + r() * (GARDEN.bedZ1 - GARDEN.bedZ0 - 0.1);
    const bloom = r() < 0.45;
    const y = bloom ? 0.22 + r() * 0.28 : 0.05 + r() * 0.3;
    const s = bloom ? 0.016 + r() * 0.012 : 0.04 + r() * 0.04;
    e.set(r(), r() * TAU, r()); q.setFromEuler(e);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * (bloom ? 1 : 0.6), s)); bush.setMatrixAt(i, m);
    const kind = Math.floor(r() * 4);
    if (bloom) bush.setColorAt(i, [c.setRGB(0.85, 0.08, 0.1), c.clone().setRGB(0.95, 0.85, 0.2), c.clone().setRGB(0.55, 0.35, 0.85), c.clone().setRGB(0.95, 0.95, 0.95)][kind]);
    else bush.setColorAt(i, c.setRGB(0.07 + 0.05 * r(), 0.18 + 0.08 * r(), 0.04));
  }
  bush.castShadow = true; bush.receiveShadow = true; g.add(bush);
  // picket fence with a gate gap at the path
  const fz = GARDEN.fenceZ, px = grass.path.xAt(fz);
  const wood = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.84, 0.78), roughness: 0.75 });
  const picket = new THREE.BoxGeometry(0.07, 0.95, 0.022); picket.translate(0, 0.475, 0);
  const tipG = new THREE.ConeGeometry(0.05, 0.07, 4); tipG.rotateY(Math.PI / 4); tipG.translate(0, 0.98, 0);
  const pickets = []; for (let x = -16; x <= 16; x += 0.13) if (Math.abs(x - px) > 0.75) pickets.push(x);
  const pm = new THREE.InstancedMesh(picket, wood, pickets.length), tm = new THREE.InstancedMesh(tipG, wood, pickets.length);
  pickets.forEach((x, i) => { m.makeTranslation(x, 0, fz); pm.setMatrixAt(i, m); tm.setMatrixAt(i, m); });
  pm.castShadow = tm.castShadow = true; pm.receiveShadow = tm.receiveShadow = true; g.add(pm, tm);
  for (const y of [0.25, 0.72]) for (const [x0, x1] of [[-16, px - 0.75], [px + 0.75, 16]]) {
    const rail = sh(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.07, 0.03), wood)); rail.position.set((x0 + x1) / 2, y, fz - 0.025); g.add(rail);
  }
  for (const x of [px - 0.78, px + 0.78]) { const post = sh(new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.15, 0.11), wood)); post.position.set(x, 0.575, fz); g.add(post); }
  // hedges along the sides
  const hedgeMat = new THREE.MeshStandardMaterial({ color: lin(0.10, 0.22, 0.06), roughness: 0.85 });
  hedgeMat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vP;\n' + NOISE_GLSL + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz; transformed += normal * (fbm3(wp0 * 3.0, 3) - 0.5) * 0.18; vP = wp0;');
    s.fragmentShader = 'varying vec3 vP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.55 + 0.8 * fbm3(vP * 9.0, 3);');
  };
  for (const x of [-16.6, 16.6]) { const h = sh(new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.6, 21, 8, 12, 120), hedgeMat)); h.position.set(x, 0.8, 10.5); g.add(h); }
  // trees
  const apple = buildTree({ kind: 'apple', seed: 5, height: 5.2 }); apple.position.set(...[GARDEN.tree[0], 0, GARDEN.tree[1]]); g.add(apple);
  const birch = buildTree({ kind: 'birch', seed: 8, height: 9.0 }); birch.position.set(GARDEN.birch[0], 0, GARDEN.birch[1]); g.add(birch);
  const birch2 = buildTree({ kind: 'birch', seed: 13, height: 8.0 }); birch2.position.set(GARDEN.birch[0] + 1.6, 0, GARDEN.birch[1] + 1.1); birch2.rotation.y = 2; g.add(birch2);
  g.userData.birches = [birch, birch2];
  // bench under the apple tree, the gnome by the path
  const bench = new THREE.Group(); bench.position.set(-5.0, 0, 6.4); bench.rotation.y = 0.9; g.add(bench);
  const bw = new THREE.MeshStandardMaterial({ color: lin(0.45, 0.30, 0.18), roughness: 0.8 });
  for (let i = 0; i < 4; i++) { const s = sh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.03, 0.085), bw)); s.position.set(0, 0.44, -0.15 + i * 0.1); bench.add(s); }
  for (let i = 0; i < 3; i++) { const s = sh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.03), bw)); s.position.set(0, 0.6 + i * 0.12, -0.23); s.rotation.x = -0.15; bench.add(s); }
  for (const x of [-0.65, 0.65]) for (const z of [-0.18, 0.15]) { const l = sh(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), bw)); l.position.set(x, 0.22, z); bench.add(l); }
  // the gnome stands facing the line; it pivots about its back-bottom edge when the ground shakes (and tips over)
  const gn = new THREE.Group(); gn.position.set(GARDEN.gnome[0], 0, GARDEN.gnome[1]); gn.rotation.y = GARDEN.gnomeYaw; g.add(gn);
  const tip = new THREE.Group(); tip.position.z = -0.085; gn.add(tip);
  const gm = gnome(); gm.position.z = 0.085; tip.add(gm);
  // shaking: impacts of the big slabs (line time) → small hops and wobble; after the 11.5 m slab lands it falls back
  function pose(F, S, tau, C) {
    let wob = 0, hop = 0;
    for (let i = 5; i <= 9; i++) {
      const t = tau - C[i];
      if (t > 0 && t < 2.5) { const a = 0.03 * Math.pow(1.5, i - 5); wob += a * Math.exp(-t * 4) * Math.sin(t * 38); hop += a * 0.05 * Math.exp(-t * 9) * Math.abs(Math.sin(t * 60)); }
    }
    const tf = tau - (C[9] + 0.06);
    let fall = 0;
    if (tf > 0) {
      // tips backwards: accelerate, land on its back with a small bounce
      const T = 0.42, u = tf / T;
      fall = u < 1 ? (Math.PI / 2) * u * u : Math.PI / 2 - 0.12 * Math.exp(-(tf - T) * 7) * Math.abs(Math.sin((tf - T) * 16));
    }
    tip.rotation.x = -Math.min(Math.PI / 2, Math.abs(wob) * 0.5 + fall) + (fall > 0 ? 0 : wob * 0.5);
    tip.position.y = hop;
    gm.rotation.z = wob * 0.6;
  }
  return { group: g, grass, gnome: gn, pose };
}
