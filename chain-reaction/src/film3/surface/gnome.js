// A glazed ceramic garden gnome (~42 cm): a painted base, black boots, a blue smock with a belt and a brass buckle,
// arms folded over the belly, a curly white beard and moustache, a round nose, rosy cheeks, and a tall red hat whose
// tip flops forward. The hat's surface is also exposed as samples (hatSamples) so that the timeline can put the red
// ball's BONK exactly on it, with the bounce obeying the hat's normal there.
// Model frame: origin at the centre of the base on the ground, y up, +z = the gnome's front.
import * as THREE from 'three';
import { lin, latheGeo, smoothProfile } from '../../film2/surface/props.js';

const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// ── the hat: a tapered tube along a quadratic Bézier spine in the y–z plane ──
export const HAT = { p0: [0, 0.274, 0.002], p1: [0, 0.392, -0.024], p2: [0, 0.418, 0.086], r0: 0.055 };
const bez = (s, k) => (1 - s) * (1 - s) * HAT.p0[k] + 2 * (1 - s) * s * HAT.p1[k] + s * s * HAT.p2[k];
const spine = (s) => [bez(s, 0), bez(s, 1), bez(s, 2)];
export const hatRadius = (s) => HAT.r0 * Math.pow(Math.max(0, 1 - s), 0.8) * (1 + 0.05 * Math.sin(s * 7.0)) + 0.003 * s;
// a point of the hat's surface: s along the spine, phi around it (phi = 0: the gnome's left, +x)
export function hatPoint(s, phi) {
  const e = 1e-4, a = spine(Math.max(0, s - e)), b = spine(Math.min(1, s + e));
  let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz); ty /= tl; tz /= tl;
  const N = [0, tz, -ty];                         // in the spine's plane, perpendicular to it (towards the back at the base)
  const c = spine(s), r = hatRadius(s), cp = Math.cos(phi), sp = Math.sin(phi);
  return [c[0] + r * cp, c[1] + r * sp * N[1], c[2] + r * sp * N[2]];
}
export function hatNormal(s, phi) {
  const e = 1e-3;
  const ps0 = hatPoint(Math.max(0, s - e), phi), ps1 = hatPoint(Math.min(1, s + e), phi);
  const pf0 = hatPoint(s, phi - e), pf1 = hatPoint(s, phi + e);
  const ds = [ps1[0] - ps0[0], ps1[1] - ps0[1], ps1[2] - ps0[2]], df = [pf1[0] - pf0[0], pf1[1] - pf0[1], pf1[2] - pf0[2]];
  let n = [df[1] * ds[2] - df[2] * ds[1], df[2] * ds[0] - df[0] * ds[2], df[0] * ds[1] - df[1] * ds[0]];
  // outward: away from the spine
  const c = spine(s), p = hatPoint(s, phi);
  if ((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2] < 0) n = n.map(x => -x);
  const l = Math.hypot(...n) || 1; return n.map(x => x / l);
}
// samples of the hat's surface with their normals (model frame), for the timeline's contact search
export function hatSamples(ns = 60, nf = 72) {
  const out = [];
  for (let i = 2; i < ns - 1; i++) for (let j = 0; j < nf; j++) { const s = i / ns, phi = j / nf * Math.PI * 2; out.push({ s, phi, p: hatPoint(s, phi), n: hatNormal(s, phi) }); }
  return out;
}
function hatGeometry(rings = 64, seg = 48) {
  const pos = [], idx = [];
  for (let i = 0; i <= rings; i++) { const s = i / rings * 0.995; for (let j = 0; j <= seg; j++) pos.push(...hatPoint(s, j / seg * Math.PI * 2)); }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  // the tip: a point
  const tip = pos.length / 3; pos.push(...spine(1));
  for (let j = 0; j < seg; j++) { const a = rings * (seg + 1) + j; idx.push(a, a + 1, tip); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  // make the winding outward-facing for the renderer: check one triangle against the analytic normal
  const p = g.attributes.position, n = g.attributes.normal;
  const k = 10 * (seg + 1) + 5, an = hatNormal(10 / rings * 0.995, 5 / seg * Math.PI * 2);
  if (n.getX(k) * an[0] + n.getY(k) * an[1] + n.getZ(k) * an[2] < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

// an ellipsoid with lumpy curls (the beard, the moustache)
function curly(sx, sy, sz, amp, fu, fv, taper = 0, seg = 48) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const th = Math.atan2(x, z);
    const curl = 1 + amp * (0.55 * Math.sin(th * fu + y * 3.0) * Math.sin(y * fv) + 0.45 * Math.sin(th * fu * 1.7 + 1.3) * Math.cos(y * fv * 1.4 + 0.7));
    const t = y < 0 ? 1 + taper * y : 1;          // narrower towards the bottom
    x *= curl * t; z *= curl * (0.6 + 0.4 * t); y *= curl;
    p.setXYZ(i, x * sx, y * sy, z * sz);
  }
  g.computeVertexNormals();
  return g;
}
// a capsule between two points (an arm)
function limb(a, b, r, mat) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  const m = sh(new THREE.Mesh(new THREE.CapsuleGeometry(r, L, 6, 20), mat));
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function buildGnome() {
  const glaze = (c, r = 0.42, cc = 0.85) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: cc, clearcoatRoughness: 0.12 });
  const M = {
    base: glaze(lin(0.22, 0.38, 0.14), 0.6, 0.6), boot: glaze(lin(0.035, 0.03, 0.03), 0.3), smock: glaze(lin(0.10, 0.26, 0.66)),
    belt: glaze(lin(0.25, 0.12, 0.05), 0.5), brass: new THREE.MeshStandardMaterial({ color: lin(0.88, 0.68, 0.30), metalness: 1, roughness: 0.28 }),
    skin: glaze(lin(0.96, 0.74, 0.60), 0.45, 0.7), cheek: glaze(lin(0.95, 0.50, 0.45), 0.45, 0.7), nose: glaze(lin(0.93, 0.52, 0.44), 0.4, 0.8),
    beard: glaze(lin(0.95, 0.94, 0.90), 0.55, 0.55), eye: glaze(lin(0.015, 0.015, 0.02), 0.15, 1.0), hat: glaze(lin(0.80, 0.045, 0.035), 0.38, 0.9),
  };
  const model = new THREE.Group();
  // painted base: an irregular round slab
  const baseG = latheGeo(smoothProfile([[0.001, 0], [0.098, 0], [0.104, 0.010], [0.100, 0.024], [0.07, 0.030], [0.001, 0.031]], 24), 48);
  { const p = baseG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x); const k = 1 + 0.05 * Math.sin(a * 3 + 0.4) + 0.03 * Math.sin(a * 7 + 1.1); p.setX(i, x * k); p.setZ(i, z * k); } baseG.computeVertexNormals(); }
  model.add(sh(new THREE.Mesh(baseG, M.base)));
  // boots, poking out under the hem
  for (const x of [-0.036, 0.036]) { const b = sh(new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), M.boot)); b.scale.set(0.029, 0.021, 0.046); b.position.set(x, 0.038, 0.050); b.rotation.y = x * 4; model.add(b); }
  // the smock: a bell, a little fuller in front (the belly)
  const smockG = latheGeo(smoothProfile([[0.001, 0.030], [0.084, 0.030], [0.089, 0.040], [0.083, 0.072], [0.077, 0.105], [0.073, 0.140], [0.066, 0.175], [0.053, 0.203], [0.032, 0.222], [0.001, 0.228]], 48), 64);
  { const p = smockG.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 0) p.setZ(i, z * (1.0 + 0.10 * Math.sin(Math.min(1, Math.max(0, (p.getY(i) - 0.05) / 0.15)) * Math.PI))); } smockG.computeVertexNormals(); }
  model.add(sh(new THREE.Mesh(smockG, M.smock)));
  // belt and buckle
  const belt = sh(new THREE.Mesh(new THREE.TorusGeometry(0.0775, 0.0085, 10, 64), M.belt)); belt.rotation.x = Math.PI / 2; belt.position.y = 0.106; belt.scale.set(1, 1.09, 1); model.add(belt);
  const buckle = sh(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0032, 8, 4), M.brass)); buckle.rotation.z = Math.PI / 4; buckle.scale.set(1.25, 1, 1); buckle.position.set(0, 0.106, 0.0855); model.add(buckle);
  // arms folded over the belly, hands together under the beard
  for (const s of [-1, 1]) {
    model.add(limb([s * 0.058, 0.192, -0.004], [s * 0.074, 0.142, 0.030], 0.0165, M.smock));
    model.add(limb([s * 0.074, 0.142, 0.030], [s * 0.030, 0.126, 0.084], 0.015, M.smock));
    const h = sh(new THREE.Mesh(new THREE.SphereGeometry(0.0155, 20, 14), M.skin)); h.position.set(s * 0.022, 0.125, 0.093); h.scale.set(1, 0.85, 0.95); model.add(h);
  }
  // head, ears
  const head = sh(new THREE.Mesh(new THREE.SphereGeometry(0.047, 40, 30), M.skin)); head.position.set(0, 0.245, 0.010); model.add(head);
  for (const s of [-1, 1]) { const e = sh(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), M.skin)); e.scale.set(0.007, 0.014, 0.010); e.position.set(s * 0.046, 0.247, 0.006); model.add(e); }
  // the beard (curly, down to the belt) and the moustache
  const beard = sh(new THREE.Mesh(curly(0.052, 0.066, 0.032, 0.07, 9, 11, 0.55), M.beard)); beard.position.set(0, 0.188, 0.046); model.add(beard);
  for (const s of [-1, 1]) {
    const m = sh(new THREE.Mesh(curly(0.021, 0.0085, 0.011, 0.08, 6, 20, 0, 24), M.beard));
    m.position.set(s * 0.016, 0.234, 0.059); m.rotation.z = s * 0.38; m.rotation.y = -s * 0.35; model.add(m);
  }
  // face: nose, cheeks, eyes with a glint, eyebrows
  const nose = sh(new THREE.Mesh(new THREE.SphereGeometry(0.0158, 24, 18), M.nose)); nose.position.set(0, 0.247, 0.060); model.add(nose);
  for (const s of [-1, 1]) {
    const c = sh(new THREE.Mesh(new THREE.SphereGeometry(0.0135, 20, 14), M.cheek)); c.position.set(s * 0.028, 0.243, 0.045); c.scale.set(1, 0.8, 0.6); model.add(c);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.0056, 16, 12), M.eye); e.position.set(s * 0.0175, 0.2595, 0.0505); model.add(e);
    const b = sh(new THREE.Mesh(curly(0.012, 0.0042, 0.006, 0.1, 5, 30, 0, 16), M.beard)); b.position.set(s * 0.019, 0.2675, 0.050); b.rotation.z = -s * 0.25; model.add(b);
  }
  // the hat with a rolled brim
  model.add(sh(new THREE.Mesh(hatGeometry(), M.hat)));
  const brim = sh(new THREE.Mesh(new THREE.TorusGeometry(0.0535, 0.006, 10, 64), M.hat)); brim.rotation.x = Math.PI / 2; brim.position.set(0, 0.2745, 0.002); model.add(brim);

  // rocking: forward about the front edge of the base, backward about the back edge
  const group = new THREE.Group();
  const fwd = new THREE.Group(); fwd.position.z = 0.092; group.add(fwd);
  const back = new THREE.Group(); back.position.z = -0.184; fwd.add(back);
  model.position.z = 0.092; back.add(model);
  function rock(a) { fwd.rotation.x = Math.max(0, a); back.rotation.x = Math.min(0, a); }
  return { group, model, rock, materials: M };
}
