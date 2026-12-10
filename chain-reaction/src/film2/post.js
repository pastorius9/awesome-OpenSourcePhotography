// Film 2 post-processing (REVERSED-Z depth: 1 at the near plane, 0 at the far plane / sky).
// SSAO (radius relative to depth, so it works from millimetres to kilometres), volumetric sun shafts,
// aerial perspective (exponential height fog lit by the sky and the sun), volumetric cloud compositing,
// physically based depth of field (scatter-as-gather bokeh), bloom, AgX, grade, vignette, CA, grain, titles.
import * as THREE from 'three';
import { WIN_GLSL } from '../film3/diner/sunmask.js';

const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COMMON = /* glsl */`
  uniform float cNear, cFar;
  float linDepth(float d){ return (cNear * cFar) / (d * (cFar - cNear) + cNear); }
  float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;
// aerial perspective: exponential height fog between the camera and the surface, in-scattered colour taken from
// the sky in the same direction plus a forward (Mie) glow around the sun. Sky pixels (depth 0) keep their colour.
const FOG = /* glsl */`
  uniform float fogOn, fogD0, fogH, fogY0, fogMie, fogMax;
  uniform vec3 fogSun, fogSunDir, camPosF;
  uniform mat4 projInvF, viewInvF;
  uniform sampler2D tSky;
  vec3 skyDirColor(vec3 dir){
    dir.y = max(dir.y, 0.012); dir = normalize(dir);
    vec2 uv = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) / 3.1415927 + 0.5);
    return texture2D(tSky, uv).rgb;
  }
  vec3 applyFog(vec3 c, vec2 uv, float d){
    if (fogOn < 0.5 || d <= 0.0) return c;
    vec4 p = projInvF * vec4(uv * 2.0 - 1.0, d, 1.0); p /= p.w;
    vec3 wp = (viewInvF * vec4(p.xyz, 1.0)).xyz;
    vec3 ray = wp - camPosF; float L = length(ray); vec3 dir = ray / max(L, 1e-12);
    float k = L * dir.y / fogH;
    float f = abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0 - 0.5 * k;
    float tau = fogD0 * exp(-(camPosF.y - fogY0) / fogH) * L * f;
    float T = max(exp(-tau), 1.0 - fogMax);
    float cosT = dot(dir, -fogSunDir);
    float g = 0.76; float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosT, 1.5) * 0.0796;
    vec3 ins = skyDirColor(dir) + fogSun * ph * fogMie;
    return c * T + ins * (1.0 - T);
  }
`;

// objects with userData.overlay (thin, see-through: the dandelion's pappus) live on this layer only: they are drawn
// after the depth of field, over the blurred scene, with their own defocus (see _renderOverlay)
export const OVL_LAYER = 5;

function rt(w, h, { type = THREE.HalfFloatType, samples = 0, depth = false, filter = THREE.LinearFilter } = {}) {
  const r = new THREE.WebGLRenderTarget(w, h, { type, samples, depthBuffer: depth, minFilter: filter, magFilter: filter, colorSpace: THREE.NoColorSpace });
  r.texture.generateMipmaps = false;
  return r;
}

export class Post {
  // opts.lite: no shutter accumulation or motion-vector buffers (single-sample rendering only, e.g. real time)
  constructor(renderer, W, H, msaa = 4, opts = {}) {
    this.r = renderer; this.W = W; this.H = H;
    const full = !opts.lite;
    const hw = Math.ceil(W / 2), hh = Math.ceil(H / 2), qw = Math.ceil(W / 4), qh = Math.ceil(H / 4);
    this.scene = rt(W, H, { samples: msaa, depth: true });
    this.scene.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    this.scene.depthTexture.format = THREE.DepthFormat;
    this.ao = [rt(hw, hh), rt(hw, hh)];
    this.vol = [rt(qw, qh), rt(qw, qh)];
    this.dofSrc = rt(hw, hh);
    this.dof = rt(hw, hh);
    this.dof2 = rt(hw, hh);
    // the near field (in front of the focus): premultiplied colour and coverage, composited over everything behind
    this.dofN = rt(hw, hh);
    this.dofN2 = rt(hw, hh);
    this.hdr = rt(W, H);
    this.accum = full ? rt(W, H) : null;
    // motion vectors (px over the shutter) and their 16 px tile maxima, for the shutter-gap filter
    this.vel = full ? rt(W, H, { depth: true, filter: THREE.NearestFilter }) : null;
    this.TILE = 16;
    const tw = Math.ceil(W / this.TILE), th = Math.ceil(H / this.TILE);
    this.tile = full ? [rt(tw, th, { filter: THREE.NearestFilter }), rt(tw, th)] : [];
    this.gap = full ? rt(W, H) : null;
    this.bloom = [];
    let bw = hw, bh = hh;
    for (let i = 0; i < 6; i++) { this.bloom.push(rt(bw, bh)); bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2)); }
    this.bloomUp = this.bloom.map(b => rt(b.width, b.height));
    this.out = rt(W, H, { type: THREE.UnsignedByteType });
    this.cloud = rt(hw, hh);
    this.cloudMat = null;   // a ShaderMaterial (see clouds.js) drawn into this.cloud when params.clouds is set
    this.msaa = msaa;
    this.ovl = null;        // overlay targets, made on first use
    const bs = new THREE.DataTexture(new Float32Array([0, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); bs.needsUpdate = true;
    this._blankSky = bs;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad.frustumCulled = false;
    this.qscene = new THREE.Scene(); this.qscene.add(this.quad);
    this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.params = {
      exposure: 1.0, aoStrength: 0.85, aoRadius: 0.035, aoMaxR: 1e9, fogDensity: 0.0, fogColor: new THREE.Color(1, 0.8, 0.6),
      // aerial perspective: ground density (per unit), scale height, ground level (world y), Mie glow, sky texture
      fog: { on: false, d0: 0, H: 1000, y0: 0, mie: 0, max: 1, sun: new THREE.Color(1, 1, 1), sunDir: new THREE.Vector3(0, -1, 0), sky: null },
      clouds: false,
      focus: 50, fstop: 2.8, focal: 5.0, sensor: 2.4, maxCoc: 22, bloom: 0.045, bloomTint: new THREE.Color(1.0, 0.92, 0.85),
      vignette: 0.32, grain: 0.035, ca: 0.00025, frame: 0, fade: 1.0, grade: 1.0, warm: 0.0, title: null, titleAlpha: 0,
      lift: new THREE.Vector3(0.006, 0.004, 0.0), gamma: new THREE.Vector3(1.0, 1.0, 1.0), gain: new THREE.Vector3(1.0, 1.0, 1.0), saturation: 1.05, contrast: 1.08,
    };
    this._mk();
    const prev = renderer.getRenderTarget();
    renderer.setClearColor(0x000000, 0);
    this.targets = [this.scene, ...this.ao, ...this.vol, this.dofSrc, this.dof, this.dof2, this.dofN, this.dofN2, this.hdr, this.accum, this.vel, ...this.tile, this.gap, ...this.bloom, ...this.bloomUp, this.out, this.cloud].filter(Boolean);
    for (const t of this.targets) { renderer.setRenderTarget(t); renderer.clear(); }
    renderer.setRenderTarget(prev);
  }

  // uniforms of the FOG snippet (shared values are copied in render())
  _fogU() {
    const U = (v) => ({ value: v });
    return { fogOn: U(0), fogD0: U(0), fogH: U(1000), fogY0: U(0), fogMie: U(0), fogMax: U(1), fogSun: U(new THREE.Color()), fogSunDir: U(new THREE.Vector3(0, -1, 0)), camPosF: U(new THREE.Vector3()), projInvF: U(new THREE.Matrix4()), viewInvF: U(new THREE.Matrix4()), tSky: U(this._blankSky) };
  }

  _mat(frag, uniforms) {
    return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  }

  _mk() {
    const U = (v) => ({ value: v });
    const cam = { cNear: U(1), cFar: U(1000) };
    // ── shutter accumulation (motion blur): adds w × scene colour into the accumulation target ──
    this.mAccum = this._mat(/* glsl */`
      uniform sampler2D tSrc; uniform float w; varying vec2 vUv;
      void main(){ vec3 c = min(texture2D(tSrc, vUv).rgb, vec3(4000.0)); if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0); gl_FragColor = vec4(c * w, 1.0); }`, { tSrc: U(null), w: U(1) });
    this.mAccum.blending = THREE.CustomBlending;
    this.mAccum.blendEquation = THREE.AddEquation; this.mAccum.blendSrc = THREE.OneFactor; this.mAccum.blendDst = THREE.OneFactor;
    this.camU = cam;
    // the same for a premultiplied RGBA layer (the overlay)
    this.mAccum4 = this._mat(/* glsl */`
      uniform sampler2D tSrc; uniform float w; varying vec2 vUv;
      void main(){ vec4 c = min(texture2D(tSrc, vUv), vec4(4000.0)); if (!(c.r == c.r && c.g == c.g && c.b == c.b && c.a == c.a)) c = vec4(0.0); gl_FragColor = c * w; }`, { tSrc: U(null), w: U(1) });
    this.mAccum4.blending = THREE.CustomBlending;
    this.mAccum4.blendEquation = THREE.AddEquation; this.mAccum4.blendSrc = THREE.OneFactor; this.mAccum4.blendDst = THREE.OneFactor;
    // ── overlay: a full-screen triangle drawn first in the overlay pass, writing the scene's depth (so what is
    // in front of the overlay objects hides them) and no colour ──
    this.ovlDepth = new THREE.Mesh(this.quad.geometry, new THREE.ShaderMaterial({
      vertexShader: /* glsl */`void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`uniform sampler2D tDepth; void main(){ gl_FragDepth = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r; }`,
      uniforms: { tDepth: U(null) }, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, colorWrite: false }));
    this.ovlDepth.frustumCulled = false; this.ovlDepth.renderOrder = -1e9; this.ovlDepth.layers.set(OVL_LAYER);
    // its defocus: each pixel of the (premultiplied) layer spreads over its own circle of confusion — a uniform disc,
    // normalised over the pixel grid (nLut) so that a sharp pixel stays exactly itself. tOvZ: (sum of a/z, sum of a).
    const NL = [];
    for (let k = 0; k <= 48; k++) {
      const c = k / 8; let n = 0;
      for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const r = Math.hypot(x, y); if (r <= 6.5) n += Math.min(1, Math.max(0, c - r + 0.5)); }
      NL.push(n);
    }
    this.mOvlGather = this._mat(/* glsl */`
      uniform sampler2D tOv, tOvZ; uniform float focus, fstop, focal, sensor, resY; uniform float nLut[49]; uniform vec2 res;
      // |CoC| radius in full-res pixels from 1/z
      float cocInv(float iz){ float A = focal / fstop; return abs(A * focal * (1.0 - focus * iz) / (focus - focal)) / sensor * resY * 0.5; }
      float nOf(float c){ float x = c * 8.0; int i = int(min(floor(x), 47.0)); return mix(nLut[i], nLut[i + 1], x - float(i)); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy), mx = ivec2(res) - 1;
        vec4 acc = vec4(0.0);
        for (int dy = -6; dy <= 6; dy++) for (int dx = -6; dx <= 6; dx++) {
          float r = length(vec2(float(dx), float(dy)));
          if (r > 6.5) continue;
          ivec2 q = clamp(p + ivec2(dx, dy), ivec2(0), mx);
          vec4 P = texelFetch(tOv, q, 0);
          if (P.a < 1e-5) continue;
          vec2 Z = texelFetch(tOvZ, q, 0).rg;
          float c = min(cocInv(Z.r / max(Z.g, 1e-9)), 6.0);
          float w = clamp(c - r + 0.5, 0.0, 1.0);
          if (w > 0.0) acc += P * (w / nOf(c));
        }
        gl_FragColor = acc;
      }`, { tOv: U(null), tOvZ: U(null), focus: U(1), fstop: U(8), focal: U(0.05), sensor: U(0.024), resY: U(1080), nLut: U(NL), res: U(new THREE.Vector2()) });
    // ── motion vectors: every mesh drawn at the centre pose; its clip positions at shutter open (A) and close (B)
    // come from matrices captured by the caller (object.userData._velA/_velB, instanced meshes: instA/instB)
    this.mVel = new THREE.ShaderMaterial({
      vertexShader: /* glsl */`
        uniform mat4 mA, mB, pvA, pvB;
        #ifdef USE_INSTANCING
        attribute mat4 instA; attribute mat4 instB;
        #endif
        varying vec4 vA, vB;
        void main(){
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
          vec4 wA = mA * (instA * p), wB = mB * (instB * p), wC = modelMatrix * (instanceMatrix * p);
          #else
          vec4 wA = mA * p, wB = mB * p, wC = modelMatrix * p;
          #endif
          vA = pvA * wA; vB = pvB * wB;
          gl_Position = projectionMatrix * (viewMatrix * wC);
        }`,
      fragmentShader: /* glsl */`
        uniform vec2 res; varying vec4 vA, vB;
        void main(){
          vec2 v = vec2(0.0);
          if (vA.w > 0.05 && vB.w > 0.05) v = (vB.xy / vB.w - vA.xy / vA.w) * 0.5 * res;
          float l = length(v); if (!(l < 600.0)) v = l > 600.0 ? v * (600.0 / l) : vec2(0.0);
          gl_FragColor = vec4(v, 0.0, 1.0);
        }`,
      uniforms: { mA: U(new THREE.Matrix4()), mB: U(new THREE.Matrix4()), pvA: U(new THREE.Matrix4()), pvB: U(new THREE.Matrix4()), res: U(new THREE.Vector2()) },
      side: THREE.DoubleSide,
    });
    this.mVel.onBeforeRender = (r, s, c, g, obj) => {
      const u = this.mVel.uniforms;
      u.mA.value.copy(obj.userData._velA || obj.matrixWorld); u.mB.value.copy(obj.userData._velB || obj.matrixWorld);
      this.mVel.uniformsNeedUpdate = true;
    };
    // largest motion vector per 16×16 tile, then over each tile's 3×3 neighbourhood
    this.mTileMax = this._mat(/* glsl */`
      uniform sampler2D tVel; uniform vec2 res;
      void main(){
        vec2 base = floor(gl_FragCoord.xy) * 16.0;
        vec2 best = vec2(0.0); float bl = 0.0;
        for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
          vec2 v = texture2D(tVel, (base + vec2(float(x), float(y)) * 2.0 + 1.0) / res).xy;
          float l = dot(v, v); if (l > bl) { bl = l; best = v; }
        }
        gl_FragColor = vec4(best, 0.0, 1.0);
      }`, { tVel: U(null), res: U(new THREE.Vector2()) });
    this.mTileNbr = this._mat(/* glsl */`
      uniform sampler2D tTile; uniform vec2 tres;
      void main(){
        vec2 best = vec2(0.0); float bl = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 v = texture2D(tTile, (floor(gl_FragCoord.xy) + 0.5 + vec2(float(x), float(y))) / tres).xy;
          float l = dot(v, v); if (l > bl) { bl = l; best = v; }
        }
        gl_FragColor = vec4(best, 0.0, 1.0);
      }`, { tTile: U(null), tres: U(new THREE.Vector2()) });
    // shutter-gap filter: n shutter samples leave copies of a moving edge g = v/n apart; a box filter of
    // width g along the motion turns those copies into a continuous streak. Applied only where the
    // accumulated image differs from the centre sample (i.e. where something actually moved).
    this.mGap = this._mat(/* glsl */`
      uniform sampler2D tAcc, tCen, tTile; uniform vec2 res; uniform float invN;
      varying vec2 vUv;
      float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      void main(){
        vec3 a = texture2D(tAcc, vUv).rgb;
        vec2 g = texture2D(tTile, vUv).xy * invN;
        if (dot(g, g) < 0.6) { gl_FragColor = vec4(a, 1.0); return; }
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 9; i++) {
          float t = (float(i) + 0.5) / 9.0 - 0.5;
          acc += min(texture2D(tAcc, vUv + g * t / res).rgb, vec3(4000.0));
        }
        acc /= 9.0;
        vec3 cc = texture2D(tCen, vUv).rgb;
        float d = length(a - cc) / (lum(a) + lum(cc) + 0.02);
        float w = smoothstep(0.01, 0.06, d);
        vec3 o = mix(a, acc, w);
        if (!(o.r == o.r && o.g == o.g && o.b == o.b)) o = a;
        gl_FragColor = vec4(o, 1.0);
      }`, { tAcc: U(null), tCen: U(null), tTile: U(null), res: U(new THREE.Vector2()), invN: U(1) });
    // ── SSAO (normal-from-depth, hemisphere) ──
    this.mAO = this._mat(COMMON + /* glsl */`
      uniform sampler2D tDepth; uniform vec2 res; uniform mat4 proj, projInv; uniform float radius; uniform float frame;
      varying vec2 vUv;
      uniform float aoMaxR;
      vec3 viewPos(vec2 uv){ float d = max(texture2D(tDepth, uv).r, 1e-12); vec4 p = projInv * vec4(uv * 2.0 - 1.0, d, 1.0); return p.xyz / p.w; }
      void main(){
        float d = texture2D(tDepth, vUv).r;
        if (d <= 0.0) { gl_FragColor = vec4(1.0, log(cFar), 0.0, 1.0); return; }   // g = log(view depth): half floats can't hold 4e5
        vec3 P = viewPos(vUv);
        vec2 px = 1.0 / res;
        vec3 Px = viewPos(vUv + vec2(px.x, 0.0)), Py = viewPos(vUv + vec2(0.0, px.y));
        vec3 Pxm = viewPos(vUv - vec2(px.x, 0.0)), Pym = viewPos(vUv - vec2(0.0, px.y));
        vec3 dx = abs(Px.z - P.z) < abs(P.z - Pxm.z) ? Px - P : P - Pxm;
        vec3 dy = abs(Py.z - P.z) < abs(P.z - Pym.z) ? Py - P : P - Pym;
        vec3 cr = cross(dx, dy);
        if (!(dot(cr, cr) > 1e-34)) { gl_FragColor = vec4(1.0, log(max(-P.z, 1e-9)), 0.0, 1.0); return; }
        vec3 N = normalize(cr);
        float rad = min(radius * (-P.z), aoMaxR);
        float occ = 0.0;
        float rot = hash12(gl_FragCoord.xy + frame * 7.0) * 6.2831853;
        const int NS = 14;
        for (int i = 0; i < NS; i++) {
          float fi = float(i) + 0.5;
          float r = sqrt(fi / float(NS));
          float th = fi * 2.399963 + rot;
          // cosine-ish hemisphere sample around N
          vec3 t1 = normalize(abs(N.y) < 0.9 ? cross(N, vec3(0.0, 1.0, 0.0)) : cross(N, vec3(1.0, 0.0, 0.0)));
          vec3 t2 = cross(N, t1);
          float h = sqrt(max(0.0, 1.0 - r * r));
          vec3 S = P + (t1 * cos(th) * r + t2 * sin(th) * r + N * (h * 0.9 + 0.1)) * rad * (0.25 + 0.75 * fract(fi * 0.618));
          vec4 q = proj * vec4(S, 1.0); q.xy /= q.w;
          vec2 suv = q.xy * 0.5 + 0.5;
          if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
          float sz = viewPos(suv).z;
          float range = smoothstep(0.0, 1.0, rad / max(1e-3, abs(P.z - sz)));
          occ += (sz >= S.z + 0.02 * rad ? 1.0 : 0.0) * range;
        }
        float ao = 1.0 - occ / float(NS);
        gl_FragColor = vec4(ao, log(max(-P.z, 1e-9)), 0.0, 1.0);
      }`, { ...cam, tDepth: U(null), res: U(new THREE.Vector2()), proj: U(new THREE.Matrix4()), projInv: U(new THREE.Matrix4()), radius: U(0.035), aoMaxR: U(1e9), frame: U(0) });
    this.mAOBlur = this._mat(/* glsl */`
      uniform sampler2D tAO; uniform vec2 dir; varying vec2 vUv;
      void main(){
        vec2 c = texture2D(tAO, vUv).rg; float s = c.r, w = 1.0;
        for (int i = -4; i <= 4; i++) { if (i == 0) continue;
          vec2 o = texture2D(tAO, vUv + dir * float(i)).rg;
          float wi = exp(-float(i * i) / 10.0) * exp(-abs(o.g - c.g) / 0.02);   // 2 % relative depth step
          s += o.r * wi; w += wi; }
        gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
      }`, { tAO: U(null), dir: U(new THREE.Vector2()) });
    // ── volumetric sun shafts (raymarch the sun shadow map) ──
    this.mVol = this._mat(COMMON + /* glsl */`
      uniform sampler2D tDepth, tShadow; uniform mat4 projInv, viewInv, shadowM; uniform vec3 camPos, sunDir; uniform float frame, maxDist;
      // the sun let in through windows and blinds (an analytic mask, film 3's diner)
      uniform float winOn;
      ${WIN_GLSL}
      // analytic spot lights (no shadows) instead of the sun: up to 6 cones of light in a hazy room
      uniform int spotN; uniform vec3 spotPos[6], spotDir[6], spotCol[6]; uniform vec2 spotCone[6];
      varying vec2 vUv;
      void main(){
        float d = texture2D(tDepth, vUv).r;
        vec4 p = projInv * vec4(vUv * 2.0 - 1.0, max(d, 1.0), 1.0); p /= p.w;
        vec3 wp = (viewInv * vec4(p.xyz, 1.0)).xyz;
        vec3 dir = normalize(wp - camPos);
        float L = maxDist;
        if (d > 0.0) { vec4 q = projInv * vec4(vUv * 2.0 - 1.0, d, 1.0); q /= q.w; L = min(length(q.xyz), maxDist); }
        const int NS = 28;
        float j = hash12(gl_FragCoord.xy + vec2(frame * 1.7, frame * 3.1));
        float acc = 0.0;
        if (spotN > 0) {
          vec3 accS = vec3(0.0);
          for (int i = 0; i < NS; i++) {
            float t = (float(i) + j) / float(NS);
            t = t * t;
            vec3 s = camPos + dir * (t * L);
            for (int k = 0; k < 6; k++) {
              if (k >= spotN) break;
              vec3 ld = s - spotPos[k]; float dl = max(length(ld), 0.05); ld /= dl;
              float cone = smoothstep(spotCone[k].x, spotCone[k].y, dot(ld, spotDir[k]));
              float ct = dot(dir, -ld);
              float g = 0.45; float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * ct, 1.5) / 12.566 + 0.02;
              accS += spotCol[k] * (cone * ph / (dl * dl)) * (2.0 * t + 0.02);
            }
          }
          gl_FragColor = vec4(accS / float(NS) * L, 1.0);
          return;
        }
        for (int i = 0; i < NS; i++) {
          float t = (float(i) + j) / float(NS);
          t = t * t;  // more samples near the camera
          vec3 s = camPos + dir * (t * L);
          vec4 sc = shadowM * vec4(s, 1.0);
          vec3 c = sc.xyz / sc.w;
          float lit = 1.0;
          if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z > 0.0) lit = step(texture2D(tShadow, c.xy).r, c.z + 0.002);
          if (winOn > 0.5) { lit *= winMask(s); if (winX.y > 0.5 && s.z + winO.z > winP.x) lit = 0.0; }
          acc += lit * (2.0 * t + 0.02);
        }
        acc = acc / float(NS) * L;
        float cosT = dot(dir, -sunDir);
        float g = 0.55; float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosT, 1.5) / 12.566;
        gl_FragColor = vec4(vec3(acc * (phase + 0.02)), 1.0);
      }`, { ...cam, tDepth: U(null), tShadow: U(null), projInv: U(new THREE.Matrix4()), viewInv: U(new THREE.Matrix4()), shadowM: U(new THREE.Matrix4()), camPos: U(new THREE.Vector3()), sunDir: U(new THREE.Vector3()), frame: U(0), maxDist: U(600),
      winOn: U(0), winR: U([0, 1, 2, 3].map(() => new THREE.Vector4())), winP: U(new THREE.Vector4(0, 1, 1, 0)), winS: U(new THREE.Vector3(0, -1, -1)), winO: U(new THREE.Vector3()), winT: U(new THREE.Vector4()), winA: U(0.003), winG: U(new THREE.Vector4()), winX: U(new THREE.Vector4()),
      spotN: U(0), spotPos: U([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3())), spotDir: U([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3(0, -1, 0))),
      spotCol: U([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3())), spotCone: U([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector2(0.9, 0.95))) });
    this.mVolBlur = this._mat(/* glsl */`
      uniform sampler2D tVol; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 s = vec3(0.0); float w = 0.0;
        for (int i = -5; i <= 5; i++) { float wi = exp(-float(i * i) / 12.0); s += texture2D(tVol, vUv + dir * float(i)).rgb * wi; w += wi; }
        gl_FragColor = vec4(s / w, 1.0); }`, { tVol: U(null), dir: U(new THREE.Vector2()) });
    // ── prepare: colour * AO + fog/shafts, CoC (half resolution) ──
    const cocFn = /* glsl */`
      uniform float focus, fstop, focal, sensor, maxCoc, resY;
      // signed circle-of-confusion radius in full-res pixels (negative = in front of focus)
      float coc(float z){
        float A = focal / fstop;
        float c = A * focal * (z - focus) / (z * (focus - focal));
        return clamp(c / sensor * resY * 0.5, -maxCoc, maxCoc);
      }`;
    this.mPrep = this._mat(COMMON + FOG + cocFn + /* glsl */`
      uniform sampler2D tColor, tDepth, tAO, tVol, tCloud; uniform float aoStrength, fogDensity, volOn, cloudOn; uniform vec3 fogColor; uniform vec2 halfPx;
      varying vec2 vUv;
      vec3 shade(vec2 uv){
        vec3 c = min(texture2D(tColor, uv).rgb, vec3(4000.0));
        if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
        float ao = texture2D(tAO, uv).r;
        c *= mix(1.0, ao, aoStrength);
        c = applyFog(c, uv, texture2D(tDepth, uv).r);
        if (volOn > 0.5) c += texture2D(tVol, uv).rgb * fogColor * fogDensity;
        return c;
      }
      void main(){
        // 4-tap box downsample with the nearest depth's CoC kept separately
        vec2 o = halfPx * 0.5;
        vec3 c = (shade(vUv + vec2(-o.x, -o.y)) + shade(vUv + vec2(o.x, -o.y)) + shade(vUv + vec2(-o.x, o.y)) + shade(vUv + vec2(o.x, o.y))) * 0.25;
        if (cloudOn > 0.5) { vec4 cl = texture2D(tCloud, vUv); c = c * cl.a + cl.rgb; }
        float d = max(max(texture2D(tDepth, vUv + vec2(-o.x, -o.y)).r, texture2D(tDepth, vUv + vec2(o.x, -o.y)).r), max(texture2D(tDepth, vUv + vec2(-o.x, o.y)).r, texture2D(tDepth, vUv + vec2(o.x, o.y)).r));
        float z = linDepth(d);
        gl_FragColor = vec4(min(c, vec3(4000.0)), coc(z) * 0.5);
      }`, { ...cam, ...this._fogU(), tColor: U(null), tDepth: U(null), tAO: U(null), tVol: U(null), tCloud: U(null), cloudOn: U(0), aoStrength: U(1), fogDensity: U(0), volOn: U(0), fogColor: U(new THREE.Color()), halfPx: U(new THREE.Vector2()), focus: U(50), fstop: U(2.8), focal: U(5), sensor: U(2.4), maxCoc: U(20), resY: U(1080) });
    // ── bokeh gather (half resolution, CoC in half-res pixels), in two layers ──
    // far field: what is at or behind the focus, scatter-as-gather (a sample counts where its own disc reaches);
    // near field: what is in front of the focus, scattered over everything behind it with its coverage as alpha,
    // so a defocused foreground edge is a soft, see-through veil rather than a cut-out. Behind a near object the
    // far field is filled in from the far samples around it (the background its veil lets through).
    const gatherSrc = (near) => /* glsl */`
      uniform sampler2D tSrc; uniform vec2 px; uniform float maxR, frame;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + frame * 0.137) * 43758.5453); }
      // how much of a sample belongs to the near field: in front of the focus by more than ~1.5 half-res px of CoC
      float nearOf(float coc){ return smoothstep(1.5, 3.0, -coc); }
      void main(){
        vec4 c0 = texture2D(tSrc, vUv);
        float r0 = abs(c0.a), n0 = nearOf(c0.a);
        vec3 acc = vec3(0.0); float wsum = 0.0;
        vec3 ext = vec3(0.0); float ew = 0.0;
        // two sample sets: a dense inner disc (resolves the spread of slightly defocused edges without noise)
        // and an outer annulus up to the maximum radius; each sample is weighted by the area it represents
        const int NI = 24; const int NO = 64;
        float rot = hash(gl_FragCoord.xy) * 6.2831853;
        float R = maxR;
        float Rin = min(3.0, R);
        float aIn = Rin * Rin / float(NI);
        float aOut = max(R * R - Rin * Rin, 0.0) / float(NO);
        for (int i = 0; i < NI + NO; i++) {
          bool inner = i < NI;
          float fi = inner ? float(i) + 0.5 : float(i - NI) + 0.5;
          float r = inner ? sqrt(fi / float(NI)) * Rin : sqrt(Rin * Rin + fi / float(NO) * (R * R - Rin * Rin));
          float a = inner ? aIn : aOut;
          float th = fi * 2.399963 + rot + (inner ? 0.0 : 1.3);
          vec2 off = vec2(cos(th), sin(th)) * r;
          vec4 s = texture2D(tSrc, vUv + off * px);
          float rs = abs(s.a), ns = nearOf(s.a);
${near ? `
          // its disc reaches the centre: it covers it (summed over a uniform disc the weights come to 1)
          float w = ns * clamp(rs - r + 1.0, 0.0, 1.0) * a / max(rs * rs, 1.0);
          acc += s.rgb * w; wsum += w;` : `
          // background samples may not spread over sharper foreground pixels
          float rf = rs;
          if (s.a > c0.a) rf = min(rf, max(r0, 0.0) + 1.0);
          float w = (1.0 - ns) * clamp(rf - r + 1.0, 0.0, 1.0) * a / max(rf * rf, 1.0);
          acc += s.rgb * w; wsum += w;
          ext += s.rgb * (1.0 - ns) * a; ew += (1.0 - ns) * a;`}
        }
        // include the centre sample
        float wc = aIn / max(r0 * r0, 1.0);
${near ? `
        acc += c0.rgb * wc * n0; wsum += wc * n0;
        float al = min(wsum, 1.0);
        gl_FragColor = vec4(wsum > 1e-6 ? acc / wsum * al : vec3(0.0), al);` : `
        acc += c0.rgb * wc * (1.0 - n0); wsum += wc * (1.0 - n0);
        // where no far sample reaches (behind a near object), the far samples around stand in for the hidden background
        vec3 far = (acc + ext * 1e-5) / max(wsum + ew * 1e-5, 1e-12);
        gl_FragColor = vec4(wsum + ew > 1e-9 ? far : c0.rgb, 0.0);`}
      }`;
    const gU = () => ({ tSrc: U(null), px: U(new THREE.Vector2()), maxR: U(11), frame: U(0) });
    this.mGather = this._mat(gatherSrc(false), gU());
    this.mGatherN = this._mat(gatherSrc(true), gU());
    // ── 3x3 CoC-aware tent filter on the gathered blur (removes the residual sampling noise) ──
    this.mDofFilter = this._mat(/* glsl */`
      uniform sampler2D tDof, tSrc; uniform vec2 px; uniform float plain; varying vec2 vUv;
      void main(){
        float c0 = texture2D(tSrc, vUv).a;
        float sig = plain > 0.5 ? 1e6 : max(0.5, abs(c0) * 0.3);
        vec4 acc = vec4(0.0); float ws = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 uv = vUv + vec2(float(i), float(j)) * px;
          float d = (texture2D(tSrc, uv).a - c0) / sig;
          float w = (2.0 - abs(float(i))) * (2.0 - abs(float(j))) * exp(-0.5 * d * d);
          acc += texture2D(tDof, uv) * w; ws += w;
        }
        gl_FragColor = acc / ws;
      }`, { tDof: U(null), tSrc: U(null), px: U(new THREE.Vector2()), plain: U(0) });
    // ── combine full-res sharp with half-res blur ──
    this.mCombine = this._mat(COMMON + FOG + cocFn + /* glsl */`
      uniform sampler2D tColor, tDepth, tAO, tVol, tDof, tDofN, tSrc, tCloud, tOvl; uniform float aoStrength, fogDensity, volOn, cloudOn, ovlOn; uniform vec3 fogColor; uniform vec2 halfRes;
      varying vec2 vUv;
      // depth-aware upsampling of the half-resolution clouds
      vec4 cloudUp(vec2 uv, float zc){
        vec2 p = uv * halfRes - 0.5; vec2 i0 = floor(p); vec2 f = p - i0;
        vec4 acc = vec4(0.0); float ws = 0.0;
        for (int j = 0; j < 4; j++) {
          vec2 o = vec2(j == 1 || j == 3 ? 1.0 : 0.0, j >= 2 ? 1.0 : 0.0);
          vec2 u2 = (i0 + o + 0.5) / halfRes;
          float wb = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
          float z2 = linDepth(texture2D(tDepth, u2).r);
          float w = wb / (1e-3 + abs(z2 - zc) / zc);
          acc += texture2D(tCloud, u2) * w; ws += w;
        }
        return acc / max(ws, 1e-9);
      }
      void main(){
        vec3 c = texture2D(tColor, vUv).rgb;
        // specular peaks of the sun on polished metal can overflow half floats: keep them finite
        c = min(c, vec3(4000.0));
        if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
        float ao = texture2D(tAO, vUv).r;
        c *= mix(1.0, ao, aoStrength);
        float dd = texture2D(tDepth, vUv).r;
        c = applyFog(c, vUv, dd);
        if (volOn > 0.5) c += texture2D(tVol, vUv).rgb * fogColor * fogDensity;
        float z = linDepth(dd);
        if (cloudOn > 0.5) { vec4 cl = cloudUp(vUv, z); c = c * cl.a + cl.rgb; }
        float cf = coc(z);
        float r = abs(cf);
        // bilateral upsample of the half-resolution blur: texels whose circle of confusion disagrees with this
        // pixel's (e.g. a sharp edge behind which the background is blurred) are ignored, which avoids a noisy halo
        vec2 p = vUv * halfRes - 0.5; vec2 i0 = floor(p); vec2 f = p - i0;
        float sig = max(1.0, r * 0.3);
        vec3 acc = vec3(0.0); float ws = 0.0;
        for (int j = 0; j < 4; j++) {
          vec2 o = vec2(j == 1 || j == 3 ? 1.0 : 0.0, j >= 2 ? 1.0 : 0.0);
          vec2 uv = (i0 + o + 0.5) / halfRes;
          float wb = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
          float dc = (texture2D(tSrc, uv).a * 2.0 - cf) / sig;
          float w = wb * (exp(-0.5 * dc * dc) + 1e-4);
          acc += texture2D(tDof, uv).rgb * w; ws += w;
        }
        vec3 blur = acc / max(ws, 1e-6);
        vec3 res = mix(c, blur, smoothstep(0.6, 2.2, r));
        // the overlay (premultiplied, already defocused) over what is behind it
        if (ovlOn > 0.5) { vec4 ov = texture2D(tOvl, vUv); res = res * (1.0 - ov.a) + ov.rgb; }
        // the near field over it (premultiplied, smooth: plain bilinear upsampling)
        vec4 nl = texture2D(tDofN, vUv);
        gl_FragColor = vec4(res * (1.0 - nl.a) + nl.rgb, 1.0);
      }`, { ...cam, ...this._fogU(), tColor: U(null), tDepth: U(null), tAO: U(null), tVol: U(null), tDof: U(null), tDofN: U(null), tSrc: U(null), tCloud: U(null), cloudOn: U(0), tOvl: U(null), ovlOn: U(0), halfRes: U(new THREE.Vector2()), aoStrength: U(1), fogDensity: U(0), volOn: U(0), fogColor: U(new THREE.Color()), focus: U(50), fstop: U(2.8), focal: U(5), sensor: U(2.4), maxCoc: U(20), resY: U(1080) });
    // ── bloom (13-tap downsample, tent upsample) ──
    this.mDown = this._mat(/* glsl */`
      uniform sampler2D tSrc; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 S(vec2 o){ vec3 c = texture2D(tSrc, vUv + o * px).rgb; return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.02) : c; }
      void main(){
        vec3 a = S(vec2(-2,-2)), b = S(vec2(0,-2)), c = S(vec2(2,-2)), d = S(vec2(-1,-1)), e = S(vec2(1,-1)), f = S(vec2(-2,0)), g = S(vec2(0,0)), h = S(vec2(2,0)), i = S(vec2(-1,1)), j = S(vec2(1,1)), k = S(vec2(-2,2)), l = S(vec2(0,2)), m = S(vec2(2,2));
        vec3 r = (d + e + i + j) * 0.125 + (a + b + g + f) * 0.03125 + (b + c + h + g) * 0.03125 + (f + g + l + k) * 0.03125 + (g + h + m + l) * 0.03125;
        gl_FragColor = vec4(r, 1.0);
      }`, { tSrc: U(null), px: U(new THREE.Vector2()), first: U(0) });
    this.mUp = this._mat(/* glsl */`
      uniform sampler2D tLow, tHigh; uniform vec2 px; uniform float radius; varying vec2 vUv;
      void main(){
        vec2 o = px * radius;
        vec3 s = texture2D(tLow, vUv + vec2(-o.x, -o.y)).rgb + 2.0 * texture2D(tLow, vUv + vec2(0.0, -o.y)).rgb + texture2D(tLow, vUv + vec2(o.x, -o.y)).rgb
               + 2.0 * texture2D(tLow, vUv + vec2(-o.x, 0.0)).rgb + 4.0 * texture2D(tLow, vUv).rgb + 2.0 * texture2D(tLow, vUv + vec2(o.x, 0.0)).rgb
               + texture2D(tLow, vUv + vec2(-o.x, o.y)).rgb + 2.0 * texture2D(tLow, vUv + vec2(0.0, o.y)).rgb + texture2D(tLow, vUv + vec2(o.x, o.y)).rgb;
        gl_FragColor = vec4(s / 16.0 + texture2D(tHigh, vUv).rgb, 1.0);
      }`, { tLow: U(null), tHigh: U(null), px: U(new THREE.Vector2()), radius: U(1) });
    // ── final: bloom mix, exposure, AgX, grade, vignette, CA, grain, fade, titles ──
    this.mFinal = this._mat(/* glsl */`
      uniform sampler2D tHdr, tBloom, tTitle; uniform float exposure, bloom, vignette, grain, ca, frame, fade, saturation, contrast, titleAlpha, warm, aspect;
      uniform vec3 lift, gammaV, gainV, bloomTint;
      varying vec2 vUv;
      // AgX (Troy Sobotka), polynomial fit of the sigmoid (Benjamin Wrensch)
      vec3 agxContrast(vec3 x){ vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
      vec3 agx(vec3 c){
        const mat3 inM = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
        const mat3 outM = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
        c = inM * c;
        c = clamp(log2(max(c, 1e-10)), -12.47393, 4.026069);
        c = (c + 12.47393) / 16.49999;
        c = agxContrast(c);
        c = outM * c;
        return clamp(c, 0.0, 1.0); // display-encoded (≈ sRGB gamma) already
      }
      float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031 + frame * 0.0137); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main(){
        vec2 d = vUv - 0.5; d.x *= aspect;
        float r2 = dot(d, d);
        // lateral chromatic aberration
        vec2 caO = (vUv - 0.5) * ca * r2 * 4.0;
        vec3 hdr;
        hdr.r = texture2D(tHdr, vUv + caO).r; hdr.g = texture2D(tHdr, vUv).g; hdr.b = texture2D(tHdr, vUv - caO).b;
        vec3 bl = texture2D(tBloom, vUv).rgb / 6.0;
        hdr = mix(hdr, bl * bloomTint, bloom);
        hdr *= exposure;
        // optical vignette (cos^4-ish)
        hdr *= mix(1.0, pow(max(0.0, 1.0 - r2 * 0.9), 2.2), vignette);
        vec3 c = agx(hdr);
        // grade in display space
        c = pow(max(c, 0.0), 1.0 / gammaV);
        c = c * gainV + lift * (1.0 - c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, saturation);
        c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);
        // split tone: warm highlights, cool shadows
        c += vec3(0.018, 0.004, -0.02) * smoothstep(0.35, 1.0, l) * (1.0 + warm) + vec3(-0.01, 0.0, 0.012) * (1.0 - smoothstep(0.0, 0.4, l));
        // fade, then titles (over black), then film grain (luma dependent)
        c *= fade;
        vec4 tt = texture2D(tTitle, vUv);
        c = mix(c, tt.rgb, tt.a * titleAlpha);
        float gN = (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.3) - 1.0);
        float lf = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c += gN * grain * (0.35 + 0.65 * (1.0 - abs(lf - 0.45) * 1.6)) * max(fade, step(0.004, lf));
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`, { tHdr: U(null), tBloom: U(null), tTitle: U(null), exposure: U(1), bloom: U(0.04), vignette: U(0.3), grain: U(0.03), ca: U(0.002), frame: U(0), fade: U(1), saturation: U(1), contrast: U(1), titleAlpha: U(0), warm: U(0), aspect: U(1), lift: U(new THREE.Vector3()), gammaV: U(new THREE.Vector3(1, 1, 1)), gainV: U(new THREE.Vector3(1, 1, 1)), bloomTint: U(new THREE.Color(1, 1, 1)) });
    // blank title texture
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
    this.mFinal.uniforms.tTitle.value = blank;
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.qscene, this.qcam);
  }

  // shadowInfo: { tex, matrix, sunDir } or null
  // sub: optional { n, set(k) } — n shutter samples; set(k) poses the world (and camera) for sample k.
  // The last sample must be the centre of the shutter interval: its depth drives AO and depth of field.
  render(scene, camera, shadowInfo = null, toScreen = false, sub = null) {
    const r = this.r, P = this.params, W = this.W, H = this.H;
    let color;
    // overlay objects in view (see OVL_LAYER)
    let ovlOn = false;
    scene.traverseVisible((o) => { if (o.userData.overlay) ovlOn = true; });
    if (ovlOn) { this._ovlInit(); scene.traverse((o) => { if (o.isLight) o.layers.enable(OVL_LAYER); }); }
    let ovTex = null;
    if (sub && sub.n > 1) {
      r.setRenderTarget(this.accum); r.setClearColor(0x000000, 0); r.clear();
      if (ovlOn) for (const t of this.ovlAcc) { r.setRenderTarget(t); r.clear(); }
      const ac = r.autoClear;
      for (let k = 0; k < sub.n; k++) {
        sub.set(k);
        camera.updateMatrixWorld();
        r.setRenderTarget(this.scene);
        r.render(scene, camera);
        this.mAccum.uniforms.tSrc.value = this.scene.texture; this.mAccum.uniforms.w.value = 1 / sub.n;
        r.autoClear = false;
        this.pass(this.mAccum, this.accum);
        r.autoClear = ac;
        if (ovlOn) {
          this._renderOverlay(scene, camera);
          const m = this.mAccum4.uniforms; m.w.value = 1 / sub.n;
          r.autoClear = false;
          m.tSrc.value = this.ovl.textures[0]; this.pass(this.mAccum4, this.ovlAcc[0]);
          m.tSrc.value = this.ovl.textures[1]; this.pass(this.mAccum4, this.ovlAcc[1]);
          r.autoClear = ac;
        }
      }
      if (ovlOn) ovTex = [this.ovlAcc[0].texture, this.ovlAcc[1].texture];
      color = this.accum.texture;
      if (sub.vel) {
        // motion vectors at the centre pose (the last sample)
        const u = this.mVel.uniforms;
        u.pvA.value.copy(sub.vel.pvA); u.pvB.value.copy(sub.vel.pvB); u.res.value.set(W, H);
        const ov = scene.overrideMaterial, bg = scene.background, au = r.shadowMap.autoUpdate;
        scene.overrideMaterial = this.mVel; scene.background = null; r.shadowMap.autoUpdate = false;
        // objects displaced in their own shaders (terrain, grass, particles) cannot be drawn with the override: hide them
        const hidden = [];
        scene.traverseVisible((o) => { if (o.userData.noVel) hidden.push(o); });
        for (const o of hidden) o.visible = false;
        r.setRenderTarget(this.vel); r.setClearColor(0x000000, 0); r.clear();
        r.render(scene, camera);
        for (const o of hidden) o.visible = true;
        scene.overrideMaterial = ov; scene.background = bg; r.shadowMap.autoUpdate = au;
        const tm = this.mTileMax.uniforms; tm.tVel.value = this.vel.texture; tm.res.value.set(W, H);
        this.pass(this.mTileMax, this.tile[0]);
        const tn = this.mTileNbr.uniforms; tn.tTile.value = this.tile[0].texture; tn.tres.value.set(this.tile[0].width, this.tile[0].height);
        this.pass(this.mTileNbr, this.tile[1]);
        const gp = this.mGap.uniforms;
        gp.tAcc.value = this.accum.texture; gp.tCen.value = this.scene.texture; gp.tTile.value = this.tile[1].texture;
        gp.res.value.set(W, H); gp.invN.value = 1 / sub.n;
        this.pass(this.mGap, this.gap);
        color = this.gap.texture;
      }
    } else {
      camera.updateMatrixWorld();
      r.setRenderTarget(this.scene);
      r.render(scene, camera);
      color = this.scene.texture;
      if (ovlOn) { this._renderOverlay(scene, camera); ovTex = [this.ovl.textures[0], this.ovl.textures[1]]; }
    }
    this.camU.cNear.value = camera.near; this.camU.cFar.value = camera.far;
    const depth = this.scene.depthTexture;
    // 2) AO
    const ao = this.mAO.uniforms;
    ao.tDepth.value = depth; ao.res.value.set(this.ao[0].width, this.ao[0].height);
    ao.proj.value.copy(camera.projectionMatrix); ao.projInv.value.copy(camera.projectionMatrixInverse);
    ao.radius.value = P.aoRadius; ao.aoMaxR.value = P.aoMaxR; ao.frame.value = P.frame;
    this.pass(this.mAO, this.ao[0]);
    const ab = this.mAOBlur.uniforms;
    ab.tAO.value = this.ao[0].texture; ab.dir.value.set(1 / this.ao[0].width, 0); this.pass(this.mAOBlur, this.ao[1]);
    ab.tAO.value = this.ao[1].texture; ab.dir.value.set(0, 1 / this.ao[0].height); this.pass(this.mAOBlur, this.ao[0]);
    // 3) volumetrics
    const volOn = shadowInfo && P.fogDensity > 0 ? 1 : 0;
    if (volOn) {
      const v = this.mVol.uniforms;
      v.tDepth.value = depth; v.projInv.value.copy(camera.projectionMatrixInverse); v.viewInv.value.copy(camera.matrixWorld);
      v.camPos.value.setFromMatrixPosition(camera.matrixWorld); v.frame.value = P.frame;
      const sp = shadowInfo.spots || [];
      v.spotN.value = Math.min(6, sp.length);
      sp.slice(0, 6).forEach((o, k) => { v.spotPos.value[k].copy(o.pos); v.spotDir.value[k].copy(o.dir).normalize(); v.spotCol.value[k].set(o.col[0], o.col[1], o.col[2]); v.spotCone.value[k].set(Math.cos(o.outer), Math.cos(o.inner)); });
      if (!sp.length) { v.tShadow.value = shadowInfo.tex; v.shadowM.value.copy(shadowInfo.matrix); v.sunDir.value.copy(shadowInfo.sunDir); }
      v.winOn.value = shadowInfo.win ? 1 : 0;
      if (shadowInfo.win) for (const k of ['winR', 'winP', 'winS', 'winO', 'winT', 'winA', 'winG', 'winX']) if (shadowInfo.win[k]) v[k].value = shadowInfo.win[k].value;
      v.maxDist.value = P.volMaxDist ?? 600;
      this.pass(this.mVol, this.vol[0]);
      const vb = this.mVolBlur.uniforms;
      vb.tVol.value = this.vol[0].texture; vb.dir.value.set(1 / this.vol[0].width, 0); this.pass(this.mVolBlur, this.vol[1]);
      vb.tVol.value = this.vol[1].texture; vb.dir.value.set(0, 1 / this.vol[0].height); this.pass(this.mVolBlur, this.vol[0]);
    }
    // 3b) aerial perspective and clouds
    const F = P.fog;
    const fogSet = (u) => {
      u.fogOn.value = F.on ? 1 : 0; u.fogD0.value = F.d0; u.fogH.value = F.H; u.fogY0.value = F.y0; u.fogMie.value = F.mie; u.fogMax.value = F.max;
      u.fogSun.value.copy(F.sun); u.fogSunDir.value.copy(F.sunDir); u.camPosF.value.setFromMatrixPosition(camera.matrixWorld);
      u.projInvF.value.copy(camera.projectionMatrixInverse); u.viewInvF.value.copy(camera.matrixWorld); u.tSky.value = F.sky || this._blankSky;
    };
    const cloudOn = P.clouds && this.cloudMat ? 1 : 0;
    if (cloudOn) {
      const cu = this.cloudMat.uniforms;
      cu.tDepth.value = depth; cu.projInv.value.copy(camera.projectionMatrixInverse); cu.viewInv.value.copy(camera.matrixWorld);
      cu.camPos.value.setFromMatrixPosition(camera.matrixWorld); cu.frame.value = P.frame; cu.cNear.value = camera.near; cu.cFar.value = camera.far;
      cu.res.value.set(this.cloud.width, this.cloud.height);
      this.pass(this.cloudMat, this.cloud);
    }
    // 4) DOF
    const setCoc = (u) => { u.focus.value = P.focus; u.fstop.value = P.fstop; u.focal.value = P.focal; u.sensor.value = P.sensor; u.maxCoc.value = P.maxCoc; u.resY.value = H; };
    const pr = this.mPrep.uniforms;
    pr.tColor.value = color; pr.tDepth.value = depth; pr.tAO.value = this.ao[0].texture; pr.tVol.value = this.vol[0].texture;
    pr.aoStrength.value = P.aoStrength; pr.fogDensity.value = P.fogDensity; pr.volOn.value = volOn; pr.fogColor.value.copy(P.fogColor);
    pr.halfPx.value.set(1 / W, 1 / H); setCoc(pr); fogSet(pr);
    pr.cloudOn.value = cloudOn; pr.tCloud.value = this.cloud.texture;
    this.pass(this.mPrep, this.dofSrc);
    for (const [m, t] of [[this.mGather, this.dof], [this.mGatherN, this.dofN]]) {
      const ga = m.uniforms;
      ga.tSrc.value = this.dofSrc.texture; ga.px.value.set(1 / this.dofSrc.width, 1 / this.dofSrc.height); ga.maxR.value = P.maxCoc * 0.5 + 0.5; ga.frame.value = P.frame;
      this.pass(m, t);
    }
    const df = this.mDofFilter.uniforms;
    df.tSrc.value = this.dofSrc.texture; df.px.value.set(1 / this.dof.width, 1 / this.dof.height);
    df.tDof.value = this.dof.texture; df.plain.value = 0; this.pass(this.mDofFilter, this.dof2);
    df.tDof.value = this.dofN.texture; df.plain.value = 1; this.pass(this.mDofFilter, this.dofN2);
    // the overlay's own defocus
    if (ovlOn) {
      const og = this.mOvlGather.uniforms;
      og.tOv.value = ovTex[0]; og.tOvZ.value = ovTex[1];
      og.focus.value = P.focus; og.fstop.value = P.fstop; og.focal.value = P.focal; og.sensor.value = P.sensor; og.resY.value = H; og.res.value.set(W, H);
      this.pass(this.mOvlGather, this.ovlOut);
    }
    const co = this.mCombine.uniforms;
    co.ovlOn.value = ovlOn ? 1 : 0; co.tOvl.value = ovlOn ? this.ovlOut.texture : this._blankSky;
    co.tColor.value = color; co.tDepth.value = depth; co.tAO.value = this.ao[0].texture; co.tVol.value = this.vol[0].texture; co.tDof.value = this.dof2.texture; co.tDofN.value = this.dofN2.texture;
    co.tSrc.value = this.dofSrc.texture; co.halfRes.value.set(this.dofSrc.width, this.dofSrc.height);
    co.aoStrength.value = P.aoStrength; co.fogDensity.value = P.fogDensity; co.volOn.value = volOn; co.fogColor.value.copy(P.fogColor); setCoc(co); fogSet(co);
    co.cloudOn.value = cloudOn; co.tCloud.value = this.cloud.texture;
    this.pass(this.mCombine, this.hdr);
    // 5) bloom
    let src = this.hdr;
    const dn = this.mDown.uniforms;
    for (let i = 0; i < this.bloom.length; i++) {
      dn.tSrc.value = src.texture; dn.px.value.set(1 / src.width, 1 / src.height); dn.first.value = i === 0 ? 1 : 0;
      this.pass(this.mDown, this.bloom[i]); src = this.bloom[i];
    }
    const up = this.mUp.uniforms;
    let low = this.bloom[this.bloom.length - 1];
    for (let i = this.bloom.length - 2; i >= 0; i--) {
      up.tLow.value = low.texture; up.tHigh.value = this.bloom[i].texture; up.px.value.set(1 / low.width, 1 / low.height); up.radius.value = 1.0;
      this.pass(this.mUp, this.bloomUp[i]); low = this.bloomUp[i];
    }
    // 6) final
    const f = this.mFinal.uniforms;
    f.tHdr.value = this.hdr.texture; f.tBloom.value = low.texture;
    f.exposure.value = P.exposure; f.bloom.value = P.bloom; f.vignette.value = P.vignette; f.grain.value = P.grain; f.ca.value = P.ca; f.frame.value = P.frame;
    f.fade.value = P.fade; f.saturation.value = P.saturation; f.contrast.value = P.contrast; f.titleAlpha.value = P.titleAlpha; f.warm.value = P.warm;
    f.aspect.value = W / H; f.lift.value.copy(P.lift); f.gammaV.value.copy(P.gamma); f.gainV.value.copy(P.gain); f.bloomTint.value.copy(P.bloomTint);
    if (P.title) f.tTitle.value = P.title;
    this.pass(this.mFinal, toScreen ? null : this.out);
  }

  _ovlInit() {
    if (this.ovl) return;
    const W = this.W, H = this.H;
    // two attachments: the premultiplied colour, and (a/z, a) written by the overlay materials (see dandelion.js)
    this.ovl = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.msaa, depthBuffer: true, count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace });
    this.ovlAcc = [rt(W, H, { filter: THREE.NearestFilter }), rt(W, H, { filter: THREE.NearestFilter })];
    this.ovlOut = rt(W, H);
    this.targets.push(this.ovl, ...this.ovlAcc, this.ovlOut);
  }

  // the overlay objects alone (lights stay on), over transparent black, hidden by whatever of the scene is in front
  _renderOverlay(scene, camera) {
    const r = this.r;
    const mask = camera.layers.mask, bg = scene.background, ov = scene.overrideMaterial, au = r.shadowMap.autoUpdate, ac = r.autoClear;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    this.ovlDepth.material.uniforms.tDepth.value = this.scene.depthTexture;
    scene.add(this.ovlDepth);
    camera.layers.set(OVL_LAYER); scene.background = null; scene.overrideMaterial = null; r.shadowMap.autoUpdate = false; r.autoClear = true;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.ovl);
    r.render(scene, camera);
    scene.remove(this.ovlDepth);
    camera.layers.mask = mask; scene.background = bg; scene.overrideMaterial = ov; r.shadowMap.autoUpdate = au; r.autoClear = ac;
    r.setClearColor(cc, ca);
  }

  dispose() {
    for (const t of this.targets) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }
    for (const v of Object.values(this)) if (v && v.isShaderMaterial) v.dispose();
    this.quad.geometry.dispose();
  }

  read() {
    const buf = new Uint8Array(this.W * this.H * 4);
    this.r.readRenderTargetPixels(this.out, 0, 0, this.W, this.H, buf);
    return buf;
  }
}
