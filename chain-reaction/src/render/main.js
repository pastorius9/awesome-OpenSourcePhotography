// Entry point: builds the world, exposes a frame-accurate render API for the offline capture.
import * as THREE from 'three';
import { installPCSS } from './pcss.js';
import { Bake } from './bake.js';
import { makeMaterials } from './materials.js';
import { buildRoom, makeEnvironment, SUN_DIR } from './room.js';
import { buildMachine } from './scene.js';
import { Post } from './post.js';
import { makeDirector } from './director.js';
import * as L from '../layout.js';

const qs = new URLSearchParams(location.search);
const W = +(qs.get('w') || 1920), H = +(qs.get('h') || 804);
const noBlur = qs.has('noblur');
const STEP_PX = +(qs.get('step') || 8);
const noGap = qs.has('nogap');
const status = (s) => { window.__status = s; };

// Opening title: thin, widely tracked capitals, drawn once into a texture.
function makeTitle(W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const size = Math.round(H * 0.052);
  g.font = `200 ${size}px "Inter Display", "Inter", sans-serif`;
  g.fillStyle = 'rgba(246, 238, 226, 1)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = 'CHAIN  REACTION';
  const track = size * 0.42;
  const widths = [...text].map(ch => g.measureText(ch).width + track);
  const total = widths.reduce((a, b) => a + b, 0) - track;
  let x = W / 2 - total / 2;
  const y = H * 0.5;
  for (let k = 0; k < text.length; k++) { g.fillText(text[k], x + widths[k] / 2 - track / 2, y); x += widths[k]; }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.flipY = true; t.needsUpdate = true;
  return t;
}

async function init() {
  status('init');
  installPCSS();
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  document.body.appendChild(renderer.domElement);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  status('environment');
  const envTex = makeEnvironment(renderer);
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  const room = buildRoom();
  scene.add(room.group);
  status('materials');
  const M = makeMaterials();
  status('bake');
  const bake = await Bake.load('/bake/bake');
  status('machine');
  const machine = buildMachine(M, bake, { texture: envTex, maxLod: Math.log2(envTex.image?.width || envTex.source?.data?.width || 512) || 9 });
  scene.add(machine.root);

  // ── lights ──
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.80, 0.58), 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const sunAngle = 1.1 * Math.PI / 180; // apparent size of the (window-diffused) sun
  function aimSun(center, radius) {
    const c = center.clone();
    const dist = 700;
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(SUN_DIR, -dist);
    const cam = sun.shadow.camera;
    // snap to texels to keep shadows stable while the focus moves
    const texel = (2 * radius) / sun.shadow.mapSize.x;
    const m = new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0));
    const inv = m.clone().invert();
    const lc = c.clone().applyMatrix4(inv);
    lc.x = Math.round(lc.x / texel) * texel; lc.y = Math.round(lc.y / texel) * texel;
    const snapped = lc.applyMatrix4(m);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(SUN_DIR, -dist);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = dist - 450; cam.far = dist + 450;
    cam.updateProjectionMatrix();
    sun.shadow.radius = (cam.far - cam.near) * Math.tan(sunAngle / 2) / (2 * radius);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }
  aimSun(new THREE.Vector3(-20, 20, 0), 190);

  // the bulb lights the table through a wide downward cone (its socket and cord stay dark, as they would
  // behind the bulb's own neck)
  const bulbLight = new THREE.SpotLight(new THREE.Color(1.0, 0.56, 0.24), 0, 0, 66 * Math.PI / 180, 0.75, 2);
  bulbLight.position.set(L.BULB.x, L.BULB.y - 1.2, L.BULB.z);
  bulbLight.target.position.set(L.BULB.x - 4, 0, L.BULB.z + 6);
  bulbLight.castShadow = false;
  bulbLight.shadow.mapSize.set(2048, 2048);
  bulbLight.shadow.camera.near = 2; bulbLight.shadow.camera.far = 400;
  bulbLight.shadow.bias = -0.0006; bulbLight.shadow.normalBias = 0.02; bulbLight.shadow.radius = 1.5;
  scene.add(bulbLight, bulbLight.target);

  const camera = new THREE.PerspectiveCamera(35, W / H, 1, 4000);
  const post = new Post(renderer, W, H, qs.has('msaa') ? +qs.get('msaa') : 4);

  // ── state setters ──
  const api = {
    renderer, scene, camera, post, sun, bulbLight, machine, bake, room, M,
    setTime(t) { machine.update(t); },
    aimSun,
    setCamera({ pos, target, fov = null, focal = null, roll = 0 }) {
      camera.position.set(...pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(new THREE.Vector3(...target));
      if (roll) camera.rotateZ(roll);
      if (focal) camera.fov = 2 * Math.atan(post.params.sensor / 2 / focal) * 180 / Math.PI;
      else if (fov) camera.fov = fov;
      const d = camera.position.distanceTo(new THREE.Vector3(...target));
      camera.near = Math.max(0.5, Math.min(5, d * 0.08));
      camera.far = 4000;
      camera.updateProjectionMatrix();
    },
    shadowInfo() { return sun.castShadow && sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: SUN_DIR } : null; },
    renderToScreen(sub = null) { if (!sun.shadow.map) renderer.render(scene, camera); post.render(scene, camera, api.shadowInfo(), true, sub); },
    render(sub = null) { if (!sun.shadow.map) renderer.render(scene, camera); post.render(scene, camera, api.shadowInfo(), false, sub); },
  };
  // ── the film ──
  const director = makeDirector(bake);
  api.director = director;
  const titleTex = makeTitle(W, H);
  const gain0 = room.gains.map(g => g.value);
  const sunCol0 = sun.color.clone(), sunColDusk = new THREE.Color(1.0, 0.52, 0.26);
  const filCold = new THREE.Color(0.02, 0.015, 0.01), filHot = new THREE.Color(1.0, 0.55, 0.22);
  api.frameState = (i) => director.frame(i / director.FPS);
  const camA = new THREE.PerspectiveCamera(35, W / H, 1, 4000), camB = camA.clone(), camC = camA.clone();
  const poseCam = (c, st) => {
    c.position.set(...st.cam.pos); c.up.set(0, 1, 0); c.lookAt(new THREE.Vector3(...st.cam.target));
    c.fov = 2 * Math.atan(post.params.sensor / 2 / st.cam.focal) * 180 / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld();
  };
  const trackList = [...bake.tracks.values()];
  const tmpA = new Float32Array(7), tmpB = new Float32Array(7);
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), q = new THREE.Vector3();
  const pix = (v) => new THREE.Vector2((v.x * 0.5 + 0.5) * W, (v.y * 0.5 + 0.5) * H);
  // part "radius" whose rotation shows as motion: tips of dominoes and books, gear teeth, the marble's vanes
  const rotR = new Map(trackList.map(tr => {
    const m = tr.meta || {};
    let r = 0;
    if (tr.kind === 'marble') r = 0.5;
    else if (m.h) r = m.h * 0.5;
    else if (tr.kind === 'gear') r = 5; else if (tr.kind === 'pulley') r = 5; else if (tr.kind === 'lever') r = 3.6;
    return [tr, r];
  }));
  // circle of confusion radius (px) at distance z for the frame's lens settings
  const cocPx = (z, dof) => { const f = dof.focal, A = f / dof.fstop; return Math.abs(A * f * (z - dof.focus) / (z * (dof.focus - f))) / post.params.sensor * H * 0.5; };
  function motionPlan(F, fr) {
    const s180 = 0.5 / director.FPS;
    const fa = director.frame(F - s180 / 2, fr.shot), fb = director.frame(F + s180 / 2, fr.shot);
    poseCam(camA, fa); poseCam(camB, fb); poseCam(camC, fr);
    const STEP = STEP_PX;           // largest spacing of shutter samples on screen (px) in sharp areas (gaps are filtered)
    let need = 0, disp = 0;         // need = required samples (fractional)
    const pxPerRad = H / (2 * Math.tan(camC.fov * Math.PI / 360));
    // camera motion: points of the frame at the focus distance
    for (const sx of [-0.9, 0, 0.9]) for (const sy of [-0.9, 0, 0.9]) {
      q.set(sx, sy, 0.5).unproject(camC).sub(camC.position).normalize().multiplyScalar(fr.dof.focus).add(camC.position);
      pa.copy(q).project(camA); pb.copy(q).project(camB);
      const d = pix(pa).distanceTo(pix(pb));
      disp = Math.max(disp, d); need = Math.max(need, d / STEP);
    }
    if (fa.S !== fb.S) for (const tr of trackList) {
      bake.sample(tr, Math.max(0, fa.S), tmpA); bake.sample(tr, Math.max(0, fb.S), tmpB);
      const dw = Math.hypot(tmpA[0] - tmpB[0], tmpA[1] - tmpB[1], tmpA[2] - tmpB[2]);
      const dq = Math.max(0, 1 - Math.abs(tmpA[3] * tmpB[3] + tmpA[4] * tmpB[4] + tmpA[5] * tmpB[5] + tmpA[6] * tmpB[6]));
      if (dw < 0.01 && dq < 1e-7) continue;
      pa.set(tmpA[0], tmpA[1], tmpA[2]);
      const z = -pa.clone().applyMatrix4(camC.matrixWorldInverse).z;
      if (z < camC.near) continue;                         // behind or at the lens
      pa.project(camA); pb.set(tmpB[0], tmpB[1], tmpB[2]).project(camB);
      if (Math.abs(pa.x) > 1.15 || Math.abs(pa.y) > 1.15) continue;
      const ang = 2 * Math.acos(Math.min(1, 1 - dq));       // rotation during the shutter (rad)
      const d = pix(pa).distanceTo(pix(pb)) + ang * (rotR.get(tr) || 0) / z * pxPerRad;
      disp = Math.max(disp, d);
      need = Math.max(need, d / (STEP + 0.8 * cocPx(z, fr.dof)));
    }
    const nMax = 7;
    let n = Math.max(1, Math.ceil(need));
    if (n % 2 === 0) n += 1;
    let shutter = s180;
    if (n > nMax) { shutter = s180 * nMax / need; n = nMax; }
    if (need <= 0.35) n = 1;
    return { n, shutter, disp };
  }
  // record every mesh's world matrix (and instanced meshes' instance matrices) and the camera's
  // projection × view at a pose: slot 0 = shutter open, 1 = shutter close
  const velPV = [new THREE.Matrix4(), new THREE.Matrix4()];
  function captureVel(slot, f) {
    machine.update(f.S); api.setCamera(f.cam);
    scene.updateMatrixWorld(true); camera.updateMatrixWorld();
    velPV[slot].multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const key = slot ? '_velB' : '_velA', ikey = slot ? 'instB' : 'instA';
    scene.traverse((o) => {
      if (!o.isMesh) return;
      (o.userData[key] ||= new THREE.Matrix4()).copy(o.matrixWorld);
      if (o.isInstancedMesh) {
        let at = o.geometry.getAttribute(ikey);
        if (!at || at.array.length !== o.instanceMatrix.array.length) { at = new THREE.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.array.length), 16); o.geometry.setAttribute(ikey, at); }
        at.array.set(o.instanceMatrix.array); at.needsUpdate = true;
      }
    });
  }
  api.motionPlan = (i) => { const F = i / director.FPS; const fr = director.frame(F); machine.update(fr.S); return motionPlan(F, fr); };
  // set the whole world for film frame i and render it
  api.renderFrame = (i, toScreen = false) => {
    const fr = director.frame(i / director.FPS);
    machine.update(fr.S);
    api.setCamera(fr.cam);
    const P = post.params;
    P.focus = fr.dof.focus; P.fstop = fr.dof.fstop; P.focal = fr.dof.focal; P.frame = i;
    // golden hour → dusk: the sun sinks and reddens, the room darkens, the camera opens up a little
    const d = fr.dusk;
    sun.intensity = 3.2 * (1 - 0.72 * d);
    sun.color.copy(sunCol0).lerp(sunColDusk, d);
    room.gains.forEach((g, k) => { g.value = gain0[k] * (1 - 0.55 * d); });
    scene.environmentIntensity = 0.55 * (1 - 0.5 * d);
    P.exposure = 1.0 + 0.45 * d;
    // the bulb
    const b = fr.bulb;
    bulbLight.intensity = 5200 * b;
    bulbLight.castShadow = b > 0.02;
    machine.filMat.color.copy(filCold).lerp(filHot.clone().multiplyScalar(60), Math.min(1, b));
    machine.bulbGlassMat.uniforms.glow.value = 2.2 * b;
    machine.bulbGlassMat.uniforms.envIntensity.value = scene.environmentIntensity / 0.55;
    P.fade = fr.fade;
    P.title = titleTex; P.titleAlpha = fr.title;
    aimSun(fr.sunCenter, fr.sunRadius);
    // motion blur: the shutter interval is sampled n times (n odd, the centre sample last); n and the
    // shutter angle follow the largest on-screen motion so that samples never sit more than ~4 px apart
    const F = i / director.FPS;
    const mb = noBlur ? { n: 1, shutter: 0, disp: 0 } : motionPlan(F, fr);
    const offs = [];
    for (let k = 0; k < mb.n; k++) offs.push(((k + 0.5) / mb.n - 0.5) * mb.shutter);
    const centre = (mb.n - 1) / 2; offs.push(offs.splice(centre, 1)[0]);
    const sub = mb.n > 1 ? { n: mb.n, set(k) { const f = director.frame(F + offs[k], fr.shot); machine.update(f.S); api.setCamera(f.cam); } } : null;
    if (sub && !noGap) {
      // poses at shutter open and close, for the motion vectors of the shutter-gap filter
      captureVel(0, director.frame(F - mb.shutter / 2, fr.shot));
      captureVel(1, director.frame(F + mb.shutter / 2, fr.shot));
      sub.vel = { pvA: velPV[0], pvB: velPV[1] };
    }
    if (toScreen) api.renderToScreen(sub); else api.render(sub);
    return { F: fr.F, S: fr.S, shot: fr.shot, u: fr.u, n: mb.n, shutter: mb.shutter * director.FPS * 360, disp: mb.disp };
  };
  window.app = api;
  status('ready');
  return api;
}

init().catch((e) => { console.error(e); status('error: ' + (e && e.stack || e)); });
