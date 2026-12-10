// Moon dust (site metres). No air: every grain flies on its own clean parabola under 1.62 m/s² and lands — nothing
// billows, nothing hangs. Two systems:
//  · the landing sheet: the engines' blast skims the regolith outwards in a thin, fast, radial sheet (streaks at a
//    few degrees, 40–120 m/s), thicker as the ship gets low; it stops the instant the engines cut
//  · bursts: little crowns of grains where things strike the ground (the golf ball, the slates' feet, the plank,
//    the landing feet, the tee), in slots that are reused
import * as THREE from 'three';
import { rng } from '../util.js';
import { DESC } from './layout.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GM = 1.62;

export function buildLandingDust({ N = 80000, F0 = DESC.F0 + 3.6, F1 = DESC.F_CUT } = {}) {
  const r = rng(907);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const az = r() * Math.PI * 2, sp = 35 + 90 * Math.pow(r(), 1.6), el = (0.6 + 3.8 * Math.pow(r(), 2)) * Math.PI / 180;
    A.set([az, sp, el, r()], i * 4);                        // azimuth, speed, elevation, emission phase
    B.set([1.8 + 3.5 * r(), 0.6 + 0.8 * r(), r(), r()], i * 4);  // start radius, size, brightness, seed
  }
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  geo.instanceCount = N;
  const U = {
    uF: { value: 0 }, uF0: { value: F0 }, uF1: { value: F1 }, uDesc: { value: new THREE.Vector4(DESC.F0, DESC.F_TD - DESC.F0, DESC.H0, 0) },
    uC: { value: new THREE.Vector3() }, uPx: { value: 0.001 }, uSun: { value: new THREE.Vector3(0.95, 0.16, 0.26) }, uI: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    vertexShader: /* glsl */`
      uniform float uF, uF0, uF1, uPx, uI; uniform vec4 uDesc; uniform vec3 uC;
      attribute vec4 aA, aB; varying vec2 vQ; varying float vA;
      float shipH(float F){ float u = clamp((F - uDesc.x) / uDesc.y, 0.0, 1.0), w = 1.0 - u; return uDesc.z * w * w * w + 1.4 * w; }
      void main(){
        float te = uF0 + (1.0 - (1.0 - aA.w) * (1.0 - aA.w)) * (uF1 - uF0);   // most of it in the last, lowest second
        float t = uF - te;
        float H = shipH(te);
        float wE = smoothstep(26.0, 6.0, H);                    // the sheet thickens as the ship comes down
        vA = 0.0; vQ = vec2(0.0);
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (t <= 0.0 || aB.w > wE) return;
        float sp = aA.y * (0.55 + 0.45 * smoothstep(30.0, 4.0, H));
        vec2 d = vec2(cos(aA.x), sin(aA.x));
        float vh = sp * cos(aA.z), vy = sp * sin(aA.z);
        float rr = aB.x + vh * t, y = vy * t - 0.5 * ${GM.toFixed(2)} * t * t;
        if (y < 0.0 || rr > 900.0) return;
        vec3 p = uC + vec3(d.x * rr, y + 0.02, d.y * rr);
        vec3 vel = vec3(d.x * vh, vy - ${GM.toFixed(2)} * t, d.y * vh);
        // a streak along the velocity (half a 1/48 s shutter: the sub-frames spread it over the rest)
        vec4 mv0 = modelViewMatrix * vec4(p, 1.0);
        vec4 mv1 = modelViewMatrix * vec4(p - vel * (1.0 / 96.0), 1.0);
        vec2 ax = mv0.xy / -mv0.z - mv1.xy / -mv1.z;
        float la = length(ax); vec2 dir = la > 1e-9 ? ax / la : vec2(1.0, 0.0);
        vec2 nrm = vec2(-dir.y, dir.x);
        float z = -mix(mv1.z, mv0.z, position.x);
        float uK = length(modelViewMatrix[0].xyz);              // metres → view units (the site group is scaled to km)
        float wd = max(0.012 * aB.y * uK, z * uPx * 0.9);       // at least ~a pixel wide (alpha thins it instead)
        float cover = clamp(0.012 * aB.y * uK / (z * uPx * 0.9), 0.05, 1.0) * 0.55;
        vec4 mv = mix(mv1, mv0, position.x);
        mv.xy += nrm * position.y * wd * 0.5 * (-mv.z) / z;
        vQ = vec2(position.x, position.y);
        vA = uI * cover * (0.25 + 0.5 * aB.z) * min(1.0, 7.0 / rr) * smoothstep(0.0, 0.03, y + 0.01);
        vA *= smoothstep(4.0, 10.0, z / uK);                     // none right in front of the lens (they would be long smears)
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying float vA;
      void main(){
        if (vA <= 0.0) discard;
        float a = vA * (1.0 - vQ.y * vQ.y) * smoothstep(0.0, 0.25, vQ.x) * smoothstep(1.0, 0.75, vQ.x);
        gl_FragColor = vec4(vec3(0.36, 0.345, 0.32) * 1.3, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.noVel = true; mesh.renderOrder = 3;
  return { mesh, U };
}

// the sheet as a whole: three thin cones of streaked, translucent dust round the ship (rising 0.7°, 1.6°, 2.8° — the
// grains' own angles), racing outwards; it thickens as the ship comes down, and when the engines cut its inner edge
// simply runs away from the ship at the slowest grains' speed (nothing holds it up)
export function buildDustHaze({ F0 = DESC.F0 + 3.9, F1 = DESC.F_CUT, R1 = 90 } = {}) {
  const geos = [];
  [0.7, 1.6, 2.8].forEach((el, k) => {
    const g = new THREE.RingGeometry(1.2, R1, 160, 12);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, 0.02 + r * Math.tan(el * Math.PI / 180)); }
    g.setAttribute('layer', new THREE.Float32BufferAttribute(new Array(p.count).fill(k), 1));
    geos.push(g);
  });
  const geo = mergeGeometries(geos);
  const U = { uF: { value: 0 }, uF0: { value: F0 }, uCut: { value: F1 }, uDesc: { value: new THREE.Vector4(DESC.F0, DESC.F_TD - DESC.F0, DESC.H0, 0) }, uI: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute float layer; varying vec3 vP; varying float vL; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position; vL = layer; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uF, uF0, uCut, uI; uniform vec4 uDesc; varying vec3 vP; varying float vL; varying vec3 vN; varying vec3 vV;
      ${NOISE_GLSL}
      float shipH(float F){ float u = clamp((F - uDesc.x) / uDesc.y, 0.0, 1.0), w = 1.0 - u; return uDesc.z * w * w * w + 1.4 * w; }
      void main(){
        float r = length(vP.xz), ang = atan(vP.z, vP.x);
        // where grains can be: emitted since F0 at up to 125 m/s; after the cut, gone from inside 35 m/s × time
        float outer = max(0.0, uF - uF0) * 125.0, inner = max(0.0, uF - uCut) * 38.0;
        float on = smoothstep(outer, outer * 0.75 + 0.5, r) * smoothstep(inner, inner + 5.0, r);
        // how thick it is at this radius: what the ship's height was when these grains left (≈ r / 80 m/s ago)
        float te = min(uF, uCut) - r / 80.0;
        float H = shipH(te);
        float thick = smoothstep(24.0, 3.0, H) * step(uF0, te + 0.4);
        if (on * thick <= 0.002) discard;
        // radial streaks, moving out at ~70 m/s; wider and fainter as they spread
        float a = ang * ${(220 / (2 * Math.PI)).toFixed(4)} + vL * 37.0;
        float st = vnoise(vec2(a, r * 0.09 - uF * 6.5 + vL * 3.1)) * 0.65 + vnoise(vec2(a * 3.1 + 5.0, r * 0.31 - uF * 22.0)) * 0.35;
        st = smoothstep(0.25, 0.85, st);
        float fall = exp(-r / 26.0) * (0.35 + 0.65 * smoothstep(1.2, 5.0, r));
        float graze = clamp(0.12 / max(abs(dot(normalize(vN), normalize(vV))), 0.02), 0.5, 4.0);
        float lw = vL < 0.5 ? 1.0 : vL < 1.5 ? 0.7 : 0.4;
        float al = uI * on * thick * st * fall * graze * lw * 0.16;
        gl_FragColor = vec4(vec3(0.36, 0.345, 0.32) * 1.25, clamp(al, 0.0, 0.75));
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.noVel = true; mesh.renderOrder = 2;
  return { mesh, U };
}

// bursts: S slots × G grains; events { F, p: [x, y, z], sp (m/s), size (m), el: [lo, hi] (rad), n (0 … 1) }
export function buildBursts(events, { S = 16, G = 320 } = {}) {
  const r = rng(4049);
  // slot assignment: the first slot free for 4 s
  const until = new Array(S).fill(-1e9), ev = events.slice().sort((a, b) => a.F - b.F);
  for (const e of ev) { let k = until.findIndex((u) => u < e.F); if (k < 0) k = 0; e.slot = k; until[k] = e.F + 4; }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(S * G * 4), B = new Float32Array(S * G * 4);
  for (let s = 0; s < S; s++) for (let g = 0; g < G; g++) {
    const i = s * G + g;
    A.set([r() * Math.PI * 2, Math.pow(r(), 0.7), r(), r()], i * 4);     // azimuth, speed fraction, elevation (0…1), rank
    B.set([s, 0.5 + r(), r(), r()], i * 4);                                // slot, size, brightness, start offset
  }
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  geo.instanceCount = S * G;
  const U = {
    uF: { value: 0 }, uPx: { value: 0.001 },
    uEvP: { value: Array.from({ length: S }, () => new THREE.Vector4(0, 0, 0, 1e9)) },
    uEvS: { value: Array.from({ length: S }, () => new THREE.Vector4()) },
    uEvE: { value: Array.from({ length: S }, () => new THREE.Vector4()) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uF, uPx; uniform vec4 uEvP[${S}], uEvS[${S}], uEvE[${S}];
      attribute vec4 aA, aB; varying vec2 vQ; varying float vA;
      void main(){
        int s = int(aB.x + 0.5);
        vec4 P = uEvP[s], Sp = uEvS[s], E = uEvE[s];
        float t = uF - P.w - aB.w * 0.03;
        vA = 0.0; vQ = position.xy; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (t <= 0.0 || aA.w > Sp.z) return;
        float el = mix(E.x, E.y, aA.z), sp = Sp.x * aA.y;
        vec3 v = vec3(cos(aA.x) * cos(el), sin(el), sin(aA.x) * cos(el)) * sp + vec3(E.z, 0.0, E.w);
        vec3 p = P.xyz + v * t + vec3(0.0, -0.5 * ${GM.toFixed(2)} * t * t, 0.0);
        if (p.y < P.y - 0.002) return;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float z = -mv.z, sz = Sp.y * aB.y * length(modelViewMatrix[0].xyz);
        float wd = max(sz, z * uPx * 0.8);
        vA = clamp(sz / (z * uPx * 0.8), 0.08, 1.0) * (0.45 + 0.5 * aB.z) * (1.0 - smoothstep(Sp.w * 0.7, Sp.w, t));
        mv.xy += position.xy * wd;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying float vA;
      void main(){ float r = dot(vQ, vQ); if (r > 1.0 || vA <= 0.0) discard; gl_FragColor = vec4(vec3(0.36, 0.345, 0.32) * 1.25, vA * (1.0 - r)); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.noVel = true; mesh.renderOrder = 3;
  return {
    mesh, U, events: ev,
    pose(F) {
      U.uF.value = F;
      for (let k = 0; k < S; k++) U.uEvP.value[k].w = 1e9;
      for (const e of ev) {
        if (e.F > F + 0.05 || F - e.F > 4) continue;
        const k = e.slot;
        if (U.uEvP.value[k].w < 1e8 && U.uEvP.value[k].w > e.F) continue;
        U.uEvP.value[k].set(e.p[0], e.p[1], e.p[2], e.F);
        U.uEvS.value[k].set(e.sp, e.size, e.n ?? 1, e.life ?? 3);
        U.uEvE.value[k].set((e.el || [0.5, 1.2])[0], (e.el || [0.5, 1.2])[1], (e.drift || [0, 0])[0], (e.drift || [0, 0])[1]);
      }
    },
  };
}
