// The strike, simulated with Rapier and baked at 240 Hz: the red ball (7 kg) arrives from the analytic path of
// bowling/layout.js at z = −16.35 and hits the 1-3 pocket; ten pins (1.53 kg convex hulls of the USBC profile) fly
// off the deck into the gutters, the kickbacks, the pit and the back cushion.
//   node src/film3/sim/bowl.mjs [--search] [--xP=0.066 --entry=4 --vTrack=6.7] [--out=src/film3/bake/bowl.json]
import RAPIER from '@dimforge/rapier3d-compat';
import fs from 'node:fs';
import * as B from '../bowling/layout.js';

await RAPIER.init();
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? '1']; }));

const HZ = 240, SUB = 4, DT = 1 / (HZ * SUB), DUR = 2.6;
const { LANE, PINS, BALL_R, BALL_M, PIN_M, PIN_PROFILE, half } = B;

// pin hull points (lathe of the profile, 20 around)
const PIN_PTS = (() => {
  const pts = [];
  for (const [r, h] of PIN_PROFILE) {
    if (r < 1e-4) { pts.push(0, h, 0); continue; }
    for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; pts.push(r * Math.cos(a), h, r * Math.sin(a)); }
  }
  return new Float32Array(pts);
})();

// pins are never set perfectly: a seed jitters each spot by a millimetre or two
function rng(seed) { let s = (seed >>> 0) || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function simulate(opts, record = false) {
  const path = B.makeBallPath(opts);
  const rnd = rng(opts.seed || 0), jit = opts.seed ? 0.0018 : 0;
  const world = new RAPIER.World({ x: 0, y: -B.G, z: 0 });
  world.timestep = DT;
  world.numSolverIterations = 10;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const box = (cx, cy, cz, hx, hy, hz, f, e) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setFriction(f).setRestitution(e), fixed);
  const z0 = -15.5, zEnd = LANE.len * -1;
  // lane and pin deck (top at y = 0)
  box(0, -0.05, (z0 + zEnd) / 2, half, 0.05, (zEnd - z0) / -2, 0.22, 0.25);
  // gutters: a floor 7 cm down, then the capping and the kickbacks (walls along the deck)
  for (const s of [-1, 1]) {
    box(s * (half + LANE.gutterW / 2), -0.075, (z0 + zEnd) / 2, LANE.gutterW / 2, 0.005, (zEnd - z0) / -2, 0.3, 0.2);
    // the gutter's curved inner wall, approximated by a 45° slab
    box(s * (half + 0.035), -0.04, (z0 + zEnd) / 2, 0.035, 0.005, (zEnd - z0) / -2, 0.3, 0.2);
    box(s * (half + LANE.gutterW + 0.02), 0.2, -18.6, 0.02, 0.6, 1.6, 0.3, 0.55);          // kickback
  }
  // the pit: floor, the back cushion (soft: little bounce, lots of friction), the pinsetter's underside above the deck
  box(0, LANE.pitY - 0.05, -19.62, 1.2, 0.05, 0.47, 0.6, 0.1);
  box(0, 0.25, LANE.pitZ - 0.05, 1.2, 0.65, 0.05, 0.95, 0.02);
  box(0, 0.95, -18.85, 1.2, 0.03, 1.25, 0.4, 0.2);
  box(0, 1.2, LANE.maskZ, 1.2, 0.47, 0.02, 0.4, 0.2);
  // the ball
  const ballBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...path.pB).setLinvel(...path.vB)
    .setAngvel({ x: path.vB[2] / BALL_R, y: 0, z: -path.vB[0] / BALL_R }).setCcdEnabled(true).setLinearDamping(0).setAngularDamping(0.02));
  world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setMass(BALL_M).setFriction(0.18).setRestitution(0.45), ballBody);
  // the pins
  const pins = PINS.map((p) => {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x + (rnd() - 0.5) * 2 * jit, 0.0005, p.z + (rnd() - 0.5) * 2 * jit).setCcdEnabled(true).setAngularDamping(0.05).setLinearDamping(0.02));
    world.createCollider(RAPIER.ColliderDesc.convexHull(PIN_PTS).setMass(PIN_M).setFriction(0.3).setRestitution(0.5), b);
    return b;
  });
  const N = Math.round(DUR * HZ);
  const rec = record ? { ball: [], pins: PINS.map(() => []) } : null;
  const fallT = PINS.map(() => null);
  const tilt = PINS.map(() => []);
  const put = (arr, b) => { const t = b.translation(), q = b.rotation(); arr.push(+t.x.toFixed(5), +t.y.toFixed(5), +t.z.toFixed(5), +q.x.toFixed(5), +q.y.toFixed(5), +q.z.toFixed(5), +q.w.toFixed(5)); };
  for (let i = 0; i <= N; i++) {
    if (rec) { put(rec.ball, ballBody); pins.forEach((b, k) => put(rec.pins[k], b)); }
    pins.forEach((b, k) => {
      { const q = b.rotation(); tilt[k].push(Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 180 / Math.PI); }
      if (fallT[k] !== null) return;
      const q = b.rotation(); const upY = 1 - 2 * (q.x * q.x + q.z * q.z);       // the pin's axis, y component
      if (upY < Math.cos(35 * Math.PI / 180) || b.translation().y < -0.05) fallT[k] = i / HZ;
    });
    if (i < N) for (let s = 0; s < SUB; s++) world.step();
  }
  const standing = PINS.filter((p, k) => fallT[k] === null).map(p => p.n);
  world.free();
  // the teeter of the last pin down: the longest stretch it spends tilted 4°–30° before it goes over
  let teeter = 0, lastK = -1;
  if (!standing.length) {
    const last = Math.max(...fallT); lastK = fallT.indexOf(last);
    let run = 0; for (let i = 0; i < Math.round(last * HZ); i++) { const a = tilt[lastK][i]; if (a > 4 && a < 30) { run++; teeter = Math.max(teeter, run); } else run = 0; }
    teeter /= HZ;
  }
  return { path, standing, fallT, rec, teeter, lastK };
}

if (args.search) {
  const res = [];
  const xs = args.xs ? args.xs.split(',').map(Number) : [0.050, 0.058, 0.066, 0.074, 0.082];
  const es = args.es ? args.es.split(',').map(Number) : [3.0, 4.0, 5.0, 6.0];
  const seeds = args.seeds ? (() => { const [a, b] = args.seeds.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })() : [0];
  for (const xP of xs) for (const entry of es) for (const vTrack of [6.7]) for (const seed of seeds) {
    const r = simulate({ xP, entry, vTrack, seed });
    const last = Math.max(...r.fallT.filter(t => t !== null));
    res.push({ xP, entry, vTrack, standing: r.standing.join(',') || 'STRIKE', last: last.toFixed(2) });
    const lastPin = r.standing.length ? '-' : PINS[r.fallT.indexOf(last)].n;
    console.log(xP, entry, vTrack, 'seed', seed, r.standing.length ? 'standing ' + r.standing.join(',') : 'STRIKE', 'last pin down at', last.toFixed(2), 'pin', lastPin, 'teeter', r.teeter.toFixed(2));
  }
} else {
  const opts = { ...B.BALL_OPTS };
  for (const k of ['xP', 'entry', 'vTrack', 'seed']) if (args[k]) opts[k] = +args[k];
  const r = simulate(opts, true);
  console.log(opts, r.standing.length ? 'standing ' + r.standing.join(',') : 'STRIKE', 'fall times', r.fallT.map(t => t === null ? '-' : t.toFixed(2)).join(' '));
  const out = args.out || 'src/film3/bake/bowl.json';
  fs.writeFileSync(out, JSON.stringify({ hz: HZ, t0: r.path.T.bake, n: r.rec.ball.length / 7, opts, fallT: r.fallT, ball: r.rec.ball, pins: r.rec.pins }));
  console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
