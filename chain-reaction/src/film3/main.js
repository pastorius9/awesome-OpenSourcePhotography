// CHAIN REACTION II — ONE SMALL PUSH: offline entry point. The same engine as the second film (reversed-Z float
// depth, floating origin, one scene per "set" in its own units, adaptive motion blur), with this film's sets and
// director.
import * as THREE from 'three';
import { installPCSS } from '../film2/pcss.js';
import { Post } from '../film2/post.js';
import { makeDirector } from './director.js';
import { buildSets } from './sets/index.js';

const qs = new URLSearchParams(location.search);
const W = +(qs.get('w') || 1920), H = +(qs.get('h') || 804);
const noBlur = qs.has('noblur');
const STEP_PX = +(qs.get('step') || 8);
const noGap = qs.has('nogap');
const status = (s) => { window.__status = s; };
const SENSOR_MM = 24;   // sensor height (2.39:1 frame on a 57 × 24 mm gate)

// the end title: thin, widely tracked capitals (as in the first film), drawn once into a texture
let titleTex = null;
function makeTitle(W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const size = Math.round(H * 0.052);
  g.font = `200 ${size}px "Inter Display", "Inter", "Helvetica Neue", sans-serif`;
  g.fillStyle = 'rgba(246, 238, 226, 1)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const line = (text, size, y, trackK, alpha) => {
    g.font = `200 ${size}px "Inter Display", "Inter", "Helvetica Neue", sans-serif`;
    g.fillStyle = `rgba(246, 238, 226, ${alpha})`;
    const track = size * trackK;
    const widths = [...text].map(ch => g.measureText(ch).width + track);
    const total = widths.reduce((a, b) => a + b, 0) - track;
    let x = W / 2 - total / 2;
    for (let k = 0; k < text.length; k++) { g.fillText(text[k], x + widths[k] / 2 - track / 2, y); x += widths[k]; }
  };
  line('CHAIN  REACTION  II', size, H * 0.47, 0.42, 1);
  line('ONE  SMALL  PUSH', Math.round(size * 0.42), H * 0.47 + size * 1.05, 0.6, 0.85);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.flipY = true; t.needsUpdate = true;
  return t;
}

async function init() {
  status('init');
  installPCSS();
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true, reversedDepthBuffer: true });
  if (!renderer.state.buffers.depth.getReversed()) throw new Error('reversed depth buffer unavailable (EXT_clip_control)');
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  document.body.appendChild(renderer.domElement);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const post = new Post(renderer, W, H, qs.has('msaa') ? +qs.get('msaa') : 4);
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.01, 1e6);
  const ctx = { renderer, post, camera, W, H, status, qs };
  status('sets');
  const sets = await buildSets(ctx);
  status('director');
  const director = makeDirector(sets);
  const origin = new THREE.Vector3();
  let curSet = null;

  // camera from a director frame, relative to the frame's floating origin (all sets are rendered camera-relative)
  const _t = new THREE.Vector3(), _u = new THREE.Vector3();
  function poseCamera(cam, c, set) {
    cam.position.set(c.pos[0] - origin.x, c.pos[1] - origin.y, c.pos[2] - origin.z);
    cam.up.set(...(c.up || [0, 1, 0]));
    _t.set(c.target[0] - origin.x, c.target[1] - origin.y, c.target[2] - origin.z);
    cam.lookAt(_t);
    if (c.roll) cam.rotateZ(c.roll);
    const sensor = SENSOR_MM * 1e-3 / set.units, focal = c.focal * 1e-3 / set.units;
    cam.fov = 2 * Math.atan(sensor / 2 / focal) * 180 / Math.PI;
    const dist = Math.hypot(c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]);
    cam.near = c.near ?? Math.max(set.minNear, dist * 0.02);
    cam.far = c.far ?? set.far;
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  function setOrigin(set, c) {
    origin.set(c.pos[0], c.pos[1], c.pos[2]);
    set.root.position.copy(origin).negate();
    set.root.updateMatrixWorld(true);
  }
  // pose world + camera for director frame f (origin fixed for the whole film frame)
  function poseAll(set, f) {
    set.pose(f.S, f, origin);
    poseCamera(camera, f.cam, set);
  }

  const camA = camera.clone(), camB = camera.clone(), camC = camera.clone();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), q = new THREE.Vector3();
  const pix = (v) => new THREE.Vector2((v.x * 0.5 + 0.5) * W, (v.y * 0.5 + 0.5) * H);
  const cocPx = (z, set, fr) => {
    const f = fr.cam.focal * 1e-3 / set.units, A = f / fr.lens.fstop, sensor = SENSOR_MM * 1e-3 / set.units;
    return Math.abs(A * f * (z - fr.lens.focus) / (z * (fr.lens.focus - f))) / sensor * H * 0.5;
  };
  function motionPlan(F, fr, set) {
    const s180 = (fr.shutter ?? 0.5) / director.FPS;
    const fa = director.frame(F - s180 / 2, fr.shot), fb = director.frame(F + s180 / 2, fr.shot);
    poseCamera(camA, fa.cam, set); poseCamera(camB, fb.cam, set); poseCamera(camC, fr.cam, set);
    let need = 0, disp = 0;
    const pxPerRad = H / (2 * Math.tan(camC.fov * Math.PI / 360));
    for (const sx of [-0.9, 0, 0.9]) for (const sy of [-0.9, 0, 0.9]) {
      q.set(sx, sy, 0.5).unproject(camC).sub(camC.position).normalize().multiplyScalar(fr.lens.focus).add(camC.position);
      pa.copy(q).project(camA); pb.copy(q).project(camB);
      const d = pix(pa).distanceTo(pix(pb));
      disp = Math.max(disp, d); need = Math.max(need, d / STEP_PX);
    }
    const PA = set.probes(fa.S, fa), PB = set.probes(fb.S, fb);
    for (let k = 0; k < Math.min(PA.length, PB.length); k++) {
      const A = PA[k], B = PB[k];
      pa.set(A.p[0] - origin.x, A.p[1] - origin.y, A.p[2] - origin.z);
      const z = -pa.clone().applyMatrix4(camC.matrixWorldInverse).z;
      if (z < camC.near) continue;
      pb.set(B.p[0] - origin.x, B.p[1] - origin.y, B.p[2] - origin.z);
      pa.project(camA); pb.project(camB);
      if (Math.abs(pa.x) > 1.2 || Math.abs(pa.y) > 1.2) continue;
      const d = pix(pa).distanceTo(pix(pb)) + (A.spin ? Math.abs(B.spin - A.spin) * (A.r || 0) / z * pxPerRad : 0);
      disp = Math.max(disp, d);
      need = Math.max(need, d / (STEP_PX + 0.8 * cocPx(z, set, fr)));
    }
    const nMax = fr.nMax ?? 9;
    let n = Math.max(1, Math.ceil(need));
    if (n % 2 === 0) n += 1;
    let shutter = s180;
    if (n > nMax) { shutter = s180 * nMax / need; n = nMax; }
    if (need <= 0.35) n = 1;
    return { n, shutter, disp };
  }
  const velPV = [new THREE.Matrix4(), new THREE.Matrix4()];
  function captureVel(slot, f, set) {
    poseAll(set, f);
    set.scene.updateMatrixWorld(true); camera.updateMatrixWorld();
    velPV[slot].multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const key = slot ? '_velB' : '_velA', ikey = slot ? 'instB' : 'instA';
    set.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      (o.userData[key] ||= new THREE.Matrix4()).copy(o.matrixWorld);
      if (o.isInstancedMesh) {
        let at = o.geometry.getAttribute(ikey);
        if (!at || at.array.length !== o.instanceMatrix.array.length) { at = new THREE.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.array.length), 16); o.geometry.setAttribute(ikey, at); }
        at.array.set(o.instanceMatrix.array); at.needsUpdate = true;
      }
    });
  }

  const api = { renderer, post, camera, sets, director, W, H, origin };
  api.frameInfo = (i) => director.frame(i / director.FPS);
  api.renderFrame = (i, toScreen = false) => {
    const F = i / director.FPS;
    const fr = director.frame(F);
    // debugging: ?cam=px,py,pz,tx,ty,tz,focal overrides the camera (the set's units), the lens stopped down
    const camQ = api.camOverride || qs.get('cam');
    if (camQ) {
      const v = camQ.split(',').map(Number);
      fr.cam = { pos: v.slice(0, 3), target: v.slice(3, 6), focal: v[6] || 35 };
      fr.lens = { focus: Math.hypot(v[3] - v[0], v[4] - v[1], v[5] - v[2]), fstop: 22 };
      fr.noBlur = true;
    }
    const set = sets[fr.set];
    if (curSet !== set) { for (const s of Object.values(sets)) s.scene.visible = s === set; curSet = set; }
    setOrigin(set, fr.cam);
    poseAll(set, fr);
    set.light(fr, origin, camera);
    const P = post.params;
    set.look(fr, P, origin, camera);
    P.focus = fr.lens.focus; P.fstop = fr.lens.fstop;
    P.focal = fr.cam.focal * 1e-3 / set.units; P.sensor = SENSOR_MM * 1e-3 / set.units;
    P.frame = i;
    Object.assign(P, fr.look || {});
    if (fr.title > 0) { titleTex ||= makeTitle(W, H); P.title = titleTex; P.titleAlpha = fr.title; } else P.titleAlpha = 0;
    const mb = noBlur || fr.noBlur ? { n: 1, shutter: 0, disp: 0 } : motionPlan(F, fr, set);
    const offs = [];
    for (let k = 0; k < mb.n; k++) offs.push(((k + 0.5) / mb.n - 0.5) * mb.shutter);
    const centre = (mb.n - 1) / 2; offs.push(offs.splice(centre, 1)[0]);
    let sub = null;
    if (mb.n > 1) {
      sub = { n: mb.n, set(k) { const f = director.frame(F + offs[k], fr.shot); poseAll(set, f); set.lightSub?.(f, origin, camera); } };
      if (!noGap) {
        captureVel(0, director.frame(F - mb.shutter / 2, fr.shot), set);
        captureVel(1, director.frame(F + mb.shutter / 2, fr.shot), set);
        sub.vel = { pvA: velPV[0], pvB: velPV[1] };
      }
      poseAll(set, fr);
    }
    set.preRender?.(fr, origin, camera);
    post.render(set.scene, camera, set.shadowInfo(), toScreen, sub);
    return { F, S: fr.S, shot: fr.shot, set: fr.set, u: fr.u, n: mb.n, shutter: mb.shutter * director.FPS * 360, disp: mb.disp };
  };
  window.app = api;
  status('ready');
  return api;
}

init().catch((e) => { console.error(e); status('error: ' + (e && e.stack || e)); });
