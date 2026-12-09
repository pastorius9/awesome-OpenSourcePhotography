// CHAIN REACTION II — export what the sound designer needs, in film time: the listener (camera) path per shot, the
// slow-motion speed, and every sounding event (domino strikes with their size and distance, the kitchen machine,
// the crossing, space, the Moon, the orrery, the fireball, the plop, the alarm). Runs the director in node.
//   node tools/audio2_cues.mjs [out=out/audio2/cues.json]
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const D = await import(ROOT + '/src/film2/director.js');
const TL = await import(ROOT + '/src/film2/timeline.js');
const E = await import(ROOT + '/src/film2/ending.js');
const { CROSS } = await import(ROOT + '/src/film2/surface/crossing.js');
const { FL } = await import(ROOT + '/src/film2/space/flight.js');
const out = process.argv[2] || 'out/audio2/cues.json';
fs.mkdirSync(path.dirname(out), { recursive: true });
const dir = D.makeDirector({});
const FPS = 24, DUR = TL.DURATION, N = Math.round(DUR * FPS);
const shots = dir.shots.map(s => ({ name: s.name, f0: s.f0, f1: s.f1, set: s.set }));
// listener path at 120 Hz: F, S, speed, shot index, position (metres, set-local), forward, right
const HZ = 120, cam = [];
const units = { surface: 1, space: 1000 };
for (let k = 0; k <= DUR * HZ; k++) {
  const F = Math.min(DUR - 1e-6, k / HZ), fr = dir.frame(F), c = fr.cam, u = units[fr.set];
  const f = [c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]], l = Math.hypot(...f);
  const fw = f.map(x => x / l), up = c.up || [0, 1, 0];
  const rt = [fw[1] * up[2] - fw[2] * up[1], fw[2] * up[0] - fw[0] * up[2], fw[0] * up[1] - fw[1] * up[0]], rl = Math.hypot(...rt) || 1;
  const S1 = TL.worldTime(F + 0.001), S0 = TL.worldTime(F);
  cam.push([F, S0, (S1 - S0) / 0.001, shots.findIndex(s => s.name === fr.shot), ...c.pos.map(x => x * u), ...fw, ...rt.map(x => x / rl), c.focal, fr.look?.fade ?? 1]);
}
const ev = [];
const add = (F, kind, o = {}) => ev.push({ F: +F.toFixed(4), kind, ...o });
// the table line (kitchen, film time): clock alarm, domino clicks, books, spoon, tink, landing on the 30 cm domino
add(TL.K.clock.alarm, 'alarm_on'); add(11.95, 'alarm_off');
TL.K.C.forEach((t, k) => add(t, k < 5 ? 'click' : (k === 5 ? 'click_book' : (k === 6 ? 'book_thud' : 'book_spoon')), { k, h: TL.K.slabs[k].h }));
add(TL.K.hit, 'spoon_flip'); add(TL.FLIGHT.launchF, 'launch');
add(TL.FLIGHT.rimF, 'tink'); add(TL.FLIGHT.landF, 'land0');
// the growing line: every strike C[i] (line time) seen through each shot's clock τ(F)
for (const s of dir.shots) {
  const t0 = s.tau ? s.tau(s.f0, 0, s.tau0) : s.f0;
  for (let k = 0; k < (s.f1 - s.f0) * 240; k++) {
    const Fa = s.f0 + k / 240, Fb = Fa + 1 / 240;
    const ta = s.tau ? s.tau(Fa, (Fa - s.f0) / (s.f1 - s.f0), s.tau0) : Fa, tb = s.tau ? s.tau(Fb, (Fb - s.f0) / (s.f1 - s.f0), s.tau0) : Fb;
    TL.LINE.C.forEach((c, i) => {
      if (c >= ta && c < tb) {
        const d = TL.LINE.D[i + 1] || TL.LINE.D[i];
        add(Fa + (c - ta) / (tb - ta) / 240, 'strike', { i, h: TL.LINE.D[i].h, x: d.x, y: d.y || 0, z: d.z, shot: s.name, set: s.set, rate: (tb - ta) * 240 });
      }
    });
    if (s.name === 'fling' && FL.tauF >= ta && FL.tauF < tb) add(Fa, 'fling');
    if (s.name === 'fling' && FL.tauLand >= ta && FL.tauLand < tb) add(Fa, 'hop41');
  }
}
// the crossing: lamps and bell, barrier; the car
add(CROSS.lampsOn, 'bell_on'); add(CROSS.armUp[0], 'bell_off'); add(CROSS.armDown[0], 'barrier'); add(CROSS.armUp[0], 'barrier');
add(42.3, 'toot');
add(46.2, 'gust');
// the Moon: touchdown and bounces (felt, not heard)
add(73.45, 'moon_thud', { a: 1 }); add(73.45 + 2 * 0.52 / 1.62, 'moon_thud', { a: 0.5 }); add(73.45 + 2 * 0.52 / 1.62 + 2 * 0.19 / 1.62, 'moon_thud', { a: 0.25 });
// the ending
add(E.MOTH.takeoff, 'moth_off'); add(E.BUMP_F, 'orrery_bump');
add(85.3, 'quake'); add(85.8, 'kick');
add(90.3, 'reentry_on'); add(91.8, 'reentry_cut');
add(E.METEOR.F0, 'meteor'); add(E.METEOR.F0 + E.METEOR.T * 0.78, 'meteor_flare');
add(E.HOME.F_in, 'home_whoosh'); add(E.HOME.F_rim, 'tink2'); add(E.HOME.F_plop, 'plop');
add(TL.RING2, 'alarm2_on'); add(113.6, 'alarm2_off');
add(114.4, 'title');
ev.sort((a, b) => a.F - b.F);
fs.writeFileSync(out, JSON.stringify({ FPS, DUR, HZ, shots, cam, events: ev, slow: [] }));
console.log('wrote', out, 'events', ev.length, 'strikes', ev.filter(e => e.kind === 'strike').length);
