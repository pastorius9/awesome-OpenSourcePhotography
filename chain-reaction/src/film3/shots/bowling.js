// Shots in the bowling alley (bowling set, metres; the alley's own clock S = alleyTime(F), slow motion at the strike).
// Out of the dark of the putting cup into the dark mouth of a ball return: a red bowling ball rolls out, CLUNK, it
// rockets along the bent chrome track, takes off, lands on lane 7 with a THUD, hooks down the glossy lane — strike,
// in slow motion — and the 4-pin, struck last, rocks on its base… and goes over.
import * as B from '../bowling/layout.js';
import { ballPose, pinPose } from '../bowling/state.js';
import { clamp, dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from '../util.js';

const S = (F) => B.alleyTime(F);
const ballAt = (F) => ballPose(S(F)).pos.slice();
const T = B.BALLPATH.T, TB = T.bake;
const sc = (s) => B.screenOfAlley(s);           // screen time of alley time s
const MOUTH = [B.RETURN.x, B.RETURN.exitY, B.RETURN.mouthZ];
const HEAD = [0, 0.17, B.LANE.head];
// the 4-pin's middle (17 cm up its axis), from the bake
const pin4At = (F) => { const p = pinPose(3, S(F)); const ax = [2 * (p.quat.x * p.quat.y - p.quat.w * p.quat.z), 1 - 2 * (p.quat.x * p.quat.x + p.quat.z * p.quat.z), 2 * (p.quat.y * p.quat.z + p.quat.w * p.quat.x)]; return [p.pos[0] + ax[0] * 0.17, p.pos[1] + ax[1] * 0.17, p.pos[2] + ax[2] * 0.17]; };
const EV = { clunk: sc(T.clunk), off: sc(T.trackEnd), land: sc(T.land), impact: sc(TB + 0.30), pin4: sc(TB + 0.375) };
export const BOWL_EV = EV;

export const SHOTS_B = [
  // the ball return's dark mouth (the match on the dark of the cup), the ball rolls out towards us onto the rails; CLUNK
  { name: 'hood', f0: 20.6, f1: 21.8, set: 'bowling', S,
    cam: (F, u) => {
      const k = smooth(20.9, 21.6, F);
      const pos = lerp3([1.28, 0.53, 2.86], [1.42, 0.60, 2.42], k);
      const b = ballAt(F), tgt = lerp3(MOUTH, lerp3(MOUTH, [b[0], b[1] - 0.03, b[2]], 0.6), smooth(20.95, 21.5, F));
      return { pos: add3(pos, shake(F, EV.clunk, 0.004, 9)), target: tgt, focal: lerp(85, 58, k) };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, lerp3(MOUTH, ballAt(F), smooth(20.9, 21.3, F))), fstop: 2.8 }) },
  // from the lane, looking back: it shoots along the track, off the bent end, lands in front of us — THUD — rolls past
  { name: 'track', f0: 21.8, f1: 22.88, set: 'bowling', S, nMax: 11,
    cam: (F, u) => {
      const b = ballAt(F);
      const base = [0.44, 0.20, -4.25];
      const tgt = lerp3([0.50, 0.42, 1.6], [b[0], b[1] + 0.02, b[2]], smooth(21.9, 22.75, F) * 0.8);
      return { pos: add3(base, shake(F, EV.land, 0.006, 8)), target: tgt, focal: lerp(64, 34, smooth(22.15, 22.85, F)) };
    },
    lens: (F, u, c) => ({ focus: Math.max(0.6, dist(c.pos, ballAt(F))), fstop: 4 }) },
  // racing along behind the ball down the glossy lane, the lit pins and the mural ahead
  { name: 'chase', f0: 22.88, f1: 24.95, set: 'bowling', S, nMax: 9,
    cam: (F, u) => {
      const b = ballAt(F);
      const lagZ = lerp(1.35, 1.0, smooth(22.88, 23.6, F));
      const z = lerp(b[2] + lagZ, -13.8, smooth(24.0, 24.95, F) * 0.75);
      const pos = [b[0] + 0.30 * (1 - 0.4 * u), 0.17 + 0.05 * u, Math.max(z, b[2] + 0.9)];
      return { pos, target: [lerp(b[0], 0.0, 0.4), 0.13, b[2] - 3.0], focal: 38 };
    },
    lens: (F, u, c) => ({ focus: dist(c.pos, ballAt(F)), fstop: 4 }) },
  // the strike, in slow motion: low and to the right of the pocket, the ball rolls in from beside us
  { name: 'strike', f0: 24.95, f1: 26.95, set: 'bowling', S, nMax: 7,
    cam: (F, u) => ({ pos: add3([0.60, 0.115, -16.95], shake(F, EV.impact, 0.002, 4)), target: [0.10, 0.20, -18.70], focal: 46 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, HEAD), fstop: 4 }) },
  // the 4-pin, last up, rocking on its base… and over it goes
  { name: 'pin4', f0: 26.95, f1: 28.78, set: 'bowling', S, nMax: 7,
    cam: (F, u) => ({ pos: lerp3([0.12, 0.15, -18.28], [0.06, 0.14, -18.40], easeIO(u)),
      target: lerp3(add3(follow(pin4At, F, 0.25), [0.04, 0.0, 0.0]), [-0.44, 0.15, -19.05], smooth(sc(TB + 0.78), sc(TB + 0.98), F)), focal: lerp(48, 56, easeIO(u)) }),
    lens: (F, u, c) => ({ focus: dist(c.pos, lerp3(pin4At(F), [-0.47, 0.15, -19.06], smooth(sc(TB + 0.8), sc(TB + 0.95), F))), fstop: 3.2 }) },
  // the scoring screen over the empty lane, after a beat: STRIKE! (for nobody)
  { name: 'score', f0: 28.78, f1: B.B_END, set: 'bowling', S,
    cam: (F, u) => ({ pos: lerp3([0.56, 1.84, 2.52], [0.53, 1.86, 2.36], easeIO(u)), target: [0.30, 2.42, -1.2], focal: 27 }),
    lens: (F, u, c) => ({ focus: dist(c.pos, [0.355, 2.45, 0.9]), fstop: 4 }) },
];
