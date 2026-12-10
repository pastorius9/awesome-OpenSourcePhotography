// Daylight sky (Preetham/Hosek-style analytic model, adapted from three's Sky) used three ways:
//  · the visible sky dome (drawn first, writes no depth, so post sees depth 0 = "sky"),
//  · an equirectangular radiance table for the aerial-perspective fog (post.params.fog.sky),
//  · a PMREM environment (sky + ground bounce) for image-based lighting of every PBR material.
import * as THREE from 'three';

export const SKY_GLSL = /* glsl */`
  uniform vec3 skySun; uniform vec3 skyBetaR, skyBetaM; uniform float skySunE, skyMieG, skyGain, skyDisc, skyGround;
  uniform vec3 skyGroundCol;
  const float SKY_PI = 3.141592653589793;
  vec3 skyRadiance(vec3 direction, float disc){
    float dy = direction.y;
    vec3 dir = normalize(vec3(direction.x, max(dy, 0.0), direction.z));
    float zenithAngle = acos(max(0.0, dir.y));
    float inv = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / SKY_PI), -1.253));
    float sR = 8.4E3 * inv, sM = 1.25E3 * inv;
    vec3 Fex = exp(-(skyBetaR * sR + skyBetaM * sM));
    float cosTheta = dot(dir, skySun);
    float rPhase = 0.05968310365946075 * (1.0 + pow(cosTheta * 0.5 + 0.5, 2.0));
    float g2 = skyMieG * skyMieG;
    float mPhase = 0.07957747154594767 * ((1.0 - g2) / pow(1.0 - 2.0 * skyMieG * cosTheta + g2, 1.5));
    vec3 bR = skyBetaR * rPhase, bM = skyBetaM * mPhase;
    vec3 Lin = pow(skySunE * ((bR + bM) / (skyBetaR + skyBetaM)) * (1.0 - Fex), vec3(1.5));
    Lin *= mix(vec3(1.0), pow(skySunE * ((bR + bM) / (skyBetaR + skyBetaM)) * Fex, vec3(0.5)), clamp(pow(1.0 - skySun.y, 5.0), 0.0, 1.0));
    vec3 L0 = vec3(0.1) * Fex;
    vec3 c = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
    float sd = clamp((dot(normalize(direction), skySun) - 0.99996) * 60000.0, 0.0, 1.0) * disc;
    c += sd * min(skySunE * Fex, vec3(80.0)) * 19.0 * skyDisc;
    c *= skyGain;
    // below the horizon: ground bounce, darkening towards the nadir
    if (dy < 0.0) c = mix(c, skyGroundCol, clamp(-dy * 12.0, 0.0, 1.0) * skyGround);
    return c;
  }
`;

const totalRayleigh = new THREE.Vector3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const MieConst = new THREE.Vector3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);

export function skyUniforms({ sunDir, turbidity = 2.6, rayleigh = 1.4, mie = 0.006, mieG = 0.8, gain = 1.0, ground = new THREE.Color(0.06, 0.07, 0.05) }) {
  const sun = sunDir.clone().negate().normalize();          // towards the sun
  const EE = 1000.0, cutoff = 1.6110731556870734, steep = 1.5;
  const zc = Math.max(-1, Math.min(1, sun.y));
  const sunE = EE * Math.max(0, 1 - Math.exp(-((cutoff - Math.acos(zc)) / steep)));
  const sunfade = 1 - Math.min(1, Math.max(0, 1 - Math.exp(sun.y * 450000 / 450000)));
  const rc = rayleigh - (1 - sunfade);
  const betaR = totalRayleigh.clone().multiplyScalar(rc);
  const c = 0.2 * turbidity * 10E-18;
  const betaM = MieConst.clone().multiplyScalar(0.434 * c * mie);
  return {
    skySun: { value: sun }, skyBetaR: { value: betaR }, skyBetaM: { value: betaM }, skySunE: { value: sunE },
    skyMieG: { value: mieG }, skyGain: { value: gain }, skyDisc: { value: 1 }, skyGround: { value: 1 }, skyGroundCol: { value: ground.clone() },
  };
}

// the visible dome: a unit sphere that follows the camera (attach it to the scene, not the floating root)
export function makeSkyDome(uniforms) {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4((modelViewMatrix * vec4(position, 0.0)).xyz, 1.0); gl_Position = p; gl_Position.z = 0.0; }`,
    fragmentShader: SKY_GLSL + /* glsl */`varying vec3 vDir; void main(){ gl_FragColor = vec4(skyRadiance(normalize(vDir), 1.0), 1.0); }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
  m.frustumCulled = false; m.renderOrder = -1000;
  return m;
}

// equirectangular radiance table (no sun disc) for the fog's in-scattered colour
export function renderSkyTable(renderer, uniforms, w = 256, h = 128) {
  const rtT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rtT.texture.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: SKY_GLSL + /* glsl */`varying vec2 vUv; void main(){
      float phi = (vUv.x - 0.5) * 6.2831853, th = (vUv.y - 0.5) * 3.1415927;
      vec3 d = vec3(cos(th) * cos(phi), sin(th), cos(th) * sin(phi));
      gl_FragColor = vec4(skyRadiance(d, 0.0), 1.0); }`,
    depthTest: false, depthWrite: false,
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(q);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rtT); renderer.render(sc, cam); renderer.setRenderTarget(prev);
  mat.dispose(); g.dispose();
  return rtT;
}

// PMREM environment from the sky (+ optional extra objects in the env scene)
export function renderSkyEnv(renderer, uniforms, extra = []) {
  const sc = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: SKY_GLSL + /* glsl */`varying vec3 vDir; void main(){ gl_FragColor = vec4(skyRadiance(normalize(vDir), 0.0), 1.0); }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), mat);
  sc.add(dome); for (const e of extra) sc.add(e);
  const pm = new THREE.PMREMGenerator(renderer);
  const rtE = pm.fromScene(sc, 0, 0.1, 100);
  pm.dispose(); mat.dispose(); dome.geometry.dispose();
  return rtE.texture;
}
