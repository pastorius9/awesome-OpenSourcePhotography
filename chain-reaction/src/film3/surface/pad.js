// The launch site, 1.2 km down the valley from the house (surface set, metres): the hardstand, the tower, the
// water tower, and the rocket TEASPOON-1. (Placeholder geometry until the launch module fills it in.)
import * as THREE from 'three';
import * as L from '../../film2/layout.js';

export const PAD = { x: 40, z: 1170, r: 120, y: 0 };
let flattened = false;
// level the valley floor under the pad (the heightmap's texels are 94 m: a few around the site)
export function flattenPad() {
  if (flattened) return; flattened = true;
  const T = L.terrain(), N = T.N, SZ = T.SZ;
  const h0 = T.sample(PAD.x, PAD.z);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) - 0.5) * SZ, z = (j / (N - 1) - 0.5) * SZ;
    const d = Math.hypot(x - PAD.x, z - PAD.z);
    if (d > 420) continue;
    const w = d < 220 ? 1 : 1 - (d - 220) / 200;
    T.data[j * N + i] = T.data[j * N + i] * (1 - w) + h0 * w;
  }
  PAD.y = T.sample(PAD.x, PAD.z);
}

export async function buildPad(ctx) {
  flattenPad();
  const g = new THREE.Group(); g.name = 'pad';
  g.position.set(PAD.x, PAD.y, PAD.z);
  const mat = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, metalness: 0.6, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 120, 32), mat); body.position.y = 60 + 4; body.castShadow = true; g.add(body);
  const base = new THREE.Mesh(new THREE.BoxGeometry(80, 4, 80), new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9 })); base.position.y = 2; base.receiveShadow = true; base.castShadow = true; g.add(base);
  return { group: g, pose() {}, probes() { return []; } };
}
