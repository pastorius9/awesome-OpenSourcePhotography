const D = await import('../../src/film2/director.js');
const G = await import('../../src/film2/space/globe.js');
const THREE = await import('three');
const dir = D.makeDirector({});
const out = [];
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
function frameAt(tau) {
  const st = G.cubeOnGlobe(tau); const i = st.slab;
  const A = G.GLOBE.fr[st.hop ? i - 1 : i], B = G.GLOBE.fr[i], u = st.hop ? st.u : 1;
  const fw = A.fw.clone().lerp(B.fw, u).normalize(), up = st.pos.clone().normalize();
  fw.addScaledVector(up, -fw.dot(up)).normalize();
  const ac = new THREE.Vector3().crossVectors(up, fw);
  return { c: [st.pos.x, st.pos.y, st.pos.z], fw: [fw.x, fw.y, fw.z], up: [up.x, up.y, up.z], ac: [ac.x, ac.y, ac.z], st };
}
// candidates: [name, tau, side, back, h, yawDeg (towards +ac), pitchDeg, focal]
const C = [
  ['A_fw', 205, -0.10, 0.30, 0.05, 0, 14, 14],
  ['B_ne', 205, -0.15, 0.25, 0.04, 35, 12, 14],
  ['C_se', 205, 0.15, 0.25, 0.04, -35, 12, 14],
  ['D_n', 205, -0.25, 0.05, 0.05, 80, 8, 16],
  ['E_back', 205, 0.12, -0.35, 0.06, 180, 4, 16],
  ['F_fw24', 205, -0.08, 0.22, 0.035, 10, 22, 20],
  ['G_tip', 213.5, -0.15, 0.25, 0.04, 25, 12, 14],
  ['H_tip', 215.5, -0.15, 0.25, 0.04, 25, 12, 14],
];
for (const [name, tau, side, back, h, yaw, pitch, focal] of C) {
  const f = frameAt(tau);
  const km = 0.001;
  const pos = add(add(add(f.c, f.ac, side * km), f.fw, -back * km), f.up, h * km);
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  let d = add(add([0, 0, 0], f.fw, Math.cos(y) * Math.cos(p)), f.ac, Math.sin(y) * Math.cos(p)); d = add(d, f.up, Math.sin(p));
  const target = add(pos, d, 0.5 * km);
  out.push({ name, frame: 1400, tau, pre: `globalThis.__noAtmo = false; window.app.director.shots.find(s => s.name === 'stratos').tau = () => ${tau};`, cam: { pos, target, focal, up: f.up }, lens: { focus: Math.hypot(back, side, h) * km, fstop: 16 } });
  console.error(name, 'slab', f.st.slab, 'hop', f.st.hop, 'u', f.st.u.toFixed(2), 'alt', (Math.hypot(...f.c) - G.R).toFixed(2));
}
console.log(JSON.stringify(out));
