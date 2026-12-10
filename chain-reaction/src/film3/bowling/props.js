// Props of the bowling alley: the pins, the red reactive-resin ball with its finger holes, the broken ball return
// (a streamlined hood and a chrome track with a bent end), seats, monitors, signs.
import * as THREE from 'three';
import { lin, latheGeo, smoothProfile } from '../../film2/surface/props.js';
import { NOISE_GLSL } from '../../film2/glsl.js';
import * as B from './layout.js';

const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// ── a pin: glossy white coating, two red neck stripes, a little crown emblem, scuffs on the belly ──
export function pinGeometry() {
  return latheGeo(smoothProfile(B.PIN_PROFILE.map(([r, h]) => [Math.max(r, 0.0005), h]), 120), 48);
}
export function pinMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.08 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vPP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPP = position;');
    s.fragmentShader = 'varying vec3 vPP;\n' + NOISE_GLSL + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #include <map_fragment>
      {
        float h = vPP.y / 0.0254;                       // height in inches
        float a = atan(vPP.z, vPP.x);
        vec3 white = vec3(0.86, 0.85, 0.82);
        vec3 red = vec3(0.62, 0.02, 0.02);
        float stripe = smoothstep(8.78, 8.84, h) * (1.0 - smoothstep(9.24, 9.30, h)) + smoothstep(9.66, 9.72, h) * (1.0 - smoothstep(10.12, 10.18, h));
        // the crown emblem on the front of the belly
        vec2 e = vec2((a - 1.5708) * 2.383, h - 6.1);
        float crown = smoothstep(0.55, 0.5, length(e * vec2(1.0, 1.3))) * (1.0 - smoothstep(0.32, 0.27, length(e * vec2(1.0, 1.3))));
        crown += smoothstep(0.16, 0.12, length(e - vec2(0.0, 0.02)));
        vec3 c = mix(white, red, clamp(stripe + crown, 0.0, 1.0));
        // scuffs: grey smudges where balls strike, the base worn
        float sc = fbm3(vPP * vec3(60.0, 18.0, 60.0), 4);
        c *= 1.0 - 0.18 * smoothstep(0.62, 0.8, sc) * smoothstep(2.0, 4.0, h) * (1.0 - smoothstep(6.5, 8.0, h));
        c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.5, h));
        diffuseColor.rgb = c;
      }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.2 + 0.25 * smoothstep(0.6, 0.8, fbm3(vPP * vec3(60.0, 18.0, 60.0), 3));');
  };
  m.customProgramCacheKey = () => 'pin3';
  return m;
}

// ── the red ball: pearl reactive resin (deep red with crimson and burgundy swirls, fine flake), three finger holes ──
export function ballMesh() {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.03, sheen: 0.0 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vBP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = normalize(position);');
    s.fragmentShader = 'varying vec3 vBP;\n' + NOISE_GLSL + /* glsl */`
      // the finger holes: (axis, radius in radians of arc)
      float holeMask(vec3 n, vec3 ax, float r) { float d = acos(clamp(dot(n, normalize(ax)), -1.0, 1.0)); return d / r; }
    ` + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #include <map_fragment>
      {
        vec3 p = vBP;
        // reactive pearl: domain-warped marble — flowing crimson veins through a deep red, burgundy clouds, a fine flake
        vec3 q = p * 1.25;
        vec3 wv = vec3(fbm3(q + vec3(1.7, 0.0, 0.0), 4), fbm3(q + vec3(0.0, 9.2, 0.0), 4), fbm3(q + vec3(0.0, 0.0, 4.4), 4));
        float m = fbm3(q * 1.7 + wv * 2.6, 5);
        float veins = 0.5 + 0.5 * sin(m * 15.0 + p.y * 2.5);
        vec3 deep = vec3(0.20, 0.004, 0.006), crim = vec3(0.60, 0.025, 0.025), hi = vec3(0.90, 0.16, 0.10), burg = vec3(0.045, 0.0, 0.006);
        vec3 c = mix(deep, crim, smoothstep(0.30, 0.70, veins));
        c = mix(c, hi, smoothstep(0.88, 0.99, veins) * 0.55);
        c = mix(c, burg, smoothstep(0.58, 0.74, fbm3(q * 2.3 + wv * 1.5 + 3.0, 4)) * 0.65);
        float fl = step(0.993, h13(floor(p * 760.0)));
        c += vec3(0.45, 0.14, 0.07) * fl * 0.3;
        // holes: thumb and two fingers
        float hT = holeMask(p, vec3(0.0, 0.62, 0.79), 0.115), hA = holeMask(p, vec3(-0.17, 0.97, -0.14), 0.098), hB = holeMask(p, vec3(0.17, 0.97, -0.14), 0.098);
        float hm = min(hT, min(hA, hB));
        float inside = 1.0 - smoothstep(0.92, 1.0, hm);
        float bevel = smoothstep(0.82, 0.98, hm) * (1.0 - smoothstep(1.0, 1.12, hm));
        c = mix(c, vec3(0.004, 0.0, 0.0), inside);
        c += vec3(0.35, 0.05, 0.03) * bevel * 0.5;
        diffuseColor.rgb = c;
      }`).replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n');
  };
  mat.customProgramCacheKey = () => 'bowlball3';
  const m = sh(new THREE.Mesh(new THREE.SphereGeometry(B.BALL_R, 96, 64), mat));
  return m;
}

// ── the ball return: a streamlined two-tone hood with a dark mouth, and the chrome track with its bent end ──
export function ballReturn({ broken = true } = {}) {
  const g = new THREE.Group();
  const R = B.RETURN;
  const red = new THREE.MeshPhysicalMaterial({ color: lin(0.62, 0.04, 0.035), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
  const cream = new THREE.MeshPhysicalMaterial({ color: lin(0.88, 0.85, 0.76), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12 });
  const chrome = new THREE.MeshStandardMaterial({ color: lin(0.95, 0.95, 0.97), metalness: 1, roughness: 0.12 });
  const dark = new THREE.MeshStandardMaterial({ color: lin(0.01, 0.01, 0.012), roughness: 0.9 });
  // the hood: a long streamlined dome (see layout.hoodMap), red over a cream skirt with a chrome band; the mouth is
  // a real hole in its nose (cut in the shader), a black tunnel behind it
  const W = R.hoodW, L = R.hoodZ1 - R.hoodZ0, zc = (R.hoodZ0 + R.hoodZ1) / 2;
  const hg = new THREE.SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2);
  { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { const q = B.hoodMap(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, q[0], q[1], q[2] - zc); } hg.computeVertexNormals(); }
  const hoodMat = red.clone();
  const MU = { uMouth: { value: new THREE.Vector3(0, R.exitY, R.mouthZ - zc) }, uMouthN: { value: new THREE.Vector3(...R.mouth.n) }, uMouthR: { value: R.mouthR } };
  hoodMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, MU);
    s.vertexShader = 'varying vec3 vHP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHP = position;');
    s.fragmentShader = 'uniform vec3 uMouth, uMouthN; uniform float uMouthR; varying vec3 vHP;\n' + s.fragmentShader.replace('void main() {', `void main() {
      { vec3 d = vHP - uMouth; vec3 ax = vec3(0.0, 0.0, -1.0); float along = dot(d, ax); vec3 rad = d - ax * along;
        if (vHP.z < 0.0 && length(rad) < uMouthR) discard; }`);
  };
  hoodMat.customProgramCacheKey = () => 'ret-hood';
  hoodMat.side = THREE.DoubleSide;
  const hood = sh(new THREE.Mesh(hg, hoodMat)); hood.position.set(R.x, 0, zc); g.add(hood);
  const skirt = sh(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, R.skirt, 96), cream));
  { const p = skirt.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const q = B.hoodMap(x, 0, z); p.setX(i, q[0] * 1.015); p.setZ(i, (q[2] - zc) * 1.015); } skirt.geometry.computeVertexNormals(); }
  skirt.position.set(R.x, R.skirt / 2, zc); g.add(skirt);
  { const pts = []; for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2; const q = B.hoodMap(Math.cos(a), 0, Math.sin(a)); pts.push(new THREE.Vector3(q[0] * 1.03, R.skirt + 0.004, q[2] - zc)); }
    const band = sh(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 240, 0.011, 10, true), chrome)); band.position.set(R.x, 0, zc); g.add(band); }
  // the mouth's chrome lip, square to the nose's slope; the tunnel; the rails' straight start inside it
  const nq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(...R.mouth.n));
  const lip = sh(new THREE.Mesh(new THREE.TorusGeometry(R.mouthR + 0.006, 0.013, 14, 72), chrome));
  lip.position.set(R.x, R.exitY, R.mouthZ - 0.004); lip.quaternion.copy(nq); g.add(lip);
  const tunMat = dark.clone(); tunMat.side = THREE.BackSide;
  const tun = new THREE.Mesh(new THREE.CylinderGeometry(R.mouthR, R.mouthR, 0.55, 40, 1, true), tunMat); tun.rotation.x = Math.PI / 2; tun.position.set(R.x, R.exitY, R.mouthZ + 0.26); g.add(tun);
  const plug = new THREE.Mesh(new THREE.CircleGeometry(R.mouthR, 40), dark); plug.position.set(R.x, R.exitY, R.mouthZ + 0.53); plug.rotation.y = Math.PI; g.add(plug);
  for (const s of [-1, 1]) { const rail = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, R.mouthZ + 0.5 - R.p0[2], 12), chrome)); rail.rotation.x = Math.PI / 2; rail.position.set(R.x + s * R.railGap / 2, R.p0[1], (R.mouthZ + 0.5 + R.p0[2]) / 2); g.add(rail); }
  if (!broken) {
    // a short straight rack in front of the hood, a ball resting at its end
    for (const s of [-1, 1]) { const rail = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.9, 12), chrome)); rail.rotation.x = Math.PI / 2; rail.position.set(R.x + s * R.railGap / 2, 0.42, R.p0[2] - 0.45); g.add(rail); }
    for (const z of [R.p0[2] - 0.1, R.p0[2] - 0.8]) { const leg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 12), chrome)); leg.position.set(R.x, 0.21, z); g.add(leg); }
    const resting = ballMesh();
    resting.position.set(R.x, 0.42 + B.RIDE, R.p0[2] - 0.82); resting.rotation.set(0.4, 1.2, 0.2); g.add(resting);
    return { group: g, hood };
  }
  // the track: two chrome rails along the Bézier, the last 25 cm bent upwards (broken), on chrome legs
  const n = 90, rails = [-1, 1].map(() => []);
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = B.trackAt(t), tg = B.trackTan(t), side = [-tg[2], 0, tg[0]];
    const sl = Math.hypot(side[0], side[2]) || 1;
    // the broken end: the rails curl up in the last stretch
    const curl = B.curlAt(t);
    for (const [k, s] of [[0, -1], [1, 1]]) rails[k].push(new THREE.Vector3(p[0] + side[0] / sl * s * R.railGap / 2, p[1] + B.CURL.rise * curl + (s > 0 ? B.CURL.twist * curl : 0), p[2] + side[2] / sl * s * R.railGap / 2));
  }
  for (const pts of rails) { const c = new THREE.CatmullRomCurve3(pts); g.add(sh(new THREE.Mesh(new THREE.TubeGeometry(c, 240, 0.011, 12, false), chrome))); }
  for (const t of [0.04, 0.3, 0.55, 0.8]) {
    const p = B.trackAt(t);
    const leg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, p[1], 12), chrome)); leg.position.set(p[0], p[1] / 2, p[2]); g.add(leg);
    const foot = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.012, 24), chrome)); foot.position.set(p[0], 0.006, p[2]); g.add(foot);
    const bar = sh(new THREE.Mesh(new THREE.BoxGeometry(R.railGap + 0.03, 0.012, 0.02), chrome)); bar.position.set(p[0], p[1] - 0.01, p[2]); bar.rotation.y = Math.atan2(B.trackTan(t)[0], B.trackTan(t)[2]); g.add(bar);
  }
  // the OUT OF ORDER card taped on the hood's nose, above the mouth (bent to the hood's curve)
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d');
  x.fillStyle = '#f3efe2'; x.fillRect(0, 0, 512, 256);
  x.fillStyle = 'rgba(40,60,160,0.16)'; for (let i = 0; i < 9; i++) x.fillRect(0, 24 + i * 26, 512, 2);
  x.fillStyle = 'rgba(200,40,40,0.25)'; x.fillRect(58, 0, 2, 256);
  x.fillStyle = '#c0160f'; x.font = 'italic bold 84px "DejaVu Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.save(); x.translate(250, 88); x.rotate(-0.05); x.fillText('OUT OF', 0, 0); x.restore();
  x.save(); x.translate(262, 180); x.rotate(0.03); x.fillText('ORDER!', 0, 0); x.restore();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const fr = B.hoodFront(0.73), nn = new THREE.Vector3(...fr.n);
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(nn, -nn.y).normalize(), right = new THREE.Vector3().crossVectors(up, nn).normalize();
  const c0 = new THREE.Vector3(R.x, 0.73, fr.z);
  g.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  const onHood = (geo, lift) => { const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) { const p = c0.clone().addScaledVector(right, pa.getX(i)).addScaledVector(up, pa.getY(i));
      rc.set(p.clone().addScaledVector(nn, 0.2), nn.clone().negate()); const hit = rc.intersectObject(hood, false)[0];
      const q = hit ? hit.point.addScaledVector(nn, lift) : p; pa.setXYZ(i, q.x, q.y, q.z); }
    geo.computeVertexNormals(); return geo; };
  const card = sh(new THREE.Mesh(onHood(new THREE.PlaneGeometry(0.22, 0.11, 16, 8), 0.0025), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })));
  card.rotation.z = 0; g.add(card);
  const tapeM = new THREE.MeshStandardMaterial({ color: lin(0.85, 0.82, 0.70), roughness: 0.45, transparent: true, opacity: 0.7 });
  for (const s of [-1, 1]) { const tg = new THREE.PlaneGeometry(0.06, 0.022, 6, 2); tg.rotateZ(s * 0.6); tg.translate(s * 0.105, 0.05, 0); g.add(new THREE.Mesh(onHood(tg, 0.0035), tapeM)); }
  // hazard tape on the bent end
  const hz = document.createElement('canvas'); hz.width = 256; hz.height = 32; const hx = hz.getContext('2d');
  for (let i = -2; i < 20; i++) { hx.fillStyle = i % 2 ? '#111' : '#e8c21c'; hx.beginPath(); hx.moveTo(i * 16, 32); hx.lineTo(i * 16 + 16, 32); hx.lineTo(i * 16 + 32, 0); hx.lineTo(i * 16 + 16, 0); hx.fill(); }
  const ht = new THREE.CanvasTexture(hz); ht.colorSpace = THREE.SRGBColorSpace; ht.wrapS = THREE.RepeatWrapping;
  { const p = B.trackAt(0.9), tg = B.trackTan(0.9); const tape = sh(new THREE.Mesh(new THREE.BoxGeometry(R.railGap + 0.05, 0.004, 0.06), new THREE.MeshStandardMaterial({ map: ht, roughness: 0.6 }))); tape.position.set(p[0], p[1] - 0.012, p[2]); tape.rotation.y = Math.atan2(tg[0], tg[2]); g.add(tape); }
  return { group: g, hood };
}
