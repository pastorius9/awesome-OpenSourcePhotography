// Dense-polyline path with arc-length parameterisation.
// Used for every scripted rolling path (rails, helix, chutes) and for laying out domino lines.
import * as THREE from 'three';

const _v = new THREE.Vector3();

export class Path {
  constructor(points, ups) {
    this.p = points;            // THREE.Vector3[] (dense)
    this.u = ups;               // THREE.Vector3[] track "up" (unit) per point
    this.s = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) this.s[i] = this.s[i - 1] + points[i].distanceTo(points[i - 1]);
    this.length = this.s[points.length - 1];
  }

  // segments: {type:'line', a:[x,y,z], b:[x,y,z], bank?}
  //           {type:'arc', c:[x,z], r, a0, a1, y0, y1, bank?}  angles in radians, point = c + r(cos a, sin a) in x/z
  // bank: angle (rad) the track normal leans toward the curve centre (arcs) or around tangent (lines)
  static fromSegments(segs, step = 0.1) {
    const pts = [], ups = [];
    for (const sg of segs) {
      let n;
      if (sg.type === 'line') {
        const a = new THREE.Vector3(...sg.a), b = new THREE.Vector3(...sg.b);
        n = Math.max(2, Math.ceil(a.distanceTo(b) / step));
        for (let i = 0; i <= n; i++) {
          if (pts.length && i === 0) continue;
          pts.push(a.clone().lerp(b, i / n));
          ups.push(new THREE.Vector3(0, 1, 0));
        }
      } else if (sg.type === 'loop') {
        // vertical loop in the y/z plane: point = (x0→x1, yc + r sin a, zc + r cos a), track normal points to the centre
        const len = Math.abs(sg.a1 - sg.a0) * sg.r;
        n = Math.max(8, Math.ceil(len / step));
        for (let i = 0; i <= n; i++) {
          if (pts.length && i === 0) continue;
          const t = i / n, a = sg.a0 + (sg.a1 - sg.a0) * t;
          const tt = t * t * (3 - 2 * t);
          pts.push(new THREE.Vector3(sg.x0 + (sg.x1 - sg.x0) * tt, sg.yc + sg.r * Math.sin(a), sg.zc + sg.r * Math.cos(a)));
          ups.push(new THREE.Vector3(0, -Math.sin(a), -Math.cos(a)));
        }
      } else if (sg.type === 'arc') {
        const len = Math.abs(sg.a1 - sg.a0) * sg.r;
        n = Math.max(4, Math.ceil(len / step));
        const bank = sg.bank || 0;
        for (let i = 0; i <= n; i++) {
          if (pts.length && i === 0) continue;
          const t = i / n, a = sg.a0 + (sg.a1 - sg.a0) * t;
          const x = sg.c[0] + sg.r * Math.cos(a), z = sg.c[1] + sg.r * Math.sin(a);
          const y = sg.y0 + (sg.y1 - sg.y0) * t;
          pts.push(new THREE.Vector3(x, y, z));
          // up vector leaning toward the centre by `bank`
          const inward = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
          ups.push(new THREE.Vector3(0, 1, 0).multiplyScalar(Math.cos(bank)).addScaledVector(inward, Math.sin(bank)).normalize());
        }
      }
    }
    // smooth the up vectors a little so banking blends between segments
    const sm = ups.map(u => u.clone());
    const K = Math.max(1, Math.round(0.6 / step));
    for (let i = 0; i < ups.length; i++) {
      const acc = new THREE.Vector3();
      for (let j = -K; j <= K; j++) acc.add(ups[Math.min(ups.length - 1, Math.max(0, i + j))]);
      sm[i] = acc.normalize();
    }
    return new Path(pts, sm);
  }

  _idx(s) {
    if (s <= 0) return [0, 0];
    if (s >= this.length) return [this.p.length - 2, 1];
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    return [lo, (s - this.s[lo]) / (this.s[lo + 1] - this.s[lo])];
  }
  at(s, out = new THREE.Vector3()) {
    const [i, f] = this._idx(s);
    if (s > this.length) { // extrapolate along final tangent
      const t = this.tangent(this.length);
      return out.copy(this.p[this.p.length - 1]).addScaledVector(t, s - this.length);
    }
    if (s < 0) { const t = this.tangent(0); return out.copy(this.p[0]).addScaledVector(t, s); }
    return out.copy(this.p[i]).lerp(this.p[i + 1], f);
  }
  tangent(s, out = new THREE.Vector3()) {
    const [i] = this._idx(Math.min(Math.max(s, 0), this.length));
    return out.copy(this.p[i + 1]).sub(this.p[i]).normalize();
  }
  up(s, out = new THREE.Vector3()) {
    const [i, f] = this._idx(Math.min(Math.max(s, 0), this.length));
    return out.copy(this.u[i]).lerp(this.u[i + 1], f).normalize();
  }
  // slope term: d(height)/ds
  dyds(s) { return this.tangent(s, _v).y; }
  // nearest arc length to a point (brute force, fine for setup work)
  project(p) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.p.length; i++) { const d = this.p[i].distanceToSquared(p); if (d < bd) { bd = d; best = i; } }
    return this.s[best];
  }
}

// Rail centre-line for a ball of radius rb riding on two rails (radius rr) whose contact
// points sit at angle beta from the bottom of the ball. side = -1 | +1
export function railOffsetPath(path, rb, rr, beta, side, step = 0.25) {
  const pts = [];
  const T = new THREE.Vector3(), U = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3();
  const n = Math.ceil(path.length / step);
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * path.length;
    path.at(s, P); path.tangent(s, T); path.up(s, U);
    // make U orthogonal to T
    U.addScaledVector(T, -U.dot(T)).normalize();
    B.crossVectors(T, U).normalize();
    const d = rb + rr;
    pts.push(P.clone().addScaledVector(B, side * d * Math.sin(beta)).addScaledVector(U, -d * Math.cos(beta)));
  }
  return pts;
}
