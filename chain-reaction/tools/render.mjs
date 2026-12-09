// Final render: every film frame to PNG, resumable, splittable across workers.
//   node tools/render.mjs <outDir> [W=1920] [H=804] [workers=1] [index=0] [from=0] [to=end] [extra query]
// Worker `index` of `workers` renders the frames i with i % workers == index (interleaved, so every worker
// gets a share of the heavy motion-blurred shots). Frames whose PNG already exists are skipped.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , outDir = 'out/frames', W = '1920', H = '804', workers = '1', index = '0', from = '0', to = '', extra = ''] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const port = 8200 + (+index) * 7 + Math.floor(Math.random() * 6);
const srv = await startServer(port);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver')) console.log('console:', m.type(), m.text().slice(0, 400)); });
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.goto(`http://localhost:${port}/${process.env.PAGE || 'index.html'}?w=${W}&h=${H}&${extra}`);
await page.waitForFunction(() => window.__status === 'ready' || String(window.__status).startsWith('error'), null, { timeout: 900000, polling: 500 });
const st = await page.evaluate(() => window.__status);
if (st !== 'ready') { console.log(st); await browser.close(); srv.close(); process.exit(1); }
const total = await page.evaluate(() => window.app.director.frames);
const end = to ? Math.min(total, +to) : total;
const log = fs.createWriteStream(`${outDir}/log-${index}.jsonl`, { flags: 'a' });
let done = 0;
const t00 = Date.now();
for (let i = +from; i < end; i++) {
  if (i % +workers !== +index) continue;
  const name = `${outDir}/f${String(i).padStart(5, '0')}.png`;
  if (fs.existsSync(name)) continue;
  const t0 = Date.now();
  const r = await page.evaluate((i) => { const r = window.app.renderFrame(i, true); window.app.renderer.getContext().finish(); return r; }, i);
  for (let k = 0; ; k++) {
    try { await page.screenshot({ path: name + '.tmp.png', timeout: 240000 }); break; }
    catch (e) { if (k >= 3) throw e; console.log('screenshot retry', i, e.message.slice(0, 80)); }
  }
  fs.renameSync(name + '.tmp.png', name);
  done++;
  const sec = (Date.now() - t0) / 1000;
  log.write(JSON.stringify({ i, shot: r.shot, S: +r.S.toFixed(3), n: r.n, sec }) + '\n');
  console.log(i, r.shot, 'n=' + r.n, sec.toFixed(1) + 's', 'avg', ((Date.now() - t00) / 1000 / done).toFixed(2) + 's');
}
log.end();
await browser.close(); srv.close();
