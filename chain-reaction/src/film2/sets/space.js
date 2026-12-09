// The space set (kilometres; the Earth's centre at the origin): the Earth with its atmosphere (a post pass), the
// line of giant dominoes standing on the globe (D22 … D41, 2 km … 5 000 km), the sugar cube, the Moon, the stars and
// the Sun. Rendered camera-relative (floating origin); slab meshes have their origin at the top front edge, so a
// sugar-cube close-up on top of a 50 km slab keeps millimetre precision.
import * as THREE from 'three';
import * as TL from '../timeline.js';
import { R, TO_SUN, GLOBE, globeAngles, slabQuatG, slabPointG, cubeOnGlobe } from '../space/globe.js';
import { buildEarth, HASH_GLSL } from '../space/earth.js';
import { atmosphereMaterial } from '../space/atmosphere.js';
import { buildStars } from '../space/stars.js';
import { buildMoon, RM } from '../space/moon.js';
import { MOON_POS, cubeLast, FL } from '../space/flight.js';
import { buildMoonSite } from '../space/moonsite.js';
import { dominoGeometry, dominoMaterial, EBONY } from '../surface/dominoes.js';
import { makeCube } from '../cube.js';

export const SPACE_I0 = 22;

export async function buildSpace(ctx) {
  const { status, post, renderer } = ctx;
  const scene = new THREE.Scene(); scene.name = 'space';
  const root = new THREE.Group(); root.name = 'spaceRoot'; scene.add(root);
  status('space: sky');
  const stars = buildStars({ toSun: TO_SUN }); scene.add(stars.mesh);
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.985, 0.96), 3.3);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  root.add(sun, sun.target);
  status('space: earth');
  // the Earth and everything standing on it turn together (fr.earthQ: the Moon shots, nine hours later)
  const earthGroup = new THREE.Group(); earthGroup.name = 'earthGroup'; root.add(earthGroup);
  const earth = buildEarth(); earthGroup.add(earth.mesh);
  const moon = buildMoon(); moon.mesh.position.copy(MOON_POS); root.add(moon.mesh);
  status('space: moon site');
  const site = buildMoonSite(); site.group.visible = false; root.add(site.group);
  status('space: line');
  const geoTop = dominoGeometry(); geoTop.translate(0, -1, 0);
  const slabs = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const d of TL.LINE.D) {
    const vals = [Math.floor(rnd() * 7), Math.floor(rnd() * 7)];
    if (d.i < SPACE_I0) continue;
    const mat = dominoMaterial({ vals, scale: d.h / 1000 });
    mat.userData.yOff.value = 1;
    const m = new THREE.Mesh(geoTop, mat);
    m.scale.setScalar(d.h / 1000);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.i = d.i;
    earthGroup.add(m); slabs.push(m);
  }
  const cube = makeCube(TL.CUBE * 1e-5); root.add(cube.mesh);
  // the deck: a 30 m patch of lacquer under the cube, built near the camera so it keeps millimetre precision; the
  // slab's own top face is cut away beneath it (see dominoMaterial's uDeck)
  const deckGeo = new THREE.CircleGeometry(1, 96); deckGeo.rotateX(-Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, new THREE.MeshPhysicalMaterial({ color: EBONY, roughness: 0.32, clearcoat: 1.0, clearcoatRoughness: 0.07 }));
  deck.receiveShadow = true; deck.castShadow = false; deck.visible = false; deck.userData.noVel = true;
  earthGroup.add(deck);
  const DECK_R = 0.03;
  // the glint: in wide shots the cube is far below a pixel; sunlight off it still reads, like a satellite flare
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
      void main(){ float r2 = dot(vQ, vQ); gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * uI * (exp(-r2 * 2.2) + 0.08 * exp(-r2 * 0.3)), 1.0); }`,
  }));
  glint.frustumCulled = false; glint.userData.noVel = true; glint.renderOrder = 5; glint.visible = false;
  root.add(glint);
  // re-entry: the shock layer round the cube and its wake, a glowing teardrop stretched back along the path
  // (camera-facing quad, rebuilt per frame: head at the cube, tail behind it)
  const plU = { uI: { value: 0 }, uT: { value: 0 } };
  const plGeo = new THREE.BufferGeometry();
  const plPos = new Float32Array(4 * 3);
  plGeo.setAttribute('position', new THREE.BufferAttribute(plPos, 3));
  plGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
  plGeo.setIndex([0, 2, 1, 1, 2, 3]);
  const plasma = new THREE.Mesh(plGeo, new THREE.ShaderMaterial({
    uniforms: plU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: HASH_GLSL + /* glsl */`
      uniform float uI, uT; varying vec2 vUv;
      void main(){
        float x = vUv.x, y = (vUv.y - 0.5) * 2.0;           // x: 0 at the head → 1 at the tail end; y across
        float w = 0.10 + 0.9 * pow(x, 0.55);               // the wake widens behind the cube
        float r = abs(y) / w;
        float fl = 0.75 + 0.25 * sin(x * 40.0 - uT * 90.0 + y * 6.0) * sin(x * 17.0 - uT * 53.0);
        float body = exp(-r * r * 3.0) * exp(-x * 3.2) * fl;
        float head = exp(-(x * x * 900.0 + y * y * 30.0));
        vec3 c = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.85, 0.65), exp(-x * 6.0)) * body * 6.0 + vec3(1.0, 0.9, 0.8) * head * 14.0;
        c += vec3(0.55, 0.25, 0.9) * exp(-r * r * 0.8) * exp(-x * 1.5) * 0.6 * fl;   // a violet sheath (ionised air)
        gl_FragColor = vec4(c * uI, 1.0);
      }`,
  }));
  plasma.frustumCulled = false; plasma.userData.noVel = true; plasma.renderOrder = 6; plasma.visible = false;
  root.add(plasma);
  const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pd = new THREE.Vector3(), _pv = new THREE.Vector3(), _ps = new THREE.Vector3();
  function posePlasma(fr, c, origin) {
    const P = fr.plasma;
    plasma.visible = !!P && P.amt > 0.001;
    if (!plasma.visible) return;
    _pd.set(P.dir[0], P.dir[1], P.dir[2]).normalize();          // direction of travel
    // vertices relative to the cube (float32 at 6 400 km would be metres off), the mesh placed at the cube
    plasma.position.set(c[0], c[1], c[2]);
    _pa.set(0, 0, 0).addScaledVector(_pd, P.len * 0.06);
    _pb.set(0, 0, 0).addScaledVector(_pd, -P.len);
    _pv.set(fr.cam.pos[0] - c[0], fr.cam.pos[1] - c[1], fr.cam.pos[2] - c[2]).normalize();
    _ps.crossVectors(_pd, _pv).normalize().multiplyScalar(P.wid);
    const v = [_pa.clone().sub(_ps), _pa.clone().add(_ps), _pb.clone().sub(_ps), _pb.clone().add(_ps)];
    v.forEach((p, i) => plPos.set([p.x, p.y, p.z], i * 3));
    plGeo.attributes.position.needsUpdate = true;
    plU.uI.value = P.amt; plU.uT.value = fr.F;
  }
  const atmo = atmosphereMaterial();
  // Image-based light: every frame a small cube map of the planet (and Moon) is rendered from a probe near the
  // action and pre-filtered. The lacquered black slabs then mirror the Earth below them, and the cube gets the
  // bluish earthshine on its lower faces. Low-poly stand-ins with the same materials live on their own layer.
  const ENV_LAYER = 3;
  const earthEnv = new THREE.Mesh(new THREE.SphereGeometry(R, 256, 128), earth.mesh.material); earthEnv.layers.set(ENV_LAYER); earthGroup.add(earthEnv);
  const moonEnv = new THREE.Mesh(new THREE.SphereGeometry(RM, 96, 48), moon.mesh.material); moonEnv.layers.set(ENV_LAYER); moonEnv.position.copy(MOON_POS); root.add(moonEnv);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(1, 1e7, cubeRT);
  for (const c of cubeCam.children) c.layers.set(ENV_LAYER);
  sun.layers.enable(ENV_LAYER);                 // lights are filtered by camera layers too
  scene.add(cubeCam);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  function updateEnv(probe) {
    cubeCam.position.copy(probe); cubeCam.updateMatrixWorld(true);
    // near plane: a fraction of the height above the planet (or the Moon) at the probe
    const pw = probe.clone().add(origin0);
    const hE = pw.length() - R, hM = pw.distanceTo(MOON_POS) - RM;
    const near = Math.min(10, Math.max(1e-7, Math.min(hE, hM) * 0.2));
    for (const c of cubeCam.children) { c.near = near; c.far = 2e6; c.updateProjectionMatrix(); }
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    cubeCam.update(renderer, scene);
    renderer.shadowMap.autoUpdate = au;
    envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
    scene.environment = envRT.texture;
  }
  const origin0 = new THREE.Vector3();
  const angles = new Float64Array(TL.LINE.D.length);
  const sunAngle = 0.53 * Math.PI / 180;
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _qi = new THREE.Quaternion();
  const sunDir = TO_SUN.clone();

  function fitShadow(sh) {
    const c = new THREE.Vector3(...sh.center), radius = sh.radius, depth = sh.depth || radius * 4;
    const cam = sun.shadow.camera;
    const texel = (2 * radius) / sun.shadow.mapSize.x;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), sunDir.clone().negate(), new THREE.Vector3(0, 1, 0));
    const inv = m.clone().invert();
    const lc = c.clone().applyMatrix4(inv);
    lc.x = Math.round(lc.x / texel) * texel; lc.y = Math.round(lc.y / texel) * texel;
    const snapped = lc.applyMatrix4(m);
    // positions are relative to the floating origin (root offset)
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(sunDir, depth);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = Math.max(1e-6, depth * 0.001); cam.far = depth * 2;
    cam.updateProjectionMatrix();
    sun.shadow.radius = (cam.far - cam.near) * Math.tan(sunAngle / 2) / (2 * radius) * 0.5;
    sun.shadow.bias = -0.00005;
    sun.shadow.normalBias = texel * 1.2;
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }
  // the cube: on the line (globe schedule) or, when the shot provides one, on its own path (fling, coast, Moon)
  function cubeState(fr, tau) {
    if (fr.cubePath) return fr.cubePath(fr.F, tau);
    const st = tau >= TL.LINE.C[40] ? cubeLast(tau) : cubeOnGlobe(tau, angles);
    if (fr.earthQ) { st.pos.applyQuaternion(fr.earthQ); st.quat.premultiply(fr.earthQ); }
    return { pos: [st.pos.x, st.pos.y, st.pos.z], quat: st.quat };
  }

  const set = {
    name: 'space', scene, root, units: 1000, minNear: 1e-7, far: 4e7,
    earth, moon, slabs, cube, stars, sun, atmo, earthGroup, site,
    pose(S, fr, origin) {
      const tau = fr.tau ?? fr.F;
      earthGroup.quaternion.copy(fr.earthQ || _qi.identity());
      // the sky sphere travels with the camera, also between motion-blur sub-frames (no parallax on the stars)
      stars.mesh.position.set(fr.cam.pos[0] - origin.x, fr.cam.pos[1] - origin.y, fr.cam.pos[2] - origin.z);
      sunDir.copy(fr.sunDir ? new THREE.Vector3(...fr.sunDir) : TO_SUN).normalize();
      stars.U.uToSun.value.copy(sunDir); atmo.uniforms.uToSun.value.copy(sunDir);
      earth.U.uToSun.value.copy(sunDir).applyQuaternion(earthGroup.quaternion.clone().invert());
      globeAngles(tau, angles);
      for (const m of slabs) {
        const i = m.userData.i, d = TL.LINE.D[i];
        slabQuatG(i, angles[i], _q);
        m.quaternion.copy(_q);
        m.position.set(0, d.h / 1000, 0).applyQuaternion(_q).add(GLOBE.fr[i].pos);
        m.visible = i >= (fr.minSlab ?? SPACE_I0);
      }
      // deck: on the slab the cube rides (or last left), in close-up shots
      for (const m of slabs) { m.material.userData.deck.value.w = 0; m.castShadow = true; }
      deck.visible = false;
      if (fr.deck) {
        let di = -1;
        if (tau >= FL.tauLand) di = 41;
        else if (tau >= TL.LINE.C[40]) di = tau < (TL.LINE.C[40] + FL.tauLand) / 2 ? 40 : 41;
        else { const st = cubeOnGlobe(tau, angles); di = st.hop && st.u < 0.5 ? st.slab - 1 : st.slab; }
        const m = slabs.find((x) => x.userData.i === di);
        if (m) {
          const d = TL.LINE.D[di], lz = TL.cubeLz(d), th = Math.min(angles[di], 10);
          const aF = di === 41 && tau > FL.tauF ? angles[41] : angles[di];
          slabPointG(di, aF, 0, d.h, lz, deck.position); slabQuatG(di, aF, deck.quaternion);
          deck.scale.setScalar(DECK_R); deck.visible = true;
          const ru = DECK_R * 1000 / d.h;
          m.material.userData.deck.value.set(0, lz / d.h, ru * ru, 1);
          m.castShadow = false;
        }
      }
      const c = cubeState(fr, tau);
      cube.mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      if (c.quat) cube.mesh.quaternion.copy(c.quat);
      cube.mesh.visible = !fr.hideCube;
      glint.visible = !!fr.glint; glintU.uI.value = fr.glint || 0;
      glint.position.set(c.pos[0], c.pos[1], c.pos[2]);
      cube.U.uCaramel.value = fr.caramel ?? 0; cube.U.uGlow.value = fr.glow ?? 0;
      posePlasma(fr, c.pos, origin);
      earth.U.uTime.value = S;
      // on the Moon: the landing patch replaces the sphere (whose facets would poke through its craters)
      site.group.visible = !!fr.moonSite; moon.mesh.visible = !fr.moonSite;
      site.wedge.visible = fr.moonSite === 'wedge'; site.mesh.visible = fr.moonSite !== 'wedge';
      site.DU.uT.value = fr.moonSite && fr.landT != null ? fr.landT : -1;
      if (fr.landO) site.DU.uO.value.set(fr.landO[0], fr.landO[1], fr.landO[2]);
    },
    light(fr, origin) {
      fitShadow(fr.shadow || { center: fr.cam.target, radius: 500, depth: 4000 });
      // environment probe (world = camera-relative coordinates): the shot's own point, else at the cube
      origin0.copy(origin);
      const tau = fr.tau ?? fr.F;
      const pr = fr.envAt || cubeState(fr, tau).pos;
      updateEnv(new THREE.Vector3(pr[0] - origin.x, pr[1] - origin.y, pr[2] - origin.z));
    },
    look(fr, P, origin, camera) {
      P.fog.on = false;
      P.exposure = 1.0; P.bloom = 0.05; P.aoStrength = 0.5; P.aoRadius = 0.03; P.aoMaxR = 1e9;
      P.fogDensity = 0; P.vignette = 0.3; P.grain = 0.03; P.ca = 0.0002; P.saturation = 1.04; P.contrast = 1.06; P.warm = 0.0;
      P.fade = 1; P.titleAlpha = 0; P.maxCoc = 22;
      P.clouds = !globalThis.__noAtmo; post.cloudMat = atmo;
      atmo.uniforms.uPlanet.value.set(-origin.x, -origin.y, -origin.z);
      // the sky sphere sits between the near and far planes, centred on the camera
      stars.mesh.scale.setScalar(Math.sqrt(camera.near * camera.far));
      stars.U.uPx.value = camera.fov * Math.PI / 180 / ctx.H;
    },
    probes(S, fr) {
      const out = [];
      const tau = fr.tau ?? fr.F;
      const c = cubeState(fr, tau);
      out.push({ p: c.pos });
      globeAngles(tau, angles);
      for (const m of slabs) { const i = m.userData.i, d = TL.LINE.D[i]; slabQuatG(i, angles[i], _q); _v.set(0, d.h / 1000, 0).applyQuaternion(_q).add(GLOBE.fr[i].pos); if (fr.earthQ) _v.applyQuaternion(fr.earthQ); out.push({ p: [_v.x, _v.y, _v.z] }); }
      return out;
    },
    shadowInfo() { return sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: sunDir.clone().negate() } : null; },
  };
  return set;
}
