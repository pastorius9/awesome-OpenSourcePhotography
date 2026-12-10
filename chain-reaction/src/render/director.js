// The film: time remapping (slow motion ramps keyed to physics marks), shot list, camera moves,
// focus pulls, lighting cues (sunset → bulb), titles and fades.
import * as THREE from 'three';
import * as L from '../layout.js';

export const FPS = 30;
const SENSOR = 2.4;    // vertical film gate, cm (same as Post.params.sensor)
const COC = 0.0025;    // acceptable circle of confusion on the sensor, cm
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (u) => u * u * (3 - 2 * u);
const easeIO = (u) => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
const vlerp = (a, b, t) => a.clone().lerp(b, t);

// smooth value noise for handheld camera drift
function noise1(x, seed) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { const s = Math.sin((n + seed * 101.3) * 127.1) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}
const fbm1 = (x, seed) => noise1(x, seed) * 0.6 + noise1(x * 2.1, seed + 7) * 0.3 + noise1(x * 4.3, seed + 13) * 0.1;

// Camera placed on a sphere around subject point c: azimuth az (0 = in front, +z side; positive = to the
// right), elevation el, at the distance that makes the frame `h` cm tall at the subject for focal length f.
function orbit(c, az, el, h, f) {
  const d = h * f / SENSOR;
  return c.clone().add(V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d));
}
// f-number that keeps `depth` cm (total) acceptably sharp around the focus distance d for focal length f
function fNumber(f, d, depth) {
  const m = f / Math.max(d - f, 1e-3);
  return clamp(depth * m * m / (2 * COC * (1 + m)), 2.0, 22);
}

export function makeDirector(bake) {
  const M = bake.marks;
  const S0 = -0.6;           // the world is frozen at this sim time during the opening
  const INTRO = 9.6;         // seconds of opening before the release
  const S_END = 33.4;
  const HOLD = 3.2;          // seconds after S_END (hold + fade)
  // ── slow-motion map: speed (sim seconds per film second) as a function of sim time ──
  const keys = [
    [S0, 0.55], [0.0, 0.55], [0.3, 0.8], [1.2, 0.8], [1.42, 0.2], [1.66, 0.2], [1.78, 0.5], [2.13, 0.5], [2.45, 0.95],
    [2.8, 1.45], [5.8, 1.45], [6.3, 1.0], [6.6, 1.0], [7.6, 1.3], [9.4, 1.3], [10.5, 0.9], [11.0, 0.5], [11.45, 0.38], [12.05, 0.45], [12.25, 0.8],
    [12.45, 1.0], [13.18, 1.0], [13.27, 0.28], [13.42, 0.28], [13.5, 1.0], [14.6, 1.0], [15.0, 1.0], [17.8, 1.0],
    [18.18, 0.3], [18.3, 0.11], [18.5, 0.11], [18.62, 0.38], [18.9, 0.72], [19.3, 0.8], [22.35, 0.8], [22.6, 0.62],
    [24.3, 0.62], [24.41, 0.22], [24.62, 0.22], [24.9, 0.5], [25.8, 0.8], [27.0, 1.0], [S_END + 1, 1.0],
  ];
  function speed(S) {
    if (S <= keys[0][0]) return keys[0][1];
    for (let i = 0; i + 1 < keys.length; i++) {
      const [a, va] = keys[i], [b, vb] = keys[i + 1];
      if (S <= b) return lerp(va, vb, ease((S - a) / (b - a)));
    }
    return keys[keys.length - 1][1];
  }
  const dS = 0.0005, tabS = [], tabF = [];
  let F = INTRO;
  for (let S = S0; S <= S_END + 1e-9; S += dS) { tabS.push(S); tabF.push(F); F += dS / speed(S + dS / 2); }
  const F_END = tabF[tabF.length - 1];
  const DURATION = F_END + HOLD;
  function simAt(Ff) {
    if (Ff <= INTRO) return S0;
    if (Ff >= F_END) return S_END + (Ff - F_END);
    let lo = 0, hi = tabF.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tabF[m] <= Ff) lo = m; else hi = m; }
    return lerp(tabS[lo], tabS[hi], (Ff - tabF[lo]) / (tabF[hi] - tabF[lo]));
  }
  function filmAt(S) {
    if (S <= S0) return INTRO;
    const i = Math.min(tabS.length - 1, Math.max(0, Math.round((S - S0) / dS)));
    return tabF[i];
  }

  // ── subject helpers ──
  const tmp = new Float32Array(7);
  const pos = (name, S) => { const tr = bake.get(name); bake.sample(tr, Math.max(0, S), tmp); return V(tmp[0], tmp[1], tmp[2]); };
  const avgPos = (name, S, w = 0.12, n = 7) => { const acc = V(0, 0, 0); for (let i = 0; i < n; i++) acc.add(pos(name, S + w * (i / (n - 1) - 0.5))); return acc.multiplyScalar(1 / n); };
  // wave front along the domino line: time each domino passes 25° of tilt
  const tiltTime = (name) => {
    const tr = bake.get(name); const q0 = new THREE.Quaternion(); bake.sample(tr, 0, tmp); q0.set(tmp[3], tmp[4], tmp[5], tmp[6]);
    for (let S = 0; S < bake.duration; S += 0.01) {
      bake.sample(tr, S, tmp); const q = new THREE.Quaternion(tmp[3], tmp[4], tmp[5], tmp[6]);
      if (2 * Math.acos(Math.min(1, Math.abs(q.dot(q0)))) > 25 * Math.PI / 180) return S;
    }
    return Infinity;
  };
  const lineFall = L.LINE_DOMINOES.map((d, i) => ({ t: tiltTime(`line${i}`), p: V(d.x, 0, d.z) })).filter(e => isFinite(e.t));
  for (const tr of bake.tracks.values()) tr.cur = 0;
  function lineFront(S) {
    if (S <= lineFall[0].t) return lineFall[0].p.clone();
    for (let i = 0; i + 1 < lineFall.length; i++) if (S <= lineFall[i + 1].t) return vlerp(lineFall[i].p, lineFall[i + 1].p, (S - lineFall[i].t) / (lineFall[i + 1].t - lineFall[i].t));
    return lineFall[lineFall.length - 1].p.clone();
  }

  // ── shots ──
  // { name, s0/s1 (sim-time cut points) or f0/f1 (film time, for the frozen opening), cam(u, S, F) }
  // cam returns { pos, target, focal (cm), focusPoint?, fstop? | depth? (cm of sharpness), shake }
  const PEND = L.PENDULUM, GR = L.GROWTH, FU = L.FUNNEL, H = L.HELIX;
  const lineZ = 87.15;
  const shots = [
    { name: 'opening', f0: 0, f1: 4.6, cam: (u) => {
      // macro along the rainbow line, the row of dominoes receding toward the bright window
      const e = easeIO(u);
      const x = lerp(79, 73, e);
      const p = V(x + 12.5, 3.0, lineZ + 6.2);
      return { pos: p, target: V(x, 2.2, lineZ), focal: 5.0, focusPoint: V(x + 5.5, 2.6, lineZ), depth: 4, shake: 0.5 };
    } },
    { name: 'reveal', f0: 4.6, f1: INTRO - 0.35, cam: (u) => {
      const e = easeIO(u);
      const p = vlerp(V(215, 165, 265), V(-86, 92, 18), e);
      const t = vlerp(V(-15, 30, -30), V(-136, 71, -50), smooth(0.1, 1.0, u));
      return { pos: p, target: t, focal: lerp(3.6, 6.0, e), depth: lerp(260, 30, e), shake: 0.7 };
    } },
    { name: 'release', f0: INTRO - 0.35, s1: 0.30, cam: (u) => {
      const c = V(-139.8, 70.6, -50);
      const p = orbit(c, lerp(0.52, 0.47, u), 0.12, 13, 7.0);
      return { pos: p, target: c, focal: 7.0, focusPoint: V(-141.2, 68.8, -50), depth: 4, shake: 0.35 };
    } },
    { name: 'growth', s0: 0.30, s1: 1.40, cam: (u, S) => {
      const e = easeIO(u);
      const c = V(lerp(-136.5, -113, e), lerp(68.6, 76.5, e), -50);
      const p = orbit(c, lerp(0.62, 0.5, e), lerp(0.18, 0.1, e), lerp(11, 27, e), 6.0);
      return { pos: p, target: c, focal: 6.0, depth: lerp(5, 14, e), shake: 0.8 };
    } },
    { name: 'marble-hit', s0: 1.40, s1: 1.76, cam: (u, S) => {
      const c = V(-101.5, 79.4, -50);
      const p = orbit(c, lerp(0.38, 0.33, u), 0.10, 14, 7.0);
      return { pos: p, target: c, focal: 7.0, focusPoint: V(-99.4, 81.3, -50), depth: 5, shake: 0.4 };
    } },
    { name: 'plinko', s0: 1.76, s1: 2.32, cam: (u, S) => {
      const m = avgPos('marble', S, 0.1);
      const c = V(-88.5, lerp(74.5, 68.5, u), -50);
      const p = orbit(c, 0.16, 0.06, 21, 6.5);
      return { pos: p, target: vlerp(c, m, 0.2), focal: 6.5, focusPoint: V(m.x, m.y, -49.6), depth: 6, shake: 0.5 };
    } },
    { name: 'zig-1', s0: 2.32, s1: 3.56, cam: (u, S) => {
      const m = avgPos('marble', S, 0.2, 9);
      const c = m.clone().add(V(0.8, 0.4, 0));
      const p = orbit(c, 0.55, 0.2, 7.5, 6.5);
      return { pos: p, target: c, focal: 6.5, focusPoint: m, depth: 3, shake: 0.8 };
    } },
    { name: 'zig-2', s0: 3.56, s1: 5.0, cam: (u, S) => {
      // low, looking along the second channel: the marble rolls toward the lens
      const m = avgPos('marble', S, 0.2, 9);
      const p = V(-108, 51.5, -40.5);
      return { pos: p, target: vlerp(V(-62, 46.6, -50), m, 0.6), focal: 8.0, focusPoint: m, depth: 4, shake: 0.5 };
    } },
    { name: 'zig-3', s0: 5.0, s1: 6.38, cam: (u, S) => {
      const m = avgPos('marble', S, 0.25, 9);
      const c = m.clone().add(V(3.5, 0.5, 0));
      const p = orbit(c, lerp(0.30, 0.42, u), 0.26, lerp(8, 11, u), 5.5);
      return { pos: p, target: c, focal: 5.5, focusPoint: m, depth: 5, shake: 0.8 };
    } },
    { name: 'funnel-high', s0: 6.38, s1: 9.5, cam: (u, S) => {
      const c = V(FU.cx, FU.yRim - 3, FU.cz);
      const m = avgPos('marble', S, 0.05, 5);
      const p = orbit(c, lerp(-0.42, 0.38, easeIO(u)), lerp(0.86, 0.74, u), 25, 5.5);
      // the camera holds on the funnel (the marble circles inside the frame); focus rides the marble's depth
      return { pos: p, target: c.clone().setY(lerp(c.y, m.y, 0.3)), focal: 5.5, focusPoint: m, depth: 12, shake: 0.6 };
    } },
    { name: 'funnel-close', s0: 9.5, s1: 11.38, cam: (u, S) => {
      const c = V(FU.cx, FU.yNeck + 1.5, FU.cz);
      const m = avgPos('marble', S, 0.04, 5);
      const p = orbit(c, lerp(0.55, 0.8, u), lerp(0.62, 0.55, u), 14, 6.5);
      return { pos: p, target: c.clone().setY(lerp(c.y, m.y, 0.3)), focal: 6.5, focusPoint: c.clone().setY(m.y), depth: 6, shake: 0.5 };
    } },
    { name: 'drop', s0: 11.38, s1: 12.42, cam: (u, S) => {
      const c = V(lerp(-15, -11, u), lerp(21, 17.5, u), -38);
      const p = orbit(c, lerp(0.42, 0.36, u), 0.12, 20, 6.0);
      const m = pos('marble', S);
      return { pos: p, target: vlerp(c, m, 0.15), focal: 6.0, focusPoint: V(lerp(-14, -6, smooth(0.3, 0.8, u)), lerp(21, 17, smooth(0.3, 0.8, u)), -38), depth: 9, shake: 0.6 };
    } },
    { name: 'gears', s0: 12.42, s1: 13.22, cam: (u, S) => {
      const c = V(3.2, 57.5, -36);
      const p = orbit(c, lerp(0.22, 0.3, u), lerp(0.04, 0.08, u), 23, 6.0);
      return { pos: p, target: c, focal: 6.0, focusPoint: V(3.5, 58, -34.6), depth: 8, shake: 0.5 };
    } },
    { name: 'newton', s0: 13.22, s1: 13.5, cam: (u, S) => {
      const c = V(24.8, 29.6, -38);
      const p = orbit(c, lerp(0.44, 0.40, u), 0.13, 9, 7.0);
      return { pos: p, target: c, focal: 7.0, focusPoint: V(25.5, 29.4, -38), depth: 6, shake: 0.35 };
    } },
    { name: 'xylophone', s0: 13.5, s1: 14.75, cam: (u, S) => {
      const b = avgPos('newton5', S, 0.12, 7);
      const c = b.clone().add(V(2.0, -1.2, 0));
      const p = orbit(c, -0.42, 0.42, 15, 6.0);
      return { pos: p, target: c, focal: 6.0, focusPoint: b, depth: 7, shake: 0.8 };
    } },
    { name: 'helix', s0: 14.75, s1: 17.92, cam: (u, S) => {
      // a slow arc around the helix; the frame drifts down with the ball (its height only: the camera does
      // not chase the ball around the spiral), focus on the near half of the helix
      const b = avgPos('newton5', S, 0.7, 11);
      const a = lerp(-0.6, 0.5, easeIO(u));
      const p = V(H.cx + Math.cos(a + 0.9) * 42, lerp(H.yTop + 16, H.yBot + 10, easeIO(u)), H.cz + Math.sin(a + 0.9) * 42);
      const ty = lerp(lerp(H.yTop - 2, H.yBot + 2, easeIO(u)), b.y, 0.5);
      const axis = V(H.cx, ty, H.cz);
      const fp = axis.clone().addScaledVector(p.clone().sub(axis).setY(0).normalize(), H.R * 0.45);
      return { pos: p, target: axis, focal: 5.5, focusPoint: fp, depth: 22, shake: 0.6 };
    } },
    { name: 'jump', s0: 17.92, s1: 18.56, cam: (u, S) => {
      const p = vlerp(V(152, 15, 6), V(150, 16, 9), u);
      const b = pos('newton5', S);
      return { pos: p, target: vlerp(V(112, 8, 6), b, 0.3), focal: 3.6, fstop: 5.6, focusPoint: V(113, 8, 8), shake: 0.5 };
    } },
    { name: 'books', s0: 18.56, s1: 19.3, cam: (u, S) => {
      const p = vlerp(V(140, 13, 88), V(138, 12, 90), u);
      return { pos: p, target: V(112, 6.5, 60), focal: 5.0, fstop: 5.6, focusPoint: V(113, 6, 62), shake: 0.6 };
    } },
    { name: 'line', s0: 19.3, s1: 22.62, cam: (u, S) => {
      const w = lineFront(S + 0.12);
      // travel direction from a wide central difference, held steady once the wave reaches the field
      const sA = Math.min(S - 0.25, lineFall[lineFall.length - 1].t - 0.9), sB = Math.min(S + 0.45, lineFall[lineFall.length - 1].t - 0.2);
      const dir = lineFront(sB).sub(lineFront(sA)).setY(0);
      if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
      dir.normalize();
      const side = V(-dir.z, 0, dir.x); // left of the travel direction
      const p = w.clone().addScaledVector(dir, 14).addScaledVector(side, -24).add(V(0, 7.5, 0));
      return { pos: p, target: w.clone().addScaledVector(dir, -3).add(V(0, 2.2, 0)), focal: 5.0, fstop: 4.0, focusPoint: w.clone().add(V(0, 2.4, 0)), shake: 1.2 };
    } },
    { name: 'field', s0: 22.62, s1: 24.38, cam: (u, S) => {
      const e = easeIO(u);
      const p = vlerp(V(-70, 32, 112), V(6, 172, 118), e);
      const t = vlerp(V(-58, 0, 40), V(2, 0, 38), e);
      return { pos: p, target: t, focal: lerp(4.2, 4.8, e), fstop: 6.0, focusPoint: t, shake: 0.8 };
    } },
    { name: 'switch', s0: 24.38, s1: 24.82, cam: (u, S) => {
      const c = V(74.6, 2.8, 40);
      const p = orbit(c, lerp(0.78, 0.72, u), 0.24, 9.5, 6.0);
      return { pos: p, target: c, focal: 6.0, focusPoint: V(75.7, 3.0, 40), depth: 7, shake: 0.4 };
    } },
    { name: 'bulb', s0: 24.82, s1: 27.0, cam: (u, S) => {
      const c = V(L.BULB.x - 1, L.BULB.y - 7, L.BULB.z - 6);
      const p = orbit(c, lerp(0.40, 0.28, easeIO(u)), lerp(0.02, 0.09, u), lerp(26, 32, u), 6.0);
      return { pos: p, target: c, focal: 6.0, focusPoint: V(L.BULB.x, L.BULB.y - 1, L.BULB.z), depth: 16, shake: 0.4 };
    } },
    { name: 'finale', s0: 27.0, s1: 99, cam: (u, S, F) => {
      const uu = clamp((F - filmAt(27.0)) / (DURATION - filmAt(27.0)), 0, 1);
      const e = easeIO(uu);
      const p = vlerp(V(4, 74, 118), V(62, 168, 290), e);
      const t = vlerp(V(-4, 0, 40), V(-14, 22, -10), e);
      return { pos: p, target: t, focal: lerp(5.0, 3.8, e), focusPoint: vlerp(V(-4, 2, 40), V(-10, 20, -10), e), depth: lerp(60, 400, e), shake: 0.6 };
    } },
  ];
  // resolve film-time ranges
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (s.f0 === undefined) s.f0 = filmAt(s.s0);
    if (s.f1 === undefined) s.f1 = s.s1 >= 99 ? DURATION + 1 : filmAt(s.s1);
  }
  for (let i = 0; i + 1 < shots.length; i++) shots[i].f1 = shots[i + 1].f0;

  // ── per-frame state ──
  // forceShot: evaluate that shot's camera even slightly outside its range (motion-blur samples never cross a cut)
  function frame(Ff, forceShot = null) {
    const S = simAt(Ff);
    const shot = (forceShot && shots.find(s => s.name === forceShot)) || shots.find(s => Ff >= s.f0 && Ff < s.f1) || (Ff < 0 ? shots[0] : shots[shots.length - 1]);
    const u = clamp((Ff - shot.f0) / Math.max(1e-6, shot.f1 - shot.f0), 0, 1);
    const c = shot.cam(u, S, Ff);
    // handheld drift (fraction of subject distance)
    const dist = c.pos.distanceTo(c.target);
    const k = (c.shake ?? 1) * dist * 0.0022;
    const sh = V(fbm1(Ff * 0.7, 1), fbm1(Ff * 0.7, 2), fbm1(Ff * 0.7, 3)).multiplyScalar(k);
    const pos_ = c.pos.clone().add(sh);
    const tgt = c.target.clone().add(V(fbm1(Ff * 0.5, 4), fbm1(Ff * 0.5, 5), fbm1(Ff * 0.5, 6)).multiplyScalar(k * 0.6));
    const fp = c.focusPoint || c.target;
    const focus = pos_.distanceTo(fp);
    const fstop = c.fstop ?? fNumber(c.focal, focus, c.depth ?? focus * 0.1);
    // lighting cues
    const sOn = M.switch_on;
    const dusk = smooth(16, 26, S);
    const bulbT = S - sOn;
    let bulb = 0;
    if (bulbT > 0) {
      const warm = smooth(0, 0.22, bulbT);
      const flick = 1 - 0.55 * Math.exp(-(((bulbT - 0.07) / 0.02) ** 2)) - 0.35 * Math.exp(-(((bulbT - 0.16) / 0.025) ** 2)) - 0.2 * Math.exp(-(((bulbT - 0.31) / 0.03) ** 2));
      bulb = warm * flick * (1 + 0.012 * fbm1(Ff * 9, 11));
    }
    const fadeIn = smooth(0.0, 1.4, Ff), fadeOut = 1 - smooth(DURATION - 2.2, DURATION - 0.1, Ff);
    const title = smooth(0.9, 1.9, Ff) * (1 - smooth(3.4, 4.2, Ff));
    return {
      F: Ff, S, shot: shot.name, u,
      cam: { pos: pos_.toArray(), target: tgt.toArray(), focal: c.focal, fov: null },
      dof: { focus, fstop, focal: c.focal },
      dusk, bulb, fade: fadeIn * fadeOut, title,
      sunCenter: c.target.clone(), sunRadius: clamp(dist * 1.25 + 30, 70, 230),
    };
  }
  return { frame, simAt, filmAt, speedAt: speed, shots, DURATION, INTRO, frames: Math.ceil(DURATION * FPS), FPS };
}
