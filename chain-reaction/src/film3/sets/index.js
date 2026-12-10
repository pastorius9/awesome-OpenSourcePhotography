// The third film's sets, each a scene in its own units. ?sets=a,b builds only those (look development).
import { buildSurface } from './surface.js';
import { buildBowling } from './bowling.js';
import { buildDiner } from './diner.js';
import { buildSpace } from './space.js';

const BUILDERS = { surface: buildSurface, bowling: buildBowling, diner: buildDiner, space: buildSpace };
export async function buildSets(ctx) {
  const only = ctx.qs?.get('sets')?.split(',');
  const sets = {};
  for (const [k, f] of Object.entries(BUILDERS)) if (!only || only.includes(k)) sets[k] = await f(ctx);
  return sets;
}
