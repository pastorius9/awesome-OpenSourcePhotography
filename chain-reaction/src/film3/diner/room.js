// The diner (metres): a long aqua Formica counter with a chrome edge over a quilted-steel front, red stools, the
// back bar (pie case, coffee urn, the menu board, a neon sign), booths along a ribbon of windows with venetian
// blinds — the low morning sun comes through them in stripes — and the bright morning outside: palms, the road and,
// far off, the launch tower with the rocket on it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lin, latheGeo, smoothProfile } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { neonTex, neonSign } from '../bowling/room.js';
import { canvasTex, chromeMat, glassMat } from './props.js';
import * as D from './layout.js';

const TAU = Math.PI * 2;
const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
export const ROOM = { x0: -4.6, x1: 2.7, zBack: -1.85, zWin: 2.45, ceil: 3.0, sill: 0.92, winTop: 2.3 };
// the window ribbon: mullions every 1.6 m (one throws its shadow across the counter between the ketchup and the
// turner, where nothing happens)
export const WINDOWS = [[-3.61, -2.11], [-2.01, -0.51], [-0.41, 1.09], [1.19, 2.6]];
// two-inch aluminium blinds, the slats tipped a little down towards the street
export const BLINDS = { slatW: 0.05, pitch: 0.044, tilt: 0.06, z: 2.45 - 0.05, top: 2.3 - 0.07 };
const CTR = { x0: D.COUNTER.x0 / 100, x1: D.COUNTER.x1 / 100, z0: D.COUNTER.zBack / 100, z1: D.COUNTER.zFront / 100, top: D.TOP_Y, thick: 0.035 };

// ── the counter top: aqua laminate with coral, black, white and mustard boomerangs and gold flecks ──
const FORMICA_GLSL = /* glsl */`
  float sdSeg(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - mix(ra, rb, h);
  }
  // p in centimetres
  vec4 formica(vec2 p) {
    vec3 base = vec3(0.30, 0.58, 0.55);
    base *= 0.94 + 0.08 * fbm2(p * 0.08, 3);
    vec3 col = base; float metal = 0.0;
    float cs = 6.5;
    vec2 c0 = floor(p / cs);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = c0 + vec2(float(i), float(j));
      for (int k = 0; k < 2; k++) {
        vec2 h = h22(c * 1.7 + float(k) * 13.1);
        vec2 o = (c + h) * cs;
        float ang = h12(c + float(k) * 7.3) * 6.2832;
        float L = 1.6 + 1.6 * h12(c * 2.3 + float(k));
        vec2 d1 = vec2(cos(ang), sin(ang)), d2 = vec2(cos(ang + 1.95), sin(ang + 1.95));
        float d = min(sdSeg(p, o, o + d1 * L, 0.32, 0.09), sdSeg(p, o, o + d2 * L * 0.85, 0.32, 0.09));
        float ci = h12(c * 3.1 + float(k) * 5.0);
        vec3 bc = ci < 0.3 ? vec3(0.78, 0.16, 0.12) : ci < 0.55 ? vec3(0.02, 0.02, 0.025) : ci < 0.8 ? vec3(0.86, 0.85, 0.8) : vec3(0.75, 0.48, 0.08);
        col = mix(col, bc, 1.0 - smoothstep(-0.02, 0.04, d));
      }
    }
    // little starbursts of gold and the flecks
    float fl = step(0.985, h12(floor(p * 7.0)));
    col = mix(col, vec3(0.85, 0.62, 0.22), fl);
    metal = fl;
    return vec4(col, metal);
  }
`;
function counterTopMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.3, specularIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vWC;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWC = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'varying vec3 vWC;\n' + NOISE_GLSL + FORMICA_GLSL + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 fm = formica(vWC.xz * 100.0 + uOrig.xz * 100.0);
        diffuseColor.rgb = fm.rgb;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = fm.a;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.48 + 0.1 * vnoise((vWC.xz + uOrig.xz) * 900.0), 0.3, fm.a);`);
    s.fragmentShader = 'uniform vec3 uOrig;\n' + s.fragmentShader;
    s.uniforms.uOrig = m.userData.uOrig;
  };
  m.userData.uOrig = { value: new THREE.Vector3() };
  m.customProgramCacheKey = () => 'formica';
  return m;
}
// ribbed chrome (horizontal grooves): the counter's edge band
function ribbedChrome(pitch = 0.004) {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.9, 0.9, 0.92), metalness: 1.0, roughness: 0.12 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vRC;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRC = position;');
    s.fragmentShader = 'varying vec3 vRC;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float ph = vRC.y / ${pitch.toFixed(4)} * 6.2832; vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        float aa = clamp(1.0 - fwidth(ph) / 2.2, 0.0, 1.0);          // fade the ribs out before they alias
        normal = normalize(normal + up * 0.45 * aa * sin(ph)); }`);
  };
  m.customProgramCacheKey = () => 'ribchrome' + pitch;
  return m;
}
// quilted stainless (the counter's front): a diamond pattern of soft pillows
function quiltedSteel() {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.78, 0.78, 0.8), metalness: 1.0, roughness: 0.2 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vQP;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvQP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'uniform vec3 uOrig; varying vec3 vQP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 w = vQP + uOrig;
        vec2 q = vec2(w.x + w.y, w.x - w.y) / 0.07;
        vec2 f = fract(q) - 0.5;
        float aa = clamp(1.0 - max(fwidth(q.x), fwidth(q.y)) / 0.35, 0.0, 1.0);
        vec2 gq = vec2(sin(f.x * 6.2832), sin(f.y * 6.2832)) * 0.35 * aa;
        vec3 gw = vec3(gq.x + gq.y, gq.x - gq.y, 0.0);
        vec3 gv = (viewMatrix * vec4(gw.x, gw.y, 0.0, 0.0)).xyz;
        normal = normalize(normal + gv * 0.6);
      }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = 0.16 + 0.1 * vnoise((vQP.xy + uOrig.xy) * 40.0);`);
    s.uniforms.uOrig = m.userData.uOrig;
  };
  m.userData.uOrig = { value: new THREE.Vector3() };
  m.customProgramCacheKey = () => 'quilted';
  return m;
}
// red vinyl with a soft sheen and stitched channels
function vinyl(channels = 0) {
  const m = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.035, 0.04), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.4, sheenRoughness: 0.4, sheenColor: new THREE.Color(1, 0.6, 0.6) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vVP; varying vec3 vAXv;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVP = position; vAXv = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));');
    s.fragmentShader = 'varying vec3 vVP; varying vec3 vAXv;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= 0.9 + 0.12 * fbm3(vVP * 30.0, 3);`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q = vVP * 220.0; float e = 0.1; float b0 = vnoise3(q); vec3 gb = vec3(vnoise3(q + vec3(e, 0, 0)) - b0, vnoise3(q + vec3(0, e, 0)) - b0, vnoise3(q + vec3(0, 0, e)) - b0) / e;
        normal = normalize(normal - 0.03 * (gb - dot(gb, normal) * normal));
        ${channels ? `float ch = sin(vVP.x / ${channels.toFixed(3)} * 6.2832); normal = normalize(normal + vAXv * 0.5 * ch * abs(ch));` : ''} }`);
  };
  m.customProgramCacheKey = () => 'vinyl' + channels;
  return m;
}
function checkerFloor() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vFW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'uniform vec3 uOrig; varying vec3 vFW;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 p = (vFW.xz + uOrig.xz) / 0.3048; vec2 c = floor(p), f = fract(p);
        float chk = mod(c.x + c.y, 2.0);
        vec3 col = chk > 0.5 ? vec3(0.78, 0.76, 0.7) : vec3(0.018, 0.018, 0.02);
        col *= 0.92 + 0.12 * fbm2(p * 3.0 + c * 7.0, 3);
        float gr = smoothstep(0.0, 0.012, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        col = mix(vec3(0.12, 0.11, 0.1), col, gr);
        diffuseColor.rgb = col; }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = 0.22 + 0.25 * fbm2((vFW.xz + uOrig.xz) * 3.0, 4);`);
    s.uniforms.uOrig = m.userData.uOrig;
  };
  m.userData.uOrig = { value: new THREE.Vector3() };
  m.customProgramCacheKey = () => 'checker';
  return m;
}
function tileWall() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.08 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vTW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = 'uniform vec3 uOrig; varying vec3 vTW;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 w = vTW + uOrig; vec2 p = vec2(w.x + w.z, w.y) / vec2(0.152, 0.076); p.x += mod(floor(p.y), 2.0) * 0.5;
        vec2 f = fract(p); float gr = smoothstep(0.0, 0.05, min(min(f.x, 1.0 - f.x) * 0.5, min(f.y, 1.0 - f.y)));
        vec3 col = mix(vec3(0.5, 0.5, 0.46), vec3(0.86, 0.84, 0.78) * (0.95 + 0.06 * h12(floor(p))), gr);
        if (w.y > 1.22 && w.y < 1.26) col = vec3(0.04, 0.3, 0.3);
        diffuseColor.rgb = col; }`);
    s.uniforms.uOrig = m.userData.uOrig;
  };
  m.userData.uOrig = { value: new THREE.Vector3() };
  m.customProgramCacheKey = () => 'tilewall';
  return m;
}
const paint = (r, g, b, rough = 0.85) => new THREE.MeshStandardMaterial({ color: lin(r, g, b), roughness: rough });

// the morning outside, painted once: sky, palms, the road, a parked car, and far off the launch tower and the rocket
function outsideTex() {
  return canvasTex(4096, 1024, (g, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H * 0.72);
    sky.addColorStop(0, '#8fb8dc'); sky.addColorStop(0.55, '#d9e4e6'); sky.addColorStop(1, '#ffe2b0');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // the sun's glow off to the right
    const sg = g.createRadialGradient(W * 0.86, H * 0.5, 10, W * 0.86, H * 0.5, H * 0.9);
    sg.addColorStop(0, 'rgba(255,240,200,1)'); sg.addColorStop(0.25, 'rgba(255,225,170,0.6)'); sg.addColorStop(1, 'rgba(255,220,170,0)');
    g.fillStyle = sg; g.fillRect(0, 0, W, H);
    // far scrub and the launch site on the horizon
    const hz = H * 0.70;
    g.fillStyle = '#8b9a86'; g.fillRect(0, hz, W, H * 0.04);
    g.fillStyle = '#6f7d68';
    for (let x = 0; x < W; x += 6) { const h = 6 + 10 * Math.abs(Math.sin(x * 0.013) * Math.sin(x * 0.0031)); g.fillRect(x, hz - h, 6, h); }
    // the tower and the rocket (tiny, pale in the haze)
    const tx = W * 0.32;
    g.fillStyle = '#9aa1a4'; g.fillRect(tx, hz - 150, 16, 150);
    for (let y = hz - 150; y < hz; y += 12) { g.fillRect(tx - 3, y, 22, 2); }
    g.fillStyle = '#dfe3e6'; g.beginPath(); g.moveTo(tx + 26, hz - 4); g.lineTo(tx + 26, hz - 150); g.quadraticCurveTo(tx + 34, hz - 182, tx + 42, hz - 150); g.lineTo(tx + 42, hz - 4); g.closePath(); g.fill();
    g.fillStyle = '#b9bfc3'; g.fillRect(tx + 26, hz - 70, 16, 3);
    // the road and the lot
    const rg = g.createLinearGradient(0, hz + H * 0.04, 0, H);
    rg.addColorStop(0, '#a6a29a'); rg.addColorStop(1, '#7b776f');
    g.fillStyle = rg; g.fillRect(0, hz + H * 0.04, W, H);
    g.fillStyle = '#e9e1c8'; for (let x = 0; x < W; x += 160) g.fillRect(x, hz + H * 0.1, 80, 5);
    // a parked car (rounded, cream and turquoise)
    const cx = W * 0.58, cy = H * 0.9;
    g.fillStyle = '#5fb8b0'; g.beginPath(); g.ellipse(cx, cy, 300, 60, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#efe6d0'; g.beginPath(); g.ellipse(cx - 20, cy - 52, 170, 50, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#9cc6d6'; g.fillRect(cx - 140, cy - 92, 230, 34);
    g.fillStyle = '#222'; g.beginPath(); g.arc(cx - 180, cy + 10, 42, 0, TAU); g.arc(cx + 180, cy + 10, 42, 0, TAU); g.fill();
    // palms
    const palm = (x, h, s) => {
      g.strokeStyle = '#5a4a36'; g.lineWidth = 14 * s; g.beginPath(); g.moveTo(x, hz + 40); g.quadraticCurveTo(x + 30 * s, hz - h * 0.5, x + 10 * s, hz - h); g.stroke();
      g.strokeStyle = '#3f5a33'; g.lineWidth = 10 * s;
      for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; g.beginPath(); g.moveTo(x + 10 * s, hz - h); g.quadraticCurveTo(x + 10 * s + Math.cos(a) * 90 * s, hz - h - 50 * s + Math.sin(a) * 20 * s, x + 10 * s + Math.cos(a) * 150 * s, hz - h + 40 * s + Math.abs(Math.sin(a)) * 40 * s); g.stroke(); }
    };
    palm(W * 0.08, 520, 1.3); palm(W * 0.2, 430, 1.0); palm(W * 0.46, 560, 1.4); palm(W * 0.74, 470, 1.1); palm(W * 0.95, 540, 1.3);
  });
}
// the menu board: white letters on black felt
function menuTex() {
  return canvasTex(2048, 900, (g, W, H) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#7a5a2a'; g.lineWidth = 26; g.strokeRect(13, 13, W - 26, H - 26);
    for (let y = 40; y < H; y += 18) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(30, y, W - 60, 6); }
    g.fillStyle = '#f2efe6'; g.textBaseline = 'middle';
    g.font = 'bold 96px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.fillText('B R E A K F A S T', W / 2, 110);
    g.font = 'bold 64px "DejaVu Sans Mono", monospace'; g.textAlign = 'left';
    const rows = [['STACK OF 3 PANCAKES', '85¢'], ['TWO EGGS ANY STYLE', '70¢'], ['BACON OR SAUSAGE', '45¢'], ['TOAST & JELLY', '20¢'], ['COFFEE  (BOTTOMLESS)', '10¢'], ['MOON PIE', '15¢']];
    rows.forEach(([a, b], k) => { const y = 230 + k * 96; g.fillText(a, 110, y); g.textAlign = 'right'; g.fillText(b, W - 110, y); g.textAlign = 'left'; g.fillStyle = 'rgba(242,239,230,0.35)'; g.fillText('.'.repeat(30), 110 + g.measureText(a).width + 20, y); g.fillStyle = '#f2efe6'; });
    g.fillStyle = '#ffcf3a'; g.font = 'bold 70px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.fillText('★  TODAY: LAUNCH DAY SPECIAL  ★', W / 2, H - 70);
  });
}

export function buildRoom() {
  const group = new THREE.Group();
  const uOrigins = [];
  const reg = (m) => { if (m.userData.uOrig) uOrigins.push(m.userData.uOrig); return m; };
  const { x0, x1, zBack, zWin, ceil } = ROOM;
  // floor
  const floor = sh(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, zWin - zBack), reg(checkerFloor())), false, true);
  floor.rotation.x = -Math.PI / 2; floor.position.set((x0 + x1) / 2, 0, (zBack + zWin) / 2); group.add(floor);
  // ceiling
  const ceilM = sh(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, zWin - zBack), paint(0.78, 0.76, 0.7, 0.9)), false, true);
  ceilM.rotation.x = Math.PI / 2; ceilM.position.set((x0 + x1) / 2, ceil, (zBack + zWin) / 2); group.add(ceilM);
  // the back wall: tiles to 1.25 m, aqua paint above
  const tiles = sh(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 1.3), reg(tileWall())), false, true);
  tiles.position.set((x0 + x1) / 2, 0.65, zBack); group.add(tiles);
  const upper = sh(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, ceil - 1.3), paint(0.36, 0.62, 0.6, 0.8)), false, true);
  upper.position.set((x0 + x1) / 2, 1.3 + (ceil - 1.3) / 2, zBack); group.add(upper);
  // the side walls (the door on the +x wall)
  const sideMat = paint(0.36, 0.62, 0.6, 0.8);
  const wl = sh(new THREE.Mesh(new THREE.PlaneGeometry(zWin - zBack, ceil), sideMat), false, true); wl.rotation.y = Math.PI / 2; wl.position.set(x0, ceil / 2, (zBack + zWin) / 2); group.add(wl);
  const wr = sh(new THREE.Mesh(new THREE.PlaneGeometry(zWin - zBack, ceil), sideMat), false, true); wr.rotation.y = -Math.PI / 2; wr.position.set(x1, ceil / 2, (zBack + zWin) / 2); group.add(wr);
  // the window wall: solid below the sill and above the heads, mullions between the windows
  const wallMat = paint(0.75, 0.73, 0.68, 0.8);
  const addBox = (w, h, d, x, y, z, mat, cast = true) => { const b = sh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), cast, true); b.position.set(x, y, z); group.add(b); return b; };
  // (the window wall and the blinds cast no shadow-map shadows: the sun's way in is the analytic mask, sunmask.js)
  addBox(x1 - x0, ROOM.sill, 0.2, (x0 + x1) / 2, ROOM.sill / 2, zWin + 0.1, wallMat, false);
  addBox(x1 - x0, ceil - ROOM.winTop, 0.2, (x0 + x1) / 2, (ceil + ROOM.winTop) / 2, zWin + 0.1, wallMat, false);
  const mullX = [x0, ...WINDOWS.flatMap(w => w), x1];
  const chrome = chromeMat(0.12);
  for (let k = 0; k < mullX.length; k += 2) { const a = mullX[k], b = mullX[k + 1]; if (b - a > 0.001) addBox(b - a, ROOM.winTop - ROOM.sill, 0.2, (a + b) / 2, (ROOM.sill + ROOM.winTop) / 2, zWin + 0.1, wallMat, false); }
  // window frames: chrome sills and heads
  for (const [a, b] of WINDOWS) {
    addBox(b - a, 0.03, 0.26, (a + b) / 2, ROOM.sill + 0.015, zWin + 0.06, chrome, false);
    addBox(b - a, 0.03, 0.22, (a + b) / 2, ROOM.winTop - 0.015, zWin + 0.08, chrome, false);
  }
  // venetian blinds: slats tilted a little, the low sun comes through in stripes
  const slatW = BLINDS.slatW, slatGap = BLINDS.pitch, tilt = BLINDS.tilt;
  const slatGeo = new THREE.BoxGeometry(1, 0.0012, slatW);
  const slatMat = new THREE.MeshStandardMaterial({ color: lin(0.9, 0.88, 0.82), roughness: 0.5, metalness: 0.1 });
  const nPer = Math.floor((ROOM.winTop - 0.08 - ROOM.sill) / slatGap);
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, nPer * WINDOWS.length);
  { const mm = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt); let i = 0;
    for (const [a, b] of WINDOWS) for (let k = 0; k < nPer; k++) { mm.compose(new THREE.Vector3((a + b) / 2, ROOM.winTop - 0.07 - k * slatGap, zWin - 0.05), q, new THREE.Vector3(b - a - 0.04, 1, 1)); slats.setMatrixAt(i++, mm); } }
  sh(slats, false, true); group.add(slats);
  // the headrail and the ladder tapes
  for (const [a, b] of WINDOWS) {
    addBox(b - a - 0.02, 0.04, 0.05, (a + b) / 2, ROOM.winTop - 0.04, zWin - 0.05, slatMat, false);
    for (const t of [0.12, 0.5, 0.88]) addBox(0.012, ROOM.winTop - ROOM.sill - 0.06, 0.003, a + (b - a) * t, (ROOM.winTop + ROOM.sill) / 2 - 0.03, zWin - 0.05 - slatW / 2, slatMat, false);
  }
  // outside: the bright morning (emissive), far enough to sit behind the blinds' depth of field
  const outMat = new THREE.MeshBasicMaterial({ map: outsideTex(), toneMapped: false });
  outMat.color.setScalar(3.2);
  const out = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), outMat); out.position.set(0.5, 1.6, zWin + 4.5); out.rotation.y = Math.PI; group.add(out);
  // ── the counter ──
  const R = (CTR.z1 - CTR.z0) / 2, zc = (CTR.z0 + CTR.z1) / 2;
  const outline = new THREE.Shape();
  outline.moveTo(CTR.x0 + R, CTR.z0); outline.lineTo(CTR.x1 - R, CTR.z0);
  outline.absarc(CTR.x1 - R, zc, R, -Math.PI / 2, Math.PI / 2, false);
  outline.lineTo(CTR.x0 + R, CTR.z1);
  outline.absarc(CTR.x0 + R, zc, R, Math.PI / 2, Math.PI * 1.5, false);
  const tubeHole = new THREE.Path(); tubeHole.absarc(D.TUBE.x / 100, D.TUBE.z / 100, (D.TUBE.rOut - 0.25) / 100, 0, TAU, true);
  outline.holes.push(tubeHole);
  // ExtrudeGeometry works in the shape's xy plane: x → x, y → (−z) after rotating; we flip so +y maps to +z
  const topGeo = new THREE.ExtrudeGeometry(outline, { depth: CTR.thick, bevelEnabled: false, curveSegments: 48 });
  topGeo.rotateX(Math.PI / 2); topGeo.translate(0, CTR.top, 0);
  // rotateX(+90°) maps shape y → z and extrudes towards −y: the top face at y = CTR.top
  const topMat = reg(counterTopMaterial());
  const top = sh(new THREE.Mesh(topGeo, topMat), true, true); group.add(top);
  // the chrome edge band around the outline (a thin ribbed skirt)
  {
    const pts = outline.getSpacedPoints(400);
    const pos = [], idx = [];
    const y0 = CTR.top - CTR.thick - 0.004, y1 = CTR.top + 0.002;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], pr = pts[(i - 1 + pts.length) % pts.length];
      const tx = q.x - pr.x, tz = q.y - pr.y, l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
      const ox = p.x + nx * 0.003, oz = p.y + nz * 0.003;
      pos.push(ox, y0, oz, ox, y1, oz);
    });
    for (let i = 0; i < pts.length; i++) { const a = i * 2, b = ((i + 1) % pts.length) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const band = sh(new THREE.Mesh(g, ribbedChrome(0.0045)), true, true); band.material.side = THREE.DoubleSide; group.add(band);
  }
  // the body: quilted steel front, a black kick, a chrome foot rail
  const bodyF = sh(new THREE.Mesh(new THREE.BoxGeometry(CTR.x1 - CTR.x0 - 0.3, CTR.top - CTR.thick - 0.12, 0.02), reg(quiltedSteel())), true, true);
  bodyF.position.set((CTR.x0 + CTR.x1) / 2 - 0.05, 0.12 + (CTR.top - CTR.thick - 0.12) / 2, CTR.z1 - 0.07); group.add(bodyF);
  addBox(CTR.x1 - CTR.x0 - 0.3, 0.12, 0.03, (CTR.x0 + CTR.x1) / 2 - 0.05, 0.06, CTR.z1 - 0.1, paint(0.02, 0.02, 0.02, 0.5));
  const rail = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, CTR.x1 - CTR.x0 - 0.4, 24), chromeMat(0.08)));
  rail.rotation.z = Math.PI / 2; rail.position.set((CTR.x0 + CTR.x1) / 2 - 0.05, 0.23, CTR.z1 + 0.05); group.add(rail);
  for (let x = CTR.x0 + 0.4; x < CTR.x1 - 0.3; x += 0.9) { const br = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 12), chromeMat(0.1))); br.rotation.x = Math.PI / 2; br.position.set(x, 0.23, CTR.z1 - 0.01); group.add(br); }
  addBox(CTR.x1 - CTR.x0 - 0.3, CTR.top - CTR.thick, 0.02, (CTR.x0 + CTR.x1) / 2 - 0.05, (CTR.top - CTR.thick) / 2, CTR.z0 + 0.06, paint(0.55, 0.55, 0.56, 0.4));
  // the stools: chrome pedestals, red vinyl seats with a chrome band
  const stoolX = []; for (let x = CTR.x0 + 0.45; x < CTR.x1 - 0.2; x += 0.62) stoolX.push(x);
  {
    const baseGeo = latheGeo(smoothProfile([[0.01, 0], [0.21, 0], [0.215, 0.012], [0.19, 0.03], [0.05, 0.07], [0.035, 0.12], [0.03, 0.62], [0.06, 0.66], [0.07, 0.7], [0.01, 0.7]], 40), 48);
    const cushGeo = latheGeo(smoothProfile([[0.01, 0], [0.17, 0], [0.19, 0.01], [0.195, 0.05], [0.185, 0.085], [0.15, 0.1], [0.01, 0.103]], 30), 48);
    const bandGeo = new THREE.CylinderGeometry(0.197, 0.197, 0.035, 48, 1, true);
    const bases = new THREE.InstancedMesh(baseGeo, chromeMat(0.1), stoolX.length);
    const cush = new THREE.InstancedMesh(cushGeo, vinyl(0), stoolX.length);
    const bands = new THREE.InstancedMesh(bandGeo, ribbedChrome(0.003), stoolX.length);
    const mm = new THREE.Matrix4();
    stoolX.forEach((x, i) => { mm.makeTranslation(x, 0, 0.64); bases.setMatrixAt(i, mm); mm.makeTranslation(x, 0.7, 0.64); cush.setMatrixAt(i, mm); mm.makeTranslation(x, 0.73, 0.64); bands.setMatrixAt(i, mm); });
    for (const m of [bases, cush, bands]) { sh(m); group.add(m); }
  }
  // booths along the windows, a table at each window
  {
    const vin = vinyl(0.06);
    const tableMat = reg(counterTopMaterial());
    for (const [a, b] of WINDOWS) {
      const cx = (a + b) / 2;
      for (const s of [-1, 1]) {
        const seat = sh(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.12, 0.78, 4, 0.04), vin)); seat.position.set(cx + s * 0.55, 0.45, zWin - 0.46); group.add(seat);
        const back = sh(new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.7, 0.78, 4, 0.05), vin)); back.position.set(cx + s * 0.78, 0.82, zWin - 0.46); group.add(back);
        addBox(0.5, 0.39, 0.7, cx + s * 0.55, 0.195, zWin - 0.46, paint(0.3, 0.03, 0.03, 0.6));
      }
      const tt = sh(new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.03, 0.74, 2, 0.01), tableMat)); tt.position.set(cx, 0.76, zWin - 0.46); group.add(tt);
      const te = sh(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.03, 0.76), ribbedChrome(0.004))); te.position.set(cx, 0.745, zWin - 0.46); group.add(te);
      const tp = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.74, 16), chromeMat(0.1))); tp.position.set(cx, 0.37, zWin - 0.46); group.add(tp);
      // a napkin box and a ketchup on each table
      const nb = sh(new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.1, 0.07, 3, 0.012), chromeMat(0.08))); nb.position.set(cx, 0.825, zWin - 0.2); group.add(nb);
    }
  }
  // ── the back bar: a stainless counter on the back wall ──
  addBox(x1 - x0 - 0.3, 0.92, 0.6, (x0 + x1) / 2 - 0.15, 0.46, zBack + 0.3, paint(0.6, 0.6, 0.62, 0.35));
  const bbTop = addBox(x1 - x0 - 0.3, 0.03, 0.62, (x0 + x1) / 2 - 0.15, 0.935, zBack + 0.31, chromeMat(0.18));
  // the pie case: a glass dome on a cake stand, a lattice cherry pie under it
  {
    const px = 0.35, pz = zBack + 0.32, py = 0.95;
    const stand = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [0.09, 0], [0.1, 0.01], [0.03, 0.03], [0.025, 0.09], [0.16, 0.1], [0.165, 0.112], [0.01, 0.112]], 40), 64), chromeMat(0.06)));
    stand.position.set(px, py, pz); group.add(stand);
    const crustMat = new THREE.MeshStandardMaterial({ color: lin(0.78, 0.52, 0.26), roughness: 0.7 });
    const pie = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [0.12, 0], [0.135, 0.02], [0.14, 0.04], [0.13, 0.045], [0.01, 0.04]], 30), 64), crustMat)); pie.position.set(px, py + 0.112, pz); group.add(pie);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(0.125, 48), new THREE.MeshPhysicalMaterial({ color: lin(0.42, 0.02, 0.04), roughness: 0.2, clearcoat: 1 })); fill.rotation.x = -Math.PI / 2; fill.position.set(px, py + 0.112 + 0.041, pz); group.add(fill);
    for (let k = -3; k <= 3; k++) for (const r of [0, 1]) { const st = sh(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.008, 0.018), crustMat)); st.position.set(px + (r ? 0 : k * 0.034), py + 0.112 + 0.047, pz + (r ? k * 0.034 : 0)); st.rotation.y = r ? 0 : Math.PI / 2; st.scale.x = Math.sqrt(Math.max(0.05, 1 - Math.pow(k * 0.034 / 0.125, 2))); group.add(st); }
    const dome = new THREE.Group();
    const dg = new THREE.SphereGeometry(0.17, 64, 32, 0, TAU, 0, Math.PI / 2);
    dg.scale(1, 1.25, 1);
    for (const side of [THREE.BackSide, THREE.FrontSide]) { const m = new THREE.Mesh(dg, glassMat({ base: 0.03, side, key: 'piedome' })); m.renderOrder = side === THREE.BackSide ? 1 : 2; dome.add(m); }
    const knob = sh(new THREE.Mesh(new THREE.SphereGeometry(0.018, 20, 14), chromeMat(0.05))); knob.position.y = 0.215; dome.add(knob);
    dome.position.set(px, py + 0.112, pz); group.add(dome);
  }
  // the coffee urn: a tall chrome cylinder with a spigot and a sight glass
  {
    const ux = -0.55, uz = zBack + 0.3, uy = 0.95;
    const urn = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [0.13, 0], [0.14, 0.02], [0.15, 0.08], [0.15, 0.45], [0.13, 0.5], [0.06, 0.53], [0.03, 0.56], [0.01, 0.56]], 50), 64), chromeMat(0.07)));
    urn.position.set(ux, uy, uz); group.add(urn);
    const legs = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 32), paint(0.05, 0.05, 0.05, 0.5))); legs.position.set(ux, uy + 0.0, uz); group.add(legs);
    const spig = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.08, 16), chromeMat(0.1))); spig.rotation.x = Math.PI / 2; spig.position.set(ux, uy + 0.1, uz + 0.17); group.add(spig);
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.3, 12), new THREE.MeshPhysicalMaterial({ color: lin(0.1, 0.05, 0.02), roughness: 0.05, clearcoat: 1 })); gauge.position.set(ux + 0.08, uy + 0.28, uz + 0.14); group.add(gauge);
    const handle = sh(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 12, 24, Math.PI), paint(0.03, 0.03, 0.03, 0.4))); handle.position.set(ux + 0.17, uy + 0.35, uz); handle.rotation.z = -Math.PI / 2; group.add(handle);
  }
  // a milkshake mixer (mint green, chrome cup) and a stack of white mugs
  {
    const mx = 1.2, mz = zBack + 0.3, my = 0.95;
    const mint = new THREE.MeshPhysicalMaterial({ color: lin(0.55, 0.8, 0.66), roughness: 0.25, clearcoat: 0.8 });
    const base = sh(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.05, 0.2, 3, 0.02), mint)); base.position.set(mx, my + 0.025, mz); group.add(base);
    const col = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.42, 24), mint)); col.position.set(mx, my + 0.26, mz - 0.07); group.add(col);
    const head = sh(new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.12, 0.2, 4, 0.04), mint)); head.position.set(mx, my + 0.5, mz - 0.02); group.add(head);
    const cup = sh(new THREE.Mesh(latheGeo([[0.01, 0], [0.035, 0], [0.05, 0.18], [0.047, 0.18], [0.032, 0.005], [0.01, 0.005]], 32), chromeMat(0.08))); cup.position.set(mx, my + 0.06, mz + 0.04); group.add(cup);
    const mugMat = new THREE.MeshPhysicalMaterial({ color: lin(0.88, 0.86, 0.82), roughness: 0.1, clearcoat: 1 });
    for (let k = 0; k < 4; k++) { const m = sh(new THREE.Mesh(latheGeo([[0.01, 0], [0.035, 0], [0.042, 0.085], [0.038, 0.085], [0.03, 0.008], [0.01, 0.008]], 32), mugMat)); m.position.set(1.55, 0.95 + k * 0.07, zBack + 0.28); m.rotation.y = k; group.add(m); }
  }
  // the menu board and the wall clock (7:01) over the back bar
  {
    const mb = sh(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.75), new THREE.MeshStandardMaterial({ map: menuTex(), roughness: 0.85 })), false, true);
    mb.position.set(-0.2, 1.78, zBack + 0.012); group.add(mb);
    const clockTex = canvasTex(512, 512, (g) => {
      g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(256, 256, 250, 0, TAU); g.fill();
      g.fillStyle = '#1a1a1a'; g.font = 'bold 54px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let k = 1; k <= 12; k++) { const a = k / 12 * TAU - Math.PI / 2; g.fillText(String(k), 256 + Math.cos(a) * 190, 256 + Math.sin(a) * 190); }
      const hand = (a, l, w) => { g.save(); g.translate(256, 256); g.rotate(a); g.fillRect(-w / 2, -l, w, l + 18); g.restore(); };
      hand((7 + 1 / 60) / 12 * TAU, 120, 16); hand(1 / 60 * TAU, 180, 10);
      g.fillStyle = '#b01818'; hand(14 / 60 * TAU, 200, 4);
    });
    const clock = sh(new THREE.Mesh(new THREE.CircleGeometry(0.17, 64), new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.5 })), false, true);
    clock.position.set(1.35, 2.15, zBack + 0.03); group.add(clock);
    const rim = sh(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.014, 12, 64), chromeMat(0.08))); rim.position.set(1.35, 2.15, zBack + 0.03); group.add(rim);
  }
  // the kitchen pass-through: an opening with a steel shelf, the order wheel, the heat lamps glowing
  {
    const px = -2.3;
    const frame = sh(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.35), chromeMat(0.2))); frame.position.set(px, 1.3, zBack + 0.1); group.add(frame);
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.55), new THREE.MeshStandardMaterial({ color: lin(0.08, 0.05, 0.03), roughness: 0.9 })); dark.position.set(px, 1.6, zBack + 0.005); group.add(dark);
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.32, 0.06).multiplyScalar(4), toneMapped: false });
    for (const dx of [-0.35, 0, 0.35]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24), lampMat); l.position.set(px + dx, 1.86, zBack + 0.12); group.add(l); }
    const wheel = sh(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.01, 8, 48), chromeMat(0.1))); wheel.rotation.x = Math.PI / 2; wheel.position.set(px, 1.95, zBack + 0.22); group.add(wheel);
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.1), new THREE.MeshStandardMaterial({ color: lin(0.95, 0.93, 0.85), roughness: 0.9, side: THREE.DoubleSide })); t.position.set(px + Math.cos(a) * 0.16, 1.89, zBack + 0.22 + Math.sin(a) * 0.16); t.rotation.y = -a + Math.PI / 2; group.add(t); }
  }
  // the neon: ORBIT DINER over the menu, a little rocket circling a planet
  const neon = neonSign(neonTex(2048, 512, (g, tube, text) => {
    text('ORBIT  DINER', 1180, 270, 'bold italic 190px "DejaVu Sans", sans-serif', 'rgba(255,60,140,1)', 14);
    tube('rgba(60,230,255,1)', 14, () => { g.beginPath(); g.ellipse(300, 260, 230, 80, -0.25, 0, TAU); });
    tube('rgba(255,200,60,1)', 14, () => { g.beginPath(); g.arc(300, 260, 70, 0, TAU); });
    tube('rgba(255,255,255,1)', 10, () => { g.beginPath(); g.moveTo(470, 150); g.lineTo(520, 130); g.lineTo(500, 180); g.closePath(); });
  }), 1.6, 0.4, 2.4);
  neon.position.set(-0.2, 2.5, zBack + 0.03); group.add(neon);
  // pendant lamps over the counter: milk-glass globes on chrome stems
  const pendants = [];
  {
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(2.2), toneMapped: false });
    for (const x of [-2.6, -1.3, 0.0, 1.3]) {
      const stem = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 8), chromeMat(0.1)), false, false); stem.position.set(x, ceil - 0.35, -0.05); group.add(stem);
      const cap = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.05, 24), chromeMat(0.1)), false, false); cap.position.set(x, ceil - 0.72, -0.05); group.add(cap);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 20), glowMat); globe.position.set(x, ceil - 0.85, -0.05); group.add(globe);
      pendants.push([x, ceil - 0.85, -0.05]);
    }
  }
  // the jukebox in the corner by the door: a glowing arch
  {
    const jx = 2.35, jz = 1.55;
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: lin(0.35, 0.12, 0.05), roughness: 0.3, clearcoat: 1 });
    const body = sh(new THREE.Mesh(new RoundedBoxGeometry(0.75, 1.25, 0.55, 4, 0.08), bodyMat)); body.position.set(jx, 0.625, jz); body.rotation.y = -Math.PI / 2 + 0.5; group.add(body);
    const archTex = neonTex(512, 512, (g, tube) => {
      tube('rgba(255,120,40,1)', 22, () => { g.beginPath(); g.arc(256, 300, 200, Math.PI, 0); g.lineTo(456, 500); g.moveTo(56, 500); g.lineTo(56, 300); });
      tube('rgba(80,200,255,1)', 16, () => { g.beginPath(); g.arc(256, 300, 160, Math.PI, 0); });
      tube('rgba(255,60,160,1)', 12, () => { g.beginPath(); g.arc(256, 300, 125, Math.PI, 0); });
    });
    const arch = neonSign(archTex, 0.72, 0.72, 2.6); arch.position.set(jx - Math.sin(-Math.PI / 2 + 0.5) * 0.29, 0.85, jz - Math.cos(-Math.PI / 2 + 0.5) * 0.29); arch.rotation.y = -Math.PI / 2 + 0.5; group.add(arch);
  }
  // a travel poster on the end wall, behind the gumball machine: the launch is today
  {
    const tex = canvasTex(700, 1000, (g, W, H) => {
      const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#f3a54a'); bg.addColorStop(0.7, '#f6dca6'); bg.addColorStop(1, '#f6dca6');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = '#f1e6c8'; g.beginPath(); g.arc(W * 0.62, H * 0.3, 190, 0, TAU); g.fill();
      g.strokeStyle = '#1d2a4a'; g.lineWidth = 10; g.stroke();
      g.fillStyle = 'rgba(160,150,130,0.45)'; for (const [x, y, r] of [[0.55, 0.25, 40], [0.7, 0.36, 28], [0.62, 0.18, 18], [0.5, 0.36, 22]]) { g.beginPath(); g.arc(W * x, H * y, r, 0, TAU); g.fill(); }
      // the rocket: a slim steel stick with a red band, climbing on a plume
      g.save(); g.translate(W * 0.3, H * 0.62); g.rotate(-0.35);
      g.fillStyle = '#1d2a4a'; g.fillRect(-26, -230, 52, 300); g.beginPath(); g.moveTo(-26, -230); g.quadraticCurveTo(0, -330, 26, -230); g.fill();
      g.fillStyle = '#c0282d'; g.fillRect(-26, -120, 52, 26);
      g.fillStyle = '#ffb347'; g.beginPath(); g.moveTo(-22, 70); g.quadraticCurveTo(0, 320, 22, 70); g.fill();
      g.restore();
      g.fillStyle = '#b8282d'; g.font = 'bold 86px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.fillText('NEXT STOP', W / 2, H * 0.83, W - 60);
      g.fillStyle = '#1d2a4a'; g.font = 'bold 92px "DejaVu Sans", sans-serif'; g.fillText('THE MOON', W / 2, H * 0.93, W - 60);
    });
    const poster = sh(new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.7), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })), false, true);
    poster.rotation.y = -Math.PI / 2; poster.position.set(x1 - 0.012, 1.72, -0.5); group.add(poster);
    const frameP = sh(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.74, 0.53), chromeMat(0.15)), false, true); frameP.position.set(x1 - 0.022, 1.72, -0.5); group.add(frameP);
  }
  // the door: a glass door in a chrome frame, the bright morning behind it
  {
    const dz = 1.3;
    addBox(0.06, 2.15, 0.06, x1 - 0.03, 1.075, dz - 0.48, chrome);
    addBox(0.06, 2.15, 0.06, x1 - 0.03, 1.075, dz + 0.48, chrome);
    addBox(0.06, 0.06, 1.0, x1 - 0.03, 2.15, dz, chrome);
    const outD = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.1), outMat); outD.rotation.y = -Math.PI / 2; outD.position.set(x1 - 0.005, 1.06, dz); group.add(outD);
  }
  return { group, uOrigins, pendants, slats, top, neon };
}
