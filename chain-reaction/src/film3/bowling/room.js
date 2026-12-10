// The bowling alley's room (metres, set coordinates; see layout.js): five lanes (5–9) of maple and pine boards with
// their arrows and dots under a glossy, oiled finish (the lane shader takes its sharp reflections from a planar
// mirror render), gutters, cappings, pin decks, kickbacks and pits, the masking unit with its painted space mural,
// the pinsetters' dark bulk, the approach, the settee area with its cosmic carpet and moulded seats, scoring
// monitors, neon signs, a wall clock at seven, the ceiling.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lin } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import * as B from './layout.js';

const { LANE, half } = B;
export const LANES = [5, 6, 7, 8, 9];
export const laneX = (n) => (n - 7) * LANE.pitch;
export const ROOM = { x0: -4.65, x1: 4.65, zBack: 9.0, ceil: 3.4, appr: LANE.approach, deckEnd: -LANE.len };
const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
const TAU = Math.PI * 2;

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ── the lane surface: boards, markings, finish; sharp reflections from the planar mirror render ──
export function laneMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'uniform vec3 uOrigin; varying vec3 vSP; varying vec3 vWP;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vWP = (modelMatrix * vec4(position, 1.0)).xyz; vSP = vWP + uOrigin;`);
    s.fragmentShader = 'uniform vec3 uOrigin; uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn; varying vec3 vSP; varying vec3 vWP;\n' + NOISE_GLSL + /* glsl */`
      float aaBand(float d, float w) { float fw = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - fw, w + fw, d); }
      float hasN(float n, float a, float b, float c, float d, float e) { return float(abs(n - a) < 0.5 || abs(n - b) < 0.5 || abs(n - c) < 0.5 || abs(n - d) < 0.5 || abs(n - e) < 0.5); }
      vec3 gLane; float gCoat, gCoatR, gRough;
      void laneSurface() {
        vec3 sp = vSP;
        float li = floor(sp.x / ${LANE.pitch.toFixed(4)} + 0.5);
        float lx = sp.x - li * ${LANE.pitch.toFixed(4)};
        float HW = ${half.toFixed(5)};
        float bw = 2.0 * HW / 39.0;
        float u = (lx + HW) / bw;
        float bi = floor(u), bf = u - bi;
        float z = sp.z;
        float appr = step(0.0, z), deck = step(z, ${LANE.deck0.toFixed(3)}), pine = (1.0 - appr) * (1.0 - deck) * step(z, -4.877);
        // staggered butt joints: each board in lengths of 2.4 m (maple) or 3.66 m (pine)
        float segL = mix(2.44, 3.66, pine);
        float off = h12(vec2(bi, li + 3.0)) * segL;
        float sz = (z + off) / segL, si = floor(sz), sfz = fract(sz);
        float r1 = h12(vec2(bi * 1.7 + si * 13.1, li * 7.3 + appr * 31.0 + deck * 77.0));
        float r2 = h12(vec2(bi * 3.1 + si * 5.7, li * 2.9 + 11.0));
        // wood: hard maple (pale honey) in the head, the approach and the deck; pine (warmer, more figure) between
        vec3 maple = mix(vec3(0.56, 0.33, 0.14), vec3(0.66, 0.42, 0.20), r1);
        vec3 pineC = mix(vec3(0.44, 0.21, 0.07), vec3(0.58, 0.30, 0.11), r1);
        vec3 c = mix(maple, pineC, pine);
        c = mix(c, c * vec3(1.06, 1.02, 0.96), deck);
        // grain: long streaks along the board, fine lines, a few darker figure bands in the pine
        float gx = (lx + HW) * 1.0;
        float gr = gfbm(vec2(gx * 140.0 + r2 * 40.0, z * 2.2 + bi * 9.1), 4);
        float lines = 0.5 + 0.5 * sin(gx * 2300.0 + gr * 7.0 + r1 * 30.0);
        float fig = smoothstep(0.2, 0.9, gfbm(vec2(gx * 40.0 + r2 * 20.0, z * 0.6 + bi * 3.0), 3) + 0.4) * pine;
        float fineFade = 1.0 - smoothstep(0.0004, 0.0012, fwidth(gx * 2300.0) / 2300.0);
        c *= 1.0 - 0.10 * lines * fineFade - 0.05 * gr - 0.12 * fig;
        c *= 0.93 + 0.14 * vnoise(vec2(gx * 9.0, z * 0.35 + bi));
        // seams between boards and across the joints
        float seam = aaBand(min(bf, 1.0 - bf) * bw, 0.00025);
        float joint = aaBand(min(sfz, 1.0 - sfz) * segL, 0.0004);
        c *= 1.0 - 0.55 * max(seam, joint);
        // markings (dark inlays): the foul line; dots at 7 ft; the arrows at 13–16 ft; range finders at 34–40 ft;
        // approach dots at 12 and 15 ft; pin spots on the deck
        float nR = 39.0 - bi, nL = bi + 1.0;
        float ink = 0.0;
        float onLane = step(abs(lx), HW);
        ink = max(ink, onLane * aaBand(abs(z + 0.0048), 0.0048));
        float cx = (bi + 0.5) * bw - HW;
        float dotB = max(hasN(nR, 3.0, 5.0, 8.0, 11.0, 14.0), hasN(nL, 3.0, 5.0, 8.0, 11.0, 14.0));
        ink = max(ink, onLane * (1.0 - appr) * dotB * aaBand(length(vec2(lx - cx, z + 2.1336)), 0.0095));
        float arB = max(hasN(nR, 5.0, 10.0, 15.0, 20.0, 25.0), hasN(nL, 5.0, 10.0, 15.0, 20.0, 25.0));
        float tipFt = 16.0 - abs(nR - 20.0) / 5.0;
        float sA = (z + tipFt * 0.3048) / 0.1524;
        float arrow = arB * step(0.0, sA) * step(sA, 1.0) * aaBand(abs(lx - cx), sA * bw * 0.42);
        ink = max(ink, onLane * (1.0 - appr) * arrow);
        float rfB = max(hasN(nR, 10.0, 30.0, -9.0, -9.0, -9.0), 0.0);
        ink = max(ink, onLane * rfB * step(-12.192, z) * step(z, -10.363) * aaBand(abs(lx - cx), 0.0035));
        float apB = max(max(hasN(nR, 3.0, 5.0, 8.0, 11.0, 14.0), hasN(nL, 3.0, 5.0, 8.0, 11.0, 14.0)), hasN(nR, 20.0, -9.0, -9.0, -9.0, -9.0));
        ink = max(ink, appr * apB * step(abs(lx), HW) * max(aaBand(length(vec2(lx - cx, z - 3.6576)), 0.011), aaBand(length(vec2(lx - cx, z - 4.572)), 0.011)));
        // pin spots
        if (deck > 0.5) {
          for (int k = 0; k < 10; k++) {
            float row = k < 1 ? 0.0 : k < 3 ? 1.0 : k < 6 ? 2.0 : 3.0;
            float first = row == 0.0 ? 0.0 : row == 1.0 ? 1.0 : row == 2.0 ? 3.0 : 6.0;
            float kk = float(k) - first;
            vec2 pp = vec2((kk - row * 0.5) * 0.3048, ${LANE.head.toFixed(4)} - row * 0.26397);
            ink = max(ink, onLane * aaBand(length(vec2(lx, z) - pp), 0.011));
          }
        }
        c = mix(c, vec3(0.012, 0.008, 0.006), ink);
        // wear: the ball track (boards 8–14 from the right) a touch duller; the deck scuffed by pins
        float track = smoothstep(6.5, 8.5, nR) * (1.0 - smoothstep(14.0, 16.0, nR)) * (1.0 - appr);
        float scuff = deck * smoothstep(0.55, 0.8, fbm2(vec2(lx * 9.0, z * 9.0), 4));
        c *= 1.0 - 0.18 * scuff;
        gLane = c;
        // the finish: oiled and glassy for the first 12 m, drier towards the pins; the approach a softer lacquer
        float oil = smoothstep(-13.5, -10.0, z);
        gCoat = mix(1.0, 0.55, appr);
        gCoatR = mix(0.085, 0.032, oil) + 0.025 * track + 0.04 * scuff;
        gCoatR = mix(gCoatR, 0.16, appr);
        gRough = 0.5;
      }
    ` + s.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\nlaneSurface(); diffuseColor.rgb = gLane;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * gCoat;')
      .replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = gCoatR;')
      .replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
      if (uReflOn > 0.5) {
        vec4 rc = uReflMat * vec4(vWP, 1.0);
        vec2 ruv = rc.xy / rc.w;
        // the boards' slight unevenness and the oil's ripple
        ruv += vec2(gnoise(vSP.xz * vec2(30.0, 3.0)), gnoise(vSP.xz * vec2(18.0, 1.3) + 7.0)) * 0.0012;
        float cr = gCoatR;
        float lod = clamp(log2(1.0 + cr * 40.0), 0.0, 6.0);
        float st = cr * 0.05;
        vec3 cc = vec3(0.0);
        for (int i = -3; i <= 3; i++) cc += textureLod(uRefl, clamp(ruv + vec2(0.0, float(i) * st), 0.001, 0.999), lod).rgb;
        cc /= 7.0;
        #ifdef USE_CLEARCOAT
          clearcoatRadiance = cc;
        #endif
        radiance = textureLod(uRefl, clamp(ruv, 0.001, 0.999), 5.5).rgb * 0.8;
      }`);
  };
  m.customProgramCacheKey = () => 'bowl-lane';
  return m;
}
// the patched clearcoat assignments must exist in this three.js build (checked once at build time)
function checkChunks() {
  const f = THREE.ShaderChunk.lights_physical_fragment;
  if (!f.includes('material.clearcoat = clearcoat;') || !f.includes('material.clearcoatRoughness = clearcoatRoughness;')) throw new Error('bowl lane: clearcoat chunk changed');
}

// ── the gutters: a circular channel (chord 0.235 m, 85 mm deep), polished black ──
function gutterGeo(len) {
  const W = LANE.gutterW, D = LANE.gutterD, R = (W * W / 4 + D * D) / (2 * D), yc = R - D;
  const n = 24, pts = [];
  for (let i = 0; i <= n; i++) { const x = -W / 2 + W * i / n; pts.push(new THREE.Vector2(x, yc - Math.sqrt(Math.max(0, R * R - x * x)))); }
  const g = new THREE.BufferGeometry();
  const pos = [], nor = [], idx = [];
  const zs = [0, -len];
  for (const z of zs) for (const p of pts) { pos.push(p.x, p.y, z); const nx = -p.x / R, ny = (yc - p.y) / R; nor.push(nx, ny, 0); }
  const m = pts.length;
  for (let i = 0; i < n; i++) { const a = i, b = i + 1, c = m + i, d = m + i + 1; idx.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// ── the mural on the masking unit: a retro space painting, glowing under the black lights ──
function muralTex() {
  const Wc = 4096, Hc = 432;
  const draw = (g, w, h) => {
    const sx = w / (ROOM.x1 - ROOM.x0);                 // pixels per metre
    const X = (x) => (x - ROOM.x0) * sx;
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b0730'); bg.addColorStop(0.55, '#1b0b4a'); bg.addColorStop(1, '#2a0d52');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // nebula swirls
    const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = rnd() * h, r = 60 + rnd() * 260;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const col = [[255, 40, 170], [40, 200, 255], [150, 60, 255]][i % 3];
      gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.16)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // stars
    for (let i = 0; i < 900; i++) {
      const x = rnd() * w, y = rnd() * h, r = rnd() < 0.93 ? 0.8 + rnd() * 1.2 : 2 + rnd() * 2.5;
      g.fillStyle = `rgba(255,${220 + rnd() * 35},${200 + rnd() * 55},${0.5 + rnd() * 0.5})`;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      if (r > 2.5) { g.strokeStyle = 'rgba(255,255,230,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - r * 3, y); g.lineTo(x + r * 3, y); g.moveTo(x, y - r * 3); g.lineTo(x, y + r * 3); g.stroke(); }
    }
    // the Earth (left), a ringed planet, the crescent Moon (right)
    const planet = (x, y, r, c0, c1) => { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    const ex = X(-3.9), ey = h * 0.72;
    planet(ex, ey, 150, '#4fd2ff', '#0b2a7a');
    g.fillStyle = 'rgba(80,220,120,0.85)';
    for (const [dx, dy, rx, ry, a] of [[-40, -30, 55, 30, 0.4], [30, 40, 40, 22, -0.3], [60, -60, 25, 14, 0.8]]) { g.beginPath(); g.ellipse(ex + dx, ey + dy, rx, ry, a, 0, TAU); g.fill(); }
    const sxp = X(1.9), syp = h * 0.32;
    g.save(); g.translate(sxp, syp); g.rotate(-0.25);
    g.strokeStyle = 'rgba(255,200,120,0.9)'; g.lineWidth = 9; g.beginPath(); g.ellipse(0, 0, 120, 30, 0, Math.PI, TAU); g.stroke();
    planet(0, 0, 62, '#ffd27a', '#b0441a');
    g.strokeStyle = 'rgba(255,220,150,0.95)'; g.lineWidth = 9; g.beginPath(); g.ellipse(0, 0, 120, 30, 0, 0, Math.PI); g.stroke();
    g.restore();
    const mx = X(4.05), my = h * 0.36;
    g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(mx, my, 95, 0, TAU); g.fill();
    g.fillStyle = '#1b0b4a'; g.beginPath(); g.arc(mx - 42, my - 16, 88, 0, TAU); g.fill();
    // the rocket's dotted arc from the Earth to the Moon, and the rocket itself (retro: fins, a porthole)
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 5; g.setLineDash([4, 22]); g.lineCap = 'round';
    g.beginPath(); g.moveTo(ex + 120, ey - 90); g.bezierCurveTo(X(-1.5), h * -0.15, X(2.6), h * -0.1, mx - 60, my + 40); g.stroke(); g.setLineDash([]);
    const rx = X(0.55), ry = h * 0.17;
    g.save(); g.translate(rx, ry); g.rotate(0.12);
    const flame = g.createLinearGradient(-190, 0, -90, 0); flame.addColorStop(0, 'rgba(255,80,20,0)'); flame.addColorStop(1, 'rgba(255,200,60,1)');
    g.fillStyle = flame; g.beginPath(); g.moveTo(-90, -18); g.quadraticCurveTo(-190, 0, -90, 18); g.fill();
    g.fillStyle = '#f2f2f2'; g.beginPath(); g.moveTo(-95, -26); g.lineTo(40, -26); g.quadraticCurveTo(110, -20, 130, 0); g.quadraticCurveTo(110, 20, 40, 26); g.lineTo(-95, 26); g.closePath(); g.fill();
    g.fillStyle = '#e0242c'; g.beginPath(); g.moveTo(-95, -26); g.lineTo(-60, -26); g.lineTo(-110, -62); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-95, 26); g.lineTo(-60, 26); g.lineTo(-110, 62); g.closePath(); g.fill();
    g.fillStyle = '#e0242c'; g.beginPath(); g.moveTo(90, -17); g.quadraticCurveTo(118, -10, 130, 0); g.quadraticCurveTo(118, 10, 90, 17); g.closePath(); g.fill();
    g.fillStyle = '#58d6ff'; g.beginPath(); g.arc(20, 0, 13, 0, TAU); g.fill(); g.strokeStyle = '#999'; g.lineWidth = 4; g.stroke();
    g.restore();
    // the lane numbers above each lane, in sunburst badges
    for (const n of LANES) {
      const x = X(laneX(n)), y = h * 0.5;
      g.fillStyle = 'rgba(255,214,64,0.95)';
      g.beginPath(); for (let k = 0; k < 32; k++) { const a = k / 32 * TAU, r = k % 2 ? 58 : 74; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill();
      g.fillStyle = '#16083a'; g.beginPath(); g.arc(x, y, 50, 0, TAU); g.fill();
      g.fillStyle = '#fff3c4'; g.font = '800 70px "Inter", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), x, y + 3);
    }
    // the name, small, between the lanes
    g.font = 'italic 800 58px "Inter", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#ff2a8a'; g.strokeText('Starlite Lanes', X(-1.75 * 0.5 - 0.0) - 380, h * 0.83);
    g.fillStyle = '#ffe6f2'; g.fillText('Starlite Lanes', X(-1.75 * 0.5) - 380, h * 0.83);
    // a dark trim along the bottom edge
    g.fillStyle = '#05030c'; g.fillRect(0, h - 10, w, 10);
  };
  return canvasTex(Wc, Hc, draw);
}

// ── neon signs, drawn as glowing tubes in a canvas (mostly seen out of focus) ──
export function neonTex(w, h, draw) {
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const tube = (col, width, path) => {
      g.save(); g.shadowColor = col; g.shadowBlur = width * 3.5; g.strokeStyle = col; g.lineWidth = width; path(); g.stroke(); g.restore();
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = width * 0.38; path(); g.stroke(); g.restore();
    };
    const text = (str, x, y, font, col, width) => {
      g.save(); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = col; g.shadowBlur = width * 3.5; g.strokeStyle = col; g.lineWidth = width; g.strokeText(str, x, y);
      g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = width * 0.38; g.strokeText(str, x, y); g.restore();
    };
    draw(g, tube, text);
  });
}
export function neonSign(tex, wm, hm, gain = 3.0) {
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  m.color.setScalar(gain);
  m.blending = THREE.AdditiveBlending;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), m);
  return mesh;
}

// ── the cosmic carpet of the settee area: dark navy with fluorescent planets, rings, stars and squiggles ──
function carpetMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'uniform vec3 uOrigin; varying vec3 vSP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = (modelMatrix * vec4(position, 1.0)).xyz + uOrigin;');
    s.fragmentShader = 'uniform vec3 uOrigin; varying vec3 vSP; vec3 gGlow;\n' + NOISE_GLSL + /* glsl */`
      vec3 carpet(vec2 p) {
        vec3 base = vec3(0.010, 0.010, 0.030);
        vec3 glow = vec3(0.0);
        vec2 q = p / 0.42; vec2 ci = floor(q);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = ci + vec2(float(i), float(j));
          float r = h12(c), r2 = h12(c + 13.7), r3 = h12(c + 5.1);
          vec2 o = c + vec2(h12(c + 2.2), h12(c + 8.8));
          vec2 d = (q - o) * 0.42;
          vec3 col = r2 < 0.25 ? vec3(1.0, 0.15, 0.6) : r2 < 0.5 ? vec3(0.1, 0.85, 1.0) : r2 < 0.75 ? vec3(1.0, 0.85, 0.15) : vec3(0.6, 0.3, 1.0);
          float L = length(d);
          float sh = 0.0;
          if (r < 0.3) sh = smoothstep(0.006, 0.0, abs(L - (0.05 + r3 * 0.05)) - 0.006);                 // a ring
          else if (r < 0.5) sh = smoothstep(0.004, 0.0, L - (0.025 + r3 * 0.03));                       // a planet
          else if (r < 0.62) { float a = atan(d.y, d.x); float st = 0.012 + 0.03 * pow(abs(cos(a * 2.5)), 8.0); sh = smoothstep(0.004, 0.0, L - st); }   // a star
          else if (r < 0.8) { float w = d.y - 0.02 * sin(d.x * 60.0 + r3 * 6.0); sh = smoothstep(0.005, 0.0, abs(w) - 0.004) * step(abs(d.x), 0.08); }   // a squiggle
          glow = max(glow, col * sh);
        }
        gGlow = glow;
        return base + glow * 0.25;
      }
    ` + s.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = carpet(vSP.xz) * (0.85 + 0.3 * vnoise(vSP.xz * 300.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow * 0.08;');
  };
  m.customProgramCacheKey = () => 'bowl-carpet';
  return m;
}

// ── a moulded bucket seat on a chrome pedestal ──
function seatGeo() {
  const g = new THREE.SphereGeometry(1, 40, 24, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.62);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * 0.25, -y * 0.38 + 0.38, z * 0.23); }
  g.computeVertexNormals();
  return g;
}

export function buildRoom(U, envU) {
  checkChunks();
  const g = new THREE.Group(); g.name = 'alleyRoom';
  const floors = [];                                         // hidden in the mirror render
  const laneMat = laneMaterial(U);
  // the lanes, their pin decks, and the approach
  for (const n of LANES) {
    const lane = sh(new THREE.Mesh(new THREE.PlaneGeometry(LANE.w, LANE.len, 1, 1), laneMat), false, true);
    lane.rotation.x = -Math.PI / 2; lane.position.set(laneX(n), 0, -LANE.len / 2); g.add(lane); floors.push(lane);
  }
  const appr = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, LANE.approach, 1, 1), laneMat), false, true);
  appr.rotation.x = -Math.PI / 2; appr.position.set((ROOM.x0 + ROOM.x1) / 2, 0, LANE.approach / 2); g.add(appr); floors.push(appr);
  // gutters (polished black) and cappings (graphite) between them
  const gutMat = new THREE.MeshPhysicalMaterial({ color: lin(0.035, 0.035, 0.04), roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.1 });
  const gg = gutterGeo(LANE.len);
  for (const n of LANES) for (const s of [-1, 1]) {
    const m = sh(new THREE.Mesh(gg, gutMat), false, true); m.position.set(laneX(n) + s * (half + LANE.gutterW / 2), 0, 0); g.add(m);
  }
  const capMat = new THREE.MeshPhysicalMaterial({ color: lin(0.07, 0.065, 0.07), roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.15 });
  const capW = LANE.pitch - LANE.w - 2 * LANE.gutterW;
  const capLen = -LANE.deck0 + 0.42;
  for (let k = 0; k <= LANES.length; k++) {
    const xc = laneX(LANES[0]) - LANE.pitch / 2 + k * LANE.pitch;
    const w = (k === 0 || k === LANES.length) ? capW / 2 + 0.4 : capW;
    const xm = k === 0 ? xc - w / 2 + capW / 2 : k === LANES.length ? xc + w / 2 - capW / 2 : xc;
    const cap = sh(new THREE.Mesh(new RoundedBoxGeometry(w, 0.05, capLen, 3, 0.008), capMat), true, true);
    cap.position.set(xm, -0.013, -capLen / 2); g.add(cap);
    // the foul-line sensor housing on the capping
    const fl = sh(new THREE.Mesh(new RoundedBoxGeometry(Math.min(w, capW) * 0.7, 0.05, 0.12, 2, 0.01), new THREE.MeshStandardMaterial({ color: lin(0.03, 0.03, 0.035), roughness: 0.4 })));
    fl.position.set(xc, 0.025, -0.05); g.add(fl);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.05) }));
    led.position.set(xc, 0.05, 0.01); g.add(led);
  }
  // pin decks end at the tail plank; the pits behind, the back cushions (heavy black curtains), kickbacks between
  const dark = new THREE.MeshStandardMaterial({ color: lin(0.02, 0.02, 0.022), roughness: 0.9 });
  const pitFloor = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, -LANE.pitZ + LANE.deck0, 1, 1), new THREE.MeshStandardMaterial({ color: lin(0.03, 0.028, 0.03), roughness: 0.85 })), false, true);
  pitFloor.rotation.x = -Math.PI / 2; pitFloor.position.set(0, LANE.pitY, (LANE.pitZ - LANE.len) / 2 - 0.2); g.add(pitFloor);
  const tail = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, -LANE.pitY), dark), false, true);
  tail.position.set(0, LANE.pitY / 2, -LANE.len - 0.001); g.add(tail);
  const curtGeo = new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, 1.5, 600, 1);
  { const p = curtGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, 0.025 * Math.sin(x * 38) + 0.012 * Math.sin(x * 97 + 1.3)); } curtGeo.computeVertexNormals(); }
  const curtain = sh(new THREE.Mesh(curtGeo, new THREE.MeshStandardMaterial({ color: lin(0.018, 0.018, 0.02), roughness: 0.75 })), false, true);
  curtain.position.set(0, LANE.pitY + 0.75, LANE.pitZ); g.add(curtain);
  const kbMat = new THREE.MeshPhysicalMaterial({ color: lin(0.10, 0.06, 0.04), roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.2 });
  const kicks = [];
  for (let k = 0; k <= LANES.length; k++) {
    const xc = laneX(LANES[0]) - LANE.pitch / 2 + k * LANE.pitch;
    const kb = sh(new THREE.Mesh(new THREE.BoxGeometry(capW, LANE.maskY0 - LANE.pitY, -LANE.pitZ - 17.0 + 0.1), kbMat));
    kb.position.set(xc, (LANE.maskY0 + LANE.pitY) / 2, (LANE.pitZ - 17.0 - 0.1) / 2); g.add(kb); kicks.push(kb);
  }
  // the masking unit with its mural, the black fascia above, the pinsetters' bulk behind
  const muralT = muralTex();
  const muralMat = new THREE.MeshStandardMaterial({ map: muralT, emissiveMap: muralT, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.5, roughness: 0.7 });
  const mask = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, LANE.maskY1 - LANE.maskY0), muralMat), false, true);
  mask.position.set(0, (LANE.maskY0 + LANE.maskY1) / 2, LANE.maskZ); g.add(mask);
  const trim = sh(new THREE.Mesh(new THREE.BoxGeometry(ROOM.x1 - ROOM.x0, 0.04, 0.06), new THREE.MeshStandardMaterial({ color: lin(0.5, 0.5, 0.52), metalness: 1, roughness: 0.25 })));
  trim.position.set(0, LANE.maskY0 - 0.01, LANE.maskZ - 0.02); g.add(trim);
  const fascia = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.ceil - LANE.maskY1), dark);
  fascia.position.set(0, (LANE.maskY1 + ROOM.ceil) / 2, LANE.maskZ); g.add(fascia);
  const box = sh(new THREE.Mesh(new THREE.BoxGeometry(ROOM.x1 - ROOM.x0, ROOM.ceil - 0.95, 3.0), dark), false, false);
  box.position.set(0, (ROOM.ceil + 0.95) / 2, LANE.maskZ - 1.55); g.add(box);
  // the pin-light housings behind the mask's lower edge (their glow lands on the pins)
  const housing = sh(new THREE.Mesh(new THREE.BoxGeometry(ROOM.x1 - ROOM.x0, 0.07, 0.16), dark));
  housing.position.set(0, LANE.maskY0 + 0.02, LANE.maskZ - 0.1); g.add(housing);
  // the room: walls, the ceiling with its light troffers, the back wall
  const wallMat = new THREE.MeshStandardMaterial({ color: lin(0.05, 0.045, 0.09), roughness: 0.85 });
  const wl = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.zBack - LANE.pitZ, ROOM.ceil + 0.4), wallMat), false, true);
  wl.rotation.y = Math.PI / 2; wl.position.set(ROOM.x0, ROOM.ceil / 2 - 0.2, (ROOM.zBack + LANE.pitZ) / 2); g.add(wl);
  const wr = wl.clone(); wr.rotation.y = -Math.PI / 2; wr.position.x = ROOM.x1; g.add(wr);
  const wb = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.ceil), wallMat), false, true);
  wb.rotation.y = Math.PI; wb.position.set(0, ROOM.ceil / 2, ROOM.zBack); g.add(wb);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.zBack - LANE.maskZ), new THREE.MeshStandardMaterial({ color: lin(0.012, 0.012, 0.018), roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, ROOM.ceil, (ROOM.zBack + LANE.maskZ) / 2); g.add(ceil);
  // ceiling troffers between the lanes (dim: the alley is closed), and round downlights over lane 7
  const trofM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.014, 0.013, 0.016) });
  for (let k = 0; k <= LANES.length; k++) {
    const xc = laneX(LANES[0]) - LANE.pitch / 2 + k * LANE.pitch;
    for (let z = -2; z > -16; z -= 3.2) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.2), trofM); t.rotation.x = Math.PI / 2; t.position.set(xc, ROOM.ceil - 0.005, z); g.add(t); }
  }
  const dlM = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 5.0) });
  const downlights = [];
  for (const z of [-3.0, -8.4, -13.6, 2.9, 0.75]) {
    const x = z > 2 ? 0.9 : z > 0 ? 0.32 : 0;
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), dlM); d.rotation.x = Math.PI / 2; d.position.set(x, ROOM.ceil - 0.004, z); g.add(d);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.12, 32), new THREE.MeshStandardMaterial({ color: lin(0.6, 0.6, 0.6), metalness: 1, roughness: 0.3 })); ring.rotation.x = Math.PI / 2; ring.position.set(x, ROOM.ceil - 0.003, z); g.add(ring);
    downlights.push([x, ROOM.ceil - 0.02, z]);
  }
  // the settee area: carpet, rows of moulded seats on chrome beams, a low console
  const carpet = sh(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.zBack - LANE.approach), carpetMaterial(U)), false, true);
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.002, (ROOM.zBack + LANE.approach) / 2); g.add(carpet);
  const chrome = new THREE.MeshStandardMaterial({ color: lin(0.92, 0.92, 0.94), metalness: 1, roughness: 0.15 });
  const seatG = seatGeo();
  const seatCols = [lin(0.95, 0.36, 0.05), lin(0.0, 0.52, 0.58), lin(0.45, 0.12, 0.62), lin(0.95, 0.75, 0.1)];
  const seatMats = seatCols.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1, side: THREE.DoubleSide }));
  for (const xc of [laneX(5) + LANE.pitch / 2, laneX(7) + LANE.pitch / 2, laneX(9)]) {
    const nS = 5;
    const beam = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, nS * 0.56, 16), chrome)); beam.rotation.z = Math.PI / 2; beam.position.set(xc, 0.3, 6.3); g.add(beam);
    for (const s of [-1, 1]) { const leg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 12), chrome)); leg.position.set(xc + s * nS * 0.22, 0.15, 6.3); g.add(leg); }
    for (let k = 0; k < nS; k++) {
      const seat = sh(new THREE.Mesh(seatG, seatMats[(((k + Math.round(xc)) % seatMats.length) + seatMats.length) % seatMats.length]));
      seat.position.set(xc + (k - (nS - 1) / 2) * 0.56, 0.32, 6.3); seat.rotation.y = Math.PI; g.add(seat);
    }
    const table = sh(new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.05, 0.5, 3, 0.02), new THREE.MeshPhysicalMaterial({ color: lin(0.9, 0.88, 0.82), roughness: 0.3, clearcoat: 0.6 })));
    table.position.set(xc, 0.68, 5.45); g.add(table);
    const tleg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.66, 20), chrome)); tleg.position.set(xc, 0.33, 5.45); g.add(tleg);
  }
  // scoring monitors over each pair of lanes, facing the seats: the frames of a game no one is playing
  const monTexFor = (lane) => canvasTex(1024, 576, (q, w, h) => {
    q.fillStyle = '#071a4a'; q.fillRect(0, 0, w, h);
    const gr = q.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(60,140,255,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = gr; q.fillRect(0, 0, w, h);
    q.fillStyle = '#ffd640'; q.font = '800 64px "Inter", sans-serif'; q.textAlign = 'left'; q.textBaseline = 'middle'; q.fillText('LANE ' + lane, 40, 70);
    q.fillStyle = '#ff4a6a'; q.textAlign = 'right'; q.font = '700 46px "Inter", sans-serif'; q.fillText('CLOSED', w - 40, 72);
    q.strokeStyle = 'rgba(200,220,255,0.8)'; q.lineWidth = 3;
    for (let k = 0; k < 10; k++) { q.strokeRect(40 + k * 94, 200, 94, 140); q.strokeRect(40 + k * 94 + 47, 200, 47, 50); }
    q.fillStyle = 'rgba(200,220,255,0.75)'; q.font = '600 36px "Inter", sans-serif'; q.textAlign = 'center';
    for (let k = 0; k < 10; k++) q.fillText(String(k + 1), 40 + k * 94 + 47, 180);
    q.fillStyle = 'rgba(160,200,255,0.6)'; q.font = '500 34px "Inter", sans-serif'; q.fillText('STARLITE LANES  ·  OPEN 10 AM', w / 2, 470);
  });
  const monTex = monTexFor(7);
  // lane 7's own screen: CLOSED… until the strike — then a STRIKE! with a turning sunburst, an X in the first frame
  const sc7 = document.createElement('canvas'); sc7.width = 1024; sc7.height = 576;
  const tex7 = new THREE.CanvasTexture(sc7); tex7.colorSpace = THREE.SRGBColorSpace; tex7.anisotropy = 8;
  let mode7 = '';
  const screen7 = {
    tex: tex7,
    set(mode, t = 0) {
      const key = mode === 'strike' ? 'strike' + Math.round(t * 24) : mode;
      if (key === mode7) return; mode7 = key;
      const q = sc7.getContext('2d'), w = 1024, h = 576;
      q.drawImage(monTex.image, 0, 0);
      if (mode !== 'strike') { tex7.needsUpdate = true; return; }
      q.fillStyle = '#071a4a'; q.fillRect(0, 0, w, h);
      q.save(); q.translate(w / 2, h * 0.5); q.rotate(t * 0.9);
      for (let k = 0; k < 18; k++) { q.rotate(Math.PI * 2 / 18); q.fillStyle = k % 2 ? 'rgba(255,190,40,0.55)' : 'rgba(255,90,40,0.45)'; q.beginPath(); q.moveTo(0, 0); q.lineTo(900, -90); q.lineTo(900, 90); q.closePath(); q.fill(); }
      q.restore();
      const pop = 1 + 0.35 * Math.exp(-t * 7) * Math.cos(t * 18);
      const flash = t < 1.2 ? (Math.floor(t * 7) % 2 ? 1 : 0.75) : 1;
      q.save(); q.translate(w / 2, h * 0.47); q.scale(pop, pop); q.rotate(-0.06);
      q.font = 'italic 900 210px "Inter", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle';
      q.lineWidth = 26; q.strokeStyle = '#1a0630'; q.strokeText('STRIKE!', 0, 0);
      const gr = q.createLinearGradient(0, -90, 0, 90); gr.addColorStop(0, `rgba(255,250,${Math.round(200 * flash)},1)`); gr.addColorStop(0.5, '#ffd23a'); gr.addColorStop(1, '#ff6a1a');
      q.fillStyle = gr; q.fillText('STRIKE!', 0, 0); q.restore();
      q.fillStyle = '#ffd640'; q.font = '800 54px "Inter", sans-serif'; q.textAlign = 'left'; q.textBaseline = 'middle'; q.fillText('LANE 7', 34, 52);
      // the score grid along the bottom, an X in the first frame
      q.fillStyle = 'rgba(7,26,74,0.85)'; q.fillRect(30, 440, w - 60, 110);
      q.strokeStyle = 'rgba(200,220,255,0.9)'; q.lineWidth = 3;
      for (let k = 0; k < 10; k++) { q.strokeRect(40 + k * 94, 450, 94, 90); q.strokeRect(40 + k * 94 + 47, 450, 47, 40); }
      q.strokeStyle = '#ff3a5a'; q.lineWidth = 7; q.beginPath(); q.moveTo(40 + 47 + 10, 458); q.lineTo(40 + 94 - 10, 482); q.moveTo(40 + 94 - 10, 458); q.lineTo(40 + 47 + 10, 482); q.stroke();
      // sparkles
      for (let k = 0; k < 14; k++) { const a = k * 2.4 + t * 1.3, r = 230 + 60 * Math.sin(k * 1.7 + t * 3); const x = w / 2 + Math.cos(a) * r * 1.6, y = h * 0.47 + Math.sin(a) * r * 0.62; const z = 10 + 8 * Math.sin(t * 9 + k);
        q.fillStyle = '#fffbe0'; q.beginPath(); q.moveTo(x, y - z); q.lineTo(x + z * 0.25, y); q.lineTo(x, y + z); q.lineTo(x - z * 0.25, y); q.closePath(); q.fill(); q.beginPath(); q.moveTo(x - z, y); q.lineTo(x, y + z * 0.25); q.lineTo(x + z, y); q.lineTo(x, y - z * 0.25); q.closePath(); q.fill(); }
      tex7.needsUpdate = true;
    },
  };
  let monK = 0;
  for (const xc of [laneX(5) + LANE.pitch / 2, laneX(7) + LANE.pitch / 2, laneX(9)]) {
    for (const s of [-1, 1]) {
      const mon = sh(new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.58, 0.08, 3, 0.02), new THREE.MeshStandardMaterial({ color: lin(0.03, 0.03, 0.035), roughness: 0.5 })));
      mon.position.set(xc + s * 0.52, 2.45, 0.9); mon.rotation.x = -0.12; g.add(mon);
      const laneN = 5 + monK, is7 = monK++ === 2;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.506), new THREE.MeshBasicMaterial({ map: is7 ? tex7 : monTexFor(laneN), toneMapped: false }));
      scr.material.color.setScalar(1.4);
      scr.position.set(0, 0, 0.041); mon.add(scr);
    }
    const rod = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, ROOM.ceil - 2.74, 10), chrome)); rod.position.set(xc, (ROOM.ceil + 2.74) / 2, 0.9); g.add(rod);
  }
  // neon: the name and a rocket on the back wall, a pin and BOWL on the left wall, a ringed planet on the right
  const nameT = neonTex(2048, 640, (q, tube, text) => {
    text('Starlite', 760, 230, 'italic 700 250px "DejaVu Serif", serif', '#ff2a9a', 16);
    text('L A N E S', 760, 480, '800 150px "Inter", sans-serif', '#22d8ff', 14);
    // the rocket climbing to the right of the name
    tube('#ffd23a', 12, () => { q.beginPath(); q.moveTo(1500, 520); q.bezierCurveTo(1620, 420, 1700, 300, 1760, 140); });
    tube('#ffffff', 12, () => { q.beginPath(); q.save(); q.translate(1790, 120); q.rotate(0.35); q.moveTo(-40, 70); q.lineTo(-40, -40); q.quadraticCurveTo(0, -130, 40, -40); q.lineTo(40, 70); q.closePath(); q.moveTo(-40, 40); q.lineTo(-80, 100); q.lineTo(-40, 80); q.moveTo(40, 40); q.lineTo(80, 100); q.lineTo(40, 80); q.restore(); });
    tube('#ffd23a', 10, () => { q.beginPath(); for (const [x, y] of [[1440, 120], [1900, 420], [1350, 560]]) { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; q.moveTo(x - Math.cos(a) * 30, y - Math.sin(a) * 30); q.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); } } });
  });
  const name = neonSign(nameT, 3.6, 1.125, 3.2); name.position.set(-0.6, 2.45, ROOM.zBack - 0.03); name.rotation.y = Math.PI; g.add(name);
  const bowlT = neonTex(1024, 1024, (q, tube, text) => {
    tube('#ff5a1e', 16, () => { q.beginPath(); q.moveTo(512, 120); q.bezierCurveTo(600, 120, 600, 260, 560, 330); q.bezierCurveTo(680, 420, 700, 620, 620, 760); q.quadraticCurveTo(512, 820, 404, 760); q.bezierCurveTo(324, 620, 344, 420, 464, 330); q.bezierCurveTo(424, 260, 424, 120, 512, 120); });
    tube('#ff2a4a', 12, () => { q.beginPath(); q.moveTo(470, 300); q.lineTo(554, 300); q.moveTo(462, 340); q.lineTo(562, 340); });
    text('BOWL', 512, 920, '800 190px "Inter", sans-serif', '#ff3a7a', 14);
  });
  const bowl = neonSign(bowlT, 1.6, 1.6, 3.0); bowl.position.set(ROOM.x0 + 0.03, 2.1, -1.0); bowl.rotation.y = Math.PI / 2; g.add(bowl);
  const satT = neonTex(1024, 768, (q, tube, text) => {
    tube('#b04aff', 16, () => { q.beginPath(); q.arc(512, 384, 190, 0, TAU); });
    tube('#22d8ff', 14, () => { q.beginPath(); q.ellipse(512, 384, 380, 90, -0.3, 0, TAU); });
    tube('#ffd23a', 10, () => { q.beginPath(); for (const [x, y] of [[150, 120], [880, 650], [860, 140]]) { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; q.moveTo(x - Math.cos(a) * 26, y - Math.sin(a) * 26); q.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); } } });
  });
  const sat = neonSign(satT, 1.8, 1.35, 3.0); sat.position.set(ROOM.x1 - 0.03, 2.2, -2.5); sat.rotation.y = -Math.PI / 2; g.add(sat);
  const exitT = canvasTex(256, 96, (q, w, h) => { q.fillStyle = '#0a3a14'; q.fillRect(0, 0, w, h); q.fillStyle = '#7dff9a'; q.font = '800 64px "Inter", sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('EXIT', w / 2, h / 2 + 2); });
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ map: exitT, toneMapped: false })); exit.material.color.setScalar(2.2);
  exit.position.set(3.4, 2.7, ROOM.zBack - 0.02); exit.rotation.y = Math.PI; g.add(exit);
  // the wall clock on the back wall: seven o'clock
  const clockT = canvasTex(512, 512, (q, w, h) => {
    q.fillStyle = '#f4efe2'; q.beginPath(); q.arc(256, 256, 250, 0, TAU); q.fill();
    q.strokeStyle = '#111'; q.lineWidth = 10; q.beginPath(); q.arc(256, 256, 236, 0, TAU); q.stroke();
    q.fillStyle = '#111';
    for (let k = 0; k < 60; k++) { const a = k / 60 * TAU, r0 = k % 5 ? 214 : 196; q.save(); q.translate(256, 256); q.rotate(a); q.fillRect(-(k % 5 ? 2 : 5), -224, k % 5 ? 4 : 10, 224 - r0); q.restore(); }
    q.font = '700 30px "Inter", sans-serif'; q.textAlign = 'center'; q.fillText('STARLITE', 256, 170);
    const hand = (a, len, wd) => { q.save(); q.translate(256, 256); q.rotate(a); q.fillRect(-wd / 2, -len, wd, len + 24); q.restore(); };
    hand(TAU * 7 / 12 + 0.003, 130, 14); hand(0.03, 190, 9);
    q.fillStyle = '#c4161c'; q.save(); q.translate(256, 256); q.rotate(1.9); q.fillRect(-2, -205, 4, 230); q.restore();
    q.beginPath(); q.arc(256, 256, 12, 0, TAU); q.fill();
  });
  const clock = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 48), [new THREE.MeshStandardMaterial({ color: lin(0.7, 0.7, 0.72), metalness: 1, roughness: 0.25 }), new THREE.MeshStandardMaterial({ map: clockT, roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x111111 })]));
  clock.rotation.x = Math.PI / 2; clock.rotation.y = 0; clock.position.set(2.2, 2.55, ROOM.zBack - 0.03); clock.rotation.z = Math.PI; g.add(clock);
  screen7.set('closed');
  return { group: g, floors, laneMat, downlights, mask, muralMat, carpet, kickL: kicks[2], kickR: kicks[3], screen7 };
}
