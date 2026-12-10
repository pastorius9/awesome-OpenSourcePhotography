// Render still frames for look development: node tools/shot.mjs shots.json outdir
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , specFile, outDir = '.', W = '1920', H = '804'] = process.argv;
const shots = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const srv = await startServer(8124);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.type(), m.text().slice(0, 400)); });
page.on('pageerror', e => console.log('pageerror:', e.message));
const t0 = Date.now();
await page.goto(`http://localhost:8124/index.html?w=${W}&h=${H}`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const st = await page.evaluate(() => window.__status);
console.log('init', st, ((Date.now() - t0) / 1000).toFixed(1) + 's');
if (st !== 'ready') { await browser.close(); srv.close(); process.exit(1); }
for (const s of shots) {
  const t1 = Date.now();
  await page.evaluate((s) => {
    const a = window.app;
    a.setTime(s.t ?? 0);
    if (s.sun) a.aimSun(new a.scene.position.constructor(...s.sun.c), s.sun.r);
    a.setCamera(s.cam);
    Object.assign(a.post.params, s.post || {});
    if (s.bulb !== undefined) { a.bulbLight.intensity = s.bulb; }
    a.renderToScreen();
    a.renderer.getContext().finish();
  }, s);
  await page.screenshot({ path: `${outDir}/${s.name}.png` });
  console.log(s.name, ((Date.now() - t1) / 1000).toFixed(1) + 's');
}
await browser.close(); srv.close();
