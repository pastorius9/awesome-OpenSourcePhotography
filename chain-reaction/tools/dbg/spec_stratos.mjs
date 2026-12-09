const D = await import('../../src/film2/director.js');
const G = await import('../../src/film2/space/globe.js');
const dir = D.makeDirector({});
const out = [];
for (const fi of [1380, 1440]) {
  const F = fi / 24, fr = dir.frame(F), c = fr.cam;
  const st = G.cubeOnGlobe(fr.tau), cp = [st.pos.x, st.pos.y, st.pos.z], up = st.pos.clone().normalize();
  out.push({ name: `s${fi}_noatmo`, frame: fi, pre: 'globalThis.__noAtmo = true' });
  out.push({ name: `s${fi}_atmo`, frame: fi, pre: 'globalThis.__noAtmo = false' });
  // god views: 3 km and 60 km above the cube, offset sideways
  const ac = [1, 0, 0];
  out.push({ name: `s${fi}_god3`, frame: fi, pre: 'globalThis.__noAtmo = false', cam: { pos: [cp[0] + up.x * 3 + 4, cp[1] + up.y * 3, cp[2] + up.z * 3 - 3], target: cp, focal: 24, up: [up.x, up.y, up.z] }, lens: { focus: 6, fstop: 8 } });
  out.push({ name: `s${fi}_god60`, frame: fi, pre: 'globalThis.__noAtmo = false', cam: { pos: [cp[0] + up.x * 40 + 60, cp[1] + up.y * 40, cp[2] + up.z * 40 - 60], target: cp, focal: 24, up: [up.x, up.y, up.z] }, lens: { focus: 90, fstop: 8 } });
}
console.log(JSON.stringify(out));
