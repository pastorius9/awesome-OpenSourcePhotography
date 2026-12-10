// find a landing spot: flat ground on the line of sight from a camera 1.7 m behind (towards +z)
const M = await import('../../src/film2/space/moonsite.js');
const h = (x, z) => M.siteHeight(x, z);
const best = [];
for (let x0 = -12; x0 <= 12; x0 += 0.25) for (let z0 = -12; z0 <= 12; z0 += 0.25) {
  // ground along the sight line from z0+1.9 (camera) to z0-0.3 (beyond the cube), and across ±0.15 m around the cube
  const hc = h(x0, z0);
  let dev = 0;
  for (let s = -0.3; s <= 1.9; s += 0.05) { const g = h(x0, z0 + s) - hc; const allowed = s > 0.25 ? 0.03 * (s - 0.25) / 1.65 : 0.004; dev = Math.max(dev, g - allowed); }
  let rough = 0;
  for (let a = 0; a < 6.28; a += 0.5) rough = Math.max(rough, Math.abs(h(x0 + 0.12 * Math.cos(a), z0 + 0.12 * Math.sin(a)) - hc));
  // far horizon interest: a crater rim behind the spot (towards −z) rising above the line of sight
  let rise = -1;
  for (let s = 2; s <= 40; s += 1) rise = Math.max(rise, (h(x0, z0 - s) - hc) / s);
  best.push({ x0, z0, dev, rough, rise, score: Math.max(dev, 0) * 10 + rough * 5 - Math.min(rise, 0.02) });
}
best.sort((a, b) => a.score - b.score);
console.log(best.slice(0, 8).map(b => JSON.stringify({ x0: b.x0, z0: b.z0, dev: b.dev.toFixed(4), rough: b.rough.toFixed(4), rise: b.rise.toFixed(4) })).join('\n'));
