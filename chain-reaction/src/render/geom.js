// Geometry helpers: rounded boxes, tubes along polylines, gears, merging with transforms.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV } from './materials.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
// deterministic randomness (every capture worker must build the identical scene)
let _seed = 1234567;
export function rand() { _seed = (_seed * 16807) % 2147483647; return (_seed - 1) / 2147483646; }
export function reseed(s) { _seed = s; }

export function rbox(w, h, d, r = 0.1, seg = 2) {
  const g = new RoundedBoxGeometry(w, h, d, seg, r);
  return g;
}
// box with box-projected UVs (grain along longest axis)
export function wbox(w, h, d, r = 0.08, uvScale = 1 / 40, seg = 2) {
  return boxUV(r > 0 ? rbox(w, h, d, r, seg) : new THREE.BoxGeometry(w, h, d), uvScale, [rand() * 3, rand() * 3]);
}

export function xform(geo, { p = [0, 0, 0], q = null, e = null, s = null } = {}) {
  const m = new THREE.Matrix4();
  const quat = q ? q : (e ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...e)) : new THREE.Quaternion());
  m.compose(new THREE.Vector3(...p), quat, s ? new THREE.Vector3(...s) : new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

// keep only position/normal/uv so geometries can be merged
export function clean(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  if (!ng.attributes.normal) ng.computeVertexNormals();
  return ng;
}
export function merge(list) {
  const g = mergeGeometries(list.map(clean), false);
  if (!g) throw new Error('merge failed');
  return g;
}

// Tube along a dense polyline using parallel-transport frames (no spline overshoot).
// u runs along the tube (in cm * uScale), v around it.
export function tube(points, radius, radial = 10, { closed = false, caps = true, uScale = 1, radiusFn = null } = {}) {
  const n = points.length;
  const T = [], N = [], B = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    T.push(b.clone().sub(a).normalize());
  }
  // initial normal
  let nn = Math.abs(T[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  nn = nn.sub(T[0].clone().multiplyScalar(nn.dot(T[0]))).normalize();
  N.push(nn); B.push(T[0].clone().cross(nn).normalize());
  for (let i = 1; i < n; i++) {
    const axis = T[i - 1].clone().cross(T[i]);
    const nv = N[i - 1].clone();
    const l = axis.length();
    if (l > 1e-8) { axis.divideScalar(l); const ang = Math.acos(Math.max(-1, Math.min(1, T[i - 1].dot(T[i])))); nv.applyAxisAngle(axis, ang); }
    nv.sub(T[i].clone().multiplyScalar(nv.dot(T[i]))).normalize();
    N.push(nv); B.push(T[i].clone().cross(nv).normalize());
  }
  const pos = [], nor = [], uv = [], idx = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) s += points[i].distanceTo(points[i - 1]);
    const r = radiusFn ? radiusFn(i / (n - 1), s) : radius;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      const d = N[i].clone().multiplyScalar(c).addScaledVector(B[i], sn);
      pos.push(points[i].x + d.x * r, points[i].y + d.y * r, points[i].z + d.z * r);
      nor.push(d.x, d.y, d.z);
      uv.push(s * uScale, j / radial);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (caps && !closed) {
    for (const [i, sign] of [[0, -1], [n - 1, 1]]) {
      const c0 = pos.length / 3;
      const r = radiusFn ? radiusFn(i / (n - 1), 0) : radius;
      pos.push(points[i].x, points[i].y, points[i].z); nor.push(T[i].x * sign, T[i].y * sign, T[i].z * sign); uv.push(0, 0);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const d = N[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(B[i], Math.sin(a));
        pos.push(points[i].x + d.x * r, points[i].y + d.y * r, points[i].z + d.z * r);
        nor.push(T[i].x * sign, T[i].y * sign, T[i].z * sign); uv.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5);
      }
      for (let j = 0; j < radial; j++) sign > 0 ? idx.push(c0, c0 + 1 + j, c0 + 2 + j) : idx.push(c0, c0 + 2 + j, c0 + 1 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// simple straight rod between two points
export function rod(a, b, r, radial = 10, caps = true) {
  return tube([a.clone(), b.clone()], r, radial, { caps });
}

// resample a polyline to uniform spacing
export function resample(points, step) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
  const L = cum[cum.length - 1];
  const n = Math.max(1, Math.round(L / step));
  const out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    while (k < cum.length - 2 && cum[k + 1] < s) k++;
    const f = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]);
    out.push(points[k].clone().lerp(points[k + 1], Math.min(1, Math.max(0, f))));
  }
  return out;
}

// spur gear: teeth, pitch radius r, thickness, hub hole, spokes
export function gearGeometry({ teeth, r, thick = 0.5, module: m, spokes = 5, holeR = 0.35, rim = 0.18 }) {
  const ra = r + m, rd = r - 1.25 * m;
  const shape = new THREE.Shape();
  const N = teeth;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const w = (Math.PI * 2) / N;
    const pts = [
      [rd, a0 - w * 0.27], [r * 0.99, a0 - w * 0.2], [ra, a0 - w * 0.12], [ra, a0 + w * 0.12], [r * 0.99, a0 + w * 0.2], [rd, a0 + w * 0.27], [rd, a0 + w * 0.5],
    ];
    pts.forEach(([rr, a], k) => {
      const x = rr * Math.cos(a), y = rr * Math.sin(a);
      if (i === 0 && k === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const rInner = rd - Math.max(rim, r * 0.16);
  if (spokes > 0 && rInner > holeR + 0.8) {
    const hubR = Math.max(holeR + 0.35, r * 0.2);
    for (let k = 0; k < spokes; k++) {
      const a0 = (k / spokes) * Math.PI * 2, a1 = ((k + 1) / spokes) * Math.PI * 2;
      const sw = Math.min(0.5, r * 0.09) / rInner; // half spoke width (angle) at rim
      const hole = new THREE.Path();
      const steps = 16;
      const aa = a0 + sw * 1.6, bb = a1 - sw * 1.6;
      hole.moveTo(hubR * 1.25 * Math.cos(aa + sw * 2.5), hubR * 1.25 * Math.sin(aa + sw * 2.5));
      for (let j = 0; j <= steps; j++) { const a = aa + (bb - aa) * (j / steps); hole.lineTo(rInner * Math.cos(a), rInner * Math.sin(a)); }
      hole.lineTo(hubR * 1.25 * Math.cos(bb - sw * 2.5), hubR * 1.25 * Math.sin(bb - sw * 2.5));
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const hole = new THREE.Path(); hole.absarc(0, 0, holeR, 0, Math.PI * 2, true); shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 1, curveSegments: 8 });
  g.translate(0, 0, -thick / 2);
  g.computeVertexNormals();
  return g;
}

// lathe from [r, y] pairs
export function lathe(profile, seg = 96) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg);
}
