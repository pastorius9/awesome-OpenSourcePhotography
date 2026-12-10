// The launch site, 1.2 km down the valley from the house (surface set, metres): the hardstand, the tower, the
// water tower, and the rocket TEASPOON-1 (see ../launch/pad.js). Here: where it is, and the levelled ground under it.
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
