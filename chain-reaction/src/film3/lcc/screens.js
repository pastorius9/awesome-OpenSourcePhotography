// What the launch control centre's screens show (canvas drawings): the consoles' displays as one atlas of
// panels, drawn twice — holding at T−5, and after the button: AUTO SEQUENCE START — and the two big wall
// displays (the pad camera, the GO/NO-GO board). Station names, telemetry, a trajectory to the Moon.
import * as THREE from 'three';

export const ATLAS = { cols: 8, rows: 4, w: 512, h: 320 };
const STATIONS = ['LAUNCH DIRECTOR', 'PROPULSION', 'TELEMETRY', 'GUIDANCE', 'WEATHER', 'RANGE SAFETY', 'PAD CAMERA', 'ELECTRICAL',
  'GROUND SYSTEMS', 'FLIGHT DYNAMICS', 'COMMS', 'RECOVERY', 'STAGE 2', 'BOOSTER', 'LANDING', 'PAYLOAD'];
const HDR = '"Inter", "DejaVu Sans", sans-serif', MONO = '"JetBrains Mono", "DejaVu Sans Mono", monospace';

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

function texFrom(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// a rocket on its pad at dawn, small (for the pad camera and the guidance panel)
function drawRocket(g, x, y, h, lit = '#d9dde3') {
  const w = h * 0.085;
  g.save(); g.translate(x, y);
  // the tower
  g.fillStyle = '#1c2330'; g.fillRect(-w * 2.6, -h * 1.08, w * 0.9, h * 1.08);
  g.strokeStyle = '#2b3546'; g.lineWidth = Math.max(1, w * 0.12);
  for (let k = 0; k < 14; k++) { const yy = -h * 1.08 * k / 14; g.beginPath(); g.moveTo(-w * 2.6, yy); g.lineTo(-w * 1.7, yy - h * 0.077); g.stroke(); }
  // booster and ship (stainless), the fins and the flaps
  const grad = g.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, '#6e7682'); grad.addColorStop(0.45, lit); grad.addColorStop(0.7, '#aab1bb'); grad.addColorStop(1, '#4d545e');
  g.fillStyle = grad;
  g.fillRect(-w / 2, -h * 0.62, w, h * 0.62);
  g.fillRect(-w / 2, -h * 0.98, w, h * 0.36);
  g.beginPath(); g.moveTo(-w / 2, -h * 0.98); g.quadraticCurveTo(0, -h * 1.12, w / 2, -h * 0.98); g.fill();
  g.fillStyle = '#3a404a';
  g.fillRect(-w * 0.52, -h * 0.625, w * 1.04, h * 0.008);
  g.fillRect(-w * 0.85, -h * 0.94, w * 0.35, h * 0.06); g.fillRect(w * 0.5, -h * 0.94, w * 0.35, h * 0.06);
  g.fillRect(-w * 0.8, -h * 0.68, w * 0.3, h * 0.05); g.fillRect(w * 0.5, -h * 0.68, w * 0.3, h * 0.05);
  // the mount
  g.fillStyle = '#20262f'; g.fillRect(-w * 1.6, -h * 0.02, w * 3.2, h * 0.05);
  g.restore();
}

function header(g, W, name, go, k) {
  g.fillStyle = '#0d1828'; g.fillRect(0, 0, W, 34);
  g.fillStyle = '#7fa3c8'; g.font = `600 17px ${HDR}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(name, 12, 18);
  // the status pill
  const txt = go ? 'AUTO SEQ' : 'HOLD', pw = go ? 104 : 70;
  g.fillStyle = go ? '#1f7a3a' : '#8a5a06'; g.fillRect(W - pw - 10, 7, pw, 22);
  g.fillStyle = go ? '#b9ffcc' : '#ffd58a'; g.font = `700 14px ${MONO}`; g.textAlign = 'center';
  g.fillText(txt, W - pw / 2 - 10, 19);
  g.textAlign = 'left';
  g.fillStyle = '#3c5a7a'; g.font = `11px ${MONO}`; g.fillText(`TSP-1  ${String(k).padStart(2, '0')}`, W - pw - 90, 19);
}

function panel(g, W, H, kind, k, go) {
  const r = rng(1000 + k * 77);
  g.fillStyle = '#05080f'; g.fillRect(0, 0, W, H);
  // a faint grid
  g.strokeStyle = 'rgba(60,90,130,0.13)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x + 0.5, 34); g.lineTo(x + 0.5, H); g.stroke(); }
  for (let y = 34; y < H; y += 32) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  header(g, W, STATIONS[kind % STATIONS.length], go, k);
  g.textBaseline = 'alphabetic';
  const mono = (s, x, y, col = '#9fc6ea', size = 15, wgt = 400) => { g.fillStyle = col; g.font = `${wgt} ${size}px ${MONO}`; g.fillText(s, x, y); };
  const plot = (x0, y0, w, h, col, seed, amp = 0.35, n = 120) => {
    const q = rng(seed); g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    let v = 0.5;
    for (let i = 0; i <= n; i++) { v += (q() - 0.5) * amp * 0.25; v = Math.min(0.95, Math.max(0.05, v * 0.97 + 0.5 * 0.03)); const x = x0 + w * i / n, y = y0 + h * (1 - v); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  };
  const goList = (x, y, items) => items.forEach((s, i) => { mono(s.padEnd(13, '.'), x, y + i * 25, '#7f9bb8', 15); mono('GO', x + 150, y + i * 25, '#53e07c', 15, 700); });
  switch (kind % 8) {
    case 0: {  // the launch director: the clock, the poll
      mono(go ? 'T-00:00:04' : 'T-00:00:05', 20, 92, go ? '#c9ffd7' : '#ffcf7a', 44, 700);
      if (go) { g.fillStyle = '#1b6b35'; g.fillRect(20, 108, W - 40, 36); mono('AUTO SEQUENCE START', 34, 134, '#d9ffe4', 22, 700); }
      else { g.fillStyle = '#6b4605'; g.fillRect(20, 108, 240, 36); mono('HOLDING  T-5', 34, 134, '#ffe2a8', 22, 700); }
      goList(24, 180, ['RANGE', 'WEATHER', 'VEHICLE', 'PAD', 'FTS']);
      break;
    }
    case 1: {  // propulsion: the tanks
      const tanks = [['LOX  B', 1.0], ['FUEL B', 1.0], ['LOX  S', 1.0], ['FUEL S', 0.99]];
      tanks.forEach(([n, f], i) => {
        const x = 26 + i * 120; g.strokeStyle = '#4c6f94'; g.lineWidth = 2; g.strokeRect(x, 60, 70, 180);
        g.fillStyle = i % 2 ? '#c07a2a' : '#3f8fd6'; g.fillRect(x + 4, 64 + 172 * (1 - f), 62, 172 * f);
        mono(n, x - 2, 268, '#8fb3d6', 14); mono((f * 100).toFixed(0) + '%', x + 8, 292, '#e6f2ff', 18, 700);
      });
      break;
    }
    case 2: {  // telemetry
      plot(16, 50, W - 32, 80, '#4fd1ff', k * 3 + 1); plot(16, 140, W - 32, 80, '#ffb14f', k * 3 + 2); plot(16, 228, W - 32, 70, '#86ff9b', k * 3 + 3);
      mono('CH ' + (12 + k), 20, 70, '#4fd1ff', 13); mono('CH ' + (31 + k), 20, 160, '#ffb14f', 13); mono('CH ' + (47 + k), 20, 248, '#86ff9b', 13);
      break;
    }
    case 3: {  // guidance: Earth, the Moon, the way there
      g.fillStyle = '#1d4f8f'; g.beginPath(); g.arc(90, 200, 46, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b8bcc2'; g.beginPath(); g.arc(W - 70, 90, 18, 0, Math.PI * 2); g.fill();
      g.setLineDash([6, 6]); g.strokeStyle = '#7fd3ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(120, 170); g.bezierCurveTo(220, 40, 360, 220, W - 86, 96); g.stroke(); g.setLineDash([]);
      mono('TLI  +02:41:07', 24, 290, '#9fc6ea', 15); mono('LANDING SITE  MARE TRANQ.', 190, 290, '#9fc6ea', 13);
      break;
    }
    case 4: {  // weather
      goList(24, 74, ['WIND 4 KT', 'CEILING', 'LIGHTNING', 'UPPER WINDS', 'SOLAR']);
      plot(260, 60, 230, 120, '#ffd36a', k + 9, 0.2);
      mono('CLEAR  ·  9°C', 268, 220, '#e6f2ff', 18, 700);
      break;
    }
    case 5: {  // range safety: the valley map
      g.strokeStyle = '#2c4f74'; g.lineWidth = 2;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(10, 60 + i * 44); g.bezierCurveTo(150, 40 + i * 50, 300, 90 + i * 40, W - 10, 50 + i * 48); g.stroke(); }
      g.strokeStyle = '#ff6a5a'; g.setLineDash([5, 5]); g.beginPath(); g.arc(300, 170, 70, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(300, 170, 5, 0, Math.PI * 2); g.fill();
      mono('PAD 1', 312, 166, '#ffffff', 14, 700); mono('ZONE CLEAR', 24, 290, '#53e07c', 16, 700);
      break;
    }
    case 6: {  // the pad camera
      const sky = g.createLinearGradient(0, 34, 0, H);
      sky.addColorStop(0, '#5f7fa6'); sky.addColorStop(0.55, '#e7b98a'); sky.addColorStop(0.75, '#f2d2a6'); sky.addColorStop(1, '#4d5a44');
      g.fillStyle = sky; g.fillRect(0, 34, W, H - 34);
      g.fillStyle = '#3d4a38'; g.fillRect(0, H - 60, W, 60);
      drawRocket(g, W * 0.52, H - 56, 210);
      // the vapour off the tanks
      g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(W * 0.52 + 20 + i * 9, H - 160 + i * 6, 10 + i * 3, 6 + i, 0, 0, Math.PI * 2); g.fill(); }
      mono('CAM 3  LIVE', 14, H - 12, '#ffffff', 14, 700);
      g.fillStyle = '#e8352a'; g.beginPath(); g.arc(W - 22, 52, 7, 0, Math.PI * 2); g.fill();
      break;
    }
    case 7: {  // electrical
      for (let i = 0; i < 8; i++) { const v = 0.55 + 0.4 * r(); g.fillStyle = '#2f8fd8'; g.fillRect(28 + i * 58, 250 - 180 * v, 36, 180 * v); mono('B' + (i + 1), 32 + i * 58, 272, '#8fb3d6', 13); }
      mono('28.1 V   NOMINAL', 24, 300, '#53e07c', 15, 700);
      break;
    }
  }
  // a few lines of log text at the bottom right on some panels
  if (kind % 8 === 2 || kind % 8 === 7) mono(go ? '> AUTO SEQ START ACK' : '> HOLD T-5 · AWAITING GO', 16, H - 8, go ? '#86ff9b' : '#ffcf7a', 12);
}

// the console displays: ATLAS.cols × ATLAS.rows panels; returns { hold, go } textures and the uv rect of panel i
export function consoleAtlas() {
  const { cols, rows, w, h } = ATLAS;
  const mk = (go) => {
    const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * h;
    const g = c.getContext('2d');
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      g.save(); g.translate(i * w, j * h); g.beginPath(); g.rect(0, 0, w, h); g.clip();
      panel(g, w, h, (k * 5 + (k >> 3)) % 16, k, go);
      g.restore();
    }
    return texFrom(c);
  };
  const uv = (k) => { const i = k % cols, j = Math.floor(k / cols) % rows; return [i / cols, 1 - (j + 1) / rows, (i + 1) / cols, 1 - j / rows]; };
  return { hold: mk(false), go: mk(true), uv, n: cols * rows };
}

// the big wall displays: the pad camera (left wall) and the GO/NO-GO board (right wall)
export function wallDisplays() {
  const W = 1600, H = 900;
  const cam = (go) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#47668f'); sky.addColorStop(0.5, '#d9a777'); sky.addColorStop(0.68, '#f4d2a2'); sky.addColorStop(1, '#3b4634');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,240,210,0.9)'; g.beginPath(); g.arc(W * 0.8, H * 0.5, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#556147'; g.beginPath(); g.moveTo(0, H * 0.74); for (let x = 0; x <= W; x += 40) g.lineTo(x, H * 0.74 - 30 * Math.sin(x * 0.004) - 14 * Math.sin(x * 0.013)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.fillStyle = '#2c3326'; g.fillRect(0, H * 0.84, W, H * 0.16);
    drawRocket(g, W * 0.46, H * 0.85, 640);
    g.fillStyle = 'rgba(255,255,255,0.32)'; for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse(W * 0.46 + 40 + i * 16, H * 0.43 + i * 10, 22 + i * 6, 12 + i * 2, 0.3, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, 70); g.fillRect(0, H - 70, W, 70);
    g.fillStyle = '#ffffff'; g.font = `700 40px ${MONO}`; g.textBaseline = 'middle';
    g.fillText('PAD 1 · CAM 3 · LIVE', 30, 36);
    g.fillStyle = '#e8352a'; g.beginPath(); g.arc(W - 46, 36, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = go ? '#9bffb6' : '#ffd27a'; g.font = `700 46px ${MONO}`;
    g.fillText(go ? 'T-00:00:04   AUTO SEQUENCE START' : 'T-00:00:05   HOLD', 30, H - 36);
    g.fillStyle = '#ffffff'; g.font = `600 34px ${HDR}`; g.textAlign = 'right'; g.fillText('TEASPOON-1', W - 30, H - 36);
    return texFrom(c);
  };
  const board = (go) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#04070d'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0d1828'; g.fillRect(0, 0, W, 96);
    g.fillStyle = '#cfe3ff'; g.font = `700 52px ${HDR}`; g.textBaseline = 'middle'; g.fillText('TEASPOON-1   ·   GO / NO-GO', 36, 50);
    const items = ['LAUNCH DIRECTOR', 'PROPULSION', 'GUIDANCE', 'WEATHER', 'RANGE SAFETY', 'GROUND SYSTEMS', 'COMMS', 'RECOVERY', 'BOOSTER LANDING', 'PAYLOAD'];
    items.forEach((s, i) => {
      const col = i % 2, row = Math.floor(i / 2), x = 40 + col * 780, y = 150 + row * 92;
      g.fillStyle = '#101b2c'; g.fillRect(x, y, 740, 74);
      g.fillStyle = '#9db8d6'; g.font = `600 36px ${HDR}`; g.fillText(s, x + 24, y + 38);
      g.fillStyle = '#1e8a44'; g.fillRect(x + 590, y + 12, 130, 50);
      g.fillStyle = '#c8ffd8'; g.font = `800 34px ${MONO}`; g.textAlign = 'center'; g.fillText('GO', x + 655, y + 38); g.textAlign = 'left';
    });
    g.fillStyle = go ? '#1b6b35' : '#6b4605'; g.fillRect(40, H - 110, W - 80, 80);
    g.fillStyle = go ? '#d9ffe4' : '#ffe2a8'; g.font = `800 50px ${MONO}`; g.textAlign = 'center';
    g.fillText(go ? 'AUTO SEQUENCE START  ·  T-00:00:04' : 'HOLDING AT T-00:00:05', W / 2, H - 70);
    return texFrom(c);
  };
  return { cam: { hold: cam(false), go: cam(true) }, board: { hold: board(false), go: board(true) } };
}

// the hold lamp beside the countdown clock: HOLD (amber) over AUTO SEQ (green)
export function holdLamp() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffb02e'; g.font = `800 92px ${HDR}`; g.fillText('HOLD', 256, 64);
  g.fillStyle = '#3dff7a'; g.font = `800 70px ${HDR}`; g.fillText('AUTO SEQ', 256, 192);
  return texFrom(c);
}
// the label under the clock
export function clockLabel() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = '#0a0d12'; g.fillRect(0, 0, 1024, 96);
  g.fillStyle = '#c9d4e3'; g.font = `600 44px ${HDR}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('TEASPOON-1   ·   COUNTDOWN', 512, 50);
  return texFrom(c);
}
