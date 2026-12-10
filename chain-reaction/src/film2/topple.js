// Toppling-domino kinematics shared by every line in the film (the kitchen table line and the growing line).
// Each slab pivots about its front-bottom edge. Before it touches the next slab it falls freely (rigid-body ODE,
// normalised so one table serves every size); once it leans on the next slab its angle is slaved to that slab's
// angle through the contact geometry:  h_i·sin(θ_i − φ) = D·cos φ − Δy·sin φ − t_{i+1}
// (D, Δy: pivot-to-pivot offsets along and above the line, t: the next slab's thickness, φ: its angle).
import * as THREE from 'three';

// free fall of a slab of height 1 and thickness tR about its front edge, g = 1, from θ = θ0 with θ' = w0.
function fallTable(tR, th0, w0, thEnd = Math.PI / 2) {
  const k = 1.5 / (1 + tR * tR);
  const acc = (th) => k * (Math.sin(th) - tR * Math.cos(th));
  const T = [0], TH = [th0], W = [w0];
  let t = 0, th = th0, w = w0;
  const dt = 1e-3;
  while (th < thEnd && t < 60) {
    // RK4
    const k1t = w, k1w = acc(th);
    const k2t = w + 0.5 * dt * k1w, k2w = acc(th + 0.5 * dt * k1t);
    const k3t = w + 0.5 * dt * k2w, k3w = acc(th + 0.5 * dt * k2t);
    const k4t = w + dt * k3w, k4w = acc(th + dt * k3t);
    th += dt / 6 * (k1t + 2 * k2t + 2 * k3t + k4t); w += dt / 6 * (k1w + 2 * k2w + 2 * k3w + k4w); t += dt;
    T.push(t); TH.push(th); W.push(w);
  }
  const at = (tt) => {
    if (tt <= 0) return th0 + w0 * tt;
    const i = Math.min(T.length - 2, Math.floor(tt / dt));
    const u = Math.min(1, (tt - T[i]) / dt);
    return TH[i] + (TH[i + 1] - TH[i]) * u;
  };
  const timeTo = (ang) => { let lo = 0, hi = TH.length - 1; if (ang >= TH[hi]) return T[hi]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TH[m] < ang) lo = m; else hi = m; } return T[lo] + (ang - TH[lo]) / (TH[hi] - TH[lo]) * dt; };
  const rateAt = (tt) => { const i = Math.max(0, Math.min(W.length - 1, Math.round(tt / dt))); return W[i]; };
  return { at, timeTo, rateAt, end: T[T.length - 1] };
}

// slabs: [{ h, t, w, D (pivot distance to the next), dy (next pivot height − this), ... }]
// sched: { T0, C: [contact times] } — C[i] = time slab i touches slab i+1 (last: time it lands)
// opts.first: { th0, w0 } gentle start of slab 0; opts.push: normalised initial rate of every later slab
export class ToppleLine {
  constructor(slabs, C, T0, { first = { th0: 0.0, w0: 0.35 }, push = 1.25, landAngle = null, g: opts_g = null } = {}) {
    this.s = slabs; this.n = slabs.length; this.C = C; this.T0 = T0;
    this.tables = [];
    this.thc = [];
    for (let i = 0; i < this.n; i++) {
      const a = slabs[i], b = slabs[i + 1];
      const tR = a.t / a.h;
      const tab = i === 0 ? fallTable(tR, first.th0, first.w0) : fallTable(tR, 0, push);
      // free-fall contact angle with the next slab (φ = 0): h sin θ = D − t_next (gap), clamped
      let thc;
      if (b) thc = Math.asin(Math.min(0.98, Math.max(0.02, (a.D - b.t) / a.h)));
      else thc = landAngle ?? (Math.PI / 2 - Math.asin(Math.min(0.5, a.t / a.h)) * 0);
      this.thc.push(thc);
      this.tables.push({ tab, tc: tab.timeTo(thc) });
    }
    // C = null: physical schedule — every slab falls in its real time tc·sqrt(h/g) (seconds of "line time")
    if (!C) {
      C = []; let t = T0;
      for (let i = 0; i < this.n; i++) { t += this.tables[i].tc * Math.sqrt(slabs[i].h / (opts_g ?? 9.81)); C.push(t); }
      this.C = C;
    }
    this.T = [T0]; for (let i = 0; i < this.n - 1; i++) this.T.push(C[i]);
  }
  // contact angle of slab i leaning on slab i+1 at angle phi
  lean(i, phi) {
    const a = this.s[i], b = this.s[i + 1];
    const v = (a.D * Math.cos(phi) - a.dy * Math.sin(phi) - b.t) / a.h;
    return phi + Math.asin(Math.max(-1, Math.min(1, v)));
  }
  // free-fall angle of slab i at time t (t within [T_i, C_i]); also beyond C_i for the last slab
  free(i, t) {
    const { tab, tc } = this.tables[i];
    const d = this.C[i] - this.T[i];
    const tau = (t - this.T[i]) / d * tc;
    return tab.at(Math.min(tau, tab.end));
  }
  // angular rate (rad per film second) of a free-falling slab
  freeRate(i, t) { const { tab, tc } = this.tables[i]; const d = this.C[i] - this.T[i]; return tab.rateAt((t - this.T[i]) / d * tc) * tc / d; }
  // angles of every slab at time t; pre(i, t) may override the angle of a slab before it falls (wobble)
  angles(t, out = new Float64Array(this.n), pre = null) {
    let k = -1;
    for (let i = 0; i < this.n; i++) if (t >= this.T[i]) k = i;
    for (let i = this.n - 1; i > k; i--) out[i] = pre ? pre(i, t) : 0;
    if (k < 0) return out;
    if (k === this.n - 1) out[k] = Math.min(this.free(k, t), this.thc[k]);
    else out[k] = t < this.C[k] ? this.free(k, t) : this.thc[k];
    for (let i = k - 1; i >= 0; i--) out[i] = this.lean(i, out[i + 1]);
    return out;
  }
}

// pose of a slab: pivot (front-bottom edge centre) p, heading psi (rad from +z towards +x), angle th
const _qy = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0);
export function slabQuat(psi, th, q = new THREE.Quaternion()) {
  _qy.setFromAxisAngle(_ay, psi); _qx.setFromAxisAngle(_ax, th);
  return q.copy(_qy).multiply(_qx);
}
// a point given in the slab's local frame (x across, y up, z forward; slab occupies z ∈ [−t, 0]) → world
export function slabPoint(px, py, pz, psi, th, lx, ly, lz, out = new THREE.Vector3()) {
  const c = Math.cos(th), s = Math.sin(th);
  const y1 = ly * c - lz * s, z1 = ly * s + lz * c;
  const cp = Math.cos(psi), sp = Math.sin(psi);
  return out.set(px + lx * cp + z1 * sp, py + y1, pz - lx * sp + z1 * cp);
}
