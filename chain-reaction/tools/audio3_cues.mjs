// CHAIN REACTION II — ONE SMALL PUSH (the third film): export what the sound designer needs, in screen time — the
// listener (camera) path, the clock rate (slow motion), the places the film is in, and every sounding event: from
// the modules' own event lists and closed-form motions, and for the strike from the bowling bake (its contacts read
// off the baked bodies). Runs the director in node.
//   node tools/audio3_cues.mjs [out=out/audio3/cues.json]
//
// cam:    [F, S, speed, shot, px, py, pz, fx, fy, fz, rx, ry, rz, focal, fade] at HZ — position in metres in the frame
//         of the shot's set, forward and right unit vectors; S is the shot's own clock (dir.frame(F).S) and speed its
//         rate dS/dF (the world clock's where the shot has none)
// events: { F, kind, loc, … } sorted by F (screen seconds). loc: the place the sound is in (see locs). p: where
//         (metres, in the frame `cam` is in for that place's shots); a: 0…1 loudness within its kind; i/j: indices;
//         v: impact speed m/s; rate: the place's clock rate where it is slowed. Continuous sounds are <kind>_on/_off
//         pairs (env: [[F, level], …] where the level moves); cut: true marks an on/off made by the picture cutting to
//         or from the place while the sound goes on in the world (t0: when it really began).
// locs:   { name, f0, f1, act, n, part? } — the places in screen time, from the shot list: kitchen, garden, bowling,
//         diner, lcc, pad, orbit, moon; act/n: the film's location (1 home … 7 ending) they belong to; part: in space,
//         orbit / descent (the way down and the landing, up to the hatch) / chain (the lunar chain).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (p) => import(ROOT + '/src/' + p);
// the strike's bake: state.js fetches it in the browser; hand it the file, so the shots that follow the pins see it
const BAKE = JSON.parse(fs.readFileSync(ROOT + '/src/film3/bake/bowl.json', 'utf8'));
{ const BS = await mod('film3/bowling/state.js'), f0 = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => BAKE });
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
// (two shots share the name 'roll': find shots by time, as the director does — but across a cut whose two ends differ
// in the last bit (go 48.4 | pad 48.400000000000006), take the shot that starts there, not the director's fallback)
const shotAt = (F) => {
  let i = SH.findIndex((s) => F >= s.f0 && F < s.f1);
  if (i < 0) i = SH.findIndex((s) => F >= s.f0 - 1e-6 && F < s.f1);
  return i < 0 ? SH.length - 1 : i;
};
const clockOf = (s) => (F) => (s.S ? s.S(F, (F - s.f0) / (s.f1 - s.f0)) : TL.worldTime(F));
// where a shot is: its set, and on the surface the flags the set lights it by; in space, in orbit or at the site
const placeOf = (s) => (s.set === 'space' ? (s.moon === 'orbit' ? 'orbit' : 'moon')
  : s.set !== 'surface' ? s.set : s.lcc ? 'lcc' : s.interior ? 'kitchen' : s.plume ? 'pad' : 'garden');
const partOf = (s) => (s.set !== 'space' ? undefined : s.moon === 'orbit' ? 'orbit' : s.f0 < M.HATCH.F_open ? 'descent' : 'chain');
const F_BOWL = Math.min(...SH.filter((s) => s.set === 'bowling').map((s) => s.f0));
const F_SPACE0 = Math.min(...SH.filter((s) => s.set === 'space').map((s) => s.f0));
const F_SPACE1 = Math.max(...SH.filter((s) => s.set === 'space').map((s) => s.f1));
const actOf = (s) => (s.set !== 'surface' ? s.set : s.lcc ? 'lcc' : s.f0 < F_BOWL ? 'home' : s.f0 >= F_SPACE1 ? 'ending' : 'launch');
const ACT_N = { home: 1, bowling: 2, diner: 3, lcc: 4, launch: 5, space: 6, ending: 7 };
const shots = SH.map((s) => ({ name: s.name, f0: +s.f0.toFixed(4), f1: +s.f1.toFixed(4), set: s.set, loc: placeOf(s) }));
const locs = [];
for (const s of shots) {
  const S = SH[shots.indexOf(s)], name = s.loc, act = actOf(S), part = partOf(S), l = locs[locs.length - 1];
  if (l && l.name === name && l.act === act && l.part === part) l.f1 = s.f1;
  else locs.push({ name, f0: s.f0, f1: s.f1, act, n: ACT_N[act], ...(part ? { part } : {}) });
}
const placeAt = (F) => placeOf(SH[shotAt(F)]);

// ── small helpers ──
const R = (x, d = 4) => +x.toFixed(d);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mag = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = mag(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const rateOf = (clk, F) => (clk(F + 1e-3) - clk(F - 1e-3)) / 2e-3;
const kw = (x, y, z) => L.kitchenToWorld(x, y, z);
// the first x in [a, b] where pred holds (scanning by step, then bisecting the step that crosses); null if none
function firstOr(pred, a, b, step) {
  let x = a; while (x <= b && !pred(x)) x += step;
  if (x > b) return null;
  let lo = Math.max(a, x - step), hi = x;
  for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (pred(m)) hi = m; else lo = m; }
  return hi;
}
function first(pred, a, b, step, what) {
  const x = firstOr(pred, a, b, step);
  if (x === null) throw new Error('audio3_cues: not found: ' + what);
  return x;
}
// the moments a damped swing x(t) comes back through rest (|x| touches 0) in [a, b]; a: the swing before each,
// relative to the biggest (swings under minRel of it are dropped)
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
const samples = (f0, f1, hz, fn) => { const r = []; for (let k = 0; f0 + k / hz < f1; k++) r.push([f0 + k / hz, fn(f0 + k / hz)]); r.push([f1, fn(f1)]); return r; };

// ── the listener: the camera at HZ, as in the second film ──
const HZ = 120, cam = [];
for (let k = 0; k <= DUR * HZ; k++) {
  const F = Math.min(DUR - 1e-6, k / HZ), i = shotAt(F), fr = dir.frame(Math.max(F, SH[i].f0)), c = fr.cam, u = UNITS[fr.set];
  const fw = norm(sub(c.target, c.pos));
  let rt = norm(cross(fw, c.up || [0, 1, 0]));
  if (c.roll) { const up = cross(rt, fw), cs = Math.cos(c.roll), sn = Math.sin(c.roll); rt = rt.map((x, j) => x * cs + up[j] * sn); }
  const speed = (clockOf(SH[i])(F + 1e-3) - fr.S) / 1e-3;
  cam.push([R(F), R(fr.S, 5), R(speed, 5), i, ...c.pos.map((x) => R(x * u, 3)), ...fw.map((x) => R(x, 5)), ...rt.map((x) => R(x, 5)), R(c.focal, 2), R(fr.look?.fade ?? 1)]);
}

// ── events ──
const ev = [];
const add = (F, kind, loc, o = {}) => {
  const e = { F: R(F), kind, loc };
  const rd = (v) => (typeof v === 'number' ? R(v) : Array.isArray(v) ? v.map(rd) : v);
  for (const [k, v] of Object.entries(o)) if (v !== undefined) e[k] = k === 'i' || k === 'j' ? v : rd(v);
  ev.push(e);
};
// a continuous sound in the world from t0 to t1 (Infinity: never stops), heard while one of `places` is on screen:
// an on/off pair (same loc) per stretch of picture in one place; env: its level (level(F)) at 10 Hz; on0: more for
// the pair that starts with the sound itself, off1: for the pair that ends with it
function heard(kind, places, t0, t1, o = {}, level = null, on0 = {}, off1 = {}) {
  const spans = [];
  for (const l of locs) {
    if (!places.includes(l.name)) continue;
    const s = spans[spans.length - 1];
    if (s && s.name === l.name && Math.abs(s.f1 - l.f0) < 1e-6) s.f1 = l.f1; else spans.push({ name: l.name, f0: l.f0, f1: l.f1 });
  }
  const pAt = (F) => (typeof o.p === 'function' ? o.p(F) : o.p);
  for (const l of spans) {
    const on = Math.max(l.f0, t0), off = Math.min(l.f1, t1);
    if (off <= on) continue;
    add(on, kind + '_on', l.name, { ...o, p: pAt(on), ...(on > t0 ? { cut: true, t0 } : on0), env: level ? samples(on, off - 1e-6, 10, level) : undefined });
    add(off, kind + '_off', l.name, { p: pAt(off - 1e-6), ...(off < t1 ? { cut: true } : off1) });
  }
}
// the last moment a level is above zero before `to` (Infinity if it still is then)
function lastOn(level, from, to, step = 0.01) {
  if (level(to - 1e-6) > 1e-9) return Infinity;
  let k = 0; while (to - k * step > from && level(to - k * step) <= 1e-9) k++;
  let lo = to - k * step, hi = lo + step;                    // on at lo, off at hi
  for (let j = 0; j < 50; j++) { const m = (lo + hi) / 2; if (level(m) > 1e-9) lo = m; else hi = m; }
  return hi;
}

// ── 1. home: the kitchen and the garden (timeline.js: screen time F; the balls fly in world time S = worldTime(F)) ──
{
  const K = TL.K, rt = (F) => rateOf(TL.worldTime, F);
  const addK = (F, kind, loc, o = {}) => add(F, kind, loc, { ...o, rate: Math.abs(rt(F) - 1) > 0.01 ? rt(F) : undefined });
  // the alarm clock rings at 7:00, hops and walks to the first domino; its ring fades out (clockPose; where: the
  // case's centre, film2 props alarmClock: R 5.4 on 0.9 legs)
  const clockP = (F) => kw(K.clock.x + TL.clockPose(F).dx, 6.3, K.clock.z);
  const ring = (F) => TL.clockPose(F).ring;
  const fadeA = first((F) => ring(F) < 1 - 1e-9, K.clock.alarm + 0.01, 30, 0.01, 'alarm fade');
  const fadeB = first((F) => ring(F) <= 1e-9, fadeA, 30, 1e-3, 'alarm silent');
  addK(K.clock.alarm, 'alarm_on', 'kitchen', { p: clockP(K.clock.alarm) });
  addK(fadeA, 'alarm_off', 'kitchen', { fade: fadeB - fadeA, p: clockP(fadeA) });
  // the walk ends against the first domino, which starts to tip (the line's T0)
  addK(K.line.T0, 'clock_nudge', 'kitchen', { p: kw(K.slabs[0].x, K.slabs[0].h / 2, K.slabs[0].z) });
  // the table line: K.C[k] = slab k meets slab k + 1 (the last: the hardcover comes down on the spoon's handle)
  const vol = (s) => s.h * s.w * s.t, vMax = Math.max(...K.slabs.map(vol));
  K.C.forEach((t, k) => {
    const s = K.slabs[k], nx = K.slabs[k + 1], th = K.line.thc[k];
    const kind = !nx ? 'book_spoon' : nx.kind === 'domino' ? 'domino_click' : s.kind === 'domino' ? 'domino_book' : 'book_thud';
    addK(t, kind, 'kitchen', { i: k, h: s.h / 100, a: Math.cbrt(vol(s) / vMax), p: kw(s.x + Math.sin(th) * s.h, Math.cos(th) * s.h, s.z) });
  });
  // the hardcover rides the spoon's handle down flat (hardcoverAngle, spoonTilt: 0.22 s): the handle slaps the
  // table under the book, the bowl throws the ball; the spoon shivers after
  const spP = kw(K.spoon.x, K.spoon.yPivot, K.spoon.zPivot), hc = K.slabs[K.slabs.length - 1];
  touches((F) => TL.spoonTilt(F) - K.spoon.tilt1, K.hit, K.hit + 2, 0.1).forEach((o, j) => {
    if (!j) addK(o.t, 'book_land', 'kitchen', { p: kw(hc.x + hc.h / 2, hc.t, hc.z) });
    addK(o.t, j ? 'spoon_rattle' : 'spoon_slap', 'kitchen', { i: j || undefined, a: o.a, p: spP });
  });
  // the red rubber ball (BALL.E in world time, BALL.EF in screen time; positions in world metres)
  const B = TL.BALL, bAt = (S) => B.path.at(S - B.S0);
  const vIn = (S) => sub(bAt(S - 1e-4), bAt(S - 2e-4)).map((x) => x / 1e-4);
  addK(B.EF.launch, 'ball_launch', 'kitchen', { p: B.P0 });
  addK(B.EF.window, 'ball_window', 'kitchen', { p: bAt(TL.worldTime(B.EF.window)) });
  // down onto the garden path (gravel), onto the gnome's hat — BONK — onto the green twice; it rolls to the cup
  const hits = [['bounce1', 'ball_bounce', 'path'], ['bonk', 'gnome_bonk', 'hat'], ['bounce2', 'ball_bounce', 'green'], ['bounce3', 'ball_bounce', 'green']];
  const vs = hits.map(([k]) => mag(vIn(B.E[k]))), vMx = Math.max(...vs);
  let nb = 0;
  hits.forEach(([k, kind, on], j) => addK(B.EF[k], kind, 'garden', { i: kind === 'ball_bounce' ? nb++ : undefined, on, v: vs[j], a: vs[j] / vMx, p: k === 'bonk' ? B.H : bAt(B.E[k]) }));
  addK(B.EF.bounce3, 'ball_roll_on', 'garden', { p: B.B3 });
  addK(B.EF.lip, 'ball_roll_off', 'garden', { p: B.lip });
  // over the lip and down the cup: onto its bottom (i 0), a small bounce (i 1), rest
  const floor = bAt(B.E.gone)[1];
  touches((S) => bAt(S)[1] - floor, B.E.lip, B.E.gone + 0.2, 0.02, 1e-5).forEach((o, j) =>
    addK(TL.screenTime(o.t), 'putt_drop', 'garden', { i: j, a: o.a, p: bAt(o.t) }));
  // the gnome rocks on its base after the bonk (gnomeRock): a knock each time it comes back down flat
  const gn = [TL.GNOME.pos[0], 0, TL.GNOME.pos[1]];
  touches((F) => TL.gnomeRock(F), B.EF.bonk, B.EF.bonk + 4, 0.15).forEach((o, j) => addK(o.t, 'gnome_rock', 'garden', { i: j, a: o.a, p: gn }));

  // ── 7. the ending: the golf ball comes home (GOLF.E world, GOLF.EF screen); the cube; the alarm again ──
  const G = TL.GOLF, gAt = (S) => G.path.at(S - G.S0), gv = (F) => G.speedAt(G.E.bonk - TL.worldTime(F));
  const fEnd = locs.find((l) => l.act === 'ending').f0, fIn = Math.max(G.EF.start, fEnd);
  // the fall: out of the sky, white-hot while it is fast (golfState's heat: speed over 60 m/s), down onto the hat
  const cool = first((F) => gv(F) <= 60, G.EF.start, G.EF.bonk, 1e-3, 'golf slows');
  add(fIn, 'meteor_on', placeAt(fIn), { cut: fIn > G.EF.start ? true : undefined, t0: fIn > G.EF.start ? G.EF.start : undefined,
    v: gv(fIn), p: gAt(TL.worldTime(fIn)), env: samples(fIn, G.EF.bonk - 1e-4, 20, gv) });
  if (cool > fIn) add(cool, 'meteor_cool', 'garden', { v: gv(cool), p: gAt(TL.worldTime(cool)) });
  addK(G.EF.bonk, 'meteor_off', 'garden', { p: G.H });
  addK(G.EF.bonk, 'golf_bonk', 'garden', { v: mag(sub(gAt(G.E.bonk - 1e-4), gAt(G.E.bonk - 2e-4))) / 1e-4, p: G.H });
  touches((F) => TL.gnomeRock(F), G.EF.bonk, G.EF.bonk + 4, 0.15).forEach((o, j) => addK(o.t, 'gnome_rock', 'garden', { i: j, a: o.a, p: gn }));
  addK(G.EF.window, 'golf_window', 'kitchen', { p: G.entry });
  // down on the teaspoon's handle: the handle clinks into the saucer, the bowl flicks the cube; the spoon rattles
  addK(G.EF.hit, 'golf_spoon', 'kitchen', { p: G.hitPos });
  const tsP = kw(...TL.TSP.pivot);
  touches((F) => TL.tspTilt(F) - TL.TSP.tilt1, G.EF.hit, G.EF.hit + 3, 0.015).forEach((o, j) =>
    addK(o.t, j ? 'teaspoon_rattle' : 'teaspoon_clink', 'kitchen', { i: j || undefined, a: o.a, p: tsP }));
  addK(TL.PLOPC.F_launch, 'cube_flick', 'kitchen', { p: kw(...TL.PLOPC.p0) });
  addK(G.EF.land, 'golf_land', 'kitchen', { p: G.land });
  addK(G.EF.land, 'golf_roll_on', 'kitchen', { p: G.land });
  addK(G.EF.rest, 'golf_roll_off', 'kitchen', { p: G.rest });
  addK(TL.PLOPC.F_plop, 'plop', 'kitchen', { p: kw(...TL.PLOPC.pIn) });
  // the alarm clock rings again at 7:02 — and nothing in clockPose stops it
  addK(TL.RING2, 'alarm2_on', 'kitchen', { p: clockP(TL.RING2) });
  add(DUR, 'alarm2_off', 'kitchen', { cut: true, p: clockP(DUR - 1e-6) });
  // the end title (the director's title fade), for the music
  const title = (F) => dir.frame(F).title || 0, tOn = first((F) => title(F) > 0, fEnd, DUR - 1e-6, 0.01, 'title');
  add(tOn, 'title_on', placeAt(tOn));
  const tOff = first((F) => title(F) <= 0, tOn + 0.5, DUR - 1e-6, 0.01, 'title off');
  add(tOff, 'title_off', placeAt(tOff));
  // the launch heard at home (rumble(): it arrives SOUND_DELAY after T−0 and thins out as the rocket climbs away,
  // until rumble() is 0): wherever home is on screen; the cup chatters on its saucer in the kitchen
  const fR = TL.LIFTOFF + TL.SOUND_DELAY, fR1 = lastOn(TL.rumble, fR, DUR);
  heard('rumble', ['kitchen', 'garden'], fR, fR1, { p: LL.rocketBase(TL.LIFTOFF), delay: TL.SOUND_DELAY }, TL.rumble);
  heard('cup_chatter', ['kitchen'], fR, fR1, { p: kw(K.cup.x, K.cup.rimY, K.cup.z) }, TL.rumble);
}

// ── 2. the bowling alley (bowling/layout.js: the alley's clock S, slow motion at the strike) ──
{
  const P = BL.BALLPATH, T = P.T, sc = BL.screenOfAlley;
  const addB = (S, kind, o = {}) => add(sc(S), kind, 'bowling', { ...o, rate: Math.abs(BL.speedAt(S) - 1) > 0.01 ? BL.speedAt(S) : undefined });
  // out of the hood's dark mouth along the rails' straight start (BALLPATH.at), to rest (a 6 mm rock); CLUNK, the
  // accelerator kicks; along the chrome track
  const r0 = first((S) => mag(sub(P.at(S), P.at(0))) > 1e-5, 0, T.clunk, 1e-3, 'roll-out');
  const vz0 = P.vel(r0 + 0.01)[2];
  const r1 = first((S) => P.vel(S)[2] * vz0 <= 0, r0 + 0.01, T.clunk, 1e-4, 'roll-out rest');
  addB(r0, 'return_roll_on', { p: P.at(r0) });
  addB(r1, 'return_roll_off', { p: P.at(r1) });
  addB(T.clunk, 'return_clunk', { p: P.at(T.clunk) });
  addB(T.clunk, 'rail_roll_on', { p: P.at(T.clunk) });
  addB(T.trackEnd, 'rail_roll_off', { p: P.at(T.trackEnd) });
  // off the bent end: THUD on the lane, a little hop, thud; it rolls down the lane
  const vLand = Math.abs(P.vel(T.land - 2e-3)[1]), vHop = Math.abs(P.vel(T.hopEnd - 2e-3)[1]);
  addB(T.land, 'bowling_thud', { i: 0, v: vLand, a: 1, p: P.at(T.land) });
  addB(T.hopEnd, 'bowling_thud', { i: 1, v: vHop, a: vHop / vLand, p: P.at(T.hopEnd) });
  addB(T.hopEnd, 'bowling_roll_on', { p: P.at(T.hopEnd) });
  // the strike, read off the bake (240 Hz). A contact is a jump in a body's momentum beyond what gravity gives it; two
  // bodies jumping together with opposite impulses hit each other, a lone jump is the deck, a gutter, a kickback, the
  // pit, the back cushion. The bake records a pin's base: velocities are taken at its centre of mass (the revolved
  // convex hull of the profile — the bake's collider — uniformly dense)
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
  // what a lone body hit, from where it is and which way it was pushed (sim/bowl.mjs's boxes)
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
    if (!c) { const on = surface(a); kind = pa ? 'pin_fall' : on === 'deck' ? 'bowling_thud' : 'ball_pit'; o = { i: pa || undefined, on, p: a.at }; }
    else if (!pa) { kind = 'pin_strike'; o = { i: bodies[c.b].pin, p: mid(a.at, c.at) }; }
    else { kind = 'pin_clatter'; o = { i: Math.min(pa, bodies[c.b].pin), j: Math.max(pa, bodies[c.b].pin), p: mid(a.at, c.at) }; }
    hitEv.push({ S, kind, J, o });
  }
  const jMax = {};
  for (const e of hitEv) jMax[e.kind] = Math.max(jMax[e.kind] || 0, e.J);
  for (const e of hitEv) addB(e.S, e.kind, { ...e.o, J: e.J, a: e.kind === 'bowling_thud' ? e.J / BL.BALL_M / vLand : e.J / jMax[e.kind] });
  // the ball leaves the deck for the pit
  const ball = bodies[0], iOff = ball.p.findIndex((q, i) => i > 0 && q[1] < BL.BALL_R - 0.004);
  if (iOff > 0 && t0 + iOff / hz < S_END) addB(t0 + iOff / hz, 'bowling_roll_off', { p: ball.p[iOff] });
  // the last pin to go teeters on its base first (the bake's own measure: tilted 4°–30°) — and over it goes
  const fall = BAKE.fallT.map((t) => (t == null ? -1 : t)), kLast = fall.indexOf(Math.max(...fall)), fb = Math.round(fall[kLast] * hz);
  const tl = bodies[kLast + 1].tilt;
  let run = null, best = null;
  for (let i = 0; i < fb; i++) { if (tl[i] > 4 && tl[i] < 30) { run = run ?? i; if (!best || i - run > best[1] - best[0]) best = [run, i]; } else run = null; }
  if (best) {
    addB(t0 + best[0] / hz, 'pin_teeter_on', { i: BL.PINS[kLast].n, p: bodies[kLast + 1].p[best[0]] });
    addB(t0 + (best[1] + 1) / hz, 'pin_teeter_off', { i: BL.PINS[kLast].n, p: bodies[kLast + 1].p[best[1]] });
  }
  // the scoring screen over the lane: STRIKE! (where: what the score shot looks at)
  add(BL.STRIKE_F, 'score_strike', 'bowling', { p: dir.frame(BL.STRIKE_F).cam.target });
}

// ── 3. the diner (diner/layout.js: the diner's clock S; EV in screen time; counter cm → metres by cw) ──
{
  const sc = DN.screenOfDiner, E = DN.GUM.E, EV = DN.EV, cw = DN.cw;
  const rt = (F) => rateOf(DN.dinerTime, F);
  const addF = (F, kind, o = {}) => add(F, kind, 'diner', { ...o, rate: Math.abs(rt(F) - 1) > 0.01 ? rt(F) : undefined });
  const addD = (S, kind, o = {}) => addF(sc(S), kind, o);
  const gp = (S) => cw(DN.gumState(S).pos), mach = cw([DN.MACHINE.mouthX, DN.MACHINE.mouthY, DN.MACHINE.z]);
  // the crank turns by itself, once round in two ratcheting halves; the flap rattles as the gumball comes down
  // inside; the gumball pushes it open and drops out; the flap falls back
  addF(EV.crank0, 'crank_ratchet', { i: 0, dur: EV.crankHalf - EV.crank0, p: mach });
  addF(EV.crank1, 'crank_ratchet', { i: 1, dur: EV.crankEnd - EV.crank1, p: mach });
  addF(EV.rattle, 'flap_rattle_on', { taps: touches((S) => DN.flapAngle(S), 0, E.appear, 0.05, 1e-5).map((o) => [sc(o.t), o.a]), p: mach });
  addF(EV.appear, 'flap_rattle_off', { p: mach });
  addF(EV.out, 'gumball_out', { p: gp(E.mouth) });
  touches((S) => DN.flapAngle(S), E.mouth + 0.02, E.mouth + 1.5, 0.05).forEach((o, j) => addD(o.t, 'flap_clack', { i: j, a: o.a, p: mach }));
  // down onto the counter, a hop, a roll along it and down into the bowl of the teaspoon lying across its way
  // (SPOON_ENV lifts it), where it clinks against the salt shaker's heel, rolls back and rocks to rest (a damped
  // swing about GUM_REST) — the spoon rattling nervously on the plate's rim (tspPose)
  const vy = (S) => Math.abs(sub(DN.gumState(S - 1e-4).pos, DN.gumState(S - 2e-4).pos)[1]) / 1e-4 / 100;
  addF(EV.land, 'gumball_drop', { v: vy(E.land), a: 1, p: gp(E.land) });
  addD(E.hop, 'gumball_bounce', { v: vy(E.hop), a: vy(E.hop) / vy(E.land), p: gp(E.hop) });
  addD(E.hop, 'gumball_roll_on', { p: gp(E.hop) });
  const s0 = firstOr((S) => DN.gumState(S).pos[1] > DN.GUM_R + 0.005, E.hop + 1e-3, E.clink, 1e-4) ?? E.clink;
  const G = DN.GUM, rock1 = firstOr((S) => Math.exp(-G.beta * (S - E.clink)) * Math.hypot(G.x0, G.Bc) < 0.05, E.clink, DN.FLIGHT.t0, 1e-3) ?? DN.FLIGHT.t0;
  addD(s0, 'gumball_roll_off', { p: gp(s0) });
  addD(s0, 'gumball_spoon_on', { clink: EV.clink, p: gp(s0) });
  addF(EV.clink, 'gumball_clink', { p: gp(E.clink) });
  addD(rock1, 'gumball_spoon_off', { p: cw(DN.GUM_REST) });
  const spoonP = cw(DN.TSP_END);
  const rat = touches((S) => DN.tspPose(S).tilt - DN.TSP_POSE.tilt, E.clink, DN.PANCAKE.tTouch - 0.01, 0.1);
  rat.forEach((o, j) => addD(o.t, 'spoon_rattle', { i: j, a: o.a, p: spoonP }));
  // the condiment line: salt → pepper → sugar → ketchup (LINE.C) → the turner's handle (KET.tHit)
  const C = DN.CONDS, vol = (c) => c.h * c.d * c.d, vMax = Math.max(...C.map(vol));
  [EV.salt, EV.pepper, EV.sugar, EV.ketchup].forEach((F, i) => {
    const c = C[i], th = DN.LINE.thc[i];
    addF(F, 'condiment_clink', { i, what: c.kind, on: C[i + 1]?.kind ?? 'turner', h: c.h / 100, a: Math.cbrt(vol(c) / vMax),
      p: i < C.length - 1 ? cw([c.px - Math.sin(th) * c.h, Math.cos(th) * c.h, c.z]) : cw(DN.TURNER.H) });
  });
  // the turner snaps flat; the pancake flies the length of the counter, flipping, and comes down on the spoon's
  // handle — the spoon flicks the gumball up, the pancake slaps the plate, the spoon recoils; into the tube; the
  // lid drops shut; WHOOSH
  addF(EV.snap, 'turner_snap', { p: cw(DN.TURNER.heel) });
  addF(EV.snap, 'pancake_flip', { dur: EV.cakeLand - EV.snap, p: cw(DN.PANCAKE.start) });
  addF(EV.cakeTouch, 'spoon_flick', { p: spoonP });
  addF(EV.cakeLand, 'pancake_slap', { p: cw(DN.PANCAKE.land) });
  const tLow = DN.tspPose(DN.PANCAKE.tLand).tilt;
  touches((S) => DN.tspPose(S).tilt - tLow, DN.PANCAKE.tLand, DN.PANCAKE.tLand + 1, 0.1).forEach((o, j) => addD(o.t, 'spoon_rattle', { i: rat.length + j, a: o.a, recoil: true, p: spoonP }));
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
  // out of the pneumatic tube: the gumball pops out of the nozzle (EV.pop), knocking its flap open; it falls back
  const nozzle = dw([LC.NOZZLE.x, LC.NOZZLE.y, LC.ZA]);
  addF(EV.pop, 'tube_arrive', { p: nozzle });
  const tArr = first((S) => LC.flapAngle(S) > 0, LC.S_POP - 0.2, LC.S_POP + 0.1, 1e-4, 'nozzle flap');
  touches((S) => LC.flapAngle(S), tArr, tArr + 1.5, 0.05).forEach((o, j) => addL(o.t, 'flap_clack', { i: j, a: o.a, p: nozzle }));
  // CLACK into the Newton's cradle; it goes on clacking, dying away (cradleClacks), while the room is on screen
  addF(EV.clack, 'cradle_clack', { i: 0, a: 1, p: dw(LC.ballPos(0, 0)) });
  for (const [k, c] of LC.cradleClacks(LC.S_CLACK + 1e-6, LC.lccTime(LC.L_END)).entries())
    addL(c.S, 'cradle_clack', { i: k + 1, a: c.amp, p: dw(LC.ballPos(k % 2 ? 0 : 4, 0)) });
  // the gumball ricochets off ball 1: three bounces (EV.ric), a roll to a stop at the desk's back edge
  const gp = (S) => dw(LC.gumState(S).pos), gpc = (S) => LC.gumState(S).pos;
  const onBase = (p) => p[0] > LC.CRADLE.x0 && p[0] < LC.CRADLE.x1 && Math.abs(p[2] - LC.CRADLE.zc) < LC.CRADLE.zHalf;
  const vys = EV.ric.map((F) => { const S = LC.lccTime(F); return Math.abs(gpc(S - 1e-4)[1] - gpc(S - 2e-4)[1]) / 1e-4 / 100; });
  EV.ric.forEach((F, i) => addF(F, 'gumball_bounce', { i, on: onBase(gpc(LC.lccTime(F))) ? 'cradle_base' : 'desk', v: vys[i], a: vys[i] / Math.max(...vys), p: gp(LC.lccTime(F)) }));
  const sR = LC.lccTime(EV.ric[EV.ric.length - 1]);
  const sStop = first((S) => mag(sub(gpc(S), gpc(S + 0.05))) < 1e-6, sR + 1e-3, sR + 20, 1e-3, 'gumball stops');
  addL(sR, 'gumball_roll_on', { p: gp(sR) });
  addL(sStop, 'gumball_roll_off', { p: gp(sStop) });
  // the last ball shoves the doughnut: it rolls off the cradle's base (a step down onto the desk), along the desk,
  // curls in (EV.curl) and spins like a coin on the button (hz: its wobble, the heading's turn rate, rising) —
  // slaps down flat — CLICK
  const dp = (S) => dw(LC.donutState(S).pos), MOT = LC.DONUT_MOT;
  const wob = (F) => { const t = LC.lccTime(F) - LC.S_CLACK, i = Math.min(MOT.n - 2, Math.max(1, Math.round(t / MOT.dt))); return (MOT.PHI[i + 1] - MOT.PHI[i - 1]) / (2 * MOT.dt) / (2 * Math.PI); };
  addF(EV.clack, 'donut_roll_on', { p: dp(LC.S_CLACK) });
  addF(EV.stepDown, 'donut_step', { p: dp(LC.lccTime(EV.stepDown)) });
  addF(EV.curl, 'donut_curl', { p: dp(LC.lccTime(EV.curl)) });
  addF(EV.spin, 'donut_roll_off', { p: dp(LC.lccTime(EV.spin)) });
  const btn = dw([LC.BUTTON.x, LC.BUTTON.h, LC.BUTTON.z]);
  addF(EV.spin, 'donut_spin_on', { p: btn, hz: samples(EV.spin, EV.press - 1e-3, 10, wob) });
  addF(EV.press, 'donut_spin_off', { p: btn });
  addF(EV.press, 'donut_slap', { p: btn });
  addF(EV.press, 'button_press', { p: btn });
  // AUTO SEQUENCE START on the screens; the countdown clock runs (the digit lcc/build.js shows: hold → 5, then ⌊T⌋)
  addF(first((F) => LC.startK(F) > 0, LC.F_PRESS - 0.5, LC.L_END, 1e-3, 'auto sequence'), 'auto_seq_start');
  const shown = (F) => { const cd = LC.countdown(F); return cd.hold ? 5 : Math.floor(cd.T + 1e-6); };
  for (let F = LC.F_PRESS - 0.5, d = shown(F); F < TL.LIFTOFF + 0.5; F += 1e-3) {
    const d1 = shown(F + 1e-3);
    if (d1 !== d) { addF(first((x) => shown(x) === d1, F, F + 1e-3, 1e-5, 'countdown'), 'countdown_beep', { T: d1 }); d = d1; }
  }
}

// ── 5. the launch pad (launch/layout.js: real time; world metres) ──
{
  const P = LL.PAD, tw = LL.TOWER, eng = (F) => { const b = LL.rocketBase(F); return [b[0], b[1] + LL.ENG.yExit, b[2]]; };
  // the tower's arm swings away (armAngle) — while the control room is on screen
  const armP = [P.x + Math.cos(tw.az) * tw.d, P.y + tw.armY, P.z + Math.sin(tw.az) * tw.d], arm1 = LL.armAngle(LL.F_ARM + 60);
  add(LL.F_ARM, 'arm_swing_on', 'pad', { p: armP });
  add(first((F) => LL.armAngle(F) >= arm1 - 1e-12, LL.F_ARM, LL.F_ARM + 60, 0.01, 'arm away'), 'arm_swing_off', 'pad', { p: armP });
  // T−3: the engines start (thrust ramps up), the roar wherever the pad is on screen; T−0: the clamps let go
  const full = first((F) => LL.thrust(F) >= 1 - 1e-9, LL.F_IGN, LL.F_IGN + 5, 1e-3, 'full thrust');
  add(LL.F_IGN, 'ignition', 'pad', { rise: full - LL.F_IGN, p: eng(LL.F_IGN) });
  heard('launch_roar', ['pad'], LL.F_IGN, Infinity, { p: eng(LL.F_IGN) }, LL.thrust);
  add(LL.F_LIFT, 'liftoff', 'pad', { p: LL.rocketBase(LL.F_LIFT) });
}

// ── 6. space: the ship in orbit and coming down; the Moon's chain (moon/layout.js: real time F; site metres) ──
{
  const sw = (p) => siteW(p[0], p[1], p[2]).map((x) => x * UNITS.space);
  const addM = (F, kind, o = {}) => add(F, kind, placeAt(F), o);
  const gy = groundY(M.SHIP.x, M.SHIP.z);
  // the engines: lit in orbit (the orbit shot's own thrust), on through the descent (shipThrust), throttled up near
  // the ground, cut just after touchdown; the legs swing out on the way down
  const thrustAt = (F) => { const fr = dir.frame(F); return fr.shipOverride ? fr.shipOverride.thrust : shipState(F).thrust; };
  const shipP = (F) => { const fr = dir.frame(F); return sw(fr.shipAt ? fr.shipAt.pos : [M.SHIP.x, gy + M.shipH(F), M.SHIP.z]); };
  const e0 = first((F) => thrustAt(F) > 1e-9, F_SPACE0, M.DESC.F_TD, 0.01, 'ship engines');
  const e1 = first((F) => shipState(F).thrust <= 1e-9, M.DESC.F_CUT, M.DESC.F_CUT + 5, 1e-3, 'engines out');
  const eUp = first((F) => thrustAt(F) >= 0.9 * thrustAt(e0 + 2), e0, e0 + 2, 1e-3, 'engines up');
  heard('ship_engine', ['orbit', 'moon'], e0, M.DESC.F_CUT, { p: shipP }, thrustAt, { rise: eUp - e0 }, { fade: e1 - M.DESC.F_CUT });
  const th0 = first((F) => M.shipThrust(F) > 0.75 + 1e-12, M.DESC.F0, M.DESC.F_CUT, 1e-3, 'throttle up');
  const th1 = first((F) => M.shipThrust(F) >= 1 - 1e-12, th0, M.DESC.F_CUT, 1e-3, 'throttle full');
  addM(th0, 'ship_throttle_up', { dur: th1 - th0, p: shipP(th0) });
  const l0 = first((F) => shipState(F).legs > 0, M.DESC.F0, M.DESC.F_TD, 1e-3, 'legs'), l1 = first((F) => shipState(F).legs >= 1 - 1e-9, l0, M.DESC.F_TD, 1e-3, 'legs out');
  addM(l0, 'legs_deploy_on', { p: shipP(l0) });
  addM(l1, 'legs_deploy_off', { p: shipP(l1) });
  addM(M.DESC.F_TD, 'touchdown', { p: sw([M.SHIP.x, gy, M.SHIP.z]) });
  // the hatch opens; the plunger pops the golf ball out; it bounces (BALL1.events), rolls, taps the first slate
  const b1 = (F) => sw(M.ball1State(F).pos);
  addM(M.HATCH.F_open, 'hatch_open', { dur: M.HATCH.T_open, p: b1(M.HATCH.F_open) });
  addM(M.HATCH.F_pop, 'ball_pop', { p: b1(M.HATCH.F_pop) });
  const vMx = Math.max(...M.BALL1.events.map((e) => -e.vy));
  M.BALL1.events.forEach((e, i) => addM(e.F, 'golf_bounce', { i, v: Math.hypot(e.vy, e.vh), a: -e.vy / vMx, p: sw(e.p) }));
  addM(M.BALL1.rollFrom.F, 'golf_roll_on', { p: sw(M.BALL1.rollFrom.p) });
  addM(M.F_HIT1, 'golf_roll_off', { p: b1(M.F_HIT1) });
  addM(M.F_HIT1, 'slate_tap', { p: b1(M.F_HIT1) });
  // the slates: LINE.C[i] = slate i meets slate i + 1; the last and biggest meets the plank's raised near end
  const vol = (s) => s.h * s.w * s.t, vMax = Math.max(...M.SLATES.map(vol));
  M.SLATES.forEach((s, i) => {
    const th = M.LINE.thc[i], top = [s.px + Math.sin(s.psi) * Math.sin(th) * s.h, s.py + Math.cos(th) * s.h, s.pz + Math.cos(s.psi) * Math.sin(th) * s.h];
    if (i < M.SLATES.length - 1) addM(M.LINE.C[i], 'slate_clack', { i, h: s.h, a: Math.cbrt(vol(s) / vMax), p: sw(top) });
    else addM(M.F_PLANK, 'plank_hit', { i, h: s.h, p: sw(M.plankPoint(-M.PLANK.L / 2, M.PLANK.th, M.PLANK.alpha)) });
  });
  // the plank's near end slams down, the far end flings the hammer and the feather; the near end bounces a little
  const nearEnd = sw(M.plankPoint(-M.PLANK.L / 2, 0, -M.PLANK.alpha));
  addM(M.F_FLING, 'plank_fling', { p: nearEnd });
  touches((F) => M.plankTilt(F) + M.PLANK.alpha, M.F_FLING + 1e-3, M.F_FLING + 3, 0.1).forEach((o, j) => addM(o.t, 'plank_bounce', { i: j, a: o.a, p: nearEnd }));
  // they come down on the plate together (Galileo's drop); the plate goes down, the latch lets go, the driver whips
  // down through the tee; the bungee stops the follow-through; the tee lands ahead and slides
  addM(M.FLIGHT.F_land, 'hammer_land', { p: sw(M.flyer('hammer', M.FLIGHT.F_land + 1e-3).pos) });
  addM(M.FLIGHT.F_land, 'feather_land', { p: sw(M.flyer('feather', M.FLIGHT.F_land + 1e-3).pos) });
  addM(M.F_RELEASE, 'latch_release', { p: sw(M.CLUB.pivot) });
  addM(M.CLUB.F_hit, 'club_drive', { v: M.DRIVE.v, p: sw(M.TEE.ball) });
  const fStop = M.F_RELEASE + M.CLUB.T_SW + M.CLUB.tStop, ca = M.clubAngle(fStop), pv = M.CLUB.pivot;
  addM(fStop, 'bungee_stop', { p: sw([pv[0], pv[1] - Math.cos(ca) * M.CLUB.L, pv[2] + Math.sin(ca) * M.CLUB.L]) });
  const teeL = first((F) => M.teeState(F).lying, M.CLUB.F_hit, M.CLUB.F_hit + 10, 1e-3, 'tee lands');
  const teeR = first((F) => mag(sub(M.teeState(F).pos, M.teeState(F + 0.01).pos)) < 1e-7, teeL + 1e-3, teeL + 10, 1e-3, 'tee rests');
  addM(teeL, 'tee_land', { slide: teeR - teeL, p: sw(M.teeState(teeL).pos) });
}

ev.sort((a, b) => a.F - b.F);
fs.writeFileSync(out, JSON.stringify({ FPS, DUR, HZ, shots, cam, events: ev, locs }));
const kinds = {};
for (const e of ev) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
console.log('wrote', out, '— cam', cam.length, 'rows, events', ev.length, 'of', Object.keys(kinds).length, 'kinds');
console.log(locs.map((l) => `${l.name} ${l.f0}–${l.f1}`).join(' · '));
