// Props on the diner's counter (centimetres): the red gumball and its machine, glass salt and pepper shakers, the
// sugar pourer, the red ketchup bottle, an offset turner, a pancake, a diner plate, a teaspoon, the pneumatic tube's
// station with its sign, and the clutter of a counter at breakfast. Geometry and textures are all generated here.
import * as THREE from 'three';
import { lin, latheGeo, smoothProfile, mergeAll } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as D from './layout.js';

const TAU = Math.PI * 2;
const sh = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
export const chromeMat = (rough = 0.08) => new THREE.MeshStandardMaterial({ color: lin(0.92, 0.92, 0.94), metalness: 1.0, roughness: rough });
const brushedMat = () => {
  const m = new THREE.MeshStandardMaterial({ color: lin(0.80, 0.80, 0.82), metalness: 1.0, roughness: 0.28 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vBR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBR = position;');
    s.fragmentShader = 'varying vec3 vBR;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = 0.22 + 0.12 * vnoise(vec2(vBR.x * 0.8, vBR.z * 60.0)) + 0.05 * vnoise(vec2(vBR.x * 30.0, vBR.z * 3.0));`);
  };
  m.customProgramCacheKey = () => 'brushed-d';
  return m;
};

// ── thin glass: reflections at full strength, the body nearly clear (premultiplied blending, Fresnel alpha) ──
export function glassMat({ tint = [1, 1, 1], base = 0.05, rough = 0.03, side = THREE.FrontSide, key = 'glass-d', edge = 0.0 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...tint), roughness: rough, metalness: 0, transparent: true, depthWrite: false, side, ior: 1.5, specularIntensity: 1.0 });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      {
        vec3 vv = normalize(vViewPosition);
        float nv = abs(dot(normalize(normal), vv));
        float fr = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
        // thick glass: the rims go dark (light bent away and lost inside the wall)
        float a = clamp(${base.toFixed(3)} + fr * 0.9 + ${edge.toFixed(3)} * pow(1.0 - nv, 2.5), 0.0, 1.0);
        vec3 spec = outgoingLight - totalDiffuse;
        gl_FragColor = vec4(totalDiffuse * a * 0.35 + spec, a);
      }`);
  };
  m.customProgramCacheKey = () => key + (side === THREE.BackSide ? '-b' : '-f') + edge;
  return m;
}
// the glass's rims and reflections write depth after it is drawn, so depth of field keeps them sharp where the glass
// is in focus (its clear middle keeps the depth of what is seen through it, and blurs with that)
function glassDepthMat(base = 0.05, edge = 0.0) {
  const m = new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: true, transparent: true });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      { vec3 vv = normalize(vViewPosition); float nv = abs(dot(normalize(normal), vv));
        float a = ${base.toFixed(3)} + (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * 0.9 + ${edge.toFixed(3)} * pow(1.0 - nv, 2.5);
        if (a < 0.3) discard;
        gl_FragColor = vec4(0.0); }`);
  };
  m.customProgramCacheKey = () => 'glassdepth' + base + '/' + edge;
  return m;
}
// a glass body drawn back faces first, then front faces (one mesh each, so the blend order is right), then its rims'
// depth
function glassBody(geo, opts = {}) {
  const g = new THREE.Group();
  const back = new THREE.Mesh(geo, glassMat({ ...opts, side: THREE.BackSide }));
  const front = new THREE.Mesh(geo, glassMat({ ...opts, side: THREE.FrontSide }));
  const depth = new THREE.Mesh(geo, glassDepthMat(opts.base ?? 0.05, opts.edge ?? 0));
  back.renderOrder = 1; front.renderOrder = 2; depth.renderOrder = 3;
  g.add(back, front, depth);
  return g;
}

// ── gumballs: a hard, waxed candy shell over a slightly mottled colour ──
export function gumballMaterial(color = [0.62, 0.015, 0.02], key = 'gum-red') {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...color), roughness: 0.38, clearcoat: 1.0, clearcoatRoughness: 0.09, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(1, 0.8, 0.8) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vGP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = normalize(position);');
    s.fragmentShader = 'varying vec3 vGP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        float m = fbm3(vGP * 3.2, 4), sp = fbm3(vGP * 22.0, 3);
        diffuseColor.rgb *= 0.86 + 0.24 * m;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.02, smoothstep(0.66, 0.8, sp) * 0.5);
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q = vGP * 40.0; float e = 0.02; float b0 = vnoise3(q); vec3 gb = vec3(vnoise3(q + vec3(e, 0, 0)) - b0, vnoise3(q + vec3(0, e, 0)) - b0, vnoise3(q + vec3(0, 0, e)) - b0) / e;
        normal = normalize(normal - 0.012 * (gb - dot(gb, normal) * normal)); }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
export function gumballMesh(color, key) { return sh(new THREE.Mesh(new THREE.SphereGeometry(D.GUM_R, 64, 48), gumballMaterial(color, key))); }

// ── the gumball machine: red cast base, chrome coin mechanism and spout (its flap hinged at the top), a glass globe
// full of gumballs, a chrome cap. Built facing −x (the spout's mouth on the −x side) at its own origin on the counter.
export function gumballMachine() {
  const group = new THREE.Group();
  const red = new THREE.MeshPhysicalMaterial({ color: lin(0.58, 0.03, 0.03), roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.12, metalness: 0.0 });
  red.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vRP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRP = position;');
    s.fragmentShader = 'varying vec3 vRP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float c = fbm3(vRP * 0.9, 3); diffuseColor.rgb *= 0.9 + 0.15 * c; float chip = smoothstep(0.78, 0.82, fbm3(vRP * 3.0 + 7.0, 4));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.04), chip * 0.8); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q = vRP * 2.5; float e = 0.05; float b0 = vnoise3(q); vec3 gb = vec3(vnoise3(q + vec3(e, 0, 0)) - b0, vnoise3(q + vec3(0, e, 0)) - b0, vnoise3(q + vec3(0, 0, e)) - b0) / e;
        normal = normalize(normal - 0.02 * (gb - dot(gb, normal) * normal)); }`);
  };
  red.customProgramCacheKey = () => 'gm-red';
  const chrome = chromeMat(0.07);
  // base: a squat bell on four little feet
  const baseProf = smoothProfile([[0.01, 0], [8.6, 0], [8.9, 0.5], [8.6, 1.2], [7.6, 3.0], [6.9, 6.5], [6.6, 10.5], [7.2, 12.6], [7.5, 13.4], [7.3, 14.2], [0.01, 14.2]], 80);
  const base = sh(new THREE.Mesh(latheGeo(baseProf, 96), red));
  group.add(base);
  // a chrome ring the globe sits in
  const ring = sh(new THREE.Mesh(new THREE.TorusGeometry(7.0, 0.55, 18, 96), chrome)); ring.rotation.x = Math.PI / 2; ring.position.y = 14.4; group.add(ring);
  const seat = sh(new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.4, 0.8, 96), chrome)); seat.position.y = 14.0; group.add(seat);
  // the coin mechanism on the front (−x): a chrome plate with a slot, the price, and a crank knob
  const plate = sh(new THREE.Mesh(new RoundedBoxGeometry(1.0, 6.2, 6.8, 4, 0.35), chrome)); plate.position.set(-7.0, 9.4, 0); group.add(plate);
  const priceTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#d8d8dc'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#26262a'; g.font = 'bold 88px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('1¢', 128, 70);
    g.fillStyle = '#111'; g.fillRect(110, 150, 36, 70);
    g.strokeStyle = '#888'; g.lineWidth = 4; g.strokeRect(104, 144, 48, 82);
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshStandardMaterial({ map: priceTex, metalness: 0.9, roughness: 0.22 }));
  face.position.set(-7.52, 9.6, 0); face.rotation.y = -Math.PI / 2; group.add(face);
  const knobBoss = sh(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.2, 48), chrome)); knobBoss.rotation.z = Math.PI / 2; knobBoss.position.set(-8.0, 7.7, 0); group.add(knobBoss);
  // the crank: a chrome wing on a spindle, turning about the x axis
  const crankPivot = new THREE.Group(); crankPivot.position.set(-8.6, 7.7, 0); crankPivot.rotation.x = 0.5;
  const wing = sh(new THREE.Mesh(new RoundedBoxGeometry(0.9, 1.1, 5.0, 3, 0.4), chrome)); wing.position.x = -0.35; crankPivot.add(wing);
  const hub = sh(new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 16), chrome)); hub.position.x = -0.7; hub.scale.x = 0.6; crankPivot.add(hub);
  group.add(crankPivot);
  // the spout: a chrome hood around the dark mouth, low on the front
  const M = D.MACHINE, mx = M.mouthX - M.x, my = M.mouthY;
  const hood = new THREE.Group();
  const hoodW = M.mouthW + 1.6, hoodH = M.mouthH + 1.6;
  const shape = new THREE.Shape();
  const rr = 0.8, hw = hoodW / 2;
  shape.moveTo(-hw + rr, 0); shape.lineTo(hw - rr, 0); shape.quadraticCurveTo(hw, 0, hw, rr); shape.lineTo(hw, hoodH - rr); shape.quadraticCurveTo(hw, hoodH, hw - rr, hoodH);
  shape.lineTo(-hw + rr, hoodH); shape.quadraticCurveTo(-hw, hoodH, -hw, hoodH - rr); shape.lineTo(-hw, rr); shape.quadraticCurveTo(-hw, 0, -hw + rr, 0);
  const hole = new THREE.Path(); const mw = M.mouthW / 2, mr = 0.9;
  hole.moveTo(-mw + mr, 0.8); hole.lineTo(mw - mr, 0.8); hole.quadraticCurveTo(mw, 0.8, mw, 0.8 + mr); hole.lineTo(mw, 0.8 + M.mouthH - mr); hole.quadraticCurveTo(mw, 0.8 + M.mouthH, mw - mr, 0.8 + M.mouthH);
  hole.lineTo(-mw + mr, 0.8 + M.mouthH); hole.quadraticCurveTo(-mw, 0.8 + M.mouthH, -mw, 0.8 + M.mouthH - mr); hole.lineTo(-mw, 0.8 + mr); hole.quadraticCurveTo(-mw, 0.8, -mw + mr, 0.8);
  shape.holes.push(hole);
  const hoodGeo = new THREE.ExtrudeGeometry(shape, { depth: 5.2, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 10 });
  const hoodMesh = sh(new THREE.Mesh(hoodGeo, red));
  hoodMesh.rotation.y = Math.PI / 2;                        // extrude along +x (back into the base)
  hoodMesh.position.set(mx, my - 0.8, 0);
  hood.add(hoodMesh);
  // the chrome bezel round the mouth, standing proud of the red
  {
    const rr2 = (path, x0, y0, x1, y1, r) => { path.moveTo(x0 + r, y0); path.lineTo(x1 - r, y0); path.quadraticCurveTo(x1, y0, x1, y0 + r); path.lineTo(x1, y1 - r); path.quadraticCurveTo(x1, y1, x1 - r, y1); path.lineTo(x0 + r, y1); path.quadraticCurveTo(x0, y1, x0, y1 - r); path.lineTo(x0, y0 + r); path.quadraticCurveTo(x0, y0, x0 + r, y0); };
    const ring = new THREE.Shape(); rr2(ring, -mw - 0.5, 0.3, mw + 0.5, 0.8 + M.mouthH + 0.5, 1.2);
    const inner = new THREE.Path(); rr2(inner, -mw, 0.8, mw, 0.8 + M.mouthH, 0.9); ring.holes.push(inner);
    const bg = new THREE.ExtrudeGeometry(ring, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3, curveSegments: 10 });
    bg.translate(0, 0, -0.4);
    const bezel = sh(new THREE.Mesh(bg, chrome)); bezel.rotation.y = Math.PI / 2; bezel.position.set(mx, my - 0.8, 0); hood.add(bezel);
  }
  // the dark throat behind the mouth: a short sloping channel, velvet black
  const throatMat = new THREE.MeshStandardMaterial({ color: lin(0.012, 0.01, 0.01), roughness: 0.9, side: THREE.BackSide });
  const throat = new THREE.Mesh(new THREE.BoxGeometry(6.0, M.mouthH + 0.1, M.mouthW + 0.1), throatMat);
  throat.position.set(mx + 3.0, my + M.mouthH / 2, 0); hood.add(throat);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.2, M.mouthW), new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.055), metalness: 0.8, roughness: 0.35 }));
  floor.position.set(mx + 3.0, my - 0.1, 0); floor.rotation.z = -0.12; hood.add(floor);
  group.add(hood);
  // the flap: hinged on the hood's top edge in front of the mouth; opens outwards (towards −x)
  const flapPivot = new THREE.Group(); flapPivot.position.set(M.flapHinge[0] - M.x, M.flapHinge[1], 0);
  const flap = sh(new THREE.Mesh(new RoundedBoxGeometry(0.22, M.mouthH + 1.0, M.mouthW + 1.0, 3, 0.1), chrome));
  flap.position.set(-0.15, -(M.mouthH + 1.0) / 2, 0);
  const lip = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, M.mouthW + 0.6, 16), chrome)); lip.rotation.x = Math.PI / 2; lip.position.set(-0.45, -(M.mouthH + 0.8), 0);
  flapPivot.add(flap, lip); group.add(flapPivot);
  // the globe and its gumballs
  const R = 11.2, gy = 14.6 + R * 0.93;
  const globeGeo = new THREE.SphereGeometry(R, 96, 64, 0, TAU, 0.16, Math.PI - 0.5);
  const globe = glassBody(globeGeo, { base: 0.03, key: 'globe', edge: 0.2 }); globe.position.y = gy; group.add(globe);
  // gumballs: a jittered close packing inside, up to ~78 % of the height
  const cols = [[0.62, 0.015, 0.02], [0.95, 0.72, 0.04], [0.04, 0.20, 0.72], [0.06, 0.50, 0.12], [0.92, 0.90, 0.86], [0.95, 0.30, 0.03], [0.90, 0.30, 0.48], [0.38, 0.08, 0.55]];
  const pts = [];
  const rr2 = D.GUM_R * 1.02, rnd = mulberry(91);
  for (let iy = 0; iy < 40; iy++) for (let ix = -12; ix <= 12; ix++) for (let iz = -12; iz <= 12; iz++) {
    const y = -R + rr2 + iy * rr2 * 1.633;
    const x = (ix + (iy % 2) * 0.5) * rr2 * 2, z = (iz + (iy % 2) * 0.5) * rr2 * 2 * 0.866 + (ix % 2) * rr2 * 0.866;
    const p = [x + (rnd() - 0.5) * 0.25, y + (rnd() - 0.5) * 0.2, z + (rnd() - 0.5) * 0.25];
    if (Math.hypot(p[0], p[1], p[2]) > R - D.GUM_R * 1.05) continue;
    if (p[1] > R * 0.56) continue;
    if (p[1] < -R + 1.6) continue;       // the floor of the globe is the chrome seat
    pts.push(p);
  }
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(D.GUM_R, 24, 18), gumballMaterial([1, 1, 1], 'gum-inst'), pts.length);
  const mm = new THREE.Matrix4(), cc = new THREE.Color();
  pts.forEach((p, i) => { mm.makeTranslation(p[0], p[1] + gy, p[2]); inst.setMatrixAt(i, mm); const c = cols[Math.floor(rnd() * cols.length)]; cc.setRGB(c[0], c[1], c[2]); inst.setColorAt(i, cc); });
  sh(inst); group.add(inst);
  // the cap: a chrome dome with a lock
  const cap = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [4.4, 0], [4.6, 0.5], [4.0, 1.6], [2.4, 2.4], [0.01, 2.6]], 40), 64), chrome)); cap.position.y = gy + R * 0.86; group.add(cap);
  const lock = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.6, 24), chromeMat(0.2))); lock.position.y = gy + R * 0.86 + 2.7; group.add(lock);
  // feet
  for (let k = 0; k < 4; k++) { const f = sh(new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.5, 24), chromeMat(0.25))); const a = k * TAU / 4 + TAU / 8; f.position.set(Math.cos(a) * 7.0, -0.25, Math.sin(a) * 7.0); group.add(f); }
  group.position.set(M.x, 0.5, M.z);
  return { group, flap: flapPivot, crank: crankPivot, globeY: gy };
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ── glass shakers, ribbed, with a domed chrome cap; filled with salt or pepper ──
// Built standing on its own origin (the base centre), axis +y; the caller pivots it about a base edge.
export function shaker(kind = 'salt') {
  const { h, d } = D.CONDS.find(c => c.kind === kind) || D.CONDS[0];
  const r = d / 2, capH = 2.2;
  const g = new THREE.Group();
  const prof = [[0.01, 0], [r - 0.35, 0], [r - 0.05, 0.25], [r, 0.8], [r * 0.97, h - capH - 0.6], [r * 0.9, h - capH]];
  const glassGeo = latheGeo(prof, 64);
  // ribs: modulate the radius around the circumference
  { const p = glassGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); const a = Math.atan2(z, x); const rr = Math.hypot(x, z); if (rr < 0.5) continue; const k = 1 + 0.035 * Math.pow(Math.abs(Math.cos(a * 6)), 0.5) * Math.min(1, y / 0.8); p.setX(i, x * k); p.setZ(i, z * k); } glassGeo.computeVertexNormals(); }
  g.add(glassBody(glassGeo, { base: 0.07, key: 'shaker', edge: 0.55 }));
  // the thick glass base: a solid slab of glass (drawn as a slightly greenish disc)
  const thick = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.25, r - 0.35, 0.55, 48), new THREE.MeshPhysicalMaterial({ color: lin(0.75, 0.8, 0.78), roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false }));
  thick.position.y = 0.3; thick.renderOrder = 1; g.add(thick);
  // the fill: salt (white, granular) or pepper (grey-black, speckled), to ~60 %
  const fillH = (h - capH) * (kind === 'pepper' ? 0.5 : 0.58);
  const fillMat = new THREE.MeshStandardMaterial({ color: kind === 'pepper' ? lin(0.16, 0.14, 0.12) : lin(0.9, 0.9, 0.88), roughness: 0.95 });
  fillMat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vFP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;');
    s.fragmentShader = 'varying vec3 vFP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float gr = h13(floor(vFP * 28.0)); diffuseColor.rgb *= ${kind === 'pepper' ? '0.35 + 1.6 * gr * gr' : '0.82 + 0.25 * gr'}; }`);
  };
  fillMat.customProgramCacheKey = () => 'fill-' + kind;
  const fill = sh(new THREE.Mesh(new THREE.CylinderGeometry(r - 0.22, r - 0.3, fillH, 40), fillMat)); fill.position.y = 0.55 + fillH / 2; g.add(fill);
  // the cap: chrome, domed, with pour holes (dark dots)
  const capMat = chromeMat(0.1);
  const capProf = smoothProfile([[r * 0.92, 0], [r * 1.0, 0.2], [r * 1.02, 1.0], [r * 0.95, 1.5], [r * 0.65, 2.05], [0.01, capH]], 40);
  const cap = sh(new THREE.Mesh(latheGeo(capProf, 64), capMat)); cap.position.y = h - capH; g.add(cap);
  const holes = new THREE.Mesh(new THREE.CircleGeometry(r * 0.55, 48), new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (c) => { c.fillStyle = '#ccc'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#111'; const n = kind === 'pepper' ? 9 : 5; for (let k = 0; k < n; k++) { const a = k / n * TAU, rr = k === 0 && kind !== 'pepper' ? 0 : 36; c.beginPath(); c.arc(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, kind === 'pepper' ? 6 : 8, 0, TAU); c.fill(); } }), metalness: 0.9, roughness: 0.15 }));
  holes.rotation.x = -Math.PI / 2; holes.position.y = h - 0.02; g.add(holes);
  // a little salt on the counter under the salt shaker (the trick: it balances on a few grains)
  return g;
}
// the sugar pourer: a ribbed glass jar with a chrome top and a hinged spout flap
export function sugarPourer() {
  const { h, d } = D.CONDS.find(c => c.kind === 'sugar');
  const r = d / 2, topH = 3.4;
  const g = new THREE.Group();
  const prof = [[0.01, 0], [r - 0.5, 0], [r - 0.1, 0.3], [r, 1.0], [r * 0.93, h - topH - 0.8], [r * 0.84, h - topH]];
  const geo = latheGeo(prof, 72);
  { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i); const a = Math.atan2(z, x); if (Math.hypot(x, z) < 0.5) continue; const k = 1 + 0.05 * Math.pow(Math.abs(Math.cos(a * 8)), 0.6) * Math.min(1, y / 1.0) * (1 - Math.min(1, Math.max(0, (y - (h - topH - 1.5)) / 1.5))); p.setX(i, x * k); p.setZ(i, z * k); } geo.computeVertexNormals(); }
  g.add(glassBody(geo, { base: 0.07, key: 'sugarjar', edge: 0.5 }));
  const fillH = (h - topH) * 0.55;
  const fillMat = new THREE.MeshStandardMaterial({ color: lin(0.95, 0.94, 0.9), roughness: 0.85 });
  fillMat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vFP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;');
    s.fragmentShader = 'varying vec3 vFP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float gr = h13(floor(vFP * 18.0)); diffuseColor.rgb *= 0.8 + 0.3 * gr; }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(0.02) * step(0.97, h13(floor(vFP * 18.0) + 3.0));`);
  };
  fillMat.customProgramCacheKey = () => 'fill-sugar';
  const fill = sh(new THREE.Mesh(new THREE.CylinderGeometry(r - 0.35, r - 0.55, fillH, 48), fillMat)); fill.position.y = 0.5 + fillH / 2; g.add(fill);
  const chrome = chromeMat(0.09);
  const top = sh(new THREE.Mesh(latheGeo(smoothProfile([[r * 0.86, 0], [r * 0.95, 0.3], [r * 0.96, 1.4], [r * 0.85, 2.2], [r * 0.5, 2.9], [0.01, 3.1]], 40), 64), chrome)); top.position.y = h - topH; g.add(top);
  // the spout and its flap, on the −x side (it falls that way)
  const spout = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 2.6, 24), chrome)); spout.position.set(-r * 0.62, h - 0.9, 0); spout.rotation.z = 0.75; g.add(spout);
  const flapM = sh(new THREE.Mesh(new RoundedBoxGeometry(0.2, 1.8, 1.8, 2, 0.08), chrome)); flapM.position.set(-r * 0.95, h - 0.2, 0); flapM.rotation.z = 0.6; g.add(flapM);
  const thumb = sh(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 1.0), chrome)); thumb.position.set(r * 0.3, h - 0.3, 0); g.add(thumb);
  return g;
}
// the ketchup bottle: red squeeze bottle with a white cone cap; the word KETCHUP in white on its front
export function squeezeBottle({ color = [0.56, 0.02, 0.015], word = 'KETCHUP', capColor = [0.92, 0.9, 0.86], h = D.CONDS[3].h, d = D.CONDS[3].d, key = 'ketchup' } = {}) {
  const r = d / 2;
  const g = new THREE.Group();
  const bodyH = h - 5.2;
  const prof = smoothProfile([[0.01, 0], [r - 0.6, 0], [r - 0.1, 0.25], [r, 0.9], [r, bodyH - 2.2], [r * 0.9, bodyH - 0.8], [r * 0.62, bodyH], [r * 0.6, bodyH + 0.4]], 60);
  const geo = latheGeo(prof, 72);
  // the word: a separate decal texture (alpha), wrapped on the front
  const wordTex = canvasTex(1024, 256, (c) => {
    c.clearRect(0, 0, 1024, 256);
    c.fillStyle = 'rgba(250,246,238,1)'; c.font = 'bold 132px "DejaVu Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.scale(0.74, 1); c.fillText(word, 512 / 0.74, 132); c.restore();
  });
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...color), roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.tWord = { value: wordTex };
    s.vertexShader = 'varying vec3 vKP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKP = position;');
    s.fragmentShader = 'uniform sampler2D tWord; varying vec3 vKP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        // the word runs up the bottle on its customer side (+z), so it reads when the bottle lies on the counter
        float a = atan(vKP.x, vKP.z);            // 0 at +z
        vec2 uv = vec2(0.5 + a / 1.45, (vKP.y - ${(bodyH * 0.22).toFixed(2)}) / ${(bodyH * 0.6).toFixed(2)});
        uv = vec2(1.0 - uv.y, uv.x);
        float w = 0.0; if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) w = texture2D(tWord, uv).a;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.8), w);
        diffuseColor.rgb *= 0.9 + 0.12 * fbm3(vKP * 1.3, 3);
      }`);
  };
  mat.customProgramCacheKey = () => key;
  g.add(sh(new THREE.Mesh(geo, mat)));
  const capMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...capColor), roughness: 0.42, clearcoat: 0.3 });
  const cap = sh(new THREE.Mesh(latheGeo(smoothProfile([[r * 0.66, 0], [r * 0.7, 0.3], [r * 0.7, 1.7], [r * 0.5, 2.3], [0.55, 3.9], [0.3, 5.0], [0.01, 5.05]], 50), 48), capMat));
  cap.position.y = bodyH + 0.15; g.add(cap);
  // ribs on the cap's collar
  for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; const rib = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 0.12), capMat); rib.position.set(Math.cos(a) * r * 0.71, bodyH + 1.1, Math.sin(a) * r * 0.71); g.add(rib); }
  return g;
}

// ── the offset turner: stainless blade (lying flat), the bent shank, a wooden handle with brass rivets. Origin at
// the heel (the bend), +x towards the handle; the blade along −x; the handle rising at alpha0. ──
export function turner() {
  const T = D.TURNER, a0 = T.alpha0;
  const g = new THREE.Group();
  const steel = brushedMat();
  // the blade: a rounded rectangle 10.4 × 7.6 with a bevelled front edge and three slots
  const bw = T.bladeW / 2, bl = T.bladeL, cr = 1.2;
  const s = new THREE.Shape();
  s.moveTo(0, -bw * 0.62); s.lineTo(-bl + cr, -bw); s.quadraticCurveTo(-bl, -bw, -bl, -bw + cr); s.lineTo(-bl, bw - cr); s.quadraticCurveTo(-bl, bw, -bl + cr, bw); s.lineTo(0, bw * 0.62); s.lineTo(0.4, 0.5); s.lineTo(0.4, -0.5); s.lineTo(0, -bw * 0.62);
  for (const z of [-1.9, 0, 1.9]) { const hp = new THREE.Path(); const x0 = -bl + 2.6, x1 = -1.8, w = 0.32; hp.moveTo(x0, z - w); hp.lineTo(x1, z - w); hp.absarc(x1, z, w, -Math.PI / 2, Math.PI / 2, false); hp.lineTo(x0, z + w); hp.absarc(x0, z, w, Math.PI / 2, Math.PI * 1.5, false); s.holes.push(hp); }
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 1, curveSegments: 12 });
  blade.rotateX(Math.PI / 2); blade.translate(0, 0.12, 0);
  g.add(sh(new THREE.Mesh(blade, steel)));
  // the shank, bent up at the heel, then the handle
  const shank = new THREE.Group(); shank.rotation.z = a0; g.add(shank);
  const neck = sh(new THREE.Mesh(new RoundedBoxGeometry(6.0, 0.22, 1.0, 2, 0.08), steel)); neck.position.set(3.0, 0.15, 0); shank.add(neck);
  const wood = new THREE.MeshPhysicalMaterial({ color: lin(0.36, 0.2, 0.11), roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  wood.onBeforeCompile = (s2) => {
    s2.vertexShader = 'varying vec3 vWP;\n' + s2.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;');
    s2.fragmentShader = 'varying vec3 vWP;\n' + NOISE_GLSL + s2.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float gr = sin(vWP.x * 3.0 + fbm3(vWP * vec3(0.3, 4.0, 4.0), 4) * 9.0) * 0.5 + 0.5; diffuseColor.rgb *= 0.7 + 0.45 * gr; }`);
  };
  wood.customProgramCacheKey = () => 'turner-wood';
  const handle = sh(new THREE.Mesh(new RoundedBoxGeometry(12.0, 1.35, 2.3, 4, 0.55), wood)); handle.position.set(T.handleL - 6.0, 0.55, 0); shank.add(handle);
  const brass = new THREE.MeshStandardMaterial({ color: lin(0.85, 0.62, 0.32), metalness: 1.0, roughness: 0.25 });
  for (const x of [T.handleL - 10.5, T.handleL - 6.5, T.handleL - 2.5]) { const rv = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 16), brass)); rv.position.set(x, 0.55, 0); shank.add(rv); }
  return g;
}

// ── the pancake: a golden-brown disc with a pale rim; it bends a little in flight (uniform uWob) ──
export function pancake() {
  const { R, T } = D.CAKE;
  const prof = smoothProfile([[0.01, -T / 2], [R * 0.85, -T / 2], [R * 0.97, -T * 0.38], [R, -T * 0.05], [R * 0.985, T * 0.3], [R * 0.9, T * 0.5], [0.01, T * 0.52]], 40);
  const geo = latheGeo(prof, 96);
  const U = { uWob: { value: 0 }, uSquash: { value: 0 } };
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.72, specularIntensity: 0.35 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uWob = U.uWob; s.uniforms.uSquash = U.uSquash;
    s.vertexShader = 'uniform float uWob, uSquash; varying vec3 vCP; varying vec3 vAX, vAZ;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vCP = position; vAX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)); vAZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
      { float rr = dot(position.xz, position.xz) / ${(R * R).toFixed(2)};
        transformed.y += uWob * 1.1 * rr * (position.x / ${R.toFixed(2)});
        transformed.y *= 1.0 - uSquash; transformed.xz *= 1.0 + uSquash * 0.08; }`);
    s.fragmentShader = 'varying vec3 vCP; varying vec3 vAX, vAZ;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
      {
        vec2 p = vCP.xz; float rr = length(p) / ${R.toFixed(2)};
        float top = smoothstep(-0.1, 0.25, vCP.y);
        // the cooked faces: golden brown, darker lacy blotches (where the batter's bubbles met the griddle)
        float lace = fbm2(p * 1.7 + (top > 0.5 ? 3.1 : 8.4), 5);
        float spots = smoothstep(0.42, 0.7, fbm2(p * 3.6 + 11.0, 4));
        vec3 gold = vec3(0.50, 0.21, 0.045), brown = vec3(0.24, 0.08, 0.016), pale = vec3(0.74, 0.52, 0.24);
        vec3 face = mix(gold, brown, clamp(lace * 0.9 + spots * 0.55 - 0.25, 0.0, 1.0));
        face = mix(face, pale, smoothstep(0.78, 0.97, rr) * 0.85);
        // bubble holes on the top (first) side: tiny dark pits
        float b = h12(floor(p * 2.3)); vec2 fp = fract(p * 2.3) - 0.5;
        face *= 1.0 - 0.55 * step(0.82, b) * smoothstep(0.13, 0.05, length(fp)) * top;
        vec3 rim = pale * (0.9 + 0.15 * fbm2(vec2(atan(p.y, p.x) * 6.0, vCP.y * 3.0), 3));
        float isFace = smoothstep(${(T * 0.28).toFixed(3)}, ${(T * 0.44).toFixed(3)}, abs(vCP.y)) * (1.0 - smoothstep(0.92, 0.99, rr));
        diffuseColor.rgb = clamp(mix(rim, face, isFace), 0.0, 1.0);
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 q = vCP.xz * 2.0; float e = 0.04; float b0 = fbm2(q, 4); vec3 gb = vec3(fbm2(q + vec2(e, 0.0), 4) - b0, 0.0, fbm2(q + vec2(0.0, e), 4) - b0) / e;
        vec3 gv = gb.x * vAX + gb.z * vAZ; normal = normalize(normal - 0.12 * (gv - dot(gv, normal) * normal)); }`);
  };
  mat.customProgramCacheKey = () => 'pancake';
  const m = sh(new THREE.Mesh(geo, mat));
  return { mesh: m, U };
}

// ── a diner plate: heavy white china, a maroon stripe inside the rim ──
export function dinerPlate() {
  const { R, rimH, wellH, wellR } = D.PLATE;
  const prof = smoothProfile([[0.01, 0], [wellR * 0.82, 0], [wellR * 0.9, 0.12], [wellR * 0.98, 0.08], [wellR, wellH], [R * 0.82, rimH * 0.78], [R * 0.97, rimH], [R, rimH * 0.95], [R * 0.99, rimH * 0.82], [R * 0.82, rimH * 0.62], [wellR * 1.02, wellH - 0.32], [wellR * 0.9, wellH - 0.35], [0.01, wellH - 0.35]], 90);
  const geo = latheGeo(prof.map(([r, y]) => [r, y]), 128);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vPL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPL = position;');
    s.fragmentShader = 'varying vec3 vPL;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float r = length(vPL.xz); vec3 c = vec3(0.86, 0.85, 0.8);
        float st = smoothstep(${(R * 0.86).toFixed(2)}, ${(R * 0.865).toFixed(2)}, r) * (1.0 - smoothstep(${(R * 0.885).toFixed(2)}, ${(R * 0.89).toFixed(2)}, r));
        st += smoothstep(${(R * 0.9).toFixed(2)}, ${(R * 0.903).toFixed(2)}, r) * (1.0 - smoothstep(${(R * 0.91).toFixed(2)}, ${(R * 0.913).toFixed(2)}, r));
        c = mix(c, vec3(0.36, 0.05, 0.06), clamp(st, 0.0, 1.0) * step(${(wellH * 0.9).toFixed(2)}, vPL.y));
        c *= 0.96 + 0.05 * fbm3(vPL * 0.7, 3);
        diffuseColor.rgb = c; }`);
  };
  mat.customProgramCacheKey = () => 'dplate';
  return sh(new THREE.Mesh(geo, mat));
}

// ── the teaspoon (shape from layout.tspHalfW / tspTop), stainless ──
export function teaspoonGeo() {
  const N = 160, M = 20, thick = D.TSP.thick;
  const zA = -D.TSP.bowlL, zB = D.TSP.handleL;
  const pos = [], idx = [];
  const grid = (top) => {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const z = zA + (zB - zA) * (i / N), w = D.tspHalfW(z);
      for (let j = 0; j <= M; j++) { const x = -w + 2 * w * (j / M); pos.push(x, D.tspTop(x, z) + (top ? 0 : -thick), z); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const a = base + i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
      if (top) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return base;
  };
  const tb = grid(true), bb = grid(false);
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
  return geo;
}
export function teaspoon() {
  return sh(new THREE.Mesh(teaspoonGeo(), new THREE.MeshStandardMaterial({ color: lin(0.93, 0.93, 0.94), metalness: 1.0, roughness: 0.09 })));
}

// ── the pneumatic tube station in the counter: chrome bezel, a dark throat, an open lid, and its little sign ──
export function tubeStation() {
  const T = D.TUBE;
  const g = new THREE.Group();
  const chrome = chromeMat(0.06);
  const bezel = sh(new THREE.Mesh(latheGeo(smoothProfile([[T.rIn, -1.2], [T.rIn, 0.05], [T.rIn + 0.25, 0.32], [T.rOut - 0.3, 0.32], [T.rOut, 0.05], [T.rOut + 0.05, 0]], 30), 96), chrome));
  g.add(bezel);
  // the throat: chrome going dark — a tube lit only near its mouth
  const throatMat = new THREE.MeshStandardMaterial({ color: lin(0.7, 0.7, 0.72), metalness: 1.0, roughness: 0.25, side: THREE.BackSide });
  throatMat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vTY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTY = position.y - 20.0;');
    s.fragmentShader = 'varying float vTY;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= exp(vTY * 0.3);\n#include <opaque_fragment>');
  };
  throatMat.customProgramCacheKey = () => 'tube-throat';
  const throat = new THREE.Mesh(new THREE.CylinderGeometry(T.rIn, T.rIn, 40, 64, 1, true), throatMat); throat.position.y = -20; g.add(throat);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(T.rIn, 32), new THREE.MeshBasicMaterial({ color: 0x000000 })); bottom.rotation.x = -Math.PI / 2; bottom.position.y = -39.5; g.add(bottom);
  // the lid: hinged on the far (−z) side, standing open
  const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.35, -T.rOut - 0.1); lidPivot.rotation.x = -1.92;
  const lid = sh(new THREE.Mesh(new THREE.CylinderGeometry(T.rOut - 0.1, T.rOut - 0.1, 0.35, 64), chrome)); lid.position.set(0, 0, T.rOut - 0.1); lidPivot.add(lid);
  const knob = sh(new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), chrome)); knob.position.set(0, 0.35, T.rOut * 1.5); lidPivot.add(knob);
  const hinge = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 3.2, 16), chrome)); hinge.rotation.z = Math.PI / 2; lidPivot.add(hinge);
  g.add(lidPivot); g.userData.lid = lidPivot;
  // the sign: an enamel plate on a little chrome stand behind the hole
  const tex = canvasTex(1024, 384, (c) => {
    c.fillStyle = '#f3ecd9'; c.fillRect(0, 0, 1024, 384);
    c.strokeStyle = '#9b1b1b'; c.lineWidth = 18; c.strokeRect(18, 18, 988, 348);
    c.fillStyle = '#9b1b1b'; c.font = 'bold 70px "DejaVu Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('PNEUMATIC ORDERS', 512, 112, 900);
    c.fillStyle = '#1d2a4a'; c.font = 'bold 84px "DejaVu Sans", sans-serif';
    c.fillText('→ LAUNCH CONTROL', 512, 236, 920);
    c.font = '38px "DejaVu Sans", sans-serif'; c.fillStyle = '#555'; c.fillText('DROP IN · LID OPEN · WHOOSH', 512, 322, 900);
  });
  const signMat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.08 });
  // (beside the hole, on the +x side, turned a little towards the customers — the open lid never hides it)
  const stand = new THREE.Group(); stand.position.set(T.rOut + 5.2, 0, -2.0); stand.rotation.y = -0.3; g.add(stand);
  const sign = sh(new THREE.Mesh(new RoundedBoxGeometry(13.0, 4.9, 0.25, 3, 0.1), chrome));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 4.5), signMat); face.position.z = 0.14; sign.add(face);
  sign.position.set(0, 9.0, 0); sign.rotation.x = -0.12; stand.add(sign);
  const post = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6.9, 16), chrome)); post.position.set(0, 3.45, -0.3); stand.add(post);
  const foot = sh(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.4, 32), chrome)); foot.position.set(0, 0.2, -0.3); stand.add(foot);
  g.userData.signAt = [T.x + T.rOut + 5.2, 9.0, T.z - 2.0];
  g.position.set(T.x, 0, T.z);
  return g;
}

// ── counter clutter: a napkin dispenser, a coffee cup on its saucer, a creamer, a mustard bottle, sugar packets ──
export function napkinDispenser() {
  const g = new THREE.Group();
  const chrome = chromeMat(0.07);
  const body = sh(new THREE.Mesh(new RoundedBoxGeometry(14.0, 12.0, 8.0, 5, 1.4), chrome)); body.position.y = 6.0; g.add(body);
  const napkins = sh(new THREE.Mesh(new THREE.BoxGeometry(11.0, 9.0, 0.4), new THREE.MeshStandardMaterial({ color: lin(0.92, 0.92, 0.9), roughness: 0.95 })));
  napkins.position.set(0, 6.2, 4.05); g.add(napkins);
  const napkins2 = napkins.clone(); napkins2.position.z = -4.05; g.add(napkins2);
  return g;
}
export function coffeeCup() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: lin(0.88, 0.86, 0.82), roughness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  const saucer = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [4.5, 0], [5.0, 0.4], [7.2, 1.1], [7.5, 1.4], [7.2, 1.2], [5.0, 0.75], [0.01, 0.75]], 40), 96), mat)); g.add(saucer);
  const cup = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0.75], [2.6, 0.75], [3.2, 1.1], [4.1, 3.5], [4.4, 7.4], [4.5, 7.8], [4.2, 7.8], [3.9, 3.6], [3.0, 1.5], [0.01, 1.4]], 50), 96), mat)); g.add(cup);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(4.0, 64), new THREE.MeshPhysicalMaterial({ color: lin(0.07, 0.035, 0.015), roughness: 0.05, clearcoat: 1.0 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 6.6; g.add(coffee);
  const handle = sh(new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.45, 16, 40, Math.PI * 1.25), mat)); handle.position.set(4.6, 4.6, 0); handle.rotation.z = -Math.PI * 0.62; g.add(handle);
  return g;
}
export function creamer() {
  const g = new THREE.Group();
  const chrome = chromeMat(0.08);
  g.add(sh(new THREE.Mesh(latheGeo(smoothProfile([[0.01, 0], [2.2, 0], [2.5, 0.4], [2.6, 3.8], [2.3, 5.6], [2.45, 6.3], [0.01, 6.3]], 40), 64), chrome)));
  const spout = sh(new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 24, 1, true), chrome)); spout.position.set(-2.6, 5.7, 0); spout.rotation.z = Math.PI / 2 + 0.6; g.add(spout);
  const handle = sh(new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.3, 12, 32, Math.PI * 1.2), chrome)); handle.position.set(2.7, 3.5, 0); handle.rotation.z = -Math.PI * 0.6; g.add(handle);
  return g;
}
export function sugarCaddy() {
  const g = new THREE.Group();
  const chrome = chromeMat(0.12);
  const box = sh(new THREE.Mesh(new RoundedBoxGeometry(10.0, 5.0, 6.0, 3, 0.4), chrome)); box.position.y = 2.5; g.add(box);
  const cols = ['#f3efe4', '#e8b7c4', '#9fd0e6', '#f6e3a0'];
  for (let k = 0; k < 14; k++) {
    const tex = canvasTex(64, 96, (c) => { c.fillStyle = cols[k % 4]; c.fillRect(0, 0, 64, 96); c.fillStyle = '#7a2a2a'; c.font = 'bold 15px "DejaVu Sans", sans-serif'; c.textAlign = 'center'; c.fillText('SUGAR', 32, 50); });
    const p = sh(new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.8, 4.8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })));
    p.position.set(-4.3 + k * 0.62, 5.0 + Math.sin(k * 2.7) * 0.3, 0); p.rotation.x = Math.sin(k * 1.3) * 0.08; p.rotation.z = Math.sin(k * 3.1) * 0.06; g.add(p);
  }
  return g;
}
// a little drift of salt grains under the balanced shaker
export function saltGrains(n = 60) {
  const geo = new THREE.BoxGeometry(0.06, 0.05, 0.06);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: lin(0.95, 0.95, 0.93), roughness: 0.4 }), n);
  const rnd = mulberry(7), mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, r = Math.pow(rnd(), 1.8) * 1.6; e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e); mm.compose(new THREE.Vector3(Math.cos(a) * r, 0.025, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1)); m.setMatrixAt(i, mm); }
  m.receiveShadow = true;
  return m;
}
