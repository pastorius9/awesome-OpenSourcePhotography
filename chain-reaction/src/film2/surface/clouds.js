// A sea of clouds under the giant slabs: a camera-centred radial sheet over an inversion-layer deck, piled into
// cumulus. The shape is a heightfield — a gentle swell, three octaves of domes (sphere caps in jittered cells,
// smoothly unioned so the creases between turrets stay soft) and two of fine fbm — and the sheet is only where the
// view ray enters it: each pixel marches on into a fuzzy-topped volume under that surface, so edges seen at a
// grazing angle turn translucent, and is lit by how much cloud the sunlight must cross to reach it (a single- and
// a multiple-scattering term), plus blue skylight and cloud-to-cloud bounce falling off in the creases. The slabs'
// and peaks' shadows come through the sun's shadow map. It thins into ragged gaps over the valleys and where peaks
// rise through.
import * as THREE from 'three';
import * as L from '../layout.js';
import { NOISE_GLSL } from '../glsl.js';

const CLOUD_GLSL = /* glsl */`
  uniform float uBase, uAmt; uniform vec2 uWind;
  float caps(vec2 q, float seed, float r0){
    vec2 i = floor(q), f = fract(q);
    float m = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 d = f - (g + 0.15 + 0.7 * h22(i + g + seed));
      float r = r0 + (0.94 - r0) * h12(i + g + seed + 17.3);
      float v = sqrt(max(r * r - dot(d, d), 0.0));
      float hk = max(0.16 - abs(m - v), 0.0) / 0.16;
      m = max(m, v) + hk * hk * 0.04;
    }
    return m;
  }
  // where cumulus piles up highest (0.45 … 1)
  float clump(vec2 p){ return 0.45 + 0.55 * smoothstep(-0.35, 0.3, gfbm(p / 9000.0 + vec2(3.1, 7.4), 3)); }
  // cloud cover: below ~ -0.4 the gaps over the valleys
  float cover(vec2 p){ return gfbm(p / 7000.0 + vec2(11.7, 2.9), 3); }
  // the slowly varying part of the field at a point: (clump, warp offset)
  vec3 cloudCtx(vec2 p){ vec2 q = p + uWind; return vec3(clump(p) * uAmt, 350.0 * vec2(gnoise(q / 2600.0 + 5.0), gnoise(q / 2600.0 + 9.0))); }
  // height above the deck level: octaves [0, n) with level-of-detail weights w (caps ×3, fbm) and w5 (fbm)
  float cloudH(vec2 p, vec3 cx, int n, vec4 w, float w5){
    vec2 q = p + uWind, wq = q + cx.yz;
    float cl = cx.x;
    float h = 60.0 * gfbm(q / 4200.0, 2);
    h += cl * 640.0 * w.x * caps(wq / 1700.0, 1.0, 0.6);
    if (n > 1) h += (0.5 + 0.5 * cl) * 300.0 * w.y * caps(wq / 560.0, 14.7, 0.6);
    if (n > 2) h += 115.0 * w.z * (caps(wq / 190.0, 29.3, 0.74) - 0.6);
    if (n > 3) h += 26.0 * w.w * gnoise(wq / 58.0 + 1.9);
    if (n > 4) h += 10.0 * w5 * gnoise(wq / 20.0 + 4.4);
    return h;
  }
`;

export function buildClouds({ base = 1700, R = 45000 } = {}) {
  const T = L.terrain();
  const SEG = 512, r0 = 15, q = 1.016;
  const rings = [0]; let r = r0; while (r < R) { rings.push(r); r *= q; }
  const pos = [0, 0, 0], idx = [];
  for (let k = 1; k < rings.length; k++) for (let s = 0; s < SEG; s++) { const a = s / SEG * Math.PI * 2 + (k % 2) * Math.PI / SEG; pos.push(Math.cos(a) * rings[k], 0, Math.sin(a) * rings[k]); }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
  for (let k = 1; k < rings.length - 1; k++) { const a0 = 1 + (k - 1) * SEG, b0 = 1 + k * SEG; for (let s = 0; s < SEG; s++) { const s1 = (s + 1) % SEG; idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s); } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
  const hTex = new THREE.DataTexture(T.data, T.N, T.N, THREE.RedFormat, THREE.FloatType); hTex.needsUpdate = true;
  const sunTo = L.SUN_DIR.clone().negate();
  const U = {
    uCenter: { value: new THREE.Vector2() }, uBase: { value: base }, uAmt: { value: 1 }, uWind: { value: new THREE.Vector2() },
    uSun: { value: sunTo }, uSunCol: { value: new THREE.Color(1.0, 0.89, 0.74).multiplyScalar(3.3) },
    tHeight: { value: hTex }, uSize: { value: T.SZ }, uR: { value: R },
    tShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uDebug: { value: 0 },
    uGain: { value: 1.2 },
    // look: cavity darkening, single-scatter share and its extinction, bounce, skylight colour, fine-detail scale
    // (softer crevices, more of the diffuse multiple scattering, a less blue shade: cumulus, not a snowfield)
    uCavK: { value: 0.25 }, uSSw: { value: 0.45 }, uSigSS: { value: 0.028 }, uBounceK: { value: 0.13 },
    uSkyCol: { value: new THREE.Color(0.19, 0.29, 0.53) }, uFine: { value: 1.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, alphaToCoverage: true, side: THREE.DoubleSide,
    vertexShader: NOISE_GLSL + CLOUD_GLSL + /* glsl */`
      uniform vec2 uCenter;
      varying vec3 vP; varying vec3 vRW; varying float vR;
      void main(){
        vec2 p = uCenter + position.xz;
        float r = length(position.xz);
        // octaves the mesh can carry: ring spacing ~1.6 % of the radius
        float sp = max(0.016 * r, 4.0);
        vec4 w = vec4(smoothstep(2.0, 5.0, 1700.0 / sp), smoothstep(2.0, 5.0, 560.0 / sp), smoothstep(2.0, 5.0, 190.0 / sp), 0.0);
        float h = uBase + cloudH(p, cloudCtx(p), 3, w, 0.0);
        vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.0);
        vP = vec3(p.x, h, p.y); vRW = wp.xyz; vR = r;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: NOISE_GLSL + CLOUD_GLSL + /* glsl */`
      uniform vec3 uSun, uSunCol; uniform sampler2D tHeight, tShadow; uniform float uSize, uR, uShadowOn, uDebug, uGain; uniform mat4 uShadowM;
      uniform float uCavK, uSSw, uSigSS, uBounceK, uFine; uniform vec3 uSkyCol;
      varying vec3 vP; varying vec3 vRW; varying float vR;
      float hAt(vec2 xz){ return texture2D(tHeight, xz / uSize + 0.5).r; }
      float slabShadow(vec3 rw){
        if (uShadowOn < 0.5) return 1.0;
        vec4 c = uShadowM * vec4(rw, 1.0); c.xyz /= c.w;
        if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z <= 0.0) return 1.0;
        float s = 0.0, px = 9.0 / 4096.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.39996 + 0.5, r = sqrt((float(i) + 0.5) / 12.0);
          s += step(texture2D(tShadow, c.xy + vec2(cos(a), sin(a)) * r * px).r, c.z + 0.0004);
        }
        float edge = smoothstep(0.0, 0.03, min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y)));
        return mix(1.0, s / 12.0, edge);
      }
      float hgr(float c, float g){ float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
      void main(){
        vec2 p0 = vP.xz;
        vec2 fw = fwidth(p0); float mpp = max(max(fw.x, fw.y), 0.3);
        // the two big octaves at the mesh's own level of detail (so the volume sits on the drawn surface); the finer
        // ones (zero-mean) at the pixel's
        float sp = max(0.016 * vR, 4.0);
        vec4 w = vec4(smoothstep(2.0, 5.0, 1700.0 / sp), smoothstep(2.0, 5.0, 560.0 / sp), smoothstep(1.5, 4.0, 190.0 / mpp), smoothstep(1.5, 4.0, 58.0 / mpp));
        float w5 = smoothstep(1.5, 4.0, 20.0 / mpp) * uFine;
        w.w *= uFine;
        vec3 cx = cloudCtx(p0);
        // cover: ragged gaps, thinning where the ground rises through the deck, fading at the far rim
        float fine = gfbm(p0 / 90.0 + uWind / 90.0, 2);
        float cv = cover(p0) + 0.42 + 0.05 * fine + 0.25 * cx.x;
        float a = smoothstep(0.02, 0.16, cv);
        a *= 1.0 - smoothstep(-140.0, 30.0, hAt(p0) - vP.y + 40.0 * fine);
        a *= 1.0 - smoothstep(0.72 * uR, 0.97 * uR, vR);
        if (a < 0.03) discard;
        // the view ray, on into the fuzzy-topped volume under the surface
        vec3 V = normalize(vRW - cameraPosition);
        float sinD = max(-V.y, 0.06);
        // from 60 m above the drawn surface to 100 m below it: the finer octaves the mesh lacks lie in between
        vec3 x0 = vP - V * (60.0 / sinD);
        float dt = clamp(16.0 / sinD, 5.0, 260.0);
        // fixed steps (no dither); the entry point found by interpolating the crossing between two samples
        vec3 x = x0, xPrev = x0;
        float od = 0.0, ddPrev = -1e4, found = 0.0; vec3 pL = x0;
        for (int i = 0; i < 10; i++) {
          float H = uBase + cloudH(x.xz, cx, 5, w, w5);
          // fuzz: a coherent 3-D wisp noise on the fuzzy top
          float dd = H - x.y + w5 * 30.0 * (fbm3(vec3(x.x + uWind.x, x.y * 1.3, x.z + uWind.y) / 17.0, 3) - 0.44);
          od += smoothstep(-6.0, 22.0, dd) * min(dt, 40.0) * 0.05;
          if (found < 0.5 && dd > 4.0) {
            float f = ddPrev < -1e3 ? 0.0 : clamp((4.0 - ddPrev) / (dd - ddPrev), 0.0, 1.0);
            pL = mix(xPrev, x, f) + V * 6.0; found = 1.0;
          }
          ddPrev = dd; xPrev = x;
          x += V * dt;
        }
        if (found < 0.5) pL = xPrev;
        float depthL = 8.0;
        a *= 1.0 - exp(-od);
        if (a < 0.03) discard;
        vec3 rwL = vRW + (pL - vP);
        // sunlight: the length of cloud it crosses on the way in
        float Ls = 0.0, t = 6.0, tp = 0.0;
        vec4 ws = vec4(w.x, w.y, w.z, 0.0);
        for (int i = 0; i < 9; i++) {
          float tm = 0.5 * (t + tp);
          vec3 s = pL + uSun * tm;
          float H = uBase + cloudH(s.xz, cx, 3, ws, 0.0);
          Ls += smoothstep(-6.0, 22.0, H - s.y) * (t - tp);
          tp = t; t *= 1.8;
        }
        float sl = slabShadow(rwL);
        float cosT = dot(uSun, V);
        float ph = 0.62 * hgr(cosT, 0.55) + 0.38 * hgr(cosT, -0.2);
        float Tss = exp(-uSigSS * Ls), Tms = exp(-0.006 * Ls);
        float sunL = (uSSw * Tss * ph + (1.0 - uSSw) * Tms) * sl;
        // skylight from above, bounce from the cloud around; both fall off into the creases and the depths
        float e = clamp(mpp, 3.0, 200.0);
        float h0 = cloudH(pL.xz, cx, 4, w, 0.0);
        float hx = cloudH(pL.xz + vec2(e, 0.0), cx, 4, w, 0.0), hz = cloudH(pL.xz + vec2(0.0, e), cx, 4, w, 0.0);
        vec3 n = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));
        // the big turrets: their sunward flanks brighter, the far ones dimmer (light diffusing round the dome)
        float hb = cloudH(pL.xz, cx, 2, w, 0.0);
        float hbx = cloudH(pL.xz + vec2(60.0, 0.0), cx, 2, w, 0.0), hbz = cloudH(pL.xz + vec2(0.0, 60.0), cx, 2, w, 0.0);
        vec3 nb = normalize(vec3(-(hbx - hb) / 60.0, 1.0, -(hbz - hb) / 60.0));
        float lamb = clamp(0.45 + 0.75 * dot(nb, uSun), 0.3, 1.15);
        sunL *= mix(1.0, lamb, 0.6);
        float h3 = cloudH(pL.xz, cx, 3, w, 0.0);
        float cav = 1.0 - uCavK + uCavK * smoothstep(-70.0, 30.0, h3 - hb);
        float amb = cav * exp(-0.012 * max(depthL, 0.0));
        vec3 sunRad = uSunCol * vec3(1.0, 1.02, 1.07) * (0.92 / 3.14159);
        vec3 sky = uSkyCol * (0.5 + 0.5 * n.y);
        vec3 bounce = vec3(0.85, 0.84, 0.82) * uBounceK * (0.6 + 0.4 * Tms);
        vec3 c = (sunRad * sunL + (sky + bounce) * amb) * uGain;
        if (uDebug > 0.5) c = uDebug < 1.5 ? vec3(Tss, Tms, sl) : uDebug < 2.5 ? vec3(od / 4.0, cav, amb) : n * 0.5 + 0.5;
        gl_FragColor = vec4(c, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.userData.noVel = true;
  let sunLight = null;
  // the shadow map exists (and its matrix is current) only once the renderer has drawn it: hook in per draw
  mesh.onBeforeRender = () => {
    const sm = sunLight && sunLight.shadow && sunLight.shadow.map;
    if (sm && sm.depthTexture) { U.tShadow.value = sm.depthTexture; U.uShadowM.value.copy(sunLight.shadow.matrix); U.uShadowOn.value = 1; }
    else U.uShadowOn.value = 0;
  };
  return {
    mesh, U,
    setSun(light) { sunLight = light; },
    place(cx, cz, S) { mesh.position.set(cx, 0, cz); U.uCenter.value.set(cx, cz); U.uWind.value.set(S * 11.0, S * 4.0); },
  };
}
