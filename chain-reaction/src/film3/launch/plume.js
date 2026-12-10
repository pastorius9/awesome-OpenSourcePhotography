// The flame and the cloud of the launch, as a volume drawn in the post pass (the post's "cloud" hook: rgb = light
// sent towards the camera, a = transmittance of what lies behind; ray-marched against the depth buffer).
//
// The cloud is a field of puffs, each a closed-form function of its age: steam and exhaust blasting radially off
// the deflector from ignition until the rocket has climbed clear, a burst of steam up round the table at start-up,
// and a trail left in the air by the end of the flame after lift-off. Every puff carries a few lobes (the
// cauliflower). Each frame they are splatted into a density grid fitted round them; three sweeps through the grid
// give each voxel its transmittance to the sun and its view of the sky, a coarse march its view of the flame. The
// shader marches the grid, erodes it with a tiling billow noise carried along with each puff (so the billows roll
// out with the cloud instead of the cloud sliding through them), lights it — sun (forward-peaked, with a multiple-
// scattering term), sky, the ground, the flame's glow — and adds the flame itself: a free jet from the nozzles that,
// while the rocket is low, splashes into a sheet of fire on the deflector.
import * as THREE from 'three';
import * as L from '../../film2/layout.js';
import * as LL from './layout.js';
import { PAD } from '../surface/pad.js';
import { smooth, clamp } from '../util.js';

const NX = 192, NY = 80, NZ = 192, NV = NX * NY * NZ;
const CX = 48, CY = 20, CZ = 48;           // coarse grid (view of the flame)
const P_NOISE = 36;                        // the billow noise tiles every 36 m
const TAU = Math.PI * 2;
const SIG = 2.1;                           // extinction (per metre at density 1): dense steam, crisp at these scales
const TAU_MAX = 160;                       // optical depth towards the sun kept in the grid (density·metres, sqrt-coded)
const K_SKY = 0.11, K_FL = 0.1;           // the sky's and the flame's light, diffused into the cloud (per density·metre)

function hr(k, s) { let h = Math.imul(k | 0, 374761393) + Math.imul(s | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

// inverted Worley fbm, periodic (64³): round billows at three scales
function billowNoise(n = 64) {
  const data = new Uint8Array(n * n * n);
  const octs = [[4, 0.56], [8, 0.29], [16, 0.15]];
  const pts = octs.map(([c], o) => { const a = new Float32Array(c * c * c * 3); for (let i = 0; i < c * c * c; i++) { a[i * 3] = hr(i, 11 + o * 3); a[i * 3 + 1] = hr(i, 12 + o * 3); a[i * 3 + 2] = hr(i, 13 + o * 3); } return a; });
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0;
    for (let o = 0; o < octs.length; o++) {
      const [c, w] = octs[o], P = pts[o];
      const px = (x + 0.5) / n * c, py = (y + 0.5) / n * c, pz = (z + 0.5) / n * c;
      const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
      let dm = 9;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = (ix + dx + c) % c, cy = (iy + dy + c) % c, cz = (iz + dz + c) % c, ci = (cz * c + cy) * c + cx;
        const qx = ix + dx + P[ci * 3] - px, qy = iy + dy + P[ci * 3 + 1] - py, qz = iz + dz + P[ci * 3 + 2] - pz;
        const d = qx * qx + qy * qy + qz * qz; if (d < dm) dm = d;
      }
      v += w * (1 - Math.min(1, Math.sqrt(dm) * 1.05));
    }
    data[(z * n + y) * n + x] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

// ── the puffs at screen time F (pad-local metres): x, y, z, r, density, displacement since birth, lobes ──
const MAXP = 4000;
const P = { n: 0, x: new Float32Array(MAXP), y: new Float32Array(MAXP), z: new Float32Array(MAXP), r: new Float32Array(MAXP), d: new Float32Array(MAXP),
  dx: new Float32Array(MAXP), dy: new Float32Array(MAXP), dz: new Float32Array(MAXP), id: new Int32Array(MAXP), sq: new Float32Array(MAXP) };
function push(x, y, z, r, d, dx, dy, dz, id, sq = 1) {
  if (P.n >= MAXP) return;
  const i = P.n++; P.x[i] = x; P.y[i] = y; P.z[i] = z; P.r[i] = r; P.d[i] = d; P.dx[i] = dx; P.dy[i] = dy; P.dz[i] = dz; P.id[i] = id; P.sq[i] = sq;
}
// the ground blast weakens as the rocket climbs off the deflector
function blast(F) { return LL.thrust(F) * (1 - smooth(18, 80, LL.climb(F))); }
export function puffs(F) {
  P.n = 0;
  if (F < LL.F_IGN) return P;
  const E = (a, tau) => tau * (1 - Math.exp(-a / tau));
  // the radial blast off the deflector
  const rate = 70, t0 = LL.F_IGN + 0.06;
  for (let k = 0; ; k++) {
    const te = t0 + k / rate; if (te > F) break;
    const w = blast(te); if (w < 0.04) continue;
    const a = F - te;
    const th = hr(k, 1) * TAU, u2 = hr(k, 2), u3 = hr(k, 3), u4 = hr(k, 4);
    const s0 = (30 + 22 * u2) * Math.sqrt(w), tau = 1.1 + 0.8 * u3;
    const D = s0 * E(a, tau);
    const r = (3.0 + 2.4 * u4) * (0.6 + 0.4 * w) + 0.16 * D + 0.9 * a;
    const rise = (0.8 + 2.4 * u3) * E(a, tau) + (0.14 + 0.12 * hr(k, 7)) * a * a;
    const sw = (hr(k, 5) - 0.5) * 0.25 * D / Math.max(1, s0 * tau);        // a little swirl off the radial
    const c = Math.cos(th + sw), s = Math.sin(th + sw);
    const r0 = 6.5;
    push(c * (r0 + D), 0.3 + 0.22 * r + rise, s * (r0 + D), r, 1.0, c * D, rise + 0.22 * (r - 3), s * D, k, 0.62);
  }
  // the start-up burst: steam boiling up round the table
  for (let k = 0; k < 40; k++) {
    const te = LL.F_IGN + 0.5 * k / 40; if (te > F) break;
    const a = F - te, id = 100000 + k;
    const th = hr(id, 1) * TAU, el = (8 + 30 * hr(id, 2)) * Math.PI / 180, s0 = 12 + 12 * hr(id, 3), tau = 0.8 + 0.4 * hr(id, 4);
    const D = s0 * E(a, tau);
    const bx = Math.cos(th) * 7.5, by = 1.5 + 5 * hr(id, 5), bz = Math.sin(th) * 7.5;
    const dx = Math.cos(el) * Math.cos(th) * D, dy = Math.sin(el) * D + 0.22 * a * a, dz = Math.cos(el) * Math.sin(th) * D;
    const r = 3.0 + 2.5 * hr(id, 6) + 0.3 * D + 1.1 * a;
    push(bx + dx, by + dy, bz + dz, r, 1.0, dx, dy, dz, id, 0.85);
  }
  // the trail: where the flame ends, after lift-off
  for (let k = 0; ; k++) {
    const te = LL.F_LIFT + 0.6 + k / 30; if (te > F) break;
    const yN = LL.MOUNT_H + LL.climb(te) - 1.35, ye = yN - 58;
    if (ye < 8) continue;
    const a = F - te, id = 200000 + k;
    const th = hr(id, 1) * TAU, sp = 2.5 + 4 * hr(id, 2), tau = 2.0;
    const D = sp * E(a, tau);
    const r = 2.6 + 0.02 * ye + 1.9 * a;
    const dy = -3 * E(a, tau) + 0.25 * a * a, wx = 1.2 * a;               // a light breeze from the west
    push(Math.cos(th) * D + wx, ye + dy, Math.sin(th) * D, r, 0.5, Math.cos(th) * D + wx, dy, Math.sin(th) * D, id, 1.0);
  }
  return P;
}

export async function buildPlume(ctx) {
  const noise = billowNoise(64);
  const vol = new Uint8Array(NV * 4), disp = new Uint8Array(NV * 4);
  const dens = new Float32Array(NV), core = new Float32Array(NV), wmax = new Float32Array(NV), tau = new Float32Array(NV), skyT = new Float32Array(NV);
  const flameVis = new Uint8Array(CX * CY * CZ);
  const mk = (data, w, h, d, filter, fmt = THREE.RGBAFormat) => {
    const t = new THREE.Data3DTexture(data, w, h, d); t.format = fmt; t.type = THREE.UnsignedByteType;
    t.minFilter = filter; t.magFilter = filter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  const tVol = mk(vol, NX, NY, NZ, THREE.LinearFilter), tDisp = mk(disp, NX, NY, NZ, THREE.NearestFilter), tFlame = mk(flameVis, CX, CY, CZ, THREE.LinearFilter, THREE.RedFormat);
  const sunTo = L.SUN_DIR.clone().negate().normalize();
  const U = (v) => ({ value: v });
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      tDepth: U(null), projInv: U(new THREE.Matrix4()), viewInv: U(new THREE.Matrix4()), camPos: U(new THREE.Vector3()),
      frame: U(0), cNear: U(1), cFar: U(1e9), res: U(new THREE.Vector2(1, 1)),
      tVol: U(tVol), tDisp: U(tDisp), tFlame: U(tFlame), tNoise: U(noise),
      uOn: U(0), uPadO: U(new THREE.Vector3()), uBoxMin: U(new THREE.Vector3()), uBoxSize: U(new THREE.Vector3(1, 1, 1)), uVox: U(1),
      uSunTo: U(sunTo), uSunCol: U(new THREE.Color(1.0, 0.89, 0.74).multiplyScalar(3.3)),
      uSkyCol: U(new THREE.Color(0.30, 0.42, 0.66)), uGndCol: U(new THREE.Color(0.17, 0.16, 0.13)),
      uSig: U(SIG), uErode: U(0.72), uMS: U(1.0), uTime: U(0), uTauMax: U(TAU_MAX),
      uFlameP: U(new THREE.Vector3()), uFlameCol: U(new THREE.Color(1.0, 0.5, 0.18)), uFlameI: U(0), uGlowR: U(8),
      uNozY: U(10), uThrust: U(0), uGroundY: U(2.0), uFlameK: U(10.0), uLd: U(26),
      uCoarseMin: U(new THREE.Vector3()), uCoarseSize: U(new THREE.Vector3(1, 1, 1)),
    },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float; precision highp sampler3D;
      uniform sampler2D tDepth; uniform mat4 projInv, viewInv; uniform vec3 camPos; uniform float frame, cNear, cFar; uniform vec2 res;
      uniform sampler3D tVol, tDisp, tFlame, tNoise;
      uniform float uOn, uVox, uSig, uErode, uMS, uTime, uFlameI, uGlowR, uNozY, uThrust, uGroundY, uFlameK, uLd, uTauMax;
      uniform vec3 uPadO, uBoxMin, uBoxSize, uSunTo, uSunCol, uSkyCol, uGndCol, uFlameP, uFlameCol, uCoarseMin, uCoarseSize;
      varying vec2 vUv;
      #define PN ${P_NOISE.toFixed(1)}
      float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float hg(float mu, float g){ float g2 = g * g; return 0.0795775 * (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5); }
      // a forward lobe and a weaker back lobe (droplets)
      float ph2(float mu, float g){ return mix(hg(mu, g), hg(mu, -0.4 * g), 0.3); }
      vec2 boxHit(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax){
        vec3 inv = 1.0 / rd; vec3 a = (bmin - ro) * inv, b = (bmax - ro) * inv;
        vec3 lo = min(a, b), hi = max(a, b);
        return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
      }
      // the flame (pad-local): a free jet down from the nozzles — white-hot at the bells, yellow, then a long orange
      // tail — and while the rocket is low a sheet of fire splashing out over the deflector. Radiance per metre.
      vec3 flameE(vec3 q){
        float h = uNozY - q.y;
        if (h < 0.0) return vec3(0.0);
        float rr = length(q.xz);
        float turb = texture(tNoise, q / 11.0 + vec3(0.0, uTime * 2.6, 0.0)).r;
        float turb2 = texture(tNoise, q / 4.0 + vec3(0.0, uTime * 6.0, 0.37)).r;
        float hg0 = uNozY - uGroundY;
        vec3 e = vec3(0.0);
        if (q.y > uGroundY) {
          float R = 2.4 + 0.10 * h;
          float core = exp(-pow(rr / R, 2.0) * 2.4);
          float prof = (0.85 * exp(-h / 7.0) + 0.15 * exp(-h / uLd)) * smoothstep(0.0, 0.8, h);
          vec3 col = mix(vec3(1.0, 0.84, 0.58), vec3(1.0, 0.5, 0.14), smoothstep(2.0, 16.0, h));
          col = mix(col, vec3(0.95, 0.3, 0.07), smoothstep(16.0, 55.0, h));
          e = col * core * prof * (0.45 + 1.1 * turb * turb2);
        }
        // the splash: the jet turned outwards along the deflector, hugging the ground, thinning as it spreads
        float splash = 1.0 - smoothstep(6.0, 55.0, hg0);
        if (splash > 0.0) {
          float y = q.y - uGroundY + 1.0;
          float Rs = 4.0 + 13.0 * turb;
          float sheet = exp(-max(y, 0.0) / (1.2 + 0.12 * rr)) * smoothstep(-0.5, 0.5, y) * (1.0 - smoothstep(2.5, Rs, rr));
          e += vec3(1.0, 0.56, 0.2) * sheet * splash * (0.4 + 1.2 * turb2) * 0.35;
        }
        return e * uFlameK * uThrust;
      }
      // the cloud's density at q (pad-local): the grid's smooth puffs, eroded into cauliflower by two octaves of billows
      // carried along with the puffs (dsp)
      float erode(float base, float n1, float n2){ return smoothstep(0.02, 0.2, base * 1.15 - (1.0 - n1) * uErode - (1.0 - n2) * 0.25); }
      void main(){
        if (uOn < 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        ivec2 fpx = ivec2(gl_FragCoord.xy) * 2;
        float d = texelFetch(tDepth, fpx, 0).r;
        vec2 ndc = (vec2(fpx) + 0.5) / (res * 2.0) * 2.0 - 1.0;
        vec4 pn = projInv * vec4(ndc, 1.0, 1.0); pn /= pn.w;
        vec3 vdir = normalize(pn.xyz);
        vec4 pc = projInv * vec4(0.0, 1.0, 1.0, 1.0); pc /= pc.w;
        float pixA = 2.0 * abs(pc.y / pc.z) / res.y;           // a (half-resolution) pixel at unit distance
        float Ld = 1e30;
        if (d > 0.0) { vec4 pv = projInv * vec4(ndc, d, 1.0); pv /= pv.w; Ld = length(pv.xyz); }
        vec3 rd = normalize((viewInv * vec4(vdir, 0.0)).xyz);
        vec3 ro = camPos;
        float jit = hash12(gl_FragCoord.xy + fract(frame * 0.6180339) * 97.0);
        // the flame's segment of the ray (a vertical cylinder round the jet and the splash)
        vec3 lf = ro - uPadO;
        float Rb = 17.0;
        vec2 tf = vec2(1e30, -1e30);
        if (uThrust > 0.001) {
          float A = dot(rd.xz, rd.xz), B = dot(lf.xz, rd.xz), C = dot(lf.xz, lf.xz) - Rb * Rb, D = B * B - A * C;
          if (D > 0.0 && A > 1e-8) {
            float sq = sqrt(D); tf = vec2((-B - sq) / A, (-B + sq) / A);
            float y0 = uGroundY - 1.0, y1 = uNozY + 0.5;
            if (abs(rd.y) > 1e-6) { float ta = (y0 - lf.y) / rd.y, tb = (y1 - lf.y) / rd.y; tf.x = max(tf.x, min(ta, tb)); tf.y = min(tf.y, max(ta, tb)); }
            else if (lf.y < y0 || lf.y > y1) tf = vec2(1e30, -1e30);
            tf.x = max(tf.x, 0.0); tf.y = min(tf.y, Ld);
          }
        }
        vec3 Lf = vec3(0.0); float tfm = 1e30;
        if (tf.y > tf.x) {
          const int NF = 32;
          float dt = (tf.y - tf.x) / float(NF);
          for (int i = 0; i < NF; i++) {
            float t = tf.x + (float(i) + jit) * dt;
            Lf += flameE(lf + rd * t) * dt;
          }
          tfm = 0.5 * (tf.x + tf.y);
        }
        // the cloud's segment: long steps through empty air, short ones (a couple of pixels) inside
        vec2 tb = boxHit(ro, rd, uBoxMin, uBoxMin + uBoxSize);
        tb.x = max(tb.x, 0.0); tb.y = min(tb.y, Ld);
        vec3 Lacc = vec3(0.0); float T = 1.0;
        bool flameDone = tf.y <= tf.x;
        if (tb.y > tb.x) {
          float mu = dot(rd, uSunTo);
          float p0 = ph2(mu, 0.62), p1 = ph2(mu, 0.35), p2 = ph2(mu, 0.12);
          vec3 msCol = mix(uSunCol, vec3(dot(uSunCol, vec3(0.3333))), 0.25);
          vec3 drift1 = vec3(0.0, -uTime * 0.006, 0.0), drift2 = vec3(0.31, 0.17 - uTime * 0.02, 0.07);
          float dtC = uVox;
          float t = tb.x + jit * dtC;
          bool fine = false; float tIn = 0.0;
          for (int i = 0; i < 480; i++) {
            if (t >= tb.y) break;
            if (!flameDone && t > tfm) { Lacc += T * Lf; flameDone = true; }
            vec3 p = ro + rd * t;
            vec3 uvw = (p - uBoxMin) / uBoxSize;
            vec4 v = texture(tVol, uvw);
            if (!fine) {
              if (v.r < 0.003) { t += dtC; continue; }
              fine = true; tIn = t; t = max(tb.x, t - dtC); continue;
            }
            if (v.r < 0.003 && t > tIn) { fine = false; t += dtC; continue; }
            float dt = clamp(t * pixA * 2.0, 0.1, 1.5);
            vec3 q = p - uPadO;
            vec3 dsp = texture(tDisp, uvw).rgb * PN;
            vec3 nq = (q - dsp) / PN;
            float n1 = texture(tNoise, nq + drift1).r;
            float n2 = texture(tNoise, nq * 3.3 + drift2).r;
            float dn = erode(min(1.0, v.r * (1.0 + 0.7 * (1.0 - smoothstep(0.0, 7.0, q.y)))), n1, n2);
            if (dn > 0.0) {
              // towards the sun: the grid's optical depth, plus two short looks through the eroded billows (their shading)
              vec3 qa = q + uSunTo * 0.9, qb = q + uSunTo * 2.7;
              float ba = texture(tVol, (qa + uPadO - uBoxMin) / uBoxSize).r;
              float bb = texture(tVol, (qb + uPadO - uBoxMin) / uBoxSize).r;
              float ma = texture(tNoise, (qa - dsp) / PN + drift1).r;
              float mb = texture(tNoise, (qb - dsp) / PN + drift1).r;
              float tauS = uTauMax * v.g * v.g + erode(ba, ma, 0.55) * 1.3 + erode(bb, mb, 0.55) * 2.2;
              float s0 = uSig * tauS;
              // single scattering and three octaves of multiple scattering (ever softer, ever deeper)
              float sunF = p0 * exp(-s0);
              float msF = 1.3 * p1 * exp(-s0 * 0.28) + 1.1 * p2 * exp(-s0 * 0.09) + 0.9 * 0.0796 * exp(-s0 * 0.03);
              vec3 Ls = uSunCol * sunF + msCol * (msF * uMS);
              float hgt = clamp(uvw.y, 0.0, 1.0);
              float nn = n1 * 0.7 + n2 * 0.3;
              vec3 La = uSkyCol * (0.1 + 0.9 * v.b) * (0.7 + 0.3 * nn) + uGndCol * (1.0 - 0.6 * hgt) * (0.35 + 0.65 * v.b);
              vec3 Lg = vec3(0.0);
              if (uFlameI > 0.0) {
                float yc = clamp(q.y, uFlameP.x, uFlameP.y);
                vec3 dq = q - vec3(0.0, yc, 0.0); float r2 = dot(dq, dq);
                float fv = texture(tFlame, (q - uCoarseMin) / uCoarseSize).r;
                Lg = uFlameCol * (uFlameI * fv * uGlowR * uGlowR / (uGlowR * uGlowR + r2) * exp(-sqrt(r2) / 40.0) * exp(-(uFlameP.z - yc) / 25.0));
              }
              vec3 S = (Ls + La + Lg) * 0.97;
              float Tst = exp(-dn * uSig * dt);
              Lacc += T * S * (1.0 - Tst);
              T *= Tst;
              if (T < 0.006) { T = 0.0; break; }
            }
            t += dt;
          }
        }
        if (!flameDone && T > 0.0) Lacc += T * Lf;
        gl_FragColor = vec4(Lacc, T);
      }`,
  });

  const box = { min: [0, 0, 0], size: [1, 1, 1], vx: 1, vy: 1, vz: 1, on: false };
  let lastF = -1;

  // splat the puffs and their lobes into the grid; sweeps for the sun and the sky; the coarse view of the flame
  function bake(F) {
    const p = puffs(F);
    if (p.n === 0) { box.on = false; return; }
    // lobes: four per puff, up and out (each puff's own random directions)
    const S = [];
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0; i < p.n; i++) {
      const id = p.id[i], r = p.r[i];
      const sqv = p.sq[i];
      const add = (x, y, z, rr, dd) => {
        S.push(x, y, z, rr, dd, i);
        x0 = Math.min(x0, x - rr); y0 = Math.min(y0, y - rr * sqv); z0 = Math.min(z0, z - rr);
        x1 = Math.max(x1, x + rr); y1 = Math.max(y1, y + rr * sqv); z1 = Math.max(z1, z + rr);
      };
      add(p.x[i], p.y[i], p.z[i], r, p.d[i]);
      for (let l = 0; l < 4; l++) {
        let ux = hr(id, 20 + l) * 2 - 1, uy = hr(id, 30 + l) * 2 - 1 + 0.7, uz = hr(id, 40 + l) * 2 - 1;
        const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        const k = 0.5 + 0.2 * hr(id, 50 + l);
        add(p.x[i] + ux * r * 0.62, p.y[i] + uy * r * 0.62 * sqv, p.z[i] + uz * r * 0.62, r * k, p.d[i]);
      }
    }
    y0 = Math.max(y0, -1.0);
    x0 = Math.max(x0, -700); z0 = Math.max(z0, -700); x1 = Math.min(x1, 700); z1 = Math.min(z1, 700); y1 = Math.min(y1, 500);
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
    const vx = sx / NX, vy = sy / NY, vz = sz / NZ;
    box.min = [x0, y0, z0]; box.size = [sx, sy, sz]; box.vx = vx; box.vy = vy; box.vz = vz; box.on = true;
    dens.fill(0); wmax.fill(0);
    const ns = S.length / 6;
    for (let s = 0; s < ns; s++) {
      const cx = S[s * 6], cy = S[s * 6 + 1], cz = S[s * 6 + 2], r = S[s * 6 + 3], dd = S[s * 6 + 4], pi = S[s * 6 + 5];
      const i0 = Math.max(0, Math.floor((cx - r - x0) / vx)), i1 = Math.min(NX - 1, Math.ceil((cx + r - x0) / vx));
      const sqv = p.sq[pi], ry = r * sqv, isq2 = 1 / (sqv * sqv);
      const j0 = Math.max(0, Math.floor((cy - ry - y0) / vy)), j1 = Math.min(NY - 1, Math.ceil((cy + ry - y0) / vy));
      const k0 = Math.max(0, Math.floor((cz - r - z0) / vz)), k1 = Math.min(NZ - 1, Math.ceil((cz + r - z0) / vz));
      const ir2 = 1 / (r * r);
      const ddx = ((p.dx[pi] % P_NOISE) + P_NOISE) % P_NOISE / P_NOISE * 255, ddy = ((p.dy[pi] % P_NOISE) + P_NOISE) % P_NOISE / P_NOISE * 255, ddz = ((p.dz[pi] % P_NOISE) + P_NOISE) % P_NOISE / P_NOISE * 255;
      for (let k = k0; k <= k1; k++) {
        const z = z0 + (k + 0.5) * vz - cz, z2 = z * z;
        for (let j = j0; j <= j1; j++) {
          const y = y0 + (j + 0.5) * vy - cy, yz2 = y * y * isq2 + z2;
          if (yz2 > r * r) continue;
          let idx = (k * NY + j) * NX + i0;
          for (let i = i0; i <= i1; i++, idx++) {
            const x = x0 + (i + 0.5) * vx - cx;
            const q = (x * x + yz2) * ir2;
            if (q >= 1) continue;
            const w = dd * (1 - q) * (1 - q);
            dens[idx] += w;
            if (w > wmax[idx]) { wmax[idx] = w; const o = idx * 4; disp[o] = ddx; disp[o + 1] = ddy; disp[o + 2] = ddz; }
          }
        }
      }
    }
    // the ground: nothing below it
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) {
      const y = y0 + (j + 0.5) * vy; if (y > 0) break;
      let idx = (k * NY + j) * NX; for (let i = 0; i < NX; i++, idx++) dens[idx] = 0;
    }
    for (let i = 0; i < NV; i++) { const v = Math.min(1, dens[i] * 1.6); dens[i] = v; vol[i * 4] = Math.round(v * 255); core[i] = v > 0.32 ? (v - 0.32) / 0.68 : 0; }
    // the sun: sweep slab by slab away from it (the sun is towards +z), carrying the optical depth along its rays
    // (kept as density·metres, square-root coded: fine near the lit faces, where it matters)
    {
      const sxk = sunTo.x / sunTo.z, syk = sunTo.y / sunTo.z, dtS = vz / sunTo.z;
      const di = sxk * vz / vx, dj = syk * vz / vy;
      const fi = Math.floor(di), fj = Math.floor(dj), wi = di - fi, wj = dj - fj;
      for (let k = NZ - 1; k >= 0; k--) for (let j = 0; j < NY; j++) {
        let idx = (k * NY + j) * NX;
        for (let i = 0; i < NX; i++, idx++) {
          let up = 0;
          if (k < NZ - 1) {
            const ii = i + fi, jj = j + fj, ok0 = ii >= 0 && ii < NX, ok1 = ii + 1 >= 0 && ii + 1 < NX;
            let a00 = 0, a10 = 0, a01 = 0, a11 = 0;
            if (jj >= 0 && jj < NY) { const row = ((k + 1) * NY + jj) * NX; if (ok0) a00 = tau[row + ii]; if (ok1) a10 = tau[row + ii + 1]; }
            if (jj + 1 >= 0 && jj + 1 < NY) { const row = ((k + 1) * NY + jj + 1) * NX; if (ok0) a01 = tau[row + ii]; if (ok1) a11 = tau[row + ii + 1]; }
            up = (a00 * (1 - wi) + a10 * wi) * (1 - wj) + (a01 * (1 - wi) + a11 * wi) * wj;
          }
          const t = up + core[idx] * dtS;
          tau[idx] = t;
          vol[idx * 4 + 1] = Math.round(Math.sqrt(Math.min(1, t / TAU_MAX)) * 255);
        }
      }
    }
    // the sky: straight up and four ways at 45°, averaged
    {
      skyT.fill(0);
      const ss = K_SKY;
      const dirs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [ax, az] of dirs) {
        const dtY = vy * (ax || az ? Math.SQRT2 : 1);
        const di = ax * vy / vx, dk = az * vy / vz;
        const fi = Math.floor(di), wi = di - fi, fk = Math.floor(dk), wk = dk - fk;
        for (let j = NY - 1; j >= 0; j--) for (let k = 0; k < NZ; k++) {
          let idx = (k * NY + j) * NX;
          for (let i = 0; i < NX; i++, idx++) {
            let up = 0;
            if (j < NY - 1) {
              const ii = i + fi, kk = k + fk, ok0 = ii >= 0 && ii < NX, ok1 = ii + 1 >= 0 && ii + 1 < NX;
              let a00 = 0, a10 = 0, a01 = 0, a11 = 0;
              if (kk >= 0 && kk < NZ) { const row = (kk * NY + j + 1) * NX; if (ok0) a00 = tau[row + ii]; if (ok1) a10 = tau[row + ii + 1]; }
              if (kk + 1 >= 0 && kk + 1 < NZ) { const row = ((kk + 1) * NY + j + 1) * NX; if (ok0) a01 = tau[row + ii]; if (ok1) a11 = tau[row + ii + 1]; }
              up = (a00 * (1 - wi) + a10 * wi) * (1 - wk) + (a01 * (1 - wi) + a11 * wi) * wk;
            }
            const t = up + core[idx] * dtY;
            tau[idx] = t;
            skyT[idx] += Math.exp(-ss * t) * 0.2;
          }
        }
      }
      for (let i = 0; i < NV; i++) vol[i * 4 + 2] = Math.round(Math.min(1, skyT[i]) * 255);
    }
    // the flame's light: from each coarse voxel, the optical depth to the flame
    const gc = glowColumn(F);
    {
      const sf = K_FL;
      const cvx = sx / CX, cvy = sy / CY, cvz = sz / CZ;
      for (let k = 0; k < CZ; k++) for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) {
        const px = x0 + (i + 0.5) * cvx, py = y0 + (j + 0.5) * cvy, pz = z0 + (k + 0.5) * cvz;
        const dx = -px, dy = Math.min(gc[1], Math.max(gc[0], py)) - py, dz = -pz, L = Math.hypot(dx, dy, dz);
        const n = 18; let t = 0;
        for (let s = 0; s < n; s++) {
          const u = (s + 0.5) / n;
          const qx = px + dx * u, qy = py + dy * u, qz = pz + dz * u;
          const ii = Math.floor((qx - x0) / vx), jj = Math.floor((qy - y0) / vy), kk = Math.floor((qz - z0) / vz);
          if (ii < 0 || ii >= NX || jj < 0 || jj >= NY || kk < 0 || kk >= NZ) continue;
          t += core[(kk * NY + jj) * NX + ii];
        }
        t *= L / n;
        flameVis[(k * CY + j) * CX + i] = Math.round(Math.exp(-sf * t) * 255);
      }
    }
    tVol.needsUpdate = true; tDisp.needsUpdate = true; tFlame.needsUpdate = true;
  }
  // where the flame's light comes from (pad-local): a column on the axis, from the bells down the bright part of the jet
  // (down to the deflector while the rocket is low)
  function glowColumn(F) {
    const yN = LL.MOUNT_H + LL.climb(F) - 1.35;
    return [Math.max(2.0, yN - 40), Math.max(2.5, yN - 1.0)];
  }

  const u = mat.uniforms;
  return {
    mat, box, puffs, bake,
    pose(fr, origin) {},
    look(fr, P, origin, camera) {
      const F = fr.F;
      const on = fr.plume !== false && F >= LL.F_IGN - 0.01;
      if (!on) { u.uOn.value = 0; return; }
      if (F !== lastF) { bake(F); lastF = F; }
      const th = LL.thrust(F);
      if (!box.on && th <= 0) { u.uOn.value = 0; return; }
      u.uOn.value = 1;
      P.clouds = true; ctx.post.cloudMat = mat;
      const po = [PAD.x - origin.x, PAD.y - origin.y, PAD.z - origin.z];
      u.uPadO.value.set(po[0], po[1], po[2]);
      u.uBoxMin.value.set(po[0] + box.min[0], po[1] + box.min[1], po[2] + box.min[2]);
      u.uBoxSize.value.set(box.size[0], box.size[1], box.size[2]);
      u.uVox.value = Math.min(box.vx, box.vy, box.vz) * 1.2;
      u.uCoarseMin.value.set(box.min[0], box.min[1], box.min[2]);
      u.uCoarseSize.value.set(box.size[0], box.size[1], box.size[2]);
      if (!box.on) { u.uBoxSize.value.set(0, 0, 0); }
      u.uTime.value = F - LL.F_IGN;
      const yN = LL.MOUNT_H + LL.climb(F) - 1.35;
      u.uNozY.value = yN; u.uThrust.value = th * (0.93 + 0.07 * Math.sin(F * 71.0));
      const gc = glowColumn(F); u.uFlameP.value.set(gc[0], gc[1], yN);
      u.uFlameI.value = 6.0 * th;
      u.uFlameK.value = fr.flameK ?? 9.0;
      u.uLd.value = 24 + 10 * smooth(10, 120, LL.climb(F));
    },
  };
}
