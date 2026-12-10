// The alpine house (metres): plastered ground floor with the kitchen window (open casements), timber upper floor
// with a balcony and geraniums, a shingled gable roof. Plus the kitchen's room shell (floor, walls, ceiling).
import * as THREE from 'three';
import * as L from '../layout.js';
import { woodTextures, grainTextures } from '../../render/textures.js';
import { boxUV } from '../../render/materials.js';
import { NOISE_GLSL } from '../glsl.js';

const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// world-space procedural plaster / stone / shingles via onBeforeCompile
function procMat(base, kind, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.9, ...extra });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vON;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz + uOrigin; vON = normal;').replace('void main() {', 'uniform vec3 uOrigin;\nvoid main() {');
    sh.uniforms.uOrigin = m.userData.origin;
    sh.fragmentShader = 'varying vec3 vWP; varying vec3 vON;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', kind === 'plaster' ? /* glsl */`
        float pn = fbm2(vWP.xy * 3.0 + vWP.zz * 2.1, 4), pn2 = fbm2(vWP.xy * 0.4 + vWP.z * 0.7, 3);
        diffuseColor.rgb *= 0.86 + 0.16 * pn + 0.1 * pn2;
        // weathering: slightly darker near the ground
        diffuseColor.rgb *= mix(0.78, 1.0, smoothstep(0.0, 0.9, vWP.y + 0.3 * pn2));`
      : kind === 'stone' ? /* glsl */`
        vec2 sp = vec2(vWP.x + vWP.z, vWP.y) * vec2(2.2, 3.4);
        vec2 sc = floor(sp + vec2(0.5 * floor(sp.y), 0.0)); vec2 sf = fract(sp + vec2(0.5 * floor(sp.y), 0.0));
        float mortar = 1.0 - smoothstep(0.02, 0.07, min(min(sf.x, 1.0 - sf.x), min(sf.y, 1.0 - sf.y)));
        diffuseColor.rgb *= (0.7 + 0.5 * h12(sc)) * (0.8 + 0.3 * fbm2(vWP.xy * 9.0, 3));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.15, 0.13), mortar * 0.8);`
      : kind === 'shingle' ? /* glsl */`
        vec2 q = vec2(vWP.x * 5.2, uv2y(vWP) * 6.5);
        float row = floor(q.y); float off = h12(vec2(row, 3.0)) * 0.5;
        vec2 cell = vec2(floor(q.x + off + row * 0.5), row); vec2 f = vec2(fract(q.x + off + row * 0.5), fract(q.y));
        float tone = 0.65 + 0.5 * h12(cell);
        float gap = smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x);
        float edge = smoothstep(0.0, 0.18, f.y);
        diffuseColor.rgb *= tone * mix(0.45, 1.0, gap) * mix(0.55, 1.0, edge) * (0.8 + 0.35 * fbm2(vWP.xz * 14.0, 3));`
      : '')
      .replace('void main() {', kind === 'shingle' ? 'uniform vec3 uRoofN;\nfloat uv2y(vec3 p){ return dot(p, uRoofN); }\nvoid main() {' : 'void main() {');
    if (kind === 'shingle') sh.uniforms.uRoofN = m.userData.roofN;
  };
  m.userData.origin = { value: new THREE.Vector3() };
  m.userData.roofN = { value: new THREE.Vector3(0, 1, 0) };
  m.customProgramCacheKey = () => 'proc-' + kind;
  return m;
}

function box(w, h, d, mat, x, y, z, uv = 1) {
  const g = boxUV(new THREE.BoxGeometry(w, h, d), uv);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}

export function buildHouse() {
  const H = L.HOUSE, WIN = L.WINDOW;
  const g = new THREE.Group(); g.name = 'house';
  const origins = [];
  const plaster = procMat(lin(0.80, 0.76, 0.68), 'plaster'); origins.push(plaster.userData.origin);
  const plasterIn = procMat(lin(0.86, 0.80, 0.70), 'plaster'); origins.push(plasterIn.userData.origin);
  const stone = procMat(lin(0.55, 0.52, 0.48), 'stone'); origins.push(stone.userData.origin);
  const shingleF = procMat(lin(0.36, 0.26, 0.20), 'shingle', { roughness: 0.85 }); origins.push(shingleF.userData.origin);
  const shingleB = procMat(lin(0.36, 0.26, 0.20), 'shingle', { roughness: 0.85 }); origins.push(shingleB.userData.origin);
  const larch = woodTextures({ w: 1024, h: 1024, seed: 41, planks: 6, light: [0.62, 0.40, 0.22], dark: [0.34, 0.19, 0.09], ringFreq: 22, knots: 2, rough: [0.55, 0.75], ringAmp: 0.45 });
  for (const t of Object.values(larch)) t.repeat.set(1, 1);
  const cladding = new THREE.MeshStandardMaterial({ map: larch.map, roughnessMap: larch.roughnessMap, normalMap: larch.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, color: lin(0.9, 0.85, 0.8) });
  const trim = new THREE.MeshStandardMaterial({ color: lin(0.93, 0.92, 0.88), roughness: 0.45 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: lin(0.20, 0.36, 0.24), roughness: 0.55 });
  const darkWood = new THREE.MeshStandardMaterial({ map: larch.map, color: lin(0.55, 0.45, 0.38), roughness: 0.7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.07, envMapIntensity: 0.55, depthWrite: false });
  const wallT = H.wallT, x0 = H.x0, x1 = H.x1, zb = -H.depth;
  const floorY = 2.95;
  // ── plinth ──
  g.add(box(x1 - x0 + 0.1, H.plinth + 0.2, 0.08, stone, 0, (H.plinth - 0.2) / 2, 0.04, 1));
  // ── ground floor walls (front with openings) ──
  const front = (xa, xb, ya, yb) => g.add(box(xb - xa, yb - ya, wallT, plaster, (xa + xb) / 2, (ya + yb) / 2, -wallT / 2, 0.5));
  const door = { x0: -3.95, x1: -2.95, y1: 2.35 }, win2 = { x0: 2.35, x1: 3.55, y0: WIN.y0, y1: WIN.y1 };
  front(x0, door.x0, H.plinth, floorY);
  front(door.x0, door.x1, door.y1, floorY);
  front(door.x1, WIN.x0, H.plinth, floorY);
  front(WIN.x0, WIN.x1, H.plinth, WIN.y0);
  front(WIN.x0, WIN.x1, WIN.y1, floorY);
  front(WIN.x1, win2.x0, H.plinth, floorY);
  front(win2.x0, win2.x1, H.plinth, win2.y0);
  front(win2.x0, win2.x1, win2.y1, floorY);
  front(win2.x1, x1, H.plinth, floorY);
  // side and back walls (ground floor plaster, upper floor cladding)
  g.add(box(wallT, floorY - H.plinth, -zb, plaster, x0 + wallT / 2, (floorY + H.plinth) / 2, zb / 2, 0.5));
  g.add(box(wallT, floorY - H.plinth, -zb, plaster, x1 - wallT / 2, (floorY + H.plinth) / 2, zb / 2, 0.5));
  g.add(box(x1 - x0, floorY - H.plinth, wallT, plaster, 0, (floorY + H.plinth) / 2, zb + wallT / 2, 0.5));
  // timber upper floor
  const up0 = floorY, up1 = H.eaves;
  const clad = (w, h, d, x, y, z) => g.add(box(w, h, d, cladding, x, y, z, 0.35));
  clad(x1 - x0 + 0.06, up1 - up0, 0.12, 0, (up0 + up1) / 2, 0.0);
  clad(0.12, up1 - up0, -zb, x0, (up0 + up1) / 2, zb / 2);
  clad(0.12, up1 - up0, -zb, x1, (up0 + up1) / 2, zb / 2);
  clad(x1 - x0, up1 - up0, 0.12, 0, (up0 + up1) / 2, zb);
  // gable triangles
  const ridgeY = H.ridge, zr = zb / 2;
  const gable = new THREE.Shape([new THREE.Vector2(zb, 0), new THREE.Vector2(0, 0), new THREE.Vector2(zr, ridgeY - up1)]);
  for (const xg of [x0, x1]) {
    const gg = new THREE.ExtrudeGeometry(gable, { depth: 0.12, bevelEnabled: false });
    gg.rotateY(-Math.PI / 2); boxUV(gg, 0.35);
    const m = new THREE.Mesh(gg, cladding); m.position.set(xg + (xg < 0 ? 0.06 : 0.06), up1, 0); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  // ── roof: two slabs + fascia ──
  const over = 1.05, pitch = Math.atan2(ridgeY - up1, -zr);
  const slopeL = Math.hypot(ridgeY - up1, -zr) + over;
  for (const side of [1, -1]) {
    const mat = side > 0 ? shingleF : shingleB;
    const rg = new THREE.BoxGeometry(x1 - x0 + 2 * over, 0.22, slopeL);
    rg.translate(0, 0.11, -slopeL / 2 + over);
    const m = new THREE.Mesh(rg, mat);
    m.position.set(0, up1 + 0.02, side > 0 ? 0 : zb);
    m.rotation.set(side > 0 ? -pitch : pitch, side > 0 ? 0 : Math.PI, 0);
    m.castShadow = m.receiveShadow = true; g.add(m);
    // shingle rows follow the slope: direction along the slope (downhill) in world space
    const n = new THREE.Vector3(0, Math.sin(pitch), side > 0 ? Math.cos(pitch) : -Math.cos(pitch));
    mat.userData.roofN.value.copy(n);
    const fas = box(x1 - x0 + 2 * over, 0.28, 0.06, darkWood, 0, 0, 0, 0.3);
    fas.position.set(0, up1 + 0.02 - over * Math.sin(pitch) + 0.02, side > 0 ? over * Math.cos(pitch) : zb - over * Math.cos(pitch));
    g.add(fas);
  }
  // ── balcony ──
  const bal = new THREE.Group();
  const bz = 1.15, by = floorY;
  bal.add(box(x1 - x0 - 1.4, 0.16, bz, darkWood, 0, by - 0.08, bz / 2, 0.3));
  bal.add(box(x1 - x0 - 1.4, 0.08, 0.08, darkWood, 0, by + 1.0, bz - 0.04, 0.3));
  for (let x = x0 + 0.75; x <= x1 - 0.75; x += 0.16) {
    const slat = box(0.11, 0.86, 0.025, darkWood, x, by + 0.52, bz - 0.04, 0.3);
    bal.add(slat);
  }
  for (const x of [x0 + 0.7, x1 - 0.7]) for (const z of [0.15, bz - 0.04]) bal.add(box(0.1, 1.05, 0.1, darkWood, x, by + 0.45, z, 0.3));
  // geraniums along the balcony rail
  const leaf = new THREE.MeshStandardMaterial({ color: lin(0.17, 0.33, 0.12), roughness: 0.7 });
  const bloom = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.10, 0.12), roughness: 0.6 });
  const boxBal = box(x1 - x0 - 1.6, 0.2, 0.22, darkWood, 0, by + 1.13, bz + 0.07, 0.3); bal.add(boxBal);
  const sphere = new THREE.IcosahedronGeometry(1, 1);
  const nL = 260, nB = 340;
  const iL = new THREE.InstancedMesh(sphere, leaf, nL), iB = new THREE.InstancedMesh(sphere, bloom, nB);
  const mm = new THREE.Matrix4(); let sd = 3;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let i = 0; i < nL; i++) { mm.compose(new THREE.Vector3(x0 + 0.85 + rnd() * (x1 - x0 - 1.7), by + 1.27 + rnd() * 0.08, bz + 0.07 + (rnd() - 0.5) * 0.25), new THREE.Quaternion(), new THREE.Vector3(0.09, 0.05, 0.09).multiplyScalar(0.7 + rnd() * 0.6)); iL.setMatrixAt(i, mm); }
  for (let i = 0; i < nB; i++) { mm.compose(new THREE.Vector3(x0 + 0.85 + rnd() * (x1 - x0 - 1.7), by + 1.33 + rnd() * 0.16, bz + 0.07 + (rnd() - 0.5) * 0.3), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1).multiplyScalar(0.03 + rnd() * 0.03)); iB.setMatrixAt(i, mm); }
  iL.castShadow = iB.castShadow = true; bal.add(iL, iB);
  g.add(bal);
  // ── windows ──
  function windowUnit(xa, xb, ya, yb, { open = false, z = 0, shutters = true } = {}) {
    const u = new THREE.Group();
    const fw = 0.07, cx = (xa + xb) / 2, w = xb - xa, hh = yb - ya;
    // reveal lining
    u.add(box(w, 0.02, wallT, trim, cx, ya - 0.01, z - wallT / 2, 1), box(w, 0.02, wallT, trim, cx, yb + 0.01, z - wallT / 2, 1));
    // outer sill (stone)
    u.add(box(w + 0.12, 0.05, 0.1, stone, cx, ya - 0.025, z + 0.03, 1));
    // frame
    u.add(box(w, fw, 0.07, trim, cx, ya + fw / 2, z - 0.06, 1), box(w, fw, 0.07, trim, cx, yb - fw / 2, z - 0.06, 1));
    u.add(box(fw, hh, 0.07, trim, xa + fw / 2, (ya + yb) / 2, z - 0.06, 1), box(fw, hh, 0.07, trim, xb - fw / 2, (ya + yb) / 2, z - 0.06, 1));
    const sashes = [];
    for (const side of [0, 1]) {
      const sw = w / 2 - fw * 0.5, sx = side ? xb - fw : xa + fw;
      const sash = new THREE.Group();
      const sg = new THREE.Group();
      const dir = side ? -1 : 1;
      sg.add(box(sw, 0.05, 0.05, trim, dir * sw / 2, ya + fw + 0.025, 0, 1), box(sw, 0.05, 0.05, trim, dir * sw / 2, yb - fw - 0.025, 0, 1));
      sg.add(box(0.05, hh - 2 * fw, 0.05, trim, dir * 0.025, (ya + yb) / 2, 0, 1), box(0.05, hh - 2 * fw, 0.05, trim, dir * (sw - 0.025), (ya + yb) / 2, 0, 1));
      sg.add(box(sw, 0.035, 0.04, trim, dir * sw / 2, (ya + yb) / 2 + 0.08, 0, 1));
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.08, hh - 2 * fw - 0.08), glass); gl.position.set(dir * sw / 2, (ya + yb) / 2, 0); gl.castShadow = false;
      sg.add(gl);
      sash.add(sg); sash.position.set(sx, 0, z - 0.02);
      sash.rotation.y = open ? dir * -1.25 : 0;
      u.add(sash); sashes.push(sash);
      if (shutters) {
        const sh = new THREE.Group();
        const spw = w / 2 + 0.04;
        for (let k = 0; k < 6; k++) sh.add(box(spw, (hh + 0.1) / 6 - 0.02, 0.03, shutterMat, -dir * spw / 2, ya - 0.05 + (k + 0.5) * (hh + 0.1) / 6, 0, 1));
        sh.add(box(0.06, hh + 0.1, 0.035, shutterMat, -dir * 0.03, (ya + yb) / 2, 0.01, 1), box(0.06, hh + 0.1, 0.035, shutterMat, -dir * (spw - 0.03), (ya + yb) / 2, 0.01, 1));
        sh.position.set(side ? xb + 0.02 : xa - 0.02, 0, z + 0.03);
        sh.rotation.y = 0;
        // folded back against the wall
        sh.position.x = side ? xb + 0.03 : xa - 0.03;
        u.add(sh);
      }
    }
    return { group: u, sashes };
  }
  const kw = windowUnit(WIN.x0, WIN.x1, WIN.y0, WIN.y1, { open: true });
  g.add(kw.group);
  g.add(windowUnit(win2.x0, win2.x1, win2.y0, win2.y1).group);
  for (const xc of [-3.0, 0.0, 3.0]) g.add(windowUnit(xc - 0.5, xc + 0.5, floorY + 0.55, floorY + 1.95, { z: 0.06 }).group);
  // front door
  const doorM = box(door.x1 - door.x0 - 0.04, door.y1 - H.plinth, 0.06, darkWood, (door.x0 + door.x1) / 2, (door.y1 + H.plinth) / 2, -0.12, 0.3);
  g.add(doorM);
  g.add(box(1.4, 0.16, 0.5, stone, (door.x0 + door.x1) / 2, 0.08, 0.25, 1));

  // ── the kitchen room shell (inside the front wall) ──
  const room = new THREE.Group(); room.name = 'kitchenRoom';
  const R = { x0: -3.0, x1: 3.0, z0: -4.6, z1: -wallT, y0: H.plinth, y1: 2.78 };
  const oak = woodTextures({ w: 1024, h: 1024, seed: 52, planks: 8, light: [0.70, 0.52, 0.34], dark: [0.42, 0.27, 0.15], ringFreq: 24, knots: 1, rough: [0.4, 0.6] });
  for (const t of Object.values(oak)) t.repeat.set(1, 1);
  const floorMat = new THREE.MeshStandardMaterial({ map: oak.map, roughnessMap: oak.roughnessMap, normalMap: oak.normalMap, roughness: 1, color: lin(0.85, 0.8, 0.75) });
  room.add(box(R.x1 - R.x0, 0.04, R.z1 - R.z0, floorMat, 0, R.y0 - 0.02, (R.z0 + R.z1) / 2, 0.45));
  room.add(box(R.x1 - R.x0, 0.04, R.z1 - R.z0, plasterIn, 0, R.y1 + 0.02, (R.z0 + R.z1) / 2, 1));
  room.add(box(0.05, R.y1 - R.y0, R.z1 - R.z0, plasterIn, R.x0, (R.y0 + R.y1) / 2, (R.z0 + R.z1) / 2, 1));
  room.add(box(0.05, R.y1 - R.y0, R.z1 - R.z0, plasterIn, R.x1, (R.y0 + R.y1) / 2, (R.z0 + R.z1) / 2, 1));
  room.add(box(R.x1 - R.x0, R.y1 - R.y0, 0.05, plasterIn, 0, (R.y0 + R.y1) / 2, R.z0, 1));
  // ceiling beams
  for (let x = R.x0 + 0.6; x < R.x1; x += 1.2) room.add(box(0.14, 0.18, R.z1 - R.z0, darkWood, x, R.y1 - 0.09, (R.z0 + R.z1) / 2, 0.3));
  g.add(room);
  return { group: g, room, kitchenWindow: kw, origins, R };
}
