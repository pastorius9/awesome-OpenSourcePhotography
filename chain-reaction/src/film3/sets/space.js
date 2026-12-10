// The space set of the third film (kilometres, the Earth's centre at the origin, rendered camera-relative): the
// second film's Earth, atmosphere, Moon and sky, and on the Moon the landing site in its own frame (metres, x east,
// y up, z away from the Earth — the Earth hangs 3° above the horizon towards −z; the sun 9° up in the east):
// the ground, TEASPOON-1's ship coming down on its engines, the dust, and the lunar chain — a golf ball out of a
// hatch, twelve slates, a plank on a rock, a hammer and a feather, a trigger plate, a sprung driver, a tee.
import * as THREE from 'three';
import { buildEarth, HASH_GLSL } from '../../film2/space/earth.js';
import { atmosphereMaterial } from '../../film2/space/atmosphere.js';
import { buildStars } from '../../film2/space/stars.js';
import { buildMoon, RM } from '../../film2/space/moon.js';
import { R as RE } from '../../film2/space/globe.js';
import { MOON_POS, SITE, EARTH_Q_MOON } from '../../film2/space/flight.js';
import { slabQuat } from '../../film2/topple.js';
import * as M from '../moon/layout.js';
import * as P from '../moon/props.js';
import { groundY } from '../moon/ground.js';
import { buildGround } from '../moon/site.js';
import { buildShip, shipState, LEG_FEET } from '../moon/ship.js';
import { buildLandingDust, buildBursts, buildDustHaze } from '../moon/dust.js';

// site metres → km world
const SITE_M = new THREE.Matrix4().makeBasis(SITE.east, SITE.n, SITE.toE.clone().negate());
export const SITE_Q = new THREE.Quaternion().setFromRotationMatrix(SITE_M);
export function siteW(x, y, z) {
  const v = SITE.pos.clone().addScaledVector(SITE.east, x / 1000).addScaledVector(SITE.n, y / 1000).addScaledVector(SITE.toE, -z / 1000);
  return [v.x, v.y, v.z];
}
export const siteDir = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(SITE_Q); return [v.x, v.y, v.z]; };

export async function buildSpace(ctx) {
  const { status, post, renderer } = ctx;
  const scene = new THREE.Scene(); scene.name = 'space';
  const root = new THREE.Group(); root.name = 'spaceRoot'; scene.add(root);
  const sunDir = SITE.sun.clone();
  status('space: sky');
  const stars = buildStars({ toSun: sunDir }); scene.add(stars.mesh);
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.985, 0.96), 3.3);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  root.add(sun, sun.target);
  status('space: earth');
  const earthGroup = new THREE.Group(); earthGroup.quaternion.copy(EARTH_Q_MOON); root.add(earthGroup);
  const earth = buildEarth(); earthGroup.add(earth.mesh);
  earth.U.uLights.value = 1;
  const moon = buildMoon(); moon.mesh.position.copy(MOON_POS); root.add(moon.mesh);
  // seen from 60 km at a grazing angle: the relief by finite differences on the sphere (the Moon is not rotated, so
  // object space is world space), and gentler
  moon.mesh.material.defines = { ...(moon.mesh.material.defines || {}), MOON_OBJ_BUMP: '' };
  moon.mesh.material.userData.U.uBump.value = 0.35;
  const atmo = atmosphereMaterial();

  // ── the site (metres) ──
  status('space: moon site');
  const site = new THREE.Group(); site.name = 'site';
  site.position.copy(SITE.pos); site.quaternion.copy(SITE_Q); site.scale.setScalar(0.001);
  root.add(site);
  const seg = (a, b, c) => [a[0], a[a.length - 1], b[0], b[b.length - 1], c];
  const keep = [
    [M.BALL1.events[0].p[0], M.BALL1.events[0].p[2], M.ROLL_MARK.b[0], M.ROLL_MARK.b[1], 0.25],
    [M.SLATES[0].px, M.SLATES[0].pz, M.SLATES[6].px, M.SLATES[6].pz, 0.45],
    [M.SLATES[6].px, M.SLATES[6].pz, M.SLATES[11].px, M.SLATES[11].pz, 0.6],
    [M.SLATES[11].px, M.SLATES[11].pz, M.PLANK.fulcrum[0] + M.PLANK.dir[0] * 0.8, M.PLANK.fulcrum[2] + M.PLANK.dir[2] * 0.8, 0.5],
    [M.PLATE.c[0], M.PLATE.c[2], M.TEE.p[0], M.TEE.p[2], 0.7],
    [M.TEE.p[0], M.TEE.p[2], M.TEE.p[0] + M.DRIVE.dir[0] * 6, M.TEE.p[2] + M.DRIVE.dir[2] * 6, 0.25],
    [M.TEE.p[0] - 0.6, M.TEE.p[2] - 0.6, M.TEE.p[0] - 0.6, M.TEE.p[2] + 0.4, 0.45],
  ];
  void seg;
  const ground = buildGround({ keep });
  ground.U.uRot.value.setFromMatrix4(SITE_M);
  site.add(ground.group);
  M.MARKS.forEach((m, i) => ground.U.uMarks.value[i].set(m.x, m.z, m.r, m.F));
  ground.U.uRoll.value.set(M.ROLL_MARK.a[0], M.ROLL_MARK.a[1], 0, M.ROLL_MARK.F);
  ground.U.uRollE.value.set(M.ROLL_MARK.b[0], M.ROLL_MARK.b[1]);

  status('space: ship');
  const ship = buildShip(); site.add(ship.group);
  const landDust = buildLandingDust(); site.add(landDust.mesh);
  landDust.U.uC.value.set(M.SHIP.x, groundY(M.SHIP.x, M.SHIP.z), M.SHIP.z);
  const haze = buildDustHaze(); haze.mesh.position.set(M.SHIP.x, groundY(M.SHIP.x, M.SHIP.z), M.SHIP.z); site.add(haze.mesh);
  const dustEv = M.DUST_EV.slice();
  for (const [x, z] of LEG_FEET) dustEv.push({ F: M.DESC.F_TD, p: [x, groundY(x, z) + 0.005, z], sp: 1.1, size: 0.006, n: 1, el: [0.15, 0.7] });
  const bursts = buildBursts(dustEv); site.add(bursts.mesh);

  // ── the chain ──
  status('space: chain');
  const ball1 = P.golfBall(M.GOLF_R); site.add(ball1);
  const ball2 = P.golfBall(M.GOLF_R); site.add(ball2);
  const tee = P.golfTee(); site.add(tee);
  const slateMat = P.rockMat({ tint: [0.4, 0.39, 0.37], key: 'slate', scale: 7, contrast: 1.6 });
  const slates = M.SLATES.map((s) => { const m = new THREE.Mesh(P.slateGeo(s.h, s.t, s.w, s.i + 1), slateMat); m.castShadow = true; m.receiveShadow = true; site.add(m); return m; });
  const rock = P.fulcrumRock(M.PLANK.hF); rock.position.set(M.PLANK.fulcrum[0], groundY(M.PLANK.fulcrum[0], M.PLANK.fulcrum[2]), M.PLANK.fulcrum[2]);
  rock.rotation.y = Math.atan2(-M.PLANK.dir[2], M.PLANK.dir[0]) + Math.PI / 2; site.add(rock);
  const plankOuter = new THREE.Group(); plankOuter.position.set(...M.PLANK.fulcrum); plankOuter.rotation.y = Math.atan2(-M.PLANK.dir[2], M.PLANK.dir[0]); site.add(plankOuter);
  const plankInner = new THREE.Group(); plankOuter.add(plankInner);
  plankInner.add(P.plank(M.PLANK.L, M.PLANK.th, M.PLANK.w));
  const hammer = P.hammer(); site.add(hammer);
  const feather = P.feather(); site.add(feather);
  const plate = P.triggerPlate(M.PLATE.w, M.PLATE.d); plate.group.position.set(...M.PLATE.c);
  plate.group.rotation.y = Math.atan2(-M.PLATE.side[2], M.PLATE.side[0]); site.add(plate.group);
  const stand = P.swingStand(M.CLUB.L); stand.group.position.set(...M.CLUB.pivot); site.add(stand.group);
  // the cord's lower end: the middle of the plate's board edge that faces the stand (the board's local +z edge)
  const plateEdge = new THREE.Vector3(...M.PLATE.c).addScaledVector(new THREE.Vector3(-M.PLATE.side[2], 0, M.PLATE.side[0]), M.PLATE.d / 2 - 0.02);

  // the glint of the driven ball, far off: a point of sunlight on a white ball
  const glintU = { uPx: { value: 2.5 }, uRes: { value: new THREE.Vector2(ctx.W, ctx.H) }, uI: { value: 0 } };
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: glintU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uPx; uniform vec2 uRes; varying vec2 vQ;
      void main(){
        vec4 c = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vQ = position.xy * 2.0;
        c.xy += position.xy * 2.0 * uPx * 2.0 / uRes * c.w;
        gl_Position = c;
      }`,
    fragmentShader: /* glsl */`
      uniform float uI; varying vec2 vQ;
      void main(){ float r2 = dot(vQ, vQ); gl_FragColor = vec4(vec3(1.0, 0.98, 0.95) * uI * (exp(-r2 * 2.2) + 0.08 * exp(-r2 * 0.3)), 1.0); }`,
  }));
  glint.frustumCulled = false; glint.userData.noVel = true; glint.renderOrder = 5; glint.visible = false;
  site.add(glint);

  // ── image-based light: a cube map of the Earth and the Moon from a probe near the action, every frame ──
  const ENV_LAYER = 3;
  const earthEnv = new THREE.Mesh(new THREE.SphereGeometry(RE, 256, 128), earth.mesh.material); earthEnv.layers.set(ENV_LAYER); earthGroup.add(earthEnv);
  const moonEnv = new THREE.Mesh(new THREE.SphereGeometry(RM, 256, 128), moon.mesh.material); moonEnv.layers.set(ENV_LAYER); moonEnv.position.copy(MOON_POS); root.add(moonEnv);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(1, 1e7, cubeRT);
  for (const c of cubeCam.children) c.layers.set(ENV_LAYER);
  sun.layers.enable(ENV_LAYER);
  scene.add(cubeCam);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  const origin0 = new THREE.Vector3();
  function updateEnv(probe) {
    cubeCam.position.copy(probe); cubeCam.updateMatrixWorld(true);
    const pw = probe.clone().add(origin0);
    const hE = pw.length() - RE, hM = pw.distanceTo(MOON_POS) - RM;
    const near = Math.min(10, Math.max(1e-6, Math.min(hE, hM) * 0.2));
    for (const c of cubeCam.children) { c.near = near; c.far = 2e6; c.updateProjectionMatrix(); }
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    cubeCam.update(renderer, scene);
    renderer.shadowMap.autoUpdate = au;
    envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
    scene.environment = envRT.texture;
  }

  const sunAngle = 0.53 * Math.PI / 180;
  function fitShadow(sh) {
    const c = new THREE.Vector3(...sh.center), radius = sh.radius, depth = sh.depth || radius * 4;
    const cam = sun.shadow.camera;
    const texel = (2 * radius) / sun.shadow.mapSize.x;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), sunDir.clone().negate(), new THREE.Vector3(0, 1, 0));
    const inv = m.clone().invert();
    const lc = c.clone().applyMatrix4(inv);
    lc.x = Math.round(lc.x / texel) * texel; lc.y = Math.round(lc.y / texel) * texel;
    const snapped = lc.applyMatrix4(m);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(sunDir, depth);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = Math.max(1e-7, depth * 0.001); cam.far = depth * 2;
    cam.updateProjectionMatrix();
    sun.shadow.radius = (cam.far - cam.near) * Math.tan(sunAngle / 2) / (2 * radius) * 0.5;
    sun.shadow.bias = -0.00005;
    sun.shadow.normalBias = texel * 1.2;
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }

  // ── posing ──
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3();
  const _qs = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);   // lying on its side
  const angles = new Float64Array(M.NS);
  function poseChain(F) {
    // ball 1
    const b = M.ball1State(F);
    ball1.position.set(...b.pos);
    _q.setFromAxisAngle(_ax.set(0.3, 0.2, 0.93).normalize(), b.phase === 'roll' ? b.spin0 : b.spin);
    if (b.phase === 'roll') ball1.quaternion.setFromAxisAngle(_ax.set(...b.axis), b.spin).multiply(_q); else ball1.quaternion.copy(_q);
    // the slates
    M.LINE.angles(F, angles);
    angles[M.NS - 1] = M.lastSlateAngle(F, angles[M.NS - 1]);
    for (let i = M.NS - 2; i >= 0; i--) if (F >= M.LINE.T[i + 1]) angles[i] = M.LINE.lean(i, angles[i + 1]);
    M.SLATES.forEach((s, i) => { slates[i].position.set(s.px, s.py, s.pz); slabQuat(s.psi, angles[i], slates[i].quaternion); });
    // the plank
    plankInner.rotation.z = -M.plankTilt(F);
    // the hammer and the feather: lying on their sides, the handle and the quill across the plank, turning in flight
    const yawS = Math.atan2(-M.PLATE.side[2], M.PLATE.side[0]);
    for (const [obj, which, roll] of [[hammer, 'hammer', 0.0], [feather, 'feather', 0.3]]) {
      const f = M.flyer(which, F);
      obj.position.set(...f.pos);
      _q.setFromAxisAngle(_ax.set(0, 1, 0), yawS + roll).multiply(_qs);
      // the plank's flip set both turning about their long axes (along the plank's side): one whole turn each
      _q2.setFromAxisAngle(_ax.set(0, 1, 0), f.spin);
      obj.quaternion.copy(_q).multiply(_q2);
      if (f.phase === 'landed' || f.phase === 'rest' || f.phase === 'ride') obj.quaternion.copy(_q);
      if (f.phase === 'ride') { const t = M.plankTilt(F); obj.quaternion.premultiply(_q2.setFromAxisAngle(_ax.set(...M.PLATE.side), t + M.PLANK.alpha)); }
    }
    // the plate, the latch, the club, the tee, the second ball
    const dn = M.plateDown(F); plate.setDown(dn);
    const latch = Math.min(1, Math.max(0, (F - M.FLIGHT.F_land) / (M.F_RELEASE - M.FLIGHT.F_land)));
    const pe = plateEdge.clone(); pe.y += 0.007 - dn;
    pe.sub(stand.group.position);
    stand.pose(M.clubAngle(F), latch, pe);
    const ts = M.teeState(F);
    tee.position.set(...ts.pos); tee.rotation.set(ts.ang, 0, ts.lying ? Math.PI / 2 : 0);
    if (ts.lying) tee.position.y += 0.0075;                    // on its head's rim, not half in the ground
    const b2 = M.ball2(F);
    ball2.position.set(...b2.pos);
    ball2.rotation.x = F > M.CLUB.F_hit ? -(F - M.CLUB.F_hit) * 180 : 0;
  }

  const set = {
    name: 'space', scene, root, units: 1000, minNear: 1e-7, far: 4e7,
    earth, moon, site, ship, ground, stars, sun, atmo,
    pose(S, fr, origin) {
      const F = fr.F;
      stars.mesh.position.set(fr.cam.pos[0] - origin.x, fr.cam.pos[1] - origin.y, fr.cam.pos[2] - origin.z);
      stars.U.uToSun.value.copy(sunDir); atmo.uniforms.uToSun.value.copy(sunDir);
      earth.U.uToSun.value.copy(sunDir).applyQuaternion(earthGroup.quaternion.clone().invert());
      earth.U.uTime.value = S;
      const onSite = fr.moon !== 'orbit';
      ground.group.visible = onSite; moon.mesh.visible = !onSite;
      moon.mesh.receiveShadow = false;                        // nothing here can shadow it (the map is fitted to the ship)
      if (fr.fan) ground.setFan(fr.fan);
      ground.U.uF.value = F;
      ground.U.uBlast.value = Math.min(1, Math.max(0, (F - (M.DESC.F_TD - 2.5)) / 2.8));
      { const b = M.ball1State(F); ground.U.uRoll.value.z = b.phase === 'roll' ? b.s : 0; }
      // the ship: landing (or, in orbit, wherever the shot puts it)
      const st = shipState(F);
      if (fr.shipOverride) Object.assign(st, fr.shipOverride);
      ship.pose(st);
      if (fr.shipAt) { ship.group.position.set(...fr.shipAt.pos); ship.group.quaternion.copy(fr.shipAt.quat); } else ship.group.quaternion.identity();
      ship.group.visible = fr.hideShip !== true;
      landDust.U.uF.value = F; landDust.mesh.visible = onSite && F > landDust.U.uF0.value && F < M.DESC.F_CUT + 8;
      haze.U.uF.value = F; haze.mesh.visible = onSite && F > haze.U.uF0.value && F < M.DESC.F_CUT + 3;
      bursts.pose(F); bursts.mesh.visible = onSite;
      poseChain(F);
      for (const o of [ball1, ball2, tee, hammer, feather, plate.group, stand.group, plankOuter, rock, ...slates]) o.visible = onSite && fr.chain !== false;
      glint.visible = !!fr.glint; glintU.uI.value = fr.glint || 0;
      glint.position.copy(ball2.position);
    },
    light(fr, origin) {
      const sh = fr.shadow;
      if (sh && sh.site) fitShadow({ center: siteW(...sh.center), radius: sh.radius / 1000, depth: (sh.depth || sh.radius * 4) / 1000 });
      else fitShadow(sh || { center: fr.cam.target, radius: 0.05, depth: 0.5 });
      origin0.copy(origin);
      const pr = fr.envAt ? (fr.envAtKm ? fr.envAt : siteW(...fr.envAt)) : fr.cam.pos;
      updateEnv(new THREE.Vector3(pr[0] - origin.x, pr[1] - origin.y, pr[2] - origin.z));
    },
    look(fr, P2, origin, camera) {
      P2.fog.on = false;
      P2.exposure = 1.0; P2.bloom = 0.05; P2.aoStrength = 0.6; P2.aoRadius = 0.03; P2.aoMaxR = 1e9;
      P2.fogDensity = 0; P2.vignette = 0.3; P2.grain = 0.03; P2.ca = 0.0002; P2.saturation = 1.02; P2.contrast = 1.06; P2.warm = 0.0;
      P2.fade = 1; P2.titleAlpha = 0; P2.maxCoc = 22;
      P2.clouds = !globalThis.__noAtmo; post.cloudMat = atmo;
      atmo.uniforms.uPlanet.value.set(-origin.x, -origin.y, -origin.z);
      stars.mesh.scale.setScalar(Math.sqrt(camera.near * camera.far));
      stars.U.uPx.value = camera.fov * Math.PI / 180 / ctx.H;
      const px = 2 * Math.tan(camera.fov * Math.PI / 360) / ctx.H;
      landDust.U.uPx.value = px; bursts.U.uPx.value = px;
    },
    probes(S, fr) {
      const F = fr.F, out = [];
      const w = (p) => ({ p: siteW(p[0], p[1], p[2]) });
      out.push(w(M.ball1State(F).pos), w(M.ball2(F).pos), w(M.flyer('hammer', F).pos), w(M.flyer('feather', F).pos));
      const a = M.clubAngle(F), pv = M.CLUB.pivot;
      out.push(w([pv[0], pv[1] - Math.cos(a) * M.CLUB.L, pv[2] + Math.sin(a) * M.CLUB.L]));
      const h = M.shipH(F);
      out.push(w([M.SHIP.x, groundY(0, 0) + h + 8, M.SHIP.z]), w([M.SHIP.x, groundY(0, 0) + h + 25, M.SHIP.z]));
      M.LINE.angles(F, angles);
      M.SLATES.forEach((s, i) => { const th = angles[i]; out.push(w([s.px + Math.sin(s.psi) * Math.sin(th) * s.h, s.py + Math.cos(th) * s.h, s.pz + Math.cos(s.psi) * Math.sin(th) * s.h])); });
      if (fr.shipAt) out.push({ p: siteW(...fr.shipAt.pos) });
      return out;
    },
    shadowInfo() { return sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: sunDir.clone().negate() } : null; },
  };
  void HASH_GLSL;
  return set;
}
