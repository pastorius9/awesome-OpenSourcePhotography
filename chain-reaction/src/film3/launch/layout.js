// The launch of TEASPOON-1 (surface set, metres; screen time F, s). The rocket stands on its mount at the pad
// (see surface/pad.js), 1.17 km down the valley from the house. Ignition at T−3; the hold-down clamps let go at
// T−0 = TL.LIFTOFF; the climb is a closed-form function of F. Everything else in the launch — the flame, the steam
// and exhaust cloud, the lights — is derived from these.
import { LIFTOFF } from '../timeline.js';
import { PAD } from '../surface/pad.js';
import { smooth, clamp } from '../util.js';

export { PAD, LIFTOFF };
export const F_IGN = LIFTOFF - 3.0;          // engine start (T−3)
export const F_LIFT = LIFTOFF;               // clamps release (T−0)
export const F_ARM = LIFTOFF - 9.0;          // the tower's arm swings away

// ── the vehicle (rocket-local metres, y up from the bottom of the booster's skirt) ──
export const R = 3.0;                        // hull radius (6 m)
export const BOOSTER = { y0: 0, y1: 44.0 };
export const INTER = { y0: 44.0, y1: 47.6 }; // black interstage (booster)
export const SHIP = { y0: 47.6, yCyl: 61.4, y1: 73.0 };
export const ENG = (() => {
  // nine sea-level engines: one in the middle, eight round it; bells protrude below the skirt
  const out = [[0, 0]];
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; out.push([Math.cos(a) * 1.98, Math.sin(a) * 1.98]); }
  return { pos: out, rExit: 0.56, rThroat: 0.21, yExit: -1.35, yTop: 0.65 };
})();
export const SHIP_ENG = { pos: [0, 1, 2].map(k => { const a = k / 3 * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * 1.25, Math.sin(a) * 1.25]; }), rExit: 0.95, len: 2.6 };
// the four booster legs (folded flat against the skirt) and grid fins (folded on the interstage), by azimuth
export const LEGS = { az: [0, 1, 2, 3].map(k => k * Math.PI / 2 + Math.PI / 4), yHinge: 1.2, len: 10.6, deploy: 118 * Math.PI / 180 };
export const FINS = { az: [0, 1, 2, 3].map(k => k * Math.PI / 2), y: 45.8, w: 1.55, h: 1.25, d: 0.26 };
// the side the lettering faces (azimuth, radians from +x towards +z: the main cameras look at this side)
export const FACE = 2.27;

// ── the pad ──
export const MOUNT_H = 13.5;                 // top of the launch table above the pad (the skirt sits on it)
export const TABLE = { rIn: 4.3, rOut: 9.2, t: 2.6, legs: 6 };
export const TOWER = { az: 0.42, d: 21.0, w: 10.0, h: 96.0, armY: 60.5 };   // lattice tower beside the vehicle

// ── the climb (T+t): accelerating, a little more each second as the tanks empty ──
export function climb(F) {
  const t = F - F_LIFT;
  if (t <= 0) return 0;
  // the first half second the clamps let go and it barely moves
  return 0.5 * 4.6 * t * t + 0.35 * t * t * t / 6;
}
export function climbVel(F) { const t = F - F_LIFT; return t <= 0 ? 0 : 4.6 * t + 0.175 * t * t; }
// base of the booster in world metres
export function rocketBase(F) { return [PAD.x, PAD.y + MOUNT_H + climb(F), PAD.z]; }
// engine thrust (0 … 1): a ragged start-up from T−3, full from T−2.4
export function thrust(F) {
  if (F < F_IGN) return 0;
  const t = F - F_IGN;
  return clamp(smooth(0.0, 0.5, t) * (0.8 + 0.2 * smooth(0.25, 0.6, t)));
}
// frost on the tanks: loaded and frosted until lift-off, then shedding in the slipstream
export function frost(F) { return 1 - 0.85 * smooth(F_LIFT + 1.0, F_LIFT + 14.0, F); }
// the tower's arm: swung out to the ship until F_ARM, then away (radians)
export function armAngle(F) { return 1.25 * smooth(F_ARM, F_ARM + 4.0, F); }
