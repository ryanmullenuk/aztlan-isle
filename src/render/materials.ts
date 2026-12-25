import * as THREE from 'three';
import { islandDetailTexture } from '../terrain/groundDetail';
import { barkTexture } from './Bark';
import { leafDetail } from './LeafDetail';
import { FOLIAGE_FX } from './FoliageReactions';
import { GROUND_FX, TRAMPLERS } from '../terrain/groundFx';

/** Uniforms shared by every patched material, updated once per frame. */
export const FX = {
  uSurfaceDetail: { value: 1 },
  uTime: { value: 0 },
  uWind: { value: 1 },
  /** Sun direction in view space (towards the sun). */
  uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 0.85, 0.6) },
  uSunI: { value: 3 },
  /** 0..1 night factor, for emissive torch flames. */
  uNight: { value: 0 },
  /** Camera and look-at point, and how zoomed in the view is (0 far → 1 close), for fading trees in the way. */
  uCamPos: { value: new THREE.Vector3() },
  uFocus: { value: new THREE.Vector3() },
  uCut: { value: 0 },
};

/**
 * Trees that stand between the camera and what it's looking at dither to semi-transparent,
 * but only when zoomed in (fully solid when zoomed out).
 */
function patchSeeThrough(mat: THREE.MeshStandardMaterial, key: string, amount = 0.42, fade = false): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.uniforms.uCamPos = FX.uCamPos;
    shader.uniforms.uFocus = FX.uFocus;
    shader.uniforms.uCut = FX.uCut;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSeeW;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 sw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sw = instanceMatrix * sw;
          #endif
          vSeeW = (modelMatrix * sw).xyz;
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uCamPos; uniform vec3 uFocus; uniform float uCut; varying vec3 vSeeW;
        float seeBayer(vec2 p) {
          vec2 q = mod(floor(p), 4.0);
          float a = mod(q.x + q.y * 2.0, 4.0), b = mod(q.x * 2.0 + q.y * 3.0, 4.0);
          return (a * 4.0 + b + 0.5) / 16.0;
        }`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (uCut > 0.01) {
          vec3 ab = uFocus - uCamPos;
          float L = length(ab);
          vec3 dir = ab / L;
          vec3 ap = vSeeW - uCamPos;
          float s = dot(ap, dir);
          float r = length(ap - dir * s);
          float inTube = (1.0 - smoothstep(2.6, 4.4, r)) * step(0.0, s) * (1.0 - smoothstep(L - 0.5, L + 1.5, s));
          ${fade ? `seeFade = inTube * uCut * ${amount.toFixed(2)};` : `if (seeBayer(gl_FragCoord.xy) < inTube * uCut * ${amount.toFixed(2)}) discard;`}
        }`
      );
    if (fade) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_fragment>', 'float seeFade = 0.0;\n#include <clipping_planes_fragment>')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - seeFade;');
    }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

let canopy: THREE.MeshStandardMaterial | null = null;
/**
 * Canopy roofs and awnings (the Great Hall, the Healing Centre): where they stand between the
 * camera and what it looks at when zoomed in, they fade smoothly to see-through (not dithered
 * like trees), so the people under them show. Drawn as transparent; see setCanopyFade().
 */
export function canopyMaterial(): THREE.MeshStandardMaterial {
  if (!canopy) {
    canopy = patchSeeThrough(patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, transparent: true }), 0.35, false), 'canopy-rigid', 0.6, true);
  }
  return canopy;
}
/** Canopies only skip the depth buffer while they can fade, so what is under them still gets its shading and focus. */
export function setCanopyFade(cut: number): void {
  if (canopy) canopy.depthWrite = cut <= 0.01;
}

let tree: THREE.MeshStandardMaterial | null = null;
/** Flat facets with a restrained green-black silhouette, in the existing tree draw call. */
function patchTreeStyle(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.flatShading = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uBark = { value: barkTexture() };
    shader.uniforms.uLeafTile = { value: leafDetail() };
    // Keep the interpolated model normal for the silhouette while the lighting
    // uses flat face normals. Otherwise whole grazing facets turn into black bands.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTreeEdgeNormal; varying vec2 vLeafUV;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vLeafUV = aVeg.y > .5 ? (position.xz + position.y * vec2(0.41, -0.60)) * 0.25
          : vec2(position.x + .73 * position.z, position.y * .53);
        #ifdef USE_INSTANCING_COLOR
          // Restore normal bark tint and map leaf brightness to rose and blush.
          if (instanceColor.b > 1.5) {
            vColor.b -= 2.0 * color.b;
            float lightness = smoothstep(0.025, 0.62, vColor.g);
            vec3 bloom = mix(vec3(0.22, 0.018, 0.065), vec3(1.0, 0.42, 0.58), lightness);
            bloom += vec3(0.0, 0.25, 0.15) * smoothstep(0.60, 0.95, vColor.g);
            vColor.rgb = mix(vColor.rgb, bloom, aVeg.y);
          }
        #endif`)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvTreeEdgeNormal = normalize(transformedNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uBark; uniform sampler2D uLeafTile; uniform float uSurfaceDetail; varying vec3 vTreeEdgeNormal; varying vec2 vLeafUV;')
      .replace('#include <opaque_fragment>', `
        {
          if (uSurfaceDetail > 0.0 && vLeaf < .5) {
            vec2 bark = texture2D(uBark, vLeafUV).rg;
            float moss = smoothstep(.6, .86, bark.y) * (1. - smoothstep(.05, .65, vLeafUV.y));
            vec3 tint = mix(vec3(1.), vec3(.73, 1.27, .61), moss);
            outgoingLight *= mix(vec3(1.), tint * (.5 + bark.x), uSurfaceDetail);
          } else if (uSurfaceDetail > 0.0) {
            // The mip chain averages to 113/255. Subtract it to keep
            // the same canopy brightness when the detail fades.
            float dapple = texture2D(uLeafTile, vLeafUV).r - .444;
            // Cooler recesses and warm lit edges, filtered to a neutral tint at distance.
            outgoingLight *= 1.0 + vLeaf * uSurfaceDetail * dapple * vec3(1.59, 1.21, .84);
          }
          float facing = abs(dot(normalize(vTreeEdgeNormal), normalize(vViewPosition)));
          float edge = 1.0 - smoothstep(0.06, 0.24, facing);
          // Fade tiny distant outlines so a zoomed-out forest stays green.
          float distanceToEye = length(vViewPosition);
          float nearby = 1.0 - smoothstep(45.0, 110.0, distanceToEye);
          // Small leaf facets flicker as their dark edges fall below a pixel.
          float leafInk = 0.32 * (1.0 - smoothstep(10.0, 42.0, distanceToEye));
          float ink = edge * nearby * mix(0.28, leafInk, vLeaf);
          outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.22, 0.30, 0.24), ink);
        }
        #include <opaque_fragment>`);
  };
  return mat;
}

// Only fine instances pay for contact. Use the same nearby feet as grass and flowers.
const contactTrees = new Map<boolean, THREE.MeshStandardMaterial>();
export function contactTreeMaterial(double: boolean): THREE.MeshStandardMaterial {
  const cached = contactTrees.get(double);
  if (cached) return cached;
  const base = double ? treeMaterialDouble() : treeMaterial();
  const mat = base.clone();
  mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-contact-canopy-v1';
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.uniforms.uTramplers = GROUND_FX.uTramplers;
    Object.assign(shader.uniforms,FOLIAGE_FX);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uTramplers[${TRAMPLERS}];
        uniform int uCanopyCount;
        uniform vec4 uCanopyContacts[6];
        uniform vec3 uCanopyOffsets[6];`)
      .replace('#include <project_vertex>', `
        #ifdef USE_INSTANCING
          if (uCanopyCount > 0 && aVeg.x > 0.01) {
            vec3 at = (instanceMatrix * vec4(transformed,1.0)).xyz;
            vec3 displacement = vec3(0.0);
            for (int i=0;i<6;++i) {
              if (i>=uCanopyCount) break;
              vec4 contact = uCanopyContacts[i];
              float influence = max(0.0,1.0-distance(at,contact.xyz)/contact.w);
              displacement += uCanopyOffsets[i] * influence * influence;
            }
            mat3 frame = mat3(instanceMatrix);
            transformed += (displacement * frame) * min(1.0,aVeg.x*2.5) / max(0.2,dot(frame[0],frame[0]));
          }
          if (aVeg.y > 0.5 && position.y < 1.25) {
            vec3 here = (instanceMatrix * vec4(transformed, 1.0)).xyz;
            vec2 push = vec2(0.0);
            for (int i = 0; i < ${TRAMPLERS}; ++i) {
              vec4 foot = uTramplers[i];
              vec3 d = here - foot.xyz;
              d.y *= 0.47;
              push += d.xz * max(0.0, foot.w * 1.55 - dot(d,d));
            }
            // Transform the world push back to the rotated, uniformly scaled tree.
            mat3 basis = mat3(instanceMatrix);
            vec3 local = vec3(push.x, 0.0, push.y) * basis;
            transformed += local * (0.42 * smoothstep(0.0, 0.18, aVeg.x)
              * (1.0 - smoothstep(0.7, 1.25, position.y)) / max(0.2, dot(basis[0], basis[0])));
          }
        #endif
        #include <project_vertex>`);
  };
  contactTrees.set(double, mat);
  return mat;
}

/** Stylised tree material, retaining wind and the close-up see-through effect. */
export function treeMaterial(): THREE.MeshStandardMaterial {
  if (!tree) tree = patchSeeThrough(patchTreeStyle(patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), 0.12)), 'tree-faceted-outline-v1');
  return tree;
}
let treeDouble: THREE.MeshStandardMaterial | null = null;
export function treeMaterialDouble(): THREE.MeshStandardMaterial {
  if (!treeDouble) treeDouble = patchSeeThrough(patchTreeStyle(patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }), 0.12)), 'tree-double-faceted-outline-v1');
  return treeDouble;
}

/**
 * Patches a MeshStandardMaterial with:
 *  - wind sway driven by the `aVeg.x` attribute (0 = rigid),
 *  - sunlight glowing through foliage from behind (`aVeg.y` = leaf flag),
 *  - a warm rim light on the tops of shapes (tree crowns, thatch, rock tops).
 */
export function patchStylised(mat: THREE.MeshStandardMaterial, rim = 0.35, sway = true): THREE.MeshStandardMaterial {
  // Buildings hold still: their flags, crops and potted plants are part of the design.
  if (!sway) mat.customProgramCacheKey = () => 'stylised-rigid';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, FX);
    shader.uniforms.uRim = { value: rim };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aVeg;
        uniform float uTime;
        uniform float uWind;
        varying float vLeaf;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeaf = aVeg.y;
        if (${sway ? 'aVeg.x > 0.0 && uWind > 0.0' : 'false'}) {
          #ifdef USE_INSTANCING
            vec3 org = instanceMatrix[3].xyz;
          #else
            vec3 org = modelMatrix[3].xyz;
          #endif
          float ph = org.x * 0.21 + org.z * 0.17;
          float s = aVeg.x * uWind;
          transformed.x += (sin(uTime * 1.5 + ph) * 0.07 + sin(uTime * 3.3 + ph * 2.3) * 0.022) * s;
          transformed.z += (cos(uTime * 1.2 + ph * 1.3) * 0.05 + sin(uTime * 2.7 + ph) * 0.018) * s;
          transformed.y += sin(uTime * 2.1 + ph) * 0.012 * s;
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunView;
        uniform vec3 uSunCol;
        uniform float uSunI;
        uniform float uRim;
        varying float vLeaf;`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 Vv = normalize(vViewPosition);
          // Sun behind the foliage relative to the viewer: light glows through.
          float back = pow(clamp(dot(-Vv, uSunView), 0.0, 1.0), 3.0);
          float wrap = clamp(0.5 - dot(normal, uSunView) * 0.5, 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * uSunCol * uSunI * vLeaf * (back * 0.35 + wrap * 0.06);
          // Warm rim on top edges.
          float rimF = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 3.0);
          float upF = clamp(dot(normal, uSunView) * 0.5 + 0.5, 0.0, 1.0);
          // Foliage gets a softer rim tinted by its own green, so sunlit crowns stay leafy instead of
          // washing out pale.
          vec3 rimCol = mix(uSunCol, uSunCol * diffuseColor.rgb * 2.2, vLeaf * 0.7);
          outgoingLight += rimCol * rimF * upF * uRim * 0.18 * uSunI * (0.5 - 0.25 * vLeaf);
        }
        #include <opaque_fragment>`
      );
  };
  return mat;
}

let shared: THREE.MeshStandardMaterial | null = null;
/** The one material used by all merged, vertex-coloured models (vegetation, rocks, buildings, creatures). */
export function stylisedMaterial(): THREE.MeshStandardMaterial {
  if (!shared) {
    shared = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
  }
  return shared;
}

/**
 * Procedural surface "skin" for building meshes, keyed off the vertex colour and world-space
 * position / normal so adobe, stone, timber and thatch read as hand-made:
 *  - all surfaces: two-scale blotchy value noise (grime), faint rain streaks on walls, and a soft
 *    darkening near the building's base (base height = the mesh's model-matrix origin, which for
 *    building meshes sits on the ground);
 *  - warm, light adobe walls: running-bond mud-brick courses (0.16 x 0.08) with thin mortar and a
 *    per-brick tint, partly covered by irregular smooth mud-plaster patches;
 *  - pale plaster / cream: mostly plastered, with faint brick courses showing through;
 *  - grey stone: chunkier block joints on walls (0.3 x 0.18) and flagstones on tops, plus speckle;
 *  - thatch (the aVeg leaf flag 0.2, or straw colours): fine striations down the slope;
 *  - timber browns: faint grain.
 * Fine detail fades out with camera distance and screen-space texel size to avoid moiré.
 * All tuning is in perceptual (≈sRGB) terms and converted to a linear multiplier at the end.
 */
/**
 * The hand-made wander of building walls (see patchBuilding): noise functions, and the shift of
 * `transformed` (model-local, the building's own matrix in modelMatrix). Shared with anything
 * drawn on a building apart from its model (its pools and fountains) so the two move as one.
 */
export const HANDMADE_NOISE_GLSL = /* glsl */ `
        float bvHash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        float bvNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(bvHash(i), bvHash(i + vec3(1, 0, 0)), u.x), mix(bvHash(i + vec3(0, 1, 0)), bvHash(i + vec3(1, 1, 0)), u.x), u.y),
            mix(mix(bvHash(i + vec3(0, 0, 1)), bvHash(i + vec3(1, 0, 1)), u.x), mix(bvHash(i + vec3(0, 1, 1)), bvHash(i + vec3(1, 1, 1)), u.x), u.y),
            u.z);
        }`;
export const HANDMADE_LEAN_GLSL = /* glsl */ `{
          vec3 bs = vec3(modelMatrix[3].x, 0.0, modelMatrix[3].z) * 0.37;
          float hgt = max(transformed.y, 0.0);
          float up = smoothstep(0.02, 0.45, hgt);
          vec3 lp = transformed + bs;
          vec2 lean = vec2(bvNoise(lp * 0.55 + 3.1), bvNoise(lp * 0.55 + 17.3)) - 0.5;
          vec2 wav = vec2(bvNoise(lp * 2.3 + 8.7), bvNoise(lp * 2.3 - 4.2)) - 0.5;
          // Finer still: corners knocked and courses out of line, a few centimetres each way.
          vec3 chip = vec3(bvNoise(lp * 6.1 + 1.7), bvNoise(lp * 6.1 + 12.9), bvNoise(lp * 6.1 - 7.3)) - 0.5;
          transformed.xz += lean * 0.092 * min(hgt, 2.6) + wav * 0.075 * up + chip.xz * 0.029 * up;
          transformed.y += (bvNoise(lp * 1.4 + 21.0) - 0.5) * 0.092 * up + chip.y * 0.022 * up;
}`;

function patchBuilding(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBldW;
        varying vec3 vBldN;
        varying float vBldBase;
        ${HANDMADE_NOISE_GLSL}`
      )
      .replace(
        '#include <project_vertex>',
        `#ifndef USE_INSTANCING
        // Hand-built, not machined: walls lean a little this way and that, rooflines and parapets
        // sag and hump, and long faces wander. A smooth field over the model's own coordinates (so
        // touching parts move together and nothing cracks open), seeded by where the building
        // stands, growing with height so the footings stay planted. Plants and anything that sways
        // in the wind are left alone (so leaves stay on their stems).
        if (aVeg.x == 0.0 && aVeg.y < 0.5) {
          ${HANDMADE_LEAN_GLSL}
        }
        #endif
        #include <project_vertex>
        {
          vec4 bw = vec4(transformed, 1.0);
          vec3 bn = objectNormal;
          #ifdef USE_INSTANCING
            bw = instanceMatrix * bw;
            bn = mat3(instanceMatrix) * bn;
            vBldBase = (modelMatrix * instanceMatrix[3]).y;
          #else
            vBldBase = modelMatrix[3].y;
          #endif
          vBldW = (modelMatrix * bw).xyz;
          vBldN = mat3(modelMatrix) * bn;
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBldW;
        varying vec3 vBldN;
        varying float vBldBase;
        float bHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float bNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(bHash(i), bHash(i + vec2(1.0, 0.0)), u.x), mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        // Hand-laid block courses. x = mortar coverage (0..1), y and w = per-block randoms, z = distance
        // to the nearest joint. Courses wander and differ in height, every course has its own block
        // length and every joint is nudged, blocks are a little out of square with rounded, chipped
        // arrises, and the mortar fattens and thins along the joints.
        vec4 bBlocks(vec2 p, vec2 size, float mortarW, float pw, out float bevel) {
          vec2 q = p / size;
          q.y += (bNoise(vec2(q.x * 0.23, 3.7)) - 0.5) * 0.6;
          q.y += (bNoise(vec2(1.9, q.y * 0.41)) - 0.5) * 0.7;
          float row = floor(q.y);
          float len = mix(0.7, 1.35, bHash(vec2(row, 2.9)));
          q.x = q.x / len + bHash(vec2(row, 7.13)) * 3.0;
          q.x += (bNoise(vec2(q.x * 0.9, row * 1.7)) - 0.5) * 0.55;
          vec2 id = vec2(floor(q.x), row);
          vec2 f = fract(q);
          float r1 = bHash(id + vec2(3.7, 11.1)), r2 = bHash(id + vec2(9.2, 1.3));
          f.y += (f.x - 0.5) * (r2 - 0.5) * 0.3;
          vec2 sz = size * vec2(len, 1.0);
          vec2 e = min(f, 1.0 - f) * sz;
          float cr = mix(0.25, 0.6, r1) * min(sz.x, sz.y) * 0.35;
          float d = min(min(e.x, e.y), cr - length(max(vec2(cr) - e, 0.0)));
          d += (bNoise(p * 38.0 + r1 * 17.0) - 0.5) * size.y * 0.16;
          float mw = mortarW * mix(0.55, 1.9, bNoise(p * 7.0 + 2.3));
          // The top lip catches light, the recessed lower edge stays in shadow.
          // Reuse joint distances so the relief follows every chipped course.
          float lip = 1.0 - smoothstep(mw, mw + size.y * 0.17 + pw, d);
          bevel = lip * smoothstep(0.0, mw + pw, d) * (f.y - 0.5) * 2.0;
          return vec4(1.0 - smoothstep(mw, mw + pw * 1.5, d), r1, d, r2);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 bc = diffuseColor.rgb;
          vec3 sc = pow(max(bc, vec3(0.0)), vec3(1.0 / 2.2));
          float mx = max(sc.r, max(sc.g, sc.b)), mn = min(sc.r, min(sc.g, sc.b));
          float sat = (mx - mn) / max(mx, 1e-3);
          float val = mx;
          // 0 = red .. 1 = yellow, meaningful for warm colours (r >= g >= b).
          float hueW = clamp((sc.g - sc.b) / max(sc.r - sc.b, 1e-3), 0.0, 1.0);
          float warm = step(sc.b, sc.g) * step(sc.g, sc.r);

          vec3 n = normalize(vBldN);
          float ny = abs(n.y);
          float wallW = 1.0 - smoothstep(0.4, 0.55, ny);
          float topW = smoothstep(0.85, 0.95, n.y);
          // Horizontal tangent of the face, so courses run along any wall (and down any roof slope).
          float nl = length(n.xz);
          vec2 tH = nl > 1e-3 ? vec2(-n.z, n.x) / nl : vec2(1.0, 0.0);
          float uT = dot(vBldW.xz, tH);
          vec2 suv = ny > 0.55 ? vBldW.xz : vec2(uT, vBldW.y);

          // Detail fades: distance to camera, and the world size of a screen pixel.
          float pw = length(fwidth(vBldW));
          float dFade = 1.0 - smoothstep(13.0, 39.0, length(vBldW - cameraPosition));
          float fadeFine = dFade * (1.0 - smoothstep(0.012, 0.03, pw));
          float fadeStone = dFade * (1.0 - smoothstep(0.02, 0.05, pw));
          float fadeMicro = dFade * (1.0 - smoothstep(0.007, 0.018, pw));

          // Leave foliage (crops, potted plants) alone.
          float wAll = 1.0 - smoothstep(0.5, 0.9, vLeaf);

          // Material classes from the vertex colour.
          float thatchFlag = step(0.05, vLeaf) * (1.0 - step(0.6, vLeaf));
          // Thatch is explicitly marked by the model. Ochre stone must not acquire straw fibres.
          float thatchW = thatchFlag;
          float grey = 1.0 - smoothstep(0.22, 0.28, sat);
          float plasterW = grey * smoothstep(0.84, 0.9, val) * step(sc.b, sc.r);
          float sandstoneW = warm * smoothstep(0.62, 0.76, val) * smoothstep(0.42, 0.55, hueW) * (1.0 - smoothstep(0.48, 0.58, sat));
          float stoneW = max(grey * smoothstep(0.4, 0.48, val) * (1.0 - smoothstep(0.82, 0.88, val)), sandstoneW) * (1.0 - thatchW);
          float adobeW = warm * (1.0 - thatchW) * (1.0 - stoneW) * smoothstep(0.72, 0.8, val) * smoothstep(0.2, 0.28, sat) * smoothstep(0.28, 0.34, hueW) * (1.0 - smoothstep(0.58, 0.64, hueW));
          float woodW = warm * (1.0 - thatchW) * (1.0 - smoothstep(0.66, 0.72, val)) * smoothstep(0.3, 0.4, sat) * smoothstep(0.12, 0.2, val);

          // Perceptual brightness multiplier.
          float n1 = bNoise(suv * 2.2 + 17.0);
          float n2 = bNoise(suv * 6.5 - 5.0);
          float m = 1.0 + ((n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.045) * wAll;
          float st = bNoise(vec2(suv.x * 9.0, suv.y * 0.7));
          m *= 1.0 - smoothstep(0.62, 0.95, st) * 0.025 * wallW * wAll;
          float hb = vBldW.y - vBldBase;
          m *= mix(1.0, mix(0.84, 1.0, smoothstep(-0.02, 0.3, hb)), (wallW * 0.85 + 0.15) * wAll);
          float desat = 0.0;
          // Hairline cracks wandering across walls here and there, and damp stains low down.
          float ck = abs(bNoise(suv * vec2(2.6, 1.6) + 40.0) - 0.5);
          float crack = (1.0 - smoothstep(0.004, 0.012 + pw * 0.6, ck)) * smoothstep(0.62, 0.72, bNoise(suv * 0.7 + 9.0));
          m *= 1.0 - crack * 0.22 * wallW * wAll * fadeFine * (1.0 - thatchW);
          float damp = 1.0 - smoothstep(0.0, 0.42, hb + (st - 0.5) * 0.18 + (n1 - 0.5) * 0.32);
          // Warm soil splashes at the foot of the plaster and stone.
          float dust = damp * wallW * wAll * max(stoneW, max(adobeW, plasterW));
          bc *= mix(vec3(1.0), vec3(1.04, 0.83, 0.64), dust);
          m *= 1.0 - damp * 0.08 * wallW * wAll * (1.0 - thatchW);

          float mudW = max(adobeW, plasterW) * wAll;
          if (mudW > 0.01) {
            // Irregular mud-plaster patches over the brickwork (mostly plastered on pale walls).
            float pn = bNoise(suv * 1.7 + 3.1) * 0.65 + bNoise(suv * 4.6 - 1.7) * 0.35;
            float thr = mix(0.55, 0.32, plasterW) + damp * 0.21;
            float patchM = smoothstep(thr - 0.03, thr + 0.03, pn);
            float rim = smoothstep(thr - 0.04, thr, pn) * (1.0 - smoothstep(thr, thr + 0.05, pn));
            vec2 bp = suv + (n2 - 0.5) * vec2(0.012, 0.006);
            float bevel;
            vec4 bk = bBlocks(bp, vec2(0.22, 0.115), 0.005, pw, bevel);
            float bricks = wallW * mix(fadeFine, fadeStone, 0.45) * (1.0 - patchM) * max(adobeW, plasterW * 0.45) * wAll;
            m *= 1.0 + (bevel * 0.13 - bk.x * 0.24) * bricks;
            // Broken lime wash exposes warmer earthen material underneath.
            bc *= mix(vec3(1.0), vec3(1.0, 0.78, 0.60), (1.0 - patchM) * mudW * wallW);
            m *= 1.0 + (n2 - 0.5) * 0.13 * patchM * mudW * fadeStone;
            m *= 1.0 + (bk.y - 0.5) * 0.18 * bricks;
            // Pillowed faces, darker toward their worn edges.
            m *= 1.0 - (1.0 - smoothstep(0.0, 0.02, bk.z)) * 0.07 * bricks;
            // Odd bricks: darker replacements, pale sun-bleached ones, a few sunk deep in shadow.
            m *= 1.0 - step(0.9, bk.w) * 0.14 * bricks;
            m *= 1.0 + step(bk.w, 0.07) * 0.1 * bricks;
            m *= 1.0 - step(0.82, bk.y) * step(bk.w, 0.25) * 0.2 * bricks;
            float tone = mix(0.95, 1.05, step(0.5, bNoise(suv * 0.9 + 11.0)));
            m *= mix(1.0, tone, patchM * mudW);
            m *= 1.0 - rim * 0.06 * mudW;
            desat = patchM * mudW * 0.12;
          }
          float stW = stoneW * wAll * max(wallW, topW);
          if (stW > 0.01) {
            vec2 sz = mix(vec2(0.42, 0.22), vec2(0.42, 0.34), topW);
            float bevel;
            vec4 sb = bBlocks(suv + (n1 - 0.5) * 0.055, sz, 0.008, pw, bevel);
            float sw = stW * fadeStone;
            m *= 1.0 + (bevel * 0.16 * wallW - sb.x * 0.22) * sw;
            bc *= mix(vec3(1.0), vec3(1.07, 0.98, 0.86), sw * sb.w);
            m *= 1.0 + (sb.y - 0.5) * 0.23 * sw;
            // Dressed by hand: domed faces, and a few weathered or newer blocks.
            m *= 1.0 + (smoothstep(0.0, 0.06, sb.z) - 0.5) * 0.08 * sw;
            m *= 1.0 - step(0.88, sb.w) * 0.1 * sw;
            m *= 1.0 + step(sb.w, 0.08) * 0.08 * sw;
            m *= 1.0 + (bNoise(suv * 22.0) - 0.5) * 0.08 * stW * fadeFine;
          }
          float thW = thatchW * wAll;
          if (thW > 0.01) {
            float s1 = bNoise(vec2(uT * 24.0, vBldW.y * 3.0));
            float s2 = bNoise(vec2((uT + vBldW.y * 0.7) * 16.0, vBldW.y * 2.0));
            float f = thW * fadeMicro;
            m *= 1.0 + ((s1 - 0.5) * 0.16 + (s2 - 0.5) * 0.08) * f;
            m *= 1.0 - smoothstep(0.7, 0.9, s1) * 0.08 * f;
          }
          float wdW = woodW * wAll;
          if (wdW > 0.01) {
            vec2 wc = ny > 0.55 ? vBldW.zx : vec2(uT, vBldW.y);
            float g1 = bNoise(vec2(wc.x * 26.0, wc.y * 1.3));
            // Grain bends round knots, with the tightest rings fading first.
            vec2 cell = fract(wc * vec2(2.3, 1.1)) - .5;
            float knot = max(0., 1. - dot(cell,cell) * 14.);
            float g2 = bNoise(vec2(wc.x * 45.0 + g1 * 3.0 + knot * knot * 3., wc.y * 0.8));
            m *= 1. - .15 * knot * knot * wdW * fadeFine;
            m *= 1.0 + ((g1 - 0.5) * 0.12 * fadeFine + (g2 - 0.5) * 0.08 * fadeMicro) * wdW;
          }

          float lum = dot(bc, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = mix(bc, vec3(lum), desat) * pow(max(m, 0.0), 2.2);
        }`
      );
  };
  mat.customProgramCacheKey = () => 'building-handmade-v6';
  return mat;
}

let building: THREE.MeshStandardMaterial | null = null;
/** Stylised material for building meshes, with the hand-made surface skin (see patchBuilding). */
export function buildingMaterial(): THREE.MeshStandardMaterial {
  if (!building) building = patchBuilding(patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), 0.35, false));
  return building;
}

const fadeMats = new Map<string, { mat: THREE.MeshStandardMaterial; far: { value: number } }>();
/**
 * A copy of a stylised material whose instances shrink smoothly away (each from its own base) as
 * they near `far` from the camera, instead of a whole patch of plants vanishing at once when its
 * chunk is switched off. The chunk can then be skipped once it is entirely beyond `far`, by which
 * point every plant in it has already gone. `far` is a uniform: set it with setFadeFar.
 */
export function fadingMaterial(base: THREE.MeshStandardMaterial, id: string): THREE.MeshStandardMaterial {
  const key = `${base.uuid}|${id}`;
  let f = fadeMats.get(key);
  if (!f) {
    const far = { value: 1e6 };
    const mat = base.clone();
    mat.onBeforeCompile = (shader, r) => {
      base.onBeforeCompile(shader, r);
      shader.uniforms.uFadeFar = far;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFadeFar;')
        .replace(
          '#include <project_vertex>',
          `#ifdef USE_INSTANCING
          {
            vec3 fo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
            transformed *= 1.0 - smoothstep(uFadeFar * 0.7, uFadeFar * 0.97, distance(fo, cameraPosition));
          }
          #endif
          #include <project_vertex>`
        );
    };
    const baseKey = base.customProgramCacheKey.bind(base);
    mat.customProgramCacheKey = () => `${baseKey()}|fade`;
    f = { mat, far };
    fadeMats.set(key, f);
  }
  return f.mat;
}

/** Set the distance at which a fadingMaterial's plants have fully shrunk away. */
export function setFadeFar(mat: THREE.Material, far: number): void {
  for (const f of fadeMats.values()) if (f.mat === mat) f.far.value = far;
}

let sharedDouble: THREE.MeshStandardMaterial | null = null;
/** Double-sided variant for thin leaves and fronds. */
export function stylisedMaterialDouble(): THREE.MeshStandardMaterial {
  if (!sharedDouble) {
    sharedDouble = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }));
  }
  return sharedDouble;
}

let fire: THREE.ShaderMaterial | null = null;
/**
 * Living flames: a little see-through (a brighter, denser core seen face-on, soft translucent
 * edges and tip), white-gold at the base through orange to a deep red-orange tip, gently
 * swaying and licking, each flame on its own rhythm (from where it stands). Needs the aH
 * attribute of flameGeometry. Bright enough to bloom.
 */
export function fireMaterial(): THREE.ShaderMaterial {
  if (!fire) {
    fire = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
      vertexShader: /* glsl */ `
        #include <common>
        #include <fog_pars_vertex>
        attribute float aH;
        uniform float uTime;
        varying float vH, vHeat;
        varying vec3 vNw;
        varying vec3 vVw;
        void main() {
          vec3 transformed = position;
          float ph = modelMatrix[3][0] * 1.7 + modelMatrix[3][2] * 2.3;
          float h = aH;
          // Gentle sway, strongest at the tip, from a few slow overlapping waves.
          float sx = sin(uTime * 2.4 + ph) * 0.55 + sin(uTime * 4.3 + ph * 1.9) * 0.3 + sin(uTime * 7.7 + ph * 0.7) * 0.15;
          float sz = cos(uTime * 2.1 + ph * 1.3) * 0.5 + sin(uTime * 5.1 + ph * 0.4) * 0.3 + cos(uTime * 8.3 + ph * 2.1) * 0.12;
          float k = h * h * position.y;
          transformed.x += sx * k * 0.15;
          transformed.z += sz * k * 0.13;
          // Small licks rippling up the flame.
          transformed.xz *= 1.0 + sin(uTime * 6.5 - h * 7.0 + ph) * 0.06 * h;
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          vNw = normalize(mat3(modelMatrix) * normal);
          vVw = normalize(cameraPosition - wp.xyz);
          vH = h;
          vHeat = .91 + .09 * sin(ph + uTime * 4.3);
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        varying float vH, vHeat;
        varying vec3 vNw;
        varying vec3 vVw;
        uniform float uNight;
        void main() {
          float facing = abs(dot(normalize(vNw), normalize(vVw)));
          vec3 base = vec3(2.1, 0.86, 0.13), mid = vec3(1.95, 0.46, 0.05), tip = vec3(1.35, 0.19, 0.02);
          vec3 c = mix(base, mid, smoothstep(0.0, 0.4, vH));
          c = mix(c, tip, smoothstep(0.4, 1.0, vH));
          // The heart of the flame (seen face-on) burns a little hotter and yellower.
          c = mix(c * 0.72, c * 1.03 + vec3(0.16, 0.1, 0.0) * (1.0 - vH), pow(facing, 1.6));
          float core = (1. - smoothstep(.06, .67, vH)) * facing;
          c += vec3(1.55, .88, .24) * core * vHeat * uNight;
          float a = (0.22 + 0.58 * pow(facing, 0.9)) * (1.0 - 0.65 * smoothstep(0.5, 1.0, vH));
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    fire.uniforms.uTime = FX.uTime;
    fire.uniforms.uNight = FX.uNight;
  }
  return fire;
}

let glow: THREE.MeshBasicMaterial | null = null;
/** Emissive flame / torch material (bright enough to bloom). */
export function flameMaterial(): THREE.MeshBasicMaterial {
  if (!glow) {
    glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.4), toneMapped: true, fog: true });
  }
  return glow;
}

let people: THREE.MeshStandardMaterial | null = null;
/**
 * Character material: the stylised patches plus per-instance skin tone (vertices tagged aMat = 1)
 * and per-instance accent cloth colour (aMat = 2, from the instanced `iAccent` attribute).
 */
/** Per-person skin tone (aMat 1, from the instance colour) and accent cloth (aMat 2, from iAccent). */
function peopleColours(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aMat;
        attribute vec3 iAccent;`)
      .replace('#include <color_vertex>', `
        vColor = vec4(1.0);
        vColor.rgb *= color;
        float isSkin = step(0.5, aMat) * (1.0 - step(1.5, aMat));
        float isAccent = step(1.5, aMat);
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, isSkin);
        #endif
        vColor.rgb *= mix(vec3(1.0), iAccent, isAccent);`);
}

function makePeopleMaterial(): THREE.MeshStandardMaterial {
  const mat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 }), 0.45);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    peopleColours(shader);
  };
  return mat;
}

export function peopleMaterial(): THREE.MeshStandardMaterial {
  if (people) return people;
  people = makePeopleMaterial();
  return people;
}

/**
 * GPU skinning for instanced characters: each instance's bone matrices are one row of
 * `bones` (4 RGBA float texels per bone, column-major), looked up by gl_InstanceID and
 * blended by the vertex's aSkinI / aSkinW (4 influences).
 */
const SKIN_COMMON = `
  attribute vec4 aSkinI;
  attribute vec4 aSkinW;
  uniform highp sampler2D uBones;
  mat4 boneMat(float b) {
    int x = int(b + 0.5) * 4;
    return mat4(texelFetch(uBones, ivec2(x, gl_InstanceID), 0), texelFetch(uBones, ivec2(x + 1, gl_InstanceID), 0),
                texelFetch(uBones, ivec2(x + 2, gl_InstanceID), 0), texelFetch(uBones, ivec2(x + 3, gl_InstanceID), 0));
  }
  mat4 skinMatrix() {
    return boneMat(aSkinI.x) * aSkinW.x + boneMat(aSkinI.y) * aSkinW.y + boneMat(aSkinI.z) * aSkinW.z + boneMat(aSkinI.w) * aSkinW.w;
  }`;

/** Shared by instanced walkers and the baked sitting pose. The texture's alpha
 * holds inverse skin coverage, so a filtered edge gets only its share of tint. */
function complexion(shader: THREE.WebGLProgramParametersWithUniforms, seated: boolean): void {
  const varyings = `
    varying vec3 vRestPosition;
    varying vec3 vSkinTone;
    varying vec3 vPersonLook;
    varying float vGreyHair;`;
  shader.uniforms.uBaseSkin = { value: new THREE.Color(0xc47a48) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      ${varyings}
      attribute float aHairB;
      ${seated ? 'attribute vec3 aRestPosition; uniform vec3 uPassengerSkin; uniform vec3 uPassengerLook;' : 'attribute vec3 iLook;'}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vRestPosition = ${seated ? 'aRestPosition' : 'position'};
      vSkinTone = ${seated ? 'uPassengerSkin' : 'instanceColor.rgb'};
      vPersonLook = ${seated ? 'uPassengerLook' : 'iLook'};
      vGreyHair = aHairB * vPersonLook.x;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      ${varyings}
      uniform vec3 uBaseSkin;`)
    .replace('#include <color_fragment>', `
      #ifdef USE_MAP
        float coverage = 1.0 - diffuseColor.a;
        diffuseColor.a = 1.0;
        diffuseColor.rgb += (vSkinTone - uBaseSkin) * coverage;
        // Paint the jaw in bind space. Both styles follow the head through
        // animation, including the seated pose, without an extra mesh or draw.
        if (vPersonLook.z > 0.5 && coverage > 0.0 && vRestPosition.y < 1.41 && vRestPosition.z > 0.05) {
          float x = abs(vRestPosition.x + 0.002);
          float y = vRestPosition.y;
          float cheek = smoothstep(0.075, 0.18, x);
          float chin = 1.309 + 0.070 * cheek;
          float beard = (1.0 - smoothstep(chin - 0.006, chin + 0.006, y))
            * smoothstep(1.225, 1.255, y) * smoothstep(0.06, 0.14, vRestPosition.z);
          float lobe = length(vec2((x - 0.036) / 0.044, (y - 1.348 + 0.06 * x) / 0.016));
          float moustache = (1.0 - smoothstep(0.78, 1.1, lobe))
            * smoothstep(0.205, 0.235, vRestPosition.z);
          float goatee = beard * (1.0 - smoothstep(0.044, 0.068, x));
          float shape = max(moustache, vPersonLook.z > 1.5 ? beard : goatee);
          vec3 whiskers = mix(vec3(0.028, 0.015, 0.011), vec3(0.49, 0.45, 0.39), vPersonLook.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, whiskers, shape * coverage * 0.96);
        }
        // Healers' white robes replace only cloth and its gold trim.
        if (vPersonLook.y > 1.5 && coverage < 0.01) {
          vec3 dc = diffuseColor.rgb;
          float gr = dc.g / max(dc.r, 1e-3), br = dc.b / max(dc.r, 1e-3);
          if ((dc.r > 0.12 && gr < 0.22) || (dc.r > 0.16 && gr > 0.42 && br < 0.16))
            diffuseColor.rgb = vec3(0.86, 0.84, 0.8);
        }
      #endif
      #include <color_fragment>
      if (vGreyHair > 0.01) {
        float hl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float hg = mod(vPersonLook.y, 2.0) * (0.74 + 0.26 * smoothstep(0.0, 0.05, hl));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(hg, hg * 0.985, hg * 0.955), vGreyHair);
      }`);
}

export function passengerMaterial(skin: THREE.Color, look: THREE.Vector3): THREE.MeshStandardMaterial {
  const mat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 0.45);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    shader.uniforms.uPassengerSkin = { value: skin };
    shader.uniforms.uPassengerLook = { value: look };
    complexion(shader, true);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (aMat == 1.0) vColor.rgb *= uPassengerSkin;');
  };
  mat.customProgramCacheKey = () => 'seated-islander';
  return mat;
}

/** The people material with instanced GPU skinning and a matching shadow depth material. */
export function peopleSkinnedMaterial(bones: THREE.DataTexture, map: THREE.Texture | null = null): { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const mat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.78, metalness: 0 }), 0.45);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    peopleColours(shader);
    complexion(shader, false);
    shader.uniforms.uBones = { value: bones };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${SKIN_COMMON}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat4 skinM = skinMatrix();
        objectNormal = normalize(mat3(skinM) * objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = (skinM * vec4(transformed, 1.0)).xyz;`);
  };
  mat.customProgramCacheKey = () => 'people-skinned';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${SKIN_COMMON}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = (skinMatrix() * vec4(transformed, 1.0)).xyz;`);
  };
  depth.customProgramCacheKey = () => 'people-skinned-depth';
  return { mat, depth };
}

/**
 * Fish material: the stylised patches plus a swimming body bend. Each vertex's `aFish`
 * attribute (from fishGeometry) gives its sideways swing (growing toward the tail), a fin-flap
 * weight for the pectoral fins, and a phase so the bend travels down the body as a wave.
 * Each instance swims out of step with the others (phase from its position).
 */
export function fishMaterial(rate: number, params: THREE.MeshStandardMaterialParameters = {}, surfaceY?: number): THREE.MeshStandardMaterial {
  const mat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, ...params }), surfaceY === undefined ? 0.5 : 0.18);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    shader.uniforms.uSwim = { value: rate };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aFish;
        uniform float uSwim;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec3 fo = instanceMatrix[3].xyz;
          #else
            vec3 fo = modelMatrix[3].xyz;
          #endif
          // Shift the phase gently as fish travel. Never multiply elapsed time by a
          // moving frequency, which makes the tail jitter in long sessions.
          float fph = dot(fo, vec3(0.51, 1.7, 0.73));
          ${surfaceY === undefined ? `          float pulse = sin(uTime * 1.64 + fph);
          float beat = uTime * uSwim + fph + 0.62 * pulse;
          float wave = sin(beat - aFish.z) * (0.74 + 0.25 * pulse);
          transformed.x += wave * aFish.x;
          // Pectoral fins scull: their tips swing out and back, a beat out of step with the tail.
          float flap = sin(beat * 0.71 + fph);
          transformed.x += sign(position.x) * flap * aFish.y * 0.006;
          transformed.z += flap * aFish.y * 0.008;
` : `
          // A short accelerating kick, followed by a longer glide. The
          // wave travels through the body before the tail changes direction.
          float drive = 0.5 + 0.5 * sin(uTime * 1.85 + fph);
          float beat = uTime * uSwim + fph + 0.98 * sin(uTime * 1.85 + fph - 1.57);
          float phase = beat - aFish.z;
          float kick = (0.39 + 0.63 * drive) * (sin(phase) + 0.12 * sin(2.0 * phase));
          transformed.x += kick * aFish.x;
          // Shorten the projected length as the tail sweeps off axis.
          transformed.z += 0.29 * kick * kick * aFish.x;
          float scull = beat * 0.72 + fph + 0.38 * sign(position.x);
          float fin = aFish.y * (1.25 - 0.55 * drive);
          transformed.x += sign(position.x) * sin(scull) * fin * 0.009;
          transformed.y += cos(scull) * fin * 0.009;
          transformed.z += sin(scull) * fin * 0.012;
          `}
        }`);
  };
  mat.customProgramCacheKey = () => 'fish';
  return surfaceY === undefined ? mat : underwater(mat, surfaceY);
}

/** Render before the ocean at real depth. The surface supplies reflections and
 * foam. Filter the fish's own pigments by depth and ripple the sunlight across
 * its back in world space, including after skeletal and instance transforms. */
export function underwater(mat: THREE.MeshStandardMaterial, surfaceY: number): THREE.MeshStandardMaterial {
  const compile = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    compile.call(mat, shader, renderer);
    shader.uniforms.uSeaLevel = { value: surfaceY };
    shader.uniforms.uRippleTime = FX.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uSeaLevel;
        uniform float uRippleTime;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          {
            vec4 point = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              point = instanceMatrix * point;
            #endif
            vec3 seaPos = (modelMatrix * point).xyz;
            float depth = max(0.0, uSeaLevel - seaPos.y);
            float wet = smoothstep(0.0, 0.09, depth);
            float deep = smoothstep(0.12, 2.8, depth);
            vec2 uvSea = seaPos.xz * 9.0;
            float sun = sin(uvSea.x + 1.3 * uRippleTime) + sin(uvSea.y - uvSea.x * 0.6 - uRippleTime);
            float glint = 0.16 * smoothstep(1.32, 1.95, sun) * (1.0 - deep);
            vec3 filterRGB = mix(vec3(0.94, 1.06, 1.09), vec3(0.42, 0.83, 1.0), deep);
            vColor.rgb = mix(vColor.rgb, vColor.rgb * (filterRGB + glint) + vec3(0.0, 0.021, 0.034) * (1.0 + deep), wet);
          }
        #endif`);
  };
  mat.customProgramCacheKey = () => key + '|underwater';
  return mat;
}

let stone: THREE.MeshStandardMaterial | undefined;
/** Anchor cracks to the stone itself, including instanced outcrops. */
export function rockMaterial(): THREE.MeshStandardMaterial {
  if (stone) return stone;
  stone = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 0.24, false);
  const patch = stone.onBeforeCompile;
  stone.customProgramCacheKey = () => 'weathered-stone';
  stone.onBeforeCompile = (shader, renderer) => {
    patch.call(stone!, shader, renderer);
    shader.uniforms.uStone = { value: islandDetailTexture() };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      varying vec4 vStone;`).replace('#include <project_vertex>', `#include <project_vertex>
      vec4 rockPos = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        rockPos = instanceMatrix * rockPos;
      #endif
      rockPos = modelMatrix * rockPos;
      vec3 rockNormal = normal;
      #ifdef USE_INSTANCING
        rockNormal = mat3(instanceMatrix) * rockNormal;
      #endif
      vStone = vec4(rockPos.xz + rockPos.y * vec2(.59, -.86), rockPos.y,
                    normalize(mat3(modelMatrix) * rockNormal).y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uStone;
      uniform float uSurfaceDetail;
      varying vec4 vStone;`).replace('#include <color_fragment>', `#include <color_fragment>
      if (uSurfaceDetail > 0.0) {
        vec4 grain = texture2D(uStone, vStone.xy * .49);
        float fissure = 1.0 - smoothstep(.21, .42, grain.b);
        // A second, coarser set of joints, stretching down the rock.
        // Filter away thin seams before they can shimmer at grazing angles.
        float closeStone = 1. - smoothstep(.028, .105, length(fwidth(vStone.xy)));
        if (uSurfaceDetail > .8 && closeStone > .001) {
          vec2 jointUV = vec2(vStone.x + .39 * vStone.y, vStone.y - .24 * vStone.z);
          vec4 strata = texture2D(uStone, jointUV * vec2(.31,.19));
          float crack = 1. - smoothstep(.27,.44,strata.b);
          fissure = max(fissure, crack * closeStone);
          grain.a += closeStone * ((strata.a - .5) * .83 + .12 * crack);
        }
        float ledge = smoothstep(.04, .82, vStone.w);
        float splash = 1.0 - smoothstep(.02, .27, vStone.z + (grain.b - .5) * .26);
        vec3 tone = vec3(1.0 + (grain.b - .5) * .76 + (grain.g - .5) * .44 - fissure * .42);
        // Dry ledges catch warm light. Green growth follows the crevices
        // and gives way to darker, cool stone at the waterline.
        tone *= mix(vec3(1.0), vec3(1.17, 1.09, .96), ledge);
        float moss = smoothstep(.49, .72, grain.a + .21 * fissure + .21 * (grain.r - .5));
        moss *= (.36 + .64 * ledge) * (1.0 - splash);
        tone *= mix(vec3(1.0), vec3(.72, 1.24, .43) * (.82 + grain.g * .38), moss);
        tone *= mix(vec3(1.0), vec3(.62, .75, .79), splash);
        diffuseColor.rgb *= mix(vec3(1.0), tone, uSurfaceDetail);
      }`);
  };
  return stone;
}
