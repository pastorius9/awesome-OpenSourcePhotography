// The surface set (metres): sky, valley and mountains, the house with the kitchen, the garden, the growing line of
// dominoes, the sugar cube. Rendered camera-relative (root offset by the frame's origin).
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import * as L from '../layout.js';
import * as TL from '../timeline.js';
import { skyUniforms, makeSkyDome, renderSkyTable, renderSkyEnv } from '../sky.js';
import { buildTerrain } from '../surface/terrain.js';
import { buildHouse } from '../surface/house.js';
import { buildLine } from '../surface/dominoes.js';
import { buildKitchen } from '../surface/kitchen.js';
import { buildGarden } from '../surface/garden.js';
import { buildTrees } from '../surface/trees.js';
import { buildCrossing } from '../surface/crossing.js';
import { buildClouds } from '../surface/clouds.js';
import { buildDandelion } from '../surface/dandelion.js';
import { makeCube } from '../cube.js';
import { buildMeteor } from '../surface/meteor.js';
import { slabPoint } from '../topple.js';

export async function buildSurface(ctx) {
  const { renderer, status } = ctx;
  RectAreaLightUniformsLib.init();
  const scene = new THREE.Scene(); scene.name = 'surface';
  const root = new THREE.Group(); root.name = 'surfaceRoot'; scene.add(root);
  status('surface: sky');
  const skyU = skyUniforms({ sunDir: L.SUN_DIR, turbidity: 2.4, rayleigh: 1.25, mie: 0.0055, mieG: 0.8, gain: 1.0 });
  const dome = makeSkyDome(skyU); scene.add(dome);
  const skyTable = renderSkyTable(renderer, skyU);
  skyU.skyGroundCol.value.setRGB(0.05, 0.06, 0.035);
  const envOut = renderSkyEnv(renderer, skyU);
  scene.environment = envOut; scene.environmentIntensity = 1.0;
  // sun
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.89, 0.74), 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02;
  root.add(sun, sun.target);
  status('surface: terrain');
  const terrain = buildTerrain(); root.add(terrain.mesh);
  status('surface: house');
  const house = buildHouse(); root.add(house.group);
  status('surface: line');
  const line = buildLine(TL.LINE, { maxI: 30 }); root.add(line.group);
  const cube = makeCube(TL.CUBE * 0.01); root.add(cube.mesh);
  status('surface: kitchen');
  const cubeCm = makeCube(TL.CUBE);
  const kitchen = buildKitchen({ cubeMat: cubeCm.mesh.material });
  root.add(kitchen.group);
  status('surface: garden');
  const garden = buildGarden(); root.add(garden.group);
  status('surface: crossing');
  const crossing = buildCrossing(); root.add(crossing.group);
  status('surface: clouds');
  const clouds = buildClouds(); root.add(clouds.mesh); clouds.setSun(sun);
  const dand = buildDandelion({ pos: [-900, L.terrain().sample(-900, 1450), 1450], gustAt: 46.2, wind: [-0.9, 0.15, 0.25] }); root.add(dand.group);
  const meteor = buildMeteor({ W: ctx.W, H: ctx.H, sunTo: [-L.SUN_DIR.x, -L.SUN_DIR.y, -L.SUN_DIR.z] }); root.add(meteor.group); meteor.group.visible = false;
  status('surface: trees');
  const trees = buildTrees(); root.add(trees.group);
  trees.place(0, 60, 1400);

  const angles = new Float64Array(TL.LINE.D.length);
  const sunAngle = 0.53 * Math.PI / 180;

  // ── interior light probe: the kitchen seen from above the table (sunlit table, the window, the garden) ──
  status('surface: kitchen probe');
  let envKitchen = null;
  {
    kitchen.pose(3.0, 3.0);
    line.pose(TL.LINE.line.angles(0, angles));
    cube.mesh.visible = false;
    terrain.place(0, 0, 0, 0, 0);
    for (const o of house.origins) o.value.set(0, 0, 0);
    root.position.set(0, 0, 0); root.updateMatrixWorld(true);
    // shadows for the probe: fit the sun frustum around the kitchen
    fitShadow({ center: [0, 1.2, -1.2], radius: 3.2, depth: 40 });
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.02, 2000, crt);
    cc.position.set(0, 1.45, -1.25); scene.add(cc);
    dome.visible = true;
    renderer.shadowMap.needsUpdate = true;
    // bounce 1: the room lit by the sun patch, the window's sky (area light) and what is seen through the window;
    // bounce 2: the same with bounce 1 as ambient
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
    sun.shadow.bias = -0.00008 * (400 / depth) - 0.00002;
    sun.shadow.normalBias = texel * 1.2;
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }

  const set = {
    name: 'surface', scene, root, units: 1, minNear: 0.0015, far: 4e5,
    sun, terrain, house, line, cube, kitchen, garden, trees, crossing, clouds, dand, meteor, skyU, skyTable, envOut, envKitchen, dome,
    pose(S, fr, origin) {
      const F = fr.F, tau = fr.tau ?? F;
      TL.LINE.line.angles(tau, angles);
      line.pose(angles);
      // from inside the kitchen only the first three (below the sill) could be seen: keep the giants for the reveal
      line.meshes.forEach((m, i) => { m.visible = !(fr.interior && i > 2) && i <= (fr.maxSlab ?? 99); });
      if (fr.cubePath) {
        const cp = fr.cubePath(F, tau);
        cube.mesh.position.set(cp.pos[0], cp.pos[1], cp.pos[2]); cube.mesh.quaternion.copy(cp.quat); cube.mesh.visible = cp.visible !== false && !fr.hideCube;
      } else {
        const c = TL.cubeSurface(F, angles, tau);
        cube.mesh.position.copy(c.pos); cube.mesh.quaternion.copy(c.quat); cube.mesh.visible = c.visible && !(fr.hideCube);
      }
      cube.U.uCaramel.value = fr.caramel ?? 0; cube.U.uGlow.value = fr.glow ?? 0;
      const tc = fr.terrain || fr.cam.pos;
      terrain.place(tc[0], tc[2], fr.cam.pos[0], fr.cam.pos[2], S);
      for (const o of house.origins) o.value.copy(origin);
      const inK = fr.kitchen !== false;
      kitchen.group.visible = inK;
      if (inK) kitchen.pose(F, S);
      kitchen.winLight.visible = !!fr.interior;
      clouds.mesh.visible = !!fr.clouds;
      if (fr.clouds) { clouds.U.uBase.value = typeof fr.clouds === 'number' ? fr.clouds : 1700; clouds.place(fr.cam.pos[0], fr.cam.pos[2], S); }
      meteor.pose(fr.meteor || null, fr.cam.pos, S, fr.cam.focal);
      dand.group.visible = !!fr.dandelion;
      if (fr.dandelion) dand.pose(tau, S);
      crossing.group.visible = !fr.interior;
      if (crossing.group.visible) crossing.pose(F);
      trees.group.visible = fr.trees !== false;
      if (fr.treesC) trees.place(fr.treesC[0], fr.treesC[1], fr.treesR ?? 1400);
      garden.group.visible = fr.garden !== false;
      if (garden.group.visible) garden.pose(F, S, tau, TL.LINE.C);
      const gc = fr.grass || [fr.cam.pos[0], fr.cam.pos[2]];
      garden.grass.U.uCenter.value.set(gc[0], gc[1]);
      garden.grass.U.uTime.value = S;
      garden.grass.U.uMode.value = fr.grassMode ?? 0;
      garden.grass.U.uLift.value = fr.grassMode ? terrain.sample(gc[0], gc[1]) : 0;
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
      scene.environmentIntensity = fr.interior ? 1.0 : 1.0;
      if (!fr.interior && fr.beams) { P.fogDensity = fr.beams; P.fogColor.setRGB(1.0, 0.88, 0.72); P.volMaxDist = fr.volMax ?? 500; }
      if (fr.interior) {
        P.fog.on = false;
        P.fogDensity = fr.beams ?? 0.06; P.fogColor.setRGB(1.0, 0.86, 0.66); P.volMaxDist = 2.6;
        P.exposure = 1.0; P.bloom = 0.05; P.aoRadius = 0.05; P.aoMaxR = 0.5;
      }
      // dust mote size: ~0.5 mm motes, in pixels at 1 m
      const pxPerM = ctx.H / (2 * Math.tan(camera.fov * Math.PI / 360));
      kitchen.dustU.uScale.value = 0.0007 * pxPerM;
      kitchen.dustU.uAmt.value = fr.interior ? 1 : 0;
    },
    probes(S, fr) {
      const out = [];
      const F = fr.F, tau = fr.tau ?? F;
      if (fr.cubePath) out.push({ p: fr.cubePath(F, tau).pos.slice() });
      else { const c = TL.cubeSurface(F, null, tau); out.push({ p: [c.pos.x, c.pos.y, c.pos.z] }); }
      TL.LINE.line.angles(tau, angles);
      for (const d of TL.LINE.D) {
        if (d.i > 30) break;
        const th = angles[d.i];
        const s = Math.sin(th), co = Math.cos(th);
        out.push({ p: [d.x + Math.sin(d.psi) * d.h * s, d.y + d.h * co, d.z + Math.cos(d.psi) * d.h * s] });
      }
      if (fr.kitchen !== false && F < 30) {
        const K = TL.K, ka = K.line.angles(F);
        ka[7] = TL.hardcoverAngle(F, ka[7]);
        K.slabs.forEach((sl, k) => { const p = slabPoint(sl.x, sl.y, sl.z, sl.psi, ka[k], 0, sl.h, 0); out.push({ p: L.kitchenToWorld(p.x, p.y, p.z) }); });
        const tilt = TL.spoonTilt(F), s = K.spoon;
        out.push({ p: L.kitchenToWorld(s.x, s.yPivot + Math.sin(tilt) * s.bowlL, s.zPivot - Math.cos(tilt) * s.bowlL) });
      }
      return out;
    },
    shadowInfo() { return sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: L.SUN_DIR } : null; },
  };
  return set;
}
