// TEASPOON-1 (티스푼 1호): a two-stage stainless-steel rocket, 73 m tall and 6 m across (rocket-local metres, y up
// from the bottom of the booster's skirt). The hull is welded rings of steel sheet — each ring a slightly different
// sheen, staggered vertical seams, the sheets a little pillowed between the welds — frosted over the cryogenic
// tanks until lift-off and sooty round the engines. Nine sea-level engines under a heat shield, four carbon landing
// legs folded flat on the skirt, four grid fins folded on the black interstage; the ship on top with its ogive nose,
// the cargo door, a porthole and the name. Legs and fins deploy (pose()) for the booster's landing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { lin } from '../../film2/surface/props.js';
import * as LL from './layout.js';

const TAU = Math.PI * 2;
const CIRC = TAU * LL.R;

// a surface of revolution: x = r cos a, z = r sin a (a from +x towards +z); uv = (a / 2π, y in metres)
export function revolve(profile, seg = 128) {
  const n = profile.length, pos = [], uv = [], idx = [];
  for (let j = 0; j <= seg; j++) {
    const a = j / seg * TAU, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < n; i++) { const [r, y] = profile[i]; pos.push(r * c, y, r * s); uv.push(j / seg, y); }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = (j + 1) * n + i;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// a teaspoon in silhouette (the mission mark): bowl at (cx, cy), handle up and to the right
function drawSpoon(c, cx, cy, s, ang) {
  c.save(); c.translate(cx, cy); c.rotate(ang); c.scale(s, s);
  c.beginPath(); c.ellipse(0, 0, 0.34, 0.5, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(-0.07, -0.42); c.bezierCurveTo(-0.06, -0.8, -0.1, -1.3, -0.13, -1.95); c.quadraticCurveTo(0, -2.1, 0.13, -1.95);
  c.bezierCurveTo(0.1, -1.3, 0.06, -0.8, 0.07, -0.42); c.closePath(); c.fill();
  c.restore();
}

// decals (alpha = black paint): the booster's name, up the side; the ship's name, the mark, the door, the porthole
function boosterDecal() {
  return canvasTex(256, 2048, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2);
    c.fillStyle = '#000'; c.font = '900 190px "Inter Display", "Inter", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if ('letterSpacing' in c) c.letterSpacing = '18px';
    c.fillText('TEASPOON-1', 0, 8);
    c.restore();
  }, { srgb: false });
}
function shipDecal() {
  return canvasTex(1024, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#000';
    c.font = '700 168px "WenQuanYi Zen Hei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('티스푼 1호', w / 2, 170);
    c.font = '800 64px "Inter Display", "Inter", sans-serif';
    if ('letterSpacing' in c) c.letterSpacing = '10px';
    c.fillText('TEASPOON-1', w / 2, 318);
    drawSpoon(c, w / 2 - 6, 700, 150, 0.55);
  }, { srgb: false });
}

// ── the hull material: welded stainless rings, pillowing, frost bands, soot, a painted decal ──
function hullMat(key, { bands, decal, dec }) {
  const U = {
    uFrost: { value: 1 }, uSoot: { value: 0.15 }, uBands: { value: new THREE.Vector4(...bands[0]) }, uBands2: { value: new THREE.Vector4(...bands[1]) },
    tDecal: { value: decal }, uDec: { value: new THREE.Vector4(...dec) }, uDecU0: { value: (LL.FACE / TAU + 1) % 1 },
    uHull: { value: 1 },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1.0, roughness: 0.3 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec2 vHU; varying vec3 vTanV, vUpV;\n' + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
      vHU = uv;
      float aH = uv.x * 6.2831853;
      vTanV = normalize((modelViewMatrix * vec4(-sin(aH), 0.0, cos(aH), 0.0)).xyz);
      vUpV = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`);
    sh.fragmentShader = /* glsl */`
      varying vec2 vHU; varying vec3 vTanV, vUpV;
      uniform float uFrost, uSoot, uDecU0, uHull; uniform vec4 uBands, uBands2, uDec; uniform sampler2D tDecal;
      ${NOISE_GLSL}
      const float CIRC = ${CIRC.toFixed(4)};
      float hullFrost(vec2 hp){
        // tank bands with ragged edges, patchy, streaked down by the wind of the venting
        float e = 0.45 * gnoise(vec2(hp.x * 0.9, 3.1)) + 0.25 * gnoise(vec2(hp.x * 3.3, 7.7));
        float b1 = smoothstep(uBands.x + e - 0.2, uBands.x + e + 0.2, hp.y) * (1.0 - smoothstep(uBands.y + e - 0.2, uBands.y + e + 0.2, hp.y));
        float b2 = smoothstep(uBands.z + e - 0.2, uBands.z + e + 0.2, hp.y) * (1.0 - smoothstep(uBands.w + e - 0.2, uBands.w + e + 0.2, hp.y));
        float b3 = smoothstep(uBands2.x + e - 0.2, uBands2.x + e + 0.2, hp.y) * (1.0 - smoothstep(uBands2.y + e - 0.2, uBands2.y + e + 0.2, hp.y));
        float band = max(max(b1, b2), b3);
        float patchy = smoothstep(0.32, 0.62, fbm2(vec2(hp.x * 0.35, hp.y * 0.12) + 4.0, 4) + 0.18 * gnoise(vec2(hp.x * 6.0, hp.y * 0.4)));
        float streak = 0.75 + 0.25 * gnoise(vec2(hp.x * 9.0, hp.y * 0.25));
        return band * clamp(patchy * streak * 1.25, 0.0, 1.0) * smoothstep(1.0 - uFrost, 1.0 - uFrost + 0.25, fbm2(hp * 0.21 + 9.0, 3) + 0.25);
      }
      ` + sh.fragmentShader
      .replace('#include <metalnessmap_fragment>', /* glsl */`#include <metalnessmap_fragment>
        vec2 hp = vec2(vHU.x * CIRC, vHU.y);
        // the rings (1.83 m) and their sheets (four per ring, seams staggered)
        float rk = floor(hp.y / 1.83), fy = fract(hp.y / 1.83);
        float sv = vHU.x * 4.0 + h12(vec2(rk, 3.7));
        float sk = floor(sv), fv = fract(sv);
        float sheet = h12(vec2(rk, sk) + 0.37);
        float dy = min(fy, 1.0 - fy) * 1.83, dx = min(fv, 1.0 - fv) * CIRC * 0.25;
        float weld = (1.0 - smoothstep(0.004, 0.016, dy)) * uHull, wv = (1.0 - smoothstep(0.003, 0.012, dx)) * uHull;
        // brushed sheet steel: each sheet its own sheen and tint; welds darker and rougher, with a heat tint beside
        roughnessFactor = mix(0.2, 0.34, sheet) + 0.05 * gnoise(hp * vec2(0.4, 3.0)) + 0.25 * max(weld, wv);
        diffuseColor.rgb = vec3(0.60, 0.58, 0.555) * (0.94 + 0.1 * sheet) * mix(1.0, 0.72, max(weld, wv));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.97, 0.86), (1.0 - smoothstep(0.016, 0.06, dy)) * (1.0 - weld) * 0.6 * uHull);
        metalnessFactor = 1.0;
        // soot: low on the skirt, streaked upwards by the base flow
        float soot = uSoot * (1.0 - smoothstep(0.0, 7.0 + 3.0 * gnoise(vec2(hp.x * 0.5, 1.3)), hp.y)) * (0.55 + 0.45 * fbm2(vec2(hp.x * 1.3, hp.y * 0.2), 3));
        soot = clamp(soot + uSoot * 0.35 * smoothstep(0.55, 0.9, fbm2(vec2(hp.x * 2.0, hp.y * 0.05) + 2.0, 3)), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.03, 0.028), soot * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.7, soot); metalnessFactor = mix(metalnessFactor, 0.25, soot);
        // frost over the tanks: white, rough, not metallic
        float fr = hullFrost(hp) * uHull;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.9) * (0.9 + 0.1 * vnoise(hp * 7.0)), fr);
        roughnessFactor = mix(roughnessFactor, 0.82, fr); metalnessFactor = mix(metalnessFactor, 0.0, fr);
        // the painted decal (black, satin)
        float du = (fract(vHU.x - uDecU0 + 0.5) - 0.5) * CIRC;
        vec2 dc = vec2(0.5 - (du - uDec.x) / uDec.z, (hp.y - uDec.y) / uDec.w);
        if (dc.x > 0.0 && dc.x < 1.0 && dc.y > 0.0 && dc.y < 1.0) {
          float pa = texture2D(tDecal, vec2(dc.x, dc.y)).a * (1.0 - 0.7 * fr);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), pa);
          roughnessFactor = mix(roughnessFactor, 0.42, pa); metalnessFactor = mix(metalnessFactor, 0.0, pa);
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        {
          // oil-canning: each sheet bulges a little between its welds; a long, faint waviness over the whole hull
          vec2 hq = vec2(vHU.x * CIRC, vHU.y);
          float ry = fract(hq.y / 1.83), rx = fract(vHU.x * 4.0 + h12(vec2(floor(hq.y / 1.83), 3.7)));
          vec2 g = vec2(cos(3.14159 * rx) * sin(3.14159 * ry) * 3.14159 / (CIRC * 0.25), sin(3.14159 * rx) * cos(3.14159 * ry) * 3.14159 / 1.83) * 0.05;
          float e = 0.3, s = 0.45;
          float n0 = gnoise(hq * s), nx = gnoise((hq + vec2(e, 0.0)) * s), ny = gnoise((hq + vec2(0.0, e)) * s);
          g += vec2(nx - n0, ny - n0) / e * 0.012;
          normal = normalize(normal - (vTanV * g.x + vUpV * g.y) * uHull);
        }`);
  };
  m.customProgramCacheKey = () => 'tsp-hull-' + key;
  m.userData.U = U;
  return m;
}

// a box in a merged lattice
function boxAt(list, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const b = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  b.translate(x, y, z); list.push(b);
}

// a grid fin: an open frame crossed by thin plates at ±45° (local: x tangent, y from the hinge outwards, z normal)
function gridFinGeo() {
  const F = LL.FINS, list = [], t = 0.035;
  boxAt(list, F.w, 0.07, F.d, 0, F.h, 0); boxAt(list, F.w, 0.09, F.d, 0, 0.05, 0);
  boxAt(list, 0.07, F.h, F.d, -F.w / 2, F.h / 2, 0); boxAt(list, 0.07, F.h, F.d, F.w / 2, F.h / 2, 0);
  // the lattice: plates along the two diagonals, clipped to the frame by sizing each to its chord
  const step = 0.16;
  for (const sgn of [1, -1]) for (let c = -F.w - F.h; c <= F.w + F.h; c += step) {
    // line y = sgn * x + c inside [-w/2, w/2] × [0, h]
    const xs = [];
    for (const x of [-F.w / 2, F.w / 2]) { const y = sgn * x + c; if (y >= 0 && y <= F.h) xs.push([x, y]); }
    for (const y of [0, F.h]) { const x = (y - c) * sgn; if (x >= -F.w / 2 && x <= F.w / 2) xs.push([x, y]); }
    if (xs.length < 2) continue;
    const [p, q] = xs; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.05) continue;
    boxAt(list, L, t, F.d * 0.96, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0, 0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]));
  }
  // the root fitting and actuator housing
  boxAt(list, 0.5, 0.28, 0.45, 0, -0.12, -0.12);
  return mergeGeometries(list, false);
}

// a landing leg: a tapered carbon box with a footpad at its end (local: y along the leg from the hinge, z outwards)
function legGeo() {
  const L = LL.LEGS.len, list = [];
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 8, 1); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5, w = THREE.MathUtils.lerp(0.95, 0.6, y), d = THREE.MathUtils.lerp(0.55, 0.36, y);
    p.setXYZ(i, p.getX(i) * w, y * L, p.getZ(i) * d + d / 2);
  }
  g.computeVertexNormals();
  return g;
}

export function buildRocket() {
  const g = new THREE.Group(); g.name = 'teaspoon-1';
  const booster = new THREE.Group(); booster.name = 'booster'; g.add(booster);
  const ship = new THREE.Group(); ship.name = 'ship'; g.add(ship);
  const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const B = LL.BOOSTER, I = LL.INTER, S = LL.SHIP, R = LL.R;

  // hulls
  const bMat = hullMat('booster', { bands: [[3.6, 18.6, 19.6, 42.6], [-9, -9, 0, 0]], decal: boosterDecal(), dec: [0, 15.0, 1.9, 15.2] });
  const bHull = sh(new THREE.Mesh(revolve([[R, B.y0], [R, B.y1]], 160), bMat)); booster.add(bHull);
  // the raceway: a cable tunnel up one side
  const rw = new THREE.Mesh(new THREE.BoxGeometry(0.42, B.y1 - 3, 0.24), new THREE.MeshStandardMaterial({ color: lin(0.55, 0.54, 0.52), metalness: 0.9, roughness: 0.38 }));
  { const a = LL.FACE + 1.9; rw.position.set(Math.cos(a) * (R + 0.1), (B.y1 + 3) / 2, Math.sin(a) * (R + 0.1)); rw.rotation.y = -a; }
  booster.add(sh(rw));
  // the interstage: black composite, a seam ring and vents
  const carbon = new THREE.MeshStandardMaterial({ color: lin(0.04, 0.04, 0.042), roughness: 0.55, metalness: 0.15 });
  carbon.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec2 vHU;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHU = uv;');
    s.fragmentShader = 'varying vec2 vHU;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
      vec2 hp = vec2(vHU.x * ${CIRC.toFixed(3)}, vHU.y);
      float weave = 0.5 + 0.5 * sin(hp.x * 260.0) * sin(hp.y * 260.0);
      roughnessFactor = 0.42 + 0.12 * weave + 0.1 * fbm2(hp * 0.8, 3);
      diffuseColor.rgb *= 0.85 + 0.3 * fbm2(hp * 0.5 + 3.0, 3);`);
  };
  carbon.customProgramCacheKey = () => 'tsp-carbon';
  booster.add(sh(new THREE.Mesh(revolve([[R + 0.012, I.y0], [R + 0.012, I.y1]], 160), carbon)));
  const ringMat = new THREE.MeshStandardMaterial({ color: lin(0.5, 0.49, 0.47), metalness: 1, roughness: 0.35 });
  booster.add(sh(new THREE.Mesh(revolve([[R + 0.03, I.y0 - 0.12], [R + 0.05, I.y0 - 0.06], [R + 0.05, I.y0 + 0.06], [R + 0.03, I.y0 + 0.12]], 160), ringMat)));

  // the ship: cylinder, a tangent ogive nose with a rounded tip
  const shipProfile = [[R, S.y0], [R, S.yCyl]];
  { const Ln = S.y1 - S.yCyl, rho = (R * R + Ln * Ln) / (2 * R);
    for (let k = 1; k <= 40; k++) { const x = k / 40 * Ln * 0.985; const r = Math.sqrt(rho * rho - x * x) + R - rho; shipProfile.push([Math.max(r, 0.0), S.yCyl + x]); }
    shipProfile.push([0, S.y1]); }
  const sMat = hullMat('ship', { bands: [[48.5, 54.5, 55.4, 59.8], [-9, -9, 0, 0]], decal: shipDecal(), dec: [0, 53.4, 6.6, 6.6] });
  ship.add(sh(new THREE.Mesh(revolve(shipProfile, 160), sMat)));
  // the cargo door's outline and the porthole beside it (thin raised frames)
  {
    const dm = new THREE.MeshStandardMaterial({ color: lin(0.42, 0.41, 0.4), metalness: 1, roughness: 0.4 });
    const a = LL.FACE + 1.38, c = Math.cos(a), s = Math.sin(a);
    const door = new THREE.Group(); door.position.set(c * R, 55.6, s * R); door.rotation.y = -a + Math.PI / 2; ship.add(door);
    const W = 2.9, H = 3.6, t = 0.05;
    for (const [w, h, x, y] of [[W, t, 0, H / 2], [W, t, 0, -H / 2], [t, H, W / 2, 0], [t, H, -W / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), dm); b.position.set(x, y, 0.0); door.add(b);
    }
    // the porthole: a chrome ring with dark glass
    const a2 = LL.FACE - 1.12, c2 = Math.cos(a2), s2 = Math.sin(a2);
    const ph = new THREE.Group(); ph.position.set(c2 * (R + 0.01), 57.4, s2 * (R + 0.01)); ph.rotation.y = -a2 + Math.PI / 2; ship.add(ph);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 12, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.15 }));
    ph.add(ring);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.44, 48), new THREE.MeshStandardMaterial({ color: lin(0.02, 0.025, 0.03), metalness: 0.2, roughness: 0.05 }));
    glass.position.z = -0.02; ph.add(glass);
  }
  // the ship's engines (hidden in the interstage while stacked): three vacuum bells
  {
    const bell = [];
    for (let k = 0; k <= 24; k++) { const s = k / 24; bell.push([0.32 + (LL.SHIP_ENG.rExit - 0.32) * (1 - Math.pow(1 - s, 2.4)), S.y0 + 0.2 - s * LL.SHIP_ENG.len]); }
    const bg = revolve(bell.reverse(), 48);
    const bm = new THREE.MeshStandardMaterial({ color: lin(0.2, 0.17, 0.15), metalness: 0.85, roughness: 0.4, side: THREE.DoubleSide });
    for (const [x, z] of LL.SHIP_ENG.pos) { const m = sh(new THREE.Mesh(bg, bm)); m.position.set(x, 0, z); ship.add(m); }
    ship.add(sh(new THREE.Mesh(new THREE.CircleGeometry(R - 0.02, 64).rotateX(Math.PI / 2).translate(0, S.y0 + 0.25, 0), new THREE.MeshStandardMaterial({ color: lin(0.1, 0.1, 0.1), roughness: 0.7 }))));
  }

  // the booster's engines: bells under a heat shield
  const E = LL.ENG;
  const bellProf = [];
  for (let k = 0; k <= 28; k++) { const s = k / 28; bellProf.push([E.rThroat + (E.rExit - E.rThroat) * (1 - Math.pow(1 - s, 2.2)), E.yTop - s * (E.yTop - E.yExit)]); }
  const bellGeo = revolve(bellProf.slice().reverse(), 48);
  const bellOut = new THREE.MeshStandardMaterial({ color: lin(0.2, 0.18, 0.17), metalness: 0.9, roughness: 0.38, side: THREE.FrontSide });
  bellOut.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vBy;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBy = position.y;');
    s.fragmentShader = 'varying float vBy;\n' + s.fragmentShader.replace('#include <metalnessmap_fragment>', /* glsl */`#include <metalnessmap_fragment>
      float sb = clamp((${E.yTop.toFixed(2)} - vBy) / ${(E.yTop - E.yExit).toFixed(2)}, 0.0, 1.0);
      // heat tint: straw and blue near the throat, dark at the lip
      vec3 tint = mix(vec3(0.55, 0.42, 0.25), vec3(0.22, 0.25, 0.42), smoothstep(0.15, 0.45, sb));
      diffuseColor.rgb = mix(tint, vec3(0.13, 0.12, 0.115), smoothstep(0.4, 0.8, sb));`);
  };
  bellOut.customProgramCacheKey = () => 'tsp-bell';
  const bellIn = new THREE.MeshStandardMaterial({ color: lin(0.05, 0.045, 0.04), metalness: 0.4, roughness: 0.75, side: THREE.BackSide, emissive: new THREE.Color(1.0, 0.55, 0.22), emissiveIntensity: 0 });
  const engines = new THREE.Group(); booster.add(engines);
  for (const [x, z] of E.pos) {
    const o = sh(new THREE.Mesh(bellGeo, bellOut)); o.position.set(x, 0, z); engines.add(o);
    const i = new THREE.Mesh(bellGeo, bellIn); i.position.set(x, 0, z); engines.add(i);
  }
  // heat shield (dark, ablative) and the skirt's lip
  const shield = sh(new THREE.Mesh(new THREE.RingGeometry(0.1, R - 0.01, 96).rotateX(Math.PI / 2).translate(0, 0.18, 0), new THREE.MeshStandardMaterial({ color: lin(0.07, 0.065, 0.06), roughness: 0.9, side: THREE.DoubleSide })));
  booster.add(shield);

  // landing legs, folded flat on the skirt (pivot: hinge at the bottom; local z outwards, y along the hull)
  const legMat = new THREE.MeshStandardMaterial({ color: lin(0.035, 0.035, 0.038), roughness: 0.42, metalness: 0.2 });
  const footMat = new THREE.MeshStandardMaterial({ color: lin(0.75, 0.75, 0.73), roughness: 0.4, metalness: 0.7 });
  const lg = legGeo();
  const legs = LL.LEGS.az.map((a) => {
    const base = new THREE.Group(); base.position.set(Math.cos(a) * (R + 0.02), LL.LEGS.yHinge, Math.sin(a) * (R + 0.02));
    base.rotation.y = -a + Math.PI / 2;   // local z = radial outwards
    const pivot = new THREE.Group(); base.add(pivot);
    pivot.add(sh(new THREE.Mesh(lg, legMat)));
    const foot = sh(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 0.85), footMat)); foot.position.set(0, LL.LEGS.len - 0.1, 0.32); pivot.add(foot);
    // the telescoping strut: from the hull to 55 % along the leg
    const strut = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 12), footMat)); base.add(strut);
    booster.add(base);
    return { base, pivot, strut };
  });
  // grid fins, folded up on the interstage (pivot: hinge; local y outwards when deployed, up when folded)
  const finMat = new THREE.MeshStandardMaterial({ color: lin(0.2, 0.2, 0.21), roughness: 0.5, metalness: 0.85 });
  const fg = gridFinGeo();
  const fins = LL.FINS.az.map((a) => {
    const base = new THREE.Group(); base.position.set(Math.cos(a) * (R + 0.2), LL.FINS.y, Math.sin(a) * (R + 0.2));
    base.rotation.y = -a + Math.PI / 2;
    const pivot = new THREE.Group(); base.add(pivot);
    pivot.add(sh(new THREE.Mesh(fg, finMat)));
    booster.add(base);
    return { base, pivot };
  });

  const hulls = [bMat, sMat];
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  return {
    group: g, booster, ship, engines, bellIn, legs, fins, hulls,
    // state: { frost, soot, legs (0 folded … 1 down), fins (0 … 1), heat (engine interiors glowing, 0 … 1) }
    pose(st) {
      for (const m of hulls) { m.userData.U.uFrost.value = st.frost ?? 1; }
      bMat.userData.U.uSoot.value = st.soot ?? 0.15;
      sMat.userData.U.uSoot.value = 0;
      bellIn.emissiveIntensity = 30 * (st.heat ?? 0);
      const kl = st.legs ?? 0, kf = st.fins ?? 0;
      for (const L of legs) {
        L.pivot.rotation.x = LL.LEGS.deploy * kl;
        // strut: from the hull 5 m above the hinge to 55 % along the leg
        _a.set(0, 5.0, 0.05);
        _b.set(0, LL.LEGS.len * 0.55, 0.3).applyEuler(L.pivot.rotation);
        const d = _b.clone().sub(_a), len = d.length();
        L.strut.position.copy(_a).addScaledVector(d, 0.5);
        L.strut.scale.set(1, len, 1);
        L.strut.quaternion.setFromUnitVectors(_up, d.normalize());
        L.strut.visible = kl > 0.02;
      }
      for (const f of fins) f.pivot.rotation.x = (Math.PI / 2) * kf;
    },
  };
}
