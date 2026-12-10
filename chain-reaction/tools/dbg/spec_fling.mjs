// candidate cameras for the fling: in the frame of D41's top (frozen after the fling)
const THREE = await import('three');
const G = await import('../../src/film2/space/globe.js');
const FLm = await import('../../src/film2/space/flight.js');
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const v3 = (v) => [v.x, v.y, v.z];
function topFrame(tau) {
  const t = Math.min(tau, FLm.FL.tauF), a = G.globeAngles(t)[41], f = G.GLOBE.fr[41];
  const up = f.up.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.fw, Math.sin(a));
  const fw = f.fw.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.up, -Math.sin(a));
  return { up: v3(up), fw: v3(fw), ac: v3(f.ac) };
}
const out = [];
const km = 0.001;
// [name, tau, side, back, h (m), look: [fw, up, ac] direction components, focal]
const C = JSON.parse(process.argv[2]);
for (const [name, tau, side, back, h, look, focal] of C) {
  const c = v3(FLm.cubeLast(tau).pos), fr = topFrame(tau);
  const pos = add(add(add(c, fr.ac, side * km), fr.fw, -back * km), fr.up, h * km);
  const d = add(add(add([0, 0, 0], fr.fw, look[0]), fr.up, look[1]), fr.ac, look[2]);
  out.push({ name, frame: 1600, pre: `window.app.director.shots.find(s => s.name === 'fling').tau = () => ${tau};`, cam: { pos, target: add(pos, d, 0.5 * km), focal, up: fr.up }, lens: { focus: Math.hypot(side, back, h) * km, fstop: 16 } });
}
console.log(JSON.stringify(out));
