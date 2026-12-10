// CHAIN REACTION II — ONE SMALL PUSH: the director. Every shot maps film time F to a camera (position/target in its
// set's units, focal length in mm), a lens (focus distance in set units, f-stop), the shadow frustum, look
// overrides for the post-processing, and the set's own clock S. Shots carry extra fields for their set: static
// values are copied into the frame, functions listed in `dyn` are evaluated at F.
import * as THREE from 'three';
import * as TL from './timeline.js';
import * as L from '../film2/layout.js';
import { dist, lerp, lerp3, ease, easeIO, easeOut, smooth, follow, add3, sub3, norm3, shake, drift } from './util.js';
import { SHOTS_A } from './shots/home.js';
import { SHOTS_B } from './shots/bowling.js';
import { SHOTS_D } from './shots/diner.js';
import { SHOTS_C } from './shots/control.js';
import { SHOTS_L } from './shots/launch.js';
import { SHOTS_S } from './shots/space.js';
import { SHOTS_E } from './shots/ending.js';

const SHOTS = [...SHOTS_A, ...SHOTS_B, ...SHOTS_D, ...SHOTS_C, ...SHOTS_L, ...SHOTS_S, ...SHOTS_E];

export function makeDirector(sets) {
  const shots = SHOTS.filter(s => sets[s.set]);
  shots.sort((a, b) => a.f0 - b.f0);
  // grass centre, fixed for a whole shot (blades are laid out around it): given, or ahead of the camera at mid-shot
  for (const s of shots) {
    if (s.set !== 'surface') continue;
    if (s.grass) { s.grassC = s.grass; continue; }
    const Fm = (s.f0 + s.f1) / 2, c = s.cam(Fm, 0.5);
    const dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1;
    const ah = Math.min(2.5, Math.max(0.3, c.pos[1] * 0.8));
    s.grassC = [c.pos[0] + dx / l * ah, c.pos[2] + dz / l * ah];
  }
  for (const s of shots) {
    if (s.set !== 'surface' || s.trees === false) continue;
    if (s.treesAt) { s.treesC = s.treesAt; continue; }
    const Fm = (s.f0 + s.f1) / 2, c = s.cam(Fm, 0.5);
    const dx = c.target[0] - c.pos[0], dz = c.target[2] - c.pos[2], l = Math.hypot(dx, dz) || 1;
    const ah = Math.min(500, Math.max(50, c.pos[1] * 1.5));
    s.treesC = [Math.round((c.pos[0] + dx / l * ah) / 100) * 100, Math.round((c.pos[2] + dz / l * ah) / 100) * 100];
  }
  const RESERVED = new Set(['name', 'f0', 'f1', 'set', 'cam', 'lens', 'look', 'shadow', 'dyn', 'S', 'grass', 'grassC', 'treesAt']);
  function frame(F, shotName = null) {
    let shot = shotName ? shots.find(s => s.name === shotName) : null;
    if (!shot) shot = shots.find(s => F >= s.f0 && F < s.f1) || shots[shots.length - 1];
    const u = (F - shot.f0) / (shot.f1 - shot.f0);
    const S = shot.S ? shot.S(F, u) : TL.worldTime(F);
    const cam = shot.cam(F, u);
    const lens = shot.lens ? shot.lens(F, u, cam) : { focus: dist(cam.pos, cam.target), fstop: 8 };
    const fr = { shot: shot.name, set: shot.set, F, S, u, cam, lens,
      look: shot.look ? shot.look(F, u) : null, shadow: shot.shadow ? shot.shadow(F, u) : null, grass: shot.grassC };
    for (const k in shot) if (!RESERVED.has(k) && !(k in fr) && typeof shot[k] !== 'function') fr[k] = shot[k];
    if (shot.dyn) for (const k in shot.dyn) fr[k] = shot.dyn[k](F, u);
    return fr;
  }
  return { FPS: TL.FPS, DURATION: TL.DURATION, frames: Math.round(TL.DURATION * TL.FPS), shots, frame };
}
