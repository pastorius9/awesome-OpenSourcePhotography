// Render selected film frames to PNG (previews, look checks).
//   node tools/frames.mjs <outDir> <W> <H> <frames>
//   frames: "shots" (three frames per shot), "a-b:step", or "i,j,k"
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , outDir = "out/preview", W = "960", H = "402", sel = "shots", extra = ""] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const port = 8130 + Math.floor(Math.random() * 50);
const srv = await startServer(port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver')) console.log('console:', m.type(), m.text().slice(0, 400)); });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto(`http://localhost:${port}/${process.env.PAGE || 'index.html'}?w=${W}&h=${H}&${extra}`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const st = await page.evaluate(() => window.__status);
if (st !== 'ready') { console.log(st); await browser.close(); srv.close(); process.exit(1); }
const info = await page.evaluate(() => { const d = window.app.director; return { frames: d.frames, FPS: d.FPS, DURATION: d.DURATION, shots: d.shots.map(s => ({ name: s.name, f0: s.f0, f1: s.f1 })) }; });
console.log(`film: ${info.frames} frames, ${info.DURATION.toFixed(2)} s`);
let list = [];
if (sel === 'shots') {
  for (const s of info.shots) for (const u of [0.08, 0.5, 0.92]) list.push(Math.min(info.frames - 1, Math.round((s.f0 + (Math.min(s.f1, info.DURATION) - s.f0) * u) * info.FPS)));
} else if (sel.includes('-')) {
  const [ab, step = '1'] = sel.split(':'); const [a, b] = ab.split('-').map(Number);
  for (let i = a; i <= b; i += +step) list.push(i);
} else list = sel.split(',').map(Number);
const manifest = [];
for (const i of list) {
  const t0 = Date.now();
  const r = await page.evaluate((i) => { const r = window.app.renderFrame(i, true); window.app.renderer.getContext().finish(); return r; }, i);
  const name = `f${String(i).padStart(5, '0')}.png`;
  await page.screenshot({ path: `${outDir}/${name}` });
  manifest.push({ i, name, ...r });
  console.log(i, r.shot, 'S=' + r.S.toFixed(3), ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
fs.writeFileSync(`${outDir}/manifest.json`, JSON.stringify({ info, frames: manifest }, null, 1));
await browser.close(); srv.close();
