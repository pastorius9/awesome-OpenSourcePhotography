// Material library. Every texture is generated procedurally (textures.js).
import * as THREE from 'three';
import { woodTextures, metalTextures, ropeTextures, grainTextures, pagesTexture } from './textures.js';

const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// Assign box-projected UVs (in cm * scale) in the geometry's local space.
// The longest local axis becomes u so wood grain follows the part.
export function boxUV(geo, scale = 1 / 40, offset = [0, 0]) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, size = new THREE.Vector3(); bb.getSize(size);
  const long = size.x >= size.y && size.x >= size.z ? 0 : (size.y >= size.z ? 1 : 2);
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    // face axis = dominant normal axis; pick the two remaining axes with the long one as u
    const face = ax >= ay && ax >= az ? 0 : (ay >= az ? 1 : 2);
    const rest = [0, 1, 2].filter(a => a !== face);
    const c = [x, y, z];
    if (rest.includes(long)) { u = c[long]; v = c[rest.find(a => a !== long)]; }
    else { u = c[rest[0]]; v = c[rest[1]] + 7.3; } // end grain
    uv[i * 2] = u * scale + offset[0]; uv[i * 2 + 1] = v * scale + offset[1];
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function makeMaterials() {
  const M = {};
  // ── woods ──
  const tableWood = woodTextures({ w: 2048, h: 2048, seed: 3, planks: 7, light: [0.60, 0.40, 0.24], dark: [0.31, 0.17, 0.085], ringFreq: 20, knots: 3, rough: [0.38, 0.6], ringAmp: 0.48, warp: 1.8 });
  M.table = new THREE.MeshPhysicalMaterial({
    map: tableWood.map, roughnessMap: tableWood.roughnessMap, normalMap: tableWood.normalMap, normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 1.0, clearcoat: 0.55, clearcoatRoughness: 0.16, color: 0xffffff,
  });
  const maple = woodTextures({ w: 1024, h: 1024, seed: 21, light: [0.86, 0.70, 0.50], dark: [0.70, 0.52, 0.33], ringFreq: 34, knots: 0, rough: [0.45, 0.6], ringAmp: 0.3, warp: 1.1 });
  M.maple = new THREE.MeshPhysicalMaterial({ map: maple.map, roughnessMap: maple.roughnessMap, normalMap: maple.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 1, clearcoat: 0.3, clearcoatRoughness: 0.3 });
  const walnut = woodTextures({ w: 1024, h: 1024, seed: 9, light: [0.40, 0.25, 0.15], dark: [0.20, 0.11, 0.06], ringFreq: 30, knots: 1, rough: [0.35, 0.55], ringAmp: 0.4, warp: 1.3 });
  M.walnut = new THREE.MeshPhysicalMaterial({ map: walnut.map, roughnessMap: walnut.roughnessMap, normalMap: walnut.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 1, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const beech = woodTextures({ w: 1024, h: 1024, seed: 33, light: [0.93, 0.76, 0.56], dark: [0.80, 0.59, 0.39], ringFreq: 26, knots: 0, rough: [0.4, 0.55], ringAmp: 0.32, warp: 0.9 });
  M.beech = new THREE.MeshPhysicalMaterial({ map: beech.map, roughnessMap: beech.roughnessMap, normalMap: beech.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 1, clearcoat: 0.4, clearcoatRoughness: 0.12 });
  M.ply = M.maple;

  // ── metals ──
  const brushed = metalTextures({ seed: 7, base: 0.28, var_: 0.14, scratches: 30 });
  const polished = metalTextures({ seed: 8, base: 0.12, var_: 0.06, brush: 0.4, scratches: 12 });
  const rough = metalTextures({ seed: 9, base: 0.42, var_: 0.2, brush: 0.2, scratches: 60 });
  for (const t of [brushed, polished, rough]) for (const k in t) t[k].repeat.set(1, 1);
  M.brass = new THREE.MeshPhysicalMaterial({ color: lin(0.90, 0.72, 0.40), metalness: 1, roughness: 1, roughnessMap: polished.roughnessMap, normalMap: polished.normalMap, normalScale: new THREE.Vector2(0.15, 0.15) });
  M.brassBrushed = new THREE.MeshPhysicalMaterial({ color: lin(0.88, 0.70, 0.40), metalness: 1, roughness: 1, roughnessMap: brushed.roughnessMap, normalMap: brushed.normalMap, normalScale: new THREE.Vector2(0.2, 0.2), anisotropy: 0.5 });
  M.copper = new THREE.MeshPhysicalMaterial({ color: lin(0.93, 0.58, 0.44), metalness: 1, roughness: 1, roughnessMap: polished.roughnessMap, normalMap: polished.normalMap, normalScale: new THREE.Vector2(0.1, 0.1), clearcoat: 0.0 });
  M.chrome = new THREE.MeshStandardMaterial({ color: lin(0.96, 0.96, 0.97), metalness: 1, roughness: 0.035 });
  M.steel = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.87, 0.89), metalness: 1, roughness: 0.16 });
  M.darkSteel = new THREE.MeshStandardMaterial({ color: lin(0.36, 0.37, 0.4), metalness: 1, roughness: 0.38 });
  M.tin = new THREE.MeshPhysicalMaterial({ color: lin(0.78, 0.80, 0.82), metalness: 1, roughness: 1, roughnessMap: rough.roughnessMap, normalMap: rough.normalMap, normalScale: new THREE.Vector2(0.25, 0.25) });
  M.gold = new THREE.MeshStandardMaterial({ color: lin(1.0, 0.80, 0.42), metalness: 1, roughness: 0.22 });
  M.alu = (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.26, anisotropy: 0.7, anisotropyRotation: 0, roughnessMap: brushed.roughnessMap });

  // ── plastics / paints ──
  const plasticGrain = grainTextures({ seed: 5, base: 0.5, amp: 0.25, scale: 30, normal: 0.06 });
  M.dominoBlack = new THREE.MeshPhysicalMaterial({ color: lin(0.035, 0.035, 0.04), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, normalMap: plasticGrain.normalMap, normalScale: new THREE.Vector2(0.15, 0.15) });
  M.dominoColor = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, normalMap: plasticGrain.normalMap, normalScale: new THREE.Vector2(0.1, 0.1) });
  M.bakelite = new THREE.MeshPhysicalMaterial({ color: lin(0.12, 0.05, 0.025), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
  M.ivory = new THREE.MeshPhysicalMaterial({ color: lin(0.93, 0.89, 0.80), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.1 });
  M.cord = new THREE.MeshPhysicalMaterial({ color: lin(0.12, 0.09, 0.07), roughness: 0.7, sheen: 1, sheenColor: lin(0.4, 0.3, 0.25), sheenRoughness: 0.5 });

  // ── fabrics / paper ──
  const rope = ropeTextures();
  rope.map.repeat.set(1, 1);
  M.rope = new THREE.MeshPhysicalMaterial({ map: rope.map, normalMap: rope.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.85, sheen: 1, sheenColor: lin(0.7, 0.6, 0.45), sheenRoughness: 0.6 });
  const cloth = grainTextures({ seed: 12, base: 0.85, amp: 0.1, scale: 60, normal: 0.8, weave: 0.6 });
  M.bookCloth = (c) => new THREE.MeshPhysicalMaterial({ color: lin(...c), roughness: 1, roughnessMap: cloth.roughnessMap, normalMap: cloth.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), sheen: 0.6, sheenColor: lin(...c.map(v => Math.min(1, v * 1.8 + 0.1))), sheenRoughness: 0.5 });
  M.pages = new THREE.MeshStandardMaterial({ map: pagesTexture(), roughness: 0.85 });
  M.felt = new THREE.MeshPhysicalMaterial({ color: lin(0.45, 0.07, 0.06), roughness: 1, sheen: 1, sheenColor: lin(0.9, 0.3, 0.25), sheenRoughness: 0.35 });
  M.paper = new THREE.MeshStandardMaterial({ color: lin(0.92, 0.89, 0.82), roughness: 0.9 });

  // ── glass ──
  M.glassSheet = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, specularIntensity: 1, depthWrite: false, envMapIntensity: 1.4 });
  M.bulbGlass = new THREE.MeshPhysicalMaterial({ color: lin(1.0, 0.93, 0.8), metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide });

  // ── room ──
  M.plaster = new THREE.MeshStandardMaterial({ color: lin(0.55, 0.50, 0.45), roughness: 0.95 });
  M.darkWall = new THREE.MeshStandardMaterial({ color: lin(0.16, 0.14, 0.13), roughness: 0.9 });

  // shared helper textures for UV scaling of anisotropic / brushed parts
  M._tex = { brushed, polished, rough, plasticGrain };
  return M;
}

// Domino material whose -z face (the face that ends up facing the sky after a fall) is painted
// with the instance colour, while the body keeps `bodyColor`.
export function paintedFaceMaterial(base, bodyColor) {
  const m = base.clone();
  m.color.set(1, 1, 1); // the body colour comes from uBody, the painted face from the instance colour
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBody = { value: bodyColor };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nuniform vec3 uBody;')
      .replace('#include <color_fragment>', `
        #if defined( USE_COLOR )
          float paintF = 1.0 - smoothstep( -0.75, -0.55, vObjN.z );
          diffuseColor.rgb *= mix( uBody, vColor.rgb, paintF );
        #endif`);
  };
  m.customProgramCacheKey = () => 'paintedFace';
  return m;
}
