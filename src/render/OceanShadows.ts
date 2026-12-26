import * as THREE from 'three';
import { SEA_SURFACE } from '../water/Water';

const patched = new WeakSet<THREE.Material>();
/** Projected shadows keep their land contrast, soften in the shallows and vanish below 1.5 units. */
export function oceanShadowStrength(y: number): number {
  const depth = Math.max(0, SEA_SURFACE - y);
  return (1 - THREE.MathUtils.smoothstep(depth, 0, .3) * .55) * (1 - THREE.MathUtils.smoothstep(depth, .25, 1.5));
}

// r186 uses a comparison sampler. Estimate blocker separation in three depth
// bands rather than binding the sun map a second time as an unfiltered texture.
// The directional shadow frustum spans 399 world units (see Lighting).
const contactChunk = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  'float radius = shadowRadius * texelSize.x;',
  `float radius = shadowRadius * texelSize.x;
   if (uContactSun > 0.0) {
     float coverage = 0.0, separation = 0.0;
     for (int j = 0; j < 4; ++j) {
       vec2 probe = shadowCoord.xy + vogelDiskSample(j, 4, 0.7) * radius * .78;
       coverage += 1.0 - texture(shadowMap, vec3(probe, shadowCoord.z));
       separation += .45 * (1.0 - texture(shadowMap, vec3(probe, shadowCoord.z - .75 / 399.0)));
       separation += .55 * (1.0 - texture(shadowMap, vec3(probe, shadowCoord.z - 3.0 / 399.0)));
     }
     float distant = separation / max(coverage, .25);
     radius = mix(radius, mix(.85 * texelSize.x, radius * 1.28, distant), uContactSun);
   }`
);

export function patchOceanShadows(mat: THREE.MeshStandardMaterial, contact = { value: 0 }): void {
  if (patched.has(mat)) return;
  patched.add(mat);
  const previous = mat.onBeforeCompile, cacheKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer);
    // A copy of an already-patched material (a fading copy of a plant material) inherits the
    // patch: adding it again would declare everything twice and the shader would not compile.
    if (shader.vertexShader.includes('vOceanShadowY')) return;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vOceanShadowY;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 oceanShadowWorld = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          oceanShadowWorld = batchingMatrix * oceanShadowWorld;
        #endif
        #ifdef USE_INSTANCING
          oceanShadowWorld = instanceMatrix * oceanShadowWorld;
        #endif
        vOceanShadowY = (modelMatrix * oceanShadowWorld).y;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying float vOceanShadowY;
      float oceanShadowStrength() {
        float depth = max(0.0, ${SEA_SURFACE} - vOceanShadowY);
        return (1.0 - smoothstep(0.0, 0.3, depth) * 0.55) * (1.0 - smoothstep(0.25, 1.5, depth));
      }`);
    shader.uniforms.uContactSun = contact;
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',
      'uniform float uContactSun;\n' + contactChunk);
    // A material that already expanded the light chunk (the terrain, to fade its shadow map's edge)
    // has no include left to swap, so expand it first and patch the lines themselves.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
      .replace(/directLight\.color \*= ([^;]+);/g,
        (_match, factor: string) => `directLight.color *= mix(1.0, (${factor}), oceanShadowStrength());`);
  };
  mat.customProgramCacheKey = () => `${cacheKey}-ocean-shadow-fade-v2`;
  mat.needsUpdate = true;
}

export function fadeOceanShadows(scene: THREE.Object3D, contact?: THREE.IUniform<number>): void {
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.receiveShadow) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (mat instanceof THREE.MeshStandardMaterial) patchOceanShadows(mat, contact);
    }
  });
}
