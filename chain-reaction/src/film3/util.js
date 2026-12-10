// Small shared helpers for the third film: easing, vectors as arrays, camera moves, clocks.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const easeIO = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const easeOut = (t) => { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
export const easeIn = (t) => { t = clamp(t); return t * t * t; };
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const v3 = (v) => [v.x, v.y, v.z];
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// deterministic random numbers
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// a clock from speed knots [[F, speed], …] (speed linear between knots), t = t0 at F = knots[0][0]
export function rateClock(knots, t0 = 0) {
  return (F) => {
    let t = t0;
    if (F < knots[0][0]) return t0 + (F - knots[0][0]) * knots[0][1];
    for (let i = 0; i < knots.length - 1; i++) {
      const [a, ra] = knots[i], [b, rb] = knots[i + 1];
      if (F <= a) break;
      const e = Math.min(F, b), x = e - a, k = (rb - ra) / (b - a);
      t += ra * x + 0.5 * k * x * x;
    }
    const [l, rl] = knots[knots.length - 1];
    if (F > l) t += (F - l) * rl;
    return t;
  };
}
// inverse of a monotone clock (bisection over [a, b])
export function invert(fn, v, a, b) { for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (fn(m) < v) a = m; else b = m; } return (a + b) / 2; }

// monotone cubic through knots [[x, y], …] (Fritsch–Carlson)
export function mono(knots) {
  const n = knots.length, x = knots.map(k => k[0]), y = knots.map(k => k[1]);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] > 0 ? 2 / (1 / d[i - 1] + 1 / d[i]) : 0;
  return (F) => {
    if (F <= x[0]) return y[0] + m[0] * (F - x[0]);
    if (F >= x[n - 1]) return y[n - 1] + m[n - 1] * (F - x[n - 1]);
    let i = 0; while (F > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (F - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
// smooth spline through 3-vectors keyed by time [[t, [x, y, z]], …] (Catmull-Rom, clamped)
export function path3(keys) {
  const ts = keys.map(k => k[0]), ps = keys.map(k => k[1]);
  return (t) => {
    if (t <= ts[0]) return ps[0].slice();
    if (t >= ts[ts.length - 1]) return ps[ps.length - 1].slice();
    let i = 0; while (t > ts[i + 1]) i++;
    const p0 = ps[Math.max(0, i - 1)], p1 = ps[i], p2 = ps[i + 1], p3 = ps[Math.min(ps.length - 1, i + 2)];
    const u = (t - ts[i]) / (ts[i + 1] - ts[i]), u2 = u * u, u3 = u2 * u;
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
    return out;
  };
}

// critically damped follow of a moving point (an operator keeping it in frame)
export function follow(fn, F, lag = 0.25, n = 12) {
  let w = 0; const acc = [0, 0, 0];
  for (let i = 0; i < n; i++) { const t = F - lag * 2.5 * i / n; const k = Math.exp(-i / n * 2.5); const p = fn(t); acc[0] += p[0] * k; acc[1] += p[1] * k; acc[2] += p[2] * k; w += k; }
  return [acc[0] / w, acc[1] / w, acc[2] / w];
}
// hand-held shake after an impact at t0 (decaying, deterministic)
export function shake(t, t0, amp, decay = 5) {
  const x = t - t0; if (x < 0) return [0, 0, 0];
  const e = amp * Math.exp(-x * decay);
  return [e * Math.sin(x * 71 + 1.3) * Math.sin(x * 13), e * Math.sin(x * 83 + 0.4), e * Math.sin(x * 59 + 2.1) * Math.cos(x * 17)];
}
// a slow hand-held drift (breathing camera operator), amplitude a
export function drift(t, a, seed = 0) {
  return [a * (Math.sin(t * 0.71 + seed) * 0.6 + Math.sin(t * 1.93 + seed * 2.1) * 0.25), a * (Math.sin(t * 0.53 + seed * 1.7) * 0.5 + Math.sin(t * 2.31 + seed) * 0.2), a * (Math.sin(t * 0.61 + seed * 0.3) * 0.5)];
}

// a ballistic arc from p0 to p1 peaking at height apexY (y up), gravity g: { T, v, at(t) }
export function arc(p0, p1, apexY, g = 9.81) {
  const a = Math.max(apexY, p0[1] + 1e-6, p1[1] + 1e-6);
  const vy = Math.sqrt(2 * g * (a - p0[1]));
  const t1 = vy / g, t2 = Math.sqrt(2 * (a - p1[1]) / g), T = t1 + t2;
  const v = [(p1[0] - p0[0]) / T, vy, (p1[2] - p0[2]) / T];
  return { p0: p0.slice(), p1: p1.slice(), v, T, g, at(t) { return [p0[0] + v[0] * t, p0[1] + v[1] * t - 0.5 * g * t * t, p0[2] + v[2] * t]; }, vel(t) { return [v[0], v[1] - g * t, v[2]]; } };
}
// a ballistic arc from p0 to p1 taking time T
export function arcT(p0, p1, T, g = 9.81) {
  const v = [(p1[0] - p0[0]) / T, (p1[1] - p0[1]) / T + 0.5 * g * T, (p1[2] - p0[2]) / T];
  return { p0: p0.slice(), p1: p1.slice(), v, T, g, at(t) { return [p0[0] + v[0] * t, p0[1] + v[1] * t - 0.5 * g * t * t, p0[2] + v[2] * t]; }, vel(t) { return [v[0], v[1] - g * t, v[2]]; } };
}

// a chain of motion segments on one clock: [{ T, at(t) → [x,y,z], vel?(t) }, …] → { T, at(t), seg(t) }
export function chain(segs) {
  const t0 = []; let s = 0; for (const g of segs) { t0.push(s); s += g.T; }
  return {
    T: s, t0, segs,
    seg(t) { let i = 0; while (i < segs.length - 1 && t >= t0[i + 1]) i++; return { i, u: t - t0[i], g: segs[i] }; },
    at(t) { if (t <= 0) return segs[0].at(0); if (t >= s) return segs[segs.length - 1].at(segs[segs.length - 1].T); const q = this.seg(t); return q.g.at(q.u); },
  };
}
// rolling along a straight line from p0 to p1 with speed decaying from v0 (rolling resistance k, 1/s)
export function roll(p0, p1, v0, k = 1.2) {
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  // distance s(t) = v0/k (1 − e^{−kt}); time to cover L
  const sMax = v0 / k, T = L < sMax * 0.999 ? -Math.log(1 - L * k / v0) / k : 1e9;
  return { T, L, at(t) { const sd = Math.min(L, v0 / k * (1 - Math.exp(-k * t))); const u = sd / (L || 1); return [lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u), lerp(p0[2], p1[2], u)]; }, speed(t) { return v0 * Math.exp(-k * t); } };
}
export const still = (p, T = 1e9) => ({ T, at: () => p.slice() });
