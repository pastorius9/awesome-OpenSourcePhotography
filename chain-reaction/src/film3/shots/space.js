// Shots on the Moon (space set; cameras authored in site metres — x east, y up, z away from the Earth — and
// converted to the set's kilometres). The Earth hangs 3° above the horizon towards −z; the sun is 9° up in the
// east (+x), a little behind us when we look at the Earth.
import * as THREE from 'three';
import * as M from '../moon/layout.js';
import { groundY } from '../moon/ground.js';
import { fanFor } from '../moon/site.js';
import { siteW, siteDir } from '../sets/space.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, add3, sub3, norm3 } from '../util.js';

const UP = siteDir(0, 1, 0);
const gy = (x, z) => groundY(x, z);
const onG = (x, y, z) => [x, gy(x, z) + y, z];
// a shot authored in site metres
function siteShot(d) {
  const camS = (F) => d.camS(F, (F - d.f0) / (d.f1 - d.f0));
  const s = { ...d, set: 'space' };
  delete s.camS; delete s.lensS; delete s.shadowS; delete s.envS;
  s.cam = (F, u) => {
    const c = d.camS(F, u);
    return { pos: siteW(...c.pos), target: siteW(...c.target), focal: c.focal, up: UP, near: c.near != null ? c.near / 1000 : undefined, roll: c.roll };
  };
  s.lens = (F, u) => {
    const c = d.camS(F, u);
    const l = d.lensS ? d.lensS(F, u, c) : { focus: dist(c.pos, c.target), fstop: 8 };
    return { focus: l.focus / 1000, fstop: l.fstop };
  };
  if (d.shadowS) s.shadow = (F, u) => ({ site: true, ...d.shadowS(F, u) });
  s.dyn = { ...(d.dyn || {}) };
  if (d.envS) s.dyn.envAt = (F, u) => d.envS(F, u);
  s.fan = d.fan || fanFor(camS, d.f0, d.f1);
  return s;
}

const B1 = (F) => M.ball1State(F).pos;
const SHIP_TOP = (F) => [M.SHIP.x, gy(0, 0) + M.shipH(F) + 14, M.SHIP.z];
// the far camera that sees the ship land in front of the Earth
const FAR = [24, 1.25, 290];

// ── in lunar orbit: the Earth just risen over the Moon's limb, TEASPOON-1's ship lighting its engines to land ──
// A long lens (the Earth a fifth of the frame) from 270 m. The sun is off to the right (+x) and a little behind us;
// the ship's axis is laid across the half-vector between the sun and the lens so a stripe of sunlight runs along
// its steel (nose up-left and towards us, the engines away, down the orbit).
const ORB = (() => {
  const RMm = 1737400, A = 60000, th = 15.3 * Math.PI / 180;
  const C = [0, -RMm + (RMm + A) * Math.cos(th), (RMm + A) * Math.sin(th)];
  const e = new THREE.Vector3(0, 0.0523, -0.9986).normalize();
  const up = new THREE.Vector3(0, Math.cos(th), Math.sin(th));
  const right = new THREE.Vector3().crossVectors(e, up).normalize();
  const up2 = new THREE.Vector3().crossVectors(right, e).normalize();
  // aim: the Earth right of centre and a little high; the limb below it, a band of the Moon along the bottom
  const aim = e.clone().addScaledVector(right, -Math.tan(4.0 * Math.PI / 180)).addScaledVector(up2, -Math.tan(1.5 * Math.PI / 180)).normalize();
  const D = 270;
  const shipC = new THREE.Vector3(...C).addScaledVector(aim, D).addScaledVector(right, -D * Math.tan(5.2 * Math.PI / 180)).addScaledVector(up2, D * Math.tan(0.6 * Math.PI / 180));
  const sun = new THREE.Vector3(0.954, 0.156, 0.256).normalize();
  const toCam = aim.clone().negate();
  const h = sun.clone().add(toCam).normalize();
  // the axis: up-left and towards the lens, then made (nearly) perpendicular to h
  const ax = new THREE.Vector3().addScaledVector(right, -0.62).addScaledVector(up2, 0.55).addScaledVector(toCam, 0.56).normalize();
  ax.addScaledVector(h, -0.85 * ax.dot(h)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
  // a roll about its axis so that the name faces us
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.6));
  const origin = shipC.clone().sub(new THREE.Vector3(0, 60.3, 0).applyQuaternion(q));
  return { C, e, up2, right, aim, shipC, q, origin, D };
})();
const v3a = (v) => [v.x, v.y, v.z];

export const SHOTS_S = [
  siteShot({ name: 'orbit', f0: 60.0, f1: 63.4, moon: 'orbit', chain: false,
    fan: { apex: [0, 0], dir: 0, half: Math.PI },
    camS: (F, u) => {
      // drifting slowly right and down: the ship slides a little against the Earth
      const k = easeIO(u), C = new THREE.Vector3(...ORB.C).addScaledVector(ORB.right, lerp(-3, 4, k)).addScaledVector(ORB.up2, lerp(1.5, -1.5, k));
      return { pos: v3a(C), target: v3a(C.clone().addScaledVector(ORB.aim, ORB.D)), focal: lerp(175, 182, k), near: 20 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, v3a(ORB.shipC)), fstop: 11 }),
    shadowS: () => ({ center: v3a(ORB.shipC), radius: 18, depth: 120 }),
    envS: () => v3a(ORB.shipC.clone().addScaledVector(ORB.aim, -24)),
    dyn: {
      shipAt: () => ({ pos: v3a(ORB.origin), quat: ORB.q }),
      shipOverride: (F) => ({ h: 5, legs: 0, hatch: 0, plunger: 0, give: 0, ground: false, thrust: 0.55 * smooth(61.3, 61.9, F) * (1 + 0.05 * Math.sin(F * 47)) }),
    },
    nMax: 5 }),
  // the ship coming down on its engines: from high in the black sky to just above the ground, the Earth waiting
  // on the horizon behind it (a long lens from 290 m)
  siteShot({ name: 'descent', f0: 63.4, f1: 68.3,
    camS: (F, u) => {
      const s = SHIP_TOP(F), k = smooth(66.2, 68.3, F);
      const t = lerp3(s, [s[0] * 0.55, s[1], s[2] - 40], k * 0.6);
      return { pos: FAR, target: t, focal: lerp(115, 135, easeIO(u)), near: 5 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, SHIP_TOP(F)), fstop: 8 }),
    shadowS: (F) => ({ center: [0, gy(0, 0) + 12, 0], radius: 70, depth: 600 }),
    envS: (F) => [8, M.shipH(F) + 12, 8], nMax: 7 }),
  // touchdown: the blast skims the dust out in a fast, flat sheet; the feet touch; the engines cut — and the dust
  // simply falls away (there is no air to hold it)
  siteShot({ name: 'touchdown', f0: 68.3, f1: 71.8,
    camS: (F, u) => {
      const k = easeIO(u);
      return { pos: lerp3([-13.6, 1.0, 18.1], [-12.9, 0.9, 17.3], k), target: lerp3([0, 4.2, 0], [0, 3.6, 0], k), focal: 40, near: 0.3 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, [0, 3, 0]), fstop: 8 }),
    shadowS: () => ({ center: [0, 6, 0], radius: 22, depth: 160 }),
    envS: () => [-6, 2, 8], nMax: 7 }),
  // quiet: the ship stands on the Moon, the Earth beside it; the last grains have come down
  siteShot({ name: 'landed', f0: 71.8, f1: 75.0,
    camS: (F, u) => {
      const k = easeIO(u);
      return { pos: lerp3([30, 1.3, 230], [27, 1.25, 205], k), target: lerp3([1.5, 13.5, -30], [1.5, 13.2, -30], k), focal: lerp(90, 92, k), near: 5 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, [0, 12, 0]), fstop: 11 }),
    shadowS: () => ({ center: [0, 12, 0], radius: 45, depth: 400 }),
    envS: () => [8, 3, 8], nMax: 5 }),
  // the hatch: a little door in the skirt opens; a golf ball is pushed out and floats off over the Moon
  siteShot({ name: 'hatch', f0: 75.0, f1: 76.9,
    // close on the little door: it swings up, the plunger pops the ball out, and it sails straight at us — the low sun
    // over our shoulder, the dark steel behind it — growing until it nearly fills the lens; we drift aside as it comes
    camS: (F, u) => {
      const h = [2.13, gy(2.13, -2.13) + 4.17, -2.13], b = B1(F);
      const N = [0.7071, 0, -0.7071], SD = [0.7071, 0, 0.7071];
      const end = [3.262 + 0.5 * N[0] + 0.22 * SD[0], 4.175, -3.376 + 0.5 * N[2] + 0.22 * SD[2]];
      const k = easeIO(u);
      const pos = add3(end, add3(SD.map((x) => x * lerp(0.3, 0, k)), [0, lerp(-0.06, 0, k), 0]));
      const target = lerp3(add3(h, [0, 0.03, 0]), add3(b, [0, -0.005, 0]), easeIO(smooth(75.7, 76.55, F)) * 0.8);
      return { pos, target, focal: lerp(72, 36, easeIO(smooth(75.85, 76.9, F))), near: 0.02 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, F < 75.72 ? [2.13, 4.17, -2.13] : B1(F)), fstop: lerp(8, 5.6, smooth(75.8, 76.6, F)) }),
    shadowS: () => ({ center: [2.8, 4.1, -2.9], radius: 1.4, depth: 30 }),
    envS: () => [3.6, 4.2, -3.6], nMax: 7 }),
  // riding down with the ball: 1.25 m behind it and a hair below, looking at the Earth — two spheres the same size in
  // the black sky, the grey plain coming up under them; then we drop to the ground and pull back as it lands, and it
  // bounces up again right in front of the Earth, high and slow, rolls on and taps the first slate
  siteShot({ name: 'bounce', f0: 76.9, f1: 81.5,
    camS: (F, u) => {
      const b = B1(F);
      const E = [0, 0.0523, -0.9986];
      const az = lerp(-84.5, -88.5, easeIO(smooth(76.9, 78.2, F))) * Math.PI / 180, el = 1.9 * Math.PI / 180, D = 1.25;
      const U = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
      const ride = add3(b, U.map((x) => -x * D));
      const tA = add3(ride, norm3(add3(U, E)).map((x) => x * D));
      // on the ground
      const kB = easeIO(smooth(78.4, 81.5, F));
      const posB = lerp3([5.45, 0.30, -1.95], [5.75, 0.26, -2.35], kB);
      const t0 = [5.15, 0.24, -5.5], t1 = [6.45, 0.12, -6.95];
      const tB = lerp3(lerp3(t0, t1, easeIO(smooth(78.6, 81.3, F))), b, 0.6);
      const w = easeIO(smooth(77.85, 78.75, F));
      const pos = lerp3(ride, posB, w);
      pos[1] = Math.max(pos[1], gy(pos[0], pos[2]) + 0.2);
      return { pos, target: lerp3(tA, tB, w), focal: lerp(72, 95, w), near: 0.02 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, B1(F)) * lerp(1.12, 1, smooth(77.9, 78.8, F)), fstop: lerp(22, 8, smooth(77.9, 78.8, F)) }),
    shadowS: (F) => ({ center: lerp3([4.2, 1.6, -3.9], [5.8, 0.3, -6.2], smooth(77.2, 78.6, F)), radius: lerp(3.4, 2.2, smooth(77.2, 78.6, F)), depth: 24 }),
    envS: () => [5.5, 0.6, -5.0], nMax: 9 }),
  // the slates: twelve moon rocks on edge, each a little bigger, curving away; the last falls onto a plank
  siteShot({ name: 'slates', f0: 81.5, f1: 85.1,
    camS: (F, u) => {
      const k = easeIO(u);
      const a = [7.7, 0.22, -6.7], b = [9.6, 0.55, -9.4];
      const ta = [6.7, 0.08, -7.3], tb = [7.9, 0.3, -10.0];
      return { pos: lerp3(a, b, k), target: lerp3(ta, tb, easeIO(smooth(81.6, 85.1, F))), focal: 30, near: 0.05 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, lerp3([6.7, 0.08, -7.2], [7.9, 0.3, -9.6], smooth(81.6, 85.1, F))), fstop: 8 }),
    shadowS: () => ({ center: [7.3, 0.3, -8.3], radius: 2.6, depth: 20 }),
    envS: () => [7.4, 0.6, -8.3], nMax: 7 }),
  // the plank: the big slate lands on its raised end; the other end throws a hammer and a feather into the sky
  siteShot({ name: 'fling', f0: 85.1, f1: 86.3,
    camS: (F, u) => {
      const f = M.PLANK.fulcrum;
      return { pos: [f[0] + 2.3, 0.45, f[2] + 0.6], target: [f[0] - 0.05, 0.35 + 0.35 * easeIO(smooth(85.35, 86.3, F)), f[2] - 0.2], focal: 35, near: 0.05 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, M.PLANK.fulcrum), fstop: 8 }),
    shadowS: () => ({ center: [M.PLANK.fulcrum[0], 0.6, M.PLANK.fulcrum[2]], radius: 2.0, depth: 20 }),
    envS: () => [M.PLANK.fulcrum[0] + 0.5, 0.6, M.PLANK.fulcrum[2]], nMax: 9 }),
  // side by side they rise, hang, and fall together (no air: the feather keeps up with the hammer) — onto the plate;
  // the latch lets go, the driver whips down through the tee
  siteShot({ name: 'feather', f0: 86.3, f1: 88.9,
    camS: (F, u) => {
      const h = M.flyer('hammer', F).pos, fe = M.flyer('feather', F).pos, mid = lerp3(h, fe, 0.5);
      const k = easeIO(smooth(87.4, 88.3, F));
      const t = lerp3(add3(mid, [0, -0.1, 0]), [8.0, 0.25, -12.2], k);
      return { pos: lerp3([10.8, 0.9, -10.4], [10.3, 0.55, -10.9], easeIO(u)), target: t, focal: lerp(32, 30, k), near: 0.05 };
    },
    lensS: (F, u, c) => ({ focus: dist(c.pos, lerp3(M.flyer('hammer', F).pos, [8.1, 0.2, -12.4], smooth(87.4, 88.3, F))), fstop: 8 }),
    shadowS: () => ({ center: [8.0, 0.6, -12.0], radius: 2.4, depth: 20 }),
    envS: () => [8.6, 0.7, -11.6], nMax: 9 }),
  // the drive: 60 m behind the tee, a 560 mm lens full of Earth; a second later the ball climbs in from the bottom
  // of the frame and dwindles towards the dawn line
  siteShot({ name: 'drive', f0: 88.9, f1: 94.5,
    camS: (F, u) => {
      const T = M.TEE.ball, c = [T[0] + 0.32, gy(T[0] + 0.32, T[2] + 60) + 0.3, T[2] + 60];
      const el = lerp(2.86, 2.92, easeIO(u)) * Math.PI / 180, az = -0.12 * Math.PI / 180;
      const tg = [c[0] + Math.sin(az) * 1000, c[1] + Math.tan(el) * 1000, c[2] - Math.cos(az) * 1000];
      return { pos: c, target: tg, focal: 560, near: 2 };
    },
    lensS: () => ({ focus: 700, fstop: 22 }),
    shadowS: () => ({ center: [M.TEE.p[0], 0.5, M.TEE.p[2] + 1], radius: 3.0, depth: 20 }),
    dyn: { glint: (F) => smooth(90.3, 92.2, F) * 0.7 },
    envS: () => [M.TEE.p[0], 0.8, M.TEE.p[2] + 3], nMax: 7 }),
];
