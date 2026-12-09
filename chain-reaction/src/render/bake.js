// Loads the simulator's bake (keyframes recorded only on change) and samples any track at any time.
export class Bake {
  static async load(base) {
    const [index, vals, frames, ev] = await Promise.all([
      fetch(base + '.json').then(r => r.json()),
      fetch(base + '.vals.bin').then(r => r.arrayBuffer()),
      fetch(base + '.frames.bin').then(r => r.arrayBuffer()),
      fetch(base + '.events.json').then(r => r.json()),
    ]);
    return new Bake(index, new Float32Array(vals), new Int32Array(frames), ev);
  }
  constructor(index, vals, frames, ev) {
    this.index = index; this.hz = index.hz; this.duration = index.duration; this.marks = index.marks;
    this.events = ev.events; this.rolls = ev.rolls;
    this.tracks = new Map();
    let fo = 0;
    for (const tr of index.tracks) {
      const f = frames.subarray(fo, fo + tr.n);
      const v = vals.subarray(tr.off, tr.off + tr.n * 7);
      fo += tr.n;
      this.tracks.set(tr.name, { name: tr.name, kind: tr.kind, meta: tr.meta, f, v, cur: 0 });
    }
  }
  byKind(kind) { return [...this.tracks.values()].filter(t => t.kind === kind); }
  get(name) { return this.tracks.get(name); }
  // sample track at time t → out[7] (x,y,z,qx,qy,qz,qw)
  sample(tr, t, out) {
    const fr = t * this.hz, f = tr.f, v = tr.v, n = f.length;
    if (n === 1 || fr <= f[0]) { for (let i = 0; i < 7; i++) out[i] = v[i]; return out; }
    if (fr >= f[n - 1]) { const o = (n - 1) * 7; for (let i = 0; i < 7; i++) out[i] = v[o + i]; return out; }
    let k = tr.cur;
    if (k >= n - 1 || f[k] > fr) k = 0;
    if (f[k + 1] <= fr) {
      // gallop forward, then binary search
      let lo = k, hi = n - 1;
      if (hi - lo > 8 && f[lo + 8] > fr) hi = lo + 8;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m] <= fr) lo = m; else hi = m; }
      k = lo;
    }
    tr.cur = k;
    const a = k * 7, b = a + 7, u = (fr - f[k]) / (f[k + 1] - f[k]);
    for (let i = 0; i < 3; i++) out[i] = v[a + i] + (v[b + i] - v[a + i]) * u;
    // nlerp quaternion (keyframes are ≤ 1/240 s apart while moving)
    let qx = v[b + 3], qy = v[b + 4], qz = v[b + 5], qw = v[b + 6];
    if (v[a + 3] * qx + v[a + 4] * qy + v[a + 5] * qz + v[a + 6] * qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
    let x = v[a + 3] + (qx - v[a + 3]) * u, y = v[a + 4] + (qy - v[a + 4]) * u, z = v[a + 5] + (qz - v[a + 5]) * u, w = v[a + 6] + (qw - v[a + 6]) * u;
    const l = Math.hypot(x, y, z, w) || 1;
    out[3] = x / l; out[4] = y / l; out[5] = z / l; out[6] = w / l;
    return out;
  }
}
