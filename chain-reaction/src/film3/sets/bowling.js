// The bowling alley set of the third film (metres; origin at lane 7's foul line, the lanes run towards −z): Starlite
// Lanes at seven in the morning, closed, the black lights and the neon still on, lane 7's lights burning over its
// pins. The broken ball return fires the red ball down the lane — strike. The lanes take their sharp reflections from
// a mirror render (once per motion-blur sample); the pins and the ball move on the alley's own clock (see
// bowling/state.js). Rendered camera-relative (root offset by the frame's origin).
import * as THREE from 'three';
import * as B from '../bowling/layout.js';
import { buildRoom, LANES, laneX, ROOM } from '../bowling/room.js';
import { pinGeometry, pinMaterial, ballMesh, ballReturn } from '../bowling/props.js';
import { loadBake, ballPose, pinPose } from '../bowling/state.js';

export async function buildBowling(ctx) {
  const { renderer, status, W, H } = ctx;
  status('bowling: bake');
  await loadBake();
  const scene = new THREE.Scene(); scene.name = 'bowling';
  scene.background = new THREE.Color(0, 0, 0);
  const root = new THREE.Group(); root.name = 'bowlingRoot'; scene.add(root);

  // the mirror render for the lanes' reflections (half resolution, mip-mapped for the blur of the finish)
  const RS = +(ctx.qs?.get('reflScale') || 0.5);
  const reflRT = new THREE.WebGLRenderTarget(Math.round(W * RS), Math.round(H * RS), {
    type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace });
  const U = { uOrigin: { value: new THREE.Vector3() }, uRefl: { value: reflRT.texture }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 1 } };

  status('bowling: room');
  const room = buildRoom(U);
  root.add(room.group);

  // the pins: lane 7's ten from the bake; the other lanes' standing in the half-dark
  const pinGeo = pinGeometry(), pinMat = pinMaterial();
  const pins = B.PINS.map(() => { const m = new THREE.Mesh(pinGeo, pinMat); m.castShadow = true; m.receiveShadow = true; root.add(m); return m; });
  const others = new THREE.InstancedMesh(pinGeo, pinMat, 40);
  { let i = 0; const mm = new THREE.Matrix4(); for (const n of LANES) { if (n === 7) continue; for (const p of B.PINS) { mm.makeTranslation(laneX(n) + p.x, 0, p.z); others.setMatrixAt(i++, mm); } } }
  others.castShadow = true; others.receiveShadow = true; root.add(others);
  // the ball and the broken ball return
  const ball = ballMesh(); root.add(ball);
  const ret = ballReturn(); root.add(ret.group);
  // the other pair's ball return (whole, a ball waiting on it), for the wide views
  { const r2 = ballReturn({ broken: false }); r2.group.position.x = laneX(5) + B.LANE.pitch / 2 - B.RETURN.x; root.add(r2.group); }

  const _bp = { pos: [0, 0, 0], quat: new THREE.Quaternion(), ang: 0 }, _pp = { pos: [0, 0, 0], quat: new THREE.Quaternion() };
  // ── lights ──
  status('bowling: lights');
  const spots = [];   // for the haze in the post pass: { light, col }
  const spot = ({ pos, at, color, intensity, angle, penumbra = 0.6, shadow = 0, radius = 3, haze = 0, decay = 2, near = 0.1 }) => {
    const l = new THREE.SpotLight(new THREE.Color(...color), intensity, 0, angle, penumbra, decay);
    l.position.set(...pos); l.target.position.set(...at);
    if (shadow) {
      l.castShadow = true; l.shadow.mapSize.set(shadow, shadow);
      l.shadow.camera.near = near; l.shadow.camera.far = 12;
      l.shadow.bias = -0.00002; l.shadow.normalBias = 0.004; l.shadow.radius = radius;
    }
    root.add(l, l.target);
    if (haze) spots.push({ light: l, col: color.map(c => c * haze) });
    return l;
  };
  // the pin lights behind the mask's lower edge: lane 7 full, the others at a night setting
  const pinLight = spot({ pos: [0, B.LANE.maskY0 - 0.02, B.LANE.maskZ - 0.12], at: [0, 0, -18.95], color: [1.0, 0.97, 0.92], intensity: 9, angle: 1.0, penumbra: 0.5, shadow: 2048, radius: 2.5, haze: 0.6, near: 0.05 });
  for (const n of LANES) if (n !== 7) spot({ pos: [laneX(n), B.LANE.maskY0 - 0.02, B.LANE.maskZ - 0.12], at: [laneX(n), 0, -18.95], color: [0.75, 0.8, 1.0], intensity: 0.9, angle: 1.0, penumbra: 0.6 });
  // downlights over lane 7 and over the ball return
  const downs = room.downlights.map(([x, y, z], k) => spot({ pos: [x, y, z], at: [x, 0, z - (k < 3 ? 0.6 : k === 3 ? -0.4 : 0.3)], color: [1.0, 0.86, 0.68], intensity: k < 3 ? 26 : k === 3 ? 22 : 16, angle: k < 3 ? 0.56 : k === 3 ? 0.42 : 0.4, penumbra: 0.75, shadow: 1024, radius: 4, haze: k === 4 ? 0 : 0.5, near: 0.5 }));
  // the neon's spill: pink by the BOWL sign, cyan by the planet, magenta and cyan off the name on the back wall
  const point = (pos, color, intensity, dist = 7) => { const l = new THREE.PointLight(new THREE.Color(...color), intensity, dist, 2); l.position.set(...pos); root.add(l); return l; };
  point([ROOM.x0 + 0.5, 2.1, -1.0], [1.0, 0.15, 0.45], 3.0);
  point([ROOM.x1 - 0.5, 2.2, -2.5], [0.25, 0.6, 1.0], 2.6);
  point([-0.6, 2.4, ROOM.zBack - 0.5], [1.0, 0.25, 0.75], 3.0);
  point([1.2, 2.2, ROOM.zBack - 0.5], [0.2, 0.75, 1.0], 2.0);
  // black light: a faint violet wash from the ceiling
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.10, 0.05, 0.22), new THREE.Color(0.02, 0.01, 0.03), 0.6); root.add(hemi);

  // ── the room's light, as seen from the middle of lane 7 (reflections on the ball, the pins, the chrome) ──
  status('bowling: probe');
  {
    root.position.set(0, 0, 0); root.updateMatrixWorld(true);
    U.uOrigin.value.set(0, 0, 0); U.uReflOn.value = 0;
    poseAll(0);
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(0.05, 60, crt); cc.position.set(0.2, 0.8, -6.0); scene.add(cc);
    ball.visible = false;
    renderer.shadowMap.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer);
    cc.update(renderer, scene);
    const e1 = pm.fromCubemap(crt.texture);
    scene.environment = e1.texture; scene.environmentIntensity = 1.0;
    cc.update(renderer, scene);
    scene.environment = pm.fromCubemap(crt.texture).texture;
    e1.dispose(); pm.dispose(); scene.remove(cc); crt.dispose();
    ball.visible = true; U.uReflOn.value = 1;
  }

  // ── the mirror render: the scene seen from the camera mirrored in the lane plane, clipped below it ──
  const vcam = new THREE.PerspectiveCamera();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3();
  const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  let mirrorOn = true;
  function renderMirror(camera, origin) {
    if (!mirrorOn) return;
    const h = -origin.y;
    vcam.copy(camera);
    vcam.position.set(camera.position.x, 2 * h - camera.position.y, camera.position.z);
    _d.set(0, 0, -1).applyQuaternion(camera.quaternion); _d.y = -_d.y;
    _u.set(0, 1, 0).applyQuaternion(camera.quaternion); _u.y = -_u.y;
    vcam.up.copy(_u); vcam.lookAt(_t.copy(vcam.position).add(_d));
    vcam.updateMatrixWorld(); vcam.updateProjectionMatrix();
    U.uReflMat.value.copy(BIAS).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    clip.constant = -h + 0.0005;
    const vis = room.floors.map(m => m.visible);
    for (const m of room.floors) m.visible = false;
    room.carpet.visible = false;
    const cp = renderer.clippingPlanes, rt = renderer.getRenderTarget();
    renderer.clippingPlanes = [clip];
    renderer.setRenderTarget(reflRT); renderer.setClearColor(0x000000, 1); renderer.clear();
    renderer.render(scene, vcam);
    renderer.clippingPlanes = cp;
    renderer.setRenderTarget(rt);
    room.floors.forEach((m, k) => { m.visible = vis[k]; });
    room.carpet.visible = true;
  }

  function poseAll(S) {
    ballPose(S, _bp); ball.position.set(_bp.pos[0], _bp.pos[1], _bp.pos[2]); ball.quaternion.copy(_bp.quat);
    pins.forEach((m, k) => { pinPose(k, S, _pp); m.position.set(_pp.pos[0], _pp.pos[1], _pp.pos[2]); m.quaternion.copy(_pp.quat); });
  }
  const set = {
    name: 'bowling', scene, root, units: 1, minNear: 0.004, far: 80,
    room, pins, ball, ret, pinLight, downs, reflRT, U,
    pose(S, fr, origin) {
      U.uOrigin.value.copy(origin);
      poseAll(S);
      ball.visible = fr.ball !== false;
      for (const k of ['kickL', 'kickR']) if (room[k]) room[k].visible = fr[k] !== false;
      // the scoring screen notices the strike once the last pin is down
      const tS = fr.F - B.STRIKE_F;
      room.screen7.set(tS > 0 ? 'strike' : 'closed', tS);
    },
    light(fr) {
      mirrorOn = fr.mirror !== false;
    },
    look(fr, P) {
      P.fog.on = false; P.clouds = false;
      P.exposure = fr.exposure ?? 1.0; P.bloom = 0.07; P.aoStrength = 0.85; P.aoRadius = 0.04; P.aoMaxR = 1.2;
      P.fogDensity = fr.haze ?? 0.035; P.fogColor.setRGB(0.85, 0.82, 1.0); P.volMaxDist = 30;
      P.vignette = 0.34; P.grain = 0.035; P.ca = 0.00025; P.saturation = 1.06; P.contrast = 1.08; P.warm = 0.04;
      P.fade = 1; P.titleAlpha = 0; P.maxCoc = 26;
    },
    preRender(fr, origin, camera) { renderMirror(camera, origin); },
    lightSub(f, origin, camera) { camera.updateMatrixWorld(); renderMirror(camera, origin); },
    probes(S, fr) {
      const out = [];
      ballPose(S, _bp); out.push({ p: _bp.pos.slice(), r: B.BALL_R, spin: _bp.ang });
      for (let k = 0; k < 10; k++) { pinPose(k, S, _pp); out.push({ p: [_pp.pos[0], _pp.pos[1] + 0.15, _pp.pos[2]] }); }
      return out;
    },
    shadowInfo() {
      return { spots: spots.map(({ light, col }) => ({ pos: light.getWorldPosition(new THREE.Vector3()), dir: light.target.getWorldPosition(new THREE.Vector3()).sub(light.getWorldPosition(new THREE.Vector3())), col, outer: light.angle, inner: light.angle * (1 - light.penumbra) })) };
    },
  };
  return set;
}
