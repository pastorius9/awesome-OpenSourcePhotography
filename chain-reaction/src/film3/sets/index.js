// The third film's sets, each a scene in its own units.
import { buildSurface } from './surface.js';

export async function buildSets(ctx) {
  const sets = {};
  sets.surface = await buildSurface(ctx);
  return sets;
}
