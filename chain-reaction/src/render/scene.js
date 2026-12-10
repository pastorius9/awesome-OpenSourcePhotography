// Builds every object of the machine from layout.js and drives the moving parts from the bake.
import * as THREE from 'three';
import * as L from '../layout.js';
import { V, rbox, wbox, xform, merge, tube, rod, gearGeometry, lathe, rand } from './geom.js';
import { boxUV, paintedFaceMaterial } from './materials.js';
import { marbleMaterial, bulbGlassMaterial } from './marble.js';

const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildMachine(M, bake, env) {
  const root = new THREE.Group();
  root.name = 'machine';
  const updaters = [];
  const tmp = new Float32Array(7);
  const mesh = (geo, mat, { cast = true, receive = true, parent = root } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m;
  };
  const follow = (obj, name) => {
    const tr = bake.get(name);
    if (!tr) throw new Error('missing track ' + name);
    updaters.push((t) => { bake.sample(tr, t, tmp); obj.position.set(tmp[0], tmp[1], tmp[2]); obj.quaternion.set(tmp[3], tmp[4], tmp[5], tmp[6]); });
    return obj;
  };
  const brassParts = [], walnutParts = [], mapleParts = [], steelParts = [];

  // ── table ───────────────────────────────────────────────────────────────
  {
    const T = L.TABLE;
    mesh(xform(wbox(T.x1 - T.x0, T.thick, T.z1 - T.z0, 0.7, 1 / 110), { p: [0, -T.thick / 2, 0] }), M.table, { cast: false });
    const parts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(xform(wbox(8, 70, 8, 0.4, 1 / 60), { p: [sx * (175 - 10), -40, sz * (100 - 10)] }));
    parts.push(xform(wbox(322, 9, 2.5, 0.2, 1 / 60), { p: [0, -9.5, 100 - 10] }), xform(wbox(322, 9, 2.5, 0.2, 1 / 60), { p: [0, -9.5, -(100 - 10)] }));
    parts.push(xform(wbox(2.5, 9, 172, 0.2, 1 / 60), { p: [175 - 10, -9.5, 0] }), xform(wbox(2.5, 9, 172, 0.2, 1 / 60), { p: [-(175 - 10), -9.5, 0] }));
    mesh(merge(parts), M.walnut, { cast: false });
  }

  // ── stage A: shelf, pendulum, growth dominoes ───────────────────────────
  {
    const S = L.SHELF_A, cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2;
    walnutParts.push(xform(wbox(S.x1 - S.x0, S.thick, S.z1 - S.z0, 0.3, 1 / 40), { p: [cx, S.y - S.thick / 2, cz] }));
    const ly = (S.y - S.thick) / 2;
    for (const x of [S.x0 + 3, S.x1 - 3]) for (const z of [S.z0 + 2.5, S.z1 - 2.5]) walnutParts.push(xform(wbox(2.2, S.y - S.thick, 2.2, 0.25, 1 / 40), { p: [x, ly, z] }));
    for (const x of [S.x0 + 3, S.x1 - 3]) walnutParts.push(xform(wbox(1.8, 2, S.z1 - S.z0 - 5, 0.2), { p: [x, 14, cz] }));
    walnutParts.push(xform(wbox(S.x1 - S.x0 - 6, 2, 1.8, 0.2), { p: [cx, 14, S.z0 + 2.5] }));
  }
  const P = L.PENDULUM, piv = V(...P.pivot);
  {
    const postX = piv.x - 6.5, y0 = L.SHELF_A.y;
    mapleParts.push(xform(wbox(1.1, piv.y + 1.9 - y0, 1.1, 0.12), { p: [postX, (y0 + piv.y + 1.9) / 2, L.ZA] }));
    mapleParts.push(xform(wbox(3.2, 0.8, 3.6, 0.12), { p: [postX, y0 + 0.4, L.ZA] }));
    const ax0 = postX - 0.55, ax1 = piv.x + 1.2;
    mapleParts.push(xform(wbox(ax1 - ax0, 0.9, 0.9, 0.12), { p: [(ax0 + ax1) / 2, piv.y + 0.5, L.ZA] }));
    brassParts.push(xform(new THREE.TorusGeometry(0.16, 0.045, 8, 20), { p: [piv.x, piv.y - 0.1, L.ZA], e: [0, Math.PI / 2, 0] }));
  }
  const bob = follow(mesh(new THREE.SphereGeometry(P.r, 40, 28), M.brass), 'pendulum');
  const stringMesh = mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), M.cord, { cast: true });
  updaters.push(() => {
    const d = bob.position.clone().sub(piv); const len = d.length() - P.r * 0.8;
    stringMesh.position.copy(piv).addScaledVector(d.normalize(), len / 2);
    stringMesh.quaternion.setFromUnitVectors(V(0, 1, 0), d);
    stringMesh.scale.set(0.022, len, 0.022);
  });
  // release pin (holds the bob until t = 0)
  const bob0 = piv.clone().add(V(Math.sin(P.theta0) * P.L, -Math.cos(P.theta0) * P.L, 0));
  const pinX = bob0.x + P.r + 0.11;
  mapleParts.push(xform(wbox(1.2, bob0.y + 1.0 - L.SHELF_A.y, 1.2, 0.12), { p: [pinX, (L.SHELF_A.y + bob0.y + 1.0) / 2, L.ZA - 3.6] }));
  const pin = mesh(xform(rod(V(0, 0, -3.0), V(0, 0, 0.55), 0.1, 10), {}), M.brass);
  pin.position.set(pinX, bob0.y, L.ZA);
  updaters.push((t) => { pin.position.z = L.ZA - 3.0 * smooth(-0.14, -0.02, t); });

  L.GROWTH.forEach((d, i) => {
    const rr = Math.min(0.08 * d.h / 4.8 + 0.02, d.t * 0.2);
    const g = boxUV(rbox(d.w, d.h, d.t, rr, 2), 1 / 14, [rand() * 3, rand() * 3]);
    follow(mesh(g, M.beech), `growth${i}`);
  });

  // marble
  const marbleMat = marbleMaterial(env.texture, env.maxLod);
  const marble = follow(mesh(new THREE.SphereGeometry(L.MARBLE.r, 48, 32), marbleMat, { receive: false }), 'marble');

  // ── Plinko ──────────────────────────────────────────────────────────────
  const PK = L.PLINKO;
  {
    const zc = PK.z, gz = PK.gap / 2, yb = 60, yt = 85.5;
    const bx0 = PK.x0 - 2.5, bx1 = PK.x1 + 0.5;
    walnutParts.push(xform(wbox(bx1 - bx0, yt - yb, 0.9, 0.2, 1 / 30), { p: [(bx0 + bx1) / 2, (yb + yt) / 2, zc - gz - 0.45] }));
    const glass = mesh(xform(new THREE.BoxGeometry(bx1 - bx0 - 1.0, yt - yb - 1.0, 0.25), { p: [(bx0 + bx1) / 2 + 0.5, (yb + yt) / 2, zc + gz + 0.13] }), M.glassSheet, { cast: false, receive: false });
    glass.renderOrder = 5;
    // brass frame around the glass
    const fz = zc + gz + 0.3, fx0 = PK.x0 - 0.5, fx1 = bx1;
    brassParts.push(xform(rbox(fx1 - fx0, 0.6, 0.35, 0.08), { p: [(fx0 + fx1) / 2, yt - 0.3, fz] }));
    brassParts.push(xform(rbox(fx1 - fx0, 0.6, 0.35, 0.08), { p: [(fx0 + fx1) / 2, yb + 0.3, fz] }));
    brassParts.push(xform(rbox(0.6, yt - yb, 0.35, 0.08), { p: [fx0 + 0.3, (yb + yt) / 2, fz] }));
    brassParts.push(xform(rbox(0.6, yt - yb, 0.35, 0.08), { p: [fx1 - 0.3, (yb + yt) / 2, fz] }));
    for (const [x, y] of [[fx0 + 0.3, yt - 0.3], [fx1 - 0.3, yt - 0.3], [fx0 + 0.3, yb + 0.3], [fx1 - 0.3, yb + 0.3]])
      brassParts.push(xform(new THREE.SphereGeometry(0.28, 12, 8), { p: [x, y, fz + 0.15] }));
    mapleParts.push(xform(wbox(PK.wallT, PK.yTop - PK.y0, PK.gap, 0.06), { p: [PK.x0 - PK.wallT / 2, (PK.y0 + PK.yTop) / 2, zc] }));
    mapleParts.push(xform(wbox(PK.wallT, PK.wallTopR - PK.y0, PK.gap, 0.06), { p: [PK.x1 + PK.wallT / 2, (PK.y0 + PK.wallTopR) / 2, zc] }));
    for (const [x, y] of PK.pegs) brassParts.push(xform(new THREE.CylinderGeometry(PK.pegR, PK.pegR, PK.gap, 16), { p: [x, y, zc], e: [Math.PI / 2, 0, 0] }));
    for (const v of [PK.vLeft, PK.vRight]) {
      const [a, b] = v, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      let n = V(-Math.sin(ang), Math.cos(ang), 0); if (n.y < 0) n.negate();
      const c = V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zc).addScaledVector(n, -0.25);
      mapleParts.push(xform(wbox(len + 0.4, 0.5, PK.gap, 0.06), { p: [c.x, c.y, c.z], e: [0, 0, ang] }));
    }
    // marble's starting ledge
    const ld = L.ZIGZAG.landing;
    mapleParts.push(xform(wbox(ld.x1 - ld.x0 + 0.6, L.CH.floor, L.CH.width + 2 * L.CH.wallT + 0.4, 0.1), { p: [(ld.x0 + ld.x1) / 2 - 0.3, ld.y0 - L.CH.floor / 2, ld.z - 0.2] }));
    brassParts.push(xform(rbox(0.25, 2.2, 1.6, 0.05), { p: [ld.x0 - 0.1, ld.y0 - 1.6, ld.z - 0.6] }));
  }

  // ── zig-zag channels on the back board ──────────────────────────────────
  const ZZ = L.ZIGZAG;
  function uChannel(ch, { walls = true } = {}) {
    const W = L.CH.width / 2, T = W + L.CH.wallT, H = L.CH.wallH, F = L.CH.floor;
    const s = new THREE.Shape();
    if (walls) {
      const r = 0.12, cove = 0.35;
      s.moveTo(-T + r, -F); s.lineTo(T - r, -F); s.quadraticCurveTo(T, -F, T, -F + r);
      s.lineTo(T, H - r); s.quadraticCurveTo(T, H, T - r, H); s.lineTo(W + r * 0.5, H); s.quadraticCurveTo(W, H, W, H - r * 0.5);
      s.lineTo(W, cove); s.quadraticCurveTo(W, 0, W - cove, 0); s.lineTo(-W + cove, 0); s.quadraticCurveTo(-W, 0, -W, cove);
      s.lineTo(-W, H - r * 0.5); s.quadraticCurveTo(-W, H, -W - r * 0.5, H); s.lineTo(-T + r, H); s.quadraticCurveTo(-T, H, -T, H - r);
      s.lineTo(-T, -F + r); s.quadraticCurveTo(-T, -F, -T + r, -F);
    } else {
      s.moveTo(-T, -F); s.lineTo(T, -F); s.lineTo(T, 0); s.lineTo(-T, 0); s.closePath();
    }
    const a = V(ch.x0, ch.y0, ch.z), b = V(ch.x1, ch.y1, ch.z);
    const dir = b.clone().sub(a), len = dir.length(); dir.normalize();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 5 });
    boxUV(g, 1 / 35, [rand() * 3, rand() * 3]);
    const up = V(0, 1, 0); const N = up.clone().addScaledVector(dir, -up.dot(dir)).normalize();
    const Lx = N.clone().cross(dir).normalize();
    const m = new THREE.Matrix4().makeBasis(Lx, N, dir).setPosition(a);
    g.applyMatrix4(m);
    return g;
  }
  for (const k of ['r1', 'r2', 'r3']) mapleParts.push(uChannel(ZZ[k]));
  for (const bd of ZZ.boards) mapleParts.push(xform(wbox(bd.x1 - bd.x0, bd.y1 - bd.y0, L.CH.width + 2 * L.CH.wallT, 0.08), { p: [(bd.x0 + bd.x1) / 2, (bd.y0 + bd.y1) / 2, ZZ.z] }));
  {
    const BB = ZZ.backboard, bz = (BB.z0 + BB.z1) / 2;
    mesh(xform(wbox(BB.x1 - BB.x0, BB.y1 - BB.y0, BB.z1 - BB.z0, 0.25, 1 / 60), { p: [(BB.x0 + BB.x1) / 2, (BB.y0 + BB.y1) / 2, bz] }), M.maple);
    for (const x of [BB.x0 + 5, BB.x1 - 5]) {
      walnutParts.push(xform(wbox(3, BB.y0 + 3, 3, 0.25), { p: [x, (BB.y0 + 3) / 2, bz - 2.2] }));
      walnutParts.push(xform(wbox(3.6, 1.8, 16, 0.3), { p: [x, 0.9, bz - 1] }));
    }
    // brass brackets under each channel
    const zb = BB.z1;
    for (const ch of [ZZ.r1, ZZ.r2, ZZ.r3]) {
      const xa = Math.min(ch.x0, ch.x1) + 4, xb = Math.max(ch.x0, ch.x1) - 4;
      const n = Math.max(2, Math.round((xb - xa) / 16));
      for (let i = 0; i <= n; i++) {
        const x = xa + (xb - xa) * i / n, y = ch.y0 + (x - ch.x0) / (ch.x1 - ch.x0) * (ch.y1 - ch.y0) - L.CH.floor;
        brassParts.push(xform(rbox(1.0, 0.18, ZZ.z + L.CH.width / 2 - zb + 0.2, 0.05), { p: [x, y - 0.09, (zb + ZZ.z + L.CH.width / 2 + 0.2) / 2] }));
        brassParts.push(xform(rbox(1.0, 1.6, 0.18, 0.05), { p: [x, y - 0.8, zb + 0.09] }));
      }
    }
  }

  // ── funnel ──────────────────────────────────────────────────────────────
  const F = L.FUNNEL, rm = L.MARBLE.r;
  {
    const inner = [];
    const N = 140;
    for (let i = 0; i <= N; i++) {
      const r = F.rNeck + (F.rimWall - F.rNeck) * Math.pow(i / N, 1.7);
      const yp = F.k / (r * r), n = Math.sqrt(1 + yp * yp);
      inner.push([r + rm * yp / n, F.yAt(r) - rm / n]);
    }
    const rIn = inner[0][0], yIn = inner[0][1];
    const [rRim, yRimS] = inner[inner.length - 1];
    const wallR = F.rimWall + rm + 0.03, th = 0.14;
    const prof = [];
    prof.push([rIn + th, F.neckBottom], [rIn, F.neckBottom], [rIn, yIn - 0.3]);
    for (const p of inner) prof.push(p);
    // fillet into the vertical rim wall, rolled bead, outer wall
    prof.push([wallR - 0.25, yRimS + 0.04], [wallR - 0.06, yRimS + 0.25], [wallR, yRimS + 0.6], [wallR, yRimS + 1.9]);
    for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI * 1.25; prof.push([wallR + 0.22 + 0.22 * Math.cos(a), yRimS + 1.9 + 0.22 * Math.sin(a)]); }
    prof.push([wallR + th, yRimS + 1.6], [wallR + th, yRimS + 0.4], [wallR - 0.2, yRimS - th - 0.02]);
    for (let i = inner.length - 1; i >= 0; i -= 2) {
      const [r] = inner[i];
      const rr = F.rNeck + (F.rimWall - F.rNeck) * Math.pow(i / N, 1.7);
      const yp = F.k / (rr * rr), n = Math.sqrt(1 + yp * yp);
      prof.push([inner[i][0] + th * yp / n, inner[i][1] - th / n]);
    }
    prof.push([rIn + th, yIn - 0.4]);
    prof.push([rIn + th + 0.25, yIn - 1.0], [rIn + th + 0.25, yIn - 1.6], [rIn + th, yIn - 1.8], [rIn + th, F.neckBottom]);
    const geo = lathe(prof.reverse(), 160);
    const mat = M.copper.clone(); mat.side = THREE.DoubleSide;
    const fm = mesh(geo, mat);
    fm.position.set(F.cx, 0, F.cz);
    // legs
    for (const deg of [50, 170, 290]) {
      const a = deg * Math.PI / 180;
      const top = V(F.cx + (wallR + 0.1) * Math.cos(a), yRimS + 0.2, F.cz + (wallR + 0.1) * Math.sin(a));
      const bot = V(F.cx + (wallR + 3.0) * Math.cos(a), 0.3, F.cz + (wallR + 3.0) * Math.sin(a));
      brassParts.push(rod(top, bot, 0.28, 12));
      brassParts.push(xform(new THREE.CylinderGeometry(0.75, 0.85, 0.35, 20), { p: [bot.x, 0.175, bot.z] }));
      // ring clamp under the rim
      brassParts.push(xform(rbox(1.2, 0.5, 0.8, 0.08), { p: [top.x, top.y - 0.1, top.z], e: [0, -a, 0] }));
    }
    // ring under the funnel bowl to tie the legs together
    brassParts.push(xform(new THREE.TorusGeometry(wallR + 0.05, 0.16, 8, 96), { p: [F.cx, yRimS - 0.2, F.cz], e: [Math.PI / 2, 0, 0] }));
  }
  // entry chute (end of R3 → funnel rim)
  {
    const e = ZZ.exit, xEnd = -27.6;
    const yc = (x) => e[1] + (x - e[0]) / (F.cx - e[0]) * (F.yRim - e[1]);
    mapleParts.push(uChannel({ x0: e[0] - 0.02, y0: yc(e[0]) - rm, x1: xEnd, y1: yc(xEnd) - rm, z: L.ZA }));
    const BB = ZZ.backboard;
    for (const x of [-34, -29.5]) {
      const y = yc(x) - rm - L.CH.floor;
      brassParts.push(xform(rbox(1.0, 0.18, L.ZA + L.CH.width / 2 - BB.z1 + 0.2, 0.05), { p: [x, y - 0.09, (BB.z1 + L.ZA + L.CH.width / 2 + 0.2) / 2] }));
    }
  }
  // exit chute: brass half-pipe under the neck
  {
    const a = V(F.cx - 2.4, 22.25, F.cz), b = V(L.BUCKET.x - 3.4, 20.4, F.cz);
    const R0 = 1.0, R1 = 1.14;
    const s = new THREE.Shape();
    s.absarc(0, 0, R1, Math.PI * 0.92, Math.PI * 2.08, false);
    s.absarc(0, 0, R0, Math.PI * 2.08, Math.PI * 0.92, true);
    s.closePath();
    const dir = b.clone().sub(a), len = dir.length(); dir.normalize();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 24 });
    const N = V(0, 1, 0).addScaledVector(dir, -dir.y).normalize(), Lx = N.clone().cross(dir).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(Lx, N, dir).setPosition(a.clone().add(V(0, 0.2, 0))));
    brassParts.push(g);
    // back stop plate and two support rods
    brassParts.push(xform(new THREE.CylinderGeometry(R1, R1, 0.12, 24, 1, false, Math.PI / 2, Math.PI), { p: [a.x, a.y + 0.2, a.z], e: [0, 0, Math.PI / 2] }));
    for (const x of [a.x + 3.5, b.x - 1.2]) {
      const y = a.y + (x - a.x) / (b.x - a.x) * (b.y - a.y) + 0.2 - R1;
      brassParts.push(rod(V(x, y, F.cz - 1.4), V(x, 0.3, F.cz - 3.0), 0.16, 10));
      brassParts.push(rod(V(x, y + 0.05, F.cz), V(x, y - 0.1, F.cz - 1.4), 0.16, 10));
      brassParts.push(xform(new THREE.CylinderGeometry(0.55, 0.65, 0.3, 16), { p: [x, 0.15, F.cz - 3.0] }));
    }
  }

  // ── bucket, base, pulley, rope, gears, gate ─────────────────────────────
  const BK = L.BUCKET, PL = L.PULLEY, GT = L.GATE;
  const bucket = new THREE.Group(); root.add(bucket);
  {
    const prof = [[0, 0.0], [BK.rBot - 0.15, 0.0], [BK.rBot, 0.12]];
    const ribs = [1.8, 4.0];
    for (let i = 1; i <= 24; i++) {
      const y = 0.12 + (BK.h - 0.12) * i / 24;
      let r = BK.rBot + (BK.rTop - BK.rBot) * (y / BK.h);
      for (const ry of ribs) r += 0.06 * Math.exp(-(((y - ry) / 0.12) ** 2));
      prof.push([r, y]);
    }
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 1.6; prof.push([BK.rTop + 0.1 + 0.11 * Math.cos(a), BK.h + 0.11 + 0.11 * Math.sin(a)]); }
    prof.push([BK.rTop - 0.07, BK.h - 0.1], [BK.rBot - 0.07, 0.22], [0, 0.22]);
    const bm = mesh(lathe(prof, 64), (() => { const m = M.tin.clone(); m.side = THREE.DoubleSide; return m; })(), { parent: bucket });
    // bail (wire handle) in the y-z plane + ears
    const bail = [];
    for (let i = 0; i <= 40; i++) { const a = Math.PI * i / 40; bail.push(V(0, BK.h + 0.1 + Math.sin(a) * 2.9, -Math.cos(a) * (BK.rTop + 0.22))); }
    mesh(tube(bail, 0.06, 8), M.steel, { parent: bucket });
    for (const sz of [-1, 1]) mesh(xform(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 16), { p: [0, BK.h - 0.35, sz * (BK.rTop + 0.06)], e: [Math.PI / 2, 0, 0] }), M.tin, { parent: bucket });
    follow(bucket, 'bucket');
    // landing pad
    walnutParts.push(xform(new THREE.CylinderGeometry(3.6, 3.8, BK.yBottom - BK.travel - 0.3, 40), { p: [BK.x, (BK.yBottom - BK.travel - 0.3) / 2, BK.z] }));
    mesh(xform(new THREE.CylinderGeometry(3.3, 3.3, 0.3, 40), { p: [BK.x, BK.yBottom - BK.travel - 0.15, BK.z] }), M.felt);
  }
  // pulley post + wheel
  {
    const pz = PL.z - 3.6;
    walnutParts.push(xform(wbox(3, PL.y + 4, 3, 0.3, 1 / 50), { p: [PL.x, (PL.y + 4) / 2, pz] }));
    walnutParts.push(xform(wbox(12, 2, 12, 0.4), { p: [PL.x, 1, pz] }));
    brassParts.push(rod(V(PL.x, PL.y, pz + 1.5), V(PL.x, PL.y, L.GEARS.z + 0.9), 0.3, 16));
    brassParts.push(xform(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 6), { p: [PL.x, PL.y, L.GEARS.z + 0.95], e: [Math.PI / 2, 0, 0] }));
  }
  const pulley = new THREE.Group(); root.add(pulley);
  {
    const rim = [[4.35, -0.6], [5.55, -0.6], [5.62, -0.5], [5.62, -0.42], [5.05, -0.24], [4.78, 0], [5.05, 0.24], [5.62, 0.42], [5.62, 0.5], [5.55, 0.6], [4.35, 0.6], [4.35, -0.6]];
    const parts = [xform(lathe(rim, 96), { e: [Math.PI / 2, 0, 0] })];
    parts.push(xform(new THREE.CylinderGeometry(0.95, 0.95, 1.5, 32), { e: [Math.PI / 2, 0, 0] }));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; parts.push(rod(V(Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0), V(Math.cos(a) * 4.45, Math.sin(a) * 4.45, 0), 0.24, 10)); }
    mesh(merge(parts), M.brass, { parent: pulley });
    follow(pulley, 'pulley');
  }
  // gears (angles derived from the pulley angle so teeth mesh correctly)
  const GR = L.GEARS;
  const gears = GR.list.map((gr, i) => {
    const g = new THREE.Group(); root.add(g);
    mesh(gearGeometry({ teeth: gr.teeth, r: gr.r, module: GR.module, thick: 0.45, spokes: gr.teeth > 20 ? 5 : 0, holeR: 0.3 }), M.brass, { parent: g });
    mesh(xform(new THREE.CylinderGeometry(0.42, 0.42, 0.9, 20), { e: [Math.PI / 2, 0, 0] }), M.brass, { parent: g });
    g.position.set(gr.x, gr.y, GR.z);
    return g;
  });
  const phase = (() => {
    const [g1, g2, g3] = GR.list;
    const w = (g) => 2 * Math.PI / g.teeth;
    const fr = (x) => x - Math.floor(x);
    const p12 = Math.atan2(g2.y - g1.y, g2.x - g1.x);
    const pA = fr(p12 / w(g1)), pB = fr(0.5 - pA);
    const b0 = p12 + Math.PI - pB * w(g2);
    const p23 = Math.atan2(g3.y - g2.y, g3.x - g2.x);
    const pB2 = fr((p23 - b0) / w(g2)), pC = fr(0.5 - pB2);
    const c0 = p23 + Math.PI - pC * w(g3);
    return [0, b0, c0];
  })();
  {
    // bridges behind the small gears and axle caps
    const [g1, g2, g3] = GR.list, zb = GR.z - 0.75;
    for (const [a, b] of [[g1, g2], [g2, g3]]) {
      const pa = V(a.x, a.y, zb), pb = V(b.x, b.y, zb), d = pb.clone().sub(pa), len = d.length();
      brassParts.push(xform(rbox(len + 1.4, 1.1, 0.3, 0.12), { p: [(a.x + b.x) / 2, (a.y + b.y) / 2, zb], e: [0, 0, Math.atan2(d.y, d.x)] }));
    }
    for (const g of [g2, g3]) brassParts.push(xform(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 16), { p: [g.x, g.y, GR.z - 0.2], e: [Math.PI / 2, 0, 0] }));
    for (const g of [g2, g3]) brassParts.push(xform(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), { p: [g.x, g.y, GR.z + 0.55], e: [Math.PI / 2, 0, 0] }));
  }
  const pulleyTr = bake.get('pulley');
  updaters.push((t) => {
    bake.sample(pulleyTr, t, tmp);
    const q = new THREE.Quaternion(tmp[3], tmp[4], tmp[5], tmp[6]);
    const ang = 2 * Math.atan2(q.z, q.w);
    const [g1, g2, g3] = GR.list;
    gears[0].rotation.z = ang + phase[0];
    gears[1].rotation.z = phase[1] - ang * g1.teeth / g2.teeth;
    gears[2].rotation.z = phase[2] + ang * g1.teeth / g3.teeth;
  });
  // gate + guide posts
  const gate = new THREE.Group(); root.add(gate);
  {
    mesh(rbox(GT.t, GT.h, GT.w, 0.06), M.brassBrushed, { parent: gate });
    mesh(xform(new THREE.TorusGeometry(0.28, 0.07, 8, 20), { p: [0, GT.h / 2 + 0.3, 0], e: [0, Math.PI / 2, 0] }), M.brass, { parent: gate });
    follow(gate, 'gate');
    for (const sz of [-1, 1]) {
      const z = GT.z + sz * (GT.w / 2 + 0.55);
      walnutParts.push(xform(wbox(1.4, 47, 1.0, 0.15), { p: [GT.x, 23.5, z] }));
      walnutParts.push(xform(wbox(4.5, 1.6, 3.0, 0.2), { p: [GT.x, 0.8, z + sz * 0.8] }));
    }
  }
  // rope: bucket bail → over the pulley → gate eye (rebuilt every frame, texture scrolls with the rope)
  const ropeMat = M.rope;
  const ropeMesh = mesh(new THREE.BufferGeometry(), ropeMat);
  let ropeKey = null;
  updaters.push((t) => {
    const yb = bucket.position.y + BK.h + 0.1 + 2.9, yg = gate.position.y + GT.h / 2 + 0.3;
    const s = bucket.position.y; // rope travel follows the bucket height
    const key = yb.toFixed(4) + '/' + yg.toFixed(4);
    if (key === ropeKey) return;
    ropeKey = key;
    const pts = [];
    const xl = PL.x - PL.R, xr = PL.x + PL.R;
    const nL = Math.max(2, Math.ceil((PL.y - yb) / 0.8));
    for (let i = 0; i <= nL; i++) pts.push(V(xl, yb + (PL.y - yb) * i / nL, PL.z));
    for (let i = 1; i < 40; i++) { const a = Math.PI - Math.PI * i / 40; pts.push(V(PL.x + Math.cos(a) * PL.R, PL.y + Math.sin(a) * PL.R, PL.z)); }
    const nR = Math.max(2, Math.ceil((PL.y - yg) / 0.8));
    for (let i = 0; i <= nR; i++) pts.push(V(xr, PL.y - (PL.y - yg) * i / nR, PL.z));
    const g = tube(pts, 0.21, 10, { uScale: 0.06 });
    // swap uv so the strands twist around the rope; scroll with the travel
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v, u + s * 0.06); }
    ropeMesh.geometry.dispose();
    ropeMesh.geometry = g;
  });

  // ── steel track: rails, ties, supports ─────────────────────────────────
  const SP = L.STEEL_PATH, rb = L.STEEL.r, rr = L.RAIL.r, beta = L.RAIL.beta;
  const bars = bake.index.xylo.bars;
  const XY = L.XYLO;
  const xs0 = L.XYLO_S0, xs1 = bars.length ? bars[bars.length - 1].s + XY.barW / 2 : xs0;
  const frameAt = (s) => {
    const P0 = SP.at(s), T = SP.tangent(s), U = SP.up(s);
    U.addScaledVector(T, -U.dot(T)).normalize();
    const B = T.clone().cross(U).normalize();
    return { P: P0, T, U, B };
  };
  const dRail = rb + rr;
  const railPt = (s, side) => { const f = frameAt(s); return f.P.clone().addScaledVector(f.B, side * dRail * Math.sin(beta)).addScaledVector(f.U, -dRail * Math.cos(beta)); };
  const sections = [[0, xs0 - 0.3], [xs1 + 0.3, SP.length]];
  for (const [s0, s1] of sections) for (const side of [-1, 1]) {
    const n = Math.ceil((s1 - s0) / 0.25), pts = [];
    for (let i = 0; i <= n; i++) pts.push(railPt(s0 + (s1 - s0) * i / n, side));
    steelParts.push(tube(pts, rr, 10));
  }
  // end stop at the start
  brassParts.push(xform(rbox(0.5, 1.4, 2.6, 0.1), { p: [SP.at(0).x - 0.3, SP.at(0).y - 0.9, SP.at(0).z] }));
  // ties: U-shaped wire under the ball, every ~3 cm (none on the xylophone)
  const tieBottom = rb + 0.55;
  const helixS1 = SP.project(V(L.HELIX.cx + L.HELIX.R, L.HELIX.yBot, L.HELIX.cz));
  const loopS0 = SP.project(V(L.LOOP.x0, L.LOOP.yBottom, L.LOOP.zc)), loopS1 = loopS0 + 2 * Math.PI * L.LOOP.r * 1.0;
  const tieList = [];
  for (const [s0, s1] of sections) {
    for (let s = s0 + 1.0; s < s1 - 0.5; s += 3.0) tieList.push(s);
  }
  for (const s of tieList) {
    const f = frameAt(s);
    const Lr = railPt(s, -1), Rr = railPt(s, 1);
    const Lb = f.P.clone().addScaledVector(f.U, -tieBottom).addScaledVector(f.B, -dRail * Math.sin(beta));
    const Rb = f.P.clone().addScaledVector(f.U, -tieBottom).addScaledVector(f.B, dRail * Math.sin(beta));
    brassParts.push(tube([Lr, Lb, Rb, Rr], 0.075, 6, { caps: false }));
  }
  // vertical posts (straight parts), central column + spokes (helix), side frame (loop)
  const H = L.HELIX;
  const postAt = (s) => {
    const f = frameAt(s); const b = f.P.clone().addScaledVector(f.U, -tieBottom);
    if (b.y < 1.0) return;
    brassParts.push(rod(b, V(b.x, 0.25, b.z), 0.14, 8));
    brassParts.push(xform(new THREE.CylinderGeometry(0.5, 0.6, 0.25, 14), { p: [b.x, 0.125, b.z] }));
  };
  for (let s = 2.5; s < xs0 - 3; s += 11) postAt(s);
  for (let s = xs1 + 3; s < L.HELIX_S0 - 2; s += 9) postAt(s);
  for (let s = helixS1 + 4; s < loopS0 - 2; s += 8) postAt(s);
  for (let s = loopS1 + 6; s < SP.length - 1; s += 7) postAt(s);
  walnutParts.push(xform(new THREE.CylinderGeometry(1.6, 1.8, H.yTop + 3, 32), { p: [H.cx, (H.yTop + 3) / 2, H.cz] }));
  walnutParts.push(xform(new THREE.CylinderGeometry(4.5, 5, 1.6, 40), { p: [H.cx, 0.8, H.cz] }));
  brassParts.push(xform(new THREE.SphereGeometry(1.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), { p: [H.cx, H.yTop + 3, H.cz] }));
  for (let s = L.HELIX_S0 + 2; s < helixS1 - 1; s += (2 * Math.PI * H.R) / 10) {
    const f = frameAt(s); const b = f.P.clone().addScaledVector(f.U, -tieBottom);
    const c = V(H.cx, b.y, H.cz), d = b.clone().sub(c).setY(0).normalize();
    brassParts.push(rod(c.clone().addScaledVector(d, 1.5), b, 0.12, 8));
  }
  {
    // loop: ties keep the rails, a side post with an arm holds the top
    const top = frameAt((loopS0 + loopS1) / 2);
    const tb = top.P.clone().addScaledVector(top.U, -tieBottom);
    const px = L.LOOP.x1 + 3.2;
    brassParts.push(rod(V(px, 0.25, L.LOOP.zc), V(px, tb.y + 0.6, L.LOOP.zc), 0.22, 10));
    brassParts.push(rod(V(px, tb.y + 0.6, L.LOOP.zc), V(tb.x, tb.y + 0.6, tb.z), 0.16, 8));
    brassParts.push(rod(V(tb.x, tb.y + 0.6, tb.z), tb, 0.12, 8));
    brassParts.push(xform(new THREE.CylinderGeometry(0.8, 0.9, 0.3, 16), { p: [px, 0.15, L.LOOP.zc] }));
    for (let s = loopS0 + 2; s < loopS1 - 2; s += 4.5) {
      const f = frameAt(s); const b = f.P.clone().addScaledVector(f.U, -tieBottom);
      const o = V(px, b.y, b.z);
      if (Math.abs(b.y - tb.y) < 2 || b.y < 2.0) continue;
      brassParts.push(rod(b, o, 0.1, 6));
    }
    brassParts.push(xform(new THREE.TorusGeometry(L.LOOP.r + tieBottom, 0.16, 8, 72), { p: [px, L.LOOP.yBottom + L.LOOP.r, L.LOOP.zc], e: [0, Math.PI / 2, 0] }));
  }
  // steel balls
  const ballGeo = new THREE.SphereGeometry(rb, 48, 32);
  const balls = ['steel', 'newton1', 'newton2', 'newton3', 'newton4', 'newton5'].map(n => follow(mesh(ballGeo, M.chrome), n));

  // ── xylophone ───────────────────────────────────────────────────────────
  const noteCol = { 'E5': [0.80, 0.10, 0.10], 'D#5': [0.90, 0.40, 0.06], 'D5': [0.92, 0.70, 0.10], 'C5': [0.20, 0.60, 0.20], 'B4': [0.10, 0.36, 0.80], 'A4': [0.40, 0.16, 0.72] };
  const barMats = {};
  const xyloBars = [];
  for (const bar of bars) {
    const Lk = XY.L0 * Math.sqrt(XY.freq.E5 / XY.freq[bar.note]);
    if (!barMats[bar.note]) barMats[bar.note] = new THREE.MeshPhysicalMaterial({ color: lin(...noteCol[bar.note]), metalness: 1, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.1, roughnessMap: M._tex.brushed.roughnessMap });
    const p = bar.pos, T = SP.tangent(bar.s);
    const g = boxUV(rbox(XY.barW, XY.barT, Lk, 0.14, 2), 1 / 8);
    const m = mesh(g, barMats[bar.note]);
    m.position.set(p[0], p[1] - rb - XY.barT / 2, p[2]);
    m.rotation.z = Math.atan2(T.y, T.x);
    xyloBars.push({ mesh: m, note: bar.note, y0: m.position.y });
    // pins between bars on the felt
  }
  {
    const pA = bars.length ? bars[0].pos : [XY.x0, 29, L.FUNNEL.cz], pB = bars.length ? bars[bars.length - 1].pos : [XY.x1, 29, L.FUNNEL.cz];
    const x0 = pA[0] - XY.barW / 2 - 1.2, x1 = pB[0] + XY.barW / 2 + 1.2;
    const yTopL = pA[1] - rb - XY.barT, yTopR = pB[1] - rb - XY.barT;
    const ang = Math.atan2(yTopR - yTopL, x1 - x0), len = Math.hypot(x1 - x0, yTopR - yTopL);
    const zc = pA[2];
    for (const sz of [-1, 1]) {
      const z = zc + sz * 2.3;
      mesh(xform(rbox(len, 0.3, 0.9, 0.1), { p: [(x0 + x1) / 2, (yTopL + yTopR) / 2 - 0.15, z], e: [0, 0, ang] }), M.felt);
      walnutParts.push(xform(wbox(len, 1.5, 1.3, 0.15), { p: [(x0 + x1) / 2, (yTopL + yTopR) / 2 - 0.3 - 0.75, z], e: [0, 0, ang] }));
      // guide rods at ball-centre height
      const gz = zc + sz * (rb + 0.14);
      steelParts.push(rod(V(x0 - 0.5, pA[1], gz), V(x1 + 0.5, pB[1], gz), 0.1, 8));
      for (const x of [x0 - 0.5, x1 + 0.5]) {
        const y = x < (x0 + x1) / 2 ? pA[1] : pB[1];
        brassParts.push(rod(V(x, y, gz), V(x, y - rb - XY.barT - 2.2, gz), 0.1, 8));
      }
    }
    for (const x of [x0 + 1, x1 - 1]) {
      const y = (x < (x0 + x1) / 2 ? yTopL : yTopR) - 2.2;
      walnutParts.push(xform(wbox(1.6, 1.4, 6.0, 0.15), { p: [x, y + 0.1, zc] }));
      for (const sz of [-1, 1]) walnutParts.push(xform(wbox(1.3, y, 1.3, 0.15), { p: [x, y / 2, zc + sz * 2.3] }));
    }
    // pins between neighbouring bars
    for (let k = 0; k + 1 < bars.length; k++) {
      const xm = (bars[k].pos[0] + bars[k + 1].pos[0]) / 2, ym = (bars[k].pos[1] + bars[k + 1].pos[1]) / 2 - rb - XY.barT;
      for (const sz of [-1, 1]) brassParts.push(xform(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), { p: [xm, ym + 0.55, zc + sz * 2.3] }));
    }
  }
  // bars ring: a tiny vibration after each note
  const noteEvents = bake.events.filter(e => e.type === 'note');
  updaters.push((t) => {
    for (let k = 0; k < xyloBars.length; k++) {
      const ev = noteEvents[k]; if (!ev) continue;
      const dt = t - ev.t;
      const amp = dt > 0 ? 0.05 * Math.exp(-dt / 0.12) * Math.sin(dt * 2 * Math.PI * 38) : 0;
      xyloBars[k].mesh.position.y = xyloBars[k].y0 + amp;
    }
  });

  // ── books ───────────────────────────────────────────────────────────────
  L.BOOKS.forEach((bk, i) => {
    const g = new THREE.Group(); root.add(g);
    const cloth = M.bookCloth(bk.color);
    const ct = 0.2;
    for (const sz of [-1, 1]) mesh(boxUV(rbox(bk.w, bk.h, ct, 0.06), 1 / 10), cloth, { parent: g }).position.set(0, 0, sz * (bk.t / 2 - ct / 2));
    const spine = mesh(boxUV(rbox(0.5, bk.h, bk.t, Math.min(0.24, bk.t * 0.2)), 1 / 10), cloth, { parent: g });
    spine.position.set(bk.w / 2 - 0.25, 0, 0);
    const pw = bk.w - 0.55, ph = bk.h - 0.5, pt = bk.t - 2 * ct;
    const pg = new THREE.BoxGeometry(pw, ph, pt);
    { const p = pg.attributes.position, n = pg.attributes.normal, uv = pg.attributes.uv;
      for (let j = 0; j < p.count; j++) { const ax = Math.abs(n.getX(j)) > 0.5; uv.setXY(j, (ax ? p.getY(j) : p.getX(j)) / 10, p.getZ(j) / 1.4); } }
    mesh(pg, M.pages, { parent: g }).position.set(-0.05 - 0.1, 0, 0);
    for (const yy of [bk.h / 2 - 1.6, bk.h / 2 - 2.6, -bk.h / 2 + 1.8]) mesh(rbox(0.08, 0.22, bk.t * 0.8, 0.03), M.gold, { parent: g }).position.set(bk.w / 2 + 0.01, yy, 0);
    mesh(rbox(0.06, bk.h * 0.28, bk.t * 0.5, 0.02), M.gold, { parent: g }).position.set(bk.w / 2 + 0.005, bk.h * 0.08, 0);
    follow(g, `book${i}`);
  });

  // ── domino line (rainbow) ───────────────────────────────────────────────
  const domGeo = rbox(L.DOM.w, L.DOM.h, L.DOM.t, 0.08, 2);
  const nLine = L.LINE_DOMINOES.length;
  const lineMesh = new THREE.InstancedMesh(domGeo, M.dominoColor, nLine);
  lineMesh.castShadow = lineMesh.receiveShadow = true; lineMesh.frustumCulled = false;
  for (let i = 0; i < nLine; i++) lineMesh.setColorAt(i, lin(...L.lineColor(i, nLine)));
  root.add(lineMesh);
  const lineTracks = L.LINE_DOMINOES.map((d, i) => ({ tr: bake.get(`line${i}`), s: d.scale }));
  // ── field ("THE END") + tail dominoes ───────────────────────────────────
  const fieldMat = paintedFaceMaterial(M.dominoBlack, lin(0.035, 0.035, 0.04));
  const fieldList = L.FIELD_DOMINOES.map((d, i) => ({ tr: bake.get(`field${i}`), col: d.edge ? [0.80, 0.56, 0.20] : (d.ink ? [0.62, 0.035, 0.03] : [0.93, 0.89, 0.79]) }));
  L.TAIL_DOMINOES.forEach((d, i) => fieldList.push({ tr: bake.get(`tail${i}`), col: [0.93, 0.89, 0.79] }));
  const fieldMesh = new THREE.InstancedMesh(domGeo.clone(), fieldMat, fieldList.length); // own geometry: per-instance motion attributes
  fieldMesh.castShadow = fieldMesh.receiveShadow = true; fieldMesh.frustumCulled = false;
  fieldList.forEach((f, i) => fieldMesh.setColorAt(i, lin(...f.col)));
  root.add(fieldMesh);
  const _m = new THREE.Matrix4(), _p = V(0, 0, 0), _q = new THREE.Quaternion(), _s = V(1, 1, 1);
  updaters.push((t) => {
    for (let i = 0; i < nLine; i++) {
      const L_ = lineTracks[i]; bake.sample(L_.tr, t, tmp);
      _p.set(tmp[0], tmp[1], tmp[2]); _q.set(tmp[3], tmp[4], tmp[5], tmp[6]); _s.setScalar(L_.s);
      lineMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    lineMesh.instanceMatrix.needsUpdate = true;
    _s.setScalar(1);
    for (let i = 0; i < fieldList.length; i++) {
      bake.sample(fieldList[i].tr, t, tmp);
      _p.set(tmp[0], tmp[1], tmp[2]); _q.set(tmp[3], tmp[4], tmp[5], tmp[6]);
      fieldMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    fieldMesh.instanceMatrix.needsUpdate = true;
  });

  // ── switch ──────────────────────────────────────────────────────────────
  const SW = L.SWITCH;
  {
    walnutParts.push(xform(wbox(SW.base[0] + 0.6, SW.base[1] - 0.2, SW.base[2] + 0.6, 0.2), { p: [SW.x, (SW.base[1] - 0.2) / 2, SW.z] }));
    brassParts.push(xform(rbox(SW.base[0], 0.2, SW.base[2], 0.06), { p: [SW.x, SW.base[1] - 0.1, SW.z] }));
    brassParts.push(xform(new THREE.CylinderGeometry(0.5, 0.5, 1.3, 24, 1, false, 0, Math.PI), { p: [SW.x, SW.base[1], SW.z], e: [Math.PI / 2, 0, Math.PI / 2] }));
    for (const [dx, dz] of [[-1.2, -1.6], [1.2, -1.6], [-1.2, 1.6], [1.2, 1.6]]) brassParts.push(xform(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), { p: [SW.x + dx, SW.base[1] + 0.02, SW.z + dz] }));
    // ON / OFF engraving
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const cx = cv.getContext('2d'); cx.fillStyle = '#000'; cx.fillRect(0, 0, 256, 128);
    cx.fillStyle = '#fff'; cx.font = 'bold 44px Georgia, serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText('OFF', 64, 64); cx.fillText('ON', 192, 64);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.NoColorSpace;
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshStandardMaterial({ color: lin(0.08, 0.05, 0.02), metalness: 0.3, roughness: 0.6, alphaMap: tx, transparent: true, depthWrite: false }));
    lbl.rotation.x = -Math.PI / 2; lbl.position.set(SW.x, SW.base[1] + 0.006, SW.z + 1.15); lbl.receiveShadow = true; root.add(lbl);
  }
  const lever = new THREE.Group(); root.add(lever);
  mesh(rod(V(0, 0, 0), V(0, SW.leverL - 0.2, 0), 0.2, 14), M.chrome, { parent: lever });
  mesh(xform(new THREE.SphereGeometry(SW.leverR + 0.1, 24, 16), { p: [0, SW.leverL - 0.05, 0] }), M.bakelite, { parent: lever });
  follow(lever, 'lever');

  // ── bulb (hangs from the ceiling) ───────────────────────────────────────
  const BU = L.BULB;
  const bulb = new THREE.Group(); bulb.position.set(BU.x, BU.y, BU.z); root.add(bulb);
  const filMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.015, 0.01), toneMapped: false });
  const bulbGlassMat = bulbGlassMaterial(env.texture, env.maxLod);
  {
    const prof = [[0.0, -4.8], [0.6, -4.75], [1.7, -4.3], [2.6, -3.4], [3.1, -2.2], [3.2, -1.0], [3.0, 0.2], [2.4, 1.4], [1.6, 2.6], [1.35, 3.6], [1.3, 4.25]];
    const glass = mesh(lathe(prof, 64), bulbGlassMat, { parent: bulb, cast: false, receive: false });
    glass.renderOrder = 6;
    const sock = [[1.3, 4.1], [1.42, 4.2], [1.42, 4.6], [1.5, 4.7], [1.5, 5.3], [1.42, 5.4], [1.5, 5.5], [1.5, 6.1], [1.42, 6.2], [1.5, 6.3], [1.5, 7.2], [1.1, 7.6], [0.4, 7.8], [0.0, 7.8]];
    mesh(lathe(sock, 48), M.brass, { parent: bulb });
    // filament cage: vertical zig-zags between two rings
    const fil = [];
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2; const pts = [];
      for (let j = 0; j <= 24; j++) { const u = j / 24, r = 0.85 + 0.12 * Math.sin(u * Math.PI * 10); pts.push(V(Math.cos(a + u * 0.25) * r, 0.9 - u * 2.6, Math.sin(a + u * 0.25) * r)); }
      fil.push(tube(pts, 0.022, 4, { caps: false }));
    }
    mesh(merge(fil), filMat, { parent: bulb, cast: false });
    const stem = [V(0, 4.0, 0), V(0, 0.9, 0)];
    mesh(tube(stem, 0.18, 10, { radiusFn: (u) => 0.35 - 0.2 * u }), bulbGlassMat, { parent: bulb, cast: false, receive: false });
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; mesh(tube([V(0, 0.95, 0), V(Math.cos(a) * 0.85, 0.9, Math.sin(a) * 0.85)], 0.012, 3, { caps: false }), M.darkSteel, { parent: bulb, cast: false }); }
    // cord up to the ceiling
    mesh(rod(V(0, 7.7, 0), V(0, 300 - BU.y, 0), 0.26, 10), M.cord, { parent: bulb });
  }

  // merged static parts
  if (brassParts.length) mesh(merge(brassParts), M.brass);
  if (walnutParts.length) mesh(merge(walnutParts), M.walnut);
  if (mapleParts.length) mesh(merge(mapleParts), M.maple);
  if (steelParts.length) mesh(merge(steelParts), M.steel);

  return {
    root, marble, marbleMat, bob, balls, bucket, gate, pulley, bulb, filMat, bulbGlassMat, lever, xyloBars, lineMesh, fieldMesh,
    update(t) { for (const u of updaters) u(t); },
  };
}
