// The growing line on the globe (space set, kilometres; the Earth's centre at the origin).
// The valley sits on top of the globe and the surface set's axes are the space set's axes there (x north, y up,
// z east), so the morning sun (L.SUN_DIR) is the same light. A surface point (metres) is carried onto the sphere by
// the azimuthal equidistant map about the valley; every slab stands on its own local vertical, and its fall angle
// is rescaled so that it still meets the next slab across the curvature (and the last one lies down as a chord).
import * as THREE from 'three';
import * as L from '../layout.js';
import * as TL from '../timeline.js';

export const R = 6371, RA = R + 100;
export const LAT0 = 47 * Math.PI / 180;
export const NPOLE = new THREE.Vector3(Math.cos(LAT0), Math.sin(LAT0), 0);       // +x is north at the valley
export const TO_SUN = L.SUN_DIR.clone().negate();

export function mapToGlobe(x, y, z, out = new THREE.Vector3()) {
  const xk = x / 1000, zk = z / 1000, d = Math.hypot(xk, zk), r = R + y / 1000;
  if (d < 1e-12) return out.set(0, r, 0);
  const th = d / R, s = Math.sin(th) / d;
  return out.set(xk * s * r, Math.cos(th) * r, zk * s * r);
}
// local frame of a slab standing at map point (x, z) with heading psi: columns (across, up, forward)
export function frameAt(x, y, z, psi, q = new THREE.Quaternion(), pos = new THREE.Vector3()) {
  mapToGlobe(x, y, z, pos);
  const e = Math.max(1, Math.hypot(x, z) * 1e-6);
  const p2 = mapToGlobe(x + Math.sin(psi) * e, y, z + Math.cos(psi) * e);
  const up = pos.clone().normalize();
  const fw = p2.sub(pos); fw.addScaledVector(up, -fw.dot(up)).normalize();
  const ac = new THREE.Vector3().crossVectors(up, fw);
  q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ac, up, fw));
  return { q, pos, up, fw, ac };
}

// globe slab frames and the fall-angle mapping θ_globe = min(k·θ_flat, θmax)
export const GLOBE = (() => {
  const D = TL.LINE.D, line = TL.LINE.line;
  const fr = D.map(d => frameAt(d.x, d.onMap ? d.y : 0, d.z, d.psi));
  const k = [], thMax = [];
  const _v = new THREE.Vector3();
  for (let i = 0; i < D.length; i++) {
    const a = D[i], b = D[i + 1], A = fr[i];
    const hk = a.h / 1000;
    // the slab can lie down until its top touches the sphere: a chord
    thMax.push(Math.PI / 2 + Math.asin(Math.min(0.99, hk / (2 * R))));
    if (!b) { k.push(thMax[i] / line.thc[i]); continue; }
    const B = fr[i + 1];
    // back face of slab b: plane through B.pos − t_b·B.fw with normal B.fw
    const tb = b.t / 1000, n = B.fw, p0 = B.pos.clone().addScaledVector(n, -tb);
    const f = (th) => { _v.copy(A.pos).addScaledVector(A.up, hk * Math.cos(th)).addScaledVector(A.fw, hk * Math.sin(th)); return _v.sub(p0).dot(n); };
    let lo = 0, hi = Math.PI * 0.75;
    if (f(lo) >= 0) { k.push(1); continue; }
    for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
    k.push(Math.max(1, lo / line.thc[i]));
  }
  return { fr, k, thMax };
})();
export function globeAngles(tau, out = new Float64Array(TL.LINE.D.length)) {
  TL.LINE.line.angles(tau, out);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i] * GLOBE.k[i], GLOBE.thMax[i]);
  return out;
}
// a point in slab i's frame (metres: lx across, ly up, lz forward) at angle th → globe (km)
const _q = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);
export function slabQuatG(i, th, q = new THREE.Quaternion()) { _qx.setFromAxisAngle(_X, th); return q.copy(GLOBE.fr[i].q).multiply(_qx); }
export function slabPointG(i, th, lx, ly, lz, out = new THREE.Vector3()) {
  slabQuatG(i, th, _q);
  return out.set(lx / 1000, ly / 1000, lz / 1000).applyQuaternion(_q).add(GLOBE.fr[i].pos);
}
// the sugar cube riding the line on the globe (same schedule as TL.cubeOnLine)
const HOP_F = 0.8;
export function cubeOnGlobe(tau, angles = null, st = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), slab: 0, u: 0 }) {
  const C = TL.LINE.C, D = TL.LINE.D, line = TL.LINE.line;
  const ang = angles || globeAngles(tau);
  const onSlab = (i, th, p, q) => { const d = D[i]; slabPointG(i, th, 0, d.h + 0.0075, TL.cubeLz(d), p); slabQuatG(i, th, q); };
  let i = 0;
  while (i < D.length - 1 && tau >= C[i]) i++;
  if (i > 0) {
    const hop0 = C[i - 1], hopDur = HOP_F * (C[i] - C[i - 1]);
    if (tau < hop0 + hopDur) {
      const u = (tau - hop0) / hopDur;
      const pA = new THREE.Vector3(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
      onSlab(i - 1, Math.min(line.thc[i - 1] * GLOBE.k[i - 1], GLOBE.thMax[i - 1]), pA, qA);
      onSlab(i, Math.min(line.free(i, hop0 + hopDur) * GLOBE.k[i], GLOBE.thMax[i]), pB, qB);
      const rA = pA.length(), rB = pB.length(), apex = Math.max(rA, rB) + 0.16 * D[i - 1].h / 1000;
      const h0 = apex - rA, h1 = apex - rB, kk = Math.sqrt(h0) / (Math.sqrt(h0) + Math.sqrt(h1));
      const r = u < kk ? apex - h0 * Math.pow(1 - u / kk, 2) : apex - h1 * Math.pow((u - kk) / (1 - kk), 2);
      st.pos.lerpVectors(pA, pB, TL.hopAcross(u, kk, h0, h1, D[i - 1].h / 1000)).setLength(r);
      st.quat.copy(qA).slerp(qB, u);
      st.quat.multiply(_qx.setFromAxisAngle(_X, u * Math.PI * 2 * (i % 3 === 0 ? 2 : 1)));
      st.slab = i; st.u = u; st.hop = true;
      return st;
    }
  }
  onSlab(i, ang[i], st.pos, st.quat);
  st.slab = i; st.u = 0; st.hop = false;
  return st;
}
// the line's path on the globe (unit vectors), for the Earth shader's "continent along the line"
export function pathPoints(n = 24, s1 = 9.0e6) {
  const out = [];
  for (let k = 0; k < n; k++) { const s = s1 * Math.pow(k / (n - 1), 1.6); const p = L.pathAt(s); out.push(mapToGlobe(p.x, 0, p.z).normalize()); }
  return out;
}
