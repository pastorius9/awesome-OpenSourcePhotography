// The launch control centre, assembled (part of the surface set: the room sits in the real valley, 1.6 km from the
// pad, under the same sun). The room and its displays (room.js), the launch console's props (props.js) posed from
// the chain worked out in layout.js, the sun let in through the curtain wall (an analytic mask on every material
// inside, and on the haze), dust in the beams, the room's own light probe.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './layout.js';
import { buildRoom, LCC_O, SCREEN_U, CLOCK_U, LAMP_U } from './room.js';
import { tubeReceiver, newtonsCradle, doughnut, launchButton, keyboardGeo, mug, binder, donutBox, paperSheet } from './props.js';
import { makeSunMask, applySunMask, WIN_GLSL } from '../diner/sunmask.js';
import { gumballMesh } from '../diner/props.js';
import { lin } from '../../film2/surface/props.js';

const R = C.ROOM;

export function buildLcc(ctx, { sunDir }) {
  const group = new THREE.Group(); group.name = 'lcc';
  group.position.set(C.LCC.x, C.LCC.y, C.LCC.z);
  const room = buildRoom(); group.add(room.group);

  // ── the launch console's desk (centimetres) ──
  const desk = new THREE.Group(); desk.name = 'lccDesk';
  desk.position.set(C.DESK.x, C.DESK.y, C.DESK.z); desk.scale.setScalar(0.01); group.add(desk);
  const tube = tubeReceiver(); desk.add(tube.group);
  const cradle = newtonsCradle(); desk.add(cradle.group);
  const donutPivot = new THREE.Group(); donutPivot.add(doughnut({ seed: 2, key: 'hero', frosting: [0.93, 0.36, 0.55] })); desk.add(donutPivot);
  const button = launchButton(); desk.add(button.group);
  const gum = gumballMesh([0.62, 0.012, 0.018], 'gum-hero'); desk.add(gum);
  // the rest of the desk
  const kbMat = new THREE.MeshStandardMaterial({ color: lin(0.045, 0.047, 0.052), roughness: 0.48 });
  const kbGeo = keyboardGeo();
  { const kb = new THREE.Mesh(kbGeo, kbMat); kb.position.set(-22, 0, -7); kb.rotation.y = 0.06; kb.castShadow = kb.receiveShadow = true; desk.add(kb); }
  { const m = mug({ color: [0.93, 0.92, 0.89], text: 'GO FOR COFFEE', coffee: 0.7 }); m.position.set(208, 0, -31); m.rotation.y = 2.6; desk.add(m); }
  { const b = binder(); b.position.set(82, 0, 15); b.rotation.y = 0.12; desk.add(b); }
  { const p = paperSheet(); p.position.set(100, 0, -23); p.rotation.y = -0.18; desk.add(p); }
  { const p = paperSheet('RANGE SAFETY · GO/NO-GO'); p.position.set(-70, 0, -18); p.rotation.y = 0.3; desk.add(p); }
  { const b = donutBox(); b.position.set(232, 0, -8); b.rotation.y = -0.16; desk.add(b); }
  { // a pen
    const pen = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 13.5, 20), new THREE.MeshStandardMaterial({ color: lin(0.05, 0.09, 0.3), roughness: 0.3 }));
    body.rotation.z = Math.PI / 2; pen.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 20), new THREE.MeshStandardMaterial({ color: lin(0.8, 0.8, 0.82), metalness: 1, roughness: 0.2 }));
    tip.rotation.z = Math.PI / 2; tip.position.x = 7.35; pen.add(tip);
    pen.traverse(o => { o.castShadow = o.receiveShadow = true; });
    pen.position.set(64, 0.42, -29); pen.rotation.y = 0.5; desk.add(pen);
  }
  // keyboards and mugs at the other positions (room metres)
  {
    const pos = [];
    let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (const row of C.ROWS) {
      const ty = R.tiers[row.tier][2], len = row.x1 - row.x0, nMod = Math.round(len / 1.2), modW = len / nMod;
      for (let k = 0; k < nMod; k++) {
        const cx = row.x0 + modW * (k + 0.5);
        if (row.tier === 0 && Math.abs(cx - (C.DESK.x + 1.15)) < 1.85) continue;
        pos.push([cx + (rnd() - 0.5) * 0.25, ty + C.DESK.y, row.zf - 0.36 + (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.25]);
      }
    }
    const im = new THREE.InstancedMesh(kbGeo, kbMat, pos.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(0.01, 0.01, 0.01);
    pos.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p[3]); m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, s); im.setMatrixAt(i, m4); });
    im.castShadow = im.receiveShadow = true; group.add(im);
    for (const [x, row, col, txt] of [[2.9, 0, [0.12, 0.22, 0.48], null], [-4.6, 1, [0.92, 0.92, 0.9], 'TEASPOON-1'], [4.4, 1, [0.6, 0.1, 0.08], null], [-1.8, 2, [0.92, 0.92, 0.9], null]]) {
      const r = C.ROWS[row], ty = R.tiers[r.tier][2];
      const m = mug({ color: col, text: txt, coffee: 0.5 }); m.scale.setScalar(0.01); m.position.set(x, ty + C.DESK.y, r.zf - 0.58); m.rotation.y = x * 1.7; group.add(m);
    }
  }

  // ── the sun's way in: through the curtain wall (the opening as its deep reveal leaves it, mullions, transom) ──
  // the mask's plane is the mullions' middle, z = 0.02 (room); a ray toward the sun moves (sx/sz, sy/sz) per metre
  const S = sunDir.clone().normalize(), kx = S.x / S.z, ky = S.y / S.z;           // both positive: −z is into the room
  const zP = 0.02, zOut = 0.7;                                                     // the reveal runs out to z 0.7
  const top = R.winTop - (zOut - zP) * ky, right = R.winX1 - (zOut - zP) * kx;     // the outer head and jamb bind
  const sill = R.sill + zP * ky, left = R.winX0 + zP * kx;
  const win = makeSunMask({
    windows: [[C.LCC.x + left, C.LCC.x + right]], zBlind: C.LCC.z + zP, slatTop: C.LCC.y + top, pitch: 1, slatW: 0, tilt: 0,
    sill: C.LCC.y + sill, sunDir: S, blur: 0.0047, tapeW: 0,
    mullions: { x0: C.LCC.x + R.winX0, pitch: R.mullPitch, halfX: R.mullW + 0.5 * 0.16 * Math.abs(kx), transomY: C.LCC.y + R.transom, halfY: R.mullW + 0.5 * 0.14 * Math.abs(ky) },
    exterior: true,
  });
  win.winAmb.value.set(1.0, 0.45, C.LCC.z + R.zBack, C.LCC.z - 3.0);
  applySunMask(group, win, room.outside);

  // ── dust in the beams over the launch console ──
  const NM = 2600;
  const mp = new Float32Array(NM * 3), ms = new Float32Array(NM);
  { let sd = 11; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < NM; i++) { mp[i * 3] = C.DESK.x - 0.9 + r() * 3.4; mp[i * 3 + 1] = C.DESK.y + 0.02 + Math.pow(r(), 1.4) * 1.8; mp[i * 3 + 2] = C.DESK.z - 0.9 + r() * 1.5; ms[i] = r(); } }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(ms, 1));
  const dustU = { uTime: { value: 0 }, uScale: { value: 1.0 }, uAmt: { value: 1.0 } };
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { ...dustU, ...win }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute float seed; uniform float uTime, uScale, uAmt; varying float vA;
      ${WIN_GLSL}
      void main(){
        vec3 p = position;
        p += vec3(sin(uTime * 0.13 + seed * 40.0), sin(uTime * 0.09 + seed * 23.0) * 0.6 + 0.25 * fract(uTime * 0.006 + seed), cos(uTime * 0.11 + seed * 31.0)) * 0.06;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vA = winMask(wp.xyz) * (0.3 + 0.7 * seed) * uAmt;
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.5 + 1.5 * seed) / max(0.05, -mv.z);
      }`,
    fragmentShader: /* glsl */`varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 14.0) * vA; gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a * 1.3, a); }`,
  });
  const dust = new THREE.Points(dg, dustMat); dust.frustumCulled = false; dust.userData.noVel = true; group.add(dust);

  // the materials of the inside (they take the room's own light probe)
  const inside = new Set();
  group.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial) inside.add(m);
  });
  room.outside.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) inside.delete(m); });
  function setEnv(tex, intensity = 1) { for (const m of inside) { m.envMap = tex; m.envMapIntensity = intensity; m.needsUpdate = true; } }

  // ── posing ──
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _y = new THREE.Vector3(0, 1, 0);
  const _h = new THREE.Vector3(), _a = new THREE.Vector3(), _e = new THREE.Vector3();
  const angles = [0, 0, 0, 0, 0];
  let shown = null;
  function show(on) {
    if (shown === on) return; shown = on;
    for (const c of group.children) c.visible = on || c === room.group;
    for (const c of room.group.children) c.visible = on || c === room.outside;
  }
  function pose(fr, Sl, origin) {
    const on = !!fr.lcc;
    show(on);
    if (!on) return;
    LCC_O.value.set(origin.x - C.LCC.x, origin.y - C.LCC.y, origin.z - C.LCC.z);
    win.winO.value.copy(origin);
    const F = fr.F;
    // the displays, the clock, the lamp
    SCREEN_U.uStart.value = C.startK(F); SCREEN_U.uTime.value = F;
    const cd = C.countdown(F);
    CLOCK_U.uSec.value = cd.hold ? 5 : Math.floor(cd.T + 1e-6);
    LAMP_U.uState.value = cd.hold ? 0 : 1; LAMP_U.uOn.value = cd.blink ? 1 : 0;
    dustU.uTime.value = Sl;
    // the gumball and the flap
    const g = C.gumState(Sl);
    gum.visible = g.visible; gum.position.set(g.pos[0], g.pos[1], g.pos[2]); gum.rotation.set(0, 0, -g.spin);
    tube.flapPivot.rotation.z = -C.flapAngle(Sl);
    // the cradle
    C.cradleAngles(Sl, angles);
    cradle.pivots.forEach((p, k) => { p.rotation.z = angles[k]; });
    // the doughnut: its frame [h, a, e3], spun by ψ about its axis
    const d = C.donutState(Sl), B = d.basis;
    _h.set(B.h[0], B.h[1], B.h[2]); _a.set(B.a[0], B.a[1], B.a[2]); _e.set(B.e3[0], B.e3[1], B.e3[2]);
    _m.makeBasis(_h, _a, _e); _q.setFromRotationMatrix(_m); _q2.setFromAxisAngle(_y, d.psi);
    donutPivot.quaternion.copy(_q).multiply(_q2);
    donutPivot.position.set(d.pos[0], d.pos[1], d.pos[2]);
    // the button
    button.cap.position.y = -C.buttonDepth(Sl);
    button.capMat.emissiveIntensity = C.buttonLit(Sl) * (fr.buttonGlow ?? 2.2);
  }
  function probes(Sl) {
    const out = [];
    const g = C.gumState(Sl); out.push({ p: C.dw(g.pos), r: C.GUM_R * 0.01, spin: g.spin });
    const d = C.donutState(Sl), B = d.basis, Rr = C.DONUT.R, c = Math.cos(d.psi), s = Math.sin(d.psi);
    out.push({ p: C.dw(d.pos) });
    for (const [lx, lz] of [[Rr * c, -Rr * s], [Rr * s, Rr * c], [-Rr * c, Rr * s]]) {
      out.push({ p: C.dw([d.pos[0] + B.h[0] * lx + B.e3[0] * lz, d.pos[1] + B.h[1] * lx + B.e3[1] * lz, d.pos[2] + B.h[2] * lx + B.e3[2] * lz]) });
    }
    C.cradleAngles(Sl, angles);
    out.push({ p: C.dw(C.ballPos(0, angles[0])) }, { p: C.dw(C.ballPos(4, angles[4])) });
    return out;
  }
  return { group, room, desk, win, dust, dustU, setEnv, pose, probes, inside };
}
