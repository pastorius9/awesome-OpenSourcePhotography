// Debug probe: render a frame, then run a JS snippet (file) in the page with `app` in scope and print its result.
//   PAGE=film2.html node tools/probe.mjs <frame> <script.js> [W H]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , fr = '600', scriptFile, W = '960', H = '402', extra = ''] = process.argv;
const port = 8180 + Math.floor(Math.random() * 50);
const srv = await startServer(port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { if (!m.text().includes('GL Driver')) console.log('console:', m.type(), m.text().slice(0, 600)); });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto(`http://localhost:${port}/${process.env.PAGE || 'film2.html'}?w=${W}&h=${H}&${extra}`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const st = await page.evaluate(() => window.__status);
if (st !== 'ready') { console.log(st); await browser.close(); srv.close(); process.exit(1); }
await page.evaluate((i) => { window.__r = window.app.renderFrame(i, true); window.app.renderer.getContext().finish(); }, +fr);
const code = fs.readFileSync(scriptFile, 'utf8');
const out = await page.evaluate(`(async () => { const app = window.app; ${code} })()`);
console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1));
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await browser.close(); srv.close();
