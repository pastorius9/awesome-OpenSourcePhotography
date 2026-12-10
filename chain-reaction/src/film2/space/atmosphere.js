// The Earth's atmosphere as a post pass (the post's "cloud" hook: rgb = light scattered towards the camera,
// a = transmittance of what lies behind): single Rayleigh + Mie scattering with ozone absorption, ray-marched
// from the camera to the depth buffer (or through the whole shell), with the planet's shadow.
import * as THREE from 'three';
import { R, RA, TO_SUN } from './globe.js';

export function atmosphereMaterial() {
  const U = (v) => ({ value: v });
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      tDepth: U(null), projInv: U(new THREE.Matrix4()), viewInv: U(new THREE.Matrix4()), camPos: U(new THREE.Vector3()),
      frame: U(0), cNear: U(1), cFar: U(1e9), res: U(new THREE.Vector2(1, 1)),
      uPlanet: U(new THREE.Vector3()), uToSun: U(TO_SUN.clone()), uSunE: U(new THREE.Vector3(3.3, 3.3, 3.3)), uGain: U(1.0),
      uR: U(R), uRA: U(RA), uMieG: U(0.76), uMie: U(1.0),
    },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDepth; uniform mat4 projInv, viewInv; uniform vec3 camPos; uniform float frame, cNear, cFar; uniform vec2 res;
      uniform vec3 uPlanet, uToSun, uSunE; uniform float uGain, uR, uRA, uMieG, uMie;
      varying vec2 vUv;
      const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3);
      const float BMS = 3.996e-3, BME = 4.44e-3;
      const vec3 BO = vec3(0.650e-3, 1.881e-3, 0.085e-3);
      const float HR = 8.0, HM = 1.2;
      vec2 sph(vec3 ro, vec3 rd, float r){ float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c; if (d < 0.0) return vec2(1e30, -1e30); d = sqrt(d); return vec2(-b - d, -b + d); }
      float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      vec3 dens(float h){ return vec3(exp(-h / HR), exp(-h / HM), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
      void main(){
        // the full-resolution pixel under this half-resolution one: its depth and its own ray (consistent)
        ivec2 fpx = ivec2(gl_FragCoord.xy) * 2;
        float d = texelFetch(tDepth, fpx, 0).r;
        vec2 ndc = (vec2(fpx) + 0.5) / (res * 2.0) * 2.0 - 1.0;
        vec4 pn = projInv * vec4(ndc, 1.0, 1.0); pn /= pn.w;
        vec3 vdir = normalize(pn.xyz);
        float L = 1e30;
        if (d > 0.0) { vec4 pv = projInv * vec4(ndc, d, 1.0); pv /= pv.w; L = length(pv.xyz); }
        vec3 rd = normalize((viewInv * vec4(vdir, 0.0)).xyz);
        vec3 ro = camPos - uPlanet;
        vec2 ta = sph(ro, rd, uRA);
        if (ta.y <= 0.0 || ta.x > ta.y) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        float t0 = max(ta.x, 0.0), t1 = ta.y;
        vec2 tp = sph(ro, rd, uR);
        bool hitP = tp.x < tp.y && tp.y > 0.0;
        float tP = hitP ? max(tp.x, 0.0) : 1e30;
        // the depth buffer only shortens the ray for things clearly in front of the ground (slabs, cube, Moon):
        // the tessellated Earth itself is taken analytically
        if (L < 1e29) { float hL = length(ro + rd * L) - uR; t1 = min(t1, hL > 3.0 ? L : tP); } else t1 = min(t1, tP);
        if (t1 <= t0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        // samples concentrated where the air is dense: uniform in a warped parameter
        const int N = 40;
        float jit = hash12(gl_FragCoord.xy + fract(frame * 0.6180339) * 97.0);
        vec3 sumR = vec3(0.0), sumM = vec3(0.0), odV = vec3(0.0);
        float tPrev = t0;
        float mu = dot(rd, uToSun);
        for (int i = 0; i < N; i++) {
          float u = (float(i) + jit) / float(N);
          float t = t0 + (t1 - t0) * u;
          float dt = (t1 - t0) / float(N);
          vec3 p = ro + rd * t;
          float h = length(p) - uR;
          vec3 dd = dens(h) * dt;
          vec3 odMid = odV + dd * 0.5;
          odV += dd;
          vec2 tl = sph(p, uToSun, uR);
          if (tl.x < tl.y && tl.x > 0.0) continue;
          float tl1 = sph(p, uToSun, uRA).y;
          float dl = tl1 / 6.0; vec3 odL = vec3(0.0);
          for (int j = 0; j < 6; j++) { vec3 p2 = p + uToSun * (float(j) + 0.5) * dl; odL += dens(length(p2) - uR) * dl; }
          vec3 tau = BR * (odMid.x + odL.x) + BME * uMie * (odMid.y + odL.y) + BO * (odMid.z + odL.z);
          vec3 att = exp(-tau);
          sumR += att * dd.x; sumM += att * dd.y;
        }
        float pR = 0.0596831 * (1.0 + mu * mu);
        float g = uMieG, g2 = g * g;
        float pM = 0.1193662 * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
        vec3 Ls = uSunE * (sumR * BR * pR + sumM * BMS * uMie * pM) * uGain;
        vec3 T = exp(-(BR * odV.x + BME * uMie * odV.y + BO * odV.z));
        gl_FragColor = vec4(Ls, dot(T, vec3(0.2126, 0.7152, 0.0722)));
      }`,
  });
}
