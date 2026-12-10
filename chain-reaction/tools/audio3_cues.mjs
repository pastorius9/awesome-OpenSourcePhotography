// CHAIN REACTION II — ONE SMALL PUSH (the third film): export what the sound designer needs, in screen time — the
// listener (camera) path, the clock rate (slow motion), the places the film is in, and every sounding event: from
// the modules' own event lists and closed-form motions, and for the strike from the bowling bake (its contacts read
// off the baked bodies). Runs the director in node.
//   node tools/audio3_cues.mjs [out=out/audio3/cues.json]
//
// cam:    [F, S, speed, shot, px, py, pz, fx, fy, fz, rx, ry, rz, focal, fade] at HZ — position in metres in the frame
//         of the shot's set, forward and right unit vectors, S the shot's own clock, speed = dS/dF
// events: { F, kind, loc, … } — loc: the place the sound is in (kitchen, garden, bowling, diner, lcc, pad, orbit,
//         moon); p: where (metres, the frame `cam` is in for that place's shots); a: 0…1 loudness hint within its
//         kind; i/j: indices; rate: the place's clock rate when it is slowed. Continuous sounds are <kind>_on/_off
//         pairs; cut: true marks an on/off that is the picture cutting to or away from the place (the sound itself
//         goes on in the world).
// locs:   the places in screen time, from the shot list (act: the part of the film).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (p) => import(ROOT + '/src/' + p);
// the strike's bake: state.js fetches it in the browser; hand it the file, so the shots that follow the pins see it
const BAKE = JSON.parse(fs.readFileSync(ROOT + '/src/film3/bake/bowl.json', 'utf8'));
{ const BS = await mod('film3/bowling/state.js'), f0 = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => BAKE });
  try { await BS.loadBake(); } finally { globalThis.fetch = f0; } }
const TL = await mod('film3/timeline.js');
const DIR = await mod('film3/director.js');
const L = await mod('film2/layout.js');
const BL = await mod('film3/bowling/layout.js');
const DN = await mod('film3/diner/layout.js');
const LC = await mod('film3/lcc/layout.js');
const LL = await mod('film3/launch/layout.js');
const M = await mod('film3/moon/layout.js');
const { shipState } = await mod('film3/moon/ship.js');
const { groundY } = await mod('film3/moon/ground.js');
const { siteW } = await mod('film3/sets/space.js');
const out = process.argv[2] || 'out/audio3/cues.json';
fs.mkdirSync(path.dirname(out), { recursive: true });

// each set's units (metres per unit), as its builder declares them
const UNITS = Object.fromEntries(['surface', 'bowling', 'diner', 'space'].map((k) => {
  const m = /\bunits:\s*([\d.]+)/.exec(fs.readFileSync(`${ROOT}/src/film3/sets/${k}.js`, 'utf8'));
  if (!m) throw new Error(`no units in sets/${k}.js`);
  return [k, +m[1]];
}));
const dir = DIR.makeDirector(UNITS);
const FPS = TL.FPS, DUR = TL.DURATION, SH = dir.shots;
// (two shots share the name 'roll': find shots by time, as the director does)
const shotAt = (F) => { const i = SH.findIndex((s) => F >= s.f0 && F < s.f1); return i < 0 ? SH.length - 1 : i; };
const clockOf = (s) => (F) => (s.S ? s.S(F, (F - s.f0) / (s.f1 - s.f0)) : TL.worldTime(F));
// where a shot is (its acoustic place): its set, and on the surface its own flags (the ones the set lights it by)
const placeOf = (s) => (s.set === 'space' ? (s.moon === 'orbit' ? 'orbit' : 'moon') : s.set !== 'surface' ? s.set
  : s.lcc ? 'lcc' : s.interior ? 'kitchen' : s.plume ? 'pad' : 'garden');
const F_BOWL = Math.min(...SH.filter((s) => s.set === 'bowling').map((s) => s.f0));
const F_SPACE = Math.max(...SH.filter((s) => s.set === 'space').map((s) => s.f1));
const actOf = (s) => (s.set !== 'surface' ? s.set : s.lcc ? 'lcc' : s.f0 < F_BOWL ? 'home' : s.f0 >= F_SPACE ? 'ending' : 'launch');
const shots = SH.map((s) => ({ name: s.name, f0: s.f0, f1: s.f1, set: s.set, loc: placeOf(s) }));
const locs = [];
for (const s of SH) {
  const name = placeOf(s), act = actOf(s), l = locs[locs.length - 1];
  if (l && l.name === name && l.act === act) l.f1 = s.f1; else locs.push({ name, f0: s.f0, f1: s.f1, act });
}

// ── small helpers ──
const R = (x, d = 4) => +x.toFixed(d);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mag = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = mag(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const rateOf = (clk, F) => (clk(F + 1e-3) - clk(F - 1e-3)) / 2e-3;
// the first x in [a, b] where pred holds (scanning by step, then bisecting the step that crosses)
function first(pred, a, b, step, what) {
  let x = a; while (x <= b && !pred(x)) x += step;
  if (x > b) throw new Error('not found: ' + what);
  let lo = Math.max(a, x - step), hi = x;
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (pred(m)) hi = m; else lo = m; }
  return hi;
}
// the moments a damped swing x(t) comes back through rest (|x| touches 0) in [a, b], each with the swing before it
// (a: relative to the biggest; swings smaller than minRel of it are dropped)
function touches(fn, a, b, minRel = 0.05, step = 1e-4) {
  const res = []; let peak = Math.abs(fn(a)), v2 = peak, v1 = peak;
  for (let t = a + step; t <= b; t += step) {
    const v = Math.abs(fn(t));
    if (v1 < v2 && v1 <= v && v1 < 0.02 * peak) { res.push({ t: t - step, amp: peak }); peak = 0; }
    peak = Math.max(peak, v); v2 = v1; v1 = v;
  }
  const top = Math.max(0, ...res.map((o) => o.amp));
  return res.filter((o) => o.amp >= minRel * top).map((o) => ({ t: o.t, a: o.amp / top }));
}

// ── the listener: the camera at HZ, as in the second film ──
const HZ = 120, cam = [];
for (let k = 0; k <= DUR * HZ; k++) {
  const F = Math.min(DUR - 1e-6, k / HZ), fr = dir.frame(F), i = shotAt(F), c = fr.cam, u = UNITS[fr.set];
  const fw = norm(sub(c.target, c.pos));
  let rt = norm(cross(fw, c.up || [0, 1, 0]));
  if (c.roll) { const up = cross(rt, fw), cs = Math.cos(c.roll), sn = Math.sin(c.roll); rt = rt.map((x, j) => x * cs + up[j] * sn); }
  const speed = (clockOf(SH[i])(F + 1e-3) - fr.S) / 1e-3;
  cam.push([R(F), R(fr.S, 5), R(speed, 5), i, ...c.pos.map((x) => R(x * u)), ...fw.map((x) => R(x, 6)), ...rt.map((x) => R(x, 6)), R(c.focal, 3), R(fr.look?.fade ?? 1)]);
}

// ── events ──
const ev = [];
const add = (F, kind, loc, o = {}) => {
  const e = { F: R(F), kind, loc };
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined) continue;
    e[k] = typeof v === 'number' ? (k === 'i' || k === 'j' ? v : R(v)) : Array.isArray(v) ? v.map((x) => (typeof x === 'number' ? R(x) : x.map((y) => R(y)))) : v;
  }
  ev.push(e);
};
// a continuous sound heard wherever one of `places` is on screen: an on/off pair per stretch of picture, cut: true
// where the picture (not the sound) begins or ends it; env: its level, sampled at 10 Hz, if given a function
function heard(kind, places, t0, t1, o = {}, level = null) {
  const spans = [];
  for (const l of locs) if (places.includes(l.name)) { const s = spans[spans.length - 1]; if (s && Math.abs(s[1] - l.f0) < 1e-9) s[1] = l.f1; else spans.push([l.f0, l.f1, l.name]); }
  for (const [a, b, place] of spans) {
    const on = Math.max(a, t0), off = Math.min(b, t1);
    if (off <= on) continue;
    const env = level ? Array.from({ length: Math.floor((off - on) * 10) + 1 }, (_, k) => [on + k / 10, level(on + k / 10)]) : undefined;
    add(on, kind + '_on', place, { ...o, cut: on > t0 ? true : undefined, t0: on > t0 ? t0 : undefined, env });
    add(off, kind + '_off', place, { p: o.p, cut: off < t1 ? true : undefined });
  }
}
const kw = (x, y, z) => L.kitchenToWorld(x, y, z);

// ── 1. the kitchen and the garden (timeline.js; screen time, world time S = worldTime(F) for the ball) ──
{
  const K = TL.K, rt = (F) => rateOf(TL.worldTime, F);
  const addK = (F, kind, loc, o = {}) => add(F, kind, loc, { ...o, rate: Math.abs(rt(F) - 1) > 0.01 ? rt(F) : undefined });
  // the alarm clock: rings at 7:00, hops and walks to the first domino; the ring fades out (clockPose)
  const clockP = (F) => kw(K.clock.x + TL.clockPose(F).dx, 6, K.clock.z);
  const ring = (F) => TL.clockPose(F).ring;
  const fadeA = first((F) => ring(F) < 1 - 1e-9, K.clock.alarm + 0.01, 30, 0.01, 'alarm fade');
  const fadeB = first((F) => ring(F) <= 1e-9, fadeA, 30, 1e-3, 'alarm silent');
  addK(K.clock.alarm, 'alarm_on', 'kitchen', { p: clockP(K.clock.alarm) });
  addK(fadeA, 'alarm_off', 'kitchen', { fade: fadeB - fadeA, p: clockP(fadeA) });
  // the clock's walk ends against the first domino, which starts to tip (the line's T0)
  addK(K.line.T0, 'clock_nudge', 'kitchen', { p: kw(K.slabs[0].x, K.slabs[0].h / 2, K.slabs[0].z) });
  // the table line: K.C[k] = slab k meets slab k + 1 (the last: the hardcover comes down on the spoon's handle)
  const vol = (s) => s.h * s.w * s.t, vMax = Math.max(...K.slabs.map(vol));
  K.C.forEach((t, k) => {
    const s = K.slabs[k], nx = K.slabs[k + 1], th = K.line.thc[k];
    const kind = !nx ? 'book_spoon' : nx.kind === 'domino' ? 'domino_click' : s.kind === 'domino' ? 'domino_book' : 'book_thud';
    addK(t, kind, 'kitchen', { i: k, h: s.h / 100, a: Math.cbrt(vol(s) / vMax), p: kw(s.x + Math.sin(th) * s.h, Math.cos(th) * s.h, s.z) });
  });
  // the catapult spoon: flipped by the hardcover, its handle slaps the table at the end of the flip, then rattles
  const spP = kw(K.spoon.x, K.spoon.yPivot, K.spoon.zPivot);
  touches((F) => TL.spoonTilt(F) - K.spoon.tilt1, K.hit, K.hit + 2, 0.1).forEach((o, j) =>
    addK(o.t, j ? 'spoon_rattle' : 'spoon_slap', 'kitchen', { i: j || undefined, a: o.a, p: spP }));
  // the red rubber ball (BALL.E in world time, BALL.EF in screen time)
  const B = TL.BALL, bAt = (S) => B.path.at(S - B.S0);
  const vIn = (S) => sub(bAt(S - 1e-4), bAt(S - 2e-4)).map((x) => x / 1e-4);
  addK(B.EF.launch, 'ball_launch', 'kitchen', { p: B.P0 });
  addK(B.EF.window, 'ball_window', 'garden', { p: bAt(TL.worldTime(B.EF.window)) });
  const hits = [['bounce1', 'ball_bounce', 'path'], ['bonk', 'gnome_bonk', 'hat'], ['bounce2', 'ball_bounce', 'green'], ['bounce3', 'ball_bounce', 'green']];
  const vs = hits.map(([k]) => mag(vIn(B.E[k]))), vMx = Math.max(...vs);
  hits.forEach(([k, kind, on], j) => addK(B.EF[k], kind, 'garden', { i: kind === 'ball_bounce' ? hits.slice(0, j).filter((h) => h[1] === kind).length : undefined,
    on, v: vs[j], a: vs[j] / vMx, p: k === 'bonk' ? B.H : bAt(B.E[k]) }));
  addK(B.EF.bounce3, 'ball_roll_on', 'garden', { p: B.B3 });
  addK(B.EF.lip, 'ball_roll_off', 'garden', { p: B.lip });
  // into the cup: down onto its bottom, a small bounce, rest
  const floor = bAt(B.E.gone)[1];
  touches((S) => bAt(S)[1] - floor, B.E.lip, B.E.gone + 0.2, 0.05, 1e-5).forEach((o, j) =>
    addK(TL.screenTime(o.t), 'putt_drop', 'garden', { i: j, a: o.a, p: bAt(o.t) }));
  // the gnome rocks on its base after the bonk (gnomeRock): a knock each time it comes back down flat
  const gn = [TL.GNOME.pos[0], 0, TL.GNOME.pos[1]];
  touches((F) => TL.gnomeRock(F), B.EF.bonk, B.EF.bonk + 4, 0.15).forEach((o, j) => addK(o.t, 'gnome_rock', 'garden', { i: j, a: o.a, p: gn }));

  // ── 7. the ending: the golf ball comes home (GOLF.E world, GOLF.EF screen), the cube, the alarm again ──
  const G = TL.GOLF, gAt = (S) => G.path.at(S - G.S0), gv = (F) => G.speedAt(G.T0 - (TL.worldTime(F) - G.S0));
  const endHome = locs.filter((l) => l.act === 'ending');
  const fIn = Math.max(G.EF.start, endHome[0].f0);
  // the fall: out of the sky, glowing while it is fast (golfState().heat), until the hat
  const cool = first((F) => TL.golfState(F).heat < 0.01, fIn, G.EF.bonk, 1e-3, 'golf cools');
  addK(fIn, 'meteor_on', 'garden', { cut: fIn > G.EF.start ? true : undefined, t0: fIn > G.EF.start ? G.EF.start : undefined, v: gv(fIn), p: gAt(TL.worldTime(fIn)) });
  addK(cool, 'meteor_cool', 'garden', { v: gv(cool), p: gAt(TL.worldTime(cool)) });
  addK(G.EF.bonk, 'meteor_off', 'garden', { p: G.H });
  addK(G.EF.bonk, 'golf_bonk', 'garden', { v: mag(sub(gAt(G.E.bonk - 1e-4), gAt(G.E.bonk - 2e-4))) / 1e-4, p: G.H });
  touches((F) => TL.gnomeRock(F), G.EF.bonk, G.EF.bonk + 4, 0.15).forEach((o, j) => addK(o.t, 'gnome_rock', 'garden', { i: j, a: o.a, p: gn }));
  addK(G.EF.window, 'golf_window', 'kitchen', { p: G.entry });
  // down on the teaspoon's handle: the spoon flicks, its handle clinks into the saucer, rattles; the cube jumps
  addK(G.EF.hit, 'golf_spoon', 'kitchen', { p: G.hitPos });
  const tsP = kw(...TL.TSP.pivot);
  touches((F) => TL.tspTilt(F) - TL.TSP.tilt1, G.EF.hit, G.EF.hit + 3, 0.1).forEach((o, j) =>
    addK(o.t, j ? 'teaspoon_rattle' : 'teaspoon_clink', 'kitchen', { i: j || undefined, a: o.a, p: tsP }));
  addK(TL.PLOPC.F_launch, 'cube_flick', 'kitchen', { p: kw(...TL.PLOPC.p0) });
  addK(G.EF.land, 'golf_land', 'kitchen', { p: G.land });
  addK(G.EF.land, 'golf_roll_on', 'kitchen', { p: G.land });
  addK(G.EF.rest, 'golf_roll_off', 'kitchen', { p: G.rest });
  addK(TL.PLOPC.F_plop, 'plop', 'kitchen', { p: kw(...TL.PLOPC.pIn) });
  // the alarm clock rings again at 7:02 — and nothing in clockPose stops it: off at the film's end
  addK(TL.RING2, 'alarm2_on', 'kitchen', { p: clockP(TL.RING2) });
  add(DUR, 'alarm2_off', 'kitchen', { cut: true, p: clockP(DUR - 1e-6) });
  // the end title (the director's title fade), for the music
  const title = (F) => dir.frame(F).title || 0, tOn = first((F) => title(F) > 0, endHome[0].f0, DUR - 1e-6, 0.01, 'title');
  add(tOn, 'title_on', 'kitchen');
  add(first((F) => title(F) <= 0, tOn + 0.5, DUR - 1e-6, 0.01, 'title off'), 'title_off', 'kitchen');
  // the launch heard at home (rumble(): the roar arrives SOUND_DELAY after T−0 and never quite dies — it holds at
  // about a third, the tea still shivering, through the ending): wherever home is on screen; the cup chatters on its
  // saucer in the kitchen
  const fR = TL.LIFTOFF + TL.SOUND_DELAY;
  heard('rumble', ['kitchen', 'garden'], fR, DUR, { p: LL.rocketBase(TL.LIFTOFF), delay: TL.SOUND_DELAY }, TL.rumble);
  heard('cup_chatter', ['kitchen'], fR, DUR, { p: kw(K.cup.x, K.cup.rimY, K.cup.z) }, TL.rumble);
}

// ── 2. the bowling alley (bowling/layout.js; the alley's clock S, slow motion at the strike) ──
{
  const P = BL.BALLPATH, T = P.T, sc = BL.screenOfAlley;
  const addB = (S, kind, o = {}) => add(sc(S), kind, 'bowling', { ...o, rate: Math.abs(BL.speedAt(S) - 1) > 0.01 ? BL.speedAt(S) : undefined });
  // out of the hood's dark mouth on the rails' straight start, a little rock at rest; CLUNK; along the chrome track
  const r0 = first((S) => mag(sub(P.at(S), P.at(0))) > 1e-5, 0, T.clunk, 1e-3, 'roll-out');
  const r1 = first((S) => mag(P.vel(S)) < 2e-3, r0 + 0.01, T.clunk, 1e-4, 'roll-out rest');
  addB(r0, 'return_roll_on', { p: P.at(r0) });
  addB(r1, 'return_roll_off', { p: P.at(r1) });
  addB(T.clunk, 'return_clunk', { p: P.at(T.clunk) });
  addB(T.clunk, 'rail_roll_on', { p: P.at(T.clunk) });
  addB(T.trackEnd, 'rail_roll_off', { p: P.at(T.trackEnd) });
  // off the bent end: THUD on the lane, a little hop, THUD; it rolls down the lane
  const vLand = Math.abs(P.vel(T.land - 2e-3)[1]), vHop = Math.abs(P.vel(T.hopEnd - 2e-3)[1]);
  addB(T.land, 'bowling_thud', { i: 0, v: vLand, a: 1, p: P.at(T.land) });
  addB(T.hopEnd, 'bowling_thud', { i: 1, v: vHop, a: vHop / vLand, p: P.at(T.hopEnd) });
  addB(T.hopEnd, 'bowling_roll_on', { p: P.at(T.hopEnd) });
  // the strike: contacts read off the bake (240 Hz). A contact is a jump in a body's momentum beyond what gravity
  // gives it; two bodies jumping together with opposite impulses hit each other, a lone jump is the deck, a gutter, a
  // kickback, the pit, the back cushion. The baked position of a pin is its base: velocities are taken at its centre
  // of mass (the revolved convex hull of the USBC profile — the bake's collider — uniformly dense)
  const { hz, n, t0 } = BAKE, g = BL.G, S_END = BL.alleyTime(BL.B_END);
  const ycm = (() => {
    const pts = BL.PIN_PROFILE.map(([r, y]) => [y, r]).sort((a, b) => a[0] - b[0]), hull = [];
    for (const q of pts) { while (hull.length > 1) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= 0) hull.pop(); else break; } hull.push(q); }
    let V = 0, My = 0;
    for (let i = 1; i < hull.length; i++) {
      const [y0, a0] = hull[i - 1], [y1, a1] = hull[i];
      for (let k = 0; k < 100; k++) { const u = (k + 0.5) / 100, y = y0 + (y1 - y0) * u, r = a0 + (a1 - a0) * u, dV = r * r * (y1 - y0); V += dV; My += dV * y; }
    }
    return My / V;
  })();
  const bodies = [{ pin: 0, m: BL.BALL_M, c: 0, arr: BAKE.ball }, ...BAKE.pins.map((arr, k) => ({ pin: BL.PINS[k].n, m: BL.PIN_M, c: ycm, arr }))];
  for (const b of bodies) {
    b.p = []; b.tilt = [];
    for (let i = 0; i < n; i++) {
      const [x, y, z, qx, qy, qz, qw] = b.arr.slice(i * 7, i * 7 + 7);
      const ax = [2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx)];
      b.p.push([x + ax[0] * b.c, y + ax[1] * b.c, z + ax[2] * b.c]); b.tilt.push(Math.acos(Math.max(-1, Math.min(1, ax[1]))) * 180 / Math.PI);
    }
    const v = (i) => sub(b.p[i + 1], b.p[i]).map((x) => x * hz);
    b.J = [[0, 0, 0]];
    for (let i = 1; i < n - 1; i++) { const d = sub(v(i), v(i - 1)); b.J.push([b.m * d[0], b.m * (d[1] + g / hz), b.m * d[2]]); }
  }
  // pulses: frames whose impulse is over 0.3 N s and 0.15 m/s, runs of neighbouring frames merged
  const pulses = [];
  bodies.forEach((b, bi) => {
    let cur = null;
    for (let i = 1; i < n - 1; i++) {
      const J = b.J[i], m = mag(J);
      if (m < 0.3 || m / b.m < 0.15) continue;
      if (cur && i - cur.i1 <= 1) { cur.i1 = i; cur.J = cur.J.map((x, k) => x + J[k]); cur.w += m; cur.iw += i * m; }
      else { cur = { b: bi, i0: i, i1: i, J: J.slice(), w: m, iw: i * m }; pulses.push(cur); }
    }
  });
  for (const q of pulses) { q.i = q.iw / q.w; q.m = mag(q.J); q.at = bodies[q.b].p[Math.round(q.i)]; }
  // pairs: overlapping in time, within reach, impulses nearly cancelling — best matches first
  const cand = [];
  for (let x = 0; x < pulses.length; x++) for (let y = x + 1; y < pulses.length; y++) {
    const A = pulses[x], C = pulses[y];
    if (A.b === C.b || C.i0 > A.i1 + 1 || A.i0 > C.i1 + 1 || mag(sub(A.at, C.at)) > 0.6) continue;
    const s = mag(A.J.map((v, k) => v + C.J[k])) / (A.m + C.m);
    if (s < 0.4) cand.push({ x, y, s });
  }
  cand.sort((a, b) => a.s - b.s);
  const used = new Set(), contacts = [];
  for (const c of cand) if (!used.has(c.x) && !used.has(c.y)) { used.add(c.x); used.add(c.y); contacts.push([pulses[c.x], pulses[c.y]]); }
  pulses.forEach((q, x) => { if (!used.has(x)) contacts.push([q]); });
  // what a lone body hit, from where it is and which way it was pushed
  const surface = (q) => {
    const u = norm(q.J), p = q.at;
    if (u[1] < -0.5) return 'pinsetter';
    if (u[2] > 0.6 && p[2] < BL.LANE.pitZ + 0.35) return 'cushion';
    if (Math.abs(u[0]) > 0.6) return Math.abs(p[0]) > BL.half + BL.LANE.gutterW * 0.6 ? 'kickback' : 'gutter';
    if (p[2] < -BL.LANE.len) return 'pit';
    return Math.abs(p[0]) > BL.half ? 'gutter' : 'deck';
  };
  const hitEv = [];
  for (const [A, C] of contacts) {
    const i = C ? (A.i * A.m + C.i * C.m) / (A.m + C.m) : A.i, S = t0 + i / hz;
    if (S >= S_END) continue;
    const [a, c] = C && bodies[C.b].pin === 0 ? [C, A] : [A, C];      // the ball first
    const pa = bodies[a.b].pin, J = C ? (A.m + C.m) / 2 : A.m;
    let kind, o;
    if (!c) { kind = pa ? 'pin_fall' : 'ball_pit'; o = { i: pa || undefined, on: surface(a), p: a.at }; }
    else if (!pa) { kind = 'pin_strike'; o = { i: bodies[c.b].pin, p: mid(a.at, c.at) }; }
    else { kind = 'pin_clatter'; o = { i: Math.min(pa, bodies[c.b].pin), j: Math.max(pa, bodies[c.b].pin), p: mid(a.at, c.at) }; }
    hitEv.push({ S, kind, J, o });
  }
  const jMax = {};
  for (const e of hitEv) jMax[e.kind] = Math.max(jMax[e.kind] || 0, e.J);
  for (const e of hitEv) addB(e.S, e.kind, { ...e.o, J: e.J, a: e.J / jMax[e.kind] });
  // the ball leaves the deck for the pit
  const ball = bodies[0], iOff = ball.p.findIndex((q, i) => i > 0 && q[1] < BL.BALL_R - 0.004);
  addB(t0 + iOff / hz, 'bowling_roll_off', { p: ball.p[iOff] });
  // the last pin to go teeters on its base first (the bake's own measure: tilted 4°–30°) — and over it goes
  const fall = BAKE.fallT.map((t) => (t == null ? -1 : t)), kLast = fall.indexOf(Math.max(...fall)), fb = Math.round(fall[kLast] * hz);
  const tl = bodies[kLast + 1].tilt;
  let run = null, best = null;
  for (let i = 0; i < fb; i++) { if (tl[i] > 4 && tl[i] < 30) { run = run ?? i; if (!best || i - run > best[1] - best[0]) best = [run, i]; } else run = null; }
  if (best) {
    addB(t0 + best[0] / hz, 'pin_teeter_on', { i: BL.PINS[kLast].n, p: bodies[kLast + 1].p[best[0]] });
    addB(t0 + fb / hz, 'pin_teeter_off', { i: BL.PINS[kLast].n, p: bodies[kLast + 1].p[fb] });
  }
  // the scoring screen over the lane: STRIKE!
  add(BL.STRIKE_F, 'score_strike', 'bowling');
}

// ── 3. the diner (diner/layout.js: the diner's clock S; EV in screen time) ──
{
  const sc = DN.screenOfDiner, E = DN.GUM.E, EV = DN.EV, cw = DN.cw;
  const rt = (F) => rateOf(DN.dinerTime, F);
  const addF = (F, kind, o = {}) => add(F, kind, 'diner', { ...o, rate: Math.abs(rt(F) - 1) > 0.01 ? rt(F) : undefined });
  const addD = (S, kind, o = {}) => addF(sc(S), kind, o);
  const gp = (S) => cw(DN.gumState(S).pos), mach = cw([DN.MACHINE.mouthX, DN.MACHINE.mouthY, DN.MACHINE.z]);
  // the crank turns by itself, once round in two ratcheting halves; the flap rattles; the gumball pushes it open
  addF(EV.crank0, 'crank_ratchet', { i: 0, dur: EV.crankHalf - EV.crank0, p: mach });
  addF(EV.crank1, 'crank_ratchet', { i: 1, dur: EV.crankEnd - EV.crank1, p: mach });
  addF(EV.rattle, 'flap_rattle_on', { p: mach });
  addF(EV.appear, 'flap_rattle_off', { p: mach });
  addF(EV.out, 'gumball_out', { p: gp(E.mouth) });
  touches((S) => DN.flapAngle(S), E.mouth + 0.02, E.mouth + 1.5, 0.05).forEach((o, j) => addD(o.t, 'flap_clack', { i: j, a: o.a, p: mach }));
  // down onto the counter, a hop, a roll — across the teaspoon's bowl — to the salt shaker's heel: clink
  const vy = (S) => Math.abs(sub(DN.gumState(S - 1e-4).pos, DN.gumState(S - 2e-4).pos)[1]) / 1e-4 / 100;
  addF(EV.land, 'gumball_drop', { v: vy(E.land), a: 1, p: gp(E.land) });
  addD(E.hop, 'gumball_bounce', { v: vy(E.hop), a: vy(E.hop) / vy(E.land), p: gp(E.hop) });
  addD(E.hop, 'gumball_roll_on', { p: gp(E.hop) });
  const onSpoon = (S) => DN.gumState(S).pos[1] > DN.GUM_R + 0.005;
  const s0 = first(onSpoon, E.hop, E.clink, 1e-4, 'onto the spoon'), s1 = first((S) => !onSpoon(S), s0 + 1e-3, E.clink, 1e-4, 'off the spoon');
  addD(s0, 'gumball_spoon_on', { p: gp(s0) });
  addD(s1, 'gumball_spoon_off', { p: gp(s1) });
  addF(EV.clink, 'gumball_roll_off', { p: gp(E.clink) });
  addF(EV.clink, 'gumball_clink', { p: gp(E.clink) });
  // it drops back into the spoon: the spoon's nervous rattle on the plate's rim
  const spoonP = cw(DN.TSP_END);
  touches((S) => DN.tspPose(S).tilt - DN.TSP_POSE.tilt, E.clink, DN.PANCAKE.tTouch - 0.01, 0.1).forEach((o, j) => addD(o.t, 'spoon_rattle', { i: j, a: o.a, p: spoonP }));
  // the condiment line: salt → pepper → sugar → ketchup → the turner's handle (LINE.C, KET.tHit)
  const C = DN.CONDS, vol = (c) => c.h * c.d * c.d, vMax = Math.max(...C.map(vol));
  [EV.salt, EV.pepper, EV.sugar, EV.ketchup].forEach((F, i) => {
    const c = C[i], th = i < 3 ? DN.LINE.thc[i] : DN.KET.hit;
    addF(F, 'condiment_clink', { i, what: c.kind, on: C[i + 1]?.kind ?? 'turner', h: c.h / 100, a: Math.cbrt(vol(c) / vMax),
      p: i < 3 ? cw([c.px - Math.sin(th) * c.h, Math.cos(th) * c.h, DN.ZG]) : cw(DN.TURNER.H) });
  });
  // the turner snaps flat, the pancake flies the length of the counter, flips, lands on the spoon's handle — the
  // spoon flicks, the gumball flies into the tube; the lid drops shut, WHOOSH
  addF(EV.snap, 'turner_snap', { p: cw(DN.TURNER.heel) });
  addF(EV.snap, 'pancake_flip', { dur: sc(DN.PANCAKE.tLaunch + DN.PANCAKE.T) - EV.snap, p: cw(DN.PANCAKE.start) });
  addF(EV.cakeTouch, 'spoon_flick', { p: spoonP });
  addF(EV.cakeLand, 'pancake_slap', { p: cw(DN.PANCAKE.land) });
  const tLow = DN.tspPose(DN.PANCAKE.tLand).tilt;
  touches((S) => DN.tspPose(S).tilt - tLow, DN.PANCAKE.tLand, DN.PANCAKE.tLand + 1, 0.1).forEach((o, j) => addD(o.t, 'spoon_rattle', { i: j, a: o.a, p: spoonP }));
  const tube = cw([DN.TUBE.x, 0, DN.TUBE.z]);
  addF(EV.tubeIn, 'tube_in', { p: tube });
  touches((S) => DN.lidAngle(S), DN.FLIGHT.tIn + 0.03, DN.FLIGHT.tIn + 1, 0.03).forEach((o, j) => addD(o.t, 'lid_clack', { i: j, a: o.a, p: tube }));
  addF(EV.whoosh, 'tube_whoosh', { p: tube });
}

// ── 4. the launch control centre (lcc/layout.js: the room's clock S, slow motion for the pop and the clack) ──
{
  const sc = LC.screenOfLcc, EV = LC.EV, dw = LC.dw;
  const rt = (F) => rateOf(LC.lccTime, F);
  const addF = (F, kind, o = {}) => add(F, kind, 'lcc', { ...o, rate: Math.abs(rt(F) - 1) > 0.01 ? rt(F) : undefined });
  const addL = (S, kind, o = {}) => addF(sc(S), kind, o);
  // out of the pneumatic tube: the gumball knocks the nozzle's flap open, shoots out; the flap falls back
  const nozzle = dw([LC.NOZZLE.x, LC.NOZZLE.y, LC.ZA]);
  const tArr = first((S) => LC.flapAngle(S) > 0, LC.S_POP - 0.2, LC.S_POP + 0.1, 1e-4, 'nozzle flap');
  addL(tArr, 'tube_arrive', { p: nozzle });
  touches((S) => LC.flapAngle(S), tArr, tArr + 1.5, 0.05).forEach((o, j) => addL(o.t, 'flap_clack', { i: j, a: o.a, p: nozzle }));
  // CLACK into the Newton's cradle; it goes on clacking, dying away (cradleClacks), while the room is on screen
  addF(EV.clack, 'cradle_clack', { i: 0, a: 1, p: dw(LC.ballPos(0, 0)) });
  for (const [k, c] of LC.cradleClacks(LC.S_CLACK + 1e-6, LC.lccTime(LC.L_END)).entries())
    addL(c.S, 'cradle_clack', { i: k + 1, a: c.amp, p: dw(LC.ballPos(k % 2 ? 0 : 4, 0)) });
  // the gumball ricochets off ball 1: three bounces on the desk, a roll to the desk's back edge
  const gp = (S) => dw(LC.gumState(S).pos);
  EV.ric.forEach((F, i) => addF(F, 'gumball_bounce', { i, p: gp(LC.lccTime(F)) }));
  const sR = LC.lccTime(EV.ric[EV.ric.length - 1]);
  const sStop = first((S) => mag(sub(LC.gumState(S).pos, LC.gumState(S + 0.05).pos)) < 1e-6, sR + 1e-3, sR + 20, 1e-3, 'gumball stops');
  addL(sR, 'gumball_roll_on', { p: gp(sR) });
  addL(sStop, 'gumball_roll_off', { p: gp(sStop) });
  // the last ball shoves the doughnut: it rolls off the cradle's base, down the desk, curls in, and spins like a
  // coin on the button, its wobble rising to a buzz (hz: the wobble's rate) — slap — CLICK
  const dp = (S) => dw(LC.donutState(S).pos), MOT = LC.DONUT_MOT;
  const wob = (F) => { const t = LC.lccTime(F) - LC.S_CLACK, i = Math.min(MOT.n - 2, Math.max(1, Math.round(t / MOT.dt))); return (MOT.PHI[i + 1] - MOT.PHI[i - 1]) / (2 * MOT.dt) / (2 * Math.PI); };
  addF(EV.clack, 'donut_roll_on', { p: dp(LC.S_CLACK) });
  addF(EV.stepDown, 'donut_step', { p: dp(LC.lccTime(EV.stepDown)) });
  addF(EV.curl, 'donut_curl', { p: dp(LC.lccTime(EV.curl)) });
  addF(EV.spin, 'donut_roll_off', { p: dp(LC.lccTime(EV.spin)) });
  const btn = dw([LC.BUTTON.x, LC.BUTTON.h, LC.BUTTON.z]);
  const nW = Math.floor((EV.press - EV.spin) * 10);
  addF(EV.spin, 'donut_spin_on', { p: btn, hz: Array.from({ length: nW }, (_, k) => [EV.spin + k / 10, wob(EV.spin + k / 10)]).concat([[EV.press - 1e-3, wob(EV.press - 1e-3)]]) });
  addF(EV.press, 'donut_spin_off', { p: btn });
  addF(EV.press, 'donut_slap', { p: btn });
  addF(EV.press, 'button_press', { p: btn });
  // AUTO SEQUENCE START on every screen; the countdown clock runs (the digit build.js shows: hold → 5, then ⌊T⌋)
  addF(first((F) => LC.startK(F) > 0, LC.F_PRESS - 0.5, LC.L_END, 1e-3, 'auto sequence'), 'auto_seq_start');
  const shown = (F) => { const cd = LC.countdown(F); return cd.hold ? 5 : Math.floor(cd.T + 1e-6); };
  for (let F = LC.F_PRESS - 0.5, d = shown(F); F < TL.LIFTOFF + 0.5; F += 1e-3) {
    const d1 = shown(F + 1e-3);
    if (d1 !== d) { addF(first((x) => shown(x) === d1, F, F + 1e-3, 1e-4, 'countdown'), 'countdown_beep', { T: d1 }); d = d1; }
  }
}

// ── 5. the launch pad (launch/layout.js: real time) ──
{
  const P = LL.PAD, tw = LL.TOWER, eng = (F) => { const b = LL.rocketBase(F); return [b[0], b[1] + LL.ENG.yExit, b[2]]; };
  // the tower's arm swings away (armAngle) — while the control room is on screen
  const armP = [P.x + Math.cos(tw.az) * tw.d, P.y + tw.armY, P.z + Math.sin(tw.az) * tw.d], arm1 = LL.armAngle(LL.F_ARM + 60);
  add(LL.F_ARM, 'arm_swing_on', 'pad', { p: armP });
  add(first((F) => LL.armAngle(F) >= arm1 - 1e-6, LL.F_ARM, LL.F_ARM + 60, 0.01, 'arm away'), 'arm_swing_off', 'pad', { p: armP });
  // T−3 engine start (thrust ramps up), the roar on the pad wherever the pad is on screen; T−0 the clamps let go
  const full = first((F) => LL.thrust(F) >= 1 - 1e-9, LL.F_IGN, LL.F_IGN + 5, 1e-3, 'full thrust');
  add(LL.F_IGN, 'ignition', 'pad', { rise: full - LL.F_IGN, p: eng(LL.F_IGN) });
  heard('launch_roar', ['pad'], LL.F_IGN, DUR, { p: eng(LL.F_IGN) }, LL.thrust);
  add(LL.F_LIFT, 'liftoff', 'pad', { p: [P.x, P.y + LL.MOUNT_H, P.z] });
}

// ── 6. space: the ship in orbit and coming down; the Moon's chain (moon/layout.js: real time F; site metres) ──
{
  const sw = (p) => siteW(p[0], p[1], p[2]).map((x) => x * UNITS.space);
  const placeAt = (F) => placeOf(SH[shotAt(F)]);
  const addM = (F, kind, o = {}) => add(F, kind, placeAt(F), o);
  // the engines: lit in orbit (the orbit shot's override), on through the descent, throttled up near the ground,
  // cut just after touchdown; the legs swing out on the way down
  const thrustAt = (F) => { const fr = dir.frame(F); return fr.shipOverride ? fr.shipOverride.thrust : shipState(F).thrust; };
  const shipP = (F) => { const fr = dir.frame(F); return sw(fr.shipAt ? fr.shipAt.pos : [M.SHIP.x, groundY(M.SHIP.x, M.SHIP.z) + M.shipH(F) + M.SHIP.footH, M.SHIP.z]); };
  const e0 = first((F) => thrustAt(F) > 1e-3, F_SPACE - 34.5, M.DESC.F_TD, 0.01, 'ship engines');
  const e1 = first((F) => thrustAt(F) >= 0.55 - 1e-3, e0, M.DESC.F_TD, 1e-3, 'ship engines up');
  addM(e0, 'ship_engine_on', { rise: e1 - e0, p: shipP(e0) });
  const th0 = first((F) => M.shipThrust(F) > 0.75 + 1e-6, M.DESC.F0, M.DESC.F_CUT, 1e-3, 'throttle up');
  const th1 = first((F) => M.shipThrust(F) >= 1 - 1e-6, th0, M.DESC.F_CUT, 1e-3, 'throttle full');
  addM(th0, 'ship_throttle_up', { dur: th1 - th0, p: shipP(th0) });
  const l0 = first((F) => shipState(F).legs > 0, M.DESC.F0, M.DESC.F_TD, 1e-3, 'legs'), l1 = first((F) => shipState(F).legs >= 1 - 1e-9, l0, M.DESC.F_TD, 1e-3, 'legs out');
  addM(l0, 'legs_deploy_on', { p: shipP(l0) });
  addM(l1, 'legs_deploy_off', { p: shipP(l1) });
  const foot = sw([M.SHIP.x, groundY(M.SHIP.x, M.SHIP.z), M.SHIP.z]);
  addM(M.DESC.F_TD, 'touchdown', { a: 1, p: foot });
  addM(M.DESC.F_CUT, 'ship_engine_off', { fade: first((F) => shipState(F).thrust <= 1e-6, M.DESC.F_CUT, M.DESC.F_CUT + 5, 1e-3, 'engines out') - M.DESC.F_CUT, p: foot });
  // the hatch opens; the plunger pops the golf ball out; it bounces (BALL1.events), rolls, taps the first slate
  const b1 = (F) => sw(M.ball1State(F).pos);
  addM(M.HATCH.F_open, 'hatch_open', { dur: M.HATCH.T_open, p: b1(M.HATCH.F_open) });
  addM(M.HATCH.F_pop, 'ball_pop', { p: b1(M.HATCH.F_pop) });
  const vMx = Math.max(...M.BALL1.events.map((e) => -e.vy));
  M.BALL1.events.forEach((e, i) => addM(e.F, 'golf_bounce', { i, v: Math.hypot(e.vy, e.vh), a: -e.vy / vMx, p: sw(e.p) }));
  addM(M.BALL1.rollFrom.F, 'golf_roll_on', { p: sw(M.BALL1.rollFrom.p) });
  addM(M.F_HIT1, 'golf_roll_off', { p: b1(M.F_HIT1) });
  addM(M.F_HIT1, 'slate_tap', { p: b1(M.F_HIT1) });
  // the slates: LINE.C[i] = slate i meets slate i + 1; the last and biggest meets the plank's raised end
  const vol = (s) => s.h * s.w * s.t, vMax = Math.max(...M.SLATES.map(vol));
  M.SLATES.forEach((s, i) => {
    const th = M.LINE.thc[i], top = [s.px + Math.sin(s.psi) * Math.sin(th) * s.h, s.py + Math.cos(th) * s.h, s.pz + Math.cos(s.psi) * Math.sin(th) * s.h];
    if (i < M.NS - 1) addM(M.LINE.C[i], 'slate_clack', { i, h: s.h, a: Math.cbrt(vol(s) / vMax), p: sw(top) });
    else addM(M.F_PLANK, 'plank_hit', { i, h: s.h, a: 1, p: sw(M.plankPoint(-M.PLANK.L / 2, M.PLANK.th, M.PLANK.alpha)) });
  });
  // the plank's near end slams down, the far end flings the hammer and the feather; they land on the plate together
  addM(M.F_FLING, 'plank_fling', { p: sw(M.plankPoint(-M.PLANK.L / 2, 0, -M.PLANK.alpha)) });
  addM(M.FLIGHT.F_land, 'hammer_land', { p: sw(M.flyer('hammer', M.FLIGHT.F_land + 1e-3).pos) });
  addM(M.FLIGHT.F_land, 'feather_land', { p: sw(M.flyer('feather', M.FLIGHT.F_land + 1e-3).pos) });
  // the latch lets go, the driver whips down through the tee; the tee lands; the bungee stops the follow-through
  addM(M.F_RELEASE, 'latch_release', { p: sw(M.CLUB.pivot) });
  addM(M.CLUB.F_hit, 'club_drive', { a: 1, v: M.DRIVE.v, p: sw(M.TEE.ball) });
  const teeL = first((F) => M.teeState(F).lying, M.CLUB.F_hit, M.CLUB.F_hit + 10, 1e-3, 'tee lands');
  addM(teeL, 'tee_land', { p: sw(M.teeState(teeL).pos) });
  const stop = first((F) => M.clubAngle(F + 1e-3) > M.clubAngle(F), M.CLUB.F_hit, M.CLUB.F_hit + 5, 1e-3, 'club stops');
  const ca = M.clubAngle(stop), pv = M.CLUB.pivot;
  addM(stop, 'bungee_stop', { p: sw([pv[0], pv[1] - Math.cos(ca) * M.CLUB.L, pv[2] + Math.sin(ca) * M.CLUB.L]) });
}

ev.sort((a, b) => a.F - b.F);
fs.writeFileSync(out, JSON.stringify({ FPS, DUR, HZ, shots, cam, events: ev, locs }));
const kinds = {};
for (const e of ev) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
console.log('wrote', out, 'cam', cam.length, 'events', ev.length, 'kinds', Object.keys(kinds).length);
console.log(locs.map((l) => `${l.name} ${l.f0}–${l.f1}`).join(' · '));
