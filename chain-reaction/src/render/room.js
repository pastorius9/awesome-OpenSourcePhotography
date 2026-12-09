// The room around the table: a "pre-lit" set (unlit materials with hand-tuned radiance) so that the
// out-of-focus background and the reflections in chrome / lacquer agree with each other.
// The same builder produces the environment scene that is baked into a PMREM.
import * as THREE from 'three';
import { rand } from './geom.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SUN_DIR = new THREE.Vector3(0.74, -0.52, -0.42).normalize(); // direction the sunlight travels (key from the front-left window)
export const ROOM = { x0: -320, x1: 520, z0: -330, z1: 480, y0: -76, y1: 300 };

function basic(c, k = 1) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * k, c[1] * k, c[2] * k), toneMapped: false }); }
function box(g, w, h, d, x, y, z, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; }

// vertical gradient material for walls lit by the low sun (unlit shading, gradient in a shader)
function gradientMat(cBottom, cTop, y0, y1, extra = null) {
  return new THREE.ShaderMaterial({
    uniforms: { cb: { value: new THREE.Color(...cBottom) }, ct: { value: new THREE.Color(...cTop) }, y0: { value: y0 }, y1: { value: y1 }, gain: { value: 1 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 cb, ct; uniform float y0, y1, gain; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){ float t = clamp((vW.y - y0)/(y1 - y0), 0.0, 1.0); vec3 c = mix(cb, ct, t*t*(3.0-2.0*t));
        ${extra || ''}
        gl_FragColor = vec4(c * gain, 1.0); }`,
  });
}

export function buildRoom({ forEnv = false } = {}) {
  const g = new THREE.Group();
  g.name = 'room';
  const R = ROOM;
  const W = R.x1 - R.x0, D = R.z1 - R.z0, H = R.y1 - R.y0;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, cy = (R.y0 + R.y1) / 2;
  const gains = [];

  // walls (inward facing planes). Deep teal back wall, warm plaster elsewhere: the warm/cool split of a
  // late-afternoon room.
  const wallBack = gradientMat([0.010, 0.020, 0.022], [0.026, 0.046, 0.050], R.y0, R.y1, `
      // faint plaster mottling
      float m = h(floor(vW.xy / 9.0)) * 0.5 + h(floor(vW.xy / 23.0 + 3.1)) * 0.5;
      c *= 0.93 + 0.14 * m;
`);
  const wallLeft = gradientMat([0.030, 0.024, 0.019], [0.060, 0.050, 0.042], R.y0, R.y1);
  const wallRight = gradientMat([0.018, 0.026, 0.027], [0.036, 0.050, 0.052], R.y0, R.y1);
  const wallFront = gradientMat([0.020, 0.018, 0.017], [0.040, 0.036, 0.034], R.y0, R.y1);
  const ceil = basic([0.020, 0.018, 0.016]);
  const floor = gradientMat([0.025, 0.016, 0.010], [0.025, 0.016, 0.010], 0, 1, `
      float plank = fract(vW.z / 18.0); float seam = smoothstep(0.0, 0.02, plank) * (1.0 - smoothstep(0.98, 1.0, plank));
      float n = h(vec2(floor(vW.z / 18.0), floor(vW.x / 120.0)));
      c *= (0.75 + 0.5 * n) * mix(0.4, 1.0, seam);
      // sunlight pool on the floor in front of the table
      vec2 q = (vW.xz - vec2(-40.0, 150.0)) / vec2(170.0, 70.0);
      c += vec3(0.20, 0.12, 0.06) * (1.0 - smoothstep(0.55, 1.0, length(q)));
`);
  for (const m of [wallBack, wallLeft, wallRight, wallFront, floor]) gains.push(m.uniforms.gain);

  const plane = (w, h, mat, pos, rotY = 0, rotX = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(...pos); m.rotation.set(rotX, rotY, 0, 'YXZ'); g.add(m); return m;
  };
  plane(W, H, wallBack, [cx, cy, R.z0], 0);
  plane(D, H, wallRight, [R.x1, cy, cz], -Math.PI / 2);
  plane(W, H, wallFront, [cx, cy, R.z1], Math.PI);
  plane(W, D, floor, [cx, R.y0, cz], 0, -Math.PI / 2);
  plane(W, D, ceil, [cx, R.y1, cz], 0, Math.PI / 2);

  // ── left wall with a tall window (the sun comes through it) ──
  const win = { z0: 20, z1: 380, y0: 20, y1: 280 };
  const lw = (z0, z1, y0, y1) => plane(z1 - z0, y1 - y0, wallLeft, [R.x0, (y0 + y1) / 2, (z0 + z1) / 2], Math.PI / 2);
  lw(R.z0, R.z1, R.y0, win.y0);
  lw(R.z0, R.z1, win.y1, R.y1);
  lw(R.z0, win.z0, win.y0, win.y1);
  lw(win.z1, R.z1, win.y0, win.y1);
  // window reveal (wall thickness), lit by the sky
  const revealMat = basic([0.10, 0.075, 0.055]);
  const rd = 24;
  box(g, rd, 2, win.z1 - win.z0, R.x0 - rd / 2, win.y0 - 1, (win.z0 + win.z1) / 2, revealMat);
  box(g, rd, 2, win.z1 - win.z0, R.x0 - rd / 2, win.y1 + 1, (win.z0 + win.z1) / 2, basic([0.03, 0.025, 0.02]));
  box(g, rd, win.y1 - win.y0, 2, R.x0 - rd / 2, (win.y0 + win.y1) / 2, win.z0 - 1, basic([0.05, 0.04, 0.03]));
  box(g, rd, win.y1 - win.y0, 2, R.x0 - rd / 2, (win.y0 + win.y1) / 2, win.z1 + 1, basic([0.14, 0.10, 0.07]));
  const skyX = R.x0 - 160;
  const sky = new THREE.ShaderMaterial({
    uniforms: { gain: { value: 1 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float gain; varying vec3 vW;
      void main(){
        float t = clamp((vW.y + 40.0) / 520.0, 0.0, 1.0);
        vec3 horizon = vec3(5.6, 3.4, 1.6), zenith = vec3(1.7, 2.1, 2.6);
        vec3 c = mix(horizon, zenith, pow(t, 0.7));
        // distant tree line / garden silhouette
        float tree = 30.0 + 22.0 * sin(vW.z * 0.021) + 11.0 * sin(vW.z * 0.067 + 1.3) + 6.0 * sin(vW.z * 0.19);
        c *= mix(0.16, 1.0, smoothstep(tree - 8.0, tree + 8.0, vW.y));
        gl_FragColor = vec4(c * gain, 1.0); }`,
  });
  gains.push(sky.uniforms.gain);
  plane(1600, 1100, sky, [skyX, 150, 200], Math.PI / 2);
  // sun disk + halo just in front of the sky (gives chrome and lacquer their hard highlight)
  const sunPos = SUN_DIR.clone().multiplyScalar(-1);
  const tHit = (skyX + 12) / sunPos.x; // where the sun ray from the table centre meets the sky plane
  const sunAt = sunPos.clone().multiplyScalar(tHit);
  const sunR = Math.tan(1.1 * Math.PI / 180) * sunAt.length() * 0.5 * 3.0;
  const sun = new THREE.Mesh(new THREE.CircleGeometry(sunR, 32), basic([1.0, 0.82, 0.6], 300));
  sun.position.copy(sunAt); sun.lookAt(0, 0, 0); g.add(sun);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(sunR * 6, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(vec3(6.0, 3.6, 1.6) * pow(max(0.0, 1.0 - r), 3.0), 1.0); }`,
  }));
  halo.position.copy(sunAt).addScaledVector(sunPos, -1); halo.lookAt(0, 0, 0); g.add(halo);
  // mullions + frame (dark painted wood), set in the reveal
  const frameMat = basic([0.016, 0.012, 0.009]);
  const nx = 4, ny = 3, fx = R.x0 - 8;
  for (let i = 0; i <= nx; i++) {
    const z = win.z0 + (i / nx) * (win.z1 - win.z0);
    box(g, 5, win.y1 - win.y0, i % nx === 0 ? 9 : 3.5, fx, (win.y0 + win.y1) / 2, z, frameMat);
  }
  for (let j = 0; j <= ny; j++) {
    const y = win.y0 + (j / ny) * (win.y1 - win.y0);
    box(g, 5, j % ny === 0 ? 9 : 3.5, win.z1 - win.z0, fx, y, (win.z0 + win.z1) / 2, frameMat);
  }
  // sill
  box(g, 34, 4, win.z1 - win.z0 + 30, R.x0 + 4, win.y0 - 3, (win.z0 + win.z1) / 2, basic([0.09, 0.065, 0.045]));
  // sheer curtain gathered beside the window (soft glowing fabric)
  const curtain = new THREE.ShaderMaterial({
    uniforms: { gain: { value: 1 } }, transparent: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float gain; varying vec3 vW; void main(){ float f = 0.7 + 0.3 * sin(vW.z * 0.45 + sin(vW.y * 0.02) * 2.0); gl_FragColor = vec4(vec3(1.3, 0.95, 0.62) * f * gain, 1.0); }`,
  });
  gains.push(curtain.uniforms.gain);
  plane(46, 290, curtain, [R.x0 + 10, 140, win.z0 - 26], Math.PI / 2);

  // ── back wall wainscoting (panels + chair rail) ──
  const wainMat = gradientMat([0.008, 0.016, 0.018], [0.016, 0.030, 0.033], R.y0, 40);
  gains.push(wainMat.uniforms.gain);
  box(g, W, 116, 1.5, cx, R.y0 + 58, R.z0 + 0.8, wainMat);
  const railMat = basic([0.022, 0.040, 0.044]);
  box(g, W, 4, 3, cx, 41, R.z0 + 1.5, railMat);
  box(g, W, 10, 2, cx, R.y0 + 5, R.z0 + 1, basic([0.012, 0.022, 0.024]));
  const panelMat = basic([0.011, 0.021, 0.023]);
  for (let x = R.x0 + 30; x < R.x1 - 60; x += 70) box(g, 58, 84, 0.8, x + 29, R.y0 + 60, R.z0 + 1.9, panelMat);

  // ── back wall: bookshelf, picture frame, fairy lights ──
  const lights = [];
  const shelfMat = basic([0.03, 0.02, 0.014]);
  const sx0 = 40, sx1 = 260;
  for (let k = 0; k < 5; k++) box(g, sx1 - sx0, 3, 34, (sx0 + sx1) / 2, -40 + k * 52, R.z0 + 17, shelfMat);
  box(g, 4, 260, 34, sx0, 60, R.z0 + 17, shelfMat); box(g, 4, 260, 34, sx1, 60, R.z0 + 17, shelfMat);
  const bookCols = [[0.10, 0.035, 0.022], [0.025, 0.045, 0.07], [0.07, 0.065, 0.04], [0.11, 0.075, 0.035], [0.05, 0.03, 0.045], [0.09, 0.085, 0.075], [0.03, 0.055, 0.04]];
  // books: one merged, vertex-coloured mesh. Spines get a vertical falloff (shelf above occludes the
  // light), a couple of gilt title bands, and the faces are shaded as if lit from the window side.
  const bookGeos = [];
  for (let k = 0; k < 4; k++) {
    let x = sx0 + 4;
    const y0 = -38.5 + k * 52;
    while (x < sx1 - 12) {
      const bw = 2.5 + rand() * 4, bh = 26 + rand() * 18, bd = 19 + rand() * 4;
      if (rand() < 0.12) { x += 10 + rand() * 20; continue; }
      const c = bookCols[Math.floor(rand() * bookCols.length)];
      const bright = 0.7 + rand() * 0.5;
      const bandA = 0.72 + rand() * 0.12, bandB = bandA - 0.1 - rand() * 0.05, gilt = rand() < 0.6;
      const geo = new THREE.BoxGeometry(bw, bh, bd, 1, 14, 1);
      const pos = geo.attributes.position, nrm = geo.attributes.normal;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const v = Math.min(1, Math.max(0, pos.getY(i) / bh + 0.5));
        let kk = bright * (0.45 + 0.55 * Math.pow(v, 0.8));
        const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
        if (nx < -0.5) kk *= 1.25; else if (nx > 0.5) kk *= 0.55; else if (ny > 0.5) kk *= 1.4; else if (ny < -0.5) kk *= 0.3;
        let r = c[0] * kk, gg = c[1] * kk, b = c[2] * kk;
        if (gilt && nz > 0.5 && (Math.abs(v - bandA) < 0.04 || Math.abs(v - bandB) < 0.03)) { r = 0.16 * bright; gg = 0.11 * bright; b = 0.045 * bright; }
        col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const lean = rand() < 0.08 ? (rand() - 0.5) * 0.25 : 0;
      geo.rotateZ(lean);
      geo.translate(x + bw / 2, y0 + bh / 2, R.z0 + 34 - bd / 2 - rand() * 2);
      bookGeos.push(geo);
      x += bw + 0.3;
    }
  }
  const booksMesh = new THREE.Mesh(mergeGeometries(bookGeos), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  g.add(booksMesh);
  // picture frame with a faint warm painting
  box(g, 110, 80, 4, -130, 150, R.z0 + 2, basic([0.03, 0.02, 0.012]));
  box(g, 96, 66, 1, -130, 150, R.z0 + 4.5, basic([0.09, 0.07, 0.045]));
  // fairy lights: a sagging string across the back wall and down the right corner
  const lightCol = [1.0, 0.62, 0.28];
  for (let i = 0; i < 46; i++) {
    const u = i / 45;
    const x = -300 + u * 680;
    const y = 205 - 38 * Math.sin(u * Math.PI * 3) ** 2 - 10 * u;
    const p = new THREE.Vector3(x, y, R.z0 + 6);
    lights.push({ pos: p, color: lightCol, k: 0.8 + 0.4 * rand() });
  }
  for (let i = 0; i < 18; i++) {
    const u = i / 17;
    lights.push({ pos: new THREE.Vector3(R.x1 - 8, 230 - u * 200, R.z0 + 40 + 60 * Math.sin(u * 5)), color: lightCol, k: 0.8 + 0.4 * rand() });
  }
  const bulbGeo = new THREE.SphereGeometry(1.4, 10, 8);
  for (const L of lights) {
    const m = new THREE.Mesh(bulbGeo, basic(L.color, 60 * L.k));
    m.position.copy(L.pos); g.add(m);
  }
  // wire
  // floor lamp in the far right-back corner
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(22, 32, 36, 32, 1, true), basic([1.6, 1.0, 0.5]));
  shade.position.set(400, 110, -260); g.add(shade);
  const shadeIn = new THREE.Mesh(new THREE.CircleGeometry(31, 32), basic([4.0, 2.6, 1.3]));
  shadeIn.rotation.x = Math.PI / 2; shadeIn.position.set(400, 92.5, -260); g.add(shadeIn);
  box(g, 2, 190, 2, 400, 0, -260, basic([0.02, 0.018, 0.015]));
  // lamp glow on the wall behind it
  const glow = new THREE.Mesh(new THREE.CircleGeometry(150, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.5, 0.3, 0.14) * pow(max(0.0, 1.0 - r), 2.0), 1.0); }`,
  }));
  glow.position.set(400, 130, R.z0 + 1); g.add(glow);
  // plant silhouette near the window (big leaves)
  const leafMat = basic([0.008, 0.012, 0.006]);
  for (let i = 0; i < 26; i++) {
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(14, 12), leafMat);
    const a = rand() * Math.PI * 2, r = 20 + rand() * 40;
    leaf.position.set(-290 + Math.cos(a) * 12, 40 + rand() * 120, 215 + Math.sin(a) * r * 0.6);
    leaf.scale.set(0.5 + rand() * 0.3, 1.4 + rand() * 0.6, 1);
    leaf.rotation.set(rand() * 0.6, Math.PI / 2 + (rand() - 0.5) * 1.2, (rand() - 0.5) * 2.4);
    g.add(leaf);
  }
  box(g, 40, 50, 40, -290, -50, 215, basic([0.05, 0.03, 0.02]));

  return { group: g, lights, gains, sunAt, win };
}

// PMREM environment from the room as seen from above the table
export function makeEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = buildRoom({ forEnv: true });
  scene.add(room.group);
  // proxy of the sunlit table top so reflections below the horizon look like wood, not floor
  const top = new THREE.Mesh(new THREE.BoxGeometry(350, 5, 200), new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW; void main(){ float g = 0.8 + 0.2 * sin(vW.z * 0.9 + sin(vW.x * 0.05) * 3.0);
      gl_FragColor = vec4(vec3(0.34, 0.19, 0.09) * g, 1.0); }`,
  }));
  top.position.y = -2.5; scene.add(top);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(420, 220), new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; void main(){ vec2 d = (vUv - 0.5) * 2.0; float f = (1.0 - smoothstep(0.3, 1.0, abs(d.x))) * (1.0 - smoothstep(0.2, 1.0, abs(d.y)));
      gl_FragColor = vec4(vec3(0.50, 0.42, 0.34) * (0.25 + 0.75 * f), 1.0); }`,
  }));
  card.position.set(0, 120, 270); card.lookAt(0, 40, 0); scene.add(card);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.0, 1, 3000, { position: new THREE.Vector3(0, 40, 0), size: 512 });
  pmrem.dispose();
  return rt.texture;
}
