// ─────────────────────────────────────────────────────────────────────────────
//  CHAIN REACTION — simulator.
//  Rigid-body physics (Rapier) for the parts that need it (pendulum, domino growth,
//  marble on the zig-zag, domino line, domino field, switch) plus hand-written
//  dynamics for the scripted mechanisms (vortex funnel, bucket/pulley, gate,
//  Newton line, xylophone, helix).  Everything is baked to keyframes at 240 Hz.
// ─────────────────────────────────────────────────────────────────────────────
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import fs from 'node:fs';
import * as L from '../layout.js';

await RAPIER.init();

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? '1']; }));
const T_MAX = +(args.until ?? 75);
const OUT = args.out ?? 'bake/bake';
const QUIET = !!args.quiet;

const DT = 1 / 480;
const REC_DIV = 2;                 // record every 2nd step → 240 Hz
const REC_HZ = 1 / (DT * REC_DIV);
const g = L.G;

const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = DT;
world.numSolverIterations = 8;
const eventQueue = new RAPIER.EventQueue(true);
const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

const colInfo = new Map(); // collider handle -> {kind, id}
const reg = (col, kind, id) => { colInfo.set(col.handle, { kind, id }); return col; };
const EV = RAPIER.ActiveEvents.COLLISION_EVENTS;

const MAT = {
  wood: { f: 0.55, e: 0.12 },
  domino: { f: 0.32, e: 0.04 },
  glass: { f: 0.3, e: 0.25 },
  steel: { f: 0.25, e: 0.35 },
  brass: { f: 0.3, e: 0.3 },
};

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const qYaw = (yaw) => new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), yaw);
const qZ = (a) => new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), a);
const R = (q) => ({ x: q.x, y: q.y, z: q.z, w: q.w });

function staticBox(c, h, q, mat, kind = 'wood', id = kind) {
  const d = RAPIER.ColliderDesc.cuboid(h[0], h[1], h[2]).setTranslation(c[0], c[1], c[2]).setFriction(mat.f).setRestitution(mat.e);
  if (q) d.setRotation(R(q));
  return reg(world.createCollider(d, ground), kind, id);
}

// ── static world ─────────────────────────────────────────────────────────────
staticBox([0, -L.TABLE.thick / 2, 0], [175, L.TABLE.thick / 2, 100], null, MAT.wood, 'table');
{
  const s = L.SHELF_A;
  staticBox([(s.x0 + s.x1) / 2, s.y - s.thick / 2, (s.z0 + s.z1) / 2], [(s.x1 - s.x0) / 2, s.thick / 2, (s.z1 - s.z0) / 2], null, MAT.wood, 'shelf');
}
function addChannel(ch, id) {
  const dx = ch.x1 - ch.x0, dy = ch.y1 - ch.y0, len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const q = qZ(ang);
  let n = V3(-Math.sin(ang), Math.cos(ang), 0); if (n.y < 0) n.negate();
  const mid = V3((ch.x0 + ch.x1) / 2, (ch.y0 + ch.y1) / 2, ch.z);
  const fc = mid.clone().addScaledVector(n, -L.CH.floor / 2);
  staticBox([fc.x, fc.y, fc.z], [len / 2, L.CH.floor / 2, L.CH.width / 2 + L.CH.wallT], q, MAT.wood, 'ramp', id);
  // walls over [wallFrom, wallTo]
  const xa = Math.max(Math.min(ch.x0, ch.x1), ch.wallFrom), xb = Math.min(Math.max(ch.x0, ch.x1), ch.wallTo);
  if (xb - xa > 0.1) {
    const yAt = (x) => ch.y0 + (x - ch.x0) / dx * dy;
    const wl = (xb - xa) / Math.abs(Math.cos(ang));
    const wm = V3((xa + xb) / 2, yAt((xa + xb) / 2), ch.z).addScaledVector(n, (L.CH.wallH - L.CH.floor) / 2);
    for (const side of [-1, 1]) {
      const z = ch.z + side * (L.CH.width / 2 + L.CH.wallT / 2);
      staticBox([wm.x, wm.y, z], [wl / 2, (L.CH.wallH + L.CH.floor) / 2, L.CH.wallT / 2], q, MAT.wood, 'ramp', id);
    }
  }
}
const ZZ = L.ZIGZAG;
addChannel(ZZ.landing, 'landing'); addChannel(ZZ.r1, 'r1'); addChannel(ZZ.r2, 'r2'); addChannel(ZZ.r3, 'r3');
for (const b of ZZ.boards) {
  staticBox([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, ZZ.z], [(b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, L.CH.width / 2 + L.CH.wallT], null, MAT.wood, 'board');
}
// Plinko board: back panel, front glass, side walls, pegs and the V-shaped bottom
const PK = L.PLINKO;
{
  const zc = PK.z, gz = PK.gap / 2;
  const yMid = (PK.y0 + PK.wallTopR) / 2, hh = (PK.wallTopR - PK.y0) / 2 + 1;
  staticBox([(PK.x0 + PK.x1) / 2, yMid, zc - gz - 0.3], [(PK.x1 - PK.x0) / 2 + 0.5, hh, 0.3], null, MAT.wood, 'plinko', 'pk_back');
  staticBox([(PK.x0 + PK.x1) / 2, yMid, zc + gz + 0.2], [(PK.x1 - PK.x0) / 2 + 0.5, hh, 0.2], null, { f: 0.2, e: 0.3 }, 'glass', 'pk_glass');
  staticBox([PK.x0 - PK.wallT / 2, (PK.y0 + PK.yTop) / 2, zc], [PK.wallT / 2, (PK.yTop - PK.y0) / 2, gz], null, MAT.wood, 'plinko', 'pk_wall');
  staticBox([PK.x1 + PK.wallT / 2, (PK.y0 + PK.wallTopR) / 2, zc], [PK.wallT / 2, (PK.wallTopR - PK.y0) / 2, gz], null, MAT.wood, 'plinko', 'pk_wall');
  const qx = new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), Math.PI / 2);
  for (const [x, y] of PK.pegs) {
    const d = RAPIER.ColliderDesc.cylinder(gz, PK.pegR).setTranslation(x, y, zc).setRotation(R(qx)).setFriction(0.2).setRestitution(0.45);
    reg(world.createCollider(d, ground), 'peg', 'peg');
  }
  for (const v of [PK.vLeft, PK.vRight]) {
    const [a, b] = v, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    let n = V3(-Math.sin(ang), Math.cos(ang), 0); if (n.y < 0) n.negate();
    const c = V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zc).addScaledVector(n, -0.25);
    staticBox([c.x, c.y, c.z], [len / 2 + 0.2, 0.25, gz], qZ(ang), MAT.wood, 'plinko', 'pk_v');
  }
}
// switch base
const SW = L.SWITCH;
staticBox([SW.x, SW.base[1] / 2, SW.z], [SW.base[0] / 2, SW.base[1] / 2, SW.base[2] / 2], null, MAT.brass, 'switchbase');

// ── recorder ────────────────────────────────────────────────────────────────
const tracks = [];
function track(name, kind, get, meta = {}) { const tr = { name, kind, get, meta, frames: [], vals: [], last: null, lastF: -1 }; tracks.push(tr); return tr; }
const fromBody = (b) => () => { const p = b.translation(), q = b.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; };
const events = [];
const marks = {};
const mark = (k, t) => { if (marks[k] === undefined) { marks[k] = +t.toFixed(5); if (!QUIET) console.log(`  [${t.toFixed(3)}s] ${k}`); } };
const rolls = []; // continuous rolling samples: [t, objIndex, speed, surface]

// ── dynamic bodies ──────────────────────────────────────────────────────────
function domino(name, kind, x, y, z, yaw, h, w, t, meta) {
  const q = qYaw(yaw);
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(R(q)).setSleeping(true).setCanSleep(true).setAdditionalSolverIterations(2));
  const rr = Math.min(0.08 * h / 4.8 + 0.02, t * 0.2);
  const c = world.createCollider(RAPIER.ColliderDesc.roundCuboid(w / 2 - rr, h / 2 - rr, t / 2 - rr, rr).setDensity(L.DOM.density).setFriction(MAT.domino.f).setRestitution(MAT.domino.e).setActiveEvents(EV), b);
  reg(c, 'domino', name);
  track(name, kind, fromBody(b), { h, w, t, ...meta });
  return b;
}

// pendulum (revolute joint about z through the pivot)
const P = L.PENDULUM;
const pend = (() => {
  const piv = V3(...P.pivot);
  const off = V3(0, -P.L, 0).applyAxisAngle(V3(0, 0, 1), P.theta0);
  const pos = piv.clone().add(off);
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(R(qZ(P.theta0))).setAngularDamping(0.02).setCanSleep(false));
  reg(world.createCollider(RAPIER.ColliderDesc.ball(P.r).setDensity(P.density).setFriction(MAT.brass.f).setRestitution(0.25).setActiveEvents(EV), b), 'bob', 'pendulum');
  world.createImpulseJoint(RAPIER.JointData.revolute({ x: piv.x, y: piv.y, z: piv.z }, { x: 0, y: P.L, z: 0 }, { x: 0, y: 0, z: 1 }), ground, b, true);
  track('pendulum', 'pendulum', fromBody(b), { L: P.L, r: P.r });
  return b;
})();

const growth = L.GROWTH.map((d, i) => domino(`growth${i}`, 'growth', d.x, d.y, d.z, Math.PI / 2, d.h, d.w, d.t, { i }));

// marble
const marble = { body: null, phase: 'physics', pos: V3(...L.MARBLE.pos), q: new THREE.Quaternion(), s: 0, v: 0 };
{
  const m = L.MARBLE;
  marble.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...m.pos).setCcdEnabled(true).setCanSleep(false));
  reg(world.createCollider(RAPIER.ColliderDesc.ball(m.r).setDensity(m.density).setFriction(MAT.glass.f).setRestitution(MAT.glass.e).setActiveEvents(EV), marble.body), 'marble', 'marble');
}
track('marble', 'marble', () => {
  if (marble.phase === 'physics') return fromBody(marble.body)();
  const p = marble.pos, q = marble.q; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
}, { r: L.MARBLE.r });

// line, field and tail dominoes
L.LINE_DOMINOES.forEach((d, i) => {
  const s = d.scale, h = L.DOM.h * s, w = L.DOM.w * s, t = L.DOM.t * s;
  domino(`line${i}`, 'line', d.x, h / 2, d.z, d.yaw, h, w, t, { i, scale: s });
});
L.FIELD_DOMINOES.forEach((d, i) => domino(`field${i}`, 'field', d.x, L.DOM.h / 2, d.z, Math.PI / 2, L.DOM.h, L.DOM.w, L.DOM.t, { i, ink: d.ink, edge: d.edge, row: d.row }));
// books (toppled by the flying ball)
const books = L.BOOKS.map((bk, i) => {
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(bk.x, bk.h / 2, bk.z).setSleeping(true).setCanSleep(true).setAdditionalSolverIterations(2));
  reg(world.createCollider(RAPIER.ColliderDesc.roundCuboid(bk.w / 2 - 0.15, bk.h / 2 - 0.15, bk.t / 2 - 0.15, 0.15).setDensity(0.62).setFriction(0.5).setRestitution(0.05).setActiveEvents(EV), b), 'book', `book${i}`);
  track(`book${i}`, 'book', fromBody(b), { i, h: bk.h, w: bk.w, t: bk.t, color: bk.color });
  return b;
});
const tails = L.TAIL_DOMINOES.map((d, i) => domino(`tail${i}`, 'tail', d.x, L.DOM.h / 2, d.z, Math.PI / 2, L.DOM.h, L.DOM.w, L.DOM.t, { i }));

// switch lever (kinematic)
const lever = (() => {
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(SW.x, SW.base[1], SW.z).setRotation(R(qZ(-SW.angle0))));
  reg(world.createCollider(RAPIER.ColliderDesc.capsule(SW.leverL / 2, SW.leverR).setTranslation(0, SW.leverL / 2, 0).setFriction(0.3).setActiveEvents(EV), b), 'lever', 'lever');
  return { body: b, angle: SW.angle0, toggling: -1 };
})();
track('lever', 'lever', fromBody(lever.body));

// ── scripted mechanisms ─────────────────────────────────────────────────────
const F = L.FUNNEL;
const KAP = 1.4;                  // rolling sphere on a surface
const KAP_RAIL = 1 + 0.4 / Math.cos(L.RAIL.beta) ** 2;
const tmpT = V3(0, 0, 0), tmpU = V3(0, 0, 0), tmpA = V3(0, 0, 0);
function rollQuat(q, axis, angle) {
  if (angle === 0 || axis.lengthSq() < 1e-12) return;
  const dq = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), angle);
  q.premultiply(dq).normalize();
}

// bucket / pulley / gate (Atwood machine)
const atw = { s: 0, v: 0, on: false, done: false };
const BK = L.BUCKET, GT = L.GATE, PL = L.PULLEY;
const bucketY = () => BK.yBottom - atw.s;
track('bucket', 'bucket', () => [BK.x, bucketY(), BK.z, 0, 0, 0, 1]);
track('gate', 'gate', () => [GT.x, GT.yBottom + atw.s + GT.h / 2, GT.z, 0, 0, 0, 1]);
const pulleyAngle = () => atw.s / PL.R;
track('pulley', 'pulley', () => { const q = qZ(pulleyAngle()); return [PL.x, PL.y, PL.z, q.x, q.y, q.z, q.w]; });
L.GEARS.list.forEach((gr, i) => track(`gear${i}`, 'gear', () => { const q = qZ(pulleyAngle() * gr.ratio + (i === 1 ? Math.PI / gr.teeth : 0)); return [gr.x, gr.y, L.GEARS.z, q.x, q.y, q.z, q.w]; }, { i }));

// steel balls on the shared path: 0 = released steel ball, 1..5 = Newton balls (5 = runner)
const SP = L.STEEL_PATH;
const balls = [];
const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const randQ = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
balls.push({ name: 'steel', s: L.STEEL_START_S, v: 0, held: true, q: randQ(), dip: 0 });
for (let k = 1; k <= 5; k++) balls.push({ name: `newton${k}`, s: L.NEWTON_S + 2 * L.STEEL.r * k, v: 0, held: false, q: randQ(), dip: 0 });
const runner = balls[5];
runner.phys = null;
const xylo = { p: 0, bars: [], next: 0, s0: L.XYLO_S0 };
function ballPos(b, out = V3(0, 0, 0)) { SP.at(b.s, out); out.y += b.dip; return out; }
for (const b of balls) {
  track(b.name, b === balls[0] ? 'steel' : 'newton', () => {
    if (b.phys) return fromBody(b.phys)();
    const p = ballPos(b); return [p.x, p.y, p.z, b.q.x, b.q.y, b.q.z, b.q.w];
  }, { r: L.STEEL.r });
}
const helixS0 = L.HELIX_S0;
const helixS1 = SP.project({ x: L.HELIX.cx + L.HELIX.R, y: L.HELIX.yBot, z: L.HELIX.cz });
const loopTopS = SP.project({ x: (L.LOOP.x0 + L.LOOP.x1) / 2, y: L.LOOP.yBottom + 2 * L.LOOP.r, z: L.LOOP.zc });
const onBars = (s) => xylo.p > 0 && s > xylo.s0 - 0.5 && s < xylo.s0 + L.XYLO.barW + 8 * xylo.p + 0.5;

function barDip(s) {
  // vertical offset of the ball centre while crossing gaps between bars
  if (!onBars(s)) return 0;
  const r = L.STEEL.r;
  let best = -Infinity, on = false;
  for (const bar of xylo.bars) {
    const a = bar.s - L.XYLO.barW / 2, c = bar.s + L.XYLO.barW / 2;
    if (s >= a && s <= c) { on = true; break; }
    for (const e of [a, c]) { const d = Math.abs(s - e); if (d < r) best = Math.max(best, Math.sqrt(r * r - d * d) - r); }
  }
  if (on) return 0;
  return best === -Infinity ? 0 : best;
}

function stepBalls(t, dt) {
  for (const b of balls) {
    if (b.held || b.phys) continue;
    SP.tangent(b.s, tmpT);
    const kap = onBars(b.s) ? KAP : KAP_RAIL;
    const mu = onBars(b.s) ? 0.007 : (b.s > helixS0 - 1 ? 0.012 : 0.0045);
    let a = -g * tmpT.y / kap;
    const fr = mu * g / kap;
    if (Math.abs(b.v) < 0.3 && Math.abs(a) <= fr) { b.v = 0; continue; }
    a -= Math.sign(b.v || a) * fr;
    b.v += a * dt;
    const ds = b.v * dt;
    b.s += ds;
    // xylophone: place bars on first entry, ring notes on crossings
    if (b === runner) {
      if (xylo.p === 0 && b.s >= xylo.s0) {
        xylo.p = b.v * L.XYLO.beat;
        for (let k = 0; k < L.XYLO.notes.length; k++) xylo.bars.push({ s: xylo.s0 + L.XYLO.barW / 2 + k * xylo.p, note: L.XYLO.notes[k] });
        mark('xylo_start', t);
        if (!QUIET) console.log(`    xylophone pitch ${xylo.p.toFixed(2)} cm, gap ${(xylo.p - L.XYLO.barW).toFixed(2)} cm, v ${b.v.toFixed(1)}`);
      }
      if (xylo.p > 0 && xylo.next < xylo.bars.length) {
        const k = xylo.next;
        const trig = k === 0 ? xylo.s0 : xylo.bars[k - 1].s + xylo.p / 2;
        if (b.s >= trig) {
          events.push({ t, type: 'note', note: xylo.bars[k].note, freq: L.XYLO.freq[xylo.bars[k].note], k, v: b.v, pos: ballPos(b).toArray() });
          b.v *= 0.985; xylo.next++;
          if (xylo.next === xylo.bars.length) mark('xylo_end', t);
        }
      }
      if (b.s >= helixS0) mark('helix_enter', t);
      if (b.s >= helixS1) mark('helix_exit', t);
      if (b.s >= loopTopS) mark('loop_top', t);
    }
    b.dip = b === runner ? barDip(b.s) : 0;
    // rolling rotation
    SP.up(b.s, tmpU);
    tmpA.crossVectors(tmpU, tmpT);
    const reff = onBars(b.s) ? L.STEEL.r : L.STEEL.r * Math.cos(L.RAIL.beta);
    rollQuat(b.q, tmpA, ds / reff);
  }
  // 1D collisions between neighbours (sequential impulses → Newton's-cradle transfer)
  const act = balls.filter(b => !b.phys);
  act.sort((a, b) => a.s - b.s);
  for (let it = 0; it < 6; it++) {
    for (let i = 0; i + 1 < act.length; i++) {
      const A = act[i], B = act[i + 1];
      const gap = B.s - A.s - 2 * L.STEEL.r;
      if (gap < 0) {
        if (!B.held) B.s -= gap; else A.s += gap;
        if (A.v > B.v) {
          const e = 0.93, va = A.v, vb = B.v;
          A.v = ((1 - e) * va + (1 + e) * vb) / 2;
          B.v = B.held ? 0 : ((1 + e) * va + (1 - e) * vb) / 2;
          const dv = Math.abs(va - A.v);
          if (dv > 1) events.push({ t, type: 'click', a: A.name, b: B.name, dv, pos: ballPos(A).toArray() });
          if (A.name === 'steel' && B.name === 'newton1') mark('newton_hit', t);
        }
      }
    }
  }
}

// ── marble scripted phases ──────────────────────────────────────────────────
const FC = L.FUNNEL_CHUTE, EC = L.EXIT_CHUTE;
const fs_ = { r: 0, rd: 0, ph: 0, phd: 0, mu: 0.0165, muWall: 0.16 };
const neck = { y: 0, vy: 0, ang: 0, angv: 0, rt: 0, t0: 0 };
const drop = { x: 0, y: 0, vx: 0, vy: 0, settled: false, hits: 0 };
function funnelPos(out) {
  const y = F.yAt(fs_.r);
  return out.set(F.cx + fs_.r * Math.cos(fs_.ph), y, F.cz + fs_.r * Math.sin(fs_.ph));
}
function stepMarble(t, dt) {
  const m = marble, rm = L.MARBLE.r;
  if (m.phase === 'physics') {
    const p = m.body.translation();
    if (p.x > PK.x0 && p.y < PK.yTop - 0.5) mark('plinko_enter', t);
    if (marks.plinko_enter !== undefined && p.y < PK.y0 - 0.5) mark('plinko_exit', t);
    if (p.x > ZZ.handoffX && p.y < ZZ.r3.y0 + 3) {
      const v = m.body.linvel(), q = m.body.rotation();
      m.q.set(q.x, q.y, q.z, q.w);
      m.pos.set(p.x, p.y, p.z);
      m.s = p.x - ZZ.exit[0];
      FC.tangent(0, tmpT);
      m.v = v.x * tmpT.x + v.y * tmpT.y + v.z * tmpT.z;
      world.removeRigidBody(m.body); m.body = null;
      m.phase = 'chute';
      mark('marble_handoff', t);
      if (!QUIET) console.log(`    marble speed at R3 end ${m.v.toFixed(1)} cm/s`);
    }
    return;
  }
  if (m.phase === 'chute') {
    FC.tangent(m.s, tmpT);
    m.v += (-g * tmpT.y - 0.006 * g) / KAP * dt;
    m.s += m.v * dt;
    FC.at(m.s, m.pos);
    tmpA.crossVectors(V3(0, 1, 0), tmpT); rollQuat(m.q, tmpA, m.v * dt / rm);
    if (m.s >= FC.length) {
      m.phase = 'funnel';
      fs_.r = F.R; fs_.rd = 0; fs_.ph = -Math.PI / 2; fs_.phd = m.v / F.R;
      mark('funnel_enter', t);
    }
    return;
  }
  if (m.phase === 'funnel') {
    const n = 12, h = dt / n;
    for (let i = 0; i < n; i++) {
      const r = fs_.r, yp = F.k / (r * r), ypp = -2 * F.k / (r * r * r);
      const v = Math.sqrt(fs_.rd * fs_.rd * (1 + yp * yp) + r * r * fs_.phd * fs_.phd) + 1e-9;
      const Fr = fs_.mu * g;
      const Qr = -Fr * fs_.rd * (1 + yp * yp) / v, Qp = -Fr * fs_.phd * r * r / v;
      let rdd = (r * fs_.phd * fs_.phd - yp * ypp * fs_.rd * fs_.rd + (-g * yp + Qr) / KAP) / (1 + yp * yp);
      let phdd = (Qp / KAP - 2 * r * fs_.rd * fs_.phd) / (r * r);
      fs_.rd += rdd * h; fs_.phd += phdd * h;
      fs_.r += fs_.rd * h; fs_.ph += fs_.phd * h;
      if (fs_.r > F.rimWall) {
        fs_.r = F.rimWall; if (fs_.rd > 0) fs_.rd = -0.25 * fs_.rd;
        const N = Math.max(0, fs_.r * fs_.phd * fs_.phd - g * yp / KAP);
        const dv = fs_.muWall * N * h;
        const vt = fs_.r * fs_.phd;
        fs_.phd = Math.sign(vt) * Math.max(0, Math.abs(vt) - dv) / fs_.r;
      }
    }
    const old = m.pos.clone();
    funnelPos(m.pos);
    // roll about (normal x velocity)
    const yp = F.k / (fs_.r * fs_.r);
    const nrm = V3(-yp * Math.cos(fs_.ph), 1, -yp * Math.sin(fs_.ph)).normalize();
    const vel = m.pos.clone().sub(old);
    tmpA.crossVectors(nrm, vel); rollQuat(m.q, tmpA, vel.length() / rm);
    if (fs_.r <= F.rNeck) {
      m.phase = 'neck';
      neck.y = m.pos.y; neck.vy = F.k / (fs_.r * fs_.r) * fs_.rd; neck.ang = fs_.ph; neck.angv = fs_.phd; neck.rt = fs_.r; neck.t0 = t;
      mark('neck_enter', t);
    }
    return;
  }
  if (m.phase === 'neck') {
    neck.vy -= g * 0.72 * dt;
    neck.y += neck.vy * dt;
    neck.angv *= Math.exp(-dt / 0.09);
    neck.ang += neck.angv * dt;
    neck.rt = Math.max(0.02, neck.rt * Math.exp(-dt / 0.05));
    const old = m.pos.clone();
    m.pos.set(F.cx + neck.rt * Math.cos(neck.ang), neck.y, F.cz + neck.rt * Math.sin(neck.ang));
    const vel = m.pos.clone().sub(old);
    tmpA.set(-Math.sin(neck.ang), 0.3, Math.cos(neck.ang)); rollQuat(m.q, tmpA, vel.length() / rm * 1.3);
    const yLand = EC.at(0).y;
    if (neck.y <= yLand) {
      events.push({ t, type: 'impact', a: 'marble', b: 'chute', v: Math.abs(neck.vy), pos: m.pos.toArray() });
      m.phase = 'exit'; m.s = 0; m.v = 0.18 * Math.abs(neck.vy);
      mark('neck_exit', t);
    }
    return;
  }
  if (m.phase === 'exit') {
    EC.tangent(m.s, tmpT);
    m.v += (-g * tmpT.y - 0.006 * g) / KAP * dt;
    m.s += m.v * dt;
    EC.at(m.s, m.pos);
    tmpA.crossVectors(V3(0, 1, 0), tmpT); rollQuat(m.q, tmpA, m.v * dt / rm);
    if (m.s >= EC.length) {
      m.phase = 'drop';
      drop.x = m.pos.x - BK.x; drop.y = m.pos.y - bucketY(); drop.vx = m.v * tmpT.x; drop.vy = m.v * tmpT.y;
      mark('marble_drop', t);
    }
    return;
  }
  if (m.phase === 'drop') {
    const n = 8, h = dt / n;
    for (let i = 0; i < n; i++) {
      drop.vy -= g * h; drop.x += drop.vx * h; drop.y += drop.vy * h;
      const floorY = 0.3 + rm;
      if (drop.y < BK.h) {
        const ri = BK.rBot + (BK.rTop - BK.rBot) * Math.max(0, drop.y) / BK.h - 0.15 - rm;
        if (Math.abs(drop.x) > ri) {
          drop.x = Math.sign(drop.x) * ri;
          if (drop.x * drop.vx > 0) {
            if (Math.abs(drop.vx) > 4) events.push({ t, type: 'impact', a: 'marble', b: 'bucket', v: Math.abs(drop.vx), pos: m.pos.toArray() });
            drop.vx = -0.35 * drop.vx;
          }
        }
      }
      if (drop.y < floorY) {
        drop.y = floorY;
        if (drop.vy < 0) {
          if (Math.abs(drop.vy) > 6) events.push({ t, type: 'impact', a: 'marble', b: 'bucket', v: Math.abs(drop.vy), pos: m.pos.toArray() });
          if (!atw.on) { atw.on = true; atw.v = 4.5; mark('bucket_hit', t); }
          drop.vy = -0.3 * drop.vy; drop.vx *= 0.8;
          if (Math.abs(drop.vy) < 5) drop.vy = 0;
        }
        drop.vx *= Math.exp(-h / 0.25);
      }
    }
    const old = m.pos.clone();
    m.pos.set(BK.x + drop.x, bucketY() + drop.y, BK.z);
    const d = m.pos.clone().sub(old); d.y += atw.v * dt;
    rollQuat(m.q, V3(0, 0, -1), d.x / rm);
    return;
  }
}

function stepAtwood(t, dt) {
  if (!atw.on || atw.done) return;
  const a = 17.0;
  atw.v += a * dt; atw.s += atw.v * dt;
  if (atw.s >= BK.travel) {
    atw.s = BK.travel;
    if (atw.v > 0) {
      events.push({ t, type: 'impact', a: 'bucket', b: 'base', v: atw.v, pos: [BK.x, bucketY(), BK.z] });
      atw.v = -0.12 * atw.v;
      if (Math.abs(atw.v) < 1.0) { atw.v = 0; atw.done = true; mark('bucket_land', t); }
    }
  }
  const steel = balls[0];
  if (steel.held) {
    const gateBottom = GT.yBottom + atw.s;
    const top = SP.at(steel.s).y + L.STEEL.r;
    if (gateBottom > top + 0.05) { steel.held = false; mark('gate_open', t); }
  }
}

// ── collision events from the physics world ─────────────────────────────────
const ev1 = V3(0, 0, 0);
function drainEvents(t) {
  eventQueue.drainCollisionEvents((h1, h2, started) => {
    if (!started) return;
    const A = colInfo.get(h1), B = colInfo.get(h2);
    if (!A || !B) return;
    const c1 = world.getCollider(h1), c2 = world.getCollider(h2);
    let J = 0, pos = null;
    world.contactPair(c1, c2, (man) => {
      for (let i = 0; i < man.numContacts(); i++) J += man.contactImpulse(i);
      if (man.numSolverContacts() > 0) { const p = man.solverContactPoint(0); pos = [p.x, p.y, p.z]; }
    });
    if (!pos) { const p = c1.translation(); pos = [p.x, p.y, p.z]; }
    events.push({ t, type: 'contact', a: A.kind, ai: A.id, b: B.kind, bi: B.id, J, pos });
    const pair = [A.id, B.id];
    if (pair.includes('pendulum') && pair.includes('growth0')) mark('pendulum_hit', t);
    if (pair.includes('marble') && pair.includes('growth7')) mark('marble_hit', t);
    if (pair.includes('newton5') && pair.includes('book0')) mark('book_hit', t);
    if (pair.includes('book4') && pair.includes('line0')) mark('line_hit', t);
    if (pair.includes('line' + (L.LINE_DOMINOES.length - 1)) && pair.includes('field0')) mark('field_hit', t);
    if (pair.includes('lever') && pair.some(p => p.startsWith('tail'))) {
      if (lever.toggling < 0) { lever.toggling = t; mark('switch_hit', t); }
    }
    if (A.kind === 'marble' || B.kind === 'marble') {
      const other = A.kind === 'marble' ? B : A;
      if (other.id === 'r2') mark('marble_r2', t);
      if (other.id === 'r3') mark('marble_r3', t);
    }
  });
}

// ── main loop ───────────────────────────────────────────────────────────────
let t = 0, step = 0;
const t0wall = Date.now();
let lastPrint = 0;
function record(frame) {
  for (const tr of tracks) {
    const v = tr.get();
    const last = tr.last;
    let changed = !last;
    if (last) for (let i = 0; i < 7; i++) if (Math.abs(v[i] - last[i]) > (i < 3 ? 6e-3 : 6e-5)) { changed = true; break; }
    if (changed) {
      if (last && tr.lastF < frame - 1) { tr.frames.push(frame - 1); tr.vals.push(...last); }
      tr.frames.push(frame); tr.vals.push(...v);
      tr.last = v; tr.lastF = frame;
    }
  }
}
record(0);
let endAt = Infinity;
while (t < T_MAX && t < endAt) {
  // kinematic lever
  if (lever.toggling >= 0) {
    const u = Math.min(1, (t - lever.toggling) / 0.05);
    const e = u * u * (3 - 2 * u);
    lever.angle = SW.angle0 + (SW.angle1 - SW.angle0) * e;
    lever.body.setNextKinematicRotation(R(qZ(-lever.angle)));
    if (u >= 1 && marks.switch_on === undefined) { mark('switch_on', t); events.push({ t, type: 'switch', pos: [SW.x, SW.base[1], SW.z] }); endAt = t + 12; }
  }
  world.step(eventQueue);
  t += DT; step++;
  drainEvents(t);
  stepMarble(t, DT);
  stepAtwood(t, DT);
  stepBalls(t, DT);
  // runner handoff to physics at the end of the exit chute
  if (!runner.phys && runner.s >= SP.length - 0.02) {
    const p = ballPos(runner), T = SP.tangent(SP.length);
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(R(runner.q))
      .setLinvel(T.x * runner.v, T.y * runner.v, T.z * runner.v).setCcdEnabled(true).setCanSleep(true));
    const w = V3(0, 1, 0).cross(T).multiplyScalar(runner.v / (L.STEEL.r * Math.cos(L.RAIL.beta)));
    b.setAngvel({ x: w.x, y: w.y, z: w.z }, true);
    reg(world.createCollider(RAPIER.ColliderDesc.ball(L.STEEL.r).setDensity(L.STEEL.density).setFriction(MAT.steel.f).setRestitution(0.3).setActiveEvents(EV), b), 'steelball', 'newton5');
    runner.phys = b;
    mark('launch', t);
    if (!QUIET) console.log(`    runner speed at launch ${runner.v.toFixed(1)} cm/s`);
  }
  if (step % REC_DIV === 0) {
    record(step / REC_DIV);
    // rolling-sound samples (every 4th record frame = 60 Hz)
    if ((step / REC_DIV) % 4 === 0) {
      if (marble.phase === 'physics') { const v = marble.body.linvel(); rolls.push([t, 0, Math.hypot(v.x, v.y, v.z), 0]); }
      else if (marble.phase === 'chute' || marble.phase === 'exit') rolls.push([t, 0, Math.abs(marble.v), 1]);
      else if (marble.phase === 'funnel') rolls.push([t, 0, Math.sqrt(fs_.rd ** 2 * (1 + (F.k / fs_.r ** 2) ** 2) + (fs_.r * fs_.phd) ** 2), 2]);
      for (const b of balls) if (!b.held && !b.phys && Math.abs(b.v) > 0.5) rolls.push([t, balls.indexOf(b) + 1, Math.abs(b.v), onBars(b.s) ? 4 : (b.s > helixS0 ? 5 : 3)]);
    }
  }
  if (!QUIET && t - lastPrint >= 5) { lastPrint = t; console.log(`t=${t.toFixed(1)}s  (${((Date.now() - t0wall) / 1000).toFixed(1)}s wall)`); }
}
const duration = t;
if (!QUIET) console.log(`simulated ${duration.toFixed(2)} s in ${((Date.now() - t0wall) / 1000).toFixed(1)} s`);

// ── output ──────────────────────────────────────────────────────────────────
const index = { version: 1, hz: REC_HZ, duration, frames: Math.round(duration * REC_HZ), marks, tracks: [], xylo: { pitch: xylo.p, bars: xylo.bars.map(b => ({ s: b.s, note: b.note, pos: SP.at(b.s).toArray() })) } };
let total = 0;
for (const tr of tracks) total += tr.vals.length;
const buf = new Float32Array(total);
let off = 0;
const frameBuf = [];
for (const tr of tracks) {
  index.tracks.push({ name: tr.name, kind: tr.kind, meta: tr.meta, n: tr.frames.length, off });
  buf.set(tr.vals, off); off += tr.vals.length;
  frameBuf.push(...tr.frames);
}
index.frameIndex = 'frames.bin';
fs.mkdirSync(OUT.replace(/\/[^/]*$/, ''), { recursive: true });
fs.writeFileSync(OUT + '.vals.bin', Buffer.from(buf.buffer));
fs.writeFileSync(OUT + '.frames.bin', Buffer.from(new Int32Array(frameBuf).buffer));
fs.writeFileSync(OUT + '.json', JSON.stringify(index));
fs.writeFileSync(OUT + '.events.json', JSON.stringify({ events, rolls }));
if (!QUIET) {
  console.log('marks', marks);
  console.log(`tracks ${tracks.length}, keyframes ${(total / 7) | 0}, ${(buf.byteLength / 1e6).toFixed(1)} MB, events ${events.length}`);
}
