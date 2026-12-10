const D = await import('/home/user/awesome-OpenSourcePhotography/chain-reaction/src/film2/director.js');
const G = await import('/home/user/awesome-OpenSourcePhotography/chain-reaction/src/film2/space/globe.js');
const FLm = await import('/home/user/awesome-OpenSourcePhotography/chain-reaction/src/film2/space/flight.js');
const dir = D.makeDirector({});
const f3 = (a) => a.map(x => x.toFixed(4)).join(', ');
for (const F of (process.argv[2] || '57.5,60,66.2,67,68,69').split(',').map(Number)) {
  const fr = dir.frame(F);
  const c = fr.cam, len = Math.hypot(...c.pos);
  console.log(F, fr.shot, 'tau', fr.tau.toFixed(2), 'pos', f3(c.pos), '|pos|-R', (len - G.R).toFixed(4), 'target', f3(c.target), 'd', Math.hypot(c.pos[0]-c.target[0], c.pos[1]-c.target[1], c.pos[2]-c.target[2]).toExponential(3), 'up', c.up ? f3(c.up) : '-');
  if (fr.cubePath) { const s = fr.cubePath(F, fr.tau); console.log('   cube', f3(s.pos), 'cam-cube', Math.hypot(c.pos[0]-s.pos[0], c.pos[1]-s.pos[1], c.pos[2]-s.pos[2]).toExponential(3)); }
  else { const st = G.cubeOnGlobe(fr.tau); console.log('   cubeG', f3([st.pos.x, st.pos.y, st.pos.z]), 'slab', st.slab, 'hop', st.hop, 'u', st.u, 'alt', (st.pos.length() - G.R).toFixed(3)); }
}
