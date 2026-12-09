// Export everything the sound designer needs, in film time: the camera (listener) path, the slow-motion
// speed, lighting cues, physics events and the paths of the sounding objects.
//   node tools/audio_cues.mjs [out=out/audio/cues.json]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const out = process.argv[2] || 'out/audio/cues.json';
fs.mkdirSync(path.dirname(out), { recursive: true });
const port = 8190 + Math.floor(Math.random() * 9);
const srv = await startServer(port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 480, height: 201 } });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto(`http://localhost:${port}/index.html?w=480&h=201`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const data = await page.evaluate(() => {
  const a = window.app, d = a.director, bake = a.bake;
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const V3 = a.camera.position.constructor;
  const cam = new a.camera.constructor(35, 1920 / 804, 1, 4000);
  const FPSA = 120;
  const N = Math.ceil(d.DURATION * FPSA) + 1;
  const shotNames = d.shots.map(s => s.name);
  const camRows = [];
  for (let k = 0; k < N; k++) {
    const F = k / FPSA; const fr = d.frame(F);
    cam.position.set(...fr.cam.pos); cam.up.set(0, 1, 0); cam.lookAt(new V3(...fr.cam.target)); cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements; // columns: right, up, back
    const speed = F <= d.INTRO ? 0 : d.speedAt(fr.S);
    camRows.push([F, fr.S, speed, shotNames.indexOf(fr.shot), ...fr.cam.pos, e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10], fr.dof.focus, 1.2 / fr.cam.focal, fr.bulb, fr.dusk, fr.fade].map(r4));
  }
  const names = ['marble', 'steel', 'newton1', 'newton2', 'newton3', 'newton4', 'newton5', 'pulley', 'gear0', 'bucket', 'gate', 'lever', 'pendulum', 'book0', 'growth7'];
  const tmp = new Float32Array(7), HZ = 240, tracks = {};
  for (const nm of names) {
    const tr = bake.get(nm); if (!tr) continue;
    const rows = [];
    for (let k = 0; k * (1 / HZ) <= bake.duration; k++) { bake.sample(tr, k / HZ, tmp); rows.push(Array.from(tmp, r4)); }
    tracks[nm] = rows;
  }
  const meta = {};
  for (const [nm, tr] of bake.tracks) meta[nm] = { kind: tr.kind, meta: tr.meta || {} };
  return { FPSA, HZ, intro: d.INTRO, duration: d.DURATION, frames: d.frames, FPS: d.FPS, shots: shotNames, marks: bake.marks,
    cam: camRows, tracks, meta, events: bake.events, rolls: bake.rolls };
});
fs.writeFileSync(out, JSON.stringify(data));
console.log('wrote', out, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB', 'events', data.events.length, 'cam', data.cam.length);
await browser.close(); srv.close();
