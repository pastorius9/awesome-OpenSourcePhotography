// The Moon (space set, km): maria and highlands, craters at three scales (bowls, raised rims, bright young rays),
// shaded as a bump so the terminator shows the relief. Its radius is real; its place is chosen by the story.
import * as THREE from 'three';
import { HASH_GLSL } from './earth.js';

export const RM = 1737.4;
export const MOON_GLSL = /* glsl */`
  // crater field on the unit sphere at cell scale S: returns height (in crater radii units scaled) and a ray/fresh mask
  vec2 craters(vec3 n, float S, float seed, float fp){
    vec3 p = n * S; vec3 c = floor(p);
    float h = 0.0, fresh = 0.0;
#ifdef MOON_OBJ_BUMP
    // seamless variant: a crater belongs to the one cell its foot on the sphere lies in, it reaches no further than the
    // next cell, and all 27 neighbours are searched, so no crater can drop out across a cell boundary
    for (int k = 0; k < 27; k++) {
      ivec3 i0 = ivec3(c) + ivec3(k % 3, (k / 3) % 3, k / 9) - 1;
      ivec3 ic = i0 + ivec3(int(seed));
      float e = ih3(ic);
      if (e > 0.85) continue;
      vec3 cn = normalize((vec3(i0) + vec3(ih3(ic + 5), ih3(ic + 9), ih3(ic + 13))) / S);
      if (any(notEqual(ivec3(floor(cn * S)), i0))) continue;
      float r = (0.18 + 0.5 * pow(ih3(ic + 17), 2.0)) / S;
      float dm = min(2.2, 0.999 / (r * S));
      float d = length(n - cn) / r;
      if (d > dm) continue;
      float w = smoothstep(dm, dm * 0.8, d);
      float bowl = d < 1.0 ? (d * d - 1.0) : 0.0;
      float rim = exp(-(d - 1.0) * (d - 1.0) * 10.0) * 0.35;
      float age = ih3(ic + 29);
      h += (bowl * 0.6 + rim) * r * mix(0.5, 1.0, age) * w;
      fresh = max(fresh, age > 0.85 ? (1.0 - smoothstep(0.8, 2.2, d)) * w : 0.0);
    }
#else
    for (int k = 0; k < 8; k++) {
      vec3 cc = c + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)) - 0.5;
      ivec3 ic = ivec3(floor(cc + 0.5)) + ivec3(int(seed));
      float e = ih3(ic);
      if (e > 0.55) continue;
      vec3 cp = (vec3(ic - ivec3(int(seed))) + vec3(ih3(ic + 5), ih3(ic + 9), ih3(ic + 13))) / S;
      vec3 cn = normalize(cp);
      float r = (0.18 + 0.5 * pow(ih3(ic + 17), 2.0)) / S;
      float d = length(n - cn) / r;
      if (d > 2.2) continue;
      float bowl = d < 1.0 ? (d * d - 1.0) : 0.0;
      float rim = exp(-(d - 1.0) * (d - 1.0) * 10.0) * 0.35;
      float age = ih3(ic + 29);
      h += (bowl * 0.6 + rim) * r * mix(0.5, 1.0, age);
      fresh = max(fresh, age > 0.85 ? (1.0 - smoothstep(0.8, 2.2, d)) : 0.0);
    }
#endif
    // filter away when smaller than a few pixels
    float vis = 1.0 - smoothstep(0.3, 1.0, fp * S * 3.0);
    return vec2(h * vis, fresh * vis);
  }
  struct MSurf { vec3 alb; float H; };
  MSurf moonSurf(vec3 n, float fp){
    MSurf s;
    float mare = smoothstep(0.52, 0.60, fbmL(n * 1.6 + 2.0, 5.0));
    float hl = fbmL(n * 9.0, octFor(fp, 9.0));
    vec2 c1 = craters(n, 7.0, 101.0, fp), c2 = craters(n, 23.0, 211.0, fp), c3 = craters(n, 71.0, 307.0, fp), c4 = craters(n, 220.0, 401.0, fp);
    float H = c1.x * 1.4 + c2.x * 1.1 * (1.0 - 0.6 * mare) + c3.x * (1.0 - 0.5 * mare) + c4.x * 0.8 + (hl - 0.5) * 0.006;
    vec3 high = vec3(0.155, 0.150, 0.142) * (0.85 + 0.3 * hl), mar = vec3(0.065, 0.064, 0.062) * (0.9 + 0.2 * hl);
    vec3 a = mix(high, mar, mare);
    float fresh = max(max(c1.y, c2.y), max(c3.y, c4.y));
    a *= 1.0 + 0.9 * fresh;
    s.alb = a; s.H = H;
    return s;
  }
`;

export function moonMaterial({ unitR = RM } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0 });
  const U = { uBump: { value: 1 } };                   // relief strength (lower it for grazing views from low orbit)
  mat.userData.U = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = 'varying vec3 vObj;\nuniform float uBump;\n' + HASH_GLSL + MOON_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        vec3 nM = normalize(vObj);
        float fpM = length(fwidth(vObj)) / length(vObj);
        MSurf sM = moonSurf(nM, fpM);
        diffuseColor.rgb = sM.alb;
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        #ifdef MOON_OBJ_BUMP
        {
          // the relief's slope by finite differences on the sphere itself (steady at grazing angles, where screen
          // derivatives fall apart); the step follows the pixel footprint
          vec3 tA = normalize(cross(abs(nM.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), nM)), tB = cross(nM, tA);
          float eB = max(fpM * 1.2, 1e-6);
          float Ha = moonSurf(normalize(nM + tA * eB), fpM).H, Hb = moonSurf(normalize(nM + tB * eB), fpM).H;
          vec3 slope = (tA * (Ha - sM.H) + tB * (Hb - sM.H)) / eB;
          vec3 nObj = normalize(nM - slope * uBump);
          normal = normalize((viewMatrix * vec4(nObj, 0.0)).xyz);
        }
        #else
        {
          float Hh = sM.H * length(vObj) * uBump;
          vec3 pos = -vViewPosition;
          vec3 dpx = dFdx(pos), dpy = dFdy(pos);
          float hx = dFdx(Hh), hy = dFdy(Hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          vec3 nn = normalize(abs(det) * normal - grad);
          if (abs(det) > 0.0 && nn == nn) normal = nn;
        }
        #endif`);
  };
  mat.customProgramCacheKey = () => 'moon1' + (mat.defines && mat.defines.MOON_OBJ_BUMP ? 'o' : '');
  return mat;
}

export function buildMoon() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RM, 512, 256), moonMaterial());
  mesh.receiveShadow = true;
  return { mesh };
}
