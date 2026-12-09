// The "domino crossing" on the country road: level-crossing barriers with alternating red lamps, a crossbuck made
// of two dominoes, warning signs (a falling-domino pictogram), and a small red car that stops, waits, and drives on
// under the fallen giant. Schedule in film time F (see CROSS).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as L from '../layout.js';
import { ROAD, roadPoint } from './land.js';
import { lin } from './props.js';
import { dominoMaterial } from './dominoes.js';

const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
export const CROSS = {
  barrierU: 56, lane: 1.65,
  lampsOn: 35.15, armDown: [35.7, 37.0], armUp: [40.85, 41.55],
  car: { u0: 83, v0: 12.0, stopF: 38.4, stopU: 61.2, goF: 41.3, acc: 5.2 },
  honk: [41.35, 41.7],
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// the car's arc position (u, m along the road, east +) at film time F; westbound
export function carU(F) {
  const c = CROSS.car;
  const T = 2 * (c.u0 - c.stopU) / c.v0, F0 = c.stopF - T;      // uniform deceleration from v0 to rest
  if (F < F0) return c.u0 + c.v0 * (F0 - F);
  if (F < c.stopF) { const t = c.stopF - F; return c.stopU + 0.5 * (c.v0 / T) * t * t; }
  if (F < c.goF) return c.stopU;
  const t = F - c.goF; return c.stopU - 0.5 * c.acc * t * t * (t < 3 ? 1 : 1) - Math.max(0, t - 3) * 0;
}
export function carPose(F) {
  const u = carU(F), p = roadPoint(u, CROSS.lane);
  const T = L.terrain();
  return { x: p.x, y: T.sample(p.x, p.z), z: p.z, yaw: Math.atan2(-p.tx, -p.tz), u };
}

function signTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const tri = (r) => { g.beginPath(); g.moveTo(128, 128 - r); g.lineTo(128 + r * 0.866, 128 + r * 0.5); g.lineTo(128 - r * 0.866, 128 + r * 0.5); g.closePath(); };
  g.lineJoin = 'round';
  g.fillStyle = '#c4161c'; tri(122); g.fill();
  g.fillStyle = '#f4f1e8'; tri(92); g.fill();
  // pictogram: three dominoes, the first falling onto the second
  g.fillStyle = '#111';
  const dom = (x, y, w, h, a) => { g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-w, -h, w, h); g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(-w / 2, -h * 0.74, w * 0.2, 0, 7); g.fill(); g.beginPath(); g.arc(-w / 2, -h * 0.26, w * 0.2, 0, 7); g.fill(); g.restore(); g.fillStyle = '#111'; };
  dom(98, 176, 14, 44, 0.75);
  dom(134, 176, 18, 58, 0.0);
  dom(174, 176, 24, 78, 0.0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function car() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.035, 0.03), roughness: 0.32, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.12, metalness: 1.0 });
  const glass = new THREE.MeshPhysicalMaterial({ color: lin(0.05, 0.06, 0.07), roughness: 0.05, metalness: 0.0, clearcoat: 1.0, envMapIntensity: 1.4 });
  const rubber = new THREE.MeshStandardMaterial({ color: lin(0.035, 0.035, 0.035), roughness: 0.85 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 0.0, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: lin(0.5, 0.02, 0.02), emissive: new THREE.Color(1, 0.03, 0.02), emissiveIntensity: 0.0, roughness: 0.3 });
  // body: rounded lower shell + glass house + roof; local +z forward, x across, y up
  const body = sh(new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.72, 3.62, 5, 0.26), paint)); body.position.y = 0.69; g.add(body);
  const hood = sh(new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.3, 1.2, 4, 0.14), paint)); hood.position.set(0, 0.98, 1.05); hood.rotation.x = 0.07; g.add(hood);
  const cabin = sh(new THREE.Mesh(new RoundedBoxGeometry(1.44, 0.56, 1.86, 5, 0.2), glass)); cabin.position.set(0, 1.27, -0.32); g.add(cabin);
  const roof = sh(new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.1, 1.66, 4, 0.05), paint)); roof.position.set(0, 1.56, -0.36); g.add(roof);
  for (const z of [0.52, -1.2]) for (const x of [-0.69, 0.69]) { const p = sh(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.56, 0.08), paint)); p.position.set(x, 1.27, z); p.rotation.x = z > 0 ? -0.35 : 0.25; g.add(p); }
  for (const z of [1.86, -1.86]) { const b = sh(new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.12, 0.12, 3, 0.05), chrome)); b.position.set(0, 0.5, z); g.add(b); }
  const wheelG = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 24); wheelG.rotateZ(Math.PI / 2);
  const capG = new THREE.CylinderGeometry(0.17, 0.17, 0.21, 20); capG.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const z of [1.18, -1.18]) for (const x of [-0.76, 0.76]) {
    const w = sh(new THREE.Mesh(wheelG, rubber)); w.position.set(x, 0.31, z); g.add(w);
    const c = new THREE.Mesh(capG, chrome); w.add(c); wheels.push(w);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 20, Math.PI), paint); arch.rotation.y = Math.PI / 2; arch.position.set(x * 1.03, 0.36, z); g.add(arch);
  }
  for (const x of [-0.55, 0.55]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 20), chrome); rim.position.set(x, 0.86, 1.83); g.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.105, 20), lampMat); lens.position.set(x, 0.86, 1.835); g.add(lens);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.03), tailMat); tail.position.set(x * 1.12, 0.86, -1.82); g.add(tail);
  }
  return { group: g, wheels, tailMat, lampMat, body };
}

function barrier(side) {
  // side: +1 = post on the left of the eastward direction (serves westbound traffic), −1 = the other
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: lin(0.9, 0.9, 0.88), roughness: 0.5 });
  const grey = new THREE.MeshStandardMaterial({ color: lin(0.35, 0.36, 0.37), roughness: 0.45, metalness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: lin(0.02, 0.02, 0.02), roughness: 0.5 });
  // drive housing + pivot
  const box = sh(new THREE.Mesh(new RoundedBoxGeometry(0.42, 1.05, 0.42, 3, 0.05), grey)); box.position.y = 0.52; g.add(box);
  const pivot = new THREE.Group(); pivot.position.set(0, 0.92, 0); g.add(pivot);
  // red/white striped arm along local +x (towards the road centre)
  const armLen = 4.6;
  const stripeTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 8; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f2f0ea' : '#c8141b'; x.fillRect(i * 32, 0, 32, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const arm = sh(new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.09, 0.06), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.45 })));
  arm.position.x = armLen / 2 + 0.1; pivot.add(arm);
  const cw = sh(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.14), grey)); cw.position.x = -0.35; pivot.add(cw);
  // signal post: crossbuck of two little dominoes, two red lamps under black hoods
  const post = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.3, 10), white)); post.position.set(0, 1.65, -0.55); g.add(post);
  const dm = dominoMaterial({ vals: [1, 1], scale: 1.1 });
  for (const a of [0.7, -0.7]) { const d = sh(new THREE.Mesh(new RoundedBoxGeometry(0.2, 1.1, 0.04, 2, 0.015), dm)); d.position.set(0, 3.0, -0.52); d.rotation.z = a; g.add(d); }
  const lamps = [];
  for (const x of [-0.32, 0.32]) {
    const hood = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.2, 18, 1, true, -Math.PI / 2, Math.PI), black)); hood.rotation.x = Math.PI / 2; hood.position.set(x, 2.25, -0.45); g.add(hood);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.24, 24), black); back.position.set(x, 2.25, -0.56); g.add(back);
    const m = new THREE.MeshStandardMaterial({ color: lin(0.25, 0.01, 0.01), emissive: new THREE.Color(1.0, 0.05, 0.02), emissiveIntensity: 0, roughness: 0.25 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), m); lamp.rotation.x = Math.PI / 2; lamp.position.set(x, 2.25, -0.55); g.add(lamp);
    lamps.push(m);
  }
  const bar = sh(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.05), black)); bar.position.set(0, 2.25, -0.58); g.add(bar);
  return { group: g, pivot, lamps };
}

export function buildCrossing() {
  const group = new THREE.Group(); group.name = 'crossing';
  const T = L.terrain();
  // local +x of a barrier points across the road towards the centre line, local +z faces the oncoming traffic;
  // wb: serves westbound traffic (stands east of the line, faces east)
  const place = (o, u, lane, wb) => {
    const p = roadPoint(u, lane);
    o.position.set(p.x, T.sample(p.x, p.z), p.z);
    o.rotation.y = wb ? Math.atan2(p.tx, p.tz) : Math.atan2(-p.tx, -p.tz);
    return o;
  };
  const bW = barrier(1), bE = barrier(-1);
  // westbound traffic stops east of the line (u > 0); its barrier stands on the right-hand verge (lane +4.3)
  place(bW.group, CROSS.barrierU, 4.35, true); group.add(bW.group);
  place(bE.group, -CROSS.barrierU, -4.35, false); group.add(bE.group);
  // warning signs 140 m out on both sides
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture(), transparent: true, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshStandardMaterial({ color: lin(0.5, 0.5, 0.5), roughness: 0.4, metalness: 0.8 });
  for (const [u, lane, w] of [[150, 4.4, true], [-150, -4.4, false]]) {
    const s = new THREE.Group();
    const pole = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 8), poleMat)); pole.position.y = 1.15; s.add(pole);
    const plate = sh(new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), signMat)); plate.position.set(0, 2.15, -0.04); s.add(plate);
    place(s, u, lane, w); group.add(s);
  }
  const c = car(); group.add(c.group);
  // lamps alternate at 1 Hz while the crossing is closed
  function pose(F) {
    const closed = F >= CROSS.lampsOn && F < CROSS.armUp[1] + 0.6;
    const ph = ((F - CROSS.lampsOn) * 1.1) % 1;
    for (const b of [bW, bE]) {
      b.lamps[0].emissiveIntensity = closed ? (ph < 0.5 ? 9 : 0.4) * smooth(0, 0.08, ph < 0.5 ? ph : ph - 0.5) : 0;
      b.lamps[1].emissiveIntensity = closed ? (ph >= 0.5 ? 9 : 0.4) * smooth(0, 0.08, ph >= 0.5 ? ph - 0.5 : ph) : 0;
      const down = smooth(CROSS.armDown[0], CROSS.armDown[1], F) * (1 - smooth(CROSS.armUp[0], CROSS.armUp[1], F));
      b.pivot.rotation.z = (1 - down) * Math.PI / 2 * 0.98;
    }
    const cp = carPose(F);
    c.group.position.set(cp.x, cp.y, cp.z); c.group.rotation.y = cp.yaw;
    const v = (carU(F - 0.02) - carU(F + 0.02)) / 0.04;
    for (const w of c.wheels) w.rotation.x = -(cp.u / 0.31);
    const braking = F > CROSS.car.stopF - 2.6 && F < CROSS.car.goF + 0.1;
    c.tailMat.emissiveIntensity = braking ? 6 : 0.6;
    c.lampMat.emissiveIntensity = 2.0;
    return { car: cp, v };
  }
  return { group, pose, car: c, barriers: [bW, bE] };
}
