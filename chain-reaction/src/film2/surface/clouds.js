// A sea of cumulus tops filling the mountain valleys (base ~1 700 m): a camera-centred radial sheet displaced into
// billows, lit by the morning sun (wrap + silver lining), thinning to gaps; fades where peaks rise through it.
import * as THREE from 'three';
import * as L from '../layout.js';
import { NOISE_GLSL } from '../glsl.js';

export function buildClouds({ base = 1700, R = 45000 } = {}) {
  const T = L.terrain();
  const SEG = 256, r0 = 20, q = 1.03;
  const rings = [0]; let r = r0; while (r < R) { rings.push(r); r *= q; }
  const pos = [0, 0, 0], idx = [];
  for (let k = 1; k < rings.length; k++) for (let s = 0; s < SEG; s++) { const a = s / SEG * Math.PI * 2 + (k % 2) * Math.PI / SEG; pos.push(Math.cos(a) * rings[k], 0, Math.sin(a) * rings[k]); }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
  for (let k = 1; k < rings.length - 1; k++) { const a0 = 1 + (k - 1) * SEG, b0 = 1 + k * SEG; for (let s = 0; s < SEG; s++) { const s1 = (s + 1) % SEG; idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s); } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.5);
  const hTex = new THREE.DataTexture(T.data, T.N, T.N, THREE.RedFormat, THREE.FloatType); hTex.needsUpdate = true;
  const U = {
    uCenter: { value: new THREE.Vector2() }, uTime: { value: 0 }, uBase: { value: base }, uAmt: { value: 1 },
    uSun: { value: L.SUN_DIR.clone().negate() }, tHeight: { value: hTex }, uSize: { value: T.SZ }, uRes: { value: T.N }, uCamH: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, alphaToCoverage: true, side: THREE.DoubleSide,
    vertexShader: NOISE_GLSL + /* glsl */`
      uniform vec2 uCenter; uniform float uTime, uBase, uAmt;
      varying vec3 vW; varying float vB; varying vec3 vN;
      float billow(vec2 p){
        vec2 w = p / 2600.0 + 0.25 * vec2(gfbm(p / 7000.0, 2), gfbm(p / 7000.0 + 5.2, 2)) + vec2(uTime * 0.004, 0.0);
        float b = 0.0, a = 0.5; vec2 x = w;
        for (int i = 0; i < 5; i++) { b += a * (1.0 - abs(gnoise(x))); x = mat2(1.7, 1.1, -1.1, 1.7) * x + vec2(2.3, 7.1); a *= 0.5; }
        return b;      // ~0.3 … 0.95
      }
      void main(){
        vec2 p = uCenter + position.xz;
        float b = billow(p);
        float cover = smoothstep(0.42, 0.62, b) * uAmt;
        float h = uBase + 420.0 * pow(max(0.0, b - 0.35), 1.6) * cover;
        float e = 40.0 + length(position.xz) * 0.01;
        float bx = billow(p + vec2(e, 0.0)), bz = billow(p + vec2(0.0, e));
        float hx = uBase + 420.0 * pow(max(0.0, bx - 0.35), 1.6) * smoothstep(0.42, 0.62, bx) * uAmt;
        float hz = uBase + 420.0 * pow(max(0.0, bz - 0.35), 1.6) * smoothstep(0.42, 0.62, bz) * uAmt;
        vN = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
        vB = cover;
        vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.0);
        vW = vec3(p.x, h, p.y);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform vec3 uSun; uniform sampler2D tHeight; uniform float uSize, uRes, uBase, uCamH;
      varying vec3 vW; varying float vB; varying vec3 vN;
      float hAt(vec2 xz){ return texture2D(tHeight, xz / uSize + 0.5).r; }
      void main(){
        float fine = gfbm(vW.xz / 160.0, 4) * 0.5 + 0.5;
        float a = smoothstep(0.08, 0.5, vB * (0.75 + 0.5 * fine));
        // peaks rising through: thin the sheet where the ground is near or above it
        float gh = hAt(vW.xz);
        a *= 1.0 - smoothstep(-160.0, 40.0, gh - vW.y);
        if (a < 0.02) discard;
        vec3 n = normalize(vN + 0.35 * vec3(gnoise(vW.xz / 70.0), 0.0, gnoise(vW.xz / 70.0 + 3.7)));
        float nl = dot(n, uSun);
        float wrap = clamp((nl + 0.45) / 1.45, 0.0, 1.0);
        float thick = smoothstep(0.1, 0.9, vB);
        vec3 sunC = vec3(1.0, 0.90, 0.78) * 2.6, sky = vec3(0.42, 0.55, 0.78) * 0.9;
        vec3 c = sunC * wrap * (0.55 + 0.45 * fine) + sky * (0.55 + 0.45 * n.y);
        c *= mix(0.72, 1.0, thick);
        // silver lining: thin edges glow when looking towards the sun
        c += sunC * 0.6 * (1.0 - thick) * a;
        gl_FragColor = vec4(c * 0.62, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.userData.noVel = true;
  return { mesh, U, place(cx, cz, S, camH) { mesh.position.set(cx, 0, cz); U.uCenter.value.set(cx, cz); U.uTime.value = S; U.uCamH.value = camH; } };
}
