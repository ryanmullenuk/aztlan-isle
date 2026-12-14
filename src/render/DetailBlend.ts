import * as THREE from 'three';

/** One clock per LOD sweep. Opaque, complementary coverage keeps depth and
 * sorting intact, including where the two surfaces are exactly coplanar. */
export const DETAIL_SECONDS = .25;
export const coverageGLSL = `
  float detailRank(vec2 pixel) {
    vec2 q = mod(floor(pixel), 4.0);
    vec2 low = mod(q, 2.0), high = floor(q * .5);
    float a = 2.0 * abs(low.x - low.y) + low.y;
    float b = 2.0 * abs(high.x - high.y) + high.y;
    return (4.0 * a + b + .5) / 16.0;
  }`;

export class DetailBlend {
  readonly progress = { value: 1 };
  private variants = new Map<string, THREE.MeshStandardMaterial>();

  advance(remaining: number): void {
    this.progress.value = THREE.MathUtils.smoothstep(1 - remaining / DETAIL_SECONDS, 0, 1);
  }

  /** For instanced trees the red multiplier is normally below 1.2. Offsets
   * of 2 and 4 tag the outgoing and incoming copies without another buffer. */
  material(base: THREE.MeshStandardMaterial, mode: 'trees' | 'in' | 'out'): THREE.MeshStandardMaterial {
    const key = base.uuid + mode;
    const cached = this.variants.get(key);
    if (cached) return cached;
    const mat = base.clone();
    mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-detail-' + mode;
    mat.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer);
      shader.uniforms.uDetail = this.progress;
      if (mode === 'trees') {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nflat out float vDetail;')
          .replace('#include <color_vertex>', `#include <color_vertex>
            vDetail = 0.0;
            #ifdef USE_INSTANCING_COLOR
              vDetail = floor(instanceColor.r * .5);
              vColor.r -= 2.0 * vDetail * color.r;
            #endif`);
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uDetail;
          ${mode === 'trees' ? 'flat in float vDetail;' : ''}
          ${coverageGLSL}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          ${mode === 'trees' ? 'if (vDetail > .5 && ((detailRank(gl_FragCoord.xy) < uDetail) != (vDetail > 1.5))) discard;'
            : 'if (detailRank(gl_FragCoord.xy) ' + (mode === 'in' ? '>=' : '<') + ' uDetail) discard;'}`);
    };
    this.variants.set(key, mat);
    return mat;
  }
}
