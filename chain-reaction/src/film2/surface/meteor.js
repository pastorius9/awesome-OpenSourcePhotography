// The fireball (surface set, metres): the sugar cube coming home through the morning sky.
//  · head: a white-hot point with a golden halo, drawn as a screen-sized sprite (kilometres away the cube is far
//    below a pixel; its light is not), flickering as it ablates
//  · wake + train: a camera-facing ribbon along the path, lit as a cylinder: incandescent near the head, cooling in
//    a fraction of a second into a sunlit smoke train that billows, spreads and drifts with the wind (its texture is
//    tied to the air it was laid in, not to the head)
//  · sparks: bits shed from the head, braked hard by the air, each a short motion-blurred streak; a burst at the flare
import * as THREE from 'three';
import { NOISE_GLSL } from '../glsl.js';

const SENSOR_MM = 24;

export function buildMeteor({ W, H, sunTo = [0.47, 0.47, 0.75] }) {
  const group = new THREE.Group(); group.name = 'meteor';
  // ── the ribbon ──
  const N = 300;
  const pos = new Float32Array(N * 2 * 3), age = new Float32Array(N * 2), emit = new Float32Array(N * 2), side = new Float32Array(N * 2), sdir = new Float32Array(N * 2 * 3);
  for (let i = 0; i < N; i++) for (let s = 0; s < 2; s++) side[i * 2 + s] = s ? 1 : -1;
  const idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAge', new THREE.BufferAttribute(age, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aEmit', new THREE.BufferAttribute(emit, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSdir', new THREE.BufferAttribute(sdir, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setIndex(idx);
  const sun = new THREE.Vector3(...sunTo).normalize();
  const U = { uHot: { value: 1 }, uSmoke: { value: 1 }, uSun: { value: sun }, uTime: { value: 0 }, uDecay: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute float aAge, aSide, aEmit; attribute vec3 aSdir;
      varying float vAge, vSide, vEmit; varying vec3 vSdir, vView;
      void main(){ vAge = aAge; vSide = aSide; vEmit = aEmit; vSdir = aSdir;
        vec4 wp = modelMatrix * vec4(position, 1.0); vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform float uHot, uSmoke, uTime, uDecay; uniform vec3 uSun;
      varying float vAge, vSide, vEmit; varying vec3 vSdir, vView;
      void main(){
        float r = abs(vSide);
        // a cylinder seen side-on: rebuild its normal across the ribbon, light it by the sun and the sky
        vec3 N = normalize(vSdir * vSide + vView * sqrt(max(0.0, 1.0 - vSide * vSide)));
        float lam = dot(N, uSun);
        // billows, tied to the air the head passed through (emission time), slowly churning
        float n = fbm2(vec2(vEmit * 31.0 + uTime * 0.04, vSide * 1.3 + vEmit * 4.0), 5);
        float n2 = fbm2(vec2(vEmit * 9.0 - uTime * 0.03, vSide * 0.7 + 3.1), 3);
        float edge = smoothstep(1.0, 0.3 + 0.45 * n, r);
        float grow = smoothstep(0.04, 0.45, vAge);
        float dens = uSmoke * edge * grow * (0.3 + 1.45 * n * n2) * 0.62 / (1.0 + vAge * 0.25);
        dens = clamp(dens * exp(-vAge * uDecay), 0.0, 0.85);
        vec3 lit = vec3(1.0, 0.93, 0.84) * 1.15, shade = vec3(0.50, 0.58, 0.72) * 0.85;
        vec3 smokeCol = mix(shade, lit, smoothstep(-0.35, 0.6, lam)) * (0.8 + 0.35 * n);
        // incandescent wake: white → gold → orange → dull red as it cools (age in seconds); beaded
        float hot = exp(-vAge * 3.4) * uHot;
        vec3 hc = mix(vec3(0.9, 0.28, 0.08), vec3(1.0, 0.62, 0.22), exp(-vAge * 3.0));
        hc = mix(hc, vec3(1.0, 0.93, 0.80), exp(-vAge * 9.0));
        float core = exp(-r * r * mix(10.0, 4.5, clamp(vAge * 1.5, 0.0, 1.0)));
        float beads = 0.65 + 0.7 * fbm2(vec2(vEmit * 70.0, 1.7), 3);
        vec3 em = hc * hot * core * beads * 30.0;
        gl_FragColor = vec4(em + smokeCol * dens, dens);
      }`,
  });
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  const trail = new THREE.Mesh(geo, mat); trail.frustumCulled = false; trail.renderOrder = 8; trail.userData.noVel = true;
  group.add(trail);

  // ── sparks: streaks, rebuilt on the CPU each frame ──
  const K = 150;
  const spPos = new Float32Array(K * 4 * 3), spUv = new Float32Array(K * 4 * 2), spI = new Float32Array(K * 4);
  for (let k = 0; k < K; k++) spUv.set([0, -1, 0, 1, 1, -1, 1, 1], k * 8);
  const spIdx = []; for (let k = 0; k < K; k++) { const a = k * 4; spIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3).setUsage(THREE.DynamicDrawUsage));
  spGeo.setAttribute('aUv', new THREE.BufferAttribute(spUv, 2));
  spGeo.setAttribute('aI', new THREE.BufferAttribute(spI, 1).setUsage(THREE.DynamicDrawUsage));
  spGeo.setIndex(spIdx);
  const sparks = new THREE.Mesh(spGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec2 aUv; attribute float aI; varying vec2 vUv; varying float vI;
      void main(){ vUv = aUv; vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`varying vec2 vUv; varying float vI;
      void main(){ float a = exp(-vUv.y * vUv.y * 3.0) * smoothstep(0.0, 0.25, vUv.x) * (0.35 + 0.65 * vUv.x);
        // the hottest are near white, the rest gold to orange
        vec3 c = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.85, 0.6), clamp(vI * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(c * a * vI, 1.0); }`,
  }));
  sparks.frustumCulled = false; sparks.renderOrder = 9; sparks.userData.noVel = true;
  group.add(sparks);
  // fixed random draws per spark
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const SP = [];
  for (let k = 0; k < K; k++) {
    const burst = k < 46;
    const d = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (d.lengthSq() < 1e-4) d.set(0, 1, 0); d.normalize();
    SP.push({ burst, u: rnd(), life: burst ? 0.35 + 0.6 * rnd() : 0.18 + 0.45 * rnd(), drag: 3.5 + 5 * rnd(),
      lat: d.multiplyScalar(burst ? 1600 + 2600 * rnd() : 250 + 900 * rnd()), I: burst ? 3 + 5 * rnd() : 1.5 + 3.5 * rnd(), fall: 30 + 60 * rnd() });
  }

  // ── head: a constant-pixel-size glow (white core + golden halo), fading to nothing at the sprite's edge ──
  const HU = { uPx: { value: 9 * H / 804 }, uRes: { value: new THREE.Vector2(W, H) }, uI: { value: 0 } };
  const head = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: HU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`uniform float uPx; uniform vec2 uRes; varying vec2 vQ;
      void main(){ vec4 c = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); vQ = position.xy * 6.0;
        c.xy += position.xy * 6.0 * uPx * 2.0 / uRes * c.w; gl_Position = c; }`,
    fragmentShader: /* glsl */`uniform float uI; varying vec2 vQ;
      void main(){ float r2 = dot(vQ, vQ); float fall = clamp(1.0 - r2 / 36.0, 0.0, 1.0); fall *= fall;
        vec3 c = vec3(1.0, 0.95, 0.86) * exp(-r2 * 1.6) * 44.0
               + vec3(1.0, 0.70, 0.34) * exp(-r2 * 0.30) * 3.2
               + vec3(1.0, 0.55, 0.22) * exp(-r2 * 0.06) * 0.55;
        gl_FragColor = vec4(c * fall * uI, 1.0); }`,
  }));
  head.frustumCulled = false; head.renderOrder = 10; head.userData.noVel = true;
  group.add(head);

  const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _vh = new THREE.Vector3();
  // m: { at(t) → [x,y,z] (metres), now (seconds since it lit up), tHead (where the head is: stops at burn-out), tEnd,
  //      len (seconds of trail), width(age, emit) (m), drift, hot, smoke, head, sparks, flareT }
  function sparkPos(m, sp, tb, a, out) {
    const p = m.at(tb), q = m.at(tb + 0.01);
    _vh.set((q[0] - p[0]) * 100, (q[1] - p[1]) * 100, (q[2] - p[2]) * 100);
    const k = (1 - Math.exp(-a * sp.drag)) / sp.drag;
    out.set(p[0], p[1], p[2]).addScaledVector(_vh, k * 0.97).addScaledVector(sp.lat, k);
    out.x += m.drift[0] * a; out.y += m.drift[1] * a - sp.fall * a * a; out.z += m.drift[2] * a;
    return out;
  }
  function pose(m, camPos, S, focal = 24) {
    group.visible = !!m;
    if (!m) return;
    const t1 = m.tHead, t0 = Math.max(0, t1 - m.len);
    _c.set(camPos[0], camPos[1], camPos[2]);
    for (let i = 0; i < N; i++) {
      const tt = t1 - (t1 - t0) * Math.pow(i / (N - 1), 1.35);   // denser near the head
      const ageS = m.now - tt;
      const p = m.at(tt);
      _p.set(p[0], p[1], p[2]);
      const q = m.at(tt + 0.01); _t.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
      // smoke drifts with the wind and sinks a little
      _p.x += m.drift[0] * ageS; _p.y += m.drift[1] * ageS; _p.z += m.drift[2] * ageS;
      _v.copy(_c).sub(_p).normalize();
      _s.crossVectors(_t, _v).normalize();
      sdir.set([_s.x, _s.y, _s.z], i * 6); sdir.set([_s.x, _s.y, _s.z], i * 6 + 3);
      _s.multiplyScalar(m.width(ageS, tt));
      _a.copy(_p).sub(_s); _b.copy(_p).add(_s);
      pos.set([_a.x, _a.y, _a.z], i * 6); pos.set([_b.x, _b.y, _b.z], i * 6 + 3);
      age[i * 2] = age[i * 2 + 1] = ageS;
      emit[i * 2] = emit[i * 2 + 1] = tt;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.aAge.needsUpdate = true;
    geo.attributes.aEmit.needsUpdate = true; geo.attributes.aSdir.needsUpdate = true;
    U.uHot.value = m.hot; U.uSmoke.value = m.smoke; U.uTime.value = S; U.uDecay.value = m.decay ?? 0;
    const h = m.at(t1); head.position.set(h[0], h[1], h[2]); HU.uI.value = m.head;
    head.visible = m.head > 0.001;
    // sparks: shed steadily along the burn, plus a burst at the flare
    const mpp = SENSOR_MM / (focal * H);       // metres per pixel, per metre of distance
    const shutter = 1 / 48;
    for (let k = 0; k < K; k++) {
      const sp = SP[k];
      const tb = sp.burst ? m.flareT + (sp.u - 0.5) * 0.08 : 0.15 + sp.u * (m.tEnd - 0.2);
      const a = m.now - tb;
      let I = 0;
      if (a > 0 && a < sp.life && tb <= m.tHead + 1e-6) I = sp.I * Math.exp(-a / sp.life * 2.2) * (1 - a / sp.life) * m.sparks;
      if (I < 1e-3) { spI.fill(0, k * 4, k * 4 + 4); spPos.fill(0, k * 12, k * 12 + 12); continue; }
      sparkPos(m, sp, tb, a, _p1); sparkPos(m, sp, tb, Math.max(0, a - shutter), _p0);
      _t.copy(_p1).sub(_p0); const len = _t.length(); if (len > 1e-6) _t.multiplyScalar(1 / len); else _t.set(1, 0, 0);
      _v.copy(_c).sub(_p1); const d = _v.length(); _v.multiplyScalar(1 / d);
      _s.crossVectors(_t, _v).normalize().multiplyScalar(0.9 * mpp * d);
      _a.copy(_p0).sub(_s); spPos.set([_a.x, _a.y, _a.z], k * 12);
      _a.copy(_p0).add(_s); spPos.set([_a.x, _a.y, _a.z], k * 12 + 3);
      _a.copy(_p1).sub(_s); spPos.set([_a.x, _a.y, _a.z], k * 12 + 6);
      _a.copy(_p1).add(_s); spPos.set([_a.x, _a.y, _a.z], k * 12 + 9);
      // a streak's light spreads along its length on screen: keep its energy roughly constant
      const pxLen = Math.max(1, len / (mpp * d));
      spI.fill(I * Math.min(1, 6 / pxLen) * 2.2, k * 4, k * 4 + 4);
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.aI.needsUpdate = true;
  }
  return { group, pose, trail, head, sparks, U, HU };
}
