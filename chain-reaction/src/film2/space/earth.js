// The Earth (space set, km): a smooth sphere shaded procedurally per pixel — continents (with a continent laid
// along the line's path), biomes by latitude, moisture and altitude, mountain relief as a bump, ocean glint, clouds
// with their shadows, the valley's patchwork of fields up close, and the reddening of sunlight near the terminator.
// Detail is filtered by the pixel footprint, so it holds from 50 km up to the Moon.
import * as THREE from 'three';
import { R, NPOLE, TO_SUN, pathPoints } from './globe.js';

export const HASH_GLSL = /* glsl */`
  uint ihash(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
  float ih3(ivec3 c){ uint h = ihash(uint(c.x) ^ ihash(uint(c.y) ^ ihash(uint(c.z) + 0x9e3779b9u))); return float(h >> 8) * (1.0 / 16777216.0); }
  float ih2(ivec2 c){ uint h = ihash(uint(c.x) ^ ihash(uint(c.y) + 0x85ebca6bu)); return float(h >> 8) * (1.0 / 16777216.0); }
  float vn3(vec3 p){
    vec3 i = floor(p), f = p - i; ivec3 c = ivec3(i);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = ih3(c), b = ih3(c + ivec3(1, 0, 0)), cc = ih3(c + ivec3(0, 1, 0)), d = ih3(c + ivec3(1, 1, 0));
    float e = ih3(c + ivec3(0, 0, 1)), g = ih3(c + ivec3(1, 0, 1)), h = ih3(c + ivec3(0, 1, 1)), k = ih3(c + ivec3(1, 1, 1));
    return mix(mix(mix(a, b, u.x), mix(cc, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
  }
  const mat3 RM3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  // fbm with a fractional octave count (detail fades in with the pixel footprint), range ~[0, 1]
  float fbmL(vec3 p, float oct){
    float s = 0.0, a = 0.5, w = 0.0;
    for (int i = 0; i < 16; i++) { float fi = float(i); if (fi >= oct) break; float k = clamp(oct - fi, 0.0, 1.0);
      s += a * k * vn3(p); w += a * k; p = RM3 * p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
    return s / max(w, 1e-6);
  }
  float ridgeL(vec3 p, float oct){
    float s = 0.0, a = 0.5, w = 0.0, prev = 1.0;
    for (int i = 0; i < 12; i++) { float fi = float(i); if (fi >= oct) break; float k = clamp(oct - fi, 0.0, 1.0);
      float r = 1.0 - abs(vn3(p) * 2.0 - 1.0); r *= r; s += a * k * r * prev; prev = r; w += a * k; p = RM3 * p * 2.1 + vec3(3.1, 1.7, 5.3); a *= 0.5; }
    return s / max(w, 1e-6);
  }
  float octFor(float fp, float f0){ return clamp(log2(0.45 / max(fp * f0, 1e-9)), 0.0, 15.0); }
`;

export const EARTH_GLSL = /* glsl */`
  uniform vec3 uNP, uToSun; uniform float uTime, uCloud, uLights; uniform vec3 uPath[24];
  float segD(vec3 n, vec3 a, vec3 b){
    vec3 ab = b - a; float t = clamp(dot(n - a, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0);
    return length(n - (a + ab * t));
  }
  float pathDist(vec3 n){ float d = 9.0; for (int i = 0; i < 23; i++) d = min(d, segD(n, uPath[i], uPath[i + 1])); return d; }
  // continents: warped fbm, raised along the line's path (unit-sphere distance 0.16 ≈ 1000 km)
  float continent(vec3 n, float fp, out float pd){
    vec3 q = n * 1.9;
    vec3 w = vec3(fbmL(q + vec3(3.1, 0.0, 0.0), 4.0), fbmL(q + vec3(0.0, 7.7, 0.0), 4.0), fbmL(q + vec3(0.0, 0.0, 1.3), 4.0)) - 0.5;
    float c = fbmL(q + 1.35 * w, octFor(fp, 1.9));
    pd = pathDist(n);
    c += 0.13 * exp(-pd * pd / (0.17 * 0.17)) + 0.05 * exp(-pd * pd / (0.06 * 0.06));
    return c;
  }
  vec3 swirl(vec3 n, vec3 c, float r, float k){
    float d2 = dot(n - c, n - c); float a = k * exp(-d2 / (r * r));
    float ca = cos(a), sa = sin(a);
    return n * ca + cross(c, n) * sa + c * dot(c, n) * (1.0 - ca);
  }
  float cloudF(vec3 n, float fp, float lat){
    vec3 m = swirl(n, normalize(vec3(0.62, 0.55, 0.56)), 0.16, 5.0);
    m = swirl(m, normalize(vec3(-0.35, 0.45, -0.82)), 0.13, -4.5);
    m = swirl(m, normalize(vec3(0.15, -0.62, 0.77)), 0.18, -4.0);
    m = swirl(m, normalize(vec3(-0.80, -0.20, 0.56)), 0.12, 3.5);
    vec3 q = m * 3.4 + vec3(uTime * 0.002, 0.0, 0.0);
    vec3 w = vec3(fbmL(q * 1.6 + 2.0, 5.0), fbmL(q * 1.6 + 5.3, 5.0), fbmL(q * 1.6 + 8.1, 5.0)) - 0.5;
    float base = fbmL(q + 1.7 * w, 5.0);
    float det = fbmL(q * 5.0 + 3.0 * w, octFor(fp, 17.0));
    float al = abs(lat);
    float band = 0.07 * exp(-al * al / 0.010) - 0.10 * exp(-pow(al - 0.42, 2.0) / 0.025) + 0.04 * exp(-pow(al - 0.95, 2.0) / 0.05);
    float c = base * 0.8 + det * 0.32 - 0.06 + band;
    return smoothstep(0.47, 0.72, c) * uCloud;
  }
  struct Surf { vec3 alb; float rough; float H; float cloud; float land; float temp; };
  Surf earthSurf(vec3 n, float fp){
    Surf s;
    float lat = asin(clamp(dot(n, uNP), -1.0, 1.0));
    float pd; float c = continent(n, fp, pd);
    const float SEA = 0.535;
    float e = c - SEA;
    float coast = 1.0 - smoothstep(0.0, 0.035, abs(e));
    // mountains: ridged belts on land
    float belt = smoothstep(0.50, 0.68, fbmL(n * 2.6 + 4.4, 4.0));
    float rid = ridgeL(n * 11.0 + 1.3, octFor(fp, 11.0));
    float mtn = belt * smoothstep(0.02, 0.10, e) * rid;
    float H = max(e, 0.0) * 6.0 + mtn * 5.0;          // km (for the bump and snow line)
    float latd = abs(lat) * 57.2958;
    float tn = fbmL(n * 5.0 + 9.0, 3.0) - 0.5;
    float temp = 1.0 - latd / 75.0 + 0.25 * tn - H * 0.11;
    float moist = fbmL(n * 3.3 + 17.0, octFor(fp, 3.3)) + 0.18 * exp(-max(e, 0.0) / 0.05) - 0.5 * exp(-pow(latd - 24.0, 2.0) / 90.0) + 0.25 * exp(-latd * latd / 120.0);
    // biome colours (linear albedo)
    vec3 ice = vec3(0.78, 0.81, 0.85), tundra = vec3(0.20, 0.18, 0.13), boreal = vec3(0.040, 0.068, 0.036);
    vec3 forest = vec3(0.050, 0.095, 0.032), grass = vec3(0.15, 0.17, 0.06), sav = vec3(0.30, 0.22, 0.09);
    vec3 desert = vec3(0.55, 0.34, 0.16), sand = vec3(0.68, 0.50, 0.30), jungle = vec3(0.026, 0.070, 0.020);
    vec3 rock = vec3(0.13, 0.115, 0.10);
    float dv = fbmL(n * 40.0 + 3.0, octFor(fp, 40.0));
    vec3 dry = mix(desert, sand, smoothstep(0.35, 0.7, dv));
    vec3 hot = mix(mix(dry, sav, smoothstep(0.38, 0.52, moist)), jungle, smoothstep(0.55, 0.68, moist));
    vec3 mild = mix(mix(sav * 0.8 + grass * 0.2, grass, smoothstep(0.36, 0.48, moist)), forest, smoothstep(0.50, 0.62, moist));
    vec3 cool = mix(tundra, boreal, smoothstep(0.40, 0.55, moist));
    vec3 land = mix(cool, mild, smoothstep(0.25, 0.42, temp));
    land = mix(land, hot, smoothstep(0.62, 0.78, temp));
    land *= 0.8 + 0.45 * (dv - 0.5) + 0.0;
    land = mix(land, rock, smoothstep(0.25, 0.6, mtn));
    land = mix(land, ice, smoothstep(0.10, 0.02, temp));
    float snowLine = 4.2 - 3.0 * (1.0 - smoothstep(0.0, 1.0, temp));
    land = mix(land, ice * 0.95, smoothstep(snowLine - 0.4, snowLine + 0.3, H) * smoothstep(0.3, 0.7, mtn + 0.2));
    // the valley up close: a patchwork of fields and woods around the line's start (fades out with the footprint)
    {
      float th = acos(clamp(n.y, -1.0, 1.0)); vec2 m = normalize(n.xz + 1e-9) * th * ${R.toFixed(1)};   // map km (x north, z east)
      float near = 1.0 - smoothstep(60.0, 260.0, length(m));
      float fpk = fp * ${R.toFixed(1)};
      float vis = near * (1.0 - smoothstep(0.03, 0.12, fpk));
      if (vis > 0.0) {
        vec2 cell = m / vec2(0.16, 0.115); vec2 ci = floor(cell); float r = ih2(ivec2(ci));
        vec3 fcol = r < 0.3 ? vec3(0.30, 0.25, 0.10) : r < 0.55 ? vec3(0.07, 0.10, 0.035) : r < 0.75 ? vec3(0.13, 0.14, 0.05) : r < 0.9 ? vec3(0.17, 0.12, 0.07) : vec3(0.33, 0.30, 0.06);
        float wood = smoothstep(0.58, 0.62, fbmL(vec3(m * 0.9, 0.0), 5.0));
        fcol = mix(fcol, vec3(0.025, 0.045, 0.02), wood);
        land = mix(land, fcol, vis * smoothstep(0.0, 0.02, e));
      }
    }
    vec3 deep = vec3(0.0045, 0.014, 0.036), shelf = vec3(0.012, 0.055, 0.070);
    vec3 sea = mix(shelf, deep, smoothstep(0.0, 0.05, -e));
    sea = mix(sea, ice, smoothstep(68.0, 76.0, latd + 6.0 * tn));
    float isLand = smoothstep(-0.002, 0.004, e);
    s.alb = mix(sea, land, isLand);
    s.rough = mix(mix(0.10, 0.9, smoothstep(68.0, 76.0, latd)), 0.88, isLand);
    s.H = isLand * H;
    s.land = isLand * smoothstep(0.08, 0.2, temp) * (1.0 - smoothstep(68.0, 74.0, latd));
    s.temp = temp;
    // clouds and their shadows (cloud deck ~6 km up: shadow offset towards the sun)
    float cl = cloudF(n, fp, lat);
    vec3 st = uToSun - n * dot(uToSun, n);
    float mu = max(dot(uToSun, n), 0.05);
    float sh = cloudF(normalize(n + st * (6.0 / ${R.toFixed(1)}) / mu), fp, lat);
    s.alb *= 1.0 - 0.55 * sh * (1.0 - cl);
    s.alb = mix(s.alb, vec3(0.82, 0.83, 0.85) * (0.80 + 0.25 * fbmL(n * 60.0, octFor(fp, 60.0))), cl);
    s.rough = mix(s.rough, 1.0, cl);
    s.cloud = cl;
    return s;
  }
`;

export function buildEarth({ seg = 1024 } = {}) {
  const geo = new THREE.SphereGeometry(R, seg, seg / 2);
  const U = {
    uNP: { value: NPOLE.clone() }, uToSun: { value: TO_SUN.clone() }, uTime: { value: 0 }, uCloud: { value: 1 },
    uPath: { value: pathPoints(24) },
    uLights: { value: 0 },                 // city lights on the night side (off unless a film asks for them)
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = 'varying vec3 vObj;\n' + HASH_GLSL + EARTH_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        vec3 nE = normalize(vObj);
        float fpE = length(fwidth(vObj)) / ${R.toFixed(1)};
        Surf sE = earthSurf(nE, fpE);
        // sunlight reaching the ground through the air (airmass): reddens near the terminator
        float muS = dot(nE, uToSun);
        float zen = acos(clamp(muS, 0.0, 1.0));
        float airm = 1.0 / (max(muS, 0.0) + 0.15 * pow(max(93.885 - zen * 57.2958, 0.01), -1.253));
        vec3 Tsun = exp(-(vec3(0.0465, 0.108, 0.265) + 0.028) * airm);
        diffuseColor.rgb = sE.alb * Tsun;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = sE.rough;')
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        if (uLights > 0.0) {
          // towns: clusters of warm points along the coasts and in the temperate and hot lands, only in the dark
          float night = smoothstep(0.03, -0.10, muS);
          float clus = smoothstep(0.50, 0.74, fbmL(nE * 13.0 + 7.0, 4.0)) * (0.6 + 0.8 * smoothstep(0.45, 0.85, fbmL(nE * 41.0 + 2.0, 3.0)));
          vec3 qc = nE * ${(R / 24).toFixed(3)};
          float pts = 0.0;
          for (int k = 0; k < 2; k++) {
            vec3 qq = qc * (k == 0 ? 1.0 : 2.3) + float(k) * 17.0;
            vec3 ci = floor(qq), f = qq - ci;
            float h = ih3(ivec3(ci) + ivec3(k * 101));
            vec3 o = vec3(ih3(ivec3(ci) + ivec3(5)), ih3(ivec3(ci) + ivec3(9)), ih3(ivec3(ci) + ivec3(13))) * 0.6 + 0.2;
            pts += smoothstep(0.55, 0.95, h) * exp(-dot(f - o, f - o) * 9.0) * (k == 0 ? 1.0 : 0.6);
          }
          float vis = 1.0 - smoothstep(30.0, 90.0, fpE * ${R.toFixed(1)});
          float lt = sE.land * clus * mix(0.35, pts * 1.6 + 0.15, vis) * night * (1.0 - 0.85 * sE.cloud);
          totalEmissiveRadiance += vec3(1.0, 0.70, 0.36) * lt * 0.09 * uLights;
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          float Hh = sE.H * 1.0 * (1.0 - sE.cloud);
          vec3 pos = -vViewPosition;
          vec3 dpx = dFdx(pos), dpy = dFdy(pos);
          float hx = dFdx(Hh), hy = dFdy(Hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (hx * r1 + hy * r2);
          vec3 nn = normalize(abs(det) * normal - grad);
          if (abs(det) > 0.0 && nn == nn) normal = nn;
        }`);
  };
  mat.customProgramCacheKey = () => 'earth1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = false;
  return { mesh, U, mat };
}
