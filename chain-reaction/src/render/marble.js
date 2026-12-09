// Glass "cat's eye" marble: analytic refraction through a sphere with three twisted coloured vanes inside.
import * as THREE from 'three';

export function marbleMaterial(envMap, maxLod) {
  return new THREE.ShaderMaterial({
    uniforms: {
      envMap: { value: envMap }, maxLod: { value: maxLod }, envIntensity: { value: 1 },
      sunDir: { value: new THREE.Vector3(0, -1, 0) }, sunColor: { value: new THREE.Color(1, 1, 1) }, sunVis: { value: 1 },
      vaneA: { value: new THREE.Color(0.02, 0.22, 0.85) }, vaneB: { value: new THREE.Color(0.95, 0.93, 0.85) }, vaneC: { value: new THREE.Color(0.02, 0.45, 0.75) },
      tint: { value: new THREE.Color(0.80, 0.93, 0.88) },
    },
    vertexShader: /* glsl */`
      varying vec3 vObjPos; varying vec3 vCamObj; varying vec3 vWorldPos; varying vec3 vWorldN;
      void main(){
        vObjPos = position;
        vCamObj = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        vec4 w = modelMatrix * vec4(position, 1.0); vWorldPos = w.xyz;
        vWorldN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform samplerCube envMap; uniform float maxLod, envIntensity, sunVis;
      uniform vec3 sunDir, sunColor, vaneA, vaneB, vaneC, tint;
      uniform mat4 modelMatrix;
      varying vec3 vObjPos; varying vec3 vCamObj; varying vec3 vWorldPos; varying vec3 vWorldN;
      vec3 env(vec3 d, float r){ return textureLod(envMap, d, maxLod * r * (2.0 - r)).rgb * envIntensity; }
      vec3 vaneCol(int k){ return k == 0 ? vaneA : (k == 1 ? vaneB : vaneC); }
      void main(){
        vec3 P = normalize(vObjPos);
        vec3 v = normalize(vObjPos - vCamObj);
        vec3 Vw = normalize(vWorldPos - cameraPosition);
        vec3 Nw = normalize(vWorldN);
        float cosi = clamp(dot(-Vw, Nw), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
        vec3 rw = reflect(Vw, Nw);
        vec3 col = env(rw, 0.015) * F;
        float sd = max(dot(rw, -sunDir), 0.0);
        col += sunColor * sunVis * (pow(sd, 2500.0) * 220.0 + pow(sd, 120.0) * 0.6);
        // into the glass
        vec3 d1 = refract(v, P, 1.0 / 1.52);
        float tExit = -2.0 * dot(P, d1);
        float ts[3]; int ks[3];
        vec4 acc = vec4(0.0);
        for (int k = 0; k < 3; k++) {
          float a = float(k) * 2.0943951 + 0.4;
          float t = -1.0;
          // two fixed-point iterations for the twisted plane (angle depends on height)
          for (int it = 0; it < 2; it++) {
            float h = (P + d1 * max(t, 0.0)).y;
            float aa = a + 1.3 * h;
            vec3 nk = vec3(cos(aa), 0.0, sin(aa));
            float den = dot(d1, nk);
            t = abs(den) > 1e-4 ? -dot(P, nk) / den : -1.0;
          }
          ts[k] = t; ks[k] = k;
        }
        // sort by distance
        for (int i = 0; i < 2; i++) for (int j = 0; j < 2 - i; j++) if (ts[j] > ts[j + 1]) { float tt = ts[j]; ts[j] = ts[j + 1]; ts[j + 1] = tt; int kk = ks[j]; ks[j] = ks[j + 1]; ks[j + 1] = kk; }
        vec3 lightObj = normalize((inverse(modelMatrix) * vec4(-sunDir, 0.0)).xyz);
        vec3 amb = env(vec3(0.0, 1.0, 0.0), 1.0) * 1.2 + env(vec3(0.0, -1.0, 0.0), 1.0) * 0.6;
        for (int i = 0; i < 3; i++) {
          float t = ts[i];
          if (t <= 0.0 || t >= tExit) continue;
          vec3 H = P + d1 * t;
          float h = H.y;
          float aa = float(ks[i]) * 2.0943951 + 0.4 + 1.3 * h;
          vec3 tk = vec3(-sin(aa), 0.0, cos(aa));
          float w = dot(H, tk);
          float shape = 0.78 * (1.0 - pow(abs(h) / 0.86, 1.6));
          float inside = smoothstep(0.0, 0.06, shape - abs(w)) * step(0.0, w + 0.0) ;
          inside = smoothstep(0.0, 0.06, shape - abs(w));
          if (inside <= 0.0) continue;
          vec3 nk = vec3(cos(aa), 0.0, sin(aa));
          float diff = abs(dot(nk, lightObj)) * 0.8 + 0.2;
          vec3 c = vaneCol(ks[i]) * (amb + sunColor * sunVis * diff * 0.35);
          float alpha = 0.88 * inside;
          acc.rgb += (1.0 - acc.a) * c * alpha;
          acc.a += (1.0 - acc.a) * alpha;
        }
        // exit refraction
        vec3 P2 = P + d1 * tExit;
        vec3 d2 = refract(d1, -P2, 1.52);
        if (dot(d2, d2) < 1e-6) d2 = reflect(d1, -P2);
        vec3 d2w = normalize(mat3(modelMatrix) * d2);
        vec3 thru = env(d2w, 0.0) * pow(tint, vec3(tExit * 1.2));
        col += (1.0 - F) * (acc.rgb + (1.0 - acc.a) * thru);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Clear bulb glass: unlit (so the light inside cannot blow it out), environment reflection with Fresnel,
// plus the glow of the hot filament scattered in the glass. Premultiplied output.
export function bulbGlassMaterial(envMap, maxLod) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      envMap: { value: envMap }, maxLod: { value: maxLod }, envIntensity: { value: 1 },
      glow: { value: 0 }, glowColor: { value: new THREE.Color(1.0, 0.58, 0.26) }, tint: { value: new THREE.Color(1.0, 0.95, 0.85) },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */`
      varying vec3 vWorldPos; varying vec3 vWorldN; varying vec3 vObj;
      void main(){ vObj = position; vec4 w = modelMatrix * vec4(position, 1.0); vWorldPos = w.xyz; vWorldN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform samplerCube envMap; uniform float maxLod, envIntensity, glow; uniform vec3 glowColor, tint;
      varying vec3 vWorldPos; varying vec3 vWorldN; varying vec3 vObj;
      void main(){
        vec3 N = normalize(vWorldN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(vWorldPos - cameraPosition);
        float cosi = clamp(abs(dot(V, N)), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
        vec3 refl = textureLod(envMap, reflect(V, N), maxLod * 0.04).rgb * envIntensity * F * tint;
        // light from the filament scattered by the glass: more glass along grazing rays, fades toward the neck
        float neck = 1.0 - smoothstep(1.0, 4.0, vObj.y);
        vec3 g = glowColor * glow * (0.06 + 0.5 * pow(1.0 - cosi, 2.0)) * (0.35 + 0.65 * neck);
        float a = clamp(F * 0.9 + 0.04, 0.0, 1.0);
        gl_FragColor = vec4(refl + g, a);
      }`,
  });
  return m;
}
