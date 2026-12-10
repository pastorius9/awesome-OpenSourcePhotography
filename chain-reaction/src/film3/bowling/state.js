// The bowling alley's moving things on its own clock S (alley seconds): the red ball — analytic from the ball
// return's mouth down the lane (rolling on the rails, flying, rolling on the lane), then the strike bake — and the
// ten pins of lane 7. Shared by the set (pose) and the shots (cameras that follow the ball).
import * as THREE from 'three';
import * as B from './layout.js';
import { clamp } from '../util.js';

let BAKE = null;
export async function loadBake() {
  if (BAKE) return BAKE;
  BAKE = await (await fetch('/src/film3/bake/bowl.json')).json();
  // the pins' resting tilt and positions after the strike, for the shots
  return BAKE;
}
export const bakeLoaded = () => !!BAKE;

const P = B.BALLPATH, T0 = P.T.bake;
const UP = new THREE.Vector3(0, 1, 0);

// the ball's spin before the hand-off, integrated: rolling on the rails (about the axle across them, radius RIDE),
// spinning on in the air, then rolling on the lane (radius R); a table of quaternions and the total angle turned
const SPIN = (() => {
  const dt = 1 / 960, n = Math.ceil(T0 / dt) + 2;
  const q = new Float32Array(n * 4), ang = new Float32Array(n);
  const cur = new THREE.Quaternion(), dq = new THREE.Quaternion(), w = new THREE.Vector3(), v = new THREE.Vector3();
  let wAir = null, a = 0;
  // a little yaw so the finger holes start turned towards the camera in the hood shot
  cur.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.6).multiply(dq.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.5));
  for (let i = 0; i < n; i++) {
    q[i * 4] = cur.x; q[i * 4 + 1] = cur.y; q[i * 4 + 2] = cur.z; q[i * 4 + 3] = cur.w; ang[i] = a;
    const S = (i + 0.5) * dt;
    const vv = P.vel(S); v.set(vv[0], vv[1], vv[2]);
    if (S < P.T.clunk) w.crossVectors(UP, v).divideScalar(B.BALL_R);
    else if (S < P.T.trackEnd) { w.crossVectors(UP, v).divideScalar(B.RIDE); wAir = w.clone(); }
    else if (S < P.T.land) w.copy(wAir || w);
    else { v.y = 0; w.crossVectors(UP, v).divideScalar(B.BALL_R); }
    const wl = w.length();
    if (wl > 1e-9) { dq.setFromAxisAngle(w.clone().divideScalar(wl), wl * dt); cur.premultiply(dq); a += wl * dt; }
  }
  return { dt, n, q, ang };
})();
const Q0 = new THREE.Quaternion().fromArray(SPIN.q, Math.min(SPIN.n - 1, Math.round(T0 / SPIN.dt)) * 4);
const ANG0 = SPIN.ang[Math.min(SPIN.n - 1, Math.round(T0 / SPIN.dt))];

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function bakeFrame(arr, S, outP, outQ) {
  const hz = BAKE.hz, n = BAKE.n;
  const x = clamp((S - BAKE.t0) * hz, 0, n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i;
  const a = i * 7, b = (i + 1) * 7;
  outP[0] = arr[a] + (arr[b] - arr[a]) * f; outP[1] = arr[a + 1] + (arr[b + 1] - arr[a + 1]) * f; outP[2] = arr[a + 2] + (arr[b + 2] - arr[a + 2]) * f;
  _qa.set(arr[a + 3], arr[a + 4], arr[a + 5], arr[a + 6]); _qb.set(arr[b + 3], arr[b + 4], arr[b + 5], arr[b + 6]);
  outQ.slerpQuaternions(_qa, _qb, f);
  return x;
}

// the ball at alley time S: { pos, quat, ang (total angle turned, for the motion-blur planner) }
export function ballPose(S, out = { pos: [0, 0, 0], quat: new THREE.Quaternion(), ang: 0 }) {
  if (!BAKE || S < T0) {
    const p = P.at(Math.max(0, S)); out.pos[0] = p[0]; out.pos[1] = p[1]; out.pos[2] = p[2];
    const x = clamp(S / SPIN.dt, 0, SPIN.n - 1.001), i = Math.floor(x), f = x - i;
    _qa.fromArray(SPIN.q, i * 4); _qb.fromArray(SPIN.q, (i + 1) * 4);
    out.quat.slerpQuaternions(_qa, _qb, f);
    out.ang = SPIN.ang[i] + (SPIN.ang[i + 1] - SPIN.ang[i]) * f;
    return out;
  }
  bakeFrame(BAKE.ball, S, out.pos, out.quat);
  out.quat.multiply(Q0);
  out.ang = ANG0 + (S - T0) * 54;      // ~ v/R while it rolls; a stand-in for the planner
  return out;
}
// pin k (index into B.PINS) at alley time S: base position and orientation
export function pinPose(k, S, out = { pos: [0, 0, 0], quat: new THREE.Quaternion() }) {
  const p = B.PINS[k];
  if (!BAKE || S < T0) { out.pos[0] = p.x; out.pos[1] = 0; out.pos[2] = p.z; out.quat.identity(); return out; }
  bakeFrame(BAKE.pins[k], S, out.pos, out.quat);
  return out;
}
export const T_BAKE = T0;
