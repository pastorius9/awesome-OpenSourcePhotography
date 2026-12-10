// Trees of the valley: forests, hedgerow trees and lone field trees, placed around a per-shot centre from the
// same land-use functions the terrain is painted with (land.js). Instanced low-poly crowns (broadleaf, spruce,
// poplar) on trunks; denser and finer near the centre, coarser (bigger clumps) far away.
import * as THREE from 'three';
import * as L from '../layout.js';
import { tn, field, forest, corridor, clearHalf, roadDist } from './land.js';

const TAU = Math.PI * 2;
function crownGeo(kind) {
  let g;
  if (kind === 'spruce') {
    const parts = [];
    for (let k = 0; k < 4; k++) { const c = new THREE.ConeGeometry(1.0 - k * 0.2, 0.55, 9, 1, true); c.translate(0, 0.32 + k * 0.2, 0); parts.push(c); }
    g = mergeSimple(parts);
  } else {
    g = new THREE.IcosahedronGeometry(1, 1);
    if (kind === 'poplar') g.scale(0.45, 1.0, 0.45);
  }
  // lumpy silhouette + ambient occlusion in vertex colours (darker underneath and inside)
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = kind === 'spruce' ? 0.06 : 0.16;
    const d = 1 + n * (Math.sin(x * 5.1 + y * 3.3) * Math.sin(z * 4.7 - y * 2.1) + 0.6 * Math.sin(x * 11.3 - z * 9.1 + y * 7.7));
    x *= d; z *= d; if (kind !== 'spruce') y *= d;
    p.setXYZ(i, x, y, z);
    const yy = kind === 'spruce' ? y : (y + 1) / 2;
    const ao = 0.45 + 0.55 * Math.min(1, Math.max(0, yy * 1.1));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function mergeSimple(list) {
  let n = 0; for (const g of list) n += (g.index ? g.index.count : g.attributes.position.count);
  const pos = new Float32Array(n * 3); let o = 0;
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.set(g.attributes.position.array, o * 3); o += g.attributes.position.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.computeVertexNormals();
  return geo;
}

export function buildTrees({ max = 26000, skip = null } = {}) {
  const group = new THREE.Group(); group.name = 'trees';
  const kinds = ['broad', 'spruce', 'poplar'];
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.06, 0.045, 0.03), roughness: 0.9 });
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.16, 1, 6, 1, true); trunkGeo.translate(0, 0.5, 0);
  const sets = kinds.map((k) => {
    const crown = new THREE.InstancedMesh(crownGeo(k), crownMat, max);
    crown.castShadow = true; crown.receiveShadow = true; crown.count = 0; crown.frustumCulled = false;
    crown.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, max);
    trunk.castShadow = true; trunk.receiveShadow = true; trunk.count = 0; trunk.frustumCulled = false;
    group.add(crown, trunk);
    return { kind: k, crown, trunk };
  });
  const T = L.terrain();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), c = new THREE.Color();
  let key = '';
  // hash of integer cell → [0, 1)
  const h = (i, j, k = 0) => { let x = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  function place(cx, cz, R = 1400) {
    const k2 = `${cx.toFixed(0)},${cz.toFixed(0)},${R}`;
    if (k2 === key) return; key = k2;
    const cnt = [0, 0, 0];
    const add = (kind, x, z, H, r, tone) => {
      const S = sets[kind]; const i = cnt[kind]; if (i >= max) return; cnt[kind]++;
      const y = T.sample(x, z) - 0.3;
      e.set(0, h(x | 0, z | 0, 9) * TAU, 0); q.setFromEuler(e);
      const ch = kind === 1 ? H * 0.82 : kind === 2 ? H * 0.62 : H * 0.42;     // crown height (half for broad)
      const trunkH = kind === 1 ? H * 0.25 : kind === 2 ? H * 0.3 : H * 0.5;
      ps.set(x, y + (kind === 1 ? trunkH * 0.6 : trunkH + ch * (kind === 2 ? 0.95 : 0.85)), z);
      sc.set(r, ch, r);
      m.compose(ps, q, sc); S.crown.setMatrixAt(i, m);
      if (kind === 1) c.setRGB(0.035 * tone, 0.075 * tone, 0.04 * tone); else if (kind === 2) c.setRGB(0.07 * tone, 0.13 * tone, 0.035 * tone); else c.setRGB(0.065 * tone, 0.12 * tone, 0.03 * tone);
      S.crown.setColorAt(i, c);
      ps.set(x, y, z); sc.set(r * 0.5 + 0.4, trunkH + ch * 0.3, r * 0.5 + 0.4);
      m.compose(ps, q, sc); S.trunk.setMatrixAt(i, m);
    };
    // three rings of jittered cells: fine near the centre, coarse far away (bigger trees stand in for clumps)
    const levels = [[0, 260, 5.0, 1.0], [260, 650, 9.0, 1.35], [650, R, 18.0, 1.9]];
    for (const [r0, r1, cs, big] of levels) {
      const n = Math.ceil(r1 / cs);
      const ix0 = Math.floor(cx / cs) - n, iz0 = Math.floor(cz / cs) - n;
      for (let a = 0; a <= 2 * n; a++) for (let b = 0; b <= 2 * n; b++) {
        const ix = ix0 + a, iz = iz0 + b;
        const x = (ix + h(ix, iz, 1)) * cs, z = (iz + h(ix, iz, 2)) * cs;
        const d = Math.hypot(x - cx, z - cz);
        if (d < r0 || d >= r1) continue;
        if (z > -14 && z < 30 && Math.abs(x) < 22) continue;                    // the garden
        if (corridor(x, z) < clearHalf(z)) continue;                            // the line's fall zone
        if (roadDist(x, z).d < 9) continue;
        if (skip && skip(x, z)) continue;
        const alt = T.sample(x, z);
        if (alt > 1750) continue;
        const fo = forest(x, z) + 0.12 * Math.min(1, Math.max(0, (alt - 60) / 180));
        const rr = h(ix, iz, 3);
        let kind = -1, H = 0, r = 0;
        if (fo > 0.59) {
          if (rr > 0.92) continue;
          kind = (alt > 500 || tn(x / 300, z / 300) > 0.62) ? 1 : 0;
          H = (13 + 9 * h(ix, iz, 4)) * big; r = (kind === 1 ? 2.6 : 3.6 + 1.6 * h(ix, iz, 5)) * big;
        } else {
          const fi = field(x, z);
          if (fi.hedge < 2.6 * big && rr < 0.5) { kind = h(ix, iz, 6) < 0.15 ? 2 : 0; H = (9 + 7 * h(ix, iz, 4)) * big; r = (kind === 2 ? 2.3 : 3.0 + 1.4 * h(ix, iz, 5)) * big; }
          else if (rr < 0.0035 * cs * cs / 25) { kind = 0; H = 12 + 6 * h(ix, iz, 4); r = 4.5 + 2 * h(ix, iz, 5); }
        }
        if (kind < 0) continue;
        add(kind, x, z, H, r, 0.75 + 0.5 * h(ix, iz, 7));
      }
    }
    sets.forEach((S, k) => {
      S.crown.count = S.trunk.count = cnt[k];
      S.crown.instanceMatrix.needsUpdate = true; S.trunk.instanceMatrix.needsUpdate = true; S.crown.instanceColor.needsUpdate = true;
    });
    return cnt;
  }
  return { group, place };
}
