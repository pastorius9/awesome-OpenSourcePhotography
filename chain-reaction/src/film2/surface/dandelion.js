// A dandelion clock in a foothill meadow (metres; ~3 cm seed head on a 32 cm stem). ~120 seeds: brown achene,
// slender beak, feathery pappus. When the gust from the falling kilometre-tall slab arrives, the seeds let go one
// by one and sail off on the wind.
import * as THREE from 'three';
import { lin, tubeGeo } from './props.js';
import { OVL_LAYER } from '../post.js';

const TAU = Math.PI * 2;
function pappusTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.translate(128, 128);
  for (let i = 0; i < 90; i++) {
    const a = i / 90 * TAU + Math.random() * 0.03, l = 100 + Math.random() * 24;
    g.strokeStyle = `rgba(255,255,255,${0.55 + Math.random() * 0.35})`; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, 0);
    const bx = Math.cos(a) * l, by = Math.sin(a) * l;
    g.quadraticCurveTo(Math.cos(a + 0.05) * l * 0.5, Math.sin(a + 0.05) * l * 0.5, bx, by); g.stroke();
    // fine side hairs
    for (let k = 0; k < 7; k++) { const t = 0.35 + k * 0.09, px = bx * t, py = by * t, s = (k % 2 ? 1 : -1) * 0.6; g.lineWidth = 0.6; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a + s) * 9, py + Math.sin(a + s) * 9); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildDandelion({ pos = [-300, 0, 1550], gustAt = 46.7, wind = [-0.75, 0.25, -0.6], seed = 5 } = {}) {
  const group = new THREE.Group(); group.name = 'dandelion';
  group.position.set(...pos);
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // stem: gently curved, leaning a little
  const stemPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.004, 0.1, 0.002), new THREE.Vector3(0.012, 0.22, 0.0), new THREE.Vector3(0.018, 0.32, -0.004)];
  const stemCurve = new THREE.CatmullRomCurve3(stemPts);
  const stemMat = new THREE.MeshStandardMaterial({ color: lin(0.42, 0.5, 0.26), roughness: 0.5 });
  const stem = new THREE.Mesh(tubeGeo(stemCurve, 40, 0.0017, 10, (t) => 1.0 - 0.25 * t), stemMat); stem.castShadow = true; group.add(stem);
  const head = new THREE.Vector3(0.018, 0.322, -0.004);
  const rec = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 16, 12), new THREE.MeshStandardMaterial({ color: lin(0.55, 0.48, 0.32), roughness: 0.7 })); rec.position.copy(head); group.add(rec);
  // a couple of leaves at the base
  const leafMat = new THREE.MeshStandardMaterial({ color: lin(0.16, 0.32, 0.08), roughness: 0.6, side: THREE.DoubleSide });
  for (let k = 0; k < 5; k++) {
    const sh = new THREE.Shape(); sh.moveTo(0, 0);
    for (let i = 0; i <= 12; i++) { const t = i / 12; sh.lineTo(t * 0.14, 0.012 * Math.sin(t * Math.PI) * (1 + 0.5 * Math.sin(t * 40))); }
    for (let i = 12; i >= 0; i--) { const t = i / 12; sh.lineTo(t * 0.14, -0.012 * Math.sin(t * Math.PI) * (1 + 0.5 * Math.cos(t * 37))); }
    const lf = new THREE.Mesh(new THREE.ShapeGeometry(sh), leafMat); lf.rotation.set(-Math.PI / 2 + 0.35, k / 5 * TAU + 0.4, 0); group.add(lf);
  }
  // seeds on a Fibonacci sphere (not underneath, where the stem joins)
  const dirs = [];
  const N = 150;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    if (y < -0.72) continue;
    dirs.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const n = dirs.length;
  const acheneG = new THREE.CylinderGeometry(0.00045, 0.0002, 0.0034, 6); acheneG.translate(0, 0.0017, 0);
  const beakG = new THREE.CylinderGeometry(0.00011, 0.00011, 0.0078, 4); beakG.translate(0, 0.0034 + 0.0039, 0);
  const papG = new THREE.CircleGeometry(0.0052, 20); papG.rotateX(-Math.PI / 2);
  // cupped umbrella: lift the rim
  { const p = papG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.0112 + (x * x + z * z) * 28); } papG.computeVertexNormals(); }
  const achenes = new THREE.InstancedMesh(acheneG, new THREE.MeshStandardMaterial({ color: lin(0.30, 0.20, 0.10), roughness: 0.6 }), n);
  const beaks = new THREE.InstancedMesh(beakG, new THREE.MeshStandardMaterial({ color: lin(0.85, 0.84, 0.78), roughness: 0.5 }), n);
  const papMat = new THREE.MeshStandardMaterial({ map: pappusTexture(), color: 0xffffff, roughness: 0.6, transparent: true, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true, emissive: new THREE.Color(0.32, 0.31, 0.29) });
  // the pappus is see-through: it is drawn in the overlay pass, after the depth of field (see post.js), so that what
  // shows through it is the blurred background, not a sharp one; a second output carries its depth (a/z, a)
  papMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = 'layout(location = 1) out highp vec4 ovZ;\n' + sh.fragmentShader.replace(/\}\s*$/, '\tovZ = vec4(1.0 / max(vViewPosition.z, 1e-6), 1.0, 0.0, gl_FragColor.a);\n}\n');
  };
  const paps = new THREE.InstancedMesh(papG, papMat, n);
  paps.layers.set(OVL_LAYER); paps.userData.overlay = true;
  for (const im of [achenes, beaks, paps]) { im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; group.add(im); }
  const seeds = dirs.map((d) => ({ d, t0: gustAt + rnd() * 1.6 * (0.4 + 0.6 * (1 - (d.dot(new THREE.Vector3(...wind).normalize()) * 0.5 + 0.5))), v: 0.7 + rnd() * 0.8, up: 0.15 + rnd() * 0.35, sp: rnd() * TAU, tw: (rnd() - 0.5) * 3 }));
  const W = new THREE.Vector3(...wind).normalize();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  function pose(tau, S) {
    // the stem sways; harder in the gust
    const gust = Math.max(0, Math.min(1, (tau - gustAt + 0.3) / 0.6)) * Math.exp(-Math.max(0, tau - gustAt - 2) * 0.5);
    const sway = 0.006 * Math.sin(S * 1.7) + 0.003 * Math.sin(S * 4.3) + gust * (0.012 + 0.006 * Math.sin(tau * 9));
    group.rotation.set(W.z * sway, 0, -W.x * sway);
    seeds.forEach((sd, i) => {
      const t = tau - sd.t0;
      const base = p.copy(sd.d).multiplyScalar(0.0030).add(head);
      if (t <= 0) {
        q.setFromUnitVectors(Y, sd.d);
        // shiver in the gust before letting go
        if (tau > gustAt - 0.3) { q2.setFromAxisAngle(new THREE.Vector3(sd.d.z, 0, -sd.d.x).normalize(), 0.08 * Math.sin(tau * 31 + i) * gust); q.premultiply(q2); }
      } else {
        // free: carried by the wind (in the group's frame, roughly), slowly righting its parachute upwards
        const dist = sd.v * (t - 0.6 * (1 - Math.exp(-t / 0.6)));
        base.addScaledVector(W, dist).add(new THREE.Vector3(0, sd.up * t + 0.02 * Math.sin(t * 3 + sd.sp), 0.0));
        base.x += 0.03 * Math.sin(t * 2.1 + sd.sp) * t; base.z += 0.03 * Math.cos(t * 1.7 + sd.sp) * t;
        const right = Math.min(1, t / 0.9);
        const d = sd.d.clone().lerp(Y, right).normalize();
        q.setFromUnitVectors(Y, d); q2.setFromAxisAngle(Y, sd.tw * t); q.multiply(q2);
      }
      m.compose(base, q, one);
      achenes.setMatrixAt(i, m); beaks.setMatrixAt(i, m); paps.setMatrixAt(i, m);
    });
    achenes.instanceMatrix.needsUpdate = beaks.instanceMatrix.needsUpdate = paps.instanceMatrix.needsUpdate = true;
  }
  return { group, pose, head: () => group.localToWorld(head.clone()), headLocal: head };
}
