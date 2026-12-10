// The sun through the diner's windows and venetian blinds, worked out analytically rather than with the shadow map:
// from a point in the room, follow the ray back towards the sun to the plane of the blinds. Light gets in only
// through a window opening, and there only between the slats — a box wave in height, blurred over the sun's disc by
// the distance travelled, so the stripes are crisp on the counter and soften further from the window — less the thin
// shadows of the ladder tapes. It multiplies the sun (the scene's one directional light) in every lit material of
// the set, and the volumetric haze in the post pass, so the beams in the air line up with the stripes they paint.
// (The shadow map then only has to carry the counter's things: it is fitted tightly per shot.)
import * as THREE from 'three';

export const WIN_GLSL = /* glsl */`
uniform vec4 winR[4]; uniform vec4 winP; uniform vec3 winS; uniform vec3 winO; uniform vec4 winT; uniform float winA; uniform vec4 winAmb;
uniform vec4 winG; uniform vec4 winX;          // mullions (x0, pitch, half-width) and transom (height; its half-width in winX.x)
// the room's light probe is taken at the counter; deeper in the room the windows fill less of the view
float winAmbient(vec3 pr) { vec3 p = pr + winO; return winAmb.x * (winAmb.y + (1.0 - winAmb.y) * smoothstep(winAmb.z, winAmb.w, p.z)); }
float winBox(float x, float d) { return floor(x) * d + min(fract(x), d); }
float winMask(vec3 pr) {
  vec3 p = pr + winO;
  float dz = winP.x - p.z;
  if (dz <= 0.0) return 1.0;
  float t = dz / max(-winS.z, 1e-3);
  vec3 h = p - winS * t;                       // where the ray to the sun crosses the blinds
  float soft = max(t * winA, 0.0006);
  float open = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = winR[i];
    float ix = smoothstep(r.x - soft, r.x + soft, h.x) - smoothstep(r.y - soft, r.y + soft, h.x);
    float iy = smoothstep(r.z - soft, r.z + soft, h.y) - smoothstep(r.w - soft, r.w + soft, h.y);
    float tape = 1.0;
    for (int k = 0; k < 3; k++) {
      float tx = mix(r.x, r.y, winT[k]);
      tape *= 1.0 - 0.8 * max(smoothstep(tx - winT.w - soft, tx - winT.w + soft, h.x) - smoothstep(tx + winT.w - soft, tx + winT.w + soft, h.x), 0.0);
    }
    open += max(ix, 0.0) * max(iy, 0.0) * tape;
  }
  if (winG.y > 0.0) {                         // a curtain wall: mullion and transom bands
    float dm = abs(fract((h.x - winG.x) / winG.y + 0.5) - 0.5) * winG.y;
    open *= smoothstep(winG.z - soft, winG.z + soft, dm) * smoothstep(winX.x - soft, winX.x + soft, abs(h.y - winG.w));
  }
  if (open <= 0.0) return 0.0;
  float ph = (winP.w - h.y) / winP.y;
  float hw = max(soft / winP.y, 1e-3);
  float lit = (winBox(ph + hw, winP.z) - winBox(ph - hw, winP.z)) / (2.0 * hw);
  return open * lit;
}
`;

// windows: [[x0, x1], ...]; the blinds: plane z, the top slat's centre height, pitch, slat width and tilt; the sill;
// the sun's travel direction; the half-angle used for the blur (radians)
// (or, with no blinds — slatW 0 — a curtain wall's mullions and transom: { x0, pitch, halfX, transomY, halfY }; with
// exterior set, the haze beyond the glass is left to the aerial perspective)
export function makeSunMask({ windows, zBlind, slatTop, pitch, slatW, tilt, sill, sunDir, blur = 0.0035, tapes = [0.12, 0.5, 0.88], tapeW = 0.006, mullions = null, exterior = false }) {
  const k = -sunDir.y / -sunDir.z;                         // rise of the ray per metre towards the sun
  const halfBlock = slatW / 2 * (k + Math.tan(tilt));     // the band of heights one slat blocks
  const lit = 1 - 2 * halfBlock / pitch;
  const yRef = slatTop - halfBlock;
  const U = {
    winR: { value: windows.map(([a, b]) => new THREE.Vector4(a, b, sill, yRef)) },
    winP: { value: new THREE.Vector4(zBlind, pitch, lit, yRef) },
    winS: { value: sunDir.clone().normalize() },
    winO: { value: new THREE.Vector3() },
    winT: { value: new THREE.Vector4(tapes[0], tapes[1], tapes[2], tapeW) },
    winA: { value: blur },
    winAmb: { value: new THREE.Vector4(1, 1, -1, 1) },
    winG: { value: mullions ? new THREE.Vector4(mullions.x0, mullions.pitch, mullions.halfX, mullions.transomY) : new THREE.Vector4(0, 0, 0, 0) },
    winX: { value: new THREE.Vector4(mullions ? mullions.halfY : 0, exterior ? 1 : 0, 0, 0) },
  };
  while (U.winR.value.length < 4) U.winR.value.push(new THREE.Vector4(0, 0, 0, 0));
  return U;
}

// multiply the directional light by the mask in every lit material under `root`
export function applySunMask(root, U, skip = null) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const i0 = chunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const j = chunk.indexOf('RE_Direct( directLight', i0);
  if (i0 < 0 || j < 0) throw new Error('sunmask: lights chunk changed');
  const patched = chunk.slice(0, j) + 'directLight.color *= winMask(vSunW);\n\t\t' + chunk.slice(j);
  const done = new Set();
  if (skip) skip.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) done.add(m); });
  root.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (done.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) continue;
      done.add(m);
      const prev = m.onBeforeCompile;
      const baseKey = m.customProgramCacheKey();             // evaluated now, before onBeforeCompile changes
      m.onBeforeCompile = function (s, r) {
        prev.call(this, s, r);
        Object.assign(s.uniforms, U);
        s.vertexShader = 'varying vec3 vSunW;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          { vec4 sw = vec4(transformed, 1.0);
            #ifdef USE_BATCHING
            sw = batchingMatrix * sw;
            #endif
            #ifdef USE_INSTANCING
            sw = instanceMatrix * sw;
            #endif
            vSunW = (modelMatrix * sw).xyz; }`);
        s.fragmentShader = 'varying vec3 vSunW;\n' + WIN_GLSL + s.fragmentShader.replace('#include <lights_fragment_begin>', patched)
          .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          #if defined( RE_IndirectDiffuse )
          iblIrradiance *= winAmbient(vSunW);
          #endif`);
      };
      m.customProgramCacheKey = () => baseKey + '|sunmask';
      m.needsUpdate = true;
    }
  });
}
