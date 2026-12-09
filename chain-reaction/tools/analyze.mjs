// Inspect a bake: standing/fallen dominoes, fall times, keyframe counts
import fs from 'node:fs';
import * as THREE from 'three';
const base = process.argv[2] || 'bake/bake';
const idx = JSON.parse(fs.readFileSync(base + '.json'));
const vals = new Float32Array(fs.readFileSync(base + '.vals.bin').buffer.slice(0));
const frames = new Int32Array(fs.readFileSync(base + '.frames.bin').buffer.slice(0));
let fo = 0; const up = new THREE.Vector3(), q = new THREE.Quaternion();
const res = {};
const big = [];
for (const tr of idx.tracks) {
  const fr = frames.subarray(fo, fo + tr.n); fo += tr.n;
  const v = vals.subarray(tr.off, tr.off + tr.n * 7);
  big.push([tr.name, tr.n, fr[0], fr[tr.n - 1]]);
  if (!['growth', 'line', 'field', 'tail', 'book'].includes(tr.kind)) continue;
  const last = tr.n - 1;
  q.set(v[last * 7 + 3], v[last * 7 + 4], v[last * 7 + 5], v[last * 7 + 6]);
  up.set(0, 1, 0).applyQuaternion(q);
  const tilt = Math.acos(Math.min(1, up.y)) * 180 / Math.PI;
  let tFall = null;
  for (let k = 0; k < tr.n; k++) { q.set(v[k * 7 + 3], v[k * 7 + 4], v[k * 7 + 5], v[k * 7 + 6]); up.set(0, 1, 0).applyQuaternion(q); if (up.y < Math.cos(10 * Math.PI / 180)) { tFall = fr[k] / idx.hz; break; } }
  const r = res[tr.kind] ??= { n: 0, standing: [], fallTimes: [], tilts: [] };
  r.n++; if (tilt < 25) r.standing.push(tr.name); r.fallTimes.push(tFall); r.tilts.push(tilt);
  // displacement from start
  const dx = v[last * 7] - v[0], dz = v[last * 7 + 2] - v[2];
  if (Math.hypot(dx, dz) > 6) (r.moved ??= []).push(`${tr.name}:${Math.hypot(dx, dz).toFixed(1)}`);
}
for (const [k, r] of Object.entries(res)) {
  const ft = r.fallTimes.filter(x => x !== null);
  console.log(k, 'n', r.n, 'standing', r.standing.length, r.standing.slice(0, 20).join(','), 'fall', ft.length ? Math.min(...ft).toFixed(2) + '..' + Math.max(...ft).toFixed(2) : '-', 'moved>6cm', (r.moved || []).length, (r.moved || []).slice(0, 8).join(' '));
  const tl = r.tilts.slice().sort((a, b) => a - b); console.log('   final tilt deg  min', tl[0].toFixed(1), 'median', tl[tl.length >> 1].toFixed(1), 'max', tl[tl.length - 1].toFixed(1));
}
big.sort((a, b) => b[1] - a[1]);
console.log('largest tracks', big.slice(0, 12).map(b => `${b[0]}:${b[1]}kf[${(b[2] / idx.hz).toFixed(1)}-${(b[3] / idx.hz).toFixed(1)}s]`).join(' '));
const byKind = {}; for (const tr of idx.tracks) byKind[tr.kind] = (byKind[tr.kind] || 0) + tr.n; console.log('keyframes by kind', byKind);
