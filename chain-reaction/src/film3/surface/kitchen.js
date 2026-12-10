// The kitchen (surface set) of the third film: the oak table under the open window and everything on it, modelled
// in centimetres in table coordinates (x right, y up from the table top, z towards the window; see
// layout.kitchenToWorld), plus the room's furniture, curtains, steam over the tea and dust in the sunbeam.
// pose(F, S) animates the alarm clock, the table line (dominoes → paperback → hardcover), the spoon catapult (it
// flings the red ball), the small teaspoon across the saucer's rim with the waiting sugar cube, the tea (it
// shivers when the rocket's roar arrives) and the steam.
import * as THREE from 'three';
import * as L from '../../film2/layout.js';
import * as TL from '../timeline.js';
import { woodTextures } from '../../render/textures.js';
import { boxUV } from '../../render/materials.js';
import { dominoGeometry, dominoMaterial } from '../../film2/surface/dominoes.js';
import { slabQuat } from '../../film2/topple.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { lin, teacup, teapot, sugarBowl, alarmClock, book, teaspoon, pencil, orrery, smoothProfile, latheGeo } from '../../film2/surface/props.js';
import { makeCube } from '../../film2/cube.js';

const ORR = { x: -44, y: 6.0, z: 57, s: 0.62 };

const TAU = Math.PI * 2;
function sh(m) { m.castShadow = true; m.receiveShadow = true; return m; }

export function buildKitchen({ cubeMat, bulbGlass = null } = {}) {
  const endCube = makeCube(TL.CUBE);
  const K = TL.K;
  const world = new THREE.Group(); world.name = 'kitchen';
  // table space: cm, origin at the table-top centre
  const T = new THREE.Group(); T.name = 'tableSpace';
  T.position.set(L.TABLE.x, L.TABLE.y, L.TABLE.z); T.scale.setScalar(L.KSCALE);
  world.add(T);

  // ── table: oak top (planks along x), apron, turned legs ──
  const oak = woodTextures({ w: 2048, h: 1024, seed: 77, planks: 5, light: [0.66, 0.46, 0.28], dark: [0.36, 0.21, 0.10], ringFreq: 18, knots: 3, rough: [0.36, 0.58], ringAmp: 0.5, warp: 2.0 });
  const tableMat = new THREE.MeshPhysicalMaterial({ map: oak.map, roughnessMap: oak.roughnessMap, normalMap: oak.normalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 1, clearcoat: 0.45, clearcoatRoughness: 0.22 });
  const TW = L.TABLE.w * 100, TD = L.TABLE.d * 100;
  const topG = boxUV(new THREE.BoxGeometry(TW, 4, TD), 1 / 150);
  const top = sh(new THREE.Mesh(topG, tableMat)); top.position.y = -2; T.add(top);
  const legMat = new THREE.MeshPhysicalMaterial({ map: oak.map, color: lin(0.8, 0.75, 0.7), roughness: 0.55, clearcoat: 0.3 });
  const legProf = smoothProfile([[3.2, -75], [2.4, -72], [2.2, -60], [3.0, -48], [2.6, -40], [2.2, -24], [3.4, -16], [3.4, -12], [2.8, -11]], 60);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const l = sh(new THREE.Mesh(latheGeo(legProf, 24), legMat)); l.position.set(sx * (TW / 2 - 7), 0, sz * (TD / 2 - 7)); T.add(l);
  }
  for (const [w, d, x, z] of [[TW - 14, 2.4, 0, TD / 2 - 7], [TW - 14, 2.4, 0, -TD / 2 + 7], [2.4, TD - 14, TW / 2 - 7, 0], [2.4, TD - 14, -TW / 2 + 7, 0]]) {
    const a = sh(new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, 9, d), 1 / 150), tableMat)); a.position.set(x, -8.5, z); T.add(a);
  }

  // ── tea set ──
  const cup = teacup(K.cup); cup.group.position.set(K.cup.x, 0, K.cup.z); cup.group.rotation.y = 0.5; T.add(cup.group);
  // the cup (with its handle and the tea) on its own pivot, so it can chatter on the saucer when the roar arrives
  const cupBody = new THREE.Group(); cupBody.name = 'cupBody'; cup.group.add(cupBody);
  for (const o of [cup.cup, cup.tea]) cupBody.add(o);
  for (const o of [...cup.group.children]) if (o !== cupBody && o.isMesh && o.geometry.type === 'TubeGeometry') cupBody.add(o);
  // the tea shivers: standing rings (the cup's own modes) driven by the rumble
  // (uCalm: the slow surface wobble, turned down for the close look into the cup — its reflections break into blotches)
  const vibU = { uVib: { value: 0 }, uCalm: { value: 1 } };
  { const m = cup.tea.material, orig = m.onBeforeCompile;
    m.onBeforeCompile = (sh) => { orig(sh); Object.assign(sh.uniforms, vibU);
      sh.fragmentShader = sh.fragmentShader.replace('uniform float uTime, uRip, uRipT;', 'uniform float uTime, uRip, uRipT, uVib, uCalm;')
        .replace('#define TEAH(q) (0.012 *', '#define TEAH(q) (uVib * 0.032 * (cos(length((q)) * 4.1) * sin(uTime * 83.0) + 0.6 * cos(length((q)) * 7.3 + 0.5) * sin(uTime * 131.0 + 1.0)) + 0.012 * uCalm *'); };
    m.customProgramCacheKey = () => 'tea3'; }
  const pot = teapot(); pot.position.set(34, 0, 18); pot.rotation.y = 2.6; T.add(pot);
  const bowl = sugarBowl(cubeMat); bowl.position.set(-24, 0, 14); T.add(bowl);
  // a small plate with a half-eaten croissant-like roll? keep the table calm: a folded linen napkin
  const nap = sh(new THREE.Mesh(new RoundedBoxPlane(16, 0.6, 14), new THREE.MeshStandardMaterial({ color: lin(0.86, 0.84, 0.78), roughness: 0.95 })));
  nap.position.set(44, 0.3, -16); nap.rotation.y = 0.25; T.add(nap);

  // ── the alarm clock (face towards +x, along the line) ──
  const clock = alarmClock(); T.add(clock.group);

  // ── the table line: six ivory dominoes, the paperback, the hardcover ──
  const lineParts = [];
  const dg = dominoGeometry();
  K.slabs.forEach((s, k) => {
    let o;
    if (s.kind === 'domino') {
      o = sh(new THREE.Mesh(dg, dominoMaterial({ vals: [[1, 2], [3, 1], [2, 4], [5, 3], [4, 6], [6, 5]][k], scale: s.h * 0.01 })));
      o.scale.setScalar(s.h);
    } else {
      o = book(s);
    }
    T.add(o); lineParts.push(o);
  });

  // ── spoon catapult on a pencil ──
  const sp = K.spoon;
  const spoon = teaspoon({ bowlL: sp.bowlL, handleL: sp.handleL });
  const spoonPivot = new THREE.Group(); spoonPivot.position.set(sp.x, sp.yPivot, sp.zPivot); T.add(spoonPivot);
  spoonPivot.add(spoon.mesh);
  const pen = pencil({ r: sp.pencilR }); pen.position.set(sp.x + 1.5, 0, sp.zPivot); T.add(pen);

  // ── the small teaspoon across the saucer's rim, its bowl on the table holding the sugar cube ──
  const ts = TL.TSP;
  const tsp = teaspoon({ bowlL: ts.bowlL, handleL: ts.handleL });
  const tspPivot = new THREE.Group(); tspPivot.position.set(ts.pivot[0], ts.pivot[1], ts.pivot[2]); tspPivot.rotation.y = ts.yaw; T.add(tspPivot);
  const tspTilt = new THREE.Group(); tspPivot.add(tspTilt); tspTilt.add(tsp.mesh);
  T.add(endCube.mesh);

  // ── the windowsill: the desk orrery (its bulb on) and a pot of basil; the moth on the window frame ──
  const orr = orrery({ s: ORR.s, bulbGlass, earthMat: paintedBall('earth'), moonMat: paintedBall('moon') });
  orr.group.position.set(ORR.x, ORR.y, ORR.z); T.add(orr.group);
  // the bulb lights its little planets (warm, unshadowed; only noticeable where the sun does not reach)
  const bulbLight = new THREE.PointLight(new THREE.Color(1.0, 0.62, 0.30), 0.0, 0.3, 2);
  bulbLight.position.set(0, 16.0 * ORR.s, 0); orr.group.add(bulbLight);
  // the lit bulb's halo (it is what the moth flies to): a soft additive glow around the filament
  const bulbGlow = (() => {
    const n = 64, d = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r2 = x * x + y * y;
      const v = Math.max(0, Math.exp(-r2 * 9) * 0.75 + Math.exp(-r2 * 2.5) * 0.25) * Math.max(0, 1 - r2);
      const k = (j * n + i) * 4; d[k] = d[k + 1] = d[k + 2] = Math.round(255 * Math.min(1, v)); d[k + 3] = 255;
    }
    const tex = new THREE.DataTexture(d, n, n); tex.needsUpdate = true; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    const m = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.0, 0.62, 0.3).multiplyScalar(1.6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(m); sp.scale.set(5.2 * ORR.s, 5.2 * ORR.s, 1); sp.position.set(0, 3.4 * ORR.s, 0);
    sp.userData.noVel = true; sp.renderOrder = 6; orr.sun.add(sp);
    return sp;
  })();
  const basilPot = sh(new THREE.Mesh(latheGeo(smoothProfile([[0.001, 0], [3.6, 0], [4.4, 7], [4.8, 7.4], [4.7, 8.2], [4.3, 8.2]], 30), 48), new THREE.MeshStandardMaterial({ color: lin(0.62, 0.30, 0.18), roughness: 0.85 })));
  basilPot.position.set(46, 6.0, 57); T.add(basilPot);
  const leafG = new THREE.SphereGeometry(1, 10, 8); leafG.scale(1, 0.25, 0.6);
  const leaves = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: lin(0.16, 0.38, 0.10), roughness: 0.6, side: THREE.DoubleSide }), 90);
  { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let sd = 5; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < 90; i++) { const a = r() * TAU, rr = r() * 4.5, y = 8 + r() * 9; e.set((r() - 0.5) * 1.2, a, (r() - 0.5) * 1.0); q.setFromEuler(e); m.compose(new THREE.Vector3(46 + Math.cos(a) * rr, 6 + y, 57 + Math.sin(a) * rr), q, new THREE.Vector3(1, 1, 1).multiplyScalar(1.4 + r() * 1.3)); leaves.setMatrixAt(i, m); } }
  leaves.castShadow = true; T.add(leaves);

  // ── steam: three camera-facing sheets of drifting noise over the cup ──
  const steamU = { uTime: { value: 0 }, uBright: { value: 1.0 }, uAmt: { value: 1.0 } };
  const steamMat = new THREE.ShaderMaterial({
    uniforms: steamU, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`varying vec2 vUv; varying float vSeed; attribute float seed;
      void main(){ vUv = uv; vSeed = seed;
        vec4 c = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0);
        c.xy += vec2(position.x, 0.0) * vec2(length(modelMatrix[0].xyz), 1.0);
        gl_Position = projectionMatrix * c; }`,
    fragmentShader: NOISE_GLSL + /* glsl */`uniform float uTime, uBright, uAmt; varying vec2 vUv; varying float vSeed;
      void main(){
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float t = uTime * 0.55 + vSeed * 7.0;
        float sway = 0.25 * sin(p.y * 3.0 - t * 1.3 + vSeed * 4.0) * p.y;
        float x = p.x - sway - 0.15 * (fbm2(vec2(p.y * 2.0 - t, vSeed * 3.0), 3) - 0.5) * p.y * 2.0;
        float width = 0.18 + 0.55 * p.y;
        float body = exp(-x * x / (width * width) * 3.0);
        float n = fbm2(vec2(x * 3.0, p.y * 4.0 - t * 2.2) + vSeed * 11.0, 5);
        float wisps = smoothstep(0.45, 0.9, n + 0.2 * (1.0 - p.y)) * (0.6 + 0.4 * fbm2(vec2(x * 7.0, p.y * 9.0 - t * 3.0), 3));
        float a = body * wisps * smoothstep(0.0, 0.12, p.y) * (1.0 - smoothstep(0.45, 1.0, p.y)) * 0.2 * uAmt;
        gl_FragColor = vec4(vec3(0.95, 0.95, 0.97) * uBright * a, a);
      }`,
  });
  steamMat.blending = THREE.CustomBlending; steamMat.blendSrc = THREE.OneFactor; steamMat.blendDst = THREE.OneMinusSrcAlphaFactor;
  const steam = new THREE.Group(); steam.position.set(K.cup.x, cup.teaY, K.cup.z); T.add(steam);
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(9, 22); g.translate(0, 11, 0);
    g.setAttribute('seed', new THREE.Float32BufferAttribute(new Array(4).fill(i * 0.37 + 0.1), 1));
    const m = new THREE.Mesh(g, steamMat); m.frustumCulled = false; m.renderOrder = 10; m.position.set((i - 1) * 0.8, 0, (i - 1) * 0.5);
    m.userData.noVel = true;
    steam.add(m);
  }

  // ── dust motes in the sunbeam (lit only where the sun reaches them through the window) ──
  const NM = 1600;
  const mp = new Float32Array(NM * 3), ms = new Float32Array(NM);
  { let sd = 9; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < NM; i++) { mp[i * 3] = (r() - 0.5) * 1.6; mp[i * 3 + 1] = 1.08 + r() * 0.9; mp[i * 3 + 2] = -0.3 - r() * 1.4; ms[i] = r(); } }
  const dg2 = new THREE.BufferGeometry(); dg2.setAttribute('position', new THREE.BufferAttribute(mp, 3)); dg2.setAttribute('seed', new THREE.BufferAttribute(ms, 1));
  const dustU = { uTime: { value: 0 }, uSun: { value: L.SUN_DIR.clone() }, uScale: { value: 1.0 }, uOrigin: { value: new THREE.Vector3() }, uAmt: { value: 1.0 } };
  const dust = new THREE.Points(dg2, new THREE.ShaderMaterial({
    uniforms: dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute float seed; uniform float uTime, uScale, uAmt; uniform vec3 uSun, uOrigin; varying float vA;
      void main(){
        vec3 p = position;
        p += vec3(sin(uTime * 0.13 + seed * 40.0), sin(uTime * 0.09 + seed * 23.0) * 0.6 + 0.2 * fract(uTime * 0.004 + seed) , cos(uTime * 0.11 + seed * 31.0)) * 0.05;
        vec3 wp = p;   // world (set) coords, the group sits at the set origin
        // lit if the ray towards the sun passes through the window opening (inner wall face z = -0.28)
        float t = (-0.28 - wp.z) / (-uSun.z);
        vec3 h = wp - uSun * t;
        float lit = step(0.0, t) * step(-0.62, h.x) * step(h.x, 0.62) * step(1.15, h.y) * step(h.y, 2.26);
        vA = lit * (0.4 + 0.6 * seed) * uAmt;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.6 + 1.4 * seed) / max(0.05, -mv.z);
      }`,
    fragmentShader: /* glsl */`varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 14.0) * vA; gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * a * 1.4, a); }`,
  }));
  dust.frustumCulled = false; dust.userData.noVel = true; world.add(dust);

  // ── room furniture (metres, in the kitchen group) ──
  const R = { x0: -3.0, x1: 3.0, z0: -4.6, z1: -0.28, y0: L.HOUSE.plinth, y1: 2.78 };
  const pine = woodTextures({ w: 1024, h: 1024, seed: 61, light: [0.72, 0.52, 0.32], dark: [0.48, 0.30, 0.15], ringFreq: 16, knots: 2, rough: [0.5, 0.7] });
  const pineMat = new THREE.MeshStandardMaterial({ map: pine.map, roughnessMap: pine.roughnessMap, roughness: 1, color: lin(0.95, 0.92, 0.9) });
  const paintMat = new THREE.MeshStandardMaterial({ color: lin(0.44, 0.58, 0.55), roughness: 0.6 });
  const bx = (w, h, d, m, x, y, z) => { const o = sh(new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), 1.2), m)); o.position.set(x, y, z); world.add(o); return o; };
  // dresser against the back wall with plates
  bx(1.6, 0.9, 0.5, paintMat, 0.4, R.y0 + 0.45, R.z0 + 0.25);
  bx(1.64, 0.04, 0.54, pineMat, 0.4, R.y0 + 0.92, R.z0 + 0.27);
  bx(1.5, 1.0, 0.04, paintMat, 0.4, R.y0 + 1.45, R.z0 + 0.04);
  for (const y of [1.25, 1.6, 1.92]) bx(1.5, 0.025, 0.24, pineMat, 0.4, R.y0 + y, R.z0 + 0.14);
  for (const x of [-0.37, 1.17]) bx(0.04, 1.06, 0.26, paintMat, x, R.y0 + 1.45, R.z0 + 0.14);
  const plateMat = new THREE.MeshPhysicalMaterial({ color: lin(0.92, 0.91, 0.88), roughness: 0.2, clearcoat: 1 });
  const plateG = latheGeo(smoothProfile([[0.001, 0], [0.06, 0], [0.09, 0.008], [0.12, 0.02], [0.125, 0.022], [0.11, 0.016], [0.001, 0.008]], 20), 40);
  for (let i = 0; i < 6; i++) { const p = sh(new THREE.Mesh(plateG, plateMat)); p.position.set(-0.2 + i * 0.23, R.y0 + 1.27 + 0.11, R.z0 + 0.09); p.rotation.x = Math.PI / 2 - 0.25; world.add(p); }
  const jarMat = new THREE.MeshPhysicalMaterial({ color: lin(0.7, 0.75, 0.7), roughness: 0.1, transparent: true, opacity: 0.5 });
  const jarCols = [lin(0.75, 0.45, 0.15), lin(0.6, 0.1, 0.1), lin(0.85, 0.78, 0.5), lin(0.3, 0.2, 0.12)];
  for (let i = 0; i < 7; i++) {
    const j = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 20), new THREE.MeshStandardMaterial({ color: jarCols[i % 4], roughness: 0.5 }))); j.position.set(-0.25 + i * 0.2, R.y0 + 1.62 + 0.07, R.z0 + 0.12); world.add(j);
    const lid = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 20), new THREE.MeshStandardMaterial({ color: lin(0.8, 0.1, 0.08), roughness: 0.6 }))); lid.position.set(-0.25 + i * 0.2, R.y0 + 1.77, R.z0 + 0.12); world.add(lid);
  }
  // copper pans on the right wall
  const copper = new THREE.MeshStandardMaterial({ color: lin(0.85, 0.45, 0.28), metalness: 1, roughness: 0.3 });
  bx(1.2, 0.02, 0.02, copper, 2.9, 1.95, -1.6).rotation.y = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const r = 0.09 + i * 0.025;
    const pan = sh(new THREE.Mesh(latheGeo([[0.001, 0], [r * 0.85, 0], [r, r * 0.5], [r * 1.02, r * 0.52], [r * 0.95, 0.008], [0.001, 0.008]], 40), copper));
    pan.position.set(2.92, 1.75 - r, -1.2 - i * 0.28); pan.rotation.z = Math.PI / 2; world.add(pan);
  }
  // shelf with jars on the left wall, a chair at the table
  bx(0.26, 0.03, 1.4, pineMat, -2.85, 1.7, -1.6);
  for (let i = 0; i < 6; i++) { const j = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 20), jarMat)); j.position.set(-2.85, 1.81, -2.1 + i * 0.2); world.add(j); }
  const chair = new THREE.Group(); chair.position.set(0.25, R.y0, -1.62); chair.rotation.y = 0.12; world.add(chair);
  const cb = (w, h, d, x, y, z) => { const o = sh(new THREE.Mesh(boxUV(new THREE.BoxGeometry(w, h, d), 1.2), pineMat)); o.position.set(x, y, z); chair.add(o); };
  cb(0.44, 0.04, 0.42, 0, 0.45, 0); for (const x of [-0.19, 0.19]) for (const z of [-0.18, 0.18]) cb(0.04, 0.45, 0.04, x, 0.225, z);
  for (const x of [-0.19, 0.19]) cb(0.04, 0.5, 0.04, x, 0.72, -0.19); cb(0.42, 0.12, 0.03, 0, 0.9, -0.19); cb(0.42, 0.05, 0.03, 0, 0.7, -0.19);

  // ── curtains: two linen panels gathered at the window sides (inside), with a faint translucent glow ──
  const curtainMat = new THREE.MeshStandardMaterial({ color: lin(0.93, 0.90, 0.82), roughness: 0.95, side: THREE.DoubleSide, emissive: lin(1.0, 0.92, 0.80), emissiveIntensity: 0.12 });
  for (const side of [-1, 1]) {
    const cg = new THREE.PlaneGeometry(0.42, 1.55, 40, 20);
    const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.035 * Math.sin((x + 0.21) * 48) * (0.6 + 0.4 * (0.75 - y) / 1.5)); }
    cg.computeVertexNormals();
    const c = new THREE.Mesh(cg, curtainMat); c.castShadow = true; c.receiveShadow = true;
    c.position.set(side * (L.WINDOW.x1 + 0.17), (L.WINDOW.y0 + L.WINDOW.y1) / 2 + 0.12, -0.33);
    world.add(c);
  }
  // window light into the room (sky through the opening)
  const winLight = new THREE.RectAreaLight(0xdfe9ff, 1.0, L.WINDOW.x1 - L.WINDOW.x0, L.WINDOW.y1 - L.WINDOW.y0);
  winLight.position.set((L.WINDOW.x0 + L.WINDOW.x1) / 2, (L.WINDOW.y0 + L.WINDOW.y1) / 2, -0.3);
  winLight.lookAt(winLight.position.x, winLight.position.y, -2);
  world.add(winLight);

  // ── the splash of the returning cube (table cm, real time at the plop): a crown of droplets and a central jet ──
  const NS = 46;
  // tea is translucent: lit through, a droplet glows amber rather than reading as a dark bead
  const dropMat = new THREE.MeshPhysicalMaterial({ color: lin(0.52, 0.30, 0.12), roughness: 0.04, transmission: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.02,
    emissive: lin(0.46, 0.24, 0.08), emissiveIntensity: 0.4, envMapIntensity: 1.3 });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), dropMat, NS + 1);
  drops.castShadow = false; drops.receiveShadow = false; drops.frustumCulled = false; T.add(drops);
  const SP = [];
  { let sd = 41; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < NS; i++) { const a = i / NS * Math.PI * 2 + (r() - 0.5) * 0.25, up = 55 + r() * 45, out = 18 + r() * 26, rad = 0.07 + Math.pow(r(), 2) * 0.16, d0 = r() * 0.012;
      SP.push({ a, up, out, rad, d0 }); } }
  const _sm = new THREE.Matrix4(), _sq = new THREE.Quaternion(), _sv = new THREE.Vector3(), _ss = new THREE.Vector3();
  function poseSplash(F, S) {
    const t = S - TL.PLOP.S;
    drops.visible = t > 0 && t < 0.6;
    if (!drops.visible) return;
    const px = TL.PLOPC.pIn[0], pz = TL.PLOPC.pIn[2];
    const y0 = cup.teaY, g = 981;
    for (let i = 0; i < NS; i++) {
      const d = SP[i], tt = t - d.d0;
      let y = y0 + d.up * tt - 0.5 * g * tt * tt, sc = d.rad;
      const rr = 0.7 + d.out * tt;
      if (tt < 0 || y < y0 - 0.3 || rr > cup.rimR + 0.4 && y < y0 + 0.5) sc = 0;
      _sv.set(px + Math.cos(d.a) * rr, Math.max(y, y0), pz + Math.sin(d.a) * rr);
      const st = Math.min(2.2, 1 + Math.abs(d.up - g * tt) * 0.006);
      _sq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(d.a) * d.out, d.up - g * tt, Math.sin(d.a) * d.out).normalize());
      _sm.compose(_sv, _sq, _ss.set(sc, sc * st, sc));
      drops.setMatrixAt(i, _sm);
    }
    // the Worthington jet: rises from the middle after the crown, then falls back
    const tj = t - 0.05, hj = Math.max(0, 40 * tj - 0.5 * g * tj * tj);
    const sj = tj > 0 && hj > 0.05 ? 1 : 0;
    _sm.compose(_sv.set(px, y0 + hj * 0.5, pz), _sq.identity(), _ss.set(0.32 * sj, Math.max(0.01, hj * 0.5 + 0.2) * sj, 0.32 * sj));
    drops.setMatrixAt(NS, _sm);
    drops.instanceMatrix.needsUpdate = true;
  }

  // ── pose ──
  const angles = new Float64Array(K.slabs.length);
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  const _ce = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: true };
  function pose(F, S) {
    // clock: time of day (7:00:00 at the alarm), ringing, walking towards the first domino
    const cp = TL.clockPose(F);
    clock.group.position.set(K.clock.x + cp.dx, cp.hop, K.clock.z);
    clock.group.rotation.set(0, cp.rot, cp.rot * 0.5);
    clock.setTime(TL.clockSeconds(F));
    clock.setRing(cp.ring, F);
    // table line
    K.line.angles(F, angles, (i, t) => 0);
    angles[7] = TL.hardcoverAngle(F, angles[7]);
    K.slabs.forEach((s, k) => {
      const o = lineParts[k];
      o.position.set(s.x, s.y, s.z);
      o.quaternion.copy(slabQuat(s.psi, angles[k], q));
    });
    spoonPivot.rotation.x = -TL.spoonTilt(F);
    // tea, steam, dust
    cup.teaU.uTime.value = S;
    steamU.uTime.value = S;
    dustU.uTime.value = S;
    const plop = TL.PLOP;
    if (plop && F > plop.F) { cup.teaU.uRip.value = 1; cup.teaU.uRipT.value = TL.worldTime(plop.F); cup.teaU.uRipP.value.set(plop.x, plop.y); }
    else cup.teaU.uRip.value = 0;
    // the orrery stands still on the sill, its bulb off
    orr.arms.forEach((a, i) => { a.rotation.y = 0.7 + i * 1.9; });
    orr.moonArm.rotation.y = 2.2;
    orr.filMat.emissiveIntensity = 0.0;
    bulbGlow.visible = false; bulbLight.intensity = 0;
    // the rocket's roar: the cup chatters on the saucer, the tea shivers
    const rb = TL.rumble(F);
    vibU.uVib.value = rb;
    cupBody.position.set(rb * 0.05 * Math.sin(F * 151), rb * 0.035 * Math.abs(Math.sin(F * 97)), rb * 0.05 * Math.sin(F * 123 + 1));
    cupBody.rotation.set(rb * 0.006 * Math.sin(F * 89), 0, rb * 0.006 * Math.sin(F * 113 + 2));
    // the teaspoon and the sugar cube
    tspTilt.rotation.x = -TL.tspTilt(F);
    const ce = TL.cubeEnd(F, _ce);
    endCube.mesh.position.set(ce.pos[0], ce.pos[1], ce.pos[2]); endCube.mesh.quaternion.copy(ce.quat);
    endCube.mesh.visible = ce.visible;
    // the splash of the cube's plop
    poseSplash(F, S);
  }
  return { group: world, T, cup, cupBody, clock, lineParts, spoon, spoonPivot, tsp, tspPivot, endCube, orrery: orr, steam, steamU, vibU, dust, dustU, winLight, bulbLight, drops, pose };
}

// flat rounded slab for the napkin
function RoundedBoxPlane(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d, 8, 1, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + 0.15 * Math.sin(x * 0.9) * Math.cos(z * 0.7)); }
  g.computeVertexNormals();
  return g;
}

// toy planets for the orrery: hand-painted, varnished balls (procedural paint from the local position)
function paintedBall(kind) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vBP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = normalize(position);');
    sh.fragmentShader = 'varying vec3 vBP;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', kind === 'earth' ? /* glsl */`
      float n = fbm3(vBP * 2.3 + vec3(3.1, 0.4, 1.7), 5) + 0.18 * fbm3(vBP * 9.0, 3);
      float land = smoothstep(0.56, 0.59, n);
      vec3 sea = mix(vec3(0.05, 0.17, 0.36), vec3(0.07, 0.24, 0.42), fbm3(vBP * 6.0, 3));
      vec3 gr = mix(vec3(0.30, 0.36, 0.14), vec3(0.60, 0.48, 0.26), smoothstep(0.5, 0.75, fbm3(vBP * 4.0 + 7.0, 3)));
      vec3 col = mix(sea, gr, land);
      col = mix(col, vec3(0.85, 0.86, 0.88), smoothstep(0.93, 0.97, vBP.y + 0.04 * fbm3(vBP * 8.0, 2)));
      col = mix(col, vec3(0.85, 0.86, 0.88), smoothstep(0.93, 0.97, -vBP.y + 0.04 * fbm3(vBP * 8.0, 2)));
      // the painter's brush: streaks along the latitude
      col *= 0.9 + 0.12 * vnoise(vec2(atan(vBP.z, vBP.x) * 40.0, vBP.y * 3.0));
      diffuseColor.rgb = col;` : /* glsl */`
      float n = fbm3(vBP * 2.0 + vec3(1.3, 2.2, 0.7), 4);
      vec3 col = mix(vec3(0.40, 0.395, 0.38), vec3(0.20, 0.20, 0.195), smoothstep(0.5, 0.6, n));
      // painted craters: little rings
      for (int k = 0; k < 3; k++) {
        vec3 q = vBP * (5.0 + float(k) * 4.0) + float(k) * 3.7;
        vec3 c = floor(q) + 0.5 + (vec3(h13(floor(q)), h13(floor(q) + 5.1), h13(floor(q) + 9.3)) - 0.5) * 0.5;
        float d = length(q - c), r = 0.18 + 0.15 * h13(floor(q) + 2.0);
        col *= 1.0 - 0.22 * smoothstep(r * 0.9, r * 0.6, d) + 0.12 * smoothstep(0.06, 0.0, abs(d - r));
      }
      col *= 0.92 + 0.1 * vnoise(vec2(atan(vBP.z, vBP.x) * 30.0, vBP.y * 2.0));
      diffuseColor.rgb = col;`);
  };
  m.customProgramCacheKey = () => 'toyball_' + kind;
  return m;
}
