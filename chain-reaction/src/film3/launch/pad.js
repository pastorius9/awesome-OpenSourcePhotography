// The launch site (surface set, metres): a concrete apron round a steel launch table on six legs over a water-cooled
// flame deflector, the lattice service tower with its arm swung out to the ship, two lightning masts, the deluge
// water tower, a tank farm — and TEASPOON-1 on the table. pose() moves the rocket up its climb, lights the
// engines (exhaust cores, glowing bells, the flame's light on everything near) and swings the arm away.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import { lin } from '../../film2/surface/props.js';
import * as LL from './layout.js';
import { PAD, flattenPad } from '../surface/pad.js';
import { buildRocket } from './rocket.js';
import { buildPlume } from './plume.js';
import { clamp, smooth, rng } from '../util.js';

function box(list, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const b = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')));
  b.translate(x, y, z); list.push(b);
}
// a strut between two points (square section s)
function strut(list, s, a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  const g = new THREE.BoxGeometry(s, L, s);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); list.push(g);
}
// a square lattice tower: corner columns, a ring of beams every `sec` metres, X-braces on every face
function latticeTower(list, w, h, sec, col, brace, taper = 0) {
  const n = Math.round(h / sec);
  const half = (y) => w / 2 * (1 - taper * y / h);
  const C = (y, i) => { const s = half(y); return [[-s, y, -s], [s, y, -s], [s, y, s], [-s, y, s]][i]; };
  for (let i = 0; i < 4; i++) strut(list, col, C(0, i), C(h, i));
  for (let k = 0; k <= n; k++) {
    const y = k * sec;
    for (let i = 0; i < 4; i++) strut(list, brace * 1.3, C(y, i), C(y, (i + 1) % 4));
    if (k < n) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, y1 = (k + 1) * sec;
      strut(list, brace, C(y, i), C(y1, j)); strut(list, brace, C(y, j), C(y1, i));
    }
  }
}

function concreteMat() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vPq;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPq = position.xz;');
    sh.fragmentShader = 'varying vec2 vPq;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
      float r = length(vPq);
      // slabs 6 m square with sealed joints; each slab its own shade; stains; a scorched ring round the mount
      vec2 q = vPq / 6.0; vec2 f = abs(fract(q) - 0.5);
      float joint = 1.0 - smoothstep(0.484, 0.492, max(f.x, f.y));
      float slab = h12(floor(q));
      vec3 c = vec3(0.47, 0.46, 0.44) * (0.88 + 0.14 * slab) * (0.85 + 0.25 * fbm2(vPq * 0.07, 4));
      c *= 1.0 - 0.18 * smoothstep(0.55, 0.85, fbm2(vPq * 0.025 + 3.0, 3));
      float scorch = (1.0 - smoothstep(10.0, 34.0 + 10.0 * gnoise(vPq * 0.06), r)) * (0.6 + 0.4 * fbm2(vPq * 0.15, 3));
      c = mix(c, vec3(0.06, 0.055, 0.05), clamp(scorch, 0.0, 1.0) * 0.9);
      c *= mix(1.0, 0.55, 1.0 - joint);
      // the outer edge fades into the gravel
      c = mix(c, vec3(0.3, 0.28, 0.25) * (0.8 + 0.4 * vnoise(vPq * 0.6)), smoothstep(66.0, 74.0, r));
      diffuseColor.rgb = c;
      roughnessFactor = mix(0.78, 0.95, slab) - 0.25 * scorch;`);
  };
  m.customProgramCacheKey = () => 'pad-concrete';
  return m;
}

function steelPaint(c, rough = 0.55) { return new THREE.MeshStandardMaterial({ color: lin(c[0], c[1], c[2]), roughness: rough, metalness: 0.35 }); }

// the exhaust cores: one per engine, a bright jet with shock diamonds, additive (drawn over the scene; the volume
// pass carries the long plume and the cloud)
function exhaustCores() {
  const U = { uThrust: { value: 0 }, uTime: { value: 0 }, uLen: { value: 7.5 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vN, vV; varying float vS;
      void main(){
        vS = -position.y;   // metres below the nozzle exit
        vec4 wp = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-wp.xyz);
        gl_Position = projectionMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform float uThrust, uTime, uLen; varying vec3 vN, vV; varying float vS;
      void main(){
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float thick = pow(facing, 1.6);
        float s = vS / uLen;
        float diam = 0.55 + 0.45 * pow(abs(cos(vS * 3.14159 / 1.35 - 0.6)), 6.0) * exp(-vS * 0.35);
        float I = thick * diam * exp(-s * 2.6) * smoothstep(0.0, 0.04, s) * uThrust;
        vec3 col = mix(vec3(1.0, 0.92, 0.78), vec3(1.0, 0.62, 0.28), smoothstep(0.1, 0.8, s));
        gl_FragColor = vec4(col * I * 26.0, 1.0);
      }`,
  });
  const geo = new THREE.CylinderGeometry(0.5, 0.78, 7.5, 32, 24, true); geo.translate(0, -3.75, 0);
  const g = new THREE.Group();
  for (const [x, z] of LL.ENG.pos) { const m = new THREE.Mesh(geo, mat); m.position.set(x, LL.ENG.yExit, z); m.frustumCulled = false; g.add(m); }
  return { group: g, U };
}

export async function buildLaunch(ctx) {
  flattenPad();
  const g = new THREE.Group(); g.name = 'launch';
  g.position.set(PAD.x, PAD.y, PAD.z);
  const sh = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; return m; };

  // the apron
  const apron = sh(new THREE.Mesh(new THREE.CircleGeometry(75, 128).rotateX(-Math.PI / 2).translate(0, 0.03, 0), concreteMat()), false);
  g.add(apron);
  // a road to the control centre (north-east, towards the house), gravel shoulders
  {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 900).rotateX(-Math.PI / 2).translate(0, 0.025, -450 - 70), steelPaint([0.2, 0.2, 0.2], 0.9));
    road.rotation.y = Math.atan2(318 - PAD.x, -406 - PAD.z) + Math.PI; road.receiveShadow = true; g.add(road);
  }

  // the launch table: a steel ring on six legs; hold-down clamps; the flame deflector under it
  const T = LL.TABLE, H = LL.MOUNT_H;
  const paint = steelPaint([0.62, 0.62, 0.6], 0.6);
  paint.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vPm;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPm = position;');
    s.fragmentShader = 'varying vec3 vPm;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
      // soot from the engines: heavy underneath and on the inner faces, streaked
      float soot = (1.0 - smoothstep(4.0, ${H.toFixed(1)} + 1.0, vPm.y)) * 0.5 + (1.0 - smoothstep(4.5, 9.0, length(vPm.xz))) * 0.6;
      soot = clamp(soot * (0.6 + 0.6 * fbm2(vec2(atan(vPm.z, vPm.x) * 4.0, vPm.y * 0.3), 3)), 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.2 * fbm2(vPm.xy * 0.4 + vPm.zx * 0.3, 3)), vec3(0.04, 0.037, 0.034), soot);
      roughnessFactor = mix(roughnessFactor, 0.85, soot);`);
  };
  paint.customProgramCacheKey = () => 'pad-paint';
  {
    const list = [];
    // the ring table (a lathe of a rectangle)
    const ring = new THREE.LatheGeometry([new THREE.Vector2(T.rIn, H - T.t), new THREE.Vector2(T.rOut, H - T.t), new THREE.Vector2(T.rOut, H), new THREE.Vector2(T.rIn, H), new THREE.Vector2(T.rIn, H - T.t)], 96);
    list.push(ring.toNonIndexed());
    for (let k = 0; k < T.legs; k++) {
      const a = (k + 0.5) / T.legs * Math.PI * 2, r = (T.rIn + T.rOut) / 2 + 0.6;
      const b = new THREE.BoxGeometry(2.4, H - T.t, 2.4); b.rotateY(-a); b.translate(Math.cos(a) * r, (H - T.t) / 2, Math.sin(a) * r); list.push(b.toNonIndexed());
      // gussets
      const gs = new THREE.BoxGeometry(0.4, 3.2, 3.2); gs.rotateY(-a); gs.rotateX(0); gs.translate(Math.cos(a) * (r - 1.6), H - T.t - 1.4, Math.sin(a) * (r - 1.6)); list.push(gs.toNonIndexed());
    }
    // hold-down clamps on the inner rim
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + 0.2, r = T.rIn - 0.1;
      const b = new THREE.BoxGeometry(0.9, 1.0, 1.1); b.rotateY(-a); b.translate(Math.cos(a) * (r + 0.4), H + 0.4, Math.sin(a) * (r + 0.4)); list.push(b.toNonIndexed());
    }
    const table = sh(new THREE.Mesh(mergeGeometries(list, false), paint)); g.add(table);
    // the deflector: a shallow steel cone, water-cooled
    const defl = sh(new THREE.Mesh(new THREE.ConeGeometry(7.5, 2.0, 64, 1, false).translate(0, 1.0, 0), new THREE.MeshStandardMaterial({ color: lin(0.12, 0.11, 0.1), roughness: 0.45, metalness: 0.8 })));
    g.add(defl);
    // pipes: the deluge ring under the table, and a header down one leg
    const pipeMat = steelPaint([0.55, 0.5, 0.42], 0.5);
    const tor = sh(new THREE.Mesh(new THREE.TorusGeometry(T.rIn + 0.6, 0.35, 12, 96).rotateX(Math.PI / 2).translate(0, H - T.t - 0.5, 0), pipeMat)); g.add(tor);
  }

  // the service tower (a lattice, 96 m) and its arm, a lift core, platforms
  const TW = LL.TOWER, ta = TW.az, tc = [Math.cos(ta) * TW.d, 0, Math.sin(ta) * TW.d];
  const towerMat = steelPaint([0.58, 0.58, 0.56], 0.55);
  {
    const list = [];
    latticeTower(list, TW.w, TW.h, 6.0, 0.75, 0.32);
    // platforms every 12 m, the lift core, a crown of antennas
    for (let y = 12; y < TW.h; y += 12) box(list, TW.w + 1.2, 0.35, TW.w + 1.2, 0, y, 0);
    box(list, 3.4, TW.h, 3.4, 0, TW.h / 2, 0);
    box(list, 0.25, 9, 0.25, 2.5, TW.h + 4.5, 2.5); box(list, 0.25, 6, 0.25, -2.5, TW.h + 3, -2.0);
    const geo = mergeGeometries(list.map(b => b.index ? b.toNonIndexed() : b), false);
    const tower = sh(new THREE.Mesh(geo, towerMat)); tower.position.set(tc[0], 0, tc[2]); tower.rotation.y = -ta; g.add(tower);
  }
  // the arm: a truss from the tower's face to the ship, hinged at the tower
  const arm = new THREE.Group();
  {
    const face = TW.d - TW.w / 2, len = face - LL.R - 0.6;
    arm.position.set(Math.cos(ta) * face, TW.armY, Math.sin(ta) * face);
    const list = [];
    const w = 2.6, h = 2.8;
    for (const [y, z] of [[0, -w / 2], [0, w / 2], [h, -w / 2], [h, w / 2]]) strut(list, 0.28, [0, y, z], [-len, y, z]);
    for (let k = 0; k < 6; k++) { const x0 = -k * len / 6, x1 = -(k + 1) * len / 6;
      strut(list, 0.18, [x0, 0, -w / 2], [x1, h, -w / 2]); strut(list, 0.18, [x0, 0, w / 2], [x1, h, w / 2]);
      strut(list, 0.18, [x0, 0, -w / 2], [x0, 0, w / 2]); strut(list, 0.18, [x0, h, -w / 2], [x0, h, w / 2]); }
    box(list, 1.2, 2.4, 2.4, -len + 0.4, 1.4, 0);   // the umbilical plate
    const armMesh = sh(new THREE.Mesh(mergeGeometries(list.map(b => b.index ? b.toNonIndexed() : b), false), towerMat));
    const armPivot = new THREE.Group(); armPivot.add(armMesh); arm.add(armPivot);
    arm.rotation.y = -ta; arm.userData.pivot = armPivot;
    g.add(arm);
  }
  // two lightning masts, the water tower, the tank farm, a few huts and lamp posts
  {
    const list = [];
    for (const [a, d] of [[0.55, 95], [3.75, 105]]) {
      const l2 = []; latticeTower(l2, 2.2, 118, 5.0, 0.32, 0.14, 0.45);
      const m = mergeGeometries(l2.map(b => b.index ? b.toNonIndexed() : b), false); m.translate(Math.cos(a) * d, 0, Math.sin(a) * d); list.push(m);
    }
    g.add(sh(new THREE.Mesh(mergeGeometries(list, false), towerMat)));
    // the water tower: a white sphere on eight legs
    const wt = new THREE.Group(); const wa = 1.15, wd = 150; wt.position.set(Math.cos(wa) * wd, 0, Math.sin(wa) * wd); g.add(wt);
    const white = steelPaint([0.86, 0.86, 0.83], 0.45);
    wt.add(sh(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24).translate(0, 52, 0), white)));
    const l3 = [];
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; strut(l3, 0.9, [Math.cos(a) * 11, 0, Math.sin(a) * 11], [Math.cos(a) * 7.8, 48, Math.sin(a) * 7.8]); }
    for (const y of [14, 30]) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, b = (k + 1) / 8 * Math.PI * 2, r = 11 - 3.2 * y / 48;
      strut(l3, 0.4, [Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(b) * r, y, Math.sin(b) * r]); }
    strut(l3, 1.6, [0, 0, 0], [0, 44, 0]);
    wt.add(sh(new THREE.Mesh(mergeGeometries(l3, false), white)));
    // tank farm: two spheres and three long horizontal tanks
    const tf = new THREE.Group(); const fa = 5.2, fd = 120; tf.position.set(Math.cos(fa) * fd, 0, Math.sin(fa) * fd); tf.rotation.y = -fa; g.add(tf);
    for (const [x, z] of [[0, -12], [0, 12]]) { const s = sh(new THREE.Mesh(new THREE.SphereGeometry(7, 40, 20), white)); s.position.set(x, 9, z); tf.add(s);
      const l4 = []; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; strut(l4, 0.5, [x + Math.cos(a) * 6, 0, z + Math.sin(a) * 6], [x + Math.cos(a) * 5.2, 7, z + Math.sin(a) * 5.2]); }
      tf.add(sh(new THREE.Mesh(mergeGeometries(l4, false), white))); }
    for (const z of [-28, -34, 30]) { const c = sh(new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 22, 8, 32).rotateZ(Math.PI / 2), white)); c.position.set(18, 3.4, z); tf.add(c); }
    // huts
    const hut = steelPaint([0.75, 0.74, 0.7], 0.8);
    for (const [a, d, w, h, l] of [[4.4, 85, 14, 5, 9], [4.55, 92, 8, 4, 6], [1.6, 80, 10, 4.5, 7]]) {
      const b = sh(new THREE.Mesh(new THREE.BoxGeometry(w, h, l).translate(0, h / 2, 0), hut)); b.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); b.rotation.y = -a; g.add(b);
    }
  }

  // the rocket
  const rocket = buildRocket();
  g.add(rocket.group);
  const cores = exhaustCores(); rocket.booster.add(cores.group);
  // the flame's light on the table, the deflector, the tower, the hull
  const flameLight = new THREE.PointLight(new THREE.Color(1.0, 0.62, 0.3), 0, 0, 2);
  flameLight.castShadow = false; g.add(flameLight);
  // the exhaust and the cloud (a volume rendered in the post pass)
  const plume = await buildPlume(ctx);

  const pos = new THREE.Vector3();
  return {
    group: g, rocket, arm, plume, flameLight,
    pose(fr, S, origin) {
      const F = fr.F;
      const y = LL.MOUNT_H + LL.climb(F);
      rocket.group.position.set(0, y, 0);
      const th = LL.thrust(F);
      rocket.pose({ frost: LL.frost(F), soot: 0.12 + 0.25 * smooth(LL.F_IGN, LL.F_IGN + 3, F), heat: th });
      cores.U.uThrust.value = th * (0.92 + 0.08 * Math.sin(F * 91.0) * Math.sin(F * 37.0));
      cores.group.visible = th > 0.001;
      arm.userData.pivot.rotation.y = 0; arm.rotation.y = -LL.TOWER.az + LL.armAngle(F);
      // the flame light hangs in the exhaust a few metres below the bells
      flameLight.position.set(0, Math.max(1.5, y + LL.ENG.yExit - 5), 0);
      flameLight.intensity = 9000 * th * (0.9 + 0.1 * Math.sin(F * 53));
      plume.pose(fr, origin);
    },
    look(fr, P, origin, camera) { plume.look(fr, P, origin, camera); },
    probes(fr) {
      const b = LL.rocketBase(fr.F);
      return [{ p: [b[0], b[1] + 10, b[2]] }, { p: [b[0], b[1] + 60, b[2]] }];
    },
  };
}
