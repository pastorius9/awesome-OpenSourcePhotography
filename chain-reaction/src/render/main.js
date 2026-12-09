// Offline entry point: builds the world (world.js) and exposes a frame-accurate render API with motion blur for
// the headless capture (tools/render.mjs).
import * as THREE from 'three';
import { Bake } from './bake.js';
import { createWorld } from './world.js';

const qs = new URLSearchParams(location.search);
const W = +(qs.get('w') || 1920), H = +(qs.get('h') || 804);
const noBlur = qs.has('noblur');
const STEP_PX = +(qs.get('step') || 8);
const noGap = qs.has('nogap');
const status = (s) => { window.__status = s; };

async function init() {
  status('init');
  const bake = await Bake.load('/bake/bake');
  const api = createWorld({ W, H, msaa: qs.has('msaa') ? +qs.get('msaa') : 4, bake, status });
  const { renderer, scene, camera, post, machine, director } = api;
  // ── the film ──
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
    api.applyFrame(fr, i);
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
