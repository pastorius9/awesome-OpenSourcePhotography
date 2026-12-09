// All sets of the film. Each set: { scene, root, units (metres per unit), minNear, far, pose, light, look, probes, shadowInfo }
import { buildSurface } from './surface.js';
export async function buildSets(ctx) {
  const surface = await buildSurface(ctx);
  return { surface };
}
