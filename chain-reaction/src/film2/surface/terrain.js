// Valley, foothills and mountains: a camera-centred radial grid (fixed for a shot, so nothing swims) displaced
// by the CPU-generated heightmap (layout.terrain()), shaded procedurally: patchwork fields with hedgerows on the
// valley floor, meadows, forests, rock and snow, with a precomputed horizon map for the mountains' own shadows.
import * as THREE from 'three';
import * as L from '../layout.js';
import { NOISE_GLSL } from '../glsl.js';
import { landTex, pathXTex, roadUniforms, LAND_GLSL, CORRIDOR_GLSL, ROAD_GLSL } from './land.js';

export function buildTerrain() {
  const T = L.terrain();
  const N = T.N, SZ = T.SZ;
  const hTex = new THREE.DataTexture(T.data, N, N, THREE.RedFormat, THREE.FloatType);
  hTex.minFilter = hTex.magFilter = THREE.NearestFilter; hTex.needsUpdate = true;
  // horizon shadows for the fixed sun: march towards the sun from every texel
  const sh = new Uint8Array(N * N);
  const sd = L.SUN_DIR, horiz = Math.hypot(sd.x, sd.z), tanEl = -sd.y / horiz;
  const dx = -sd.x / horiz, dz = -sd.z / horiz, texel = SZ / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h0 = T.data[j * N + i];
    let m = 1e9;
    for (let k = 1; k < 72; k++) {
      const d = k * 1.0;
      const fi = i + dx * d, fj = j + dz * d;
      if (fi < 0 || fj < 0 || fi > N - 1 || fj > N - 1) break;
      const ii = fi | 0, jj = fj | 0;
      const th = T.data[jj * N + ii];
      const rayH = h0 + d * texel * tanEl;
      m = Math.min(m, rayH - th);
    }
    sh[j * N + i] = Math.max(0, Math.min(255, (m + 25) / 70 * 255));
  }
  const sTex = new THREE.DataTexture(sh, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  sTex.minFilter = sTex.magFilter = THREE.LinearFilter; sTex.needsUpdate = true;

  // radial grid: rings r_k = r0 q^k
  const SEG = 384, r0 = 0.4, q = 1.021, rMax = 62000;
  const rings = [0]; let r = r0; while (r < rMax) { rings.push(r); r *= q; }
  const pos = [], idx = [];
  pos.push(0, 0, 0);
  for (let k = 1; k < rings.length; k++) for (let s = 0; s < SEG; s++) { const a = s / SEG * Math.PI * 2 + (k % 2) * Math.PI / SEG; pos.push(Math.cos(a) * rings[k], 0, Math.sin(a) * rings[k]); }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
  for (let k = 1; k < rings.length - 1; k++) {
    const a0 = 1 + (k - 1) * SEG, b0 = 1 + k * SEG;
    for (let s = 0; s < SEG; s++) {
      const s1 = (s + 1) % SEG;
      if (k % 2) { idx.push(a0 + s, a0 + s1, b0 + s); idx.push(a0 + s1, b0 + s1, b0 + s); }
      else { idx.push(a0 + s, b0 + s1, b0 + s); idx.push(a0 + s, a0 + s1, b0 + s1); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0).map((v, i) => i % 3 === 1 ? 1 : 0), 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), rMax * 1.5);

  const U = {
    tHeight: { value: hTex }, tHorizon: { value: sTex }, uSize: { value: SZ }, uRes: { value: N },
    uCenter: { value: new THREE.Vector2() }, uCam: { value: new THREE.Vector2() }, uTime: { value: 0 }, uGardenR: { value: 26 },
    tLand: { value: landTex }, tPathX: { value: pathXTex }, ...roadUniforms(),
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh2) => {
    Object.assign(sh2.uniforms, U);
    const common = /* glsl */`
      uniform sampler2D tHeight, tHorizon; uniform float uSize, uRes, uTime, uGardenR; uniform vec2 uCenter, uCam;
      float hAt(vec2 xz){
        vec2 f = (xz / uSize + 0.5) * (uRes - 1.0); vec2 i = floor(f); vec2 u = f - i; float d = 1.0 / uRes;
        vec2 c = (i + 0.5) * d;
        float a = texture2D(tHeight, c).r, b = texture2D(tHeight, c + vec2(d, 0.0)).r, e = texture2D(tHeight, c + vec2(0.0, d)).r, g = texture2D(tHeight, c + vec2(d, d)).r;
        return mix(mix(a, b, u.x), mix(e, g, u.x), u.y);
      }
    `;
    sh2.vertexShader = common + `varying vec2 vXZ; varying float vH; varying vec3 vNrm;\n` + sh2.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec2 sxz = uCenter + position.xz;
        float tx = uSize / (uRes - 1.0);
        float hx = hAt(sxz + vec2(tx, 0.0)) - hAt(sxz - vec2(tx, 0.0));
        float hz = hAt(sxz + vec2(0.0, tx)) - hAt(sxz - vec2(0.0, tx));
        vec3 objectNormal = normalize(vec3(-hx, 2.0 * tx, -hz));
        vNrm = objectNormal;`)
      .replace('#include <begin_vertex>', /* glsl */`
        float hh = hAt(sxz);
        vXZ = sxz; vH = hh;
        float dc = length(sxz - uCam);
        vec3 transformed = vec3(position.x, hh - dc * dc / (2.0 * 6.371e6), position.z);`);
    sh2.fragmentShader = common + NOISE_GLSL + /* glsl */`
      varying vec2 vXZ; varying float vH; varying vec3 vNrm;
      float vRoadMask = 0.0;
      vec3 lin(vec3 c){ return c * c; }
      ${LAND_GLSL}
      ${CORRIDOR_GLSL}
      ${ROAD_GLSL}
      float rdg(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { float n = 1.0 - abs(gnoise(p)); s += a * n * n; p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 1.7); a *= 0.5; } return s; }
      float detailH(vec2 q, float m, float pxm){
        float big = 70.0 * rdg(q / 460.0) + 18.0 * rdg(q / 110.0) * (1.0 - smoothstep(20.0, 60.0, pxm));
        return m * big + 2.0 * gfbm(q / 22.0, 3) * (1.0 - smoothstep(4.0, 12.0, pxm));
      }
      float vDet = 0.0;
      // patchwork of fields with crop rows and tramlines, grassy margins, hedgerows
      vec3 fields(vec2 p, float pxm, out float rough, out float hedge){
        vec2 fq; float fang;
        vec3 fi = lfield(p, fq, fang);
        float id = fi.x;
        hedge = 1.0 - smoothstep(1.2, 3.2 + 1.5 * ltn(p / 9.0), fi.y);
        float margin = 1.0 - smoothstep(0.8, 2.2, fi.z);
        vec3 c; float rowA = 0.0;
        if (id < 0.16) { c = lin(vec3(0.66, 0.58, 0.31)); rowA = 0.10; }       // ripe wheat
        else if (id < 0.26) { c = lin(vec3(0.74, 0.68, 0.42)); rowA = 0.08; }  // barley stubble
        else if (id < 0.42) { c = lin(vec3(0.33, 0.47, 0.16)); rowA = 0.16; }  // young crop
        else if (id < 0.58) { c = lin(vec3(0.29, 0.43, 0.14)); rowA = 0.0; }   // pasture
        else if (id < 0.68) { c = lin(vec3(0.40, 0.29, 0.19)); rowA = 0.22; }  // ploughed
        else if (id < 0.78) { c = lin(vec3(0.50, 0.53, 0.25)); rowA = 0.06; }  // hay
        else if (id < 0.83) { c = lin(vec3(0.80, 0.70, 0.10)); rowA = 0.06; }  // rapeseed
        else if (id < 0.86) { c = lin(vec3(0.50, 0.44, 0.62)); rowA = 0.25; }  // lavender
        else c = lin(vec3(0.24, 0.38, 0.12));                                  // clover
        // rows along the field's own direction (anti-aliased by distance), tramlines every 24 m
        float dir = fract(id * 7.13) > 0.5 ? fq.x : fq.y;
        float rowW = max(pxm * 1.5, 1e-3);
        float rows = 0.5 + 0.5 * sin(dir * 6.2832 / 0.75) * (1.0 - smoothstep(0.08, 0.3, rowW));
        float tram = 1.0 - smoothstep(0.25, 0.6 + rowW, abs(mod(dir + 3.0, 24.0) - 12.0) - 0.0);
        c *= 1.0 - rowA * rows;
        c *= 1.0 - 0.18 * tram * step(rowA, 0.3) * step(0.01, rowA);
        // patchy growth, moisture
        c *= 0.82 + 0.36 * fbm2(p / 23.0, 3);
        c = mix(c, lin(vec3(0.30, 0.42, 0.15)) * (0.8 + 0.4 * fbm2(p / 3.0, 2)), margin * 0.85);
        rough = 0.9;
        return c;
      }
    ` + sh2.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        vec3 Nw = normalize(vNrm);
        float alt = vH;
        // detail relief in the hills and mountains: ridged gullies at two scales + rubble, as a normal perturbation
        float pxmD = length(fwidth(vXZ));
        float mtn = smoothstep(60.0, 700.0, alt);
        vec3 Nd;
        {
          float e = max(4.0, pxmD * 1.5);
          float h0 = detailH(vXZ, mtn, pxmD), hx = detailH(vXZ + vec2(e, 0.0), mtn, pxmD), hz = detailH(vXZ + vec2(0.0, e), mtn, pxmD);
          Nd = normalize(Nw + vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * (0.35 + 0.9 * mtn));
          vDet = h0;
        }
        float slope = 1.0 - Nd.y;
        float n1 = fbm2(vXZ / 260.0, 4), n2 = fbm2(vXZ / 37.0, 3), n3 = gnoise(vXZ / 1500.0);
        float rgh = 0.9, hedge = 0.0;
        float pxm = length(fwidth(vXZ));
        vec3 fieldC = fields(vXZ, pxm, rgh, hedge);
        vec3 meadow = lin(vec3(0.33, 0.45, 0.17)) * (0.8 + 0.4 * n2);
        vec3 forest = lin(vec3(0.10, 0.17, 0.07)) * (0.6 + 0.8 * fbm2(vXZ / 9.0, 3));
        float crev = smoothstep(-0.6, 0.5, (vDet - 40.0 * mtn) / max(8.0, 50.0 * mtn));
        vec3 rock = mix(lin(vec3(0.33, 0.31, 0.29)), lin(vec3(0.47, 0.44, 0.40)), fbm2(vXZ / 90.0, 3)) * (0.6 + 0.55 * crev) * (0.9 + 0.2 * n2);
        vec3 snow = vec3(0.86, 0.88, 0.92);
        float valley = 1.0 - smoothstep(60.0, 240.0, alt + 90.0 * n1);
        vec3 c = mix(meadow, fieldC, valley);
        c = mix(c, lin(vec3(0.14, 0.22, 0.08)), hedge * valley * 0.85);
        float forestMask = smoothstep(0.57, 0.61, lforest(vXZ) + 0.12 * (1.0 - valley) - 0.0002 * max(0.0, alt - 1700.0)) * (1.0 - smoothstep(1750.0, 2050.0, alt + 200.0 * n1));
        forestMask *= smoothstep(-6.0, 6.0, lcorridor(vXZ) - lclear(vXZ.y));
        forestMask *= 1.0 - smoothstep(0.5, 0.75, slope);
        c = mix(c, forest, forestMask);
        float rockMask = smoothstep(0.32, 0.52, slope + 0.15 * n1) + smoothstep(2000.0, 2500.0, alt + 300.0 * n1) * 0.8;
        c = mix(c, rock, clamp(rockMask, 0.0, 1.0));
        float snowMask = smoothstep(2350.0, 2650.0, alt + 350.0 * n1 + 120.0 * n2) * (1.0 - smoothstep(0.55, 0.85, slope + 0.2 * n2));
        c = mix(c, snow, snowMask);
        rgh = mix(rgh, 0.95, rockMask * 0.5); rgh = mix(rgh, 0.55, snowMask);
        // the garden lawn around the house (the lawn mesh covers it near the camera)
        float gard = 1.0 - smoothstep(uGardenR, uGardenR + 6.0, length(vXZ - vec2(0.0, 8.0)));
        c = mix(c, lin(vec3(0.30, 0.46, 0.15)) * (0.85 + 0.3 * n2), gard);
        // the country road: asphalt, white edge lines, dashed centre line, gravel shoulders
        {
          vec2 rd = lroad(vXZ);
          float hw = 3.1;
          float shoulder = 1.0 - smoothstep(hw + 0.6, hw + 1.4, rd.x);
          float asphalt = 1.0 - smoothstep(hw - 0.05, hw + 0.05 + pxm, rd.x);
          vec3 asp = vec3(0.045, 0.045, 0.047) * (0.85 + 0.3 * vnoise(vXZ * 3.0)) * (0.9 + 0.2 * fbm2(vXZ / 6.0, 2));
          float edgeL = (1.0 - smoothstep(0.06, 0.06 + pxm, abs(rd.x - (hw - 0.25)))) * 0.9;
          float centre = (1.0 - smoothstep(0.06, 0.06 + pxm, rd.x)) * step(0.5, fract(rd.y / 9.0));
          c = mix(c, lin(vec3(0.46, 0.43, 0.38)) * (0.8 + 0.4 * vnoise(vXZ * 4.0)), shoulder);
          c = mix(c, asp, asphalt);
          c = mix(c, vec3(0.62), max(edgeL, centre) * asphalt * (1.0 - smoothstep(0.5, 2.0, pxm)));
          rgh = mix(rgh, 0.75, asphalt);
          vRoadMask = asphalt;
        }
        // horizon shadow of the mountains
        float hs = texture2D(tHorizon, vXZ / uSize + 0.5).r;
        c *= mix(0.42, 1.0, hs);
        vec4 diffuseColor = vec4(c, 1.0);`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        normal = normalize((viewMatrix * vec4(Nd, 0.0)).xyz);`);
    sh2.fragmentShader = sh2.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.userData.noVel = true;
  return {
    mesh, U, sample: T.sample,
    // centre the grid (set coordinates) for a shot; cam: camera xz for the curvature drop
    place(cx, cz, camX, camZ, S) { mesh.position.set(cx, 0, cz); U.uCenter.value.set(cx, cz); U.uCam.value.set(camX, camZ); U.uTime.value = S; },
  };
}
