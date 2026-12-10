// Try camera set-ups on film frames without touching the shot list (look development).
//   PAGE=film2.html node tools/camtest.mjs <outDir> <W> <H> <spec.json>
//   spec: [{ name, frame, cam: { pos, target, focal, up?, roll? }, lens?: { focus, fstop }, treesC?, extra?: {…shot fields} }]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , outDir = 'out/camtest', W = '960', H = '402', specFile] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const port = 8240 + Math.floor(Math.random() * 50);
const srv = await startServer(port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver')) console.log('console:', m.type(), m.text().slice(0, 400)); });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto(`http://localhost:${port}/${process.env.PAGE || 'film2.html'}?w=${W}&h=${H}`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const st = await page.evaluate(() => window.__status);
if (st !== 'ready') { console.log(st); await browser.close(); srv.close(); process.exit(1); }
for (const c of spec) {
  const t0 = Date.now();
  const r = await page.evaluate((c) => {
    const d = window.app.director, F = c.frame / d.FPS;
    const s = d.shots.find(x => F >= x.f0 && F < x.f1) || d.shots[d.shots.length - 1];
    const keep = { cam: s.cam, lens: s.lens, treesC: s.treesC };
    if (c.tau !== undefined) window.__tau = c.tau;
    if (c.pre) new Function('app', c.pre)(window.app);
    const saved = {};
    if (c.cam) s.cam = () => JSON.parse(JSON.stringify(c.cam));
    if (c.lens) s.lens = () => c.lens;
    if (c.treesC) s.treesC = c.treesC;
    for (const k in (c.extra || {})) { saved[k] = s[k]; s[k] = c.extra[k]; }
    const r = window.app.renderFrame(c.frame, true); window.app.renderer.getContext().finish();
    Object.assign(s, keep, saved);
    return { shot: r.shot, n: r.n };
  }, c);
  await page.screenshot({ path: `${outDir}/${c.name}.png` });
  console.log(c.name, r.shot, 'n=' + r.n, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
await browser.close(); srv.close();
