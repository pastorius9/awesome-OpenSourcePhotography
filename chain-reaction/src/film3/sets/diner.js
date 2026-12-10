// The diner set of the third film (metres; the counter's props in a centimetre group on the counter top): seven in
// the morning, nobody in yet, the low sun through the venetian blinds in stripes across the counter. The red gumball
// comes out of the gumball machine and the breakfast things do the rest (see diner/layout.js). Rendered camera-
// relative (root offset by the frame's origin).
import * as THREE from 'three';
import * as D from '../diner/layout.js';
import { buildRoom, ROOM, WINDOWS, BLINDS } from '../diner/room.js';
import { makeSunMask, applySunMask } from '../diner/sunmask.js';
import { gumballMesh, gumballMachine, shaker, sugarPourer, squeezeBottle, turner, pancake, dinerPlate, teaspoon, tubeStation, napkinDispenser, coffeeCup, creamer, sugarCaddy, saltGrains } from '../diner/props.js';
import { slabQuat } from '../../film2/topple.js';

const SUN_DIR = new THREE.Vector3(-0.42, -0.33, -0.85).normalize();     // the way the light travels
const SUN_ANGLE = 0.53 * Math.PI / 180;

export async function buildDiner(ctx) {
  const { renderer, status } = ctx;
  const qn = (k, d) => (ctx.qs && ctx.qs.has(k) ? parseFloat(ctx.qs.get(k)) : d);
  const scene = new THREE.Scene(); scene.name = 'diner';
  scene.background = new THREE.Color(0, 0, 0);
  const root = new THREE.Group(); root.name = 'dinerRoot'; scene.add(root);

  status('diner: room');
  const room = buildRoom();
  root.add(room.group);
  // the counter's props, in centimetres on the counter top
  const ctr = new THREE.Group(); ctr.scale.setScalar(0.01); ctr.position.set(0, D.TOP_Y, 0); root.add(ctr);
  status('diner: props');
  const machine = gumballMachine(); ctr.add(machine.group);
  const gum = gumballMesh([0.62, 0.012, 0.018], 'gum-hero'); ctr.add(gum);
  // the condiments, each in a pivot at the −x edge of its base
  const condPivots = D.CONDS.map((c) => {
    const p = new THREE.Group(); p.position.set(c.px, 0, c.z);
    const body = c.kind === 'salt' || c.kind === 'pepper' ? shaker(c.kind) : c.kind === 'sugar' ? sugarPourer() : squeezeBottle();
    body.position.set(c.d / 2, 0, 0);
    // turn each a little about its axis so no two look alike
    body.rotation.y = { salt: 0.3, pepper: 1.1, sugar: -0.4, ketchup: 0.15 }[c.kind];
    p.add(body); ctr.add(p);
    return p;
  });
  const grains = saltGrains(70); grains.position.set(D.CONDS[0].px + 1.0, 0, D.ZG); ctr.add(grains);
  // the turner and the pancake on its blade
  const turnYaw = new THREE.Group(); turnYaw.position.set(D.TURNER.heel[0], 0, D.TURNER.heel[2]);
  turnYaw.rotation.y = Math.atan2(-D.TURNER.d[2], D.TURNER.d[0]);
  const turnTilt = new THREE.Group(); turnYaw.add(turnTilt); turnTilt.add(turner()); ctr.add(turnYaw);
  const cake = pancake(); ctr.add(cake.mesh);
  const cakeAxis = new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(D.TURNER.d[0], 0, D.TURNER.d[2])).normalize();
  // the plate, the teaspoon across its rim, the tube in the counter
  const plate = dinerPlate(); plate.position.set(D.PLATE_C[0], 0, D.PLATE_C[2]); ctr.add(plate);
  const spoon = teaspoon(); spoon.matrixAutoUpdate = false; ctr.add(spoon);
  const tube = tubeStation(); ctr.add(tube);
  // the rest of the counter at breakfast time
  { const n = napkinDispenser(); n.position.set(72, 0, -14); n.rotation.y = 0.12; ctr.add(n); }
  { const c = coffeeCup(); c.position.set(-62, 0, 12); c.rotation.y = 2.2; ctr.add(c); }
  { const c = coffeeCup(); c.position.set(-150, 0, 10); c.rotation.y = 0.6; ctr.add(c); }
  { const c = creamer(); c.position.set(18, 0, -16); c.rotation.y = -0.8; ctr.add(c); }
  { const s = sugarCaddy(); s.position.set(-40, 0, -18); s.rotation.y = 0.2; ctr.add(s); }
  { const m = squeezeBottle({ color: [0.85, 0.6, 0.02], word: 'MUSTARD', capColor: [0.85, 0.6, 0.02], h: 19.5, d: 5.6, key: 'mustard' }); m.position.set(-8, 0, -22); m.rotation.y = 0.9; ctr.add(m); }
  { const n = napkinDispenser(); n.position.set(-120, 0, -12); n.rotation.y = -0.1; ctr.add(n); }

  // ── lights ──
  status('diner: lights');
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.8, 0.58), qn('sun', 16));
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  root.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.55, 0.66, 0.82), new THREE.Color(0.32, 0.22, 0.15), qn('hemi', 0)); root.add(hemi);
  const point = (pos, col, I, dist = 5) => { const l = new THREE.PointLight(new THREE.Color(...col), I, dist, 2); l.position.set(...pos); root.add(l); return l; };
  for (const p of room.pendants) point([p[0], p[1] - 0.05, p[2]], [1.0, 0.8, 0.58], qn('pend', 0.3), 4.5);
  point([-0.2, 2.35, ROOM.zBack + 0.35], [1.0, 0.25, 0.55], 0.9, 3.5);       // the neon
  point([-2.3, 1.75, ROOM.zBack + 0.35], [1.0, 0.42, 0.12], 0.8, 3.0);       // the heat lamps
  point([2.1, 1.0, 1.35], [1.0, 0.45, 0.25], 0.6, 3.0);                       // the jukebox

  // the sun's way in: through the window openings, between the slats (every lit material, and the haze)
  const win = makeSunMask({ windows: WINDOWS, zBlind: BLINDS.z, slatTop: BLINDS.top, pitch: BLINDS.pitch, slatW: BLINDS.slatW, tilt: BLINDS.tilt, sill: ROOM.sill + 0.03, sunDir: SUN_DIR, blur: qn('blur', 0.0035) });
  win.winAmb.value.set(qn('amb', 0.55), qn('ambFar', 0.3), ROOM.zBack, ROOM.zWin);
  applySunMask(root, win);

  // the sun's shadow: fitted per shot (centre, radius, depth along the light), snapped to texels
  function fitShadow(shd) {
    const c = new THREE.Vector3(...shd.center), radius = shd.radius, depth = shd.depth || 6;
    const cam = sun.shadow.camera, texel = 2 * radius / sun.shadow.mapSize.x;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), SUN_DIR, new THREE.Vector3(0, 1, 0));
    const lc = c.clone().applyMatrix4(m.clone().invert());
    lc.x = Math.round(lc.x / texel) * texel; lc.y = Math.round(lc.y / texel) * texel;
    const snapped = lc.applyMatrix4(m);
    sun.target.position.copy(snapped); sun.position.copy(snapped).addScaledVector(SUN_DIR, -depth);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 0.05; cam.far = depth * 2; cam.updateProjectionMatrix();
    sun.shadow.radius = (cam.far - cam.near) * Math.tan(SUN_ANGLE / 2) / (2 * radius) * 0.5;
    sun.shadow.bias = -0.00004; sun.shadow.normalBias = texel * 1.2;
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }

  // ── posing ──
  const _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  const angles = new Float64Array(4);
  function poseAll(S) {
    // the gumball
    const g = D.gumState(S);
    gum.position.set(g.pos[0], g.pos[1], g.pos[2]);
    _ax.set(...g.axis).normalize(); gum.quaternion.setFromAxisAngle(_ax, g.ang);
    gum.visible = g.phase !== 'hidden' && g.pos[1] > -30;
    machine.flap.rotation.z = -D.flapAngle(S);
    machine.crank.rotation.x = 0.5 + D.crankAngle(S);
    // the condiments
    D.condAngles(S, angles);
    condPivots.forEach((p, k) => { p.rotation.z = angles[k]; });
    // the turner and the pancake
    turnTilt.rotation.z = -D.turnerTilt(S);
    const c = D.cakeState(S);
    cake.mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
    cake.mesh.quaternion.setFromAxisAngle(cakeAxis, c.spin);
    cake.U.uWob.value = c.wob; cake.U.uSquash.value = c.squash;
    // the teaspoon: T(w) · M(tilt) · T(−l)
    const t = D.tspPose(S), co = Math.cos(t.tilt), si = Math.sin(t.tilt);
    _m.set(-1, 0, 0, D.TSP.x, 0, co, si, t.hinge.w[0], 0, si, -co, t.hinge.w[1], 0, 0, 0, 1);
    _m2.makeTranslation(0, -t.hinge.l[0], -t.hinge.l[1]);
    spoon.matrix.multiplyMatrices(_m, _m2);
    spoon.matrixWorldNeedsUpdate = true;
    tube.userData.lid.rotation.x = D.lidAngle(S);
  }

  // ── the room's light, as seen from the counter (for the chrome, the glass, the gumballs) ──
  status('diner: probe');
  {
    root.position.set(0, 0, 0); root.updateMatrixWorld(true);
    for (const u of room.uOrigins) u.value.set(0, 0, 0);
    poseAll(0);
    fitShadow({ center: [0.2, 1.1, 0.0], radius: 1.7, depth: 6 });
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.05, 40, crt); cc.position.set(0.3, 1.3, 0.05); scene.add(cc);
    renderer.shadowMap.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer);
    cc.update(renderer, scene);
    const e1 = pm.fromCubemap(crt.texture);
    scene.environment = e1.texture; scene.environmentIntensity = 1.0;
    cc.update(renderer, scene);
    scene.environment = pm.fromCubemap(crt.texture).texture; scene.environmentIntensity = qn('env', 1.0);
    e1.dispose(); pm.dispose(); scene.remove(cc); crt.dispose();
  }

  const cw = (p) => D.cw(p);
  const set = {
    name: 'diner', scene, root, units: 1, minNear: 0.003, far: 60,
    room, sun, gum, cake, spoon, machine, condPivots,
    pose(S, fr, origin) {
      for (const u of room.uOrigins) u.value.copy(origin);
      win.winO.value.copy(origin);
      poseAll(S);
    },
    light(fr) { fitShadow(fr.shadow || { center: [0.2, 1.1, 0.0], radius: 1.7, depth: 6 }); },
    look(fr, P) {
      P.fog.on = false; P.clouds = false;
      P.exposure = fr.exposure ?? qn('exp', 1.0); P.bloom = 0.06; P.aoStrength = 0.8; P.aoRadius = 0.035; P.aoMaxR = 0.4;
      P.fogDensity = fr.beams ?? qn('beams', 0.35); P.fogColor.setRGB(1.0, 0.84, 0.62); P.volMaxDist = fr.volMax ?? 3.2;
      P.vignette = 0.3; P.grain = 0.03; P.ca = 0.0002; P.saturation = 1.06; P.contrast = 1.07; P.warm = 0.08;
      P.fade = 1; P.titleAlpha = 0; P.maxCoc = 26;
    },
    probes(S, fr) {
      const out = [];
      const g = D.gumState(S); out.push({ p: cw(g.pos), r: D.GUM_R * 0.01, spin: g.ang });
      const c = D.cakeState(S);
      out.push({ p: cw(c.pos) });
      for (const s of [-1, 1]) { _ax.set(D.TURNER.d[0], 0, D.TURNER.d[2]); const e = _ax.clone().multiplyScalar(s * D.CAKE.R).applyAxisAngle(cakeAxis, c.spin); out.push({ p: cw([c.pos[0] + e.x, c.pos[1] + e.y, c.pos[2] + e.z]) }); }
      D.condAngles(S, angles);
      D.CONDS.forEach((k, i) => { const th = angles[i]; out.push({ p: cw([k.px - Math.sin(th) * k.h * 0.8, Math.cos(th) * k.h * 0.8, k.z]) }); });
      const a = D.turnerTilt(S), T = D.TURNER;
      out.push({ p: cw([T.heel[0] + T.d[0] * T.handleL * Math.cos(T.alpha0 - a), T.handleL * Math.sin(T.alpha0 - a), T.heel[2] + T.d[2] * T.handleL * Math.cos(T.alpha0 - a)]) });
      out.push({ p: cw([T.heel[0] - T.d[0] * T.bladeL * Math.cos(a), T.bladeL * Math.sin(a), T.heel[2] - T.d[2] * T.bladeL * Math.cos(a)]) });
      const t = D.tspPose(S); out.push({ p: cw(D.tspWorld(0, 0, -D.TSP.bowlL / 2, t.tilt, t.hinge)) }, { p: cw(D.tspWorld(0, 0, D.TSP.handleL, t.tilt, t.hinge)) });
      out.push({ p: cw([D.MACHINE.mouthX - 1.5, D.MACHINE.mouthY + 0.5, D.ZG]) });
      return out;
    },
    shadowInfo() { return sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: SUN_DIR, win } : null; },
  };
  return set;
}
