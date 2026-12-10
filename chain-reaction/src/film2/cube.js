// The sugar cube: a slightly rounded 1.5 cm cube of packed crystals (sparkling, translucent-looking edges).
// caramel (0..1) turns it into the scorched, glossy, glowing lump that comes back from space.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NOISE_GLSL } from './glsl.js';

export function makeCube(size = 1) {
  const geo = new RoundedBoxGeometry(size, size, size, 4, size * 0.07);
  const U = { uCaramel: { value: 0 }, uGlow: { value: 0 }, uSize: { value: size } };
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.93, 0.93, 0.91), roughness: 0.62, sheen: 0.6, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.4, clearcoat: 0.0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vCP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position;');
    sh.fragmentShader = 'uniform float uCaramel, uGlow, uSize; varying vec3 vCP;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */`
        vec3 cp = vCP / uSize;
        // detail fades out once its cells shrink below a pixel (distant cubes stay clean instead of fizzing)
        float cpx = length(fwidth(cp));
        float lod46 = 1.0 - smoothstep(0.15, 0.5, cpx * 46.0), lod70 = 1.0 - smoothstep(0.15, 0.5, cpx * 70.0);
        float grain = mix(0.5, vnoise3(cp * 46.0), lod46);
        float spark = smoothstep(0.80, 0.97, h13(floor(cp * 70.0))) * lod70;
        vec3 sugar = vec3(0.92, 0.915, 0.90) * (0.86 + 0.14 * grain);
        vec3 car = mix(vec3(0.42, 0.17, 0.035), vec3(0.16, 0.05, 0.012), smoothstep(0.3, 0.8, grain + 0.3 * fbm3(cp * 6.0, 3)));
        diffuseColor.rgb = mix(sugar, car, uCaramel);
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.6 - 0.45 * spark, 0.16, uCaramel);')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        {
          vec3 cp2 = vCP / uSize * 40.0;
          vec3 gn = vec3(vnoise3(cp2) - 0.5, vnoise3(cp2 + 7.1) - 0.5, vnoise3(cp2 + 3.3) - 0.5);
          vec3 cp3 = vCP / uSize * 14.0;
          vec3 gc = vec3(vnoise3(cp3) - 0.5, vnoise3(cp3 + 2.7) - 0.5, vnoise3(cp3 + 5.1) - 0.5);
          float npx = length(fwidth(vCP / uSize));
          float l40 = 1.0 - smoothstep(0.15, 0.5, npx * 40.0), l14 = 1.0 - smoothstep(0.15, 0.5, npx * 14.0);
          normal = normalize(normal + (1.0 - 0.7 * uCaramel) * (0.9 * l40 * (gn - normal * dot(gn, normal)) + 0.35 * l14 * (gc - normal * dot(gc, normal))));
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        #include <emissivemap_fragment>
        totalEmissiveRadiance += uGlow * vec3(1.0, 0.38, 0.08) * (2.0 + 6.0 * fbm3(vCP / uSize * 5.0, 3)) * (0.5 + 0.5 * uGlow);
        // light scattered through the crystals: a faint self-glow at grazing angles
        totalEmissiveRadiance += (1.0 - uCaramel) * vec3(0.02) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
      `);
  };
  mat.customProgramCacheKey = () => 'sugarcube3';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return { mesh, U };
}
