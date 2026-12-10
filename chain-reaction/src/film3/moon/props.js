// Things on the Moon (site metres; see layout.js): golf balls (dimpled), the moon slates, the rock under the plank,
// the plank, a geologist's hammer, a falcon feather, the trigger plate on its springs, the swing stand with its
// sprung driver, the tee. Geometry and textures are generated here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lin } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { canvasTex } from '../diner/props.js';
import { rng } from '../util.js';

const TAU = Math.PI * 2;
const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

// ── a golf ball: 332 dimples (a Fibonacci sphere), as a bump map in the sphere's own equirectangular uv ──
let dimpleTex = null;
function dimples() {
  if (dimpleTex) return dimpleTex;
  const N = 332, ga = Math.PI * (3 - Math.sqrt(5));
  const P = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * ga; P[i * 3] = Math.cos(a) * r; P[i * 3 + 1] = y; P[i * 3 + 2] = Math.sin(a) * r; }
  const rho = 0.088, c2 = Math.cos(rho);
  dimpleTex = canvasTex(512, 256, (g, W, H) => {
    const img = g.createImageData(W, H);
    for (let j = 0; j < H; j++) {
      const th = (j + 0.5) / H * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i < W; i++) {
        const ph = (i + 0.5) / W * TAU;
        const dx = -Math.cos(ph) * st, dy = ct, dz = Math.sin(ph) * st;
        let best = -1;
        for (let k = 0; k < N; k++) { const d = dx * P[k * 3] + dy * P[k * 3 + 1] + dz * P[k * 3 + 2]; if (d > best) best = d; }
        let h = 1;
        if (best > c2) { const a = Math.acos(Math.min(1, best)) / rho; h = 1 - 0.85 * (1 - a * a); }
        const v = Math.round(h * 255), o = (j * W + i) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, false);
  return dimpleTex;
}
export function golfBall(r) {
  const m = new THREE.MeshPhysicalMaterial({ color: lin(0.9, 0.9, 0.88), roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.2, bumpMap: dimples(), bumpScale: 1.6 });
  return sh(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 32), m));
}

// ── moon rock: grey-brown, dusty, pitted (object-space noise) ──
export function rockMat({ tint = [0.2, 0.19, 0.18], key = 'moonrock', scale = 6.0, contrast = 1.0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: lin(tint[0], tint[1], tint[2]), roughness: 0.97, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vRk;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRk = position;');
    s.fragmentShader = 'varying vec3 vRk;\n' + NOISE_GLSL + s.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        float rk1 = fbm3(vRk * ${scale.toFixed(2)}, 4), rk2 = vnoise3(vRk * ${(scale * 7).toFixed(2)});
        diffuseColor.rgb *= 1.0 + ${contrast.toFixed(2)} * (0.5 * (rk1 - 0.56) + 0.14 * (rk2 - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.26, 0.245), smoothstep(0.62, 0.8, rk1) * 0.5);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          float e = 0.004;
          vec3 q = vRk * ${(scale * 5).toFixed(2)};
          float b0 = vnoise3(q), bx = vnoise3(q + vec3(e * ${(scale * 5).toFixed(2)}, 0.0, 0.0)), by = vnoise3(q + vec3(0.0, e * ${(scale * 5).toFixed(2)}, 0.0));
          vec3 gradv = vec3(bx - b0, by - b0, 0.0) / e * 0.0025;
          normal = normalize(normal - (viewMatrix * vec4(gradv, 0.0)).xyz);
        }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// a slate: a broken flagstone of moon rock standing on edge — a straight bottom, sides that lean and kink, chipped
// corners, a top broken off at a slant. Local frame as the toppler's: x across, y up, z forward (the way it falls);
// it occupies y ∈ [0, h], z ∈ [−t, 0]; the pivot (front-bottom edge) at the origin
export function slateGeo(h, t, w, seed) {
  const r = rng(seed * 7919 + 13);
  const J = (a) => (r() - 0.5) * 2 * a, mix = (a, b, u) => a + (b - a) * u;
  const hiR = r() < 0.5;                                     // which top corner is the high one
  const yR = hiR ? h : h * (0.66 + 0.18 * r()), yL = hiR ? h * (0.66 + 0.18 * r()) : h;
  const xR = w / 2 * (0.93 + J(0.05)), xL = -w / 2 * (0.93 + J(0.05));
  const cR = w * (0.05 + 0.08 * r()), cL = w * (0.05 + 0.08 * r());   // the chipped corners
  const tR = [xR - cR, yR], tL = [xL + cL, yL];
  const u1 = 0.3 + J(0.08), u2 = 0.66 + J(0.08);
  const pts = [
    [w / 2, 0],
    [w / 2 + J(0.035 * w), yR * (0.38 + 0.22 * r())],
    [xR, yR - cR * (0.6 + 0.5 * r())],
    tR,
    [mix(tR[0], tL[0], u1), mix(tR[1], tL[1], u1) - h * (0.01 + 0.05 * r())],
    [mix(tR[0], tL[0], u2), mix(tR[1], tL[1], u2) + h * J(0.035)],
    tL,
    [xL, yL - cL * (0.6 + 0.5 * r())],
    [-w / 2 + J(0.035 * w), yL * (0.38 + 0.22 * r())],
    [-w / 2, 0],
  ];
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, Math.max(0, y))));
  const bevT = t * 0.07, bevS = t * 0.06;
  const g = new THREE.ExtrudeGeometry(shape, { depth: t - 2 * bevT, bevelEnabled: true, bevelThickness: bevT, bevelSize: bevS, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, bevS, -t + bevT);
  // a slight warp (old cleavage) and an uneven skin, nothing at the bottom where it stands
  const p = g.attributes.position;
  const ph = [r() * 10, r() * 10, r() * 10], bend = J(0.12 * t);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.min(1, y / (0.1 * h));
    const d = (Math.sin(x * 37 / w + ph[0]) * Math.sin(y * 29 / h + ph[1]) * 0.5 + Math.sin(x * 17 / w + y * 23 / h + ph[2]) * 0.5) * 0.05 * t * k;
    const front = z > -t / 2;
    p.setXYZ(i, x, y, z + (front ? d : -d) * 0.6 + bend * (y / h) * (y / h));
  }
  g.computeBoundingBox();
  const ky = h / g.boundingBox.max.y;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * ky);
  g.computeVertexNormals();
  return g;
}

// the rock the plank rests on: a lump with a ridge across the plank (local x across, z along it), its faces falling
// away at 37° (the plank tilts 13° at most) so the plank only ever touches the crest, at hF exactly under the
// fulcrum; sunk a few centimetres into the ground
export function fulcrumRock(hF) {
  const g = new THREE.IcosahedronGeometry(1, 5);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.12 * Math.sin(v.x * 3.3 + v.z * 1.7) * Math.cos(v.y * 2.9) + 0.06 * Math.sin(v.x * 9 + v.y * 7) + 0.03 * Math.sin(v.z * 17 + v.x * 11);
    const x = v.x * n * 0.26, z = v.z * n * 0.2;
    let y = (v.y * n * 0.5 + 0.5) * (hF + 0.045) * 1.15 - 0.045;
    const roof = hF - 0.75 * (Math.sqrt(z * z + 0.012 * 0.012) - 0.012) - 0.35 * x * x
      - 0.004 * (Math.sin(x * 61 + z * 17) * 0.5 + 0.5) * Math.min(1, Math.abs(z) * 30);
    y = Math.min(y, roof);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return sh(new THREE.Mesh(g, rockMat({ tint: [0.4, 0.39, 0.37], key: 'moonrock-f', scale: 9 })));
}

// ── the plank: weathered pine (it came a long way) ──
export function plank(L, th, w) {
  const tex = canvasTex(1024, 128, (g, W, H) => {
    g.fillStyle = '#b08a5a'; g.fillRect(0, 0, W, H);
    const r = rng(41);
    for (let k = 0; k < 70; k++) {
      const y = r() * H, a = 0.05 + 0.18 * r();
      g.strokeStyle = `rgba(${90 + 40 * r() | 0},${60 + 25 * r() | 0},${30 + 15 * r() | 0},${a})`; g.lineWidth = 0.6 + 2.2 * r();
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x * 0.006 + k) * 6 + Math.sin(x * 0.021 + k * 3) * 2);
      g.stroke();
    }
    // two knots
    for (const [x, y] of [[300, 50], [760, 90]]) { const gr = g.createRadialGradient(x, y, 1, x, y, 14); gr.addColorStop(0, 'rgba(70,40,18,0.9)'); gr.addColorStop(1, 'rgba(70,40,18,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 22, 9, 0, 0, TAU); g.fill(); }
  });
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0 });
  const geo = new THREE.BoxGeometry(L, th, w, 1, 1, 1);
  geo.translate(0, th / 2, 0);
  return sh(new THREE.Mesh(geo, m));
}

// ── a geologist's hammer: hickory handle, forged head with a pick; origin near its balance point, handle along +y,
// head across x at the top, lying on its side (z up) when at rest ──
export function hammer() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: lin(0.62, 0.43, 0.24), roughness: 0.55 });
  const grip = new THREE.MeshStandardMaterial({ color: lin(0.08, 0.09, 0.12), roughness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: lin(0.62, 0.62, 0.64), metalness: 1.0, roughness: 0.32 });
  const L = 0.33;
  const handle = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0135, L, 18), wood)); handle.position.y = -0.03; g.add(handle);
  const gr = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0155, 0.12, 18), grip)); gr.position.y = -0.03 - L / 2 + 0.065; g.add(gr);
  const headY = -0.03 + L / 2 - 0.012;
  const head = sh(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.028), steel)); head.position.set(0.012, headY, 0); g.add(head);
  const face = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.035, 24), steel)); face.rotation.z = Math.PI / 2; face.position.set(0.062, headY, 0); g.add(face);
  // the pick: a tapered square spike
  const pick = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.014, 0.09, 4), steel)); pick.rotation.z = Math.PI / 2 + 0.12; pick.position.set(-0.068, headY - 0.004, 0); g.add(pick);
  return g;
}

// ── a falcon feather: a quill and a barred vane (cut out of a drawn texture); origin at its middle, quill along +y ──
export function feather() {
  const g = new THREE.Group();
  const L = 0.3;
  const tex = canvasTex(256, 1024, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    // the vane's outline: narrow at the base, widest at two thirds, round tip; the inner half wider
    const vane = (v) => { const s = Math.sin(Math.min(1, v * 1.12) * Math.PI * 0.92); return s; };
    for (let j = 0; j < H; j++) {
      const v = 1 - j / H;                                   // 0 at the base … 1 at the tip
      if (v < 0.08) continue;
      const wl = vane((v - 0.08) / 0.92) * W * 0.28, wr = vane((v - 0.08) / 0.92) * W * 0.44;
      const bar = 0.5 + 0.5 * Math.sin(v * 46);              // the falcon's bars
      const base = v < 0.25 ? 0.85 : 1;
      for (const [x0, x1, side] of [[W / 2 - wl, W / 2, -1], [W / 2, W / 2 + wr, 1]]) {
        const grd = c.createLinearGradient(x0, 0, x1, 0);
        const col = (k) => `rgba(${Math.round((120 + 120 * bar * k) * base)},${Math.round((100 + 112 * bar * k) * base)},${Math.round((78 + 104 * bar * k) * base)},1)`;
        grd.addColorStop(0, col(side < 0 ? 0.6 : 1)); grd.addColorStop(1, col(side < 0 ? 1 : 0.6));
        c.fillStyle = grd; c.fillRect(x0, j, x1 - x0, 1);
      }
    }
    // barbs: fine diagonal lines
    c.globalCompositeOperation = 'source-atop';
    c.strokeStyle = 'rgba(30,20,12,0.25)'; c.lineWidth = 1;
    for (let y = 0; y < H + 300; y += 5) { c.beginPath(); c.moveTo(W / 2, y); c.lineTo(0, y - 180); c.moveTo(W / 2, y); c.lineTo(W, y - 160); c.stroke(); }
    // a few splits in the vane
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = 2.2;
    for (const [y, s] of [[380, 1], [560, -1], [720, 1]]) { c.beginPath(); c.moveTo(W / 2 + s * 6, y); c.lineTo(W / 2 + s * W * 0.5, y - 150); c.stroke(); }
    c.globalCompositeOperation = 'source-over';
  });
  const vm = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  const vg = new THREE.PlaneGeometry(0.09, L, 8, 24);
  // a gentle curl across and along
  const p = vg.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -x * x * 4 + 0.02 * Math.sin((y / L + 0.5) * Math.PI)); }
  vg.computeVertexNormals();
  const vane = sh(new THREE.Mesh(vg, vm), true, true); vane.position.x = 0.006; g.add(vane);
  const quill = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0022, L * 1.02, 8), new THREE.MeshStandardMaterial({ color: lin(0.82, 0.78, 0.68), roughness: 0.5 })));
  quill.position.set(0, -0.005, 0.004); g.add(quill);
  return g;
}

// ── the trigger plate: a board on four coil springs on a base; the board sinks a few centimetres ──
export function triggerPlate(w, d) {
  const g = new THREE.Group();
  const alu = new THREE.MeshStandardMaterial({ color: lin(0.7, 0.7, 0.72), metalness: 1.0, roughness: 0.35 });
  const board = new THREE.Group(); g.add(board);
  const top = sh(new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), new THREE.MeshStandardMaterial({ color: lin(0.75, 0.2, 0.12), roughness: 0.55 })));
  board.add(top);
  // a target painted on it
  const tgt = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: lin(0.92, 0.9, 0.85), roughness: 0.5 }));
  tgt.position.y = 0.0072; board.add(tgt);
  const base = sh(new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.012, d + 0.03), alu)); base.position.y = -0.069; g.add(base);
  const springs = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const pts = []; for (let k = 0; k <= 120; k++) { const a = k / 120 * 7 * TAU; pts.push(new THREE.Vector3(Math.cos(a) * 0.012, k / 120, Math.sin(a) * 0.012)); }
    const sp = sh(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.0016, 6), alu));
    sp.position.set(sx * (w / 2 - 0.04), -0.063, sz * (d / 2 - 0.04)); g.add(sp); springs.push(sp);
  }
  return { group: g, board, springs, setDown(dy) { board.position.y = -dy; for (const s of springs) s.scale.y = 0.056 - dy; } };
}

// ── the swing stand: a post on three feet with an arm to the axle; a driver hangs from the axle, cocked back on a
// bungee and held by a latch whose pull-cord runs down to the plate. Local frame: the axle at the origin, the club
// swinging in the y–z plane (back: +z); the post stands off to −x ──
export function swingStand(L) {
  const g = new THREE.Group();
  const alu = new THREE.MeshStandardMaterial({ color: lin(0.74, 0.74, 0.76), metalness: 1.0, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: lin(0.06, 0.06, 0.065), roughness: 0.5, metalness: 0.4 });
  const postX = -0.26, H = L + 0.02;
  const post = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, H + 0.05, 16), alu)); post.position.set(postX, -H / 2 + 0.035, 0); g.add(post);
  const arm = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, -postX + 0.03, 12), alu)); arm.rotation.z = Math.PI / 2; arm.position.set(postX / 2 + 0.01, 0.035, 0); g.add(arm);
  const hub = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 20), dark)); hub.rotation.z = Math.PI / 2; hub.position.set(0.0, 0.0, 0); g.add(hub);
  const drop = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.04, 10), alu)); drop.position.set(0, 0.018, 0); g.add(drop);
  // three feet
  for (const a of [Math.PI / 2 + 0.25, Math.PI, 3 * Math.PI / 2 - 0.25]) {
    const fx = Math.cos(a) * 0.34, fz = Math.sin(a) * 0.34;
    const v = new THREE.Vector3(fx, -0.02, fz).sub(new THREE.Vector3(0, 0.22, 0));
    const leg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, v.length(), 10), alu));
    leg.position.set(postX + fx / 2, -H + 0.22 + v.y / 2, fz / 2);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
    g.add(leg);
    const pad = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.012, 16), dark)); pad.position.set(postX + fx, -H - 0.004 + 0.02, fz); g.add(pad);
  }
  // the latch: a small arm on the post's top that holds the club's grip back (it swings up when the cord pulls)
  // the latch: a pawl on a bracket off the arm, holding the shaft up from below at 12 cm from the axle; when the cord
  // pulls, it swings down and away
  const cock = 1.95, lr = 0.12;
  const latch = new THREE.Group(); latch.position.set(-0.045, -Math.cos(cock) * lr - 0.012, Math.sin(cock) * lr); g.add(latch);
  const latchArm = sh(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.018), dark)); latchArm.position.x = 0.03; latch.add(latchArm);
  const bracket = sh(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), alu)); bracket.position.set(-0.004, 0.025, 0); latch.add(bracket);
  // the club (pivot group at the axle): grip up by the axle, the shaft down, the head at L
  const club = new THREE.Group(); g.add(club);
  const shaft = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0068, L - 0.3, 14), new THREE.MeshStandardMaterial({ color: lin(0.8, 0.8, 0.82), metalness: 1.0, roughness: 0.18 })));
  shaft.position.y = -0.27 - (L - 0.3) / 2; club.add(shaft);
  const gripM = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0118, 0.0102, 0.27, 16), new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.055), roughness: 0.65 })));
  gripM.position.y = -0.145; club.add(gripM);
  const collar = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 12), dark)); collar.position.y = -0.01; club.add(collar);
  // the driver's head: a rounded pear, black crown, the face towards −z
  const hg = new THREE.SphereGeometry(1, 40, 24);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const sx = 0.062 * (1 + 0.18 * x) , sy = 0.022, sz = 0.048 * (1 - 0.25 * Math.max(0, -z));
    x *= sx; y *= sy; z *= sz;
    if (z < -0.03) z = -0.03 + (z + 0.03) * 0.25;               // a flat face
    hp.setXYZ(i, x, y + (y < 0 ? 0.004 : 0), z);
  }
  hg.computeVertexNormals();
  const head = sh(new THREE.Mesh(hg, new THREE.MeshPhysicalMaterial({ color: lin(0.03, 0.03, 0.035), roughness: 0.18, metalness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.06 })));
  head.position.set(0.03, -L - 0.005, 0.01); head.rotation.z = 0.05; club.add(head);
  const faceP = sh(new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.03), new THREE.MeshStandardMaterial({ color: lin(0.55, 0.55, 0.57), metalness: 1, roughness: 0.35, side: THREE.DoubleSide })));
  faceP.position.set(0.03, -L - 0.004, 0.01 - 0.0345 - 0.0006); faceP.rotation.y = Math.PI; club.add(faceP);
  // the bungee: from the shaft, 0.3 m down, to the front foot (rebuilt per frame)
  const cordMat = new THREE.MeshStandardMaterial({ color: lin(0.75, 0.12, 0.08), roughness: 0.6 });
  const cord = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 8), cordMat)); g.add(cord);
  const pull = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), new THREE.MeshStandardMaterial({ color: lin(0.85, 0.82, 0.7), roughness: 0.8 }))); g.add(pull);
  // the bungee's stake: in the ground ahead of the tee (−z), off to the post's side
  const anchor = new THREE.Vector3(-0.2, -H + 0.035, -0.5);
  const stake = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.08, 8), dark)); stake.position.copy(anchor).y -= 0.02; g.add(stake);
  const ringS = sh(new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 16), alu)); ringS.position.copy(anchor).y += 0.02; g.add(ringS);
  const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const seg = (m, a, b, r = 1) => { _d.subVectors(b, a); const l = _d.length(); m.position.copy(a).addScaledVector(_d, 0.5); m.scale.set(r, l, r); m.quaternion.setFromUnitVectors(_up, _d.normalize()); };
  return {
    group: g, club, latch, cord, pull, anchor,
    // angle: the club's angle from hanging (+: back towards +z); latchUp: 0 … 1; plateTo: the cord's lower end (local)
    pose(angle, latchUp, plateTo) {
      club.rotation.x = -angle;
      latch.rotation.z = -latchUp * 1.2;
      _a.set(0, -0.3 * Math.cos(angle), 0.3 * Math.sin(angle));
      const stretch = Math.max(0.55, Math.min(1.2, _a.distanceTo(anchor) / 1.0));
      seg(cord, _a, anchor, 1 / Math.sqrt(stretch));
      if (plateTo) { _a.set(latch.position.x + 0.05 * Math.cos(latchUp * 1.2), latch.position.y - 0.05 * Math.sin(latchUp * 1.2), latch.position.z); seg(pull, _a, plateTo); pull.visible = true; } else pull.visible = false;
    },
  };
}

// a wooden tee (its cup's top at 1.2 cm above the ground; origin on the ground)
export function golfTee() {
  const prof = [[0.0, -0.045], [0.0022, -0.04], [0.0026, 0.0], [0.0032, 0.006], [0.0075, 0.012], [0.0068, 0.0125]];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  return sh(new THREE.Mesh(new THREE.LatheGeometry(pts, 24), new THREE.MeshStandardMaterial({ color: lin(0.92, 0.85, 0.62), roughness: 0.6 })));
}
