const D = await import('../../src/film2/director.js');
const TL = await import('../../src/film2/timeline.js');
const dir = D.makeDirector({});
for (const s of dir.shots) {
  if (s.set !== 'surface' || s.interior) continue;
  for (const u of [0.1, 0.5, 0.9]) {
    const F = s.f0 + (s.f1 - s.f0) * u, fr = dir.frame(F);
    const st = TL.cubeOnLine(fr.tau, null);
    const i = st.slab ?? st.i;
    const d = i != null ? TL.LINE.D[i] : null;
    const r = d ? 0.022 * d.h : 0, lz = d ? Math.min(d.t / 2, 0.35) : 0;
    const fl = d && r > lz ? r - Math.sqrt(Math.max(0, r * r - (r - lz) * (r - lz))) : 0;
    console.log(s.name.padEnd(10), F.toFixed(2), 'tau', fr.tau.toFixed(1), 'phase', st.phase, 'slab', i, d ? 'h ' + d.h.toFixed(1) + ' bevel ' + r.toFixed(2) + ' float ' + fl.toFixed(3) : '');
  }
}
