// Black lacquered dominoes with ivory pips — the same design from 1.2 cm to 5 000 km. One unit geometry (height 1,
// width 0.5, thickness 0.156; pivot = front-bottom edge at the origin, body in z ∈ [−t, 0]) scaled per slab.
// Pips, the dividing groove and the brass spinner are drawn procedurally on both large faces, so they stay
// crisp at any size.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { slabQuat } from '../topple.js';
import { NOISE_GLSL } from '../glsl.js';

export const DOM_T = 0.156, DOM_W = 0.5;
export function dominoGeometry(w = DOM_W, t = DOM_T, r = 0.022) {
  const g = new RoundedBoxGeometry(w, 1, t, 3, r);
  g.translate(0, 0.5, -t / 2);
  return g;
}

const PIPS = /* glsl */`
  // pip layout for value v (0..6) in a unit cell [-1,1]^2: distance to nearest pip centre
  float pipD(vec2 p, float v){
    float d = 9.0;
    if (v > 0.5) {
      if (v == 1.0 || v == 3.0 || v == 5.0) d = min(d, length(p));
      if (v >= 2.0) { d = min(d, length(p - vec2(-0.55, 0.55))); d = min(d, length(p - vec2(0.55, -0.55))); }
      if (v >= 4.0) { d = min(d, length(p - vec2(0.55, 0.55))); d = min(d, length(p - vec2(-0.55, -0.55))); }
      if (v == 6.0) { d = min(d, length(p - vec2(-0.55, 0.0))); d = min(d, length(p - vec2(0.55, 0.0))); }
    }
    return d;
  }
`;

// material: ivory body with engraved black pips, the dividing groove and a brass spinner on both large faces.
// uScale = the slab's height in metres (so the engraving's bump is scaled right at every size).
export const IVORY = new THREE.Color(0.80, 0.735, 0.60), EBONY = new THREE.Color(0.0105, 0.0098, 0.0092);
export function dominoMaterial({ body = EBONY, pip = IVORY, vals = [6, 6], dims = [DOM_W, 1, DOM_T], scale = 1 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: body, roughness: 0.32, clearcoat: 1.0, clearcoatRoughness: 0.07 });
  m.userData.vals = new THREE.Vector2(vals[0], vals[1]);
  m.userData.dims = new THREE.Vector3(...dims);
  m.userData.scale = { value: scale };
  m.userData.yOff = { value: 0 };      // geometry translated by −yOff (e.g. origin at the top edge): pips stay put
  // deck: (x, z, r², on) in unit slab coordinates — the top face is cut away within r of (x, z), where a small
  // precise patch takes over (a 5 000 km slab seen from 3 cm: its own vertices are too far away for float32)
  m.userData.deck = { value: new THREE.Vector4(0, 0, 0, 0) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVals = { value: m.userData.vals };
    sh.uniforms.uDims = { value: m.userData.dims };
    sh.uniforms.uScale = m.userData.scale;
    sh.uniforms.uYOff = m.userData.yOff;
    sh.uniforms.uDeck = m.userData.deck;
    sh.vertexShader = 'uniform float uYOff; varying vec3 vLoc; varying vec3 vLocN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position + vec3(0.0, uYOff, 0.0); vLocN = normal;');
    sh.uniforms.uPip = { value: pip };
    sh.fragmentShader = 'uniform vec2 uVals; uniform vec3 uDims; uniform float uScale; uniform vec3 uPip; uniform vec4 uDeck; varying vec3 vLoc; varying vec3 vLocN;\n' + NOISE_GLSL + PIPS + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        if (uDeck.w > 0.5 && vLocN.y > 0.7) { vec2 dd = vLoc.xz - uDeck.xy; if (dot(dd, dd) < uDeck.z) discard; }
        float pipMask = 0.0, groove = 0.0, spin = 0.0, Hb = 0.0;
        {
          float face = step(0.6, abs(vLocN.z));
          vec2 f = vec2(vLoc.x / (uDims.x * 0.5), vLoc.y);
          float v = f.y > 0.5 ? uVals.x : uVals.y;
          vec2 cell = vec2(f.x, (fract(f.y * 2.0) - 0.5) * 2.0) * 0.86;
          float d = pipD(cell, v);
          float pr = 0.165;
          float aa = fwidth(d) * 0.75 + 1e-4;
          pipMask = face * (1.0 - smoothstep(pr - aa, pr + aa, d));
          float gd = abs(f.y - 0.5);
          float ga = fwidth(gd) * 0.75 + 1e-5;
          groove = face * (1.0 - smoothstep(0.0045 - ga, 0.0045 + ga, gd)) * step(abs(f.x), 0.84);
          float sd = length(vec2(f.x * uDims.x * 0.5, f.y - 0.5));
          float sa = fwidth(sd) * 0.75 + 1e-5;
          spin = face * (1.0 - smoothstep(0.026 - sa, 0.026 + sa, sd));
          // engraving: pips and groove recessed (bevelled rims); the spinner a low dome
          Hb = face * (-0.0055 * smoothstep(pr + 0.012, pr - 0.03, d) - 0.003 * (1.0 - smoothstep(0.0, 0.007, gd)) * step(abs(f.x), 0.84)
               + 0.004 * spin * sqrt(max(0.0, 1.0 - sd * sd / (0.026 * 0.026))));
          // lacquer: faint variation
          float iv = vnoise(vLoc.xy * vec2(9.0, 3.0) + vLoc.z * 5.0);
          diffuseColor.rgb *= 0.9 + 0.2 * iv;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, uPip * (0.93 + 0.07 * vnoise(vLoc.xy * 40.0)), max(pipMask, groove * 0.85));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.40, 0.17), spin);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          float H = Hb * uScale;
          vec3 pos = -vViewPosition;
          vec3 dpx = dFdx(pos), dpy = dFdy(pos);
          float hx = dFdx(H), hy = dFdy(H);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          vec3 nn = normalize(abs(det) * normal - grad);
          if (abs(det) > 0.0 && nn == nn) normal = nn;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, max(pipMask, groove)); roughnessFactor = mix(roughnessFactor, 0.25, spin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, spin);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - 0.6 * max(pipMask, groove);\n#endif');
  };
  m.customProgramCacheKey = () => 'domino5';
  return m;
}

// the growing line in the surface set
export function buildLine(LINE, { maxI = 99 } = {}) {
  const group = new THREE.Group(); group.name = 'growingLine';
  const geo = dominoGeometry();
  const meshes = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const d of LINE.D) {
    if (d.i > maxI) break;
    const vals = [Math.floor(rnd() * 7), Math.floor(rnd() * 7)];
    if (d.i === 0) { vals[0] = 6; vals[1] = 6; }
    const m = new THREE.Mesh(geo, dominoMaterial({ vals, scale: d.h }));
    m.scale.setScalar(d.h);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.d = d;
    group.add(m); meshes.push(m);
  }
  const q = new THREE.Quaternion();
  return {
    group, meshes,
    pose(angles) {
      for (const m of meshes) {
        const d = m.userData.d;
        m.position.set(d.x, d.y, d.z);
        m.quaternion.copy(slabQuat(d.psi, angles[d.i], q));
      }
    },
  };
}
