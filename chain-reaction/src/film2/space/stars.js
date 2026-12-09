// The sky of the space set: stars (three layers, coloured by temperature, sized to a pixel so they twinkle as
// points, not blobs), a faint Milky Way, and the Sun's disc with its corona. Drawn first and writing no depth,
// so the post sees "infinitely far" (depth 0), and centred on the camera (the floating origin).
import * as THREE from 'three';
import { HASH_GLSL } from './earth.js';

export function buildStars({ toSun }) {
  const U = { uToSun: { value: toSun.clone() }, uSunR: { value: 0.00465 }, uSunL: { value: 2600 }, uStar: { value: 1.0 }, uPx: { value: 0.0006 }, uMW: { value: 1.0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; }`,
    fragmentShader: HASH_GLSL + /* glsl */`
      uniform vec3 uToSun; uniform float uSunR, uSunL, uStar, uPx, uMW; varying vec3 vDir;
      vec3 starLayer(vec3 v, float S, float dens, float bright){
        vec3 p = v * S; vec3 c = floor(p); vec3 acc = vec3(0.0);
        for (int k = 0; k < 8; k++) {
          vec3 cc = c + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)) - 0.5;
          ivec3 ic = ivec3(floor(cc + 0.5));
          float h = ih3(ic);
          if (h > dens) continue;
          vec3 sp = (vec3(ic) + vec3(ih3(ic + 11), ih3(ic + 23), ih3(ic + 37))) / S;
          vec3 sd = normalize(sp);
          float ang = length(v - sd * dot(v, sd));
          if (dot(v, sd) < 0.0) continue;
          float r = ang / uPx;
          float m = pow(ih3(ic + 51), 12.0) * 8.0 + 0.08;
          float t = ih3(ic + 77);
          vec3 col = t < 0.15 ? vec3(0.65, 0.75, 1.0) : t < 0.6 ? vec3(1.0, 0.97, 0.92) : t < 0.85 ? vec3(1.0, 0.85, 0.65) : vec3(1.0, 0.7, 0.45);
          acc += col * m * bright * exp(-r * r * 0.9);
        }
        return acc;
      }
      void main(){
        vec3 v = normalize(vDir);
        vec3 c = vec3(0.0);
        // Milky Way: a band around a great circle, dust lanes
        vec3 gN = normalize(vec3(0.35, 0.55, -0.76));
        float b = dot(v, gN);
        float band = exp(-b * b / 0.018) * (0.55 + 0.9 * fbmL(v * 6.0, 5.0)) * (1.0 - 0.7 * smoothstep(0.45, 0.65, fbmL(v * 14.0 + 3.0, 5.0)) * exp(-b * b / 0.004));
        c += vec3(0.0016, 0.0017, 0.0021) * band * uMW;
        float dBoost = 1.0 + 2.0 * exp(-b * b / 0.02);
        c += starLayer(v, 70.0, 0.05, 0.05) + starLayer(v, 200.0, 0.025 * dBoost, 0.018) + starLayer(v, 500.0, 0.012 * dBoost, 0.007);
        c *= uStar;
        // the Sun: limb-darkened disc and corona
        float cs = dot(v, uToSun);
        float a = acos(clamp(cs, -1.0, 1.0));
        float x = a / uSunR;
        float disc = x < 1.0 ? (0.4 + 0.6 * sqrt(1.0 - x * x)) : 0.0;
        c += vec3(1.0, 0.97, 0.92) * uSunL * disc;
        c += vec3(1.0, 0.95, 0.88) * (0.7 * pow(max(cs, 0.0), 4000.0) + 0.06 * pow(max(cs, 0.0), 300.0)) * uSunL * 0.002 * (x > 1.0 ? 1.0 : 0.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  mat.customProgramCacheKey = () => 'stars1';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
  mesh.renderOrder = -1000; mesh.frustumCulled = false; mesh.userData.noVel = true;
  return { mesh, U };
}
