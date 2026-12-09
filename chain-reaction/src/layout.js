// ─────────────────────────────────────────────────────────────────────────────
//  CHAIN REACTION — machine layout (shared by the simulator and the renderer)
//  Units: centimetres, grams, seconds.  Table top is y = 0.  Camera "front" is +z.
// ─────────────────────────────────────────────────────────────────────────────
import { Path } from './path.js';

export const G = 981;
const D2R = Math.PI / 180;

export const TABLE = { x0: -175, x1: 175, z0: -100, z1: 100, y: 0, thick: 5 };

// Standard toppling domino (48 x 24 x 7.5 mm)
export const DOM = { h: 4.8, w: 2.4, t: 0.75, round: 0.08, density: 1.15 };

// ── Stage A: shelf, pendulum, domino growth ─────────────────────────────────
export const ZA = -50;
export const SHELF_A = { x0: -166, x1: -106, z0: -59, z1: -41, y: 66, thick: 2.4 };

export const GROWTH = (() => {
  const n = 8, h0 = 1.6, ratio = 1.42;
  const list = [];
  for (let i = 0; i < n; i++) {
    const h = h0 * Math.pow(ratio, i);
    list.push({ h, w: h * 0.5, t: Math.max(0.25, h * 0.156) });
  }
  let xF = -108.2; // front face of the largest domino
  for (let i = n - 1; i >= 0; i--) {
    const d = list[i];
    d.x = xF - d.t / 2; d.y = SHELF_A.y + d.h / 2; d.z = ZA;
    if (i > 0) xF = (d.x - d.t / 2) - 0.55 * list[i - 1].h;
  }
  return list;
})();

export const PENDULUM = (() => {
  const d0 = GROWTH[0];
  const r = 0.42, L = 9;
  const rest = [d0.x - d0.t / 2 - r - 0.03, SHELF_A.y + 0.72 * d0.h, ZA];
  return { r, L, rest, pivot: [rest[0], rest[1] + L, ZA], theta0: -15 * D2R, density: 8.5 };
})();

export const MARBLE = (() => {
  const d7 = GROWTH[GROWTH.length - 1];
  const xF7 = d7.x + d7.t / 2;
  const rho = d7.h - 1.0, phi = 30 * D2R;
  return { r: 0.8, density: 2.5, pos: [xF7 + rho * Math.sin(phi), SHELF_A.y + rho * Math.cos(phi), ZA] };
})();

// ── Stage B: zig-zag ramps (U-channels on a back board) ─────────────────────
export const CH = { width: 2.1, floor: 0.8, wallH: 1.3, wallT: 0.45 };
const SLOPE = 4 * D2R, DROP = 5.5;

function chan(x0, y0, x1, y1, z, wallFrom = null) {
  // top-of-floor line from (x0,y0) to (x1,y1)
  return { x0, y0, x1, y1, z, wallFrom: wallFrom ?? Math.min(x0, x1), wallTo: Math.max(x0, x1) };
}
export const ZIGZAG = (() => {
  const m = MARBLE.pos;
  const yL = m[1] - MARBLE.r;
  const land0 = m[0] - 0.6, land1 = m[0] + 1.1;
  const r1Start = -91.5, r1End = -38, yR1End = 54.35;
  const yR1Start = yR1End + (r1End - r1Start) * Math.tan(SLOPE);
  const b1 = [-35.6, -35.0];
  const yR2Start = yR1End - DROP, r2End = -95;
  const yR2End = yR2Start - (b1[1] - r2End) * Math.tan(SLOPE);
  const b2 = [r2End - 3.0, r2End - 2.4];
  const yR3Start = yR2End - DROP, r3End = -36;
  const yR3End = yR3Start - (r3End - b2[1]) * Math.tan(SLOPE);
  return {
    z: ZA,
    landing: { ...chan(land0, yL, land1, yL, ZA), wallFrom: 1e9, wallTo: -1e9 },
    r1: chan(r1Start, yR1Start, r1End, yR1End, ZA),
    r2: chan(b1[1], yR2Start, r2End, yR2End, ZA),
    r3: chan(b2[1], yR3Start, r3End, yR3End, ZA),
    boards: [
      { x0: b1[0], x1: b1[1], y0: yR2Start - CH.floor, y1: yR1End + CH.wallH + 1.2 },
      { x0: b2[0], x1: b2[1], y0: yR3Start - CH.floor, y1: yR2End + CH.wallH + 1.2 },
      { x0: r1Start - 0.6, x1: r1Start, y0: yR1Start - CH.floor, y1: yR1Start + CH.wallH + 0.5 },
    ],
    backboard: { x0: -104, x1: -31, y0: 30, y1: 86, z0: ZA - CH.width / 2 - CH.wallT - 1.9, z1: ZA - CH.width / 2 - CH.wallT - 0.4 },
    handoffX: r3End - 1.0,
    exit: [r3End, yR3End + MARBLE.r, ZA],
    yR1Start,
  };
})();

// ── Stage B0: Plinko board between the domino growth and the zig-zag ────────
export const PLINKO = (() => {
  const x0 = -98.0, x1 = -79.0, y0 = 61.0, yTop = 80.4, exitX = -88.5;
  const pegs = [];
  const rows = [76.6, 74.3, 72.0, 69.7, 67.4];
  rows.forEach((y, k) => {
    const odd = k % 2 === 1;
    for (let j = 0; j < 7; j++) {
      const x = -96.2 + 3.0 * j + (odd ? 1.5 : 0);
      if (x > x1 - 1.6) continue;
      pegs.push([x, y]);
    }
  });
  return {
    x0, x1, y0, yTop, exitX, z: ZA, gap: 2.0, pegR: 0.3, pegs,
    wallT: 0.5, wallTopR: 84.5,
    vLeft: [[x0, 65.6], [exitX - 1.35, y0]],
    vRight: [[x1, 65.6], [exitX + 1.35, y0]],
  };
})();

// ── Stage C: vortex funnel ───────────────────────────────────────────────────
// Marble-centre surface: y(r) = yRim - k (1/r - 1/R)
export const FUNNEL = (() => {
  const R = 12, cx = -26, cz = ZA + R;
  const yRim = ZIGZAG.exit[1] - 0.35;
  const k = 14, rNeck = 1.55;
  return {
    cx, cz, R, k, rNeck, yRim, rimWall: R + 0.05,
    yNeck: yRim - k * (1 / rNeck - 1 / R),
    neckBottom: 23.2,
    yAt(r) { return this.yRim - this.k * (1 / r - 1 / this.R); },
    slopeAt(r) { return this.k / (r * r); },
  };
})();
// entry chute: from the end of R3 to the funnel's back rim point (tangential entry)
export const FUNNEL_CHUTE = Path.fromSegments([
  { type: 'line', a: ZIGZAG.exit, b: [FUNNEL.cx, FUNNEL.yRim, FUNNEL.cz - FUNNEL.R] },
]);

// ── Stage D: bucket, pulley, gears, gate ────────────────────────────────────
export const BUCKET = { x: -5.0, z: FUNNEL.cz, yBottom: 11.5, h: 6, rTop: 2.7, rBot: 2.3, travel: 9.2, mass: 9.0 };
export const PULLEY = { x: 0, y: 64, z: FUNNEL.cz, R: 5.0, inertia: 12 };
export const GATE = { x: 5.0, z: FUNNEL.cz, w: 3.6, h: 5.0, t: 0.4, yBottom: 29.95, mass: 11.0 };
export const EXIT_CHUTE = Path.fromSegments([
  { type: 'line', a: [FUNNEL.cx, 22.0, FUNNEL.cz], b: [BUCKET.x - 3.4, 20.4, FUNNEL.cz] },
]);
export const GEARS = (() => {
  const m = 1 / 3; // module: pitch radius = m * teeth / 2
  const g1 = { teeth: 36, r: m * 36 / 2, x: PULLEY.x, y: PULLEY.y, ratio: 1 };
  const a2 = -32 * D2R, g2r = m * 15 / 2;
  const g2 = { teeth: 15, r: g2r, x: g1.x + (g1.r + g2r) * Math.cos(a2), y: g1.y + (g1.r + g2r) * Math.sin(a2), ratio: -36 / 15 };
  const a3 = -104 * D2R, g3r = m * 27 / 2;
  const g3 = { teeth: 27, r: g3r, x: g2.x + (g2r + g3r) * Math.cos(a3), y: g2.y + (g2r + g3r) * Math.sin(a3), ratio: 36 / 27 };
  return { module: m, z: PULLEY.z + 3.4, list: [g1, g2, g3] };
})();

// ── Stage E: steel ball track + Newton line ─────────────────────────────────
export const STEEL = { r: 1.25, density: 7.8 };
export const RAIL = { r: 0.17, beta: 42 * D2R };
const ZE = FUNNEL.cz;
export const STEEL_START_X = GATE.x - GATE.t / 2 - STEEL.r - 0.06;
const yS0 = 31.2, xS0 = 1.2;
const xNewton = STEEL_START_X + 19.4;
const yNewton = yS0 - (xNewton - xS0) * Math.tan(5 * D2R);
export const NEWTON = { n: 5, y: yNewton, x0: xNewton, z: ZE };
export const XYLO = {
  // Für Elise opening: E5 D#5 E5 D#5 E5 B4 D5 C5 | A4
  notes: ['E5', 'D#5', 'E5', 'D#5', 'E5', 'B4', 'D5', 'C5', 'A4'],
  freq: { 'E5': 659.26, 'D#5': 622.25, 'D5': 587.33, 'C5': 523.25, 'B4': 493.88, 'A4': 440.0 },
  beat: 0.13,            // seconds per sixteenth note (bars are spaced so the rolling ball keeps this tempo)
  barW: 3.8, barT: 0.75, // along-path width, thickness
  L0: 7.6,               // length of the E5 bar (others scale with 1/sqrt(f))
  x0: 43.0, x1: 89.0,
};
const xNewtonEnd = xNewton + 15;
const yX0 = yNewton - 0.15, yX1 = yX0 - (XYLO.x1 - XYLO.x0 + 6) * Math.tan(0.6 * D2R);

// ── Stage F: helix ──────────────────────────────────────────────────────────
export const HELIX = { cx: 100, cz: ZE + 9, R: 9, turns: 4.25, pitch: 4.0, bank: 24 * D2R };
HELIX.yTop = yX1 - 0.6;
HELIX.yBot = HELIX.yTop - HELIX.turns * HELIX.pitch;
// after the helix: drop to a vertical loop, then a kicker ramp that launches the ball into a row of books
export const LOOP = { x0: HELIX.cx + HELIX.R, x1: HELIX.cx + HELIX.R + 4.2, zc: -8, yBottom: 2.2, r: 5.0 };
export const KICKER = { z0: -2, z1: 22, y1: 12.0 };

// One continuous path for the steel balls, from the steel ball's rest point to the end of the exit chute
export const STEEL_PATH = (() => {
  const segs = [];
  segs.push({ type: 'line', a: [xS0, yS0, ZE], b: [xNewton, yNewton, ZE] });
  segs.push({ type: 'line', a: [xNewton, yNewton, ZE], b: [xNewtonEnd, yNewton, ZE] });
  segs.push({ type: 'line', a: [xNewtonEnd, yNewton, ZE], b: [XYLO.x0 - 3, yX0, ZE] });
  segs.push({ type: 'line', a: [XYLO.x0 - 3, yX0, ZE], b: [XYLO.x1 + 3, yX1, ZE] });
  segs.push({ type: 'line', a: [XYLO.x1 + 3, yX1, ZE], b: [HELIX.cx, HELIX.yTop, ZE] });
  const a0 = -Math.PI / 2, a1 = a0 + HELIX.turns * 2 * Math.PI;
  segs.push({ type: 'arc', c: [HELIX.cx, HELIX.cz], r: HELIX.R, a0, a1, y0: HELIX.yTop, y1: HELIX.yBot, bank: HELIX.bank });
  const ex = HELIX.cx + HELIX.R;
  segs.push({ type: 'line', a: [ex, HELIX.yBot, HELIX.cz], b: [ex, LOOP.yBottom, LOOP.zc] });
  const yc = LOOP.yBottom + LOOP.r;
  segs.push({ type: 'loop', x0: LOOP.x0, x1: LOOP.x1, yc, zc: LOOP.zc, r: LOOP.r, a0: -Math.PI / 2, a1: Math.PI * 1.5 });
  segs.push({ type: 'line', a: [LOOP.x1, LOOP.yBottom, LOOP.zc], b: [LOOP.x1, LOOP.yBottom, KICKER.z0] });
  segs.push({ type: 'line', a: [LOOP.x1, LOOP.yBottom, KICKER.z0], b: [LOOP.x1, KICKER.y1, KICKER.z1] });
  return Path.fromSegments(segs, 0.08);
})();
const cos5 = Math.cos(5 * D2R);
export const STEEL_START_S = (STEEL_START_X - xS0) / cos5;
export const NEWTON_S = (xNewton - xS0) / cos5;                  // steel ball touches Newton ball #1 here
export const XYLO_S0 = NEWTON_S + 15 + Math.hypot(XYLO.x0 - 3 - xNewtonEnd, yX0 - yNewton) + 1.0; // first bar's leading edge
export const HELIX_S0 = STEEL_PATH.project({ x: HELIX.cx, y: HELIX.yTop, z: ZE });
export const HELIX_S1 = HELIX_S0 + HELIX.turns * 2 * Math.PI * HELIX.R * 1.0;

// ── Stage G: domino line ────────────────────────────────────────────────────
export const FIELD = {
  zc: 40, px: 2.1, pz: 2.8, rows: 67, tri: 11, x0: -4 - 33 * 2.1,
};
// ── Stage F2: books (toppled by the flying ball) ───────────────────────────
export const BOOKS = (() => {
  const x = LOOP.x1, hs = [17, 15, 13.2, 11.6, 10.2], ts = [2.6, 2.4, 2.2, 2.0, 1.8];
  const colors = [[0.42, 0.08, 0.07], [0.09, 0.2, 0.34], [0.16, 0.3, 0.17], [0.55, 0.38, 0.12], [0.3, 0.12, 0.28]];
  let back = KICKER.z1 + 8 + 1.25;
  const out = [];
  hs.forEach((h, i) => {
    const t = ts[i];
    out.push({ x, z: back + t / 2, h, w: 0.7 * h, t, color: colors[i] });
    back += t + 0.45 * h;
  });
  return out;
})();

export const LINE_START_SCALES = [2.0, 1.6, 1.3];
export const LINE_PATH = (() => {
  const xs = LOOP.x1;
  const lastBook = BOOKS[BOOKS.length - 1];
  const zFirst = lastBook.z + lastBook.t / 2 + 0.45 * lastBook.h + DOM.t * LINE_START_SCALES[0] / 2;
  const zTurn = zFirst + 4;
  return Path.fromSegments([
    { type: 'line', a: [xs, 0, zFirst], b: [xs, 0, zTurn] },
    { type: 'arc', c: [xs - 10, zTurn], r: 10, a0: 0, a1: Math.PI / 2, y0: 0, y1: 0 },
    { type: 'line', a: [xs - 10, 0, zTurn + 10], b: [-92, 0, zTurn + 10] },
    { type: 'arc', c: [-92, (zTurn + 10 + 40) / 2], r: (zTurn + 10 - 40) / 2, a0: Math.PI / 2, a1: Math.PI * 1.5, y0: 0, y1: 0 },
    { type: 'line', a: [-92, 0, 40], b: [FIELD.x0 - 3.0, 0, 40] },
  ], 0.05);
})();

// ── Stage H: "THE END" banner field ─────────────────────────────────────────
// glyphs: vertical strokes are 2 rows wide, horizontal strokes one z-pitch tall
const GLYPHS = {
  T: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
  H: ['##..##', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  E: ['#####', '##...', '##...', '####.', '##...', '##...', '#####'],
  N: ['##..##', '###.##', '######', '##.###', '##..##', '##..##', '##..##'],
  D: ['#####.', '##..##', '##..##', '##..##', '##..##', '##..##', '#####.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
};
export const TEXT = 'THE END';

export const FIELD_DOMINOES = (() => {
  const F = FIELD;
  // text raster: columns = field rows (x), rows = z bands of one pitch
  const cols = [];
  for (const ch of TEXT) {
    const g = GLYPHS[ch];
    for (let c = 0; c < g[0].length; c++) cols.push(g.map(r => r[c] === '#'));
    cols.push(null); // letter spacing
  }
  cols.pop();
  const rectStart = F.tri, rectEnd = F.rows - F.tri - 1;
  const textStart = Math.round((rectStart + rectEnd + 1 - cols.length) / 2);
  const out = [];
  for (let i = 0; i < F.rows; i++) {
    const x = F.x0 + i * F.px;
    const odd = i % 2 === 1;
    const lim = Math.min(i, F.rows - 1 - i) * F.pz / 2 + 0.01;
    const js = odd ? [-6, 5] : [-5, 5];
    const row = [];
    for (let j = js[0]; j <= js[1]; j++) {
      const dz = (odd ? j + 0.5 : j) * F.pz;
      if (Math.abs(dz) > lim) continue;
      row.push(dz);
    }
    for (const dz of row) {
      // text lookup: z band index from the top (far side, -z) — 7 bands of one pitch centred on zc
      const band = Math.floor((dz + 3.5 * F.pz) / F.pz);
      let ink = false;
      const c = i - textStart;
      if (c >= 0 && c < cols.length && cols[c] && band >= 0 && band < 7) ink = cols[c][band];
      // banner border: outermost domino of each row, and first/last rows of the rectangle
      const edge = Math.abs(dz) >= Math.max(...row.map(Math.abs)) - 0.01;
      out.push({ x, z: F.zc + dz, row: i, ink, edge });
    }
  }
  return out;
})();

// ── Stage I: switch + bulb ──────────────────────────────────────────────────
const lastRowX = FIELD.x0 + (FIELD.rows - 1) * FIELD.px;
export const TAIL_DOMINOES = [lastRowX + 3.0, lastRowX + 6.0].map(x => ({ x, z: FIELD.zc }));
export const SWITCH = { x: lastRowX + 6.0 + 4.4, z: FIELD.zc, base: [3.2, 1.2, 4.2], leverL: 3.6, leverR: 0.28, angle0: -28 * D2R, angle1: 28 * D2R };
export const BULB = { x: 4, y: 44, z: 16, r: 3.2 };

// domino line positions (from LINE_PATH), each faces along the path tangent
export const LINE_DOMINOES = (() => {
  const P = LINE_PATH;
  const sc = LINE_START_SCALES;
  const ss = [0];
  for (let k = 0; k < sc.length; k++) {
    const hk = DOM.h * sc[k], tk = DOM.t * sc[k], tn = DOM.t * (sc[k + 1] ?? 1);
    ss.push(ss[k] + tk / 2 + 0.47 * hk + tn / 2);
  }
  const rest = P.length - ss[ss.length - 1];
  const n = Math.round(rest / 3.0), pitch = rest / n;
  for (let k = 1; k <= n; k++) ss.push(ss[sc.length] + k * pitch);
  return ss.map((s, k) => {
    const p = P.at(s), t = P.tangent(s);
    return { x: p.x, z: p.z, yaw: Math.atan2(t.x, t.z), s, scale: sc[k] ?? 1 };
  });
})();

// colour scheme for the line: a slowly shifting rainbow
export function lineColor(i, n) {
  const h = (i / n) * 0.85;
  return hsl(h, 0.62, 0.52);
}
function hsl(h, s, l) {
  const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
