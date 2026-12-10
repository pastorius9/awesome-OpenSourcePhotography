// Things on the launch console's desk (desk centimetres, see layout.js): the pneumatic tube's receiving nozzle with
// its flap and the pipe up to the ceiling, the Newton's cradle, the chocolate doughnut with sprinkles, the big red
// button with its flip-up guard (DO NOT PRESS), keyboards, mugs, the procedures binder, a box of doughnuts with one
// missing, papers. Geometry and textures are generated here.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lin, latheGeo, smoothProfile } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { canvasTex, chromeMat, glassMat } from '../diner/props.js';
import * as C from './layout.js';

const TAU = Math.PI * 2;
const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
const HDR = '"Inter", "DejaVu Sans", sans-serif', MONO = '"JetBrains Mono", "DejaVu Sans Mono", monospace';

// ── the pneumatic tube's receiving station: the pipe comes up through the desk, turns over in an elbow and ends in
// a short nozzle over the desk, its mouth closed by a hanging flap ──
export function tubeReceiver() {
  const g = new THREE.Group();
  const N = C.NOZZLE, chrome = chromeMat(0.07);
  const xb = N.x + N.len, xv = xb + N.bend;                 // where the elbow starts; the riser's axis
  const path = new THREE.CurvePath();
  path.add(new THREE.LineCurve3(new THREE.Vector3(xv, -79, C.ZA), new THREE.Vector3(xv, N.y - N.bend, C.ZA)));
  path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(xv, N.y - N.bend, C.ZA), new THREE.Vector3(xv, N.y, C.ZA), new THREE.Vector3(xb, N.y, C.ZA)));
  path.add(new THREE.LineCurve3(new THREE.Vector3(xb, N.y, C.ZA), new THREE.Vector3(N.x, N.y, C.ZA)));
  const pipe = sh(new THREE.Mesh(new THREE.TubeGeometry(path, 200, N.rOut, 40, false), chrome)); g.add(pipe);
  // the bore, dark inside
  const boreMat = new THREE.MeshStandardMaterial({ color: lin(0.3, 0.3, 0.32), metalness: 1.0, roughness: 0.3, side: THREE.BackSide });
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(N.r, N.r, N.len + 6, 40, 1, true), boreMat);
  bore.rotation.z = Math.PI / 2; bore.position.set(N.x + (N.len + 6) / 2, N.y, C.ZA); g.add(bore);
  const plug = new THREE.Mesh(new THREE.CircleGeometry(N.r, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  plug.rotation.y = -Math.PI / 2; plug.position.set(N.x + N.len + 5.5, N.y, C.ZA); g.add(plug);
  // the mouth's rolled lip
  const lip = sh(new THREE.Mesh(new THREE.TorusGeometry((N.r + N.rOut) / 2, (N.rOut - N.r) / 2 + 0.05, 16, 64), chrome));
  lip.rotation.y = Math.PI / 2; lip.position.set(N.x, N.y, C.ZA); g.add(lip);
  // a coupling ring on the nozzle, a flange where the riser comes through the desk
  { const c = sh(new THREE.Mesh(new THREE.CylinderGeometry(N.rOut + 0.4, N.rOut + 0.4, 1.6, 40), chrome)); c.rotation.z = Math.PI / 2; c.position.set(xb - 1.2, N.y, C.ZA); g.add(c); }
  { const f = sh(new THREE.Mesh(latheGeo(smoothProfile([[N.rOut, 1.6], [N.rOut + 0.5, 1.5], [N.rOut + 0.7, 0.6], [N.rOut + 2.4, 0.35], [N.rOut + 2.6, 0.0]], 24), 64), chrome)); f.position.set(xv, 0, C.ZA); g.add(f); }
  // the flap: a disc hinged along z at the top of the mouth, hanging shut
  const flapPivot = new THREE.Group(); flapPivot.position.set(N.x - 0.25, N.y + N.rOut + 0.2, C.ZA);
  const flap = sh(new THREE.Mesh(new THREE.CylinderGeometry(N.rOut + 0.15, N.rOut + 0.15, 0.3, 48), chrome));
  flap.rotation.z = Math.PI / 2; flap.position.set(0, -(N.rOut + 0.2), 0); flapPivot.add(flap);
  const knuckle = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 3.2, 16), chrome)); knuckle.rotation.x = Math.PI / 2; flapPivot.add(knuckle);
  g.add(flapPivot);
  // the brass label on a little stand behind the station
  const tex = canvasTex(512, 160, (c) => {
    c.fillStyle = '#b8913f'; c.fillRect(0, 0, 512, 160);
    c.strokeStyle = '#6d5220'; c.lineWidth = 8; c.strokeRect(8, 8, 496, 144);
    c.fillStyle = '#3a2a0c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `700 40px ${HDR}`; c.fillText('PNEUMATIC ORDERS', 256, 58);
    c.font = `500 30px ${HDR}`; c.fillText('RECEIVING · LCC 4', 256, 112);
  });
  const brass = new THREE.MeshStandardMaterial({ color: lin(0.75, 0.58, 0.28), metalness: 1.0, roughness: 0.3 });
  const plate = sh(new THREE.Mesh(new THREE.BoxGeometry(12, 3.75, 0.2), [brass, brass, brass, brass, new THREE.MeshStandardMaterial({ map: tex, metalness: 0.8, roughness: 0.32 }), brass]));
  const stand = new THREE.Group(); stand.position.set(xv - 2, 0, C.ZA + 9); stand.rotation.y = 0.25; g.add(stand);
  plate.position.set(0, 5.2, 0); plate.rotation.x = 0.35; plate.rotation.y = Math.PI; stand.add(plate);
  const leg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 4.0, 12), chrome)); leg.position.set(0, 2.0, 0.4); stand.add(leg);
  const foot = sh(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.5, 32), chrome)); foot.position.set(0, 0.25, 0.4); stand.add(foot);
  return { group: g, flapPivot };
}

// ── the Newton's cradle: walnut base, chrome frame, five steel balls on V strings ──
export function newtonsCradle() {
  const g = new THREE.Group();
  const K = C.CRADLE, chrome = chromeMat(0.05);
  const wood = new THREE.MeshPhysicalMaterial({ color: lin(0.24, 0.12, 0.06), roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12 });
  wood.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;');
    s.fragmentShader = 'varying vec3 vWP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float grain = sin(vWP.x * 1.2 + 6.0 * fbm2(vec2(vWP.x * 0.08, vWP.z * 0.9), 4)) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.75 + 0.4 * grain * grain; }`);
  };
  wood.customProgramCacheKey = () => 'lcc-walnut';
  const base = sh(new THREE.Mesh(new RoundedBoxGeometry(K.x1 - K.x0, K.baseT, 2 * K.zHalf, 3, 0.25), wood));
  base.position.set((K.x0 + K.x1) / 2, K.baseT / 2, K.zc); g.add(base);
  // the name plate on the base's front edge
  const tex = canvasTex(512, 64, (c) => { c.fillStyle = '#c7a24f'; c.fillRect(0, 0, 512, 64); c.fillStyle = '#3a2a0c'; c.font = `600 34px ${HDR}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EVERY ACTION · AN EQUAL REACTION', 256, 34, 490); });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.8), new THREE.MeshStandardMaterial({ map: tex, metalness: 0.85, roughness: 0.25 }));
  plate.position.set((K.x0 + K.x1) / 2, K.baseT / 2, K.zc - K.zHalf - 0.02); plate.rotation.y = Math.PI; g.add(plate);
  // the frame: four posts and two top rails
  const px = [K.x0 + 1, K.x1 - 1];
  for (const x of px) for (const s of [-1, 1]) { const p = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, K.railY - K.baseT, 20), chrome)); p.position.set(x, K.baseT + (K.railY - K.baseT) / 2, K.zc + s * K.railZ); g.add(p); }
  for (const s of [-1, 1]) { const r = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, px[1] - px[0], 20), chrome)); r.rotation.z = Math.PI / 2; r.position.set((px[0] + px[1]) / 2, K.railY, K.zc + s * K.railZ); g.add(r); }
  for (const x of px) for (const s of [-1, 1]) { const b = sh(new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), chrome)); b.position.set(x, K.railY, K.zc + s * K.railZ); g.add(b); }
  // the balls: each on a pivot at its rail point (rotation about z)
  const steel = new THREE.MeshStandardMaterial({ color: lin(0.9, 0.9, 0.92), metalness: 1.0, roughness: 0.04 });
  const string = new THREE.MeshStandardMaterial({ color: lin(0.75, 0.75, 0.72), roughness: 0.6 });
  const pivots = K.balls.map((x) => {
    const p = new THREE.Group(); p.position.set(x, K.railY, K.zc);
    const ball = sh(new THREE.Mesh(new THREE.SphereGeometry(K.ballR, 48, 32), steel)); ball.position.set(0, -K.L, 0); p.add(ball);
    const eye = sh(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 16), chrome)); eye.position.set(0, -K.L + K.ballR + 0.15, 0); p.add(eye);
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(0, -K.L + K.ballR + 0.3, 0), b = new THREE.Vector3(0, 0, s * K.railZ);
      const len = a.distanceTo(b);
      const c = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), string), false);
      c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); p.add(c);
    }
    g.add(p);
    return p;
  });
  return { group: g, pivots };
}

// ── doughnuts: an elliptical torus of fried dough, frosting on the top side, sprinkles ──
function donutGeo(Rc, ar, az, nu = 128, nv = 48, offset = 0, vFn = null) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu * TAU;
    const v = vFn ? vFn(u, j / nv) : j / nv * TAU;
    // a fried doughnut's section: rounder on top, flatter underneath
    const cv = Math.cos(v), sv = Math.sin(v);
    const bulge = 1 + 0.06 * Math.sin(u * 3 + 1.3) * 0.3 + 0.025 * Math.sin(u * 7 + 0.4);
    const r = Rc + ar * cv * bulge, y = az * sv * (sv < 0 ? 0.9 : 1.0) * bulge;
    // normal of the ellipse
    let nx = cv / ar, ny = sv / az; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    const px = (r + nx * offset) * Math.cos(u), pz = (r + nx * offset) * Math.sin(u), py = y + ny * offset;
    pos.push(px, py, pz); nrm.push(nx * Math.cos(u), ny, nx * Math.sin(u)); uv.push(i / nu, j / nv);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = (i + 1) * (nv + 1) + j;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
function doughMat() {
  const m = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.36, 0.14), roughness: 0.78, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(1.0, 0.8, 0.55) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vDP; varying vec2 vDU;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDP = position; vDU = uv;');
    s.fragmentShader = 'varying vec3 vDP; varying vec2 vDU;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { // the pale ring round the middle where it floated in the oil, browner top and bottom, a crumb texture
        float v = vDU.y * 6.2831853; float band = exp(-pow(sin(v) / 0.22, 2.0)) * step(0.0, cos(v));
        float n = fbm3(vDP * 1.8, 4), f = vnoise3(vDP * 9.0);
        vec3 brown = vec3(0.40, 0.17, 0.05), pale = vec3(0.80, 0.60, 0.32);
        diffuseColor.rgb = mix(brown * (0.8 + 0.35 * n), pale * (0.9 + 0.2 * f), band * 0.85);
        diffuseColor.rgb *= 0.88 + 0.2 * f;
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q = vDP * 6.0; float e = 0.03; float b0 = vnoise3(q); vec3 gb = vec3(vnoise3(q + vec3(e, 0, 0)) - b0, vnoise3(q + vec3(0, e, 0)) - b0, vnoise3(q + vec3(0, 0, e)) - b0) / e;
        normal = normalize(normal - 0.05 * (gb - dot(gb, normal) * normal)); }`);
  };
  m.customProgramCacheKey = () => 'lcc-dough';
  return m;
}
function frostingMat(col, key) {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...col), roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18, sheen: 0.2, sheenColor: new THREE.Color(1, 0.9, 0.85) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vFP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;');
    s.fragmentShader = 'varying vec3 vFP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q = vFP * 1.6; float e = 0.05; float b0 = fbm3(q, 3); vec3 gb = vec3(fbm3(q + vec3(e, 0, 0), 3) - b0, fbm3(q + vec3(0, e, 0), 3) - b0, fbm3(q + vec3(0, 0, e), 3) - b0) / e;
        normal = normalize(normal - 0.06 * (gb - dot(gb, normal) * normal)); }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// the frosting covers the top: from a little under the outer equator, over the top, to a little inside the hole;
// its edge wanders (drips)
function frostingGeo(Rc, ar, az, seed) {
  const vFn = (u, t) => {
    const e0 = -0.32 - 0.16 * Math.max(0, Math.sin(u * 5 + seed)) - 0.06 * Math.sin(u * 13 + seed * 2);   // outer edge
    const e1 = Math.PI + 0.2 + 0.08 * Math.sin(u * 4 + seed * 3);                                         // inner edge
    return e0 + (e1 - e0) * t;
  };
  const g = donutGeo(Rc, ar, az, 128, 40, 0.16, vFn);
  // taper the edges: pull the first and last rings back onto the dough
  const p = g.attributes.position, nv = 40;
  for (let i = 0; i <= 128; i++) for (const j of [0, nv]) {
    const k = i * (nv + 1) + j, k2 = i * (nv + 1) + (j === 0 ? 1 : nv - 1);
    p.setXYZ(k, p.getX(k) * 0.995 + p.getX(k2) * 0.005, p.getY(k) - (j === 0 ? -0.0 : 0.0), p.getZ(k) * 0.995 + p.getZ(k2) * 0.005);
  }
  return g;
}
export function doughnut({ frosting = [0.075, 0.032, 0.014], sprinkles = true, seed = 1, key = 'choc' } = {}) {
  const g = new THREE.Group();
  const { Rc, ar, az } = C.DONUT;
  g.add(sh(new THREE.Mesh(donutGeo(Rc, ar, az), doughMat())));
  if (frosting) g.add(sh(new THREE.Mesh(frostingGeo(Rc, ar, az, seed), frostingMat(frosting, 'lcc-frost-' + key))));
  if (sprinkles) {
    const n = 90, geo = new THREE.CapsuleGeometry(0.075, 0.42, 3, 6);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.45 }), n);
    let s = seed * 997 + 13; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const cols = [[0.85, 0.08, 0.1], [0.98, 0.78, 0.1], [0.15, 0.55, 0.95], [0.95, 0.95, 0.92], [0.25, 0.75, 0.25], [0.95, 0.4, 0.65]];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const u = r() * TAU, v = 0.55 + r() * (Math.PI - 1.1);   // on the top, none on the silhouette
      const cv = Math.cos(v), sv = Math.sin(v);
      let nx = cv / ar, ny = sv / az; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
      const rr = Rc + ar * cv + nx * 0.2, y = az * sv + ny * 0.2;
      const p = new THREE.Vector3(rr * Math.cos(u), y, rr * Math.sin(u));
      const nrm = new THREE.Vector3(nx * Math.cos(u), ny, nx * Math.sin(u));
      // lying in the frosting: the capsule's axis tangent to the surface, at a random heading
      const t1 = new THREE.Vector3(-Math.sin(u), 0, Math.cos(u)), t2 = nrm.clone().cross(t1);
      const a = r() * TAU, axis = t1.multiplyScalar(Math.cos(a)).add(t2.multiplyScalar(Math.sin(a)));
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
      m4.compose(p, q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4);
      const c = cols[Math.floor(r() * cols.length)]; col.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); im.setColorAt(i, col);
    }
    sh(im); g.add(im);
  }
  return g;
}

// ── the big red button: a domed red cap in a chrome bezel on a yellow-and-black plate; the clear guard ──
export function launchButton() {
  const g = new THREE.Group();
  const B = C.BUTTON, chrome = chromeMat(0.06);
  // the plate (yellow and black hazard stripes), flush with the desk, and the label
  const tex = canvasTex(512, 512, (c) => {
    c.fillStyle = '#f2c21b'; c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#121212';
    for (let k = -8; k < 16; k++) { c.beginPath(); c.moveTo(k * 64, 0); c.lineTo(k * 64 + 32, 0); c.lineTo(k * 64 + 32 + 512, 512); c.lineTo(k * 64 + 512, 512); c.fill(); }
    c.fillStyle = '#121212'; c.beginPath(); c.arc(256, 256, 150, 0, TAU); c.fill();
  });
  const plate = sh(new THREE.Mesh(new RoundedBoxGeometry(10.5, 0.2, 10.5, 2, 0.08), [
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x111111 }),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 })]), false);
  plate.position.y = 0.02; g.add(plate);
  const bezel = sh(new THREE.Mesh(latheGeo(smoothProfile([[B.r + 0.15, 0.0], [B.ring, 0.05], [B.ring, 0.45], [B.r + 0.45, 0.62], [B.r + 0.12, 0.5], [B.r + 0.12, -0.3]], 30), 96), chrome));
  g.add(bezel);
  // the cap (in its own group: it travels at the press)
  const cap = new THREE.Group();
  const capMat = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.02, 0.02), roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.05, emissive: new THREE.Color(1.0, 0.06, 0.03), emissiveIntensity: 0, transmission: 0.0 });
  const capGeo = latheGeo(smoothProfile([...C.CAP_TOP.map(([r, h]) => [Math.max(r, 0.01), h]), [B.r, 0.2], [B.r - 0.1, -1.0]], 48), 96);
  cap.add(sh(new THREE.Mesh(capGeo, capMat)));
  g.add(cap);
  // the label in front of it, towards the operator
  const ltex = canvasTex(1024, 192, (c) => {
    c.fillStyle = '#e9e6dc'; c.fillRect(0, 0, 1024, 192);
    c.fillStyle = '#b3121b'; c.font = `800 74px ${HDR}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DO NOT PRESS', 512, 70, 980);
    c.fillStyle = '#222'; c.font = `600 40px ${MONO}`; c.fillText('AUTO SEQUENCE START', 512, 148, 980);
  });
  const label = sh(new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.12, 2.0), [0, 0, 1, 0, 0, 0].map(k => k ? new THREE.MeshStandardMaterial({ map: ltex, roughness: 0.5 }) : new THREE.MeshStandardMaterial({ color: 0xdddddd }))), false);
  label.position.set(0, 0.06, -6.6); label.rotation.y = Math.PI; g.add(label);
  // the guard: a clear box lid on a hinge behind the button, flipped open
  const G = C.GUARD;
  const hinge = new THREE.Group(); hinge.position.set(0, G.hingeY, G.hingeZ - C.BUTTON.z); hinge.rotation.x = G.open;
  const lidGeo = new RoundedBoxGeometry(G.w, G.h, G.l, 3, 0.4);
  lidGeo.translate(0, G.h / 2 - 0.2, -G.l / 2);
  const clear = glassMat({ tint: [1.0, 0.96, 0.92], base: 0.05, rough: 0.05, key: 'lcc-guard', edge: 0.35 });
  const back = glassMat({ tint: [1.0, 0.96, 0.92], base: 0.05, rough: 0.05, key: 'lcc-guard', edge: 0.35, side: THREE.BackSide });
  const lidB = new THREE.Mesh(lidGeo, back); lidB.renderOrder = 1; hinge.add(lidB);
  const lidF = new THREE.Mesh(lidGeo, clear); lidF.renderOrder = 2; hinge.add(lidF);
  // the guard's own red lettering, on its top face
  const gtex = canvasTex(512, 768, (c) => { c.clearRect(0, 0, 512, 768); c.fillStyle = 'rgba(200,20,25,0.95)'; c.font = `800 92px ${HDR}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.translate(256, 384); c.rotate(-Math.PI / 2); c.fillText('DO NOT', 0, -60); c.fillText('PRESS', 0, 60); c.restore(); });
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(G.w - 1.0, G.l - 1.4), new THREE.MeshStandardMaterial({ map: gtex, transparent: true, roughness: 0.4, depthWrite: false }));
  gl.rotation.x = -Math.PI / 2; gl.position.set(0, G.h - 0.18, -G.l / 2); gl.renderOrder = 3; hinge.add(gl);
  const knuckle = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, G.w + 1.2, 16), chrome)); knuckle.rotation.z = Math.PI / 2; hinge.add(knuckle);
  const block = sh(new THREE.Mesh(new RoundedBoxGeometry(G.w + 2.0, 1.2, 1.6, 2, 0.2), chrome)); block.position.set(0, 0.6, G.hingeZ - C.BUTTON.z + 0.6); g.add(block);
  g.add(hinge);
  g.position.set(B.x, 0, B.z);
  return { group: g, cap, capMat };
}

// ── a keyboard (merged, for instancing) ──
export function keyboardGeo() {
  const parts = [];
  const base = new RoundedBoxGeometry(44, 1.6, 14, 2, 0.5); base.translate(0, 0.8, 0); parts.push(base);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 15; k++) {
    let w = 1.75; if (r === 4 && k === 7) w = 11; if (r === 4 && k > 7 && k < 12) continue;
    const key = new RoundedBoxGeometry(w - 0.25, 0.9, 1.5, 1, 0.2);
    key.translate(-19.5 + k * 2.7 + (r % 2) * 0.5 + (w - 1.75) / 2, 1.9 - r * 0.08, -5.0 + r * 2.4);
    parts.push(key);
  }
  const clean = parts.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal'].includes(k)) n.deleteAttribute(k); return n; });
  return mergeGeometries(clean, false);
}
// ── a mug ──
export function mug({ color = [0.92, 0.91, 0.88], text = null, coffee = 0.75 } = {}) {
  const g = new THREE.Group();
  const prof = smoothProfile([[0.01, 0.0], [3.6, 0.0], [3.9, 0.3], [4.0, 9.6], [4.05, 10.0], [3.65, 10.0], [3.6, 9.5], [3.55, 0.9], [0.01, 0.8]], 50);
  const mat = new THREE.MeshPhysicalMaterial({ color: lin(...color), roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  if (text) {
    const tex = canvasTex(1024, 256, (c) => { c.fillStyle = `rgb(${color.map(v => Math.round(v * 255)).join(',')})`; c.fillRect(0, 0, 1024, 256); c.fillStyle = '#1d2a4a'; c.font = `800 64px ${HDR}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 128); });
    mat.map = tex;
  }
  const body = sh(new THREE.Mesh(latheGeo(prof, 64), mat)); g.add(body);
  const handle = sh(new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.55, 14, 32, Math.PI * 1.1), mat)); handle.position.set(4.1, 5.2, 0); handle.rotation.z = -Math.PI * 0.55; g.add(handle);
  if (coffee > 0) {
    const cf = new THREE.Mesh(new THREE.CircleGeometry(3.55, 48), new THREE.MeshPhysicalMaterial({ color: lin(0.05, 0.025, 0.01), roughness: 0.05, clearcoat: 1.0 }));
    cf.rotation.x = -Math.PI / 2; cf.position.y = 9.6 * coffee; g.add(cf);
  }
  return g;
}
// ── the procedures binder ──
export function binder() {
  const g = new THREE.Group();
  const tex = canvasTex(512, 640, (c) => {
    c.fillStyle = '#1f3d6b'; c.fillRect(0, 0, 512, 640);
    c.fillStyle = '#e8edf5'; c.font = `800 52px ${HDR}`; c.textAlign = 'center'; c.fillText('TEASPOON-1', 256, 150);
    c.font = `600 34px ${HDR}`; c.fillText('LAUNCH', 256, 250); c.fillText('PROCEDURES', 256, 295);
    c.font = `400 24px ${MONO}`; c.fillText('VOL. 3 · TERMINAL COUNT', 256, 380);
    c.strokeStyle = '#e8edf5'; c.lineWidth = 4; c.strokeRect(40, 60, 432, 520);
  });
  const cover = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }), side = new THREE.MeshStandardMaterial({ color: lin(0.12, 0.24, 0.42), roughness: 0.6 });
  const paper = new THREE.MeshStandardMaterial({ color: lin(0.9, 0.89, 0.85), roughness: 0.9 });
  const b = sh(new THREE.Mesh(new THREE.BoxGeometry(24, 5.5, 30), [side, paper, cover, side, paper, paper])); b.position.y = 2.75; g.add(b);
  return g;
}
// ── a box of doughnuts, lid up, one missing ──
export function donutBox() {
  const g = new THREE.Group();
  const card = new THREE.MeshStandardMaterial({ color: lin(0.93, 0.58, 0.66), roughness: 0.85 });
  const inner = new THREE.MeshStandardMaterial({ color: lin(0.95, 0.9, 0.84), roughness: 0.9 });
  const W = 34, D = 24, H = 7;
  const bottom = sh(new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, D), inner)); bottom.position.y = 0.15; g.add(bottom);
  for (const s of [-1, 1]) { const w = sh(new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.3), card)); w.position.set(0, H / 2, s * D / 2); g.add(w); const e = sh(new THREE.Mesh(new THREE.BoxGeometry(0.3, H, D), card)); e.position.set(s * W / 2, H / 2, 0); g.add(e); }
  const lidP = new THREE.Group(); lidP.position.set(0, H, D / 2); lidP.rotation.x = -1.85; g.add(lidP);
  const tex = canvasTex(512, 384, (c) => { c.fillStyle = '#ee95a8'; c.fillRect(0, 0, 512, 384); c.fillStyle = '#ffffff'; c.font = `800 64px ${HDR}`; c.textAlign = 'center'; c.fillText("DOT'S", 256, 170); c.font = `600 36px ${HDR}`; c.fillText('DONUTS · DINER', 256, 230); });
  const lid = sh(new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, D), [card, card, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), inner, card, card])); lid.position.set(0, 0, -D / 2); lidP.add(lid);
  const kinds = [{ frosting: [0.9, 0.42, 0.6], key: 'pink' }, { frosting: [0.94, 0.86, 0.66], sprinkles: false, key: 'glaze' }, null, { frosting: [0.075, 0.032, 0.014], key: 'choc' }, { frosting: [0.9, 0.42, 0.6], key: 'pink' }, { frosting: [0.96, 0.95, 0.9], key: 'vanilla' }];
  kinds.forEach((k, i) => { if (!k) return; const d = doughnut({ ...k, seed: i + 3 }); d.position.set(-11 + (i % 3) * 11, C.DONUT.az * 0.9 + 0.3, (Math.floor(i / 3) - 0.5) * 11.5); d.rotation.y = i * 1.3; d.scale.setScalar(0.98); g.add(d); });
  return g;
}
// ── a sheet of paper (a checklist) ──
export function paperSheet(title = 'TERMINAL COUNT CHECKLIST') {
  const tex = canvasTex(512, 660, (c) => {
    c.fillStyle = '#f2f0ea'; c.fillRect(0, 0, 512, 660);
    c.fillStyle = '#1b1b1b'; c.font = `700 24px ${HDR}`; c.fillText(title, 30, 50);
    c.font = `400 15px ${MONO}`;
    const items = ['T-00:10:00  POLL COMPLETE', 'T-00:05:00  TERMINAL COUNT', 'T-00:00:05  HOLD — BREAKFAST', 'T-00:00:05  RESUME: PRESS', '            AUTO SEQ START', 'T-00:00:03  ENGINE START', 'T-00:00:00  LIFTOFF'];
    items.forEach((s, i) => { c.fillText(s, 30, 100 + i * 30); c.strokeRect(470, 86 + i * 30, 16, 16); if (i < 3) c.fillText('✓', 472, 100 + i * 30); });
    for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(30, 340 + i * 26, 300 + (i * 37) % 140, 6); }
  });
  const m = sh(new THREE.Mesh(new THREE.BoxGeometry(21, 0.05, 27), [0, 0, 1, 0, 0, 0].map(k => new THREE.MeshStandardMaterial(k ? { map: tex, roughness: 0.9 } : { color: 0xeeeeee }))), false, true);
  m.position.y = 0.03;
  return m;
}
