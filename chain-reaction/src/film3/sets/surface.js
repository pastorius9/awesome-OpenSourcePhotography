// The surface set of the third film (metres): sky, valley and mountains, the house with the kitchen, the garden with
// the gnome and the putting green, the red rubber ball, and — 1.2 km down the valley — the launch pad with the
// rocket. Rendered camera-relative (root offset by the frame's origin).
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import * as L from '../../film2/layout.js';
import * as TL from '../timeline.js';
import { skyUniforms, makeSkyDome, renderSkyTable, renderSkyEnv } from '../../film2/sky.js';
import { buildTerrain } from '../../film2/surface/terrain.js';
import { buildHouse } from '../../film2/surface/house.js';
import { buildGarden } from '../../film2/surface/garden.js';
import { buildTrees } from '../../film2/surface/trees.js';
import { buildClouds } from '../../film2/surface/clouds.js';
import { buildMeteor } from '../../film2/surface/meteor.js';
import { makeCube } from '../../film2/cube.js';
import { lin, latheGeo, smoothProfile } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { buildKitchen } from '../surface/kitchen.js';
import { buildGnome } from '../surface/gnome.js';
import { PAD, flattenPad } from '../surface/pad.js';
import { buildLaunch } from '../launch/pad.js';
import * as LC from '../lcc/layout.js';
import { buildLcc } from '../lcc/build.js';
import { golfBall } from '../moon/props.js';

// the launch complex is kept clear of trees: round the pad, round the control centre, and the strip between them
function siteClear(x, z) {
  if (Math.hypot(x - PAD.x, z - PAD.z) < 260) return true;
  const A = LC.LCC;
  if (Math.hypot(x - A.x, z - A.z) < 70) return true;
  const ax = PAD.x - A.x, az = PAD.z - A.z, len = Math.hypot(ax, az);
  const t = ((x - A.x) * ax + (z - A.z) * az) / (len * len);
  if (t < 0 || t > 1) return false;
  return Math.abs((x - A.x) * az - (z - A.z) * ax) / len < 60 + 0.1 * t * len;
}

export async function buildSurface(ctx) {
  const { renderer, status } = ctx;
  RectAreaLightUniformsLib.init();
  flattenPad();
  const scene = new THREE.Scene(); scene.name = 'surface';
  const root = new THREE.Group(); root.name = 'surfaceRoot'; scene.add(root);
  status('surface: sky');
  const skyU = skyUniforms({ sunDir: L.SUN_DIR, turbidity: 2.4, rayleigh: 1.25, mie: 0.0055, mieG: 0.8, gain: 1.0 });
  const dome = makeSkyDome(skyU); scene.add(dome);
  const skyTable = renderSkyTable(renderer, skyU);
  skyU.skyGroundCol.value.setRGB(0.05, 0.06, 0.035);
  const envOut = renderSkyEnv(renderer, skyU);
  scene.environment = envOut; scene.environmentIntensity = 1.0;
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.89, 0.74), 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02;
  root.add(sun, sun.target);
  status('surface: terrain');
  const terrain = buildTerrain(); root.add(terrain.mesh);
  status('surface: house');
  const house = buildHouse(); root.add(house.group);
  status('surface: kitchen');
  const cubeCm = makeCube(TL.CUBE);
  const kitchen = buildKitchen({ cubeMat: cubeCm.mesh.material });
  root.add(kitchen.group);
  status('surface: garden');
  const garden = buildGarden(); root.add(garden.group);
  const green = await buildGreen(garden, terrain); root.add(green.group);
  status('surface: clouds');
  const clouds = buildClouds(); root.add(clouds.mesh); clouds.setSun(sun);
  const meteor = buildMeteor({ W: ctx.W, H: ctx.H, sunTo: [-L.SUN_DIR.x, -L.SUN_DIR.y, -L.SUN_DIR.z] }); root.add(meteor.group); meteor.group.visible = false;
  status('surface: trees');
  const trees = buildTrees({ skip: siteClear }); root.add(trees.group);
  trees.place(0, 60, 1400);
  status('surface: ball');
  const ball = redBall(TL.BALL_R); root.add(ball);
  // the golf ball home from the Moon: singed on one side, glowing while it is still fast; a thin wisp of smoke
  // rises from it where it comes to rest
  const golf = golfBall(TL.GOLF_R); root.add(golf); golf.visible = false;
  const golfU = scorchGolf(golf.material);
  const wisp = golfWisp(); root.add(wisp.group);
  // the Moon in the morning sky: pale, half lit, low over the valley (seen through the kitchen window at the end)
  const moonDisc = skyMoon(); root.add(moonDisc.mesh);
  // the film's own gnome (glazed ceramic, facing the putting green), in place of the garden's
  const gnome = buildGnome();
  garden.gnome.clear(); garden.gnome.rotation.y = TL.GNOME.yaw; garden.gnome.add(gnome.group);
  // the pad and the rocket (filled in by the launch module)
  status('surface: launch pad');
  const pad = await buildLaunch(ctx);
  if (pad) root.add(pad.group);
  // the launch control centre (its firing room looks down the valley at the pad)
  status('surface: launch control');
  const lcc = buildLcc(ctx, { sunDir: L.SUN_DIR }); root.add(lcc.group);
  let curLcc = false;

  const sunAngle = 0.53 * Math.PI / 180;

  // ── interior light probe: the kitchen seen from above the table (sunlit table, the window, the garden) ──
  status('surface: kitchen probe');
  let envKitchen = null;
  {
    kitchen.pose(3.0, 3.0);
    terrain.place(0, 0, 0, 0, 0);
    for (const o of house.origins) o.value.set(0, 0, 0);
    root.position.set(0, 0, 0); root.updateMatrixWorld(true);
    fitShadow({ center: [0, 1.2, -1.2], radius: 3.2, depth: 40 });
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.02, 2000, crt);
    cc.position.set(0, 1.45, -1.25); scene.add(cc);
    dome.visible = true;
    ball.visible = false;
    renderer.shadowMap.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = null;
    cc.update(renderer, scene);
    let e1 = pm.fromCubemap(crt.texture);
    scene.environment = e1.texture; scene.environmentIntensity = 0.85;
    cc.update(renderer, scene);
    envKitchen = pm.fromCubemap(crt.texture).texture;
    e1.dispose();
    scene.environment = envOut; scene.environmentIntensity = 1.0;
    pm.dispose(); scene.remove(cc); crt.dispose();
    ball.visible = true;
  }

  // ── the firing room's light probe, over the launch console (two bounces of the sun let in by the glass) ──
  status('surface: launch control probe');
  let envLcc = null;
  {
    kitchen.group.visible = false; garden.group.visible = false; green.group.visible = false; ball.visible = false;
    root.position.set(0, 0, 0); root.updateMatrixWorld(true);
    for (const o of house.origins) o.value.set(0, 0, 0);
    terrain.place(LC.LCC.x, LC.LCC.z + 200, LC.LCC.x, LC.LCC.z, 3.0);
    trees.place(Math.round(LC.LCC.x / 100) * 100, Math.round((LC.LCC.z + 100) / 100) * 100, 1400);
    const F0 = LC.L_START + 0.3;
    lcc.pose({ F: F0, lcc: true }, LC.lccTime(F0), new THREE.Vector3());
    curLcc = true;
    fitShadow({ center: LC.lw(0, 1.0, -5.5), radius: 11, depth: 40, bias: -0.0001 });
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.05, 8000, crt);
    cc.position.set(...LC.lw(LC.DESK.x + 0.35, 1.4, LC.DESK.z - 0.25)); scene.add(cc);
    dome.visible = true;
    scene.environment = envOut; scene.environmentIntensity = 1.0;
    renderer.shadowMap.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer);
    lcc.setEnv(envOut, 0.0);
    cc.update(renderer, scene);
    const e1 = pm.fromCubemap(crt.texture);
    lcc.setEnv(e1.texture, 1.0);
    cc.update(renderer, scene);
    envLcc = pm.fromCubemap(crt.texture).texture;
    lcc.setEnv(envLcc, 1.0);
    e1.dispose(); pm.dispose(); scene.remove(cc); crt.dispose();
    kitchen.group.visible = true; garden.group.visible = true; green.group.visible = true; ball.visible = true;
    curLcc = false;
  }

  function fitShadow(sh) {
    const c = new THREE.Vector3(...sh.center), radius = sh.radius, depth = sh.depth || Math.max(60, radius * 3);
    const dist = depth;
    const cam = sun.shadow.camera;
    const texel = (2 * radius) / sun.shadow.mapSize.x;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), L.SUN_DIR, new THREE.Vector3(0, 1, 0));
    const inv = m.clone().invert();
    const lc = c.clone().applyMatrix4(inv);
    lc.x = Math.round(lc.x / texel) * texel; lc.y = Math.round(lc.y / texel) * texel;
    const snapped = lc.applyMatrix4(m);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(L.SUN_DIR, -dist);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = Math.max(0.01, dist - depth); cam.far = dist + depth;
    cam.updateProjectionMatrix();
    sun.shadow.radius = (cam.far - cam.near) * Math.tan(sunAngle / 2) / (2 * radius) * 0.5;
    sun.shadow.bias = sh.bias ?? (-0.00008 * (400 / depth) - 0.00002);
    sun.shadow.normalBias = texel * 1.2;
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }

  const _bs = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: true, phase: '' };
  const _gs = { pos: [0, 0, 0], quat: new THREE.Quaternion(), visible: false, heat: 0 };
  const set = {
    name: 'surface', scene, root, units: 1, minNear: 0.0015, far: 4e5,
    sun, terrain, house, kitchen, garden, green, trees, clouds, meteor, ball, golf, golfU, wisp, moonDisc, pad, lcc, skyU, skyTable, envOut, envKitchen, envLcc, dome,
    pose(S, fr, origin) {
      const F = fr.F;
      const tc = fr.terrain || fr.cam.pos;
      terrain.place(tc[0], tc[2], fr.cam.pos[0], fr.cam.pos[2], S);
      for (const o of house.origins) o.value.copy(origin);
      const inK = fr.kitchen !== false;
      kitchen.group.visible = inK;
      if (inK) { kitchen.pose(F, S); kitchen.steamU.uBright.value = fr.steam ?? 1; kitchen.steamU.uAmt.value = fr.steamAmt ?? 1; kitchen.vibU.uCalm.value = fr.teaCalm ?? 1; }
      kitchen.winLight.visible = !!fr.interior;
      clouds.mesh.visible = !!fr.clouds;
      if (fr.clouds) { clouds.U.uBase.value = typeof fr.clouds === 'number' ? fr.clouds : 1700; clouds.place(fr.cam.pos[0], fr.cam.pos[2], S); }
      meteor.pose(fr.meteor || null, fr.cam.pos, S, fr.cam.focal);
      trees.group.visible = fr.trees !== false;
      if (fr.treesC) trees.place(fr.treesC[0], fr.treesC[1], fr.treesR ?? 1400);
      garden.group.visible = fr.garden !== false;
      for (const b of garden.group.userData.birches || []) b.visible = fr.birch !== false;
      if (garden.group.visible) {
        garden.pose(F, S, 0, [1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9]);
        // the bonk: the gnome rocks back on its heel and forward again
        const rk = TL.gnomeRock(F);
        gnome.rock(rk);
      }
      green.group.visible = garden.group.visible;
      if (green.group.userData.turfU?.uOriginXZ) green.group.userData.turfU.uOriginXZ.value.set(origin.x, origin.z);
      const gc = fr.grass || [fr.cam.pos[0], fr.cam.pos[2]];
      garden.grass.U.uCenter.value.set(gc[0], gc[1]);
      garden.grass.U.uTime.value = S;
      garden.grass.U.uMode.value = fr.grassMode ?? 0;
      garden.grass.U.uLift.value = fr.grassMode ? terrain.sample(gc[0], gc[1]) : 0;
      const bs = TL.ballState(F, _bs);
      ball.position.set(bs.pos[0], bs.pos[1], bs.pos[2]); ball.quaternion.copy(bs.quat);
      ball.visible = bs.visible && fr.ball !== false;
      const gs = TL.golfState(F, _gs);
      golf.visible = gs.visible && fr.golf !== false;
      if (golf.visible) { golf.position.set(gs.pos[0], gs.pos[1], gs.pos[2]); golf.quaternion.copy(gs.quat); }
      golfU.uHeat.value = gs.heat || 0;
      wisp.pose(F, S, gs, origin);
      moonDisc.mesh.visible = fr.moon !== false;
      if (pad) pad.pose(fr, S, origin);
      curLcc = !!fr.lcc;
      lcc.pose(fr, S, origin);
    },
    light(fr) { fitShadow(fr.shadow || { center: fr.cam.target, radius: 30, depth: 400 }); },
    look(fr, P, origin, camera) {
      P.fog.on = true; P.fog.d0 = (fr.haze ?? 1) / 26000; P.fog.H = 1800; P.fog.y0 = 0 - origin.y; P.fog.mie = 0.35; P.fog.max = 0.97;
      P.fog.sun.setRGB(1.0, 0.86, 0.68).multiplyScalar(2.2); P.fog.sunDir.copy(L.SUN_DIR); P.fog.sky = skyTable.texture;
      P.exposure = 1.0; P.bloom = 0.04; P.aoStrength = 0.8; P.aoRadius = 0.035; P.aoMaxR = 25;
      P.fogDensity = 0; P.clouds = false;
      P.vignette = 0.28; P.grain = 0.03; P.ca = 0.0002; P.saturation = 1.04; P.contrast = 1.06; P.warm = 0.15;
      P.fade = 1; P.titleAlpha = 0; P.maxCoc = 22;
      scene.environment = fr.interior ? envKitchen : envOut;
      scene.environmentIntensity = 1.0;
      if (!fr.interior && fr.beams) { P.fogDensity = fr.beams; P.fogColor.setRGB(1.0, 0.88, 0.72); P.volMaxDist = fr.volMax ?? 500; }
      if (fr.interior) {
        P.fog.on = false;
        P.fogDensity = fr.beams ?? 0.06; P.fogColor.setRGB(1.0, 0.86, 0.66); P.volMaxDist = 2.6;
        P.exposure = 1.0; P.bloom = 0.05; P.aoRadius = 0.05; P.aoMaxR = 0.5;
      }
      const pxPerM = ctx.H / (2 * Math.tan(camera.fov * Math.PI / 360));
      kitchen.dustU.uScale.value = 0.0007 * pxPerM;
      kitchen.dustU.uAmt.value = fr.interior ? 1 : 0;
      lcc.dustU.uScale.value = 0.0006 * pxPerM;
      lcc.dustU.uAmt.value = fr.lcc ? (fr.dust ?? 1) : 0;
      if (fr.lcc) {
        P.fogDensity = fr.beams ?? 0.05; P.fogColor.setRGB(1.0, 0.88, 0.72); P.volMaxDist = fr.volMax ?? 16;
        P.exposure = fr.exposure ?? 1.0; P.bloom = 0.06; P.aoRadius = fr.aoR ?? 0.03; P.aoMaxR = fr.aoMax ?? 2.0;
        P.vignette = 0.3; P.warm = 0.1;
      }
      if (pad) pad.look?.(fr, P, origin, camera);
    },
    probes(S, fr) {
      if (fr.lcc) return lcc.probes(S);
      const out = [];
      const F = fr.F;
      out.push({ p: TL.ballState(F).pos, r: TL.BALL_R, spin: 0 });
      if (fr.kitchen !== false) {
        const K = TL.K;
        if (F < 30) {
          const ka = K.line.angles(F);
          ka[7] = TL.hardcoverAngle(F, ka[7]);
          K.slabs.forEach((sl, k) => { const th = ka[k]; out.push({ p: L.kitchenToWorld(sl.x + Math.sin(th) * sl.h, Math.cos(th) * sl.h, sl.z) }); });
          const tilt = TL.spoonTilt(F), s = K.spoon;
          out.push({ p: L.kitchenToWorld(s.x, s.yPivot + Math.sin(tilt) * s.bowlL, s.zPivot - Math.cos(tilt) * s.bowlL) });
        }
        const ce = TL.cubeEnd(F); out.push({ p: L.kitchenToWorld(ce.pos[0], ce.pos[1], ce.pos[2]) });
      }
      if (pad) for (const p of pad.probes(fr)) out.push(p);
      { const g = TL.golfState(F); if (g.visible) out.push({ p: g.pos }); }   // last: it appears mid-shot
      return out;
    },
    shadowInfo() { return sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: L.SUN_DIR, win: curLcc ? lcc.win : undefined } : null; },
  };
  return set;
}

// ── the golf ball's re-entry: a brown-black singe over one side, and an orange glow while it is fast ──
function scorchGolf(mat) {
  // the singe faces up and towards +x when the ball comes to rest (where the sugar shot and the close-up see it)
  const qRest = TL.golfState(TL.GOLF.EF.rest + 3).quat.clone().invert();
  const U = { uHeat: { value: 0 }, uScorch: { value: new THREE.Vector3(0.75, 0.55, -0.2).normalize().applyQuaternion(qRest) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vGP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = normalize(position);');
    sh.fragmentShader = 'varying vec3 vGP; uniform float uHeat; uniform vec3 uScorch;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        float scN = fbm3(vGP * 3.1 + vec3(2.3, 0.7, 5.1), 4);
        float scD = dot(vGP, uScorch);
        float sc = smoothstep(-0.3, 0.7, scD + 0.7 * (scN - 0.5));
        float soot = smoothstep(0.3, 0.95, scD + 0.5 * (scN - 0.5));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.44, 0.33, 0.22), sc * 0.85) * mix(1.0, 0.4, soot);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.34, 0.08) * uHeat * 9.0 * (0.55 + 0.45 * fbm3(vGP * 5.0, 3));`);
  };
  mat.customProgramCacheKey = () => 'golf-scorch';
  return U;
}

// ── a thin wisp of smoke from the golf ball at rest (two camera-facing sheets, like the tea's steam, grey) ──
function golfWisp() {
  const group = new THREE.Group(); group.name = 'golfWisp'; group.visible = false;
  const U = { uTime: { value: 0 }, uAmt: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`varying vec2 vUv; varying float vSeed; attribute float seed;
      void main(){ vUv = uv; vSeed = seed;
        vec4 c = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0);
        c.xy += vec2(position.x, 0.0) * vec2(length(modelMatrix[0].xyz), 1.0);
        gl_Position = projectionMatrix * c; }`,
    fragmentShader: NOISE_GLSL + /* glsl */`uniform float uTime, uAmt; varying vec2 vUv; varying float vSeed;
      void main(){
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float t = uTime * 0.7 + vSeed * 7.0;
        float sway = 0.35 * sin(p.y * 4.0 - t * 1.6 + vSeed * 4.0) * p.y;
        float x = p.x - sway - 0.25 * (fbm2(vec2(p.y * 2.5 - t, vSeed * 3.0), 3) - 0.5) * p.y * 2.0;
        float width = 0.07 + 0.42 * p.y;
        float body = exp(-x * x / (width * width) * 3.0);
        float n = fbm2(vec2(x * 3.0, p.y * 5.0 - t * 2.4) + vSeed * 11.0, 5);
        float wisps = smoothstep(0.42, 0.88, n + 0.25 * (1.0 - p.y)) * (0.6 + 0.4 * fbm2(vec2(x * 7.0, p.y * 9.0 - t * 3.0), 3));
        float a = body * wisps * smoothstep(0.0, 0.05, p.y) * (1.0 - smoothstep(0.35, 1.0, p.y)) * 0.5 * uAmt;
        gl_FragColor = vec4(vec3(1.0, 0.98, 0.95) * a, a);
      }`,
  });
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  for (let i = 0; i < 2; i++) {
    const g = new THREE.PlaneGeometry(0.05, 0.2); g.translate(0, 0.1, 0);
    g.setAttribute('seed', new THREE.Float32BufferAttribute(new Array(4).fill(i * 0.43 + 0.2), 1));
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 11; m.position.set((i - 0.5) * 0.004, 0, (i - 0.5) * 0.003);
    m.userData.noVel = true; group.add(m);
  }
  return {
    group, U,
    pose(F, S, gs) {
      const E = TL.GOLF.EF;
      const amt = smoothstepJS(E.land - 0.2, E.land + 1.6, F) * (1 - smoothstepJS(109, 114, F));
      group.visible = gs.visible && amt > 0.002;
      if (!group.visible) return;
      group.position.set(gs.pos[0], gs.pos[1] + TL.GOLF_R * 0.85, gs.pos[2]);
      U.uTime.value = S; U.uAmt.value = amt;
    },
  };
}
const smoothstepJS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── the Moon by day: a far disc in the sky, added to the blue (no depth: the fog leaves it alone), half lit from
// the sun's side, with dusky maria; the house, the window frame and the hills cover it ──
export const MOON_DIR = new THREE.Vector3(...TL.moonDir());
function skyMoon() {
  const D = 30000, ang = TL.MOON_SKY.size * Math.PI / 180;   // three times life size (0.5°): it is the film's star
  const m = MOON_DIR.clone();
  const R = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), m).normalize().negate();
  const Up = new THREE.Vector3().crossVectors(m, R).negate().normalize();
  const sunTo = L.SUN_DIR.clone().negate().normalize();
  const Ls = sunTo.clone().addScaledVector(m, -sunTo.dot(m)).normalize();
  const U = { uL: { value: new THREE.Vector2(Ls.dot(R), Ls.dot(Up)) }, uI: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: NOISE_GLSL + /* glsl */`uniform vec2 uL; uniform float uI; varying vec2 vQ;
      void main(){
        float r2 = dot(vQ, vQ); if (r2 > 1.0) discard;
        float z = sqrt(1.0 - r2);
        vec3 n = vec3(vQ, z);
        float lit = smoothstep(-0.04, 0.1, dot(vQ, uL));
        // maria: large dusky patches, a few bright rays
        float ma = fbm3(n * 1.7 + vec3(3.1, 1.2, 0.4), 5);
        float alb = mix(1.0, 0.62, smoothstep(0.48, 0.62, ma)) * (0.9 + 0.2 * fbm3(n * 9.0, 3));
        float limb = 0.75 + 0.25 * z;
        float edge = smoothstep(1.0, 0.94, r2);
        gl_FragColor = vec4(vec3(0.92, 0.94, 1.0) * alb * limb * lit * edge * 2.9 * uI, 1.0);
      }`,
  });
  const geo = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(geo, mat);
  const rad = D * Math.tan(ang / 2);
  mesh.position.copy(m).multiplyScalar(D);
  const basis = new THREE.Matrix4().makeBasis(R, Up, m.clone().negate());
  mesh.quaternion.setFromRotationMatrix(basis);
  mesh.scale.setScalar(rad);
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.userData.noVel = true;
  return { mesh, U };
}

// ── the red rubber ball: glossy, with a faint marbled swirl so its spin reads ──
function redBall(r) {
  const mat = new THREE.MeshPhysicalMaterial({ color: lin(0.78, 0.05, 0.035), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.14 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vBP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = normalize(position);');
    sh.fragmentShader = 'varying vec3 vBP;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      float sw = fbm3(vBP * 2.2 + vec3(1.7, 0.3, 2.9), 4);
      float band = smoothstep(0.03, 0.0, abs(sin((vBP.y + 0.35 * sw) * 9.0)) * 0.5);
      diffuseColor.rgb = mix(vec3(0.50, 0.012, 0.010), vec3(0.80, 0.06, 0.035), 0.6 * smoothstep(0.45, 0.7, sw) + 0.3 * band);`);
  };
  mat.customProgramCacheKey = () => 'redball';
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ── the putting green: short grass, the cup (a real hole: the terrain and the lawn are cut away over it), the pin ──
async function buildGreen(garden, terrain) {
  const G = TL.GREEN, g = new THREE.Group(); g.name = 'green';
  const hole = { c: new THREE.Vector2(G.cup[0], G.cup[1]), r: G.cupR };
  // the lawn: short on the green, none over the hole; a richer, even green
  { const m = garden.grass.mesh.material, orig = m.onBeforeCompile;
    const U = { uGreenC: { value: new THREE.Vector2(G.c[0], G.c[1]) }, uGreenR: { value: G.r }, uHoleC: { value: hole.c }, uHoleR: { value: hole.r } };
    m.onBeforeCompile = (sh) => {
      orig(sh); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform vec2 uGreenC, uHoleC; uniform float uGreenR, uHoleR;\n' + sh.vertexShader.replace('H *= (1.0 - onPath) * (1.0 - bed) * (1.0 - inside);', /* glsl */`
        H *= (1.0 - onPath) * (1.0 - bed) * (1.0 - inside);
        float onGreen = 1.0 - smoothstep(uGreenR - 0.12, uGreenR + 0.18, length(wxz - uGreenC) + 0.08 * vnoise(wxz * 3.0));
        H *= (1.0 - onGreen) * step(uHoleR + 0.003, length(wxz - uHoleC));`);
    };
    m.customProgramCacheKey = () => 'grass3-green';
  }
  // the terrain: a hole over the cup
  { const m = terrain.mesh.material, orig = m.onBeforeCompile;
    const U = { uHoleC: { value: hole.c }, uHoleR: { value: hole.r } };
    m.onBeforeCompile = (sh) => {
      orig(sh); Object.assign(sh.uniforms, U);
      sh.fragmentShader = 'uniform vec2 uHoleC; uniform float uHoleR;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (length(vXZ - uHoleC) < uHoleR) discard;');
    };
    m.customProgramCacheKey = () => 'terrain3-hole';
  }
  // the turf of the green: velvet-short blades drawn as stacked shells (each a disc; a blade is where a cell's
  // random tuft reaches this height), mown in light and dark stripes, cut away over the cup
  {
    const NS = 36, HT = 0.0062, R = G.r + 0.3;
    const geos = [];
    for (let k = 0; k < NS; k++) {
      const d = new THREE.CircleGeometry(R, 96); d.rotateX(-Math.PI / 2); d.translate(0, (k + 0.5) / NS * HT, 0);
      d.setAttribute('layer', new THREE.Float32BufferAttribute(new Array(d.attributes.position.count).fill((k + 0.5) / NS), 1));
      geos.push(d);
    }
    const geo = (await import('three/addons/utils/BufferGeometryUtils.js')).mergeGeometries(geos, false);
    const TU = { uC: { value: new THREE.Vector2(G.c[0], G.c[1]) }, uR: { value: G.r }, uHoleC: { value: hole.c }, uHoleR: { value: hole.r }, uOriginXZ: { value: new THREE.Vector2() } };
    const tm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
    tm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, TU);
      sh.vertexShader = 'attribute float layer; varying float vL; varying vec2 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = layer; vW = (modelMatrix * vec4(position, 1.0)).xz;');
      sh.fragmentShader = 'uniform vec2 uC, uHoleC; uniform float uR, uHoleR; varying float vL; varying vec2 vW;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', /* glsl */`
        vec2 wq = vW + uOriginXZ;
        float dC = length(wq - uC);
        float edge = smoothstep(uR - 0.1, uR + 0.25, dC + 0.08 * vnoise(wq * 3.0));
        if (length(wq - uHoleC) < uHoleR + 0.0015) discard;
        // tufts: one per 1.6 mm cell, jittered, each with its own height; thinner towards its tip
        vec2 q = wq * 620.0; vec2 ci = floor(q); vec2 f = q - ci;
        float best = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = ci + vec2(float(i), float(j));
          vec2 o = vec2(h12(c), h12(c + 19.7)) * 0.8 + 0.1;
          float hgt = 0.55 + 0.45 * h12(c + 7.3);
          float lean = (h12(c + 3.1) - 0.5) * 0.6;
          vec2 d = vec2(float(i), float(j)) + o + vec2(lean, lean * 0.5) * vL - f;
          float rr = 0.42 * (1.0 - vL / hgt);
          if (vL < hgt && dot(d, d) < rr * rr) best = max(best, 1.0 - vL / hgt);
        }
        if (best <= 0.0 || vL > 1.0 - edge) discard;
        float stripe = step(0.5, fract(dot(wq - uC, vec2(0.83, 0.56)) / 0.9));
        vec3 dark = vec3(0.030, 0.085, 0.020), light = vec3(0.13, 0.30, 0.07);
        vec3 gc = mix(dark, light, smoothstep(0.05, 0.9, vL)) * mix(0.82, 1.12, stripe) * (0.85 + 0.3 * vnoise(wq * 23.0));
        diffuseColor.rgb = gc;`).replace('void main() {', 'uniform vec2 uOriginXZ;\nvoid main() {');
    };
    tm.customProgramCacheKey = () => 'turf-shells';
    const turf = new THREE.Mesh(geo, tm);
    turf.position.set(G.c[0], 0, G.c[1]); turf.receiveShadow = true; turf.castShadow = false; turf.userData.noVel = true;
    g.add(turf);
    g.userData.turfU = TU;
  }
  // the cup: a white plastic liner (rim 2.5 cm deep), soil below, open into the dark
  const linerMat = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.86, 0.84), roughness: 0.45, side: THREE.DoubleSide });
  const soilMat = new THREE.MeshStandardMaterial({ color: lin(0.10, 0.07, 0.05), roughness: 1.0, side: THREE.DoubleSide });
  const lin1 = new THREE.Mesh(new THREE.CylinderGeometry(G.cupR, G.cupR, 0.025, 64, 1, true), linerMat);
  lin1.position.set(G.cup[0], -0.0125 - 0.002, G.cup[1]); lin1.receiveShadow = true; g.add(lin1);
  const lin2 = new THREE.Mesh(new THREE.CylinderGeometry(G.cupR + 0.0005, G.cupR + 0.0005, G.depth, 48, 1, true), soilMat);
  lin2.position.set(G.cup[0], -0.027 - G.depth / 2, G.cup[1]); lin2.receiveShadow = true; g.add(lin2);
  // a thin lip of soil and cut turf round the rim
  const lip = new THREE.Mesh(new THREE.RingGeometry(G.cupR, G.cupR + 0.006, 64), new THREE.MeshStandardMaterial({ color: lin(0.16, 0.12, 0.07), roughness: 1 }));
  lip.rotation.x = -Math.PI / 2; lip.position.set(G.cup[0], 0.0015, G.cup[1]); lip.receiveShadow = true; g.add(lip);
  // the pin: white pole, red flag with a white 7, leaning a little in the cup
  const pin = new THREE.Group(); pin.position.set(G.cup[0] + 0.03, -0.1, G.cup[1] - 0.02); pin.rotation.set(0.03, 0, -0.05); g.add(pin);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.82, 16), new THREE.MeshStandardMaterial({ color: lin(0.95, 0.95, 0.93), roughness: 0.4 }));
  pole.position.y = 0.41; pole.castShadow = true; pin.add(pole);
  const fc = document.createElement('canvas'); fc.width = 256; fc.height = 160;
  { const q = fc.getContext('2d'); q.fillStyle = '#c4161c'; q.fillRect(0, 0, 256, 160); q.fillStyle = '#fff'; q.font = 'bold 120px "Helvetica Neue", Arial, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('7', 128, 86); }
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
  const fg = new THREE.PlaneGeometry(0.2, 0.125, 24, 4);
  { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.1; p.setZ(i, 0.012 * Math.sin(x * 34) * (x / 0.2)); } fg.translate(0.1, 0, 0); fg.computeVertexNormals(); }
  const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: ft, roughness: 0.8, side: THREE.DoubleSide }));
  flag.position.set(0.006, 0.82 - 0.07, 0); flag.rotation.y = -0.5; flag.castShadow = true; pin.add(flag);
  return { group: g, hole };
}
