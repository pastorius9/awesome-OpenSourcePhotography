// Real-time player: the film's world (src/render/world.js) drawn live in the browser at the screen's frame rate,
// following the director's cut and synced to the soundtrack. Drag to look around, wheel or pinch to zoom.
// The page (src/play/index.html) starts downloading bake.pack and soundtrack.mp3 before this script runs.
import * as THREE from 'three';
import { createWorld } from '../render/world.js';
import { unpack } from './pack.js';

const $ = (id) => document.getElementById(id);
const ui = {
  stage: $('stage'), screen: $('screen'), canvas: $('view'), poster: $('poster'), big: $('big'), load: $('load'), ltext: $('ltext'),
  hud: $('hud'), fps: $('fps'), res: $('res'), director: $('director'), hint: $('hint'), err: $('err'),
  play: $('play'), time: $('time'), seek: $('seek'), fill: $('fill'), rail: $('rail'), mute: $('mute'), quality: $('quality'),
  full: $('full'), chapters: $('chapters'),
};
const CHAPTERS = [
  ['opening', '오프닝'], ['release', '진자'], ['growth', '커지는 도미노'], ['marble-hit', '구슬 출발'], ['plinko', '핀 보드'],
  ['zig-1', '지그재그 경사로'], ['funnel-high', '동전 깔때기'], ['drop', '양동이'], ['gears', '도르래와 톱니'],
  ['newton', '뉴턴의 요람'], ['xylophone', '실로폰'], ['helix', '나선 레일'], ['jump', '점프'], ['books', '책 도미노'],
  ['line', '무지개 도미노'], ['field', 'THE END'], ['switch', '스위치'], ['bulb', '전구'], ['finale', '마무리'],
];
const ASPECT = 1920 / 804;
const PRESETS = {
  high: { maxW: 1920, msaa: 4, shadow: 4096 },
  medium: { maxW: 1280, msaa: 4, shadow: 2048 },
  low: { maxW: 800, msaa: 2, shadow: 2048 },
};
const ORDER = ['low', 'medium', 'high'];
const POSTER_T = 5.0;      // the still shown before the first play: the whole machine at golden hour
const fmt = (t) => { t = Math.max(0, t); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; };
const say = (s) => { ui.ltext.textContent = s; };
const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const coarse = matchMedia('(pointer: coarse)').matches;

function fail(e) {
  console.error(e);
  const m = String(e && e.message || e);
  ui.load.hidden = true;
  ui.err.hidden = false;
  ui.err.querySelector('span').textContent =
    m === 'webgl2' ? '이 브라우저는 WebGL 2를 지원하지 않아 실시간 재생을 할 수 없어요.'
    : m === 'old' ? '이 브라우저가 너무 오래돼서 데이터를 풀 수 없어요. 최신 Chrome, Safari, Firefox에서 열어 주세요.'
    : `실시간 재생을 시작하지 못했어요 (${m.slice(0, 120)}).`;
}

async function start(saved = {}) {
  try {
    if (!window.WebGL2RenderingContext) throw new Error('webgl2');
    if (!('DecompressionStream' in window)) throw new Error('old');
    const pre = window.__pre;
    // sound: decoded in parallel with the world's construction
    const audioP = pre.audio.then(async (buf) => {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch (_) { /* older Safari */ }
      const ctx = new AC();
      const gain = ctx.createGain(); gain.connect(ctx.destination);
      const data = await new Promise((res, rej) => { const p = ctx.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
      return { ctx, gain, data, src: null, when: 0, offset: 0 };
    }).catch((e) => { console.warn('no sound:', e); return null; });
    await Promise.race([document.fonts ? document.fonts.load('200 40px Inter') : null, new Promise(r => setTimeout(r, 2500))]).catch(() => {});
    const bake = await unpack(await pre.bake);
    say('기계를 조립하는 중…'); await paint();

    let mode = ['auto', 'high', 'medium', 'low'].includes(saved.quality) ? saved.quality : 'auto';
    let preset = mode === 'auto' ? (coarse ? 'low' : 'medium') : mode;
    const sizeFor = (p) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let w = Math.round(Math.min(PRESETS[p].maxW, Math.max(480, ui.screen.clientWidth * dpr)));
      w -= w % 2;
      return [w, Math.round(w / ASPECT)];
    };
    const [W0, H0] = sizeFor(preset);
    const world = createWorld({ W: W0, H: H0, msaa: PRESETS[preset].msaa, bake, canvas: ui.canvas, preserve: false, shadowSize: PRESETS[preset].shadow, lite: true });
    const D = world.director.DURATION;
    ui.seek.max = String(D);

    // ── free camera: orbit around the director's subject ──
    const free = { on: false, back: false, yaw: 0, pitch: 0, zoom: 1 };
    const T = new THREE.Vector3(), P = new THREE.Vector3(), V = new THREE.Vector3();
    function aimFree(fr) {
      T.fromArray(fr.cam.target); P.fromArray(fr.cam.pos);
      V.subVectors(P, T);
      const r = V.length();
      const az = Math.atan2(V.x, V.z) + free.yaw;
      const el = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(V.y / r, -1, 1)) + free.pitch, -0.3, 1.5);
      const rr = r * free.zoom;
      P.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(rr).add(T);
      // stay above the table top and inside the room
      P.x = THREE.MathUtils.clamp(P.x, -310, 510); P.y = THREE.MathUtils.clamp(P.y, 0.6, 290); P.z = THREE.MathUtils.clamp(P.z, -320, 470);
      world.setCamera({ pos: P.toArray(), target: fr.cam.target, focal: fr.cam.focal });
      const pp = world.post.params;
      pp.focus = P.distanceTo(T); pp.fstop = Math.max(fr.dof.fstop, 5.6);
    }

    // ── first frames: compile every shader variant up front (the bulb's light and shadow included), so that
    // nothing stalls mid-film ──
    say('셰이더를 준비하는 중…'); await paint();
    let frameNo = 0;
    const draw = (t) => {
      const fr = world.director.frame(t);
      world.applyFrame(fr, frameNo++);
      if (free.on) aimFree(fr);
      world.renderToScreen();
      return fr;
    };
    const compile = async () => { const r = world.renderer; if (r.compileAsync) await r.compileAsync(world.scene, world.camera); else r.compile(world.scene, world.camera); };
    for (const t of [46.5, 30.0, POSTER_T]) { world.applyFrame(world.director.frame(t), 0); await compile(); draw(t); await paint(); }

    // ── sound and the film clock ──
    say('소리를 준비하는 중…');
    const audio = await audioP;
    let muted = !!saved.muted;
    if (audio) audio.gain.gain.value = muted ? 0 : 1;
    let playing = false, started = false, ended = false, dirty = true, scrubbing = false, wasPlaying = false;
    let cur = 0, lastT = 0, lastPerf = 0, perfT0 = 0, perf0 = 0, useAudio = false;
    let settleUntil = 0, samples = [], downgraded = false, upgrades = 0, fpsMs = 0, resizeTimer = 0;
    const audioNow = () => {
      const c = audio.ctx;
      if (c.getOutputTimestamp) {
        const ts = c.getOutputTimestamp();
        if (ts.performanceTime > 0) return ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
      }
      return c.currentTime - (c.outputLatency || 0) - (c.baseLatency || 0);
    };
    const stopAudio = () => { if (audio && audio.src) { try { audio.src.stop(); } catch (_) { /* already stopped */ } audio.src.disconnect(); audio.src = null; } };
    const startClock = (t) => {
      stopAudio();
      perfT0 = t; perf0 = performance.now(); lastT = t; lastPerf = perf0;
      useAudio = !!(audio && audio.ctx.state === 'running');
      if (useAudio) {
        const s = audio.ctx.createBufferSource(); s.buffer = audio.data; s.connect(audio.gain);
        audio.when = audio.ctx.currentTime + 0.05; audio.offset = t;
        s.start(audio.when, Math.min(t, audio.data.duration));
        audio.src = s;
      }
    };
    const clock = () => {
      if (!playing) return cur;
      const now = performance.now();
      let t;
      if (useAudio) {
        // the sound leads; the picture follows it smoothly
        const est = audio.offset + Math.max(0, audioNow() - audio.when);
        const pt = lastT + (now - lastPerf) / 1000;
        t = Math.abs(est - pt) < 0.12 ? pt + (est - pt) * (1 - Math.exp(-(now - lastPerf) / 250)) : est;
      } else t = perfT0 + (now - perf0) / 1000;
      lastT = t; lastPerf = now; cur = t;
      return t;
    };
    async function play() {
      if (playing) return;
      if (ended || cur >= D - 0.05) { cur = 0; ended = false; }
      started = true; playing = true;
      if (film && !film.paused) film.pause();
      startClock(cur);   // the picture starts at once on the wall clock…
      settleUntil = performance.now() + 1200;
      showHint();
      sync();
      if (audio && audio.ctx.state !== 'running') {
        // …and hands over to the sound once the browser lets it play (the first press of play)
        try { await Promise.race([audio.ctx.resume(), new Promise(r => setTimeout(r, 600))]); } catch (_) { /* refused */ }
        if (playing && !useAudio && audio.ctx.state === 'running') startClock(clock());
      }
    }
    function pause() { if (!playing) return; cur = clock(); playing = false; stopAudio(); dirty = true; sync(); }
    const toggle = () => (playing ? pause() : play());
    function seekTo(t, keepPlaying = playing) {
      cur = THREE.MathUtils.clamp(t, 0, D); ended = false; started = true; dirty = true;
      if (keepPlaying) { playing = true; startClock(cur); settleUntil = performance.now() + 1200; }
      sync();
    }

    // ── controls ──
    const film = document.getElementById('film');   // the offline-rendered film, when the page carries it
    if (film) film.addEventListener('play', () => pause());
    const ICON = { play: '#i-play', pause: '#i-pause', replay: '#i-replay' };
    let lastChapter = -1;
    const chapterStarts = CHAPTERS.map(([name]) => (world.director.shots.find(s => s.name === name) || { f0: 0 }).f0);
    ui.chapters.innerHTML = CHAPTERS.map(([, label], k) =>
      `<button type="button" data-k="${k}"><b>${fmt(chapterStarts[k])}</b>${label}</button>`).join('');
    ui.rail.innerHTML = chapterStarts.slice(1).map(f => `<i style="left:${(100 * f / D).toFixed(3)}%"></i>`).join('');
    ui.chapters.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      seekTo(chapterStarts[+b.dataset.k] + 0.01, false);
      play();
    });
    function sync() {
      const icon = playing ? ICON.pause : ended ? ICON.replay : ICON.play;
      for (const b of [ui.play, ui.big]) {
        b.querySelector('use').setAttribute('href', icon);
        b.setAttribute('aria-label', playing ? '일시정지' : ended ? '처음부터 다시' : '재생');
      }
      ui.big.hidden = playing;
      ui.mute.querySelector('use').setAttribute('href', muted ? '#i-mute' : '#i-sound');
      ui.mute.setAttribute('aria-pressed', String(muted));
      ui.mute.disabled = !audio;
      showTime(cur);
    }
    function showTime(t) {
      ui.time.textContent = `${fmt(t)} / ${fmt(D)}`;
      if (!scrubbing) ui.seek.value = String(t);
      ui.fill.style.clipPath = `inset(0 ${(100 - 100 * t / D).toFixed(2)}% 0 0)`;
      let k = 0;
      while (k + 1 < chapterStarts.length && t >= chapterStarts[k + 1]) k++;
      if (k !== lastChapter && started) {
        lastChapter = k;
        ui.chapters.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('on', i === k); b.setAttribute('aria-current', String(i === k)); });
      }
    }
    ui.play.addEventListener('click', toggle);
    ui.big.addEventListener('click', toggle);
    ui.mute.addEventListener('click', () => {
      if (!audio) return;
      muted = !muted; audio.gain.gain.value = muted ? 0 : 1; sync();
    });
    ui.seek.addEventListener('input', () => {
      if (!scrubbing) { scrubbing = true; wasPlaying = playing; if (playing) pause(); }
      cur = +ui.seek.value; ended = false; started = true; dirty = true; showTime(cur);
    });
    ui.seek.addEventListener('change', () => { scrubbing = false; seekTo(+ui.seek.value, false); if (wasPlaying) play(); });
    ui.quality.value = mode;
    ui.quality.addEventListener('change', () => {
      mode = ui.quality.value; downgraded = false; upgrades = 0;
      if (mode !== 'auto') applyPreset(mode);
    });
    const fsEl = ui.stage;
    const canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    ui.full.hidden = !canFull;
    ui.full.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else await (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl);
      } catch (_) { ui.full.hidden = true; }
    });
    document.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target.closest && e.target.closest('select'))) return;
      const onButton = e.target.closest && e.target.closest('button, select, a');
      if ((e.key === ' ' || e.key === 'Enter') && onButton) return;
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); seekTo(clock() + (e.key === 'ArrowRight' ? 5 : -5)); }
      else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
      else if (e.key === 'm') ui.mute.click();
      else if (e.key === 'f' && canFull) ui.full.click();
    });

    // drag to orbit, wheel or pinch to zoom, double-click to return to the director's camera; a tap plays/pauses
    const pts = new Map();
    let pinch0 = 0, downAt = 0, moved = 0;
    const goFree = () => { free.on = true; free.back = false; ui.director.hidden = false; dirty = true; };
    ui.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      ui.canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { downAt = performance.now(); moved = 0; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    ui.canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 5) return;
        free.yaw -= dx * 0.006; free.pitch = THREE.MathUtils.clamp(free.pitch + dy * 0.005, -1.4, 1.4);
        goFree();
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0 && d > 0) { free.zoom = THREE.MathUtils.clamp(free.zoom * pinch0 / d, 0.25, 4); goFree(); }
        pinch0 = d; moved = 99;
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 0 && moved < 5 && performance.now() - downAt < 350 && e.type === 'pointerup') toggle();
      if (pts.size < 2) pinch0 = 0;
    };
    ui.canvas.addEventListener('pointerup', up);
    ui.canvas.addEventListener('pointercancel', up);
    ui.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      free.zoom = THREE.MathUtils.clamp(free.zoom * Math.exp(e.deltaY * 0.0012), 0.25, 4);
      goFree();
    }, { passive: false });
    const back = () => { if (free.on) { free.back = true; ui.director.hidden = true; } };
    ui.canvas.addEventListener('dblclick', back);
    ui.director.addEventListener('click', back);
    let hintTimer = 0, hinted = false;
    function showHint() {
      if (hinted) return;
      hinted = true; ui.hint.hidden = false;
      clearTimeout(hintTimer); hintTimer = setTimeout(() => { ui.hint.hidden = true; }, 5000);
    }

    // ── quality: render size, multisampling and shadow resolution; in auto mode it follows the frame rate ──
    function applyPreset(p) {
      preset = p;
      const [w, h] = sizeFor(p);
      world.setShadowSize(PRESETS[p].shadow);
      world.resize(w, h, PRESETS[p].msaa);
      dirty = true; settleUntil = performance.now() + 1500; samples = [];
      ui.res.textContent = `${w}×${h}`;
    }
    function measure(dt) {
      if (!(dt > 0 && dt < 1000)) return;
      fpsMs = fpsMs ? fpsMs * 0.94 + dt * 0.06 : dt;
      if (performance.now() < settleUntil || document.hidden) return;
      samples.push(dt);
      if (samples.length < 90) return;
      const m = samples.sort((a, b) => a - b)[45];
      samples = [];
      if (mode !== 'auto') return;
      const i = ORDER.indexOf(preset);
      if (m > 42 && i > 0) { downgraded = true; applyPreset(ORDER[i - 1]); }
      else if (m < 17.5 && i < ORDER.length - 1 && !downgraded && upgrades < 1) { upgrades++; applyPreset(ORDER[i + 1]); }
    }
    const resizeObs = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const [w] = sizeFor(preset);
        if (Math.abs(w - world.W) / world.W > 0.12) applyPreset(preset);
        dirty = true;
      }, 250);
    });
    resizeObs.observe(ui.screen);
    setInterval(() => { if (fpsMs) ui.fps.textContent = String(Math.round(1000 / fpsMs)); }, 500);
    ui.res.textContent = `${world.W}×${world.H}`;

    // ── the loop ──
    if (typeof saved.t === 'number' && saved.t > 0) { cur = Math.min(saved.t, D); started = true; }
    let lastNow = performance.now();
    function loop(now) {
      requestAnimationFrame(loop);
      const dt = now - lastNow; lastNow = now;
      let t = clock();
      if (playing && t >= D) { t = cur = D; playing = false; ended = true; stopAudio(); sync(); }
      if (free.back) {
        const k = 1 - Math.exp(-dt / 160);
        free.yaw += (0 - free.yaw) * k; free.pitch += (0 - free.pitch) * k; free.zoom += (1 - free.zoom) * k;
        if (Math.abs(free.yaw) + Math.abs(free.pitch) + Math.abs(free.zoom - 1) < 0.002) { free.on = free.back = false; free.yaw = free.pitch = 0; free.zoom = 1; }
        dirty = true;
      }
      if (playing || dirty) {
        draw(started ? t : POSTER_T);
        dirty = false;
        if (playing) measure(dt);
      }
      if (playing) showTime(t);
    }
    window.claude?.hot?.snapshot?.(() => ({ t: cur, quality: mode, muted }));
    ui.load.hidden = true;
    ui.hud.hidden = false;
    ui.poster.classList.add('gone');   // the live picture takes over from the still
    sync();
    requestAnimationFrame(loop);
    window.__player = { world, play, pause, seekTo, clock: () => cur, state: () => ({ playing, started, ended, preset, mode, W: world.W, H: world.H, free: { ...free }, audio: !!audio, useAudio }) };
  } catch (e) { fail(e); }
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
