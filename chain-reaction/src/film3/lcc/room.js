// The firing room of the launch control centre (room-local metres, see layout.js): tiered floor, three rows of
// consoles with their displays, the panoramic window wall with its mullions, the big countdown clock above the
// glass, two wall displays, empty chairs, and the outside of the building. Geometry and materials only; the props
// on the launch console's desk are in props.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lin } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { glassMat } from '../diner/props.js';
import * as C from './layout.js';
import { consoleAtlas, wallDisplays, holdLamp, clockLabel } from './screens.js';

const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
const R = C.ROOM;

// ── materials ──
function withWorld(m, key, frag, vert = '') {
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vLW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      { vec4 lw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        lw = instanceMatrix * lw;
        #endif
        vLW = (modelMatrix * lw).xyz; }` + vert);
    s.fragmentShader = 'varying vec3 vLW;\nuniform vec3 lccO;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + frag + '\n');
    s.uniforms.lccO = LCC_O;
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// the world position of the room's origin relative to the render origin is set each frame (lccO = origin − LCC)
export const LCC_O = { value: new THREE.Vector3() };
const P = 'vec3 q = vLW + lccO;';          // room-local position

function carpetMat() {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.07, 0.078, 0.095), roughness: 0.97 });
  return withWorld(m, 'lcc-carpet', `{ ${P}
    vec2 t = q.xz / 0.5; vec2 f = abs(fract(t) - 0.5);
    float seam = smoothstep(0.485, 0.5, max(f.x, f.y));
    float fib = vnoise(q.xz * 260.0) * 0.5 + vnoise(q.xz * 90.0) * 0.5;
    float tile = h12(floor(t));
    diffuseColor.rgb *= (0.86 + 0.22 * fib) * (0.93 + 0.12 * tile) * (1.0 - 0.25 * seam);
    // the pile reads in tile-wise stripes (alternating direction)
    float dir = mod(floor(t.x) + floor(t.y), 2.0);
    diffuseColor.rgb *= 0.95 + 0.06 * sin((dir > 0.5 ? q.x : q.z) * 900.0) * vnoise(q.xz * 30.0);
  }`);
}
function fabricWallMat() {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.11, 0.12, 0.14), roughness: 0.92 });
  return withWorld(m, 'lcc-wall', `{ ${P}
    float u = (abs(q.x) > 8.95 ? q.z : q.x) / 1.2;
    float seam = smoothstep(0.47, 0.5, abs(fract(u) - 0.5));
    float rail = smoothstep(0.012, 0.0, abs(q.y - 2.6));
    diffuseColor.rgb *= (0.92 + 0.1 * vnoise(q.yz * 140.0 + q.x * 3.0)) * (1.0 - 0.45 * seam) * (1.0 - 0.3 * rail);
  }`);
}
function ceilingMat() {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.2, 0.2, 0.21), roughness: 0.95 });
  return withWorld(m, 'lcc-ceil', `{ ${P}
    vec2 t = q.xz / 0.6; vec2 f = abs(fract(t) - 0.5);
    float grid = smoothstep(0.47, 0.5, max(f.x, f.y));
    diffuseColor.rgb *= (0.9 + 0.12 * vnoise(q.xz * 80.0)) * (1.0 - 0.5 * grid);
  }`);
}
function deskMat() {
  const m = new THREE.MeshPhysicalMaterial({ color: lin(0.05, 0.052, 0.058), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.22, specularIntensity: 0.6 });
  return withWorld(m, 'lcc-desk', `{ ${P}
    float n = vnoise(q.xz * 40.0) * 0.6 + vnoise(q.xz * 210.0) * 0.4;
    diffuseColor.rgb *= 0.9 + 0.16 * n;
    roughnessFactor = 0.36 + 0.14 * vnoise(q.xz * 18.0 + 3.0);
  }`);
}
function paintMat(r, g, b, rough = 0.55, key = 'lcc-paint') {
  const m = new THREE.MeshStandardMaterial({ color: lin(r, g, b), roughness: rough });
  return withWorld(m, key + [r, g, b].join('/'), `{ ${P}
    diffuseColor.rgb *= 0.95 + 0.07 * vnoise(q.xy * 60.0 + q.z * 13.0);
    roughnessFactor = ${rough.toFixed(3)} + 0.08 * vnoise(q.yz * 30.0 + q.x * 7.0);
  }`);
}
function concreteMat() {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.52, 0.51, 0.48), roughness: 0.93 });
  return withWorld(m, 'lcc-concrete', `{ ${P}
    float n = fbm2(vec2(q.x + q.z, q.y) * 1.3, 4);
    diffuseColor.rgb *= 0.8 + 0.35 * n;
    float form = smoothstep(0.02, 0.0, abs(fract(q.y / 1.2) - 0.5) - 0.48);
    diffuseColor.rgb *= 1.0 - 0.25 * form;
  }`);
}

// the console screens: the atlas, switched to AUTO SEQUENCE START by uStart; a fine pixel grid when seen close
export const SCREEN_U = { tHold: { value: null }, tGo: { value: null }, uStart: { value: 0 }, uGain: { value: 1.0 }, uTime: { value: 0 } };
function screenMat(U, key) {
  return new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform sampler2D tHold, tGo; uniform float uStart, uGain, uTime; varying vec2 vUv; varying vec3 vN, vV;
      void main(){
        vec3 a = texture2D(tHold, vUv).rgb, b = texture2D(tGo, vUv).rgb;
        vec3 c = mix(a, b, uStart);
        // a little flash as the screens change over
        c += vec3(0.05, 0.12, 0.07) * uStart * (1.0 - uStart) * 4.0;
        // pixel grid (fades out with distance through the derivatives)
        vec2 px = vUv * vec2(4096.0, 1280.0);
        float w = clamp(1.0 - 2.0 * max(fwidth(px.x), fwidth(px.y)), 0.0, 1.0);
        vec2 f = abs(fract(px) - 0.5);
        c *= 1.0 - w * 0.35 * smoothstep(0.32, 0.5, max(f.x, f.y));
        // the glass: a touch of the room's reflection at grazing angles
        float nv = abs(dot(normalize(vN), normalize(vV)));
        c = c * uGain + vec3(0.012, 0.013, 0.016) * pow(1.0 - nv, 4.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// the countdown clock: seven-segment LED digits T−00:00:0S
export const CLOCK_U = { uSec: { value: 5 }, uGain: { value: 3.0 } };
function clockMat() {
  return new THREE.ShaderMaterial({
    uniforms: CLOCK_U,
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uSec, uGain; varying vec2 vUv;
      float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
      // distances to the lit and the unlit segments of a seven-segment cell (x 0..1, y 0..2)
      void cell(vec2 p, int mask, inout float lit, inout float off){
        vec2 A[7]; vec2 B[7];
        A[0] = vec2(0.12, 2.0); B[0] = vec2(0.88, 2.0);
        A[1] = vec2(1.0, 1.12); B[1] = vec2(1.0, 1.88);
        A[2] = vec2(1.0, 0.12); B[2] = vec2(1.0, 0.88);
        A[3] = vec2(0.12, 0.0); B[3] = vec2(0.88, 0.0);
        A[4] = vec2(0.0, 0.12); B[4] = vec2(0.0, 0.88);
        A[5] = vec2(0.0, 1.12); B[5] = vec2(0.0, 1.88);
        A[6] = vec2(0.12, 1.0); B[6] = vec2(0.88, 1.0);
        for (int i = 0; i < 7; i++) {
          float d = segD(p, A[i], B[i]);
          if (((mask >> i) & 1) == 1) lit = min(lit, d); else off = min(off, d);
        }
      }
      int digitMask(int d){
        if (d == 0) return 0x3F; if (d == 1) return 0x06; if (d == 2) return 0x5B; if (d == 3) return 0x4F; if (d == 4) return 0x66;
        if (d == 5) return 0x6D; if (d == 6) return 0x7D; if (d == 7) return 0x07; if (d == 8) return 0x7F; return 0x6F;
      }
      void main(){
        // the panel: 13.3 × 2.8 units; characters on a baseline at y = 0.4
        vec2 p = vec2(vUv.x * 13.3 - 0.55, vUv.y * 2.8 - 0.4);
        p.x -= (p.y - 1.0) * 0.1;                            // italic
        float lit = 1e3, off = 1e3;
        float x = 0.0;
        // T
        { vec2 q = p - vec2(x, 0.0); lit = min(lit, segD(q, vec2(0.0, 2.0), vec2(1.0, 2.0))); lit = min(lit, segD(q, vec2(0.5, 0.12), vec2(0.5, 1.9))); }
        x += 1.45;
        // −
        { vec2 q = p - vec2(x, 0.0); lit = min(lit, segD(q, vec2(0.12, 1.0), vec2(0.88, 1.0))); }
        x += 1.45;
        int s = int(uSec + 0.001);
        int digs[6]; digs[0] = 0; digs[1] = 0; digs[2] = 0; digs[3] = 0; digs[4] = s / 10; digs[5] = s - (s / 10) * 10;
        for (int k = 0; k < 6; k++) {
          vec2 q = p - vec2(x, 0.0);
          cell(q, digitMask(digs[k]), lit, off);
          x += (k == 1 || k == 3) ? 1.3 : 1.45;
          if (k == 1 || k == 3) {                              // a colon
            vec2 c = p - vec2(x, 0.0);
            lit = min(lit, min(length(c - vec2(0.12, 0.62)), length(c - vec2(0.12, 1.38))) - 0.02);
            x += 0.55;
          }
        }
        float r = 0.085;
        vec3 col = vec3(1.0, 0.16, 0.03);
        float core = smoothstep(r, r - 0.025, lit);
        float ghost = smoothstep(r, r - 0.025, off);
        float glow = exp(-max(lit - r, 0.0) * 9.0);
        vec3 c = col * (core * uGain + glow * 0.22 * uGain) + vec3(0.06, 0.012, 0.004) * ghost;
        c += vec3(0.008, 0.008, 0.009);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
// the hold lamp: HOLD blinking amber, then AUTO SEQ steady green
export const LAMP_U = { tLamp: { value: null }, uState: { value: 0 }, uOn: { value: 1 }, uGain: { value: 2.2 } };
function lampMat() {
  return new THREE.ShaderMaterial({
    uniforms: LAMP_U,
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D tLamp; uniform float uState, uOn, uGain; varying vec2 vUv;
      void main(){
        vec2 uv = vec2(vUv.x, vUv.y * 0.5 + (uState > 0.5 ? 0.0 : 0.5));
        vec3 c = texture2D(tLamp, uv).rgb;
        float on = uState > 0.5 ? 1.0 : mix(0.06, 1.0, uOn);
        gl_FragColor = vec4(c * on * uGain + 0.006, 1.0);
      }`,
  });
}

// ── geometry helpers ──
function box(w, h, d, x, y, z, mat, cast = true) { const m = sh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), cast); m.position.set(x, y, z); return m; }

// one row of consoles: desk, turret with its slanted face, the displays, button panels
function consoleRow(row, mats, atlas, screenGeos, buttonMats, rnd) {
  const g = new THREE.Group();
  const ty = C.ROOM.tiers[row.tier][2], zf = row.zf, K = C.CONSOLE;
  const len = row.x1 - row.x0;
  // the turret's section in (z, y)
  const s = new THREE.Shape();
  s.moveTo(zf + 0.0, ty + K.deskH + K.deskT);
  s.lineTo(zf + K.turretSlant, ty + K.deskH + K.deskT + K.turretH);
  s.lineTo(zf + K.turretSlant + K.turretTop, ty + K.deskH + K.deskT + K.turretH);
  s.lineTo(zf + K.turretSlant + K.turretTop, ty + 0.0);
  s.lineTo(zf + 0.02, ty + 0.0);
  s.lineTo(zf + 0.02, ty + K.deskH);
  s.lineTo(zf + 0.0, ty + K.deskH);
  const tg = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, steps: 1 });
  tg.rotateY(-Math.PI / 2); tg.translate(row.x1, 0, 0);
  // group 0 = caps, 1 = sides: paint everything; the slanted face gets its own dark surround below
  const turret = sh(new THREE.Mesh(tg, mats.turret)); g.add(turret);
  // the dark surround on the slant
  const slantL = Math.hypot(K.turretSlant, K.turretH), ang = Math.atan2(K.turretSlant, K.turretH);
  const nrm = new THREE.Vector3(0, K.turretSlant, -K.turretH).normalize();
  const up = new THREE.Vector3(0, K.turretH, K.turretSlant).normalize();
  // (the extrusion's bevel stands 6 mm proud of the section: things on the slant sit on that)
  const mid = new THREE.Vector3(0, ty + K.deskH + K.deskT + K.turretH / 2, zf + K.turretSlant / 2).addScaledVector(nrm, 0.006);
  const surround = sh(new THREE.Mesh(new THREE.PlaneGeometry(len - 0.04, slantL - 0.03), mats.bezel), false);
  surround.position.set((row.x0 + row.x1) / 2, mid.y, mid.z).addScaledVector(nrm, 0.0015);
  surround.lookAt(surround.position.clone().add(nrm));
  g.add(surround);
  // the desk top: rounded, overhanging the operator's side
  const desk = sh(new THREE.Mesh(new RoundedBoxGeometry(len + 0.04, K.deskT, K.deskD + 0.04, 3, 0.012), mats.desk));
  desk.position.set((row.x0 + row.x1) / 2, ty + K.deskH + K.deskT / 2, zf - K.deskD / 2 + 0.0); g.add(desk);
  // pedestals under the desk (drawer units) every other module
  const nMod = Math.round(len / 1.2), modW = len / nMod;
  for (let k = 0; k < nMod; k++) {
    if (k % 2 === 0) { const p = box(0.42, K.deskH - 0.02, 0.6, row.x0 + modW * (k + 0.5) - 0.38, ty + (K.deskH - 0.02) / 2, zf - 0.33, mats.turret); g.add(p); }
  }
  // the displays: two per module, and a panel of lit buttons between them
  for (let k = 0; k < nMod; k++) {
    const cx = row.x0 + modW * (k + 0.5);
    for (const side of [-1, 1]) {
      const w = 0.46, h = 0.255;
      const c = mid.clone().setX(cx + side * 0.29).addScaledVector(up, 0.008).addScaledVector(nrm, 0.003);
      const cellIdx = Math.floor(rnd() * atlas.n);
      const [u0, v0, u1, v1] = atlas.uv(cellIdx);
      const ux = new THREE.Vector3(-1, 0, 0);
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(ux, a * w / 2).addScaledVector(up, b * h / 2));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p.x, p.y, p.z]), 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [nrm.x, nrm.y, nrm.z]), 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      screenGeos.push(geo);
      // the bezel round each display
      const bz = sh(new THREE.Mesh(new RoundedBoxGeometry(w + 0.03, h + 0.03, 0.012, 2, 0.005), mats.bezelHi), false);
      bz.position.copy(c).addScaledVector(nrm, -0.0066); bz.lookAt(bz.position.clone().add(nrm)); g.add(bz);
    }
    // buttons: a little grid between the displays, lit in a few colours
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const p = mid.clone().setX(cx - 0.045 + i * 0.045).addScaledVector(up, -0.09 + j * 0.06).addScaledVector(nrm, 0.004);
      buttonMats.push({ p, nrm, col: rnd() });
    }
  }
  return g;
}

function chairGeometry() {
  const parts = [];
  const add = (geo, x, y, z, rx = 0) => { geo.rotateX(rx); geo.translate(x, y, z); parts.push(geo); };
  add(new RoundedBoxGeometry(0.5, 0.08, 0.48, 3, 0.03), 0, 0.47, 0);
  add(new RoundedBoxGeometry(0.46, 0.55, 0.06, 3, 0.025), 0, 0.82, -0.25, -0.12);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 12), 0, 0.27, 0);
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12), 0, 0.37, 0);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2, leg = new THREE.BoxGeometry(0.035, 0.03, 0.3);
    leg.translate(0, 0, 0.15); leg.rotateY(a); leg.translate(0, 0.08, 0); parts.push(leg);
    const wheel = new THREE.SphereGeometry(0.028, 10, 8); wheel.translate(Math.sin(a) * 0.3, 0.03, Math.cos(a) * 0.3); parts.push(wheel);
  }
  for (const s of [-1, 1]) { add(new RoundedBoxGeometry(0.05, 0.03, 0.28, 2, 0.012), s * 0.27, 0.68, -0.02); add(new THREE.BoxGeometry(0.03, 0.18, 0.03), s * 0.27, 0.58, -0.05); }
  const clean = parts.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal'].includes(k)) n.deleteAttribute(k); return n; });
  return mergeGeometries(clean, false);
}

export function buildRoom() {
  const group = new THREE.Group(); group.name = 'lccRoom';
  const mats = {
    carpet: carpetMat(), wall: fabricWallMat(), ceil: ceilingMat(), desk: deskMat(),
    turret: paintMat(0.44, 0.44, 0.42, 0.5, 'lcc-turret'), bezel: paintMat(0.035, 0.037, 0.042, 0.45, 'lcc-bezel'),
    bezelHi: new THREE.MeshStandardMaterial({ color: lin(0.02, 0.021, 0.024), roughness: 0.35 }),
    frame: new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.055), metalness: 0.7, roughness: 0.38 }),
    concrete: concreteMat(), stepLight: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.72, 0.42).multiplyScalar(1.6) }),
    trim: paintMat(0.06, 0.065, 0.075, 0.6, 'lcc-trim'),
  };
  // ── floors: three tiers, carpeted, lit step edges ──
  for (const [z0, z1, h] of R.tiers) {
    const f = box(R.x1 - R.x0, h + 0.3, z1 - z0, 0, h - (h + 0.3) / 2, (z0 + z1) / 2, mats.carpet, false); group.add(f);
    if (z1 < 0) { const n = box(R.x1 - R.x0 - 0.2, 0.012, 0.012, 0, h - 0.02, z1 + 0.007, mats.stepLight, false); group.add(n); }
  }
  // the aisle stairs at the sides (two steps per riser)
  for (const sx of [-1, 1]) for (const [z0, z1, h] of R.tiers.slice(1)) {
    for (let k = 1; k <= 2; k++) { const st = box(1.6, h - 0.45 + 0.15 * k, 0.32, sx * 7.75, (h - 0.45 + 0.15 * k) / 2, z1 + 0.32 * (3 - k) - 0.48 + 0.32, mats.carpet, false); group.add(st); }
  }
  // ── walls and ceiling (they don't block the sun: the window mask does that) ──
  const W = R.x1 - R.x0, D = -R.zBack;
  group.add(box(0.1, R.ceil, D, R.x0 - 0.05, R.ceil / 2, R.zBack / 2, mats.wall, false));
  group.add(box(0.1, R.ceil, D, R.x1 + 0.05, R.ceil / 2, R.zBack / 2, mats.wall, false));
  group.add(box(W, R.ceil, 0.1, 0, R.ceil / 2, R.zBack - 0.05, mats.wall, false));
  const ceil = box(W, 0.1, D + 0.4, 0, R.ceil + 0.05, R.zBack / 2 + 0.2, mats.ceil, false); group.add(ceil);
  // the front wall round the glass: under the sill, over the head, the ends
  group.add(box(W, R.sill, 0.3, 0, R.sill / 2, 0.15, mats.trim, false));
  group.add(box(W, R.ceil - R.winTop, 0.3, 0, (R.ceil + R.winTop) / 2, 0.15, mats.wall, false));
  for (const sx of [-1, 1]) group.add(box(R.x1 - R.winX1, R.winTop - R.sill, 0.3, sx * (R.winX1 + R.x1) / 2, (R.sill + R.winTop) / 2, 0.15, mats.wall, false));
  // the sill: a deep ledge with a heater grille
  group.add(box(W, 0.04, 0.42, 0, R.sill - 0.02, -0.2, mats.frame, false));
  // ── the window: mullions, transom, head and sill frames, the glass ──
  const nM = Math.round((R.winX1 - R.winX0) / R.mullPitch);
  for (let k = 0; k <= nM; k++) { const x = R.winX0 + k * R.mullPitch; group.add(box(R.mullW * 2, R.winTop - R.sill, 0.16, x, (R.sill + R.winTop) / 2, 0.02, mats.frame, false)); }
  group.add(box(R.winX1 - R.winX0, R.mullW * 2, 0.14, 0, R.transom, 0.02, mats.frame, false));
  group.add(box(R.winX1 - R.winX0 + 0.1, 0.07, 0.18, 0, R.winTop + 0.02, 0.02, mats.frame, false));
  group.add(box(R.winX1 - R.winX0 + 0.1, 0.05, 0.18, 0, R.sill + 0.02, 0.02, mats.frame, false));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(R.winX1 - R.winX0, R.winTop - R.sill), glassMat({ base: 0.012, rough: 0.02, key: 'lcc-glass', side: THREE.DoubleSide }));
  glass.position.set(0, (R.sill + R.winTop) / 2, 0.06); glass.rotation.y = Math.PI; glass.renderOrder = 2; glass.userData.noVel = true;
  group.add(glass);
  // ── ceiling lights: square panels, most off at this hour; a few dim ones over the back rows ──
  const panelOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.93, 0.82).multiplyScalar(0.9) });
  const panelOff = new THREE.MeshStandardMaterial({ color: lin(0.55, 0.56, 0.58), roughness: 0.3, emissive: lin(0.02, 0.02, 0.02) });
  for (let i = -3; i <= 3; i++) for (let j = 0; j < 4; j++) {
    const on = j >= 2 && (i + j) % 2 === 0;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), on ? panelOn : panelOff); p.rotation.x = Math.PI / 2;
    p.position.set(i * 2.4, R.ceil - 0.002, -1.8 - j * 3.1); group.add(p);
  }
  // ── consoles ──
  const atlas = consoleAtlas();
  SCREEN_U.tHold.value = atlas.hold; SCREEN_U.tGo.value = atlas.go;
  const screenGeos = [], buttons = [];
  let sd = 77; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (const row of C.ROWS) group.add(consoleRow(row, mats, atlas, screenGeos, buttons, rnd));
  const screens = new THREE.Mesh(mergeGeometries(screenGeos, false), screenMat(SCREEN_U, 'lcc-screens'));
  screens.userData.noVel = true; group.add(screens);
  {
    const bg = new THREE.BoxGeometry(0.026, 0.026, 0.008);
    const im = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff }), buttons.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    const pal = [[0.1, 0.9, 0.3], [1.0, 0.65, 0.1], [0.25, 0.55, 1.0], [0.9, 0.9, 0.85], [0.06, 0.07, 0.08], [0.06, 0.07, 0.08]];
    buttons.forEach((b, i) => {
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.nrm);
      m4.compose(b.p, q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4);
      const c = pal[Math.floor(b.col * pal.length)]; col.setRGB(c[0], c[1], c[2]).multiplyScalar(c[0] > 0.2 ? 0.8 : 1); im.setColorAt(i, col);
    });
    im.userData.noVel = true; group.add(im);
  }
  // ── the countdown clock over the glass, its hold lamp, its label ──
  const clockPanel = box(5.6, 0.8, 0.08, -0.3, 4.37, -0.06, mats.frame, false); group.add(clockPanel);
  const clock = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.74), clockMat()); clock.position.set(-0.95, 4.37, -0.105); clock.rotation.y = Math.PI; group.add(clock);
  LAMP_U.tLamp.value = holdLamp();
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), lampMat()); lamp.position.set(1.65, 4.47, -0.105); lamp.rotation.y = Math.PI; group.add(lamp);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.13), new THREE.MeshBasicMaterial({ map: clockLabel(), color: new THREE.Color(0.45, 0.45, 0.45) }));
  label.position.set(1.65, 4.12, -0.105); label.rotation.y = Math.PI; group.add(label);
  // ── the wall displays: the pad camera (left wall) and the GO/NO-GO board (right wall) ──
  const wd = wallDisplays();
  const camU = { tHold: { value: wd.cam.hold }, tGo: { value: wd.cam.go }, uStart: SCREEN_U.uStart, uGain: { value: 0.9 }, uTime: SCREEN_U.uTime };
  const boardU = { tHold: { value: wd.board.hold }, tGo: { value: wd.board.go }, uStart: SCREEN_U.uStart, uGain: { value: 0.9 }, uTime: SCREEN_U.uTime };
  const wallScreen = (U, x, ry) => {
    const g = new THREE.Group();
    const frame = box(3.3, 1.9, 0.08, 0, 0, -0.04, mats.bezelHi, false); g.add(frame);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), screenMat(U, 'lcc-wall-screen')); s.position.z = 0.002; g.add(s);
    g.position.set(x, 2.75, -2.6); g.rotation.y = ry; group.add(g);
    return g;
  };
  wallScreen(camU, R.x0 + 0.1, Math.PI / 2 - 0.0);
  wallScreen(boardU, R.x1 - 0.1, -Math.PI / 2);
  // ── chairs, pushed back from the desks at odd angles ──
  {
    const geo = chairGeometry();
    const mat = new THREE.MeshStandardMaterial({ color: lin(0.03, 0.032, 0.036), roughness: 0.55 });
    const pos = [];
    for (const row of C.ROWS) {
      const ty = R.tiers[row.tier][2];
      for (let x = row.x0 + 0.6; x < row.x1 - 0.4; x += 1.2) {
        if (row.tier === 0 && x > C.DESK.x - 1.45 && x < C.DESK.x + 3.65) continue;   // the launch console stays clear
        pos.push([x + (rnd() - 0.5) * 0.3, ty, row.zf - C.CONSOLE.deskD - 0.35 - rnd() * 0.3, Math.PI + (rnd() - 0.5) * 0.9]);
      }
    }
    const im = sh(new THREE.InstancedMesh(geo, mat, pos.length));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    pos.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p[3]); m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4); });
    group.add(im);
  }
  // ── the building, seen from outside: a concrete block with the window band ──
  const outside = new THREE.Group(); outside.name = 'lccOutside';
  const T = 0.4, y0 = -C.LCC.y - 2, yTop = R.ceil + 1.3;
  outside.add(box(W + 2 * T + 0.6, R.sill - y0, T, 0, (y0 + R.sill) / 2, 0.3 + T / 2, mats.concrete, false));
  outside.add(box(W + 2 * T + 0.6, yTop - R.winTop, T, 0, (R.winTop + yTop) / 2, 0.3 + T / 2, mats.concrete, false));
  for (const sx of [-1, 1]) {
    outside.add(box(T, yTop - y0, D + 0.8, sx * (W / 2 + T / 2 + 0.3), (y0 + yTop) / 2, R.zBack / 2 + 0.1, mats.concrete, false));
    outside.add(box((W + 2 * T + 0.6 - (R.winX1 - R.winX0)) / 2, R.winTop - R.sill, T, sx * ((R.winX1 - R.winX0) / 2 + (W + 2 * T + 0.6 - (R.winX1 - R.winX0)) / 4), (R.sill + R.winTop) / 2, 0.3 + T / 2, mats.concrete, false));
  }
  outside.add(box(W + 2 * T + 0.6, yTop - y0, T, 0, (y0 + yTop) / 2, R.zBack - 0.3 - T / 2, mats.concrete, false));
  outside.add(box(W + 2 * T + 0.6, 0.3, D + 1.2, 0, yTop + 0.15, R.zBack / 2, mats.concrete, false));
  group.add(outside);
  return { group, mats, screens, clock, lamp, outside };
}
