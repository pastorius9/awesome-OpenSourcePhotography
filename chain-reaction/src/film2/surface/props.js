// Small-scale props (centimetres): porcelain tea set, twin-bell alarm clock, books, teaspoon, pencil, the brass desk
// orrery (also built at cosmic scale in the space set), the moth. All geometry and textures are generated here.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from '../glsl.js';

export const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const TAU = Math.PI * 2;

export function latheGeo(profile, seg = 96) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg);
}
// smooth profile through control points (Catmull-Rom), n samples
export function smoothProfile(pts, n = 64) {
  const c = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
  return c.getSpacedPoints(n).map(v => [v.x, v.y]);
}
// tube along a curve with radius r(t)
export function tubeGeo(curve, segs, r, radial = 16, rFn = null) {
  const g = new THREE.TubeGeometry(curve, segs, r, radial, false);
  if (rFn) {
    // scale each ring about its centre
    const p = g.attributes.position, ring = radial + 1;
    for (let i = 0; i <= segs; i++) {
      const c = curve.getPointAt(i / segs), k = rFn(i / segs);
      for (let j = 0; j < ring; j++) {
        const idx = i * ring + j;
        p.setXYZ(idx, c.x + (p.getX(idx) - c.x) * k, c.y + (p.getY(idx) - c.y) * k, c.z + (p.getZ(idx) - c.z) * k);
      }
    }
    g.computeVertexNormals();
  }
  return g;
}
export function mergeAll(list) {
  const clean = list.map(g => { const n = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; });
  return mergeGeometries(clean, false);
}
function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; }

// ── canvas textures ──
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ── porcelain (white glaze, cobalt band with a vine, gold rim), decoration by object-space height ──
export function porcelain({ band = null, gold = null, vine = 10, tint = lin(0.94, 0.93, 0.90) } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.05, sheen: 0.25, sheenColor: new THREE.Color(0.9, 0.92, 1.0) });
  const U = { uBand: { value: new THREE.Vector2(band ? band[0] : -1e3, band ? band[1] : -1e3) }, uGold: { value: new THREE.Vector2(gold ? gold[0] : -1e3, gold ? gold[1] : -1e3) }, uVine: { value: vine } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = 'uniform vec2 uBand, uGold; uniform float uVine; varying vec3 vLoc;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        float ang = atan(vLoc.z, vLoc.x);
        float bw = uBand.y - uBand.x, yc = (uBand.x + uBand.y) * 0.5;
        float inBand = smoothstep(0.0, 0.02, vLoc.y - uBand.x) * smoothstep(0.0, 0.02, uBand.y - vLoc.y);
        // vine: a wave with leaves and dots, painted in cobalt; thin lines at the band edges
        float wave = yc + bw * 0.22 * sin(ang * uVine);
        float stem = 1.0 - smoothstep(0.012, 0.03, abs(vLoc.y - wave) * (6.0 / max(bw, 0.1)) * 0.2);
        float ph = fract(ang * uVine / 6.2831853 * 2.0);
        vec2 lp = vec2((ph - 0.5) * 6.2831853 / uVine * 2.0 * length(vLoc.xz), vLoc.y - wave - bw * 0.18 * sign(sin(ang * uVine * 1.0)));
        float leaf = 1.0 - smoothstep(0.75, 1.0, length(lp / vec2(bw * 0.28, bw * 0.12)));
        float dots = 1.0 - smoothstep(0.6, 1.0, length(vec2((fract(ang * uVine / 3.1415927 + 0.25) - 0.5) * 6.2831853 / uVine * length(vLoc.xz) * 0.5, vLoc.y - yc + bw * 0.3 * sin(ang * uVine))) / (bw * 0.07));
        float edges = (1.0 - smoothstep(0.0, 0.03, abs(vLoc.y - uBand.x - 0.02))) + (1.0 - smoothstep(0.0, 0.03, abs(vLoc.y - uBand.y + 0.02)));
        float paint = clamp(inBand * max(max(stem, leaf), dots * 0.9) + edges * step(-100.0, uBand.x), 0.0, 1.0);
        paint *= 0.75 + 0.25 * vnoise(vLoc.xy * 30.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.07, 0.36), paint);
        float goldM = smoothstep(0.0, 0.01, vLoc.y - uGold.x) * smoothstep(0.0, 0.01, uGold.y - vLoc.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.32), goldM);
      `)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, goldM);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, goldM);');
  };
  m.customProgramCacheKey = () => 'porcelain';
  return m;
}

// ── teacup + saucer + tea (cup rim at y = rimY, rim radius rimR) ──
export function teacup({ rimR = 4.45, rimY = 6.85, saucerR = 7.6 } = {}) {
  const g = new THREE.Group(); g.name = 'teacup';
  const sauY = 0.0;
  // saucer: thin, with a raised rim and a well
  const sp = smoothProfile([[0.001, 0.05], [2.4, 0.0], [3.0, 0.38], [3.6, 0.36], [5.6, 0.75], [7.2, 1.35], [saucerR, 1.55], [saucerR - 0.12, 1.62], [7.0, 1.48], [5.5, 0.95], [3.7, 0.56], [3.0, 0.55], [0.001, 0.52]], 90);
  const sau = shadowed(new THREE.Mesh(latheGeo(sp, 128), porcelain({ band: [1.05, 1.32], gold: [1.5, 1.7], vine: 14 })));
  sau.position.y = sauY; g.add(sau);
  // cup: foot ring, belly, flared rim; inner wall; thickness 0.22
  const y0 = 0.55, H = rimY - y0;
  const outer = [[0.001, y0 + 0.35], [2.0, y0 + 0.3], [2.25, y0 + 0.0], [2.5, y0 + 0.02], [2.7, y0 + 0.4], [3.4, y0 + 1.2], [4.0, y0 + 2.6], [4.2, y0 + 4.2], [4.32, y0 + 5.4], [rimR, rimY - y0 + y0]];
  const inner = [[rimR - 0.18, rimY - 0.04], [4.1, y0 + 5.3], [3.98, y0 + 4.1], [3.75, y0 + 2.5], [3.1, y0 + 1.15], [1.6, y0 + 0.62], [0.001, y0 + 0.55]];
  const po = smoothProfile(outer, 80), pi = smoothProfile(inner, 70);
  const prof = [...po, [rimR - 0.02, rimY + 0.04], [rimR - 0.11, rimY + 0.06], ...pi];
  const cupMat = porcelain({ band: [rimY - 1.85, rimY - 0.75], gold: [rimY - 0.06, rimY + 0.2], vine: 11 });
  const cup = shadowed(new THREE.Mesh(latheGeo(prof, 128), cupMat));
  g.add(cup);
  // handle: a loop on +x
  const hc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.05, y0 + 4.9, 0), new THREE.Vector3(5.4, y0 + 5.25, 0), new THREE.Vector3(6.55, y0 + 4.5, 0),
    new THREE.Vector3(6.55, y0 + 3.1, 0), new THREE.Vector3(5.6, y0 + 1.9, 0), new THREE.Vector3(3.75, y0 + 1.6, 0)]);
  const hg = tubeGeo(hc, 48, 0.36, 14, (t) => 1.0 - 0.25 * Math.sin(t * Math.PI));
  hg.scale(1, 1, 0.75);
  const handle = shadowed(new THREE.Mesh(hg, porcelain({})));
  g.add(handle);
  // tea: a dark, glossy liquid surface (ripples driven by uniforms)
  const teaY = rimY - 1.15;
  const teaR = 4.12;
  const teaU = { uTime: { value: 0 }, uRip: { value: 0 }, uRipT: { value: -10 }, uRipP: { value: new THREE.Vector2() } };
  const teaMat = new THREE.MeshPhysicalMaterial({ color: lin(0.20, 0.07, 0.018), roughness: 0.06, metalness: 0, envMapIntensity: 0.7 });
  teaMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, teaU);
    sh.vertexShader = 'varying vec3 vLoc; varying vec3 vTx, vTy, vTz;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position; vTx = normalize(mat3(modelViewMatrix) * vec3(1.0, 0.0, 0.0)); vTy = normalize(mat3(modelViewMatrix) * vec3(0.0, 1.0, 0.0)); vTz = normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0));');
    sh.fragmentShader = 'uniform float uTime, uRip, uRipT; uniform vec2 uRipP; varying vec3 vLoc; varying vec3 vTx, vTy, vTz;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', /* glsl */`
        {
          vec2 p = vLoc.xy;   // plane is rotated: local xy is the surface
          float e = 0.02;
          #define TEAH(q) (0.012 * (vnoise(q * 1.3 + vec2(uTime * 0.21, uTime * 0.13)) + vnoise(q * 2.1 - vec2(uTime * 0.17, -uTime * 0.11))) + uRip * 0.22 * sin(length(q - uRipP) * 7.0 - (uTime - uRipT) * 22.0) * exp(-length(q - uRipP) * 0.35) * exp(-max(0.0, uTime - uRipT) * 0.9) * smoothstep(0.0, 0.25, (uTime - uRipT) * 3.0 - length(q - uRipP) * 0.12))
          float h0 = TEAH(p), hx = TEAH(p + vec2(e, 0.0)), hy = TEAH(p + vec2(0.0, e));
          vec3 tn = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));
          normal = normalize(vTx * tn.x + vTy * tn.y + vTz * tn.z);
        }`);
  };
  teaMat.customProgramCacheKey = () => 'tea';
  const tea = new THREE.Mesh(new THREE.CircleGeometry(teaR, 96), teaMat);
  tea.rotation.x = -Math.PI / 2; tea.position.y = teaY; tea.receiveShadow = true;
  g.add(tea);
  return { group: g, cup, tea, teaU, teaY, teaR, rimR, rimY };
}

// ── teapot ──
export function teapot() {
  const g = new THREE.Group(); g.name = 'teapot';
  const body = smoothProfile([[0.001, 0.0], [4.2, 0.0], [4.6, 0.3], [6.6, 2.2], [8.0, 5.0], [8.1, 7.6], [7.1, 10.4], [5.2, 12.0], [4.3, 12.3], [4.25, 12.9], [3.9, 12.9], [3.85, 12.0]], 90);
  const mat = porcelain({ band: [7.0, 9.0], gold: [12.75, 13.0], vine: 9 });
  g.add(shadowed(new THREE.Mesh(latheGeo(body, 128), mat)));
  const lid = smoothProfile([[0.001, 13.9], [0.9, 13.85], [1.1, 13.5], [2.1, 13.25], [3.9, 12.95], [4.25, 12.85], [4.2, 12.7], [3.6, 12.75], [3.6, 12.3], [3.3, 12.3]], 50);
  g.add(shadowed(new THREE.Mesh(latheGeo(lid, 96), porcelain({ gold: [13.4, 14.2] }))));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 16), porcelain({ gold: [-1, 1] })); knob.position.y = 14.5; knob.scale.set(1, 0.8, 1); g.add(shadowed(knob));
  const sc = new THREE.CatmullRomCurve3([new THREE.Vector3(6.8, 3.2, 0), new THREE.Vector3(9.6, 5.0, 0), new THREE.Vector3(11.2, 8.4, 0), new THREE.Vector3(12.6, 11.4, 0), new THREE.Vector3(13.9, 12.3, 0)]);
  g.add(shadowed(new THREE.Mesh(tubeGeo(sc, 40, 1.35, 20, (t) => 1.0 - 0.62 * t), porcelain({}))));
  const hc = new THREE.CatmullRomCurve3([new THREE.Vector3(-7.3, 10.2, 0), new THREE.Vector3(-10.6, 10.9, 0), new THREE.Vector3(-12.2, 8.1, 0), new THREE.Vector3(-11.0, 4.4, 0), new THREE.Vector3(-7.6, 2.8, 0)]);
  const hg = tubeGeo(hc, 48, 0.62, 14); hg.scale(1, 1, 0.7);
  g.add(shadowed(new THREE.Mesh(hg, porcelain({}))));
  return g;
}

// ── sugar bowl with cubes ──
export function sugarBowl(cubeMat) {
  const g = new THREE.Group(); g.name = 'sugarBowl';
  const out = smoothProfile([[0.001, 0.3], [2.6, 0.25], [2.9, 0.0], [3.2, 0.1], [4.6, 1.5], [5.4, 3.6], [5.5, 5.4], [5.62, 5.6]], 60);
  const inn = smoothProfile([[5.35, 5.62], [5.2, 3.7], [4.4, 1.7], [2.6, 0.75], [0.001, 0.7]], 50);
  g.add(shadowed(new THREE.Mesh(latheGeo([...out, [5.5, 5.7], ...inn], 96), porcelain({ band: [3.4, 4.8], gold: [5.52, 5.8], vine: 8 }))));
  const cg = new RoundedBoxGeometry(1.5, 1.5, 1.5, 3, 0.1);
  const pos = [[0, 1.6, 0, 0.2], [1.6, 1.8, 0.4, 0.9], [-1.5, 1.8, 0.6, 2.1], [0.2, 1.9, -1.6, 1.3], [-0.6, 3.2, -0.4, 0.5], [1.2, 3.3, 1.2, 2.6], [-1.9, 2.4, -1.5, 1.8], [2.5, 2.6, -1.2, 0.3], [0.5, 3.5, 2.6, 1.1], [-2.6, 2.9, 1.9, 2.9], [1.0, 4.6, -0.3, 0.7], [-1.1, 4.5, 1.6, 1.6]];
  for (const [x, y, z, r] of pos) { const c = new THREE.Mesh(cg, cubeMat); c.position.set(x, y, z); c.rotation.set(r * 0.4, r, r * 0.3); g.add(shadowed(c)); }
  // the lid, leaning against the bowl
  const lid = smoothProfile([[0.001, 1.75], [0.6, 1.7], [0.8, 1.3], [2.5, 0.95], [5.4, 0.25], [5.75, 0.0], [5.6, -0.1], [5.0, 0.12], [5.0, -0.25], [4.7, -0.25], [4.75, 0.15], [0.001, 0.8]], 50);
  const lidM = shadowed(new THREE.Mesh(latheGeo(lid, 96), porcelain({ gold: [-0.3, 0.05] })));
  lidM.position.set(-7.4, 5.3, -0.5); lidM.rotation.set(0.1, 0, 1.12);
  g.add(lidM);
  return g;
}

// ── twin-bell alarm clock: face towards +x, origin between the feet on the table ──
export function alarmClock() {
  const g = new THREE.Group(); g.name = 'alarmClock';
  const R = 5.4, D = 4.4, cy = R + 0.9;      // short legs: the case clears the table by 9 mm (the 12 mm domino does not)
  const red = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.035, 0.03), roughness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.06, metalness: 0.0 });
  const chrome = new THREE.MeshStandardMaterial({ color: lin(0.92, 0.92, 0.94), metalness: 1.0, roughness: 0.09 });
  const brass = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.66, 0.34), metalness: 1.0, roughness: 0.25 });
  const blackM = new THREE.MeshStandardMaterial({ color: lin(0.02, 0.02, 0.02), roughness: 0.35, metalness: 0.3 });
  const body = new THREE.Group(); body.position.set(0, cy, 0); g.add(body);
  // case: a rounded drum along x
  const caseProf = smoothProfile([[0.001, -D / 2], [R - 0.9, -D / 2], [R - 0.2, -D / 2 + 0.3], [R, -D / 2 + 1.0], [R, D / 2 - 0.6], [R - 0.1, D / 2 - 0.2]], 40);
  const cg = latheGeo(caseProf, 96); cg.rotateZ(-Math.PI / 2);
  body.add(shadowed(new THREE.Mesh(cg, red)));
  // bezel ring + dial + glass
  const bez = new THREE.TorusGeometry(R - 0.12, 0.32, 16, 96); bez.rotateY(Math.PI / 2); bez.translate(D / 2 - 0.15, 0, 0);
  body.add(shadowed(new THREE.Mesh(bez, chrome)));
  const dialTex = canvasTex(1024, 1024, (c, w, h) => {
    const gr = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
    gr.addColorStop(0, '#f6efdc'); gr.addColorStop(0.85, '#efe4c8'); gr.addColorStop(1, '#d8c9a4');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    c.strokeStyle = '#1a1612'; c.fillStyle = '#1a1612';
    for (let i = 0; i < 60; i++) {
      const a = i / 60 * TAU, big = i % 5 === 0;
      c.lineWidth = big ? 9 : 4;
      c.beginPath(); c.moveTo(Math.sin(a) * 455, -Math.cos(a) * 455); c.lineTo(Math.sin(a) * (big ? 405 : 430), -Math.cos(a) * (big ? 405 : 430)); c.stroke();
    }
    c.font = 'bold 104px Georgia, "DejaVu Serif", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; c.fillText(String(i), Math.sin(a) * 325, -Math.cos(a) * 325 + 4); }
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 470, 0, TAU); c.stroke();
    c.font = 'italic 38px Georgia, "DejaVu Serif", serif'; c.fillStyle = '#5a1810'; c.fillText('Réveil', 0, -150);
    c.font = '26px Georgia, "DejaVu Serif", serif'; c.fillStyle = '#3a3128'; c.fillText('TWO MINUTES LATE', 0, 175);
  });
  const dial = new THREE.Mesh(new THREE.CircleGeometry(R - 0.35, 96), new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.55 }));
  dial.rotation.y = Math.PI / 2; dial.position.x = D / 2 - 0.45; dial.receiveShadow = true;
  body.add(dial);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(14, 64, 16, 0, TAU, 0, Math.asin((R - 0.3) / 14)),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.12, depthWrite: false, envMapIntensity: 1.4 }));
  glass.rotation.z = -Math.PI / 2; glass.position.x = D / 2 - 0.42 - 14 * Math.cos(Math.asin((R - 0.3) / 14)) + 0.6;
  body.add(glass);
  // hands (pivot at the dial centre, rotate about x): hour, minute, second, alarm
  const handGeo = (len, w, tail) => { const s = new THREE.Shape(); s.moveTo(-w / 2, -tail); s.lineTo(w / 2, -tail); s.lineTo(w * 0.3, len * 0.8); s.lineTo(0, len); s.lineTo(-w * 0.3, len * 0.8); s.closePath(); const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }); geo.rotateY(Math.PI / 2); return geo; };
  const hands = {};
  const mk = (name, geo, mat, x) => { const m = new THREE.Mesh(geo, mat); m.position.x = x; m.castShadow = true; body.add(m); hands[name] = m; return m; };
  mk('alarm', handGeo(2.4, 0.28, 0.4), brass, D / 2 - 0.35);
  mk('hour', handGeo(2.9, 0.42, 0.6), blackM, D / 2 - 0.28);
  mk('minute', handGeo(4.3, 0.32, 0.7), blackM, D / 2 - 0.21);
  mk('second', handGeo(4.5, 0.1, 1.2), new THREE.MeshStandardMaterial({ color: lin(0.75, 0.05, 0.03), roughness: 0.4 }), D / 2 - 0.14);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.25, 20), brass); cap.rotation.z = Math.PI / 2; cap.position.x = D / 2 - 0.05; body.add(cap);
  // bells, hammer, handle, feet, keys
  const bellG = latheGeo(smoothProfile([[0.001, 3.0], [1.4, 2.85], [2.4, 2.2], [2.95, 1.0], [3.05, 0.0], [2.9, 0.02], [2.8, 0.95], [2.25, 2.0], [0.001, 2.65]], 40), 64);
  const bells = [];
  for (const s of [-1, 1]) {
    const b = shadowed(new THREE.Mesh(bellG, chrome));
    const a = s * 0.62;
    b.position.set(-0.3, Math.cos(a) * (R + 0.4), Math.sin(a) * (R + 0.4));
    b.rotation.x = -a;
    body.add(b); bells.push(b);
    const st = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.2, 10), chrome));
    st.position.set(-0.3, Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1)); st.rotation.x = -a; body.add(st);
  }
  const hammer = new THREE.Group(); hammer.position.set(-0.3, R - 0.2, 0); body.add(hammer);
  const hr = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 8), chrome)); hr.position.y = 1.6; hammer.add(hr);
  const hb = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), chrome)); hb.position.y = 3.25; hammer.add(hb);
  const hc = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.3, Math.cos(0.95) * R, -Math.sin(0.95) * R), new THREE.Vector3(-0.3, R + 4.6, -2.0), new THREE.Vector3(-0.3, R + 5.2, 0), new THREE.Vector3(-0.3, R + 4.6, 2.0), new THREE.Vector3(-0.3, Math.cos(0.95) * R, Math.sin(0.95) * R)]);
  body.add(shadowed(new THREE.Mesh(new THREE.TubeGeometry(hc, 48, 0.26, 10), chrome)));
  for (const s of [-1, 1]) {
    const a = s * 2.45;
    const f0 = new THREE.Vector3(0, Math.cos(a) * (R - 0.3), Math.sin(a) * (R - 0.3)), f1 = new THREE.Vector3(0.2, -cy + 0.45, Math.sin(a) * (R + 0.8));
    const leg = shadowed(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(f0, f1), 4, 0.24, 10), chrome)); body.add(leg);
    const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), chrome)); ball.position.copy(f1); body.add(ball);
  }
  for (const s of [-1.6, 1.6]) {
    const k = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.0, 10), brass)); k.rotation.z = Math.PI / 2; k.position.set(-D / 2 - 0.5, -0.8, s); body.add(k);
    const kw = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.25, 1.5, 2.0, 2, 0.1), brass)); kw.position.set(-D / 2 - 1.05, -0.8, s); body.add(kw);
  }
  // pose: t = clock time in seconds after 7:00:00, ring 0..1, phase (hammer)
  function setTime(t) {
    const sec = Math.floor(t) + Math.min(1, (t - Math.floor(t)) / 0.06);    // ticks once a second
    const secA = -(((sec % 60) + 60) % 60) / 60 * TAU;
    const minT = 7 * 60 + t / 60, minA = -(minT % 60) / 60 * TAU, hourA = -((minT / 60) % 12) / 12 * TAU;
    hands.second.rotation.x = secA; hands.minute.rotation.x = minA; hands.hour.rotation.x = hourA;
    hands.alarm.rotation.x = -7 / 12 * TAU;
  }
  function setRing(ring, F) {
    const a = ring * 0.35 * Math.sin(F * TAU * 18.0);
    hammer.rotation.x = a;
    for (const b of bells) b.scale.setScalar(1 + ring * 0.01 * Math.sin(F * TAU * 23.0));
  }
  return { group: g, body, hands, hammer, setTime, setRing, R, cy };
}

// ── books: a paperback ("CAUSE") and a hardcover ("EFFECT") standing on end ──
// local frame: pivot = front-bottom edge (like a domino), height along y, thickness along −z, width along x
export function book({ h, w, t, kind }) {
  const g = new THREE.Group();
  const isHard = kind === 'hardcover';
  const cover = isHard ? '#22392d' : '#e8642c';
  const coverTex = canvasTex(512, 768, (c, W, H) => {
    c.fillStyle = cover; c.fillRect(0, 0, W, H);
    if (isHard) {
      c.strokeStyle = '#c9a45a'; c.lineWidth = 6; c.strokeRect(34, 34, W - 68, H - 68); c.lineWidth = 2; c.strokeRect(50, 50, W - 100, H - 100);
      c.fillStyle = '#d8b46a'; c.font = 'bold 88px Georgia, "DejaVu Serif", serif'; c.textAlign = 'center'; c.fillText('EFFECT', W / 2, H * 0.42);
      c.font = 'italic 34px Georgia, "DejaVu Serif", serif'; c.fillText('a sequel', W / 2, H * 0.52);
      c.font = '28px Georgia, "DejaVu Serif", serif'; c.fillText('D. OMINO', W / 2, H * 0.86);
    } else {
      c.fillStyle = '#f4e3c3'; c.fillRect(0, H * 0.18, W, H * 0.34);
      c.fillStyle = '#16263a'; c.font = 'bold 118px "DejaVu Sans", Arial, sans-serif'; c.textAlign = 'center'; c.fillText('CAUSE', W / 2, H * 0.40);
      c.font = '30px "DejaVu Sans", Arial, sans-serif'; c.fillText('D. OMINO', W / 2, H * 0.48);
      // a row of falling dominoes on the cover
      c.fillStyle = '#16263a';
      for (let i = 0; i < 7; i++) { c.save(); c.translate(70 + i * 58, H * 0.8); c.rotate(i * 0.16); c.fillRect(-10, -40 - i * 6, 20, 40 + i * 6); c.restore(); }
    }
    // wear
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; c.fillRect(Math.random() * W, Math.random() * H, 3, 3); }
  });
  const spineTex = canvasTex(128, 768, (c, W, H) => {
    c.fillStyle = cover; c.fillRect(0, 0, W, H);
    c.save(); c.translate(W / 2, H / 2); c.rotate(Math.PI / 2);
    c.fillStyle = isHard ? '#d8b46a' : '#f4e3c3'; c.font = `bold ${isHard ? 64 : 70}px ${isHard ? 'Georgia, "DejaVu Serif", serif' : '"DejaVu Sans", Arial, sans-serif'}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(isHard ? 'EFFECT' : 'CAUSE', -60, 0);
    c.font = '26px Georgia, "DejaVu Serif", serif'; c.fillText('D. OMINO', 250, 0);
    c.restore();
    if (isHard) { c.fillStyle = '#c9a45a'; c.fillRect(0, 40, W, 6); c.fillRect(0, H - 46, W, 6); }
  });
  const pagesTex = canvasTex(64, 512, (c, W, H) => {
    c.fillStyle = '#efe6d0'; c.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 2) { c.fillStyle = `rgba(90,70,40,${0.05 + Math.random() * 0.08})`; c.fillRect(0, y, W, 1); }
  });
  const cm = new THREE.MeshPhysicalMaterial({ map: coverTex, roughness: isHard ? 0.75 : 0.42, clearcoat: isHard ? 0 : 0.4, clearcoatRoughness: 0.3, sheen: isHard ? 0.5 : 0, sheenColor: new THREE.Color(0.5, 0.6, 0.5) });
  const sm = new THREE.MeshPhysicalMaterial({ map: spineTex, roughness: isHard ? 0.7 : 0.45, clearcoat: isHard ? 0 : 0.4, sheen: isHard ? 0.5 : 0, sheenColor: new THREE.Color(0.5, 0.6, 0.5) });
  const pm = new THREE.MeshStandardMaterial({ map: pagesTex, roughness: 0.85 });
  const pmT = new THREE.MeshStandardMaterial({ map: pagesTex, roughness: 0.85 }); pagesTex.wrapS = pagesTex.wrapT = THREE.RepeatWrapping;
  // box: x = width, y = height, z = thickness (faces: +x fore-edge? no — +x/−x are the edges): we orient so that the
  // covers face ±z (the line direction), the spine faces −x (towards the room), the fore-edge +x
  const geo = new THREE.BoxGeometry(w, h, t, 1, 1, 1);
  geo.translate(0, h / 2, -t / 2);
  const mats = [sm, pm, pmT, pmT, cm, cm];   // +x spine (faces the room once placed), −x fore-edge, ±y page edges, ±z covers
  const m = shadowed(new THREE.Mesh(geo, mats));
  g.add(m);
  if (isHard) {
    // boards overhang slightly: thin dark edges
    const eg = new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.22); const em = new THREE.MeshStandardMaterial({ color: new THREE.Color(cover), roughness: 0.75 });
    for (const z of [-0.11, -t + 0.11]) { const e = shadowed(new THREE.Mesh(eg, em)); e.position.set(-0.15, h / 2, z); g.add(e); }
  }
  return g;
}

// ── teaspoon: origin at the fulcrum (neck), +z towards the handle end, bowl towards −z ──
export function teaspoon({ bowlL = 6.2, handleL = 8.4 } = {}) {
  const N = 140, M = 18, thick = 0.16;
  const zA = -bowlL, zB = handleL;
  const halfW = (z) => {
    if (z < 0) { const u = (z - zA) / bowlL; const e = Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.47) / 0.53, 2))); return Math.max(0.24, 1.85 * e * (u < 0.47 ? 1 : 1 - 0.45 * (u - 0.47) / 0.53)); }
    const u = z / handleL; return 0.26 + 0.42 * Math.pow(u, 1.6) * (u > 0.93 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.93) / 0.07, 2))) : 1);
  };
  const ySurf = (x, z) => {
    let y = 0;
    if (z < 0) { const u = (z - zA) / bowlL; const w = halfW(z); const r2 = Math.pow((u - 0.5) / 0.5, 2) + Math.pow(x / Math.max(0.2, 1.85), 2); y -= 0.62 * Math.max(0, 1 - r2); }
    else y += 0.55 * Math.pow(z / handleL, 2);       // handle curves up a little
    return y;
  };
  const pos = [], idx = [];
  const grid = (top) => {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const z = zA + (zB - zA) * (i / N), w = halfW(z);
      for (let j = 0; j <= M; j++) { const x = -w + 2 * w * (j / M); pos.push(x, ySurf(x, z) + (top ? 0 : -thick), z); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a = base + i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
      if (top) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return base;
  };
  const tb = grid(true), bb = grid(false);
  // side walls along both long edges and the two ends
  for (let i = 0; i < N; i++) for (const j of [0, M]) {
    const a = tb + i * (M + 1) + j, b = tb + (i + 1) * (M + 1) + j, c = bb + i * (M + 1) + j, d = bb + (i + 1) * (M + 1) + j;
    if (j === 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  for (const i of [0, N]) for (let j = 0; j < M; j++) {
    const a = tb + i * (M + 1) + j, b = a + 1, c = bb + i * (M + 1) + j, d = c + 1;
    if (i === 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: lin(0.95, 0.95, 0.96), metalness: 1.0, roughness: 0.1 });
  const m = shadowed(new THREE.Mesh(geo, mat));
  return { mesh: m, ySurf };
}

// ── pencil: along x, centred, lying on the table (axis at y = r) ──
export function pencil({ len = 17.5, r = 0.42 } = {}) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: lin(0.95, 0.70, 0.08), roughness: 0.35, clearcoat: 0.6, flatShading: true });
  const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len * 0.82, 6), paint)); body.rotation.z = Math.PI / 2; g.add(body);
  const wood = new THREE.MeshStandardMaterial({ color: lin(0.85, 0.66, 0.45), roughness: 0.8 });
  const cone = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.0, r, len * 0.12, 6, 1), wood)); cone.rotation.z = -Math.PI / 2; cone.position.x = len * 0.41 + len * 0.06; g.add(cone);
  const lead = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 12), new THREE.MeshStandardMaterial({ color: lin(0.1, 0.1, 0.11), metalness: 0.4, roughness: 0.4 }))); lead.rotation.z = -Math.PI / 2; lead.position.x = len * 0.53 + 0.05; g.add(lead);
  const fer = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 1.1, 24), new THREE.MeshStandardMaterial({ color: lin(0.8, 0.78, 0.7), metalness: 1, roughness: 0.3 }))); fer.rotation.z = Math.PI / 2; fer.position.x = -len * 0.41 - 0.55; g.add(fer);
  const er = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.9, 24), new THREE.MeshStandardMaterial({ color: lin(0.92, 0.48, 0.5), roughness: 0.8 }))); er.rotation.z = Math.PI / 2; er.position.x = -len * 0.41 - 1.55; g.add(er);
  g.position.y = r;
  return g;
}

// ── the brass orrery (scale s: 1 = desk toy in cm). Returns parts so planets can be swapped for real worlds ──
// Sun = a clear light bulb on the central column; Earth (with the Moon on a sub-arm), Saturn, a small red planet.
export function orrery({ s = 1, bulbGlass = null, earthMat = null, moonMat = null } = {}) {
  const g = new THREE.Group(); g.name = 'orrery';
  const brass = new THREE.MeshStandardMaterial({ color: lin(0.80, 0.58, 0.26), metalness: 1.0, roughness: 0.26 });
  const brassDark = new THREE.MeshStandardMaterial({ color: lin(0.55, 0.36, 0.14), metalness: 1.0, roughness: 0.38 });
  const wood = new THREE.MeshPhysicalMaterial({ color: lin(0.30, 0.13, 0.06), roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  const S = (v) => v * s;
  // base
  const base = smoothProfile([[0.001, 0], [6.0, 0], [6.2, 0.3], [6.0, 0.8], [5.3, 1.1], [4.6, 1.6], [1.6, 1.9], [1.2, 2.4], [0.001, 2.4]], 50).map(([r, y]) => [S(r), S(y)]);
  g.add(shadowed(new THREE.Mesh(latheGeo(base, 96), wood)));
  // column
  const col = smoothProfile([[0.001, 2.3], [0.9, 2.3], [0.7, 3.0], [0.42, 4.0], [0.38, 8.0], [0.55, 8.3], [0.55, 8.9], [0.32, 9.2], [0.3, 12.6]], 40).map(([r, y]) => [S(r), S(y)]);
  g.add(shadowed(new THREE.Mesh(latheGeo(col, 48), brass)));
  // gear drum (a ring of teeth) at the column
  const gearG = new THREE.CylinderGeometry(S(1.6), S(1.6), S(0.45), 48, 1); const gear = shadowed(new THREE.Mesh(gearG, brassDark)); gear.position.y = S(8.0); g.add(gear);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(S(0.22), S(0.45), S(0.3)), brass, 36);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); mm.compose(new THREE.Vector3(Math.cos(a) * S(1.7), S(8.0), Math.sin(a) * S(1.7)), q, new THREE.Vector3(1, 1, 1)); teeth.setMatrixAt(i, mm); }
  teeth.castShadow = true; g.add(teeth);
  // the bulb (Sun): socket + glass + filament
  const sun = new THREE.Group(); sun.position.y = S(12.6); g.add(sun);
  const sock = latheGeo(smoothProfile([[0.001, 0], [0.6, 0], [0.62, 0.3], [0.58, 0.45], [0.62, 0.6], [0.58, 0.75], [0.62, 0.9], [0.55, 1.1], [0.001, 1.1]], 24).map(([r, y]) => [S(r), S(y)]), 32);
  sun.add(shadowed(new THREE.Mesh(sock, brass)));
  const bulbProf = smoothProfile([[0.5, 1.05], [0.55, 1.6], [0.9, 2.3], [1.55, 3.1], [1.75, 3.9], [1.6, 4.8], [1.0, 5.4], [0.001, 5.55]], 50).map(([r, y]) => [S(r), S(y)]);
  const glassMat = bulbGlass || new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.15, depthWrite: false });
  const bulb = new THREE.Mesh(latheGeo(bulbProf, 64), glassMat); bulb.renderOrder = 5; sun.add(bulb);
  const filMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(1.0, 0.55, 0.2), emissiveIntensity: 0 });
  const fc = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => { const u = i / 23; return new THREE.Vector3(S((u - 0.5) * 1.1), S(3.4 + 0.12 * Math.sin(u * 40)), S(0.12 * Math.cos(u * 40))); }));
  const fil = new THREE.Mesh(new THREE.TubeGeometry(fc, 96, S(0.035), 6), filMat); sun.add(fil);
  for (const x of [-0.55, 0.55]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(S(0.03), S(0.03), S(2.3), 6), brassDark); w.position.set(S(x), S(2.25), 0); sun.add(w); }
  // arms: rotate about the column
  const arms = [];
  const mkArm = (y, len, rot0) => {
    const a = new THREE.Group(); a.position.y = S(y); a.rotation.y = rot0; g.add(a);
    const hub = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(S(0.55), S(0.55), S(0.35), 24), brass)); a.add(hub);
    const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(S(len), S(0.16), S(0.32)), brass)); bar.position.x = S(len / 2); a.add(bar);
    arms.push(a); return a;
  };
  // Earth arm with the Moon sub-arm
  const earthArm = mkArm(9.6, 9.0, 0.6);
  const ePost = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(S(0.1), S(0.1), S(2.2), 10), brass)); ePost.position.set(S(9.0), S(1.1), 0); earthArm.add(ePost);
  const earth = new THREE.Group(); earth.position.set(S(9.0), S(2.6), 0); earthArm.add(earth);
  const earthBall = shadowed(new THREE.Mesh(new THREE.SphereGeometry(S(0.95), 48, 32), earthMat || new THREE.MeshStandardMaterial({ color: lin(0.15, 0.32, 0.6), roughness: 0.5 }))); earth.add(earthBall);
  const moonArm = new THREE.Group(); moonArm.position.set(S(9.0), S(1.6), 0); earthArm.add(moonArm);
  const mbar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(S(2.6), S(0.08), S(0.14)), brass)); mbar.position.x = S(1.3); moonArm.add(mbar);
  const mPost = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(S(0.06), S(0.06), S(0.9), 8), brass)); mPost.position.set(S(2.6), S(0.45), 0); moonArm.add(mPost);
  const moon = new THREE.Group(); moon.position.set(S(2.6), S(1.1), 0); moonArm.add(moon);
  const moonBall = shadowed(new THREE.Mesh(new THREE.SphereGeometry(S(0.32), 32, 24), moonMat || new THREE.MeshStandardMaterial({ color: lin(0.6, 0.6, 0.58), roughness: 0.9 }))); moon.add(moonBall);
  // inner planet
  const mars = mkArm(9.2, 5.4, 2.3);
  const mp = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(S(0.08), S(0.08), S(1.6), 8), brass)); mp.position.set(S(5.4), S(0.8), 0); mars.add(mp);
  const mb = shadowed(new THREE.Mesh(new THREE.SphereGeometry(S(0.55), 32, 24), new THREE.MeshStandardMaterial({ color: lin(0.62, 0.22, 0.09), roughness: 0.7 }))); mb.position.set(S(5.4), S(1.8), 0); mars.add(mb);
  // Saturn, outer
  const sat = mkArm(8.7, 12.0, 4.3);
  const spp = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(S(0.1), S(0.1), S(3.0), 8), brass)); spp.position.set(S(12.0), S(1.5), 0); sat.add(spp);
  const sball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(S(1.15), 40, 28), new THREE.MeshStandardMaterial({ color: lin(0.78, 0.64, 0.42), roughness: 0.6 }))); sball.position.set(S(12.0), S(3.4), 0); sat.add(sball);
  const ring = shadowed(new THREE.Mesh(new THREE.RingGeometry(S(1.6), S(2.5), 64), new THREE.MeshStandardMaterial({ color: lin(0.85, 0.74, 0.55), roughness: 0.7, side: THREE.DoubleSide }))); ring.position.copy(sball.position); ring.rotation.x = -Math.PI / 2 + 0.45; sat.add(ring);
  // decorative meridian ring around the bulb
  const mer = shadowed(new THREE.Mesh(new THREE.TorusGeometry(S(3.4), S(0.09), 10, 96), brass)); mer.position.y = S(15.6); mer.rotation.x = Math.PI / 2; g.add(mer);
  const mer2 = shadowed(new THREE.Mesh(new THREE.TorusGeometry(S(3.4), S(0.07), 10, 96), brass)); mer2.position.y = S(15.6); mer2.rotation.y = 0.6; g.add(mer2);
  return { group: g, sun, bulb, filament: fil, filMat, arms, earthArm, earth, earthBall, moonArm, moon, moonBall, brass };
}

// ── moth: body + four patterned wings (flap 0..1), scale in cm (wingspan ≈ 4.5 s) ──
export function moth({ s = 1 } = {}) {
  const g = new THREE.Group(); g.name = 'moth';
  const fur = new THREE.MeshStandardMaterial({ color: lin(0.42, 0.33, 0.24), roughness: 0.95 });
  const thorax = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.32 * s, 20, 14), fur)); thorax.scale.set(1, 0.95, 1.25); g.add(thorax);
  const abd = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.3 * s, 20, 14), fur)); abd.scale.set(0.85, 0.8, 2.3); abd.position.set(0, -0.05 * s, -0.85 * s); g.add(abd);
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 16, 12), fur)); head.position.set(0, 0.02 * s, 0.42 * s); g.add(head);
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.2 });
  for (const x of [-0.13, 0.13]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.08 * s, 12, 8), eyeM); e.position.set(x * s, 0.05 * s, 0.52 * s); g.add(e); }
  for (const x of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.06 * x * s, 0.15 * s, 0.55 * s), new THREE.Vector3(0.35 * x * s, 0.55 * s, 1.0 * s), new THREE.Vector3(0.75 * x * s, 0.7 * s, 1.3 * s)]);
    g.add(new THREE.Mesh(tubeGeo(c, 16, 0.07 * s, 6, (t) => 1 - 0.6 * t), fur));
  }
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide, transparent: false, alphaTest: 0.5 });
  wingMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = uv;');
    sh.fragmentShader = 'varying vec2 vW;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec2 w = vW;             // x: 0 at the body → 1 at the tip, y: −1 trailing … 1 leading
      float edge = length(vec2(w.x * 1.0, w.y * 0.9));
      if (edge > 1.0 + 0.04 * sin(w.x * 30.0)) discard;
      vec3 base = vec3(0.50, 0.40, 0.28) * (0.8 + 0.35 * vnoise(w * 18.0));
      float band = smoothstep(0.05, 0.0, abs(edge - 0.62 - 0.05 * sin(atan(w.y, w.x) * 9.0)));
      float eye = smoothstep(0.17, 0.13, length(w - vec2(0.55, 0.05))), eyeIn = smoothstep(0.08, 0.05, length(w - vec2(0.55, 0.05)));
      base = mix(base, vec3(0.22, 0.15, 0.10), band * 0.8);
      base = mix(base, vec3(0.08, 0.05, 0.04), eye);
      base = mix(base, vec3(0.85, 0.72, 0.45), eyeIn);
      base *= 0.75 + 0.25 * smoothstep(1.0, 0.7, edge);
      diffuseColor.rgb = base;`);
  };
  wingMat.customProgramCacheKey = () => 'mothwing';
  const wings = [];
  const wingGeo = (len, wid, aft) => {
    const geo = new THREE.PlaneGeometry(1, 2, 12, 12);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, v = p.getY(i) / 2 * 2;      // u 0..1 span, v −1..1 chord
      uv.setXY(i, u, v);
      p.setXYZ(i, u * len * s, 0, (v * wid * 0.5 + aft * u * u) * s);
    }
    geo.computeVertexNormals();
    return geo;
  };
  for (const side of [-1, 1]) for (const fore of [1, 0]) {
    const piv = new THREE.Group(); piv.position.set(0.12 * side * s, 0.12 * s, fore ? 0.15 * s : -0.2 * s); g.add(piv);
    const geo = fore ? wingGeo(2.4, 1.5, -0.4) : wingGeo(1.7, 1.3, -0.7);
    const w = new THREE.Mesh(geo, wingMat); w.castShadow = true; w.scale.x = side;
    piv.add(w); wings.push({ piv, side, fore });
  }
  function flap(phase, spread = 1) {
    // phase in cycles; wings beat up/down, fore leading slightly
    for (const w of wings) {
      const a = Math.sin((phase + (w.fore ? 0.0 : 0.08)) * TAU) * 0.9 * spread + 0.15;
      w.piv.rotation.z = w.side * a;
      w.piv.rotation.y = w.side * (w.fore ? 0.25 : -0.1) * spread + w.side * (1 - spread) * (w.fore ? 0.9 : 0.6);
    }
  }
  flap(0, 0);
  return { group: g, flap, wings };
}
