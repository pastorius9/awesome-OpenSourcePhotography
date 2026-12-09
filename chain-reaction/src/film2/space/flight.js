// The sugar cube's way out (space set, km): it hops from the 3 300 km slab onto the last one (5 000 km), rides its
// top while it tips, and leaves it at τ_F with the top's own speed — 12 km/s, a little over escape velocity — on a
// long curve that ends on the Moon. Also: the landing site (low sun, the Earth low on the horizon) and the lighting
// and Earth rotation used for the Moon shots (nine hours later the Earth has turned).
import * as THREE from 'three';
import * as TL from '../timeline.js';
import { R, GLOBE, globeAngles, slabPointG, slabQuatG, cubeOnGlobe, TO_SUN } from './globe.js';

export const FL = { tauHop: TL.LINE.C[40], tauLand: 1560, tauF: 1690, T: 32400 };
const D41 = TL.LINE.D[41], D40 = TL.LINE.D[40];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3();
function top(i, tau, p = new THREE.Vector3(), q = new THREE.Quaternion()) {
  const a = globeAngles(tau), d = TL.LINE.D[i];
  slabPointG(i, a[i], 0, d.h + 0.0075, TL.cubeLz(d), p); slabQuatG(i, a[i], q);
  return p;
}
// fling state
export const FLING = (() => {
  const p = top(41, FL.tauF), p2 = top(41, FL.tauF + 0.5), p1 = top(41, FL.tauF - 0.5);
  const v = p2.clone().sub(p1);            // km per line-second
  const r = p.clone().normalize();
  return { p, v, speed: v.length(), dir: v.clone().normalize(), r };
})();
export const MOON_DIST = 384400, RMOON = 1737.4;
// the Moon lies ahead along the escape curve: the fling direction bent outwards
export const MOON_DIR = FLING.dir.clone().multiplyScalar(Math.cos(0.75)).addScaledVector(FLING.r, Math.sin(0.75)).normalize();
export const MOON_POS = MOON_DIR.clone().multiplyScalar(MOON_DIST);
// landing site: the Earth just risen, 3° above the horizon
export const SITE = (() => {
  const e = MOON_DIR.clone().negate();                         // towards the Earth
  const side = new THREE.Vector3().crossVectors(e, new THREE.Vector3(0.3, 1, 0.2).normalize()).normalize();
  const el = 3 * Math.PI / 180;
  const n = e.clone().multiplyScalar(Math.sin(el)).addScaledVector(side, Math.cos(el)).normalize();
  const pos = MOON_POS.clone().addScaledVector(n, RMOON);
  // local frame: up n, "north" towards the Earth's azimuth
  const toE = e.clone().addScaledVector(n, -e.dot(n)).normalize();
  const east = new THREE.Vector3().crossVectors(toE, n).normalize();
  // the Moon-shot sun: 9° up, 105° round from the Earth's azimuth (low side light; a gibbous Earth)
  const az = 105 * Math.PI / 180, sel = 9 * Math.PI / 180;
  const sun = toE.clone().multiplyScalar(Math.cos(az) * Math.cos(sel)).addScaledVector(east, Math.sin(az) * Math.cos(sel)).addScaledVector(n, Math.sin(sel)).normalize();
  // the touchdown spot (site metres: x east, z away from the Earth) and the telephoto wedge's apex behind it
  const spot = [0, -0.75], apex = [0, -0.75 + 1.95];
  return { n, pos, toE, east, sun, spot, apex };
})();
// the Earth turned so that the fallen line faces the Moon, on the sunlit side
export const EARTH_Q_MOON = (() => {
  const c = new THREE.Vector3();
  for (const i of [36, 37, 38, 39, 40, 41]) c.add(GLOBE.fr[i].pos.clone().normalize());
  c.normalize();
  const want = MOON_DIR.clone().multiplyScalar(0.75).addScaledVector(SITE.sun, 0.55).normalize();
  return new THREE.Quaternion().setFromUnitVectors(c, want);
})();

// the cube from the hop onto D41 to the fling (line time), then the flight (seconds since the fling)
const _p = new THREE.Vector3(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
export function cubeLast(tau, out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }) {
  if (tau < FL.tauHop) { const st = cubeOnGlobe(tau); out.pos.copy(st.pos); out.quat.copy(st.quat); return out; }
  if (tau < FL.tauLand) {
    // hop from D40's top (leaning at its contact angle) onto D41's top
    const u = (tau - FL.tauHop) / (FL.tauLand - FL.tauHop);
    top(40, FL.tauHop, _pa, _qa); top(41, FL.tauLand, _pb, _qb);
    const k = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
    out.pos.lerpVectors(_pa, _pb, k);
    const rr = _pa.length() * (1 - k) + _pb.length() * k + 60 * Math.sin(Math.PI * u);
    out.pos.setLength(rr);
    out.quat.copy(_qa).slerp(_qb, u).multiply(_q2.setFromAxisAngle(_ax.set(1, 0, 0.3).normalize(), u * Math.PI * 4));
    return out;
  }
  if (tau < FL.tauF) { top(41, tau, out.pos, out.quat); return out; }
  return cubeFlight(tau - FL.tauF, out);
}
// flight: a cubic Bézier from the fling point (leaving with the slab top's velocity) to the landing site
export function cubeFlight(T, out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }) {
  const B0 = FLING.p, v0 = FLING.v;
  const B3 = SITE.pos.clone().addScaledVector(SITE.n, 0.0000075);
  const B1 = B0.clone().addScaledVector(v0, FL.T / 3);
  const B2 = B3.clone().addScaledVector(SITE.n, 60000).addScaledVector(SITE.toE, 30000);
  // speed: the Bézier parameter advances fast at first (12 km/s) and slows towards the Moon
  const s = bezS(T);
  const a = 1 - s;
  out.pos.set(0, 0, 0).addScaledVector(B0, a * a * a).addScaledVector(B1, 3 * a * a * s).addScaledVector(B2, 3 * a * s * s).addScaledVector(B3, s * s * s);
  // tumbling, slowing slightly
  out.quat.setFromAxisAngle(_ax.set(0.6, 0.3, 0.74).normalize(), T * 0.9 / (1 + T / 4000) * 0.12 + 0.4);
  return out;
}
// Bézier parameter at flight time T (s): s'(0) matches 12 km/s, s(FL.T) = 1
function bezS(T) {
  const x = Math.min(1, Math.max(0, T / FL.T));
  // ease: s = x(1 + c(1 − x)) has s'(0) = 1 + c; the Bézier's initial speed is 3|B1 − B0| / FL.T = |v0| → s'(0) = 1 in T/FL.T units
  return x * (1 + 0.0 * (1 - x));
}
