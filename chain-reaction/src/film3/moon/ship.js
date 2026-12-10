// TEASPOON-1's ship on the Moon (site metres): the upper stage of the launch rocket, its booster left behind, with
// four landing legs that swing out on the way down, glowing vacuum bells and their faint plumes, and a small hatch
// on the sunlit side of the skirt that opens to let a golf ball out.
import * as THREE from 'three';
import { buildRocket, revolve } from '../launch/rocket.js';
import * as LL from '../launch/layout.js';
import { lin } from '../../film2/surface/props.js';
import { HATCH, SHIP, shipH, legGive, shipThrust, hatchOpen, DESC } from './layout.js';
import { groundY } from './ground.js';
import { smooth } from '../util.js';

const R = LL.R;
const Y_LIP = LL.SHIP.y0 + 0.2 - LL.SHIP_ENG.len;           // the bells' lips (rocket-local y)
export const Y_GROUND = Y_LIP - SHIP.footH;                   // the ground under the landed ship (rocket-local y)
// the rocket is turned so that its painted side faces +z (the cameras that see it land in front of the Earth)
export const YAW = LL.FACE - Math.PI / 2;
// a site azimuth (direction (cos a, 0, sin a)) → the rocket's own azimuth
const toLocal = (a) => a + YAW;
const LEG_AZ = [0, 1, 2, 3].map((k) => k * Math.PI / 2);      // site azimuths of the legs: E, S(+z), W, N(−z)
const LEG = { yHinge: Y_GROUND + 5.85, rHinge: R + 0.05, rFoot: 5.2, foot: 0.55 };
export const LEG_FEET = LEG_AZ.map((a) => [Math.cos(a) * LEG.rFoot, Math.sin(a) * LEG.rFoot]);

export function buildShip() {
  const rk = buildRocket();
  rk.booster.visible = false;
  rk.pose({ frost: 0, soot: 0, legs: 0, fins: 0, heat: 0 });
  const group = new THREE.Group(); group.name = 'moonship';
  const body = new THREE.Group(); body.rotation.y = YAW; group.add(body);  // rocket-local, yawed
  body.add(rk.group);
  const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // ── legs (site-aligned, in the group's frame: y is rocket-local height) ──
  const legMat = new THREE.MeshStandardMaterial({ color: lin(0.62, 0.6, 0.57), metalness: 1.0, roughness: 0.32 });
  const darkMat = new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.055), roughness: 0.55, metalness: 0.3 });
  const legs = LEG_AZ.map((a) => {
    const main = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 1, 16), legMat));
    const brace = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 10), legMat));
    const damper = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 16), darkMat));
    const hinge = sh(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.4), darkMat));
    const pad = new THREE.Group();
    const padM = sh(new THREE.Mesh(new THREE.CylinderGeometry(LEG.foot, LEG.foot * 1.08, 0.12, 32), legMat)); padM.position.y = 0.06; pad.add(padM);
    const ball = sh(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), darkMat)); ball.position.y = 0.17; pad.add(ball);
    group.add(main, brace, damper, hinge, pad);
    return { a, main, brace, damper, hinge, pad };
  });

  // ── the hatch: a dark opening on the skirt, a hinged cover (top edge), a tiny plunger ──
  const ha = toLocal(HATCH.az), hy = Y_GROUND + HATCH.y;
  const hatch = new THREE.Group();
  // in the rocket-local frame: x = r cos a, z = r sin a; face the hatch outwards
  hatch.position.set(Math.cos(ha) * R, hy, Math.sin(ha) * R);
  hatch.rotation.y = -ha + Math.PI / 2;                           // local z = outward normal
  body.add(hatch);
  // the opening: the hull is cut away here (see below); behind it a shallow dark box with a tray and the plunger
  const cav = new THREE.Mesh(new THREE.BoxGeometry(HATCH.w, HATCH.h, 0.16), new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.052), roughness: 0.7, metalness: 0.3, side: THREE.BackSide }));
  cav.position.z = -0.08; cav.receiveShadow = true; hatch.add(cav);
  const frameM = new THREE.MeshStandardMaterial({ color: lin(0.4, 0.39, 0.37), metalness: 1, roughness: 0.4 });
  for (const [w, h, x, y] of [[HATCH.w + 0.06, 0.03, 0, HATCH.h / 2 + 0.015], [HATCH.w + 0.06, 0.03, 0, -HATCH.h / 2 - 0.015], [0.03, HATCH.h, HATCH.w / 2 + 0.015, 0], [0.03, HATCH.h, -HATCH.w / 2 - 0.015, 0]]) {
    const b = sh(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), frameM)); b.position.set(x, y, 0.01); hatch.add(b);
  }
  // the ball's tray: from inside the box out over the sill (the ball rests on it at the opening's centre height)
  const tray = sh(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.2), frameM)); tray.position.set(0, -0.005, -0.02); hatch.add(tray);
  const doorPivot = new THREE.Group(); doorPivot.position.set(0, HATCH.h / 2 + 0.01, 0.03); hatch.add(doorPivot);
  const door = sh(new THREE.Mesh(new THREE.BoxGeometry(HATCH.w + 0.04, HATCH.h + 0.04, 0.016), new THREE.MeshStandardMaterial({ color: lin(0.58, 0.56, 0.53), metalness: 1, roughness: 0.28 })));
  door.position.set(0, -(HATCH.h + 0.04) / 2, 0); doorPivot.add(door);
  const hingeBar = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, HATCH.w + 0.06, 12), frameM)); hingeBar.rotation.z = Math.PI / 2; doorPivot.add(hingeBar);
  const plunger = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 12), frameM)); plunger.rotation.x = Math.PI / 2; plunger.position.set(0, 0, -0.12); hatch.add(plunger);
  plunger.position.y = 0.021;
  // a little warm lamp along the top of the box: it flickers on as the door swings up (the ball sits in its light)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const lampStrip = new THREE.Mesh(new THREE.BoxGeometry(HATCH.w * 0.7, 0.012, 0.02), lampMat);
  lampStrip.position.set(0, HATCH.h / 2 - 0.014, -0.035); hatch.add(lampStrip);
  const lamp = new THREE.PointLight(new THREE.Color(1.0, 0.8, 0.56), 0, 1.8, 2);
  lamp.position.set(0, HATCH.h / 2 - 0.05, -0.05); hatch.add(lamp);
  // cut the hull where the hatch is (this rocket's own copy of the ship's hull material)
  {
    const sMat = rk.hulls[1], prev = sMat.onBeforeCompile;
    const hU = { uHatchA: { value: ((ha / (2 * Math.PI)) % 1 + 1) % 1 }, uHatchY: { value: hy }, uHatchW: { value: HATCH.w / 2 }, uHatchH: { value: HATCH.h / 2 } };
    sMat.onBeforeCompile = (s2, r2) => {
      prev(s2, r2);
      Object.assign(s2.uniforms, hU);
      s2.fragmentShader = 'uniform float uHatchA, uHatchY, uHatchW, uHatchH;\n' + s2.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { float du = (fract(vHU.x - uHatchA + 0.5) - 0.5) * ${(2 * Math.PI * R).toFixed(4)};
          if (abs(du) < uHatchW && abs(vHU.y - uHatchY) < uHatchH) discard; }`);
    };
    sMat.customProgramCacheKey = () => 'tsp-hull-ship-moon';
  }

  // ── the engines: glowing throats (inner bells) and faint vacuum plumes ──
  const bell = [];
  for (let k = 0; k <= 24; k++) { const s = k / 24; bell.push([(0.32 + (LL.SHIP_ENG.rExit - 0.32) * (1 - Math.pow(1 - s, 2.4))) * 0.975, LL.SHIP.y0 + 0.2 - s * LL.SHIP_ENG.len]); }
  const inner = revolve(bell.reverse(), 48);
  const glowU = { uI: { value: 0 } };
  const glowMat = new THREE.ShaderMaterial({
    uniforms: glowU, side: THREE.BackSide,
    vertexShader: /* glsl */`varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uI; varying float vY;
      void main(){ float s = clamp((${(LL.SHIP.y0 + 0.2).toFixed(2)} - vY) / ${LL.SHIP_ENG.len.toFixed(2)}, 0.0, 1.0);
        vec3 c = mix(vec3(1.0, 0.92, 0.8) * 3.0, vec3(1.0, 0.5, 0.2) * 0.6, smoothstep(0.0, 0.9, s));
        gl_FragColor = vec4(c * uI, 1.0); }`,
  });
  // the plume: a cone of faint blue light below each bell, brightest in the throat's line
  const PL = 22;
  const plumeGeo = new THREE.CylinderGeometry(LL.SHIP_ENG.rExit * 0.9, 7.5, PL, 48, 24, true); plumeGeo.translate(0, -PL / 2, 0);
  const plumeU = { uI: { value: 0 }, uT: { value: 0 }, uG: { value: 1e3 } };
  const plumeMat = new THREE.ShaderMaterial({
    uniforms: plumeU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform float uI, uT, uG; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        float d = -vP.y;                                                   // metres below the lip
        float edge = abs(dot(normalize(vN), normalize(vV)));               // face-on: bright; grazing: thin
        float core = exp(-d / 1.8) * 0.42 + exp(-d / 7.0) * 0.05;
        core *= smoothstep(uG, uG - 0.8, d);                               // it ends where it meets the ground
        // near the ground the exhaust is all but invisible (methane and oxygen burn clear in vacuum): what shows is the
        // dust it blows away, so the glow fades out as the ship comes down, and keeps to the axis
        float gk = smoothstep(2.0, 16.0, uG);
        core *= mix(0.1, 1.0, gk);
        edge = pow(edge, mix(3.0, 1.0, gk));
        float fl = 0.85 + 0.15 * sin(d * 3.1 - uT * 70.0) * sin(d * 1.3 - uT * 41.0);
        vec3 c = mix(vec3(0.75, 0.85, 1.0), vec3(0.35, 0.45, 1.0), smoothstep(0.0, 8.0, d));
        gl_FragColor = vec4(c * core * pow(edge, 1.5) * fl * uI, 1.0);
      }`,
  });
  const plumes = [];
  for (const [x, z] of LL.SHIP_ENG.pos) {
    const g = new THREE.Mesh(inner, glowMat); g.position.set(x, 0, z); rk.ship.add(g);
    const p = new THREE.Mesh(plumeGeo, plumeMat); p.position.set(x, Y_LIP, z); p.renderOrder = 4; p.userData.noVel = true; p.frustumCulled = false;
    rk.ship.add(p); plumes.push(p);
  }

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const seg = (m, a, b) => { _d.subVectors(b, a); const l = _d.length(); m.position.copy(a).addScaledVector(_d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(_up, _d.normalize()); };
  const g0 = groundY(SHIP.x, SHIP.z);
  return {
    group, rk, legs, hatch, door, doorPivot, plunger, plumes, glowU, plumeU,
    // st: { h: height of the feet above the ground (m), give (m), legs: 0 folded … 1 out, thrust 0 … 1, hatch 0 … 1,
    //       plunger 0 … 1, F }; the group sits in the site frame at the ship's spot
    pose(st) {
      const lift = st.h ?? 0, give = st.give ?? 0;
      group.position.set(SHIP.x, g0 - Y_GROUND + lift - give, SHIP.z);
      const kl = st.legs ?? 1;
      for (const L of legs) {
        const ca = Math.cos(L.a), sa = Math.sin(L.a);
        // the hinge on the hull; the foot out and down (deployed) or tucked along the hull (folded)
        _a.set(ca * LEG.rHinge, LEG.yHinge, sa * LEG.rHinge);
        const ang = kl * Math.atan2(LEG.rFoot - LEG.rHinge, LEG.yHinge - Y_GROUND - 0.12) + (1 - kl) * 0.06;
        const Lm = Math.hypot(LEG.rFoot - LEG.rHinge, LEG.yHinge - Y_GROUND - 0.12);
        _b.set(_a.x + ca * Math.sin(ang) * Lm, _a.y - Math.cos(ang) * Lm, _a.z + sa * Math.sin(ang) * Lm);
        // on the ground the feet stay put and the dampers take the give
        if (lift <= 0) _b.y = Y_GROUND + 0.12 + give;
        seg(L.main, _a, _b);
        L.hinge.position.copy(_a); L.hinge.rotation.y = -L.a;
        L.pad.position.set(_b.x, _b.y - 0.12, _b.z); L.pad.rotation.set(0, 0, 0);
        // the brace: from the skirt's bottom edge to 55 % down the leg; the damper on the leg's upper part
        const b0 = new THREE.Vector3(ca * (R + 0.02), LL.SHIP.y0 + 0.3, sa * (R + 0.02)), b1 = _a.clone().lerp(_b, 0.55);
        seg(L.brace, b0, b1);
        const d0 = _a.clone().lerp(_b, 0.12), d1 = _a.clone().lerp(_b, 0.3);
        seg(L.damper, d0, d1); L.damper.scale.y = 1;
      }
      // hatch
      doorPivot.rotation.x = -(st.hatch ?? 0) * 1.95;
      plunger.position.z = -0.12 + 0.13 * (st.plunger ?? 0);
      { const t = (st.F ?? 0) - HATCH.F_open;
        const on = t < 0.06 ? 0 : t < 0.1 ? 0.6 : t < 0.17 ? 0.08 : t < 0.21 ? 1 : t < 0.25 ? 0.35 : 1;
        lamp.intensity = 0.045 * on; lampMat.color.setRGB(1.0, 0.82, 0.6).multiplyScalar(5 * on); }
      // engines
      const th = st.thrust ?? 0;
      glowU.uI.value = th; plumeU.uI.value = th; plumeU.uT.value = st.F ?? 0;
      plumeU.uG.value = st.ground === false ? 1e3 : Math.max(0.05, lift + SHIP.footH - give);
      for (const p of plumes) p.visible = th > 0.002;
    },
  };
}

// the ship's state at film time F (landing, then standing)
export function shipState(F) {
  return {
    h: shipH(F), give: legGive(F), legs: smooth(64.6, 66.4, F), thrust: shipThrust(F) * (F < DESC.F0 - 1.5 ? 0 : 1),
    hatch: hatchOpen(F), plunger: smooth(HATCH.F_pop - 0.08, HATCH.F_pop, F) * (1 - smooth(HATCH.F_pop + 0.4, HATCH.F_pop + 1.0, F)), F,
  };
}
