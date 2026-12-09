// The film's world: renderer, room, machine, lights, post-processing and the director. Shared by the offline
// renderer (main.js, frame by frame with motion blur) and the real-time player (src/play/player.js).
import * as THREE from 'three';
import { installPCSS } from './pcss.js';
import { makeMaterials } from './materials.js';
import { buildRoom, makeEnvironment, SUN_DIR } from './room.js';
import { buildMachine } from './scene.js';
import { Post } from './post.js';
import { makeDirector } from './director.js';
import * as L from '../layout.js';

// Opening title: thin, widely tracked capitals, drawn once into a texture.
export function makeTitle(W, H) {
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

// opts: W, H (render size), msaa, bake (a loaded Bake), canvas (draw into this canvas; otherwise one is appended to
// the page at W×H), preserve (preserveDrawingBuffer, needed for screenshots), shadowSize (sun shadow map),
// lite (no motion-blur buffers), status (progress callback)
export function createWorld({ W, H, msaa = 4, bake, canvas = null, preserve = true, shadowSize = 4096, lite = false, status = () => {} }) {
  installPCSS();
  const renderer = new THREE.WebGLRenderer({ canvas: canvas || undefined, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, !canvas);
  if (!canvas) document.body.appendChild(renderer.domElement);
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
  status('machine');
  const machine = buildMachine(M, bake, { texture: envTex, maxLod: Math.log2(envTex.image?.width || envTex.source?.data?.width || 512) || 9 });
  scene.add(machine.root);

  // ── lights ──
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.80, 0.58), 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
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
  bulbLight.shadow.mapSize.set(Math.min(2048, shadowSize), Math.min(2048, shadowSize));
  bulbLight.shadow.camera.near = 2; bulbLight.shadow.camera.far = 400;
  bulbLight.shadow.bias = -0.0006; bulbLight.shadow.normalBias = 0.02; bulbLight.shadow.radius = 1.5;
  scene.add(bulbLight, bulbLight.target);

  const camera = new THREE.PerspectiveCamera(35, W / H, 1, 4000);
  const post = new Post(renderer, W, H, msaa, { lite });

  const director = makeDirector(bake);
  const api = {
    renderer, scene, camera, post, sun, bulbLight, machine, bake, room, M, director, W, H,
    titleTex: makeTitle(W, H),
    setTime(t) { machine.update(t); },
    aimSun,
    setCamera({ pos, target, fov = null, focal = null, roll = 0 }) {
      camera.position.set(...pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(new THREE.Vector3(...target));
      if (roll) camera.rotateZ(roll);
      if (focal) camera.fov = 2 * Math.atan(api.post.params.sensor / 2 / focal) * 180 / Math.PI;
      else if (fov) camera.fov = fov;
      const d = camera.position.distanceTo(new THREE.Vector3(...target));
      camera.near = Math.max(0.5, Math.min(5, d * 0.08));
      camera.far = 4000;
      camera.updateProjectionMatrix();
    },
    shadowInfo() { return sun.castShadow && sun.shadow.map ? { tex: sun.shadow.map.depthTexture, matrix: sun.shadow.matrix, sunDir: SUN_DIR } : null; },
    renderToScreen(sub = null) { if (!sun.shadow.map) renderer.render(scene, camera); api.post.render(scene, camera, api.shadowInfo(), true, sub); api.dropOld(); },
    render(sub = null) { if (!sun.shadow.map) renderer.render(scene, camera); api.post.render(scene, camera, api.shadowInfo(), false, sub); api.dropOld(); },
    // a new render size (and multisampling) for the same world: new post-processing buffers. The old ones are
    // released after the next frame, so that the new materials pick up the already compiled shader programs.
    resize(w, h, ms = msaa) {
      api.dropOld();
      const old = api.post;
      renderer.setSize(w, h, !canvas);
      api.post = new Post(renderer, w, h, ms, { lite });
      Object.assign(api.post.params, old.params);
      api._old = old;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      api.titleTex.dispose(); api.titleTex = makeTitle(w, h);
      api.W = w; api.H = h;
    },
    dropOld() { if (api._old) { api._old.dispose(); api._old = null; } },
    // a new sun shadow map size
    setShadowSize(s) {
      if (sun.shadow.mapSize.x === s) return;
      sun.shadow.mapSize.set(s, s);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    },
  };

  // set every part of the world from a director frame (see director.frame): machine, camera, lens, light, fades
  const gain0 = room.gains.map(g => g.value);
  const sunCol0 = sun.color.clone(), sunColDusk = new THREE.Color(1.0, 0.52, 0.26);
  const filCold = new THREE.Color(0.02, 0.015, 0.01), filHot = new THREE.Color(1.0, 0.55, 0.22);
  api.applyFrame = (fr, frameNo) => {
    machine.update(fr.S);
    api.setCamera(fr.cam);
    const P = api.post.params;
    P.focus = fr.dof.focus; P.fstop = fr.dof.fstop; P.focal = fr.dof.focal; P.frame = frameNo;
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
    P.title = api.titleTex; P.titleAlpha = fr.title;
    aimSun(fr.sunCenter, fr.sunRadius);
  };
  return api;
}
