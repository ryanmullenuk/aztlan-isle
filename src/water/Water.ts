import { CAUSTIC_GLSL, causticTexture } from './Caustics';
import { shoreSample } from '../terrain/BeachProfile';
import { DeepSeaShadow, DEEP_SHADOW_GLSL } from './DeepSeaShadow';
import * as THREE from 'three';
import { maskedMaterial, setLeafMask } from '../vegetation/LeafMask';
import { FlowMap } from './FlowMap';
import { buildShoreField, SHORE_SURF_GLSL } from './Shoreline';
import { IslandReflection, reflectionModeFor, seaInView, type ReflectionMode } from './Reflection';
import { COLORS, WORLD } from '../config';
import { World } from '../world/World';
import { GeoBuilder, M, P, lumpy } from '../render/GeoBuilder';
import { rockMaterial, treeMaterial } from '../render/materials';
import { angularRockGeometry, fractureStone, rockColor } from '../render/rocks';
import { bushGeometry, fernGeometry } from '../vegetation/models';
import { hangingVine } from '../vegetation/detail';
import { View } from '../render/View';
import { Particles } from '../render/Particles';
import { RNG } from '../world/rng';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The sea plane sits a little above 0 so surf can wash up the beaches (and drain back below 0). */
export const SEA_SURFACE = 0.07;
/** Swell wavelengths and headings, shared with the shader (keep in step with SWL / SWA). */
const SWELL_L = [11.8, 8.3, 6.1, 4.55];
const SWELL_A = [0.0, 0.62, -0.55, 1.15];
/**
 * Occasional swell sets: after a calm spell, a packet of a few longer, bigger swells rolls in
 * from a random heading, crosses the sea and fades (amplitudes in world units; the regular
 * swells sum to about 0.4).
 */
const SWELL_SET = {
  /** Seconds before the first set, then the calm between sets. */
  firstAfter: 25,
  every: [55, 120] as [number, number],
  /** How long one set takes to build, cross and fade. */
  duration: [55, 80] as [number, number],
  wavelength: [20, 30] as [number, number],
  amplitude: [0.14, 0.24] as [number, number],
  crests: [2, 4] as [number, number],
};

/** GLSL shared by the ocean, rivers and pool. */
const waterVert = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  ${DEEP_SHADOW_GLSL}
  uniform float uDeepPatchSurface;
  uniform float uWorld;
  uniform float uSwash;
  uniform float uSurface;
  uniform sampler2D uHeight;
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    if (uDeepPatchSurface > .5 && uSwash > .5) {
      vec2 uv = (w.xz + uWorld * .5) / uWorld;
      float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      float bed = mix(-7.0, texture2D(uHeight, clamp(uv, 0.0, 1.0)).r, inside);
      float deep = smoothstep(5.5, 7.0, max(uSurface - bed, 0.0));
      w.y += deepSeaPressure(w.xz).x * deep;
    }
    vW = w.xyz;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const waterFrag = /* glsl */ `
  ${CAUSTIC_GLSL}
  #include <common>
  #include <fog_pars_fragment>
  ${DEEP_SHADOW_GLSL}
  uniform float uDeepPatchSurface;
  uniform sampler2D uShore;
  uniform sampler2D uCurrent;
  uniform float uCurrentDetail;
  uniform sampler2D uCloudShade;
  uniform float uShadeScale;
  uniform float uShadeStrength;
  ${SHORE_SURF_GLSL}
  uniform float uTime;
  uniform float uWorld;
  uniform float uUltra;
  uniform float uFlow;
  /** Extra depth for narrow canals, too fine for the seabed texture to resolve. */
  uniform float uDeepen;
  /** 1 for the sea: surf rolls in and washes up the beaches (the plane sits SEA_SURFACE above 0). */
  uniform float uSwash;
  uniform float uSurface;
  /**
   * The island mirrored in the sea (high and ultra): the scene drawn from a camera reflected in the
   * water plane, looked up through the matrix it was drawn with. Alpha marks where something stood
   * to be mirrored. uReflectK = 0 switches it off.
   */
  uniform sampler2D uReflect;
  uniform mat4 uReflectMat;
  uniform float uReflectK;
  /** 1 = the cheap stand-in (medium): a dark mirror of the land guessed from the height map, close inshore only. */
  uniform float uMirror;
  /** Wind strength patch at this pixel (set by waves()). */
  float gWind;
  /** Slope variance of the waves too small to see at this pixel (set by waves()): the sea's roughness for the sun's glitter. */
  float gVar;
  /** The swells' share of the slope, and its variance (the sun's glitter treats most of the swell as roughness, so no crest rows show in it). */
  vec2 gSw;
  float gSwVar;
  /**
   * Occasional swell set: a packet of a few long, bigger swells rolling across the sea.
   * uSet0 = (direction x, direction z, amplitude, packet centre along the direction),
   * uSet1 = (wavenumber, packet half-width, phase, unused). Mirrored by Water.waveHeight().
   */
  uniform vec4 uSet0;
  uniform vec4 uSet1;
  /** Disturbances spreading rings of waves: (x, z, start time, strength); strength 0 = unused. */
  uniform vec4 uRip[6];
  /** Fades the swell set out over the shallows (set in main()). */
  float gSetFade = 0.0;
  uniform sampler2D uHeight;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform float uSunI;
  uniform vec3 uSkyCol;
  uniform float uDay;
  uniform float uStorm;
  uniform float uRain;
  uniform vec3 cDeep; uniform vec3 cDeep2; uniform vec3 cMid; uniform vec3 cShallow; uniform vec3 cShallowB; uniform vec3 cFoam;
  varying vec3 vW;

  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  /** Tiny plankton lights: irregular positions, soft halos and independently pulsing cores.
   * Analytic pixel coverage fades specks at distance rather than letting them shimmer. */
  float plankton(vec2 p, float t, float pixelWidth) {
    vec2 cell = floor(p);
    vec2 centre = 0.25 + 0.5 * vec2(hsh(cell), hsh(cell + 37.4));
    float d = length(fract(p) - centre);
    float phase = hsh(cell + 81.7) * 6.2831853;
    float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 1.3 + phase), 3.0);
    float aa = max(0.012, pixelWidth);
    float core = 1.0 - smoothstep(max(0.0, 0.065 - aa), 0.065 + aa, d);
    core *= 1.0 - smoothstep(0.08, 0.32, pixelWidth);
    float halo = (1.0 - smoothstep(0.05, 0.23, d)) * 0.12;
    return (core + halo) * pulse * step(0.32, hsh(cell + 19.2));
  }
  const float TAU = 6.2831853;
  /** Value noise with analytic slope (xy) and value (z). */
  vec3 vnoised(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f * (1.0 - f);
    float a = hsh(i), b = hsh(i + vec2(1.0, 0.0)), c = hsh(i + vec2(0.0, 1.0)), d = hsh(i + vec2(1.0, 1.0));
    float k = a - b - c + d;
    return vec3(du * (vec2(b - a, c - a) + k * u.yx), a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y);
  }
  vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453) * 2.0 - 1.0;
  }
  /** Gradient noise with analytic slope (xy) and value (z): smoother than value noise, with no grid showing. */
  vec3 gnoised(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    vec2 ga = hash2(i), gb = hash2(i + vec2(1.0, 0.0)), gc = hash2(i + vec2(0.0, 1.0)), gd = hash2(i + vec2(1.0, 1.0));
    float va = dot(ga, f), vb = dot(gb, f - vec2(1.0, 0.0)), vc = dot(gc, f - vec2(0.0, 1.0)), vd = dot(gd, f - vec2(1.0, 1.0));
    float k = va - vb - vc + vd;
    vec2 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va);
    return vec3(d, va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k);
  }
  /** Gradient noise, 0..1 (for masks and patterns that must not show a grid). */
  float gnoise(vec2 p) { return clamp(gnoised(p).z * 0.72 + 0.5, 0.0, 1.0); }
  /** Swell components: wavelengths (no simple ratios, so they never fall into step) and headings. */
  const float SWL[7] = float[7](11.8, 8.3, 6.1, 4.55, 3.4, 2.45, 1.8);
  const float SWA[7] = float[7](0.0, 0.62, -0.55, 1.15, -1.0, 0.3, -1.45);
  /**
   * Natural sea: seven swells from spread-out headings. Their crests are bent by broad noise so
   * they curve instead of running in rows, and each builds and fades in slowly drifting wave
   * groups, so the sea never shows a grid. On top, three layers of drifting ripple noise, made
   * rougher or glassier by broad wind patches. Each layer fades once smaller than a few pixels.
   * The CPU matches the swell sines (without the groups) so boats ride them.
   */
  float waves(vec2 p, float t, float fw, out vec2 g, out float ampSum) {
    float h = 0.0;
    g = vec2(0.0);
    ampSum = 0.0;
    gVar = 0.0;
    gSw = vec2(0.0);
    gSwVar = 0.0;
    float amp = 1.0 + uStorm * 1.7;
    // Broad fields shared by all swells (a few lookups instead of two per swell). The crests bend
    // through several radians over a few dozen metres and the bends drift, so no row of crests
    // stays straight or lines up with its neighbours.
    float bendA = vnoise(p * 0.017 + vec2(3.1 + t * 0.004, 7.7));
    float bendB = vnoise(p * 0.043 + vec2(-5.3, 1.9 - t * 0.005));
    float grpA = vnoise(p * 0.019 + vec2(t * 0.021, -t * 0.013));
    float grpB = vnoise(p * 0.043 + vec2(-t * 0.017, t * 0.024) + 9.4);
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      float lam = SWL[i];
      float ang = 0.62 + SWA[i];
      vec2 d = vec2(cos(ang), sin(ang));
      float k = TAU / lam;
      float w = sqrt(9.8 * k) * 0.55 * (1.0 + uFlow * 1.5);
      float mixK = fract(fi * 0.618 + 0.21);
      float bend = (mix(bendA, bendB, mixK) - 0.5) * (7.0 + fi * 0.9);
      float ph = dot(d, p) * k + t * w + fi * 1.93 + bend;
      // Wave groups: each swell swells and fades across the sea.
      float grp = 0.3 + 1.4 * smoothstep(0.15, 0.85, mix(grpA, grpB, fract(fi * 0.414 + 0.35)));
      float A = lam * 0.0105 * amp * grp;
      h += A * sin(ph);
      // Long swells shade gently, and fade further as the camera pulls back (from high up a real
      // sea shows wind texture and glitter, not rows of swell).
      float seen = (1.0 - smoothstep(lam * 0.12, lam * 0.4, fw)) * (1.0 - 0.65 * smoothstep(0.06, 0.4, fw));
      vec2 sg = A * k * d * cos(ph) * 0.34 * seen;
      g += sg;
      gSw += sg;
      // What can't be seen still roughens the surface for the glitter.
      float sl = A * k * 0.34;
      gVar += 0.5 * sl * sl * (1.0 - seen);
      gSwVar += 0.5 * sl * sl * seen * seen;
      ampSum += A;
    }
    // Swell set (only while one is running, and faded over the shallows).
    float setA = uSet0.z * gSetFade;
    if (setA > 1e-4) {
      vec2 sd = uSet0.xy;
      float s = dot(sd, p);
      float e = (s - uSet0.w) / uSet1.y;
      float env = exp(-e * e);
      float k = uSet1.x;
      float ph = s * k - uSet1.z;
      float A = setA * env;
      h += A * sin(ph);
      vec2 sg = A * k * sd * cos(ph) * 0.45 * (1.0 - smoothstep(0.12 * TAU / k, 0.4 * TAU / k, fw)) * (1.0 - 0.6 * smoothstep(0.06, 0.4, fw));
      g += sg;
      gSw += sg;
      ampSum += A;
    }
    // Wind patches: rough, darker ruffled water beside glassy calm stretches, drifting slowly.
    gWind = smoothstep(0.28, 0.78, vnoise(p * 0.012 + vec2(t * 0.004, t * 0.003)) * 0.65 + vnoise(p * 0.031 - vec2(t * 0.006, 0.0)) * 0.35);
    // A slow large-scale warp keeps the ripple layers from drifting in straight lines.
    vec2 warp = vec2(vnoise(p * 0.045 + vec2(t * 0.012, 0.0)), vnoise(p * 0.045 + vec2(5.2, -t * 0.01))) * 6.0;
    float ra = 0.32 * amp * mix(0.35, 1.7, gWind);
    float freq = 0.42;
    for (int i = 0; i < 6; i++) {
      if (i >= 4 && uUltra < 0.5) break;
      float fi = float(i);
      // Each octave turned by an irrational angle and stretched along its crests (wind ripples are
      // longer than they are wide), drifting its own way.
      float ang = 0.9 + fi * 2.39996;
      float ca = cos(ang), sa = sin(ang);
      mat2 R = mat2(ca, -sa, sa, ca);
      vec2 st = vec2(1.0, 1.65);
      vec2 drift = vec2(cos(fi * 2.4 + 0.5), sin(fi * 2.4 + 0.5)) * (0.22 + fi * 0.08) * (1.0 + uFlow * 3.0);
      vec2 q = (R * (p + warp)) * st * freq + drift * t * freq;
      vec3 nd = gnoised(q);
      float fade = 1.0 - smoothstep(0.12 / freq, 0.45 / freq, fw);
      float sl = freq * ra * 0.1;
      g += (transpose(R) * (nd.xy * st)) * sl * fade;
      gVar += 0.35 * sl * sl * (1.0 - fade);
      h += nd.z * ra * 0.12;
      freq *= 2.13;
      ra *= 0.56;
    }
    // Broad, slow undulations that stay visible zoomed right out (no period, no rows).
    vec3 m1 = gnoised(p * 0.07 + vec2(t * 0.02, -t * 0.015));
    vec3 m2 = gnoised(p * 0.16 + vec2(-t * 0.03, t * 0.02) + 3.3);
    g += m1.xy * 0.07 * 0.6 + m2.xy * 0.16 * 0.16;
    return h;
  }
  void main() {
    vec2 uv = (vW.xz + uWorld * 0.5) / uWorld;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec4 hr = texture2D(uHeight, clamp(uv, 0.0, 1.0));
    // How far inside the map (world units; negative beyond it). Its seabed eases down to the open
    // ocean floor over the last few metres (deep water there anyway), so the map never shows a step.
    vec2 eu = min(uv, 1.0 - uv) * uWorld;
    float edgeIn = min(eu.x, eu.y);
    float inMap = smoothstep(0.0, 8.0, edgeIn) * inside;
    float bed = mix(-7.0, hr.r, inMap);
    float t = uTime;
    vec2 p = vW.xz;
    // Take derivatives before any shoreline discard. At grazing angles a
    // pixel can span many wave crests, even quite near the camera.
    // At the skyline a neighbouring fragment can lie beyond the far clip.
    // Estimate the pixel footprint from the unit ray there, not the difference
    // of two enormous, perspective-divided ocean coordinates.
    vec3 ray = vW - cameraPosition;
    float camD = max(length(ray), 0.001);
    vec3 V = -ray / camD;
    float grazing = 1.0 - smoothstep(.025, .14, abs(V.y));
    float cone = camD * length(fwidth(V)) / max(abs(V.y), .002);
    float fw = 1.5 * mix(min(length(fwidth(p)), 42.0), min(cone, 42.0), grazing);
    // The temporary grid replaces this square of the flat sea while a
    // pressure swell is active. Derivatives above are taken before discarding.
    if (uDeepPatchSurface < .5 && uSwash > .5 && uDeepPressure.x > .0001 &&
        max(abs(p.x - uDeepShadow.x), abs(p.y - uDeepShadow.y)) < 56.0) discard;
    float unresolved = smoothstep(1.0, 6.0, fw) * uSwash;
    // ---- Surf ----
    // Waves roll in over the shallows along the depth contours, arriving at different moments
    // along the coast, every third or so bigger; each one washes up the sand, then drains back.
    float cd0 = max(-bed, 0.0);
    float along = vnoise(p * 0.055) * 2.8 + vnoise(p * 0.16 + 4.0) * 0.8;
    vec4 coast = vec4(0.5, 0.5, 0.12, 0.0);
    if (uSwash > 0.5) coast = texture2D(uShore, clamp(uv, 0.0, 1.0));
    vec2 outward = coast.xy * 2.0 - 1.0;
    outward /= max(length(outward), 0.01);
    float exposure = coast.z;
    float beachK = 1.0 - smoothstep(0.25, 0.75, coast.w);
    float stormSurf = 1.0 + uStorm * exposure * 0.5;
    float surfP = t * 1.03 + along * 3.14159 + sin(t * 0.17 + along * 2.1) * 0.35;
    float setK = 0.72 + 0.28 * sin(surfP * 0.34 + along * 1.7);
    // Distance to the nearest land (blue channel): surf lines run parallel to the coast. Beyond the
    // map it carries on growing from the edge.
    float sd = hr.b + max(-edgeIn, 0.0);
    // ---- Open ocean ----
    // Away from the islands the sea keeps deepening: its colour darkens gradually with distance from
    // land, over tens of metres and wandering with broad noise, so no ring shows round the reef where
    // the island's colour stops, and nothing marks where the map ends.
    float wob = (vnoise(p * 0.021 + 1.7) - 0.5) * 16.0 + (vnoise(p * 0.07 + 8.3) - 0.5) * 5.0;
    float openK = smoothstep(6.0, 46.0, sd + wob);
    // The last few metres before the map's seabed ends (always deep water): the glowing shallows fade out there.
    float edgeFade = 1.0 - smoothstep(0.0, 6.0, edgeIn);
    // Surf only close in, and broken along the coast into stretches that come and go (never a
    // continuous line tracing the shore).
    float surfPatch = smoothstep(0.28, 0.72, vnoise(p * 0.21 + vec2(t * 0.03, -t * 0.02)) * 0.7 + vnoise(p * 0.6 - vec2(0.0, t * 0.05)) * 0.3);
    // Sheltered bays carry isolated crests. Open coasts keep the longer sets.
    float fetch = mix(.22, 1.0, max(exposure, uStorm));
    float farBreak = 3.0 + fetch * (3.8 + along);
    float surfZone = (1.0 - smoothstep(1.1, farBreak, sd)) * inMap * uSwash
      * mix(.13,1.0,surfPatch) * fetch * stormSurf;
    float fSw = fract(surfP / TAU);
    float runup = shorePulse(fSw);
    float reach = mix(0.03, uSurface, mix(0.5, 1.0, exposure)) * setK * mix(0.6, 1.0, beachK);
    reach = min(uSurface, reach * stormSurf);
    float level = mix(vW.y, -0.03 + (reach + 0.03) * runup, uSwash * inside);
    float wet = 0.0;
    if (bed > level && uSwash > 0.5 && inside > 0.5) {
      // Above the water line: sand the last wave reached stays dark and glossy for a moment.
      // The previous crest reached this strip; drying continues through the whole retreat.
      wet = (1.0 - smoothstep(reach - 0.012, reach, bed)) * mix(exp(-(fSw + 0.72) * 2.6), 1.0, smoothstep(0.04, 0.18, fSw)) * exp(-max(fSw - 0.28, 0.0) * 2.6) * beachK * inMap;
      // It dries from the top of the reach down, and in ragged patches rather than as one even fade:
      // fully dark and glossy just behind the retreating water, breaking up as it goes.
      float dryN = vnoise(p * 3.1 + 1.7) * 0.65 + vnoise(p * 8.3 + 5.0) * 0.35;
      float upSand = clamp((bed - level) / max(reach + 0.03, 0.01), 0.0, 1.0);
      wet = clamp(wet * (1.3 - 0.45 * upSand) - dryN * 0.42 * (1.0 - wet), 0.0, 1.0);
      if (wet < 0.02) discard;
    }
    float depth = max(level - bed, 0.0) + uDeepen;
    vec2 grad; float ampSum;
    gSetFade = uSwash * (0.15 + 0.85 * smoothstep(0.6, 4.5, depth));
    float h0 = waves(p, t, fw, grad, ampSum);
    // Far away the surface settles into a smooth sheen; glassy in very shallow water.
    float gK = mix(1.0, 0.5, smoothstep(0.15, 0.8, fw)) * mix(0.3, 1.0, smoothstep(0.05, 0.9, depth));
    grad *= gK;
    // Cross-fade two short journeys down the same flow field. Each phase
    // resets at zero weight so the pattern never snaps or stretches forever.
    float currentLace = 0.;
    float currentSpeed = 0.;
    if (uCurrentDetail > .0 && fw < .24 && depth < 4. && inMap > .0) {
      vec4 field = (texture2D(uCurrent, uv) * 255. - 128.) / 126.;
      vec2 velocity = uSwash > .5 ? field.rg + field.ba * .52 : field.ba * uFlow;
      currentSpeed = min(length(velocity), 1.) * (1. - smoothstep(.06,.24,fw))
        * (1. - smoothstep(2.,4.,depth)) * uCurrentDetail;
      float f = fract(t * .28);
      vec2 track = p * 1.07;
      float first = texture2D(uLightNet, track - velocity * f + .37).r;
      float second = texture2D(uLightNet, track - velocity * fract(f + .5)).r;
      currentLace = mix(second, first, 1. - abs(2. * f - 1.)) * currentSpeed;
      grad += vec2(-velocity.y, velocity.x) * currentLace * .22;
    }
    if (uSwash > .5 && uDeepPressure.x > .0001) {
      vec3 pressure = deepSeaPressure(p);
      float deep = smoothstep(5.5, 7.0, max(uSurface - bed, 0.0));
      h0 += pressure.x * deep;
      grad += pressure.yz * deep;
    }
    float spacing = 2.3 * (0.8 + 0.4 * vnoise(p * 0.09 + 5.5));
    float shorePhase = (sd + 0.46 * (surfPatch - 0.5) + 0.32 * (vnoise(p * 0.74) - 0.5)) * spacing + surfP - TAU * 0.18 + sin(sd * 0.7) * 0.28;
    // Negative phase velocity moves crests down the distance field towards the local shore.
    float crestWidth = clamp(fw * spacing * 0.5, 0.24, 0.75);
    float crestBand = 1.0 - smoothstep(crestWidth, crestWidth * 2.2, abs(sin(shorePhase * 0.5))) * min(1.0, 0.3 / crestWidth);
    float line = crestBand * surfZone * setK;
    float breaking = (1.0 - smoothstep(0.5, 3.4, sd)) * mix(0.6, 1.0, beachK);
    // ---- Breakers ----
    // Each surf wave is followed through its life by where its crest stands (metres from the shore):
    // a low hump far out, rising and steepening with a darker face as it shoals, its lip tipping
    // over into white water that tumbles down and ahead of the face, and a lace of foam left behind.
    // (Shading only: the sea is one flat sheet, and boats ride the swells, not the surf.)
    float wK = surfZone * setK;
    float lamS = TAU / spacing;
    // wu: place in the wave (0 on the crest, negative down the face in front, positive on its back);
    // xu: the same in widths of the face or the back; pr: how far through breaking (0 unbroken, 1 spent).
    float wu = 0.0, xu = 0.0, pr = 0.0, rise = 0.0, steep = 0.0, detailK = 0.0;
    if (wK > 0.004) {
      wu = fract(shorePhase / TAU + 0.5) - 0.5;
      float sdc = max(sd - wu * lamS, 0.0);
      // Where it breaks wanders along the coast, so a wave peels along the beach instead of going over all at once.
      float breakAt = (2.2 + 1.3 * vnoise(p * 0.3 + vec2(1.3, t * 0.04))) * mix(0.7, 1.0, beachK);
      rise = 1.0 - smoothstep(breakAt + 0.5, breakAt + 3.8, sdc);
      pr = 1.0 - smoothstep(0.3, breakAt, sdc);
      steep = rise * (1.0 - 0.7 * smoothstep(0.5, 1.0, pr));
      // The face narrows as the wave steepens; the back stays long and gentle.
      float wf = mix(0.18, 0.058, steep);
      float wside = wu < 0.0 ? wf : 0.24;
      xu = wu / wside;
      // Nothing of one wave reaches the next; and where a pixel covers much of a wave, the plain crest line takes over.
      detailK = (1.0 - smoothstep(0.36, 0.48, abs(wu))) * (1.0 - smoothstep(0.1, 0.3, fw / lamS));
      float hump = exp(-xu * xu) * rise * (1.0 - 0.55 * smoothstep(0.6, 1.0, pr));
      grad += outward * (-2.0 * xu / wside * hump / lamS) * (0.105 + 0.035 * exposure) * wK * detailK;
    }
    grad += outward * sin(shorePhase) * wK * 0.26 * (1.0 - detailK);

    // Disturbances (a whale coming up, a big splash): rings of waves spreading out from each, and
    // churned white water at its heart while it's fresh.
    float ripFoam = 0.0;
    if (uSwash > 0.5) {
      for (int i = 0; i < 6; i++) {
        vec4 rp = uRip[i];
        float age = t - rp.z;
        if (rp.w == 0.0 || age < 0.0 || age > 14.0) continue;
        vec2 dv = p - rp.xy;
        // Skip wave maths outside the moving footprint. Small contacts
        // have a short lifetime and never send a whale-sized wave ashore.
        bool smallContact = rp.w > 0.0 && rp.w <= 0.32;
        float reach = smallContact ? 3.5 : (rp.w < 0.0 ? 5.8 : 4.0 + age * 2.8);
        if (dot(dv, dv) > reach * reach) continue;
        float r = length(dv) + 1e-3;
        if (smallContact) {
          if (age > 2.2) continue;
          float offset = r - (0.09 + age * 1.25 + clamp(h0 * .32, -.04, .04));
          float wave = cos(offset * 23.0);
          float energy = rp.w * exp(-offset * offset / 0.07 - age * 1.45);
          grad += (dv / r) * wave * energy * 0.85;
          ripFoam += energy * (0.75 + 0.65 * wave);
          continue;
        }
        // Small player touches use the same bounded pool, with short clean rings rather than churn.
        if (rp.w < 0.0) {
          if (age > 2.5) continue;
          float x = r - (0.12 + age * 1.7);
          float env = exp(-x * x / 0.13) * (-rp.w) * exp(-age * 1.4);
          float ph = x * 16.0;
          grad += (dv / r) * cos(ph) * env * 0.35;
          ripFoam += env * (0.5 + 0.5 * cos(ph)) * 0.32;
          continue;
        }
        float front = 0.6 + age * 2.2;
        // Large impacts break across the underlying swell. Keep the bright
        // foam in the churn, leaving a displaced wave without a white rim.
        float heavy = smoothstep(0.7, 0.93, rp.w);
        float x = r - front + heavy * clamp(h0 * 3.0, -0.6, 0.6);
        float env = exp(-x * x / (0.8 + age * 0.7)) * rp.w * exp(-age * 0.3) / (1.0 + front * 0.2);
        float ph = x * 2.8;
        grad += (dv / r) * cos(ph) * env * (0.5 - 0.24 * heavy);
        ripFoam += (1.0 - heavy) * env * smoothstep(0.5, 1.0, sin(ph)) * exp(-age * 0.9) * 0.3;
        ripFoam += rp.w * exp(-r * r / (1.5 + age * 1.5)) * exp(-age * 0.5) * 0.35;
      }
    }
    // Rain: little rings spreading wherever the drops land (near the view only).
    if (uRain > 0.01) {
      float rk = uRain * (1.0 - smoothstep(25.0, 70.0, length(cameraPosition - vW)));
      for (int k = 0; k < 2; k++) {
        vec2 q = p * (1.6 + float(k) * 0.9) + float(k) * 7.3;
        vec2 c = floor(q), f = fract(q) - 0.5;
        float ph = fract(t * 0.8 + hsh(c + float(k)));
        vec2 d = f - (vec2(hsh(c + 1.3), hsh(c + 5.1)) - 0.5) * 0.5;
        float r = length(d) + 1e-4, x = r - ph * 0.45;
        grad += (d / r) * cos(x * 48.0) * exp(-x * x / 0.004) * (1.0 - ph) * 0.5 * rk;
      }
    }
    grad *= 1.0 - unresolved;
    vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
    // The sun's glitter sees only a little of the swells' slope: the rest widens it as roughness.
    vec2 gradS = grad - gSw * gK * 0.7 * (1.0 - unresolved);
    vec3 ns = normalize(vec3(-gradS.x, 1.0, -gradS.y));

    vec3 L = normalize(uSunDir);

    float crest = h0 / max(ampSum, 1e-3);

    // Body colour by depth: bright turquoise shallows -> teal -> deep navy. Colour uses a wide blur of
    // the seabed (two rings of samples), so terrace steps and the reef's drop-off fade over several
    // metres, and its depth wanders with broad noise, so the edge of the shallows meanders like a
    // real reef instead of tracing a neat ring round each island.
    float bs = 0.0;
    for (int k = 0; k < 6; k++) {
      float ak = float(k) * 1.0472;
      bs += texture2D(uHeight, clamp(uv + vec2(cos(ak), sin(ak)) * (2.4 / uWorld), 0.0, 1.0)).r;
      bs += texture2D(uHeight, clamp(uv + vec2(cos(ak + 0.5236), sin(ak + 0.5236)) * (5.5 / uWorld), 0.0, 1.0)).r;
    }
    float cdepth = max(level - mix(-7.0, (bs / 12.0) * 0.7 + hr.r * 0.3, inMap), 0.0) + uDeepen;
    // A high bank in the blur kernel must not bleach the middle of a narrow channel.
    float localDepth = max(-bed, 0.0);
    cdepth = mix(cdepth, max(cdepth, min(localDepth, 1.6)), uSwash * 0.86);
    float reefN = vnoise(p * 0.07 + 3.7) * 0.6 + vnoise(p * 0.19 - 1.3) * 0.4;
    float cd = cdepth * (0.75 + 0.5 * reefN) + (vnoise(p * 0.031 + 9.1) - 0.5) * 0.7 * smoothstep(0.3, 1.2, cdepth) + openK * 7.0 * uSwash;
    // Break the shelf into turquoise tongues and darker channels using the
    // existing reef field. Preserve the inland depth ramp and open ocean.
    float shelf = uSwash * smoothstep(0.28, 1.2, cd) * (1.0 - smoothstep(3.0, 5.8, cd));
    // Blend lagoon colour into the broad shelf before the offshore falloff.
    // The same channels drive transparency so colour and visibility agree.
    cd += shelf * ((reefN - 0.5) * 1.12 - 0.29);
    // Optical depth grows away from the sand, even on a flat reef terrace.
    float tidal = uSwash * smoothstep(0.04, 0.27, localDepth) * smoothstep(0.15, 4.8, sd);
    cd += tidal * (0.62 + reefN * 0.94) * (1.0 - smoothstep(0.7, 2.6, cd));
    float channel = smoothstep(0.85, 4.9, cd);
    float lagoon = shelf * (1.0 - channel);
    vec3 col = mix(cShallowB, cShallow, smoothstep(0.05, 0.75, cd));
    col = mix(col, cMid, smoothstep(0.6, 2.8, cd));
    col = mix(col, cDeep2, smoothstep(2.2, 5.6, cd));
    col = mix(col, cDeep, smoothstep(5.0, 10.0, cd));
    col = mix(col, vec3(0.006, 0.295, 0.265), lagoon * 0.52);
    col = mix(col, vec3(0.004, 0.112, 0.25), channel * shelf * 0.38);
    // Very soft, very large colour drift (like light and shade from passing clouds) — no visible tiling.
    float drift = vnoise(p * 0.018 + vec2(t * 0.006, -t * 0.004)) * 0.6 + vnoise(p * 0.05 - vec2(t * 0.01, 0.0)) * 0.4;
    // Broad changes in blue offshore, finer variation above the coral.
    col *= 1.0 + (drift - 0.5) * (0.14 + 0.26 * openK * uSwash);
    col *= 1.0 + (reefN - 0.5) * shelf * 0.27;
    // Ruffled wind patches read slightly darker and bluer than the glassy calms.
    col *= mix(1.04, 0.93, gWind * smoothstep(1.5, 4.0, cdepth));

    // Deep water transmits only a dim suggestion. Reflections, foam and sun
    // glitter are added afterwards, keeping the silhouette under the surface.
    if (uDeepShadow.w > .001 && uSwash > .5 && cdepth > 5.5 &&
        distance(p, uDeepShadow.xy) < 48.0) {
      vec2 silhouette = deepSeaShape(p, fw);
      float deep = smoothstep(5.5, 7.0, cdepth);
      float view = smoothstep(.12, .58, abs(V.y));
      float visibility = uDeepShadow.w * deep * view * mix(.55, 1.0, uDay);
      col *= 1.0 - visibility * (silhouette.x * .27 + silhouette.y * .025);
    }
    // Streaks of pale shell sand and shadowed water over the reef use
    // the existing colour field, leaving lakes and the open sea alone.
    float sandbar = smoothstep(.52,.79,reefN);
    col *= 1.0 - lagoon * (.24 - .28*sandbar);
    float dayK = mix(0.3, 1.0, uDay);
    float ndl = max(dot(n, L), 0.0);
    vec3 lit = col * (0.78 + 0.22 * ndl) * mix(vec3(1.0), uSunCol, 0.15) * dayK;
    // The swells read as long, soft bands: crests catch a little more light, troughs sit darker
    // (strongest at middle distances; close up the ripples take over, far off it all evens out).
    float swellK = smoothstep(1.5, 5.0, depth) * (1.0 - smoothstep(0.35, 1.3, fw)) * uSwash;
    lit *= 1.0 + 0.20 * clamp(crest, -1.0, 1.0) * swellK;
    // Gentle light through the swell tops (every pow() base is clamped to 0..1: pow of a tiny negative
    // rounding error is NaN on some GPUs, and one NaN pixel turns the whole frame black once bloom spreads it).
    float back = pow(clamp(dot(-V, L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    float crestK = smoothstep(0.35, 0.75, vnoise(p * 0.09 + vec2(t * 0.03, 0.0)) * 0.7 + gWind * 0.5);
    lit += vec3(0.03, 0.16, 0.18) * clamp(crest, 0.0, 1.0) * (0.3 + back) * dayK * smoothstep(0.8, 3.0, depth) * 0.55 * crestK;

    // A corresponding glint at the surface keeps the net legible over reef
    // geometry. The sand carries the stronger, depth-filtered projection.
    float causK = (1.0 - smoothstep(.55, 3.1, cdepth)) * smoothstep(.01,.22,depth)
      * (1.0 - smoothstep(.055,.2,fw));
    if (causK > .005) {
      float glint = caustic(p, t);
      lit += vec3(.67,.94,.81) * glint * causK * .52 * uDay * (1.0 - uStorm*.78);
    }

    // Sky reflection (Fresnel), kept soft so the water keeps its colour.
    vec3 R = reflect(-V, n);
    float ry = clamp(R.y, 0.0, 1.0);
    vec3 skyR = mix(uSkyCol * 0.95 + vec3(0.04), uSkyCol * vec3(0.42, 0.56, 0.75), ry);
    // Fair-weather clouds mirrored in the sea: a soft, drifting cloud layer seen along the reflected
    // ray (with parallax, so it slides across the waves as the view moves).
    vec2 cq2 = (p + R.xz / max(ry, 0.08) * 45.0) * 0.011 + vec2(t * 0.0035, t * 0.0021);
    float cloud = smoothstep(0.5, 0.82, vnoise(cq2) * 0.6 + vnoise(cq2 * 2.3 + 1.7) * 0.28 + vnoise(cq2 * 5.3 + 4.1) * 0.12);
    cloud *= 1.0 - unresolved;
    skyR = mix(skyR, vec3(0.96, 0.95, 0.93) * (0.75 + 0.25 * ry), cloud * 0.55 * (1.0 - uStorm * 0.5));
    skyR *= mix(0.28, 1.0, uDay);
    float F = 0.02 + 0.98 * pow(clamp(1.0 - dot(n, V), 0.0, 1.0), 5.0);
    F = clamp(F * 1.2 + 0.02, 0.0, 0.6);
    lit = mix(lit, skyR, F);

    // The island in the water. Looking straight down nothing but sky is mirrored.
    float steepK = 1.0 - smoothstep(0.86, 0.985, V.y);
    vec3 mirrorCol = skyR;
    vec3 reflGlow = vec3(0.0);
    float reflA = 0.0;
    if (uReflectK > 0.001) {
      // The mirrored picture, pushed about by the waves' slope (less with distance) and smeared a
      // little along the reflected ray, as ripples do.
      vec4 rc = uReflectMat * vec4(vW, 1.0);
      vec2 ruv = rc.xy / max(rc.w, 1e-3) + clamp(grad, -0.6, 0.6) * vec2(0.6, 1.0) * (0.5 / max(camD * 0.1, 1.0));
      vec4 rf = mix(texture2D(uReflect, clamp(ruv, 0.0, 1.0)), texture2D(uReflect, clamp(ruv + vec2(0.0, 0.008), 0.0, 1.0)), 0.4);
      // (Bounded: one wild value here would spread through the bloom.)
      rf = min(max(rf, vec4(0.0)), vec4(6.0, 6.0, 6.0, 1.0));
      vec2 re = smoothstep(vec2(0.0), vec2(0.03), ruv) * (1.0 - smoothstep(vec2(0.97), vec2(1.0), ruv));
      rf *= re.x * re.y;
      // Far stronger than a real sea seen from this high would show, and glassier in the calms.
      float rk = (1.0 - unresolved) * uReflectK * steepK * clamp(0.34 + F * 1.4, 0.0, 0.75) * (1.0 - 0.35 * gWind);
      lit = lit * (1.0 - rk * rf.a) + rf.rgb * rk;
      mirrorCol = mirrorCol * (1.0 - rf.a * uReflectK) + rf.rgb * uReflectK;
      reflGlow = rf.rgb * rk;
      reflA = rk * rf.a * 0.85;
    }
    if (uMirror > 0.5 && uSwash > 0.5 && inside > 0.5 && sd < 4.5) {
      // The cheap stand-in: follow the reflected ray over the height map for a few steps; where it
      // meets land (taken to carry a couple of metres of trees or roofs above the beach), the water
      // takes a dark green mirror of it. Only close inshore, on the side of the coast facing the view.
      vec2 hv = -V.xz;
      float hl = max(length(hv), 1e-3);
      float climb = V.y / hl;
      float m = 0.0;
      for (int k = 0; k < 3; k++) {
        float dd = 0.8 + float(k) * 1.1;
        float hgt = textureLod(uHeight, clamp(uv + (hv / hl * dd + clamp(grad, -0.6, 0.6) * 1.2) / uWorld, 0.0, 1.0), 0.0).r;
        float top = hgt + 2.2 * smoothstep(0.3, 0.8, hgt);
        m = max(m, smoothstep(0.0, 0.7, top - dd * climb) * step(0.05, hgt));
      }
      m *= steepK * (1.0 - smoothstep(3.0, 4.5, sd));
      lit = mix(lit, vec3(0.045, 0.1, 0.06) * dayK + lit * 0.25, m * 0.36);
      reflA = m * 0.3;
    }

    // Sun (or moon) on the water: glitter off a rough sea. The waves too small to draw at this distance
    // widen the reflection (their slope variance, gVar), so far off it spreads into a soft, dim path
    // and close up it tightens into bright glints: never a blown-out sheet, or rows of streaks.
    vec3 H = normalize(L + V + vec3(0.0, 1e-4, 0.0));
    float nh = clamp(dot(ns, H), 1e-3, 1.0);
    float nh2 = nh * nh;
    float m2 = 0.003 + (gVar + gSwVar * gK * gK * 0.9) * 2.0 + 0.009 * smoothstep(30.0, 260.0, camD);
    float Dg = exp(-(1.0 - nh2) / (nh2 * m2)) / (3.14159 * m2 * nh2 * nh2);
    float Fh = 0.02 + 0.98 * pow(clamp(1.0 - dot(H, V), 0.0, 1.0), 5.0);
    float glare = min(Dg * Fh / (4.0 * max(dot(ns, V), 0.2)), 5.0);
    // Close up, the glitter breaks into twinkling points, each on its own slow timing.
    vec2 gp = p * 4.0;
    vec2 cell = floor(gp);
    float r1 = hsh(cell);
    float twinkle = pow(clamp(0.5 + 0.5 * sin(t * (0.7 + r1 * 0.9) + r1 * 40.0), 0.0, 1.0), 3.0);
    vec2 fc = fract(gp) - 0.5 - (vec2(hsh(cell + 11.3), hsh(cell + 5.9)) - 0.5) * 0.55;
    // Feather the point over its pixel footprint before it fades out at distance.
    float dot1 = 1.0 - smoothstep(0.0, 0.17 + min(fw, 0.08), length(fc));
    float spark = step(0.76, hsh(cell + 9.1)) * twinkle * dot1 * min(Dg * 0.02, 1.0) * 3.6 * (1.0 - smoothstep(0.03, 0.08, fw));
    // At night the moon path is softened so the living light reads over it.
    float sunVis = (1.0 - uStorm * 0.85) * smoothstep(-0.02, 0.12, L.y) * (1.0 - 0.75 * (1.0 - smoothstep(0.28, 0.58, uDay)));
    lit += uSunCol * (glare * 0.9 + spark * (0.8 + 0.38 * uDay)) * uSunI * 0.3 * sunVis;

    // A broad apricot reflection around the low sun, outside the tight specular path.
    float halo = smoothstep(0.52, 1.0, dot(R, L)) * (1.0 - smoothstep(0.12, 0.62, L.y));
    lit += uSunCol * (0.19 * halo * sunVis * uDay * uSwash);

    // A soft path across the wave faces, independent of the star highlights.
    float silver = smoothstep(.84, .995, dot(R, L)) * (1.0 - uDay) * sunVis;
    lit += vec3(.13, .22, .32) * silver * uSwash;

    // Whitecaps: thick in storms; in fair weather a few flecks where the wind ruffles the open water.
    float capN = vnoise(p * 1.7 + vec2(t * 0.25, -t * 0.15));
    float cap = smoothstep(0.5, 0.85, crest + (capN - 0.5) * 0.5) * smoothstep(2.5, 5.0, cdepth);
    cap *= smoothstep(0.55, 0.85, vnoise(p * 3.4 - vec2(t * 0.5, t * 0.3))) * (uStorm * 1.2 + gWind * 0.3 * (1.0 - uStorm));
    cap *= 1.0 - smoothstep(0.14, 0.65, fw);
    lit = mix(lit, cFoam * mix(0.3, 1.0, uDay), clamp(cap, 0.0, 1.0) * 0.85);

    if (uSwash > 0.5 && uShadeStrength > 0.001) {
      float shadowK = texture2D(uCloudShade, p * uShadeScale + 0.5).r;
      lit *= 1.0 - vec3(0.32, 0.26, 0.18) * shadowK * uShadeStrength * (1.0 - unresolved);
    }
    // Shoreline: a white lip that follows the swash up and down the sand.
    float fn = vnoise(p * 1.1 + t * 0.12);
    // Thickest as a wave surges up the sand, thinning as it drains away.
    float surge = smoothstep(0.0, 0.12, fSw) * (1.0 - smoothstep(0.2, 0.55, fSw)) * setK * uSwash;
    float shoreWidth = mix(0.05 + 0.06 * fn, 0.055 + 0.105 * fn + 0.135 * surge, uSwash);
    float shore = (1.0 - smoothstep(0.0, shoreWidth, depth)) * mix(1.0, mix(0.45, 1.0, exposure) * beachK, uSwash);
    if (uSwash > 0.5 && depth < 0.32) {
      // Let the swash feather into disconnected fingers on sheltered sand.
      float flecks = vnoise(p * 5.6 - outward * runup * 0.8 + t * 0.14);
      float fringe = 1.0 - smoothstep(0.015, 0.29, depth);
      // A thin white leading edge, widening into bubbles only during run-up.
      float lip = 1.0 - smoothstep(.008,.045+.024*flecks,depth);
      float fizz = caustic(p*2.7 - outward * runup * .42, t);
      shore = max(shore * (.54 + .55*flecks), lip * beachK * (.64+.31*fn))
            + fizz * fringe * beachK * (.58+.42*surge)
            + fringe * beachK * smoothstep(0.49, 0.75, flecks) * (0.32 + 0.35 * surge);
    }
    // Breakers, shaded (see "Breakers" above for wu, xu, pr).
    float surfFoam = 0.0, foamTone = 1.0;
    if (wK > 0.004) {
      float front = step(wu, 0.0);
      float dK = wK * detailK;
      // The face in front of the crest stands in its own shadow, deeper and greener as it steepens;
      // the trough ahead of it sits a little darker still.
      float face = front * smoothstep(-2.4, -0.9, xu) * (1.0 - smoothstep(-0.5, 0.05, xu));
      float faceK = face * (0.3 + 0.7 * steep) * (1.0 - 0.6 * pr) * dK;
      lit = mix(lit, lit * vec3(0.5, 0.74, 0.74) + vec3(0.0, 0.035, 0.03) * dayK, 0.75 * faceK);
      float troughK = front * smoothstep(-5.0, -2.6, xu) * (1.0 - smoothstep(-2.6, -1.4, xu)) * rise * dK;
      lit *= 1.0 - 0.16 * troughK;
      // Light coming through the thin lip just under the crest, before it goes over.
      float lip = front * smoothstep(-1.1, -0.35, xu) * steep * (1.0 - smoothstep(0.1, 0.5, pr)) * dK;
      lit += vec3(0.05, 0.32, 0.27) * lip * (0.35 + back) * dayK;
      // The back of the wave lies open to the sky, and the unbroken crest glints.
      lit += vec3(0.1, 0.19, 0.2) * (1.0 - front) * exp(-xu * xu) * rise * (1.0 - 0.5 * pr) * dK * dayK;
      lit += vec3(0.3, 0.46, 0.46) * exp(-xu * xu * 9.0) * rise * (1.0 - smoothstep(0.0, 0.25, pr)) * dK * dayK;
      // White water. The lip whitens first; then the foam front runs down and ahead of the face (a
      // ragged, scalloped edge), solid where it tumbles, and behind it a lace that thins into holes
      // and flecks the further the wave has left it.
      // Carry foam shoreward and stretch the trailing fragments back out.
      vec2 washUV = p + outward * (0.26 * sin(shorePhase) + 0.12 * pr);
      float n1 = mix(vnoise(washUV * 2.4 + vec2(t * 0.3, -t * 0.22)), .48, currentSpeed * .5) + currentLace * .52;
      float n2 = mix(vnoise(washUV * 6.5 - vec2(t * 0.45, t * 0.3)), 0.5, smoothstep(0.055, 0.22, fw));
      float tip = smoothstep(0.0, 0.14, pr);
      float aa = fw / lamS;
      float ahead = 0.03 + 0.17 * smoothstep(0.0, 0.8, pr) + 0.074 * (n1 - 0.5) + 0.029 * (n2 - 0.5);
      float foamFront = smoothstep(-ahead - aa, -ahead + 0.012 + aa, wu);
      float roller = foamFront * (1.0 - smoothstep(-0.005, 0.03 + 0.02 * n1, wu));
      float tu = clamp((wu - 0.01) / (0.05 + 0.3 * pr), 0.0, 1.0);
      float lace = (1.0 - abs(n1 * 2.0 - 1.0)) * 0.65 + n2 * 0.35;
      float gap = mix(0.18, 0.92, tu);
      float tail = step(0.0, wu) * smoothstep(gap, gap + 0.14, lace) * (1.0 - tu * tu);
      surfFoam = max(roller * smoothstep(.14, .54, n2 * .6 + n1 * .4), tail * (.54 + .43 * n1)) * tip * dK * mix(0.75, 1.0, exposure);
      // The tumbling front is shaded underneath and throws a thin shadow on the water ahead of it,
      // so it reads as a rolling bank of foam rather than a painted line.
      foamTone = mix(1.0, mix(0.8, 1.05, smoothstep(-ahead, -ahead * 0.3, wu)), roller);
      lit *= 1.0 - 0.3 * (1.0 - foamFront) * smoothstep(-ahead - 0.06 - aa, -ahead, wu) * tip * dK;
    }
    // Far off, where a wave is only a pixel or two across, the plain crest line stands in.
    float farLine = line * (1.0 - detailK) * (.38 + .62*fn);
    lit += vec3(0.24, 0.4, 0.4) * farLine * (1.0 - breaking) * dayK;
    surfFoam += farLine * mix(0.3, 1.0, breaking) * 0.6;
    // The foam left behind as a wave drains back down the beach: a sheet that opens into a net of
    // holes, drawn out seaward as it runs off.
    float backwash = 0.0;
    if (uSwash > 0.5 && depth < 0.34 && exposure * beachK > 0.02) {
      float drain = smoothstep(0.26, 0.5, fSw) * (1.0 - smoothstep(0.62, 0.97, fSw));
      float cells = (1.0 - abs(vnoise(p * 4.2 - outward * fSw * 3.0) * 2.0 - 1.0)) * 0.75 + vnoise(p * 9.0 + 3.0) * 0.25;
      float holes = mix(0.3, 0.72, smoothstep(0.3, 0.9, fSw));
      // A fine bright rim at the edge of each opening dissolves into softer foam.
      float lace = smoothstep(holes - 0.06, holes + 0.08, cells);
      float sheet = smoothstep(holes + 0.08, holes + 0.24, cells);
      backwash = (1.0 - smoothstep(0.0, 0.3, depth)) * drain * exposure * beachK
               * lace * (1.42 - 0.6 * sheet);
    }
    // The old gentle ripples on rivers and pools.
    float bandMask = (1.0 - smoothstep(0.08, 0.5, depth)) * (1.0 - uSwash);
    float bands = smoothstep(0.7, 0.97, sin(depth * 11.0 - t * 1.1 + fn * 3.0) * 0.5 + 0.5) * bandMask;
    // A crest piles up against stone, then drains in broken ribbons.
    float hit = smoothstep(0.12, 0.8, crestBand * setK + 0.16 * crest);
    float rebound = smoothstep(0.54, 0.94, sin(shorePhase - hr.g * 4.2 - fn));
    float rock = hr.g * (0.32 + 0.22 * fn + 0.84 * hit + 0.4 * rebound * fn);
    rock *= mix(1.0, 0.72 + 0.48 * exposure, uSwash);
    float foam = clamp(shore * 0.9 + bands * 0.4 + rock * 0.85 + surfFoam * 0.95 + backwash * 0.6, 0.0, 1.0);
    foam *= smoothstep(0.2, 0.5, vnoise(p * 2.6 + vec2(t * 0.3, -t * 0.2)) + shore * 0.8 + rock * 0.4 + surfFoam * 1.6);
    foam *= inside * step(bed, level);
    // The white water round a disturbance, broken into lacy foam (out at sea too, beyond the map).
    foam = max(foam, currentLace * (.22 + .56 * rock + .34 * uFlow));
    foam = max(foam, clamp(ripFoam, 0.0, 1.0) * smoothstep(0.3, 0.7, vnoise(p * 4.6 + vec2(t * 0.2, -t * 0.15)) * 0.7 + vnoise(p * 1.3 - t * 0.1) * 0.3 + ripFoam * 0.4));
    foam *= step(bed, level);
    lit = mix(lit, cFoam * mix(0.3, 1.05, uDay) * foamTone, foam);

    // Night bioluminescence (sea only; rivers, pools and wet sand never glow). Reuses the live
    // seabed/shore texture, so sculpting the coast moves it too. uDay keeps a 0.25 moonlit floor.
    //  - a gentle living blue over the whole sea, the shallows round the islands glowing turquoise
    //    from within;
    //  - drifting streams of plankton: long winding ribbons of tiny twinkling specks that follow
    //    the currents between the islands (a soft haze from afar, sparkles close up);
    //  - stirred water lights up: breaking surf, the swash line and the backwash glow cyan.
    float bioNight = 1.0 - smoothstep(0.28, 0.58, uDay);
    float bioA = 0.0;
    if (uSwash > 0.5 && bioNight > 0.001) {
      float shallowK = (1.0 - smoothstep(0.35, 3.4, cdepth)) * smoothstep(0.02, 0.3, depth) * inside * (1.0 - edgeFade);
      float midK = smoothstep(0.5, 1.8, cdepth) * (1.0 - smoothstep(5.5, 10.0, cdepth));
      float nearIsle = 1.0 - openK;
      // Gentle base glow: slow breathing patches so the lagoon light is never flat.
      float breathe = 0.75 + 0.25 * vnoise(p * 0.07 + vec2(t * 0.02, -t * 0.015));
      // Tint rather than brighten: deep water sinks to ink-navy, the channels near the islands to a
      // rich blue, and the shallows glow saturated turquoise, as if lit from beneath.
      vec3 nightSea = mix(vec3(0.004, 0.022, 0.085), vec3(0.008, 0.07, 0.2), midK * nearIsle);
      nightSea = mix(nightSea, vec3(0.0, 0.26, 0.36) * breathe, shallowK);
      lit = mix(lit, nightSea, bioNight * 0.78);
      // Currents: domain-warped ridge noise makes long, winding ribbons.
      vec2 flow = p + vec2(t * 0.05, -t * 0.035);
      vec2 warp = vec2(gnoise(flow * 0.045), gnoise(flow * 0.045 + 7.3)) - 0.5;
      vec2 q = flow + warp * 9.0;
      float ridge = 1.0 - abs(gnoise(q * 0.06) * 2.0 - 1.0);
      float ribbon = smoothstep(0.38, 0.9, ridge) * smoothstep(0.25, 0.65, gnoise(q * 0.15 + 3.0));
      // A second, narrower set of drifts between the main streams.
      float ridge2 = 1.0 - abs(gnoise(q * 0.16 + 11.0) * 2.0 - 1.0);
      ribbon = max(ribbon, smoothstep(0.78, 0.97, ridge2) * 0.5);
      // Rich near the islands; a thinner scatter carries on across the open sea, past the map.
      float habitat = (midK * 0.85 + shallowK * 0.55) * nearIsle + 0.12 * openK;
      float bloom = smoothstep(.48, .96, sin(t * .049 + .9 * sin(t * .021))) * (1.0 - uStorm);
      float stream = ribbon * habitat * bioNight * (.32 + .88 * bloom);
      // Specks drift along the stream a little faster than the water.
      vec2 sq = q + vec2(t * 0.12, 0.0);
      float specks = plankton(sq * 5.5, t, fw * 5.5) * 0.75 + plankton(sq * 2.7 + 19.0, t * 0.8, fw * 2.7);
      // Plankton gathers in clouds within the stream rather than spreading evenly.
      float clumps = gnoise(sq * 0.7 + 23.0);
      specks *= 0.35 + 1.3 * smoothstep(0.3, 0.8, clumps);
      // The soft haze of a drift belongs to the rich water near the islands; out at sea only a few specks.
      lit += vec3(0.01, 0.2, 0.62) * stream * 0.3 * nearIsle;
      lit += vec3(0.05, 0.5, 1.7) * stream * specks * 0.44;
      // Far off, the specks shrink below a pixel: their average light keeps the drifts visible.
      float farK = smoothstep(0.06, 0.3, fw * 5.5);
      lit += vec3(0.02, 0.32, 1.05) * stream * farK * nearIsle * (0.35 + 0.65 * smoothstep(0.3, 0.8, clumps)) * 0.42;
      // Lone sparks scattered through the shallows and channels.
      vec2 lp = p * 1.6 + vec2(t * 0.03, 0.0) + 5.0;
      float lone = plankton(lp, t * 1.3, fw * 1.6) * step(0.82, hsh(floor(lp) + 3.3));
      lit += vec3(0.06, 0.55, 1.6) * lone * habitat * bioNight * 0.16;
      // Stirred water: the surf, swash and backwash light up where they churn.
      float churn = 0.4 + 0.6 * smoothstep(0.3, 0.75, vnoise(p * 1.4 + vec2(t * 0.25, -t * 0.18)));
      float stir = clamp(surfFoam * 0.8 + shore * 0.55 + backwash * 0.6 + bloom * ripFoam * .46, 0.0, 1.0) * inside;
      lit += vec3(0.08, 0.7, 1.45) * stir * churn * bioNight * (.45 + bloom);
      // Glowing water is seen, not seen through.
      bioA = clamp(shallowK * 0.5 + stream * 0.5 + stir * 0.6, 0.0, 0.85) * bioNight;
      // Torches, fires and the volcano's glow still show in the mirror over the night sea's own light.
      lit += reflGlow * bioNight * 0.7;
    }

    // Deep water stays slightly translucent so whales, rays and fish schools show beneath the surface
    // (less of the featureless sea floor shows through far out).
    float alpha = mix(0.22, 0.6, smoothstep(0.0, 0.9, cdepth));
    alpha = mix(alpha, 0.66, smoothstep(0.9, 3.6, cdepth));
    // Reveal the reef when looking down in clear daylight. Keep grazing reflections intact.
    float reef = smoothstep(0.12, 0.75, cdepth) * (1.0 - smoothstep(1.35, 3.6, cdepth));
    alpha -= (0.13 * reef + 0.058 * lagoon) * uSwash * uDay * (1.0 - uStorm) * V.y * V.y;
    alpha = mix(alpha, max(alpha, .65), tidal * .84);
    alpha = mix(alpha, 0.86, openK * uSwash);
    // Crystal-clear over the coral, so its colours show through.
    // Keep the edge texel from stretching a transparent reef out to the horizon.
    alpha *= mix(1.0, hr.a, inMap);
    alpha = mix(alpha, 1.0, edgeFade * uSwash);
    alpha = max(alpha, foam);
    alpha = max(alpha, bioA);
    // A mirrored island hides the sea floor behind it.
    alpha = max(alpha, reflA);
    // Wet sand just above the water line: dark and glossy, no water colour. It mirrors the sky (and
    // the island, where that is drawn) more the lower the view, and catches the sun.
    if (wet > 0.0) {
      float glossK = clamp(0.2 + 2.2 * pow(clamp(1.0 - V.y, 0.0, 1.0), 5.0), 0.0, 0.7);
      float sunSpot = pow(clamp(H.y, 0.0, 1.0), 220.0) * sunVis * uSunI * 0.22;
      lit = mix(vec3(0.2, 0.17, 0.12) * dayK, mirrorCol, glossK) + uSunCol * sunSpot;
      alpha = 0.62 * wet;
    }
    #ifdef USE_FOG
      if (any(isnan(lit)) || any(isinf(lit)) || isnan(alpha) || isinf(alpha)) {
        lit = fogColor;
        alpha = 1.0;
      }
    #endif
    gl_FragColor = vec4(lit, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Sea mist ring: the far ocean melts into the haze, hiding the edge of the water plane.
    #ifdef USE_FOG
      // A round horizon: well beyond the islands the sea melts into the haze, so the edge of the
      // water plane (and any hint of the square map) never shows, even zoomed right out.
      float rim = smoothstep(uWorld * 1.1, uWorld * 2.65, length(vW.xz)) * 0.92;
      // A sea-blue haze rather than flat grey, so it reads as distance, not a wall of mist.
      vec3 hazeCol = mix(fogColor, cDeep * 1.5 + vec3(0.02, 0.05, 0.08) * uDay, 0.5);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeCol, rim);
      gl_FragColor.a = mix(gl_FragColor.a, 1.0, rim);
      // Match the sky before the far plane cuts through the sea. The
      // distance gate keeps the reef clear in low, close-up camera shots.
      // A continuous angular band independent of render resolution.
      float horizon = (1.0 - smoothstep(.006, .055, abs(V.y))) * smoothstep(90.0, 300.0, camD) * uSwash;
      gl_FragColor = mix(gl_FragColor, vec4(fogColor, 1.0), horizon);
    #endif
    #include <fog_fragment>
  }
`;

/**
 * Waterfall curtain: glassy teal water sliding over the lip, breaking into falling ropes of
 * white water that accelerate and aerate toward the bottom, with ragged, wind-torn edges.
 */
const fallFrag = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uDay;
  uniform float uLayer;
  varying vec2 vUv;
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    float u = vUv.x, v = vUv.y; // v: 0 at the lip, 1 at the pool
    float t = uTime + uLayer * 7.3;
    // Falling water speeds up: scroll position grows faster than linearly down the fall.
    float fall = pow(v, 0.65) * 4.0 - t * (1.6 + uLayer * 0.3);
    // Flow separates at fixed notches in the lip. Fine strands bend as they fall.
    float strand = u + 0.016 * sin(fall * 2.2 + u * 17.0) * v;
    float flow = smoothstep(0.18, 0.73, vnoise(vec2(strand * 13.0, uLayer + 1.7)));
    float ropes = vnoise(vec2(u * (16.0 + uLayer * 6.0), fall)) * 0.6 + vnoise(vec2(strand * 34.0, fall * 2.1 + 3.0)) * 0.4;
    float streak = vnoise(vec2(strand * 60.0, fall * 3.5 + 9.0));
    // Aeration: glassy at the lip, turning white as it falls.
    float aer = smoothstep(0.05, 0.7, v) * 0.75 + ropes * 0.35;
    vec3 glass = vec3(0.035, 0.37, 0.39);
    vec3 white = vec3(0.95, 0.99, 1.0);
    vec3 col = mix(glass, white, clamp(aer * 0.35 + streak * 0.33 + flow * 0.24 + smoothstep(0.82, 1.0, v) * 0.4 - 0.06, 0.0, 1.0));
    // Faceted vertical bands, as if the sheet of water were cut into flat strips.
    float band = hsh(vec2(floor(u * 11.0 + sin(v * 3.0) * 0.4), uLayer));
    col *= 0.73 + 0.15 * band + 0.26 * streak;
    // Ragged, wobbling side edges and gaps between the ropes lower down.
    float wob = (vnoise(vec2(v * 6.0 - t * 1.2, uLayer * 5.0)) - 0.5) * 0.12 * (0.3 + v);
    float edge = smoothstep(0.0, 0.1 + 0.08 * v, u + wob) * smoothstep(0.0, 0.1 + 0.08 * v, 1.0 - u - wob);
    float gaps = mix(1.0, smoothstep(0.25, 0.55, ropes), smoothstep(0.15, 0.8, v) * (0.55 + uLayer * 0.35));
    float thread = smoothstep(.42,.76, .65 * ropes + .35 * streak);
    float glint = 1. - smoothstep(.0,.064,abs(v - .092 + .035 * (flow - .5)));
    col = mix(col, white, glint * .44 + thread * .34);
    float a = edge * gaps * mix(.23,.95,flow) * (.52 + .32 * ropes + .24 * thread);
    // Blend in from the river at the top; soften into the plunge foam at the bottom.
    a *= smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.93, 1.0, v));
    a *= mix(1.0, 0.7, uLayer);
    if (a < 0.02) discard;
    gl_FragColor = vec4(col * mix(0.32, 1.0, uDay), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;
const fallVert = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

/** Churning white water and ripples spreading from where the fall hits the pool. */
const plungeFrag = /* glsl */ `
  ${CAUSTIC_GLSL}
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uDay;
  varying vec2 vUv;
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    // Stretched along the flow: the foam trails away downstream.
    p.y = p.y > 0.0 ? p.y * 0.75 : p.y * 1.5;
    float r = length(p);
    float t = uTime;
    float churn = vnoise(p * 5.0 + vec2(0.0, -t * 1.8)) * 0.6 + vnoise(p * 9.0 + vec2(t * 0.9, -t * 1.3)) * 0.4;
    float core = 1.0 - smoothstep(0.1, 0.62, r + (churn - 0.5) * 0.3);
    // Bubbles stretch downstream and tear apart at the edge of the spray.
    vec2 wake = p * vec2(12.8,10.1) + churn * 1.4 - vec2(0.0, t * .83);
    float spray = vnoise(wake * 3.8 + t * .72);
    float lace = smoothstep(.09, .39, caustic(wake, t) + .23 * (spray - .5));
    float froth = (lace + .37 * smoothstep(.62,.86,spray))
      * smoothstep(.11,.61,churn) * (1.0 - smoothstep(.29,.83,r));
    // Round bubbles drifting away from the churn.
    vec2 bq = (p + vec2(0.0, -t * 0.06)) * 14.0;
    vec2 bc = floor(bq);
    vec2 bf = fract(bq) - 0.5 - (vec2(hsh(bc + 1.3), hsh(bc + 7.1)) - 0.5) * 0.6;
    float bubbles = step(0.72, hsh(bc)) * (1.0 - smoothstep(0.12, 0.22, length(bf))) * (1.0 - smoothstep(0.35, 0.95, r));
    // Broken wavelets move beyond the plunge foam and dissipate in the pool.
    float pulse = smoothstep(.65,.99,sin(27. * r - 5.6 * t + 4.1 * churn));
    pulse *= smoothstep(.31,.72, .7 * churn + .3 * spray) * (.25 + .75 * lace);
    froth += pulse * smoothstep(.31,.54,r) * (1. - smoothstep(.55,.94,r)) * churn * .53;
    float a = clamp(core * (0.19 + churn * 0.73) + froth * 0.84 + bubbles * 0.55 * (1.0 - core), 0.0, 1.0);
    vec2 border = abs(vUv * 2. - 1.);
    a *= 1. - smoothstep(.73, .99, max(border.x, border.y));
    if (a < 0.02) discard;
    gl_FragColor = vec4(vec3(0.95, 0.99, 1.0) * mix(0.32, 1.0, uDay), a * 0.92);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/**
 * The waterfall's plunge pool: clear turquoise, a pale sandy shallow rim shading to deep teal in
 * the middle, with moving ribbons of light and a bright water line at the edge.
 * Partly see-through so the rocks on the bottom show.
 */
const poolVert = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  attribute float aIn;
  varying vec2 vUv;
  varying float vIn;
  varying vec3 vPoolWorld;
  void main() {
    vUv = uv;
    vIn = aIn;
    vPoolWorld = (modelMatrix * vec4(position, 1.)).xyz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const poolFrag = /* glsl */ `
  ${CAUSTIC_GLSL}
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uDay;
  uniform float uR;
  uniform sampler2D uReflect;
  uniform mat4 uReflectMat;
  uniform float uReflectK;
  varying vec2 vUv;
  varying float vIn;
  varying vec3 vPoolWorld;
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 hsh2(vec2 p){ return vec2(hsh(p), hsh(p + 17.31)); }
  float vnoise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), u.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    vec2 q = vUv * 2.0 - 1.0;
    float r = length(q) + (vnoise(q * 3.2) - .5) * .14 + (vnoise(q * 8.0) - .5) * .05;
    // Only over the basin: never hanging past its edge above lower ground.
    if (r > 1.0 || vIn < 0.02) discard;
    // Depth from the real basin under each vertex: pale and sandy at the edges, deep in the middle.
    float depth = smoothstep(0.05, 1.0, vIn);
    // Linear colours (the output is converted to sRGB): sandy shallows, turquoise, deep teal.
    vec3 shallow = vec3(0.34, 0.62, 0.45);
    vec3 mid = vec3(0.012, 0.37, 0.34);
    vec3 deep = vec3(0.004, 0.123, 0.15);
    vec3 col = mix(shallow, mid, smoothstep(0.0, 0.42, depth));
    col = mix(col, deep, smoothstep(0.5, 1.0, depth));
    // The waterfall stirs the same ribbons seen across the reef. Subtle
    // patchy shade breaks up the deeper, otherwise flat centre of the basin.
    vec2 basin = q * uR;
    float current = vnoise(basin*1.35 + vec2(.05,-.16)*uTime);
    float line = caustic(basin*1.52 + .34*current, uTime*1.45);
    float shelf = vnoise(basin*2.65 + current);
    col = mix(col,mid,.38*depth*smoothstep(.28,.87,shelf));
    col *= .72 + current*.46;
    col += vec3(.4,.93,.82) * line * mix(.53,.16,depth) * (.37 + current);
    // Bright water line against the rim.
    float rim = 1.0 - smoothstep(0.02, 0.22, vIn);
    col = mix(col, vec3(0.85, 0.95, 0.9), rim * 0.35);
    float a = mix(0.38, 0.84, depth);
    a = max(a, rim * 0.8);
    col *= mix(.3, 1., uDay);
    if (uReflectK > .001) {
      vec4 proj = uReflectMat * vec4(vPoolWorld, 1.);
      vec2 uvMirror = proj.xy / max(.001, proj.w);
      uvMirror += (vec2(current, shelf) - .5) * vec2(.014, .027);
      vec2 edge = min(uvMirror, 1. - uvMirror);
      float fade = smoothstep(.0, .045, min(edge.x, edge.y));
      vec4 image = texture2D(uReflect, clamp(uvMirror, .0, 1.));
      float grazing = 1. - abs(normalize(cameraPosition - vPoolWorld).y);
      float weight = (.12 + .55 * grazing * grazing) * depth * fade * uReflectK;
      col = mix(col, image.rgb, weight * image.a);
    }
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function makeSoftSprite(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Ocean, rivers, the waterfall pool and waterfall with mist.
 * Depth comes from a seabed height texture (terrain height per half-cell), so it works for
 * rivers above sea level as well as the ocean and needs no depth pre-pass.
 */
/**
 * A river's water: a grid over everything within the channel's half-width of its course, each
 * vertex at the height of the nearest stretch (never rising downstream). Unlike a ribbon swept
 * along the course, it can't fold or double over itself where a lowland river doubles back. The
 * grid's triangles are trimmed along smooth lines (no stepped edges): the channel's sides, a
 * straight edge across the channel just behind a waterfall's lip (its falling curtain takes over), and
 * round the plunge pool's basin (which has a surface of its own).
 */
export function riverSurface(points: { x: number; y: number; z: number }[], fall?: { x: number; z: number; dx: number; dz: number; poolR: number } | null): THREE.BufferGeometry | null {
  if (points.length < 3) return null;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)), false, 'centripetal');
  const pts = curve.getSpacedPoints(points.length * 3);
  for (let k = 1; k < pts.length; k++) pts[k].y = Math.min(pts[k].y, pts[k - 1].y);
  const half = 1.35, step = 0.25;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z);
    x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z);
  }
  const pad = half + step * 2;
  x0 = Math.floor((x0 - pad) / step) * step; z0 = Math.floor((z0 - pad) / step) * step;
  const nx = Math.ceil((x1 + pad - x0) / step) + 1, nz = Math.ceil((z1 + pad - z0) / step) + 1;
  const dist = new Float32Array(nx * nz).fill(Infinity), ys = new Float32Array(nx * nz);
  // Distance from each vertex to the course, stretch by stretch (only near each stretch).
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const ex = b.x - a.x, ez = b.z - a.z, ll = ex * ex + ez * ez || 1;
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a.x, b.x) + pad - x0) / step));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - pad - z0) / step)), j1 = Math.min(nz - 1, Math.ceil((Math.max(a.z, b.z) + pad - z0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / ll));
      const d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
      const v = j * nx + i;
      if (d < dist[v]) {
        dist[v] = d;
        ys[v] = a.y + (b.y - a.y) * t;
      }
    }
  }
  // Where water is drawn: k >= 0. Inside the channel, and (by a waterfall) behind the lip or clear
  // of the basin, a capsule from the foot of the fall to the pool's middle.
  const keep = new Float32Array(nx * nz);
  const reach = fall ? fall.poolR + 1.2 : 0, basin = fall ? fall.poolR + 0.6 : 0;
  for (let v = 0; v < nx * nz; v++) {
    let k = half - dist[v];
    if (fall && k > -1) {
      const rx = x0 + (v % nx) * step - fall.x, rz = z0 + Math.floor(v / nx) * step - fall.z;
      const along = rx * fall.dx + rz * fall.dz, across = Math.abs(-rx * fall.dz + rz * fall.dx);
      const dc = along < reach ? across : Math.hypot(across, along - reach);
      // (Ending a little behind the lip, under the top of the curtain as it fades in, so the cut
      // edge never shows as a line across the fall.)
      k = Math.min(k, Math.max(-0.22 - along, dc - basin));
    }
    keep[v] = k;
  }
  const pos: number[] = [];
  const P = (v: number): [number, number, number, number] => [x0 + (v % nx) * step, ys[v], z0 + Math.floor(v / nx) * step, keep[v]];
  // One triangle, clipped to k >= 0 (the part kept is fanned back into triangles, same winding).
  const tri = (a: number, b: number, c: number) => {
    const ka = keep[a], kb = keep[b], kc = keep[c];
    if (ka < 0 && kb < 0 && kc < 0) return;
    const inp = [P(a), P(b), P(c)], out: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const p = inp[k], q = inp[(k + 1) % 3];
      if (p[3] >= 0) out.push(p);
      if ((p[3] >= 0) !== (q[3] >= 0)) {
        const t = p[3] / (p[3] - q[3]);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, 0]);
      }
    }
    for (let k = 1; k < out.length - 1; k++) for (const p of [out[0], out[k], out[k + 1]]) pos.push(p[0], p[1], p[2]);
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    tri(a, c, b);
    tri(b, c, d);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeBoundingSphere();
  return g;
}

export class Water {
  readonly group = new THREE.Group();
  readonly oceanMat: THREE.ShaderMaterial;
  readonly riverMat: THREE.ShaderMaterial;
  readonly canalMat: THREE.ShaderMaterial;
  readonly heightTex: THREE.DataTexture;
  readonly shoreTex: THREE.DataTexture;
  private fallFoliage?: THREE.MeshStandardMaterial;

  setSurfaceDetail(detail: number): void {
    this.shared.uCurrentDetail.value = detail;
    if (this.fallFoliage) setLeafMask(this.fallFoliage, detail > 0);
  }

  private readonly currents: FlowMap;
  private shoreData: Uint8Array;
  private heightData: Uint16Array;
  private res: number;
  private fallMat: THREE.ShaderMaterial | null = null;
  private spray: Particles | null = null;
  private fallMist: Particles | null = null;
  /** The rapids above the fall (where the stream runs over its rocks), and their splashes. */
  private rapids: { x: number; y: number; z: number; tx: number; tz: number }[] = [];
  private rapidSpray: Particles | null = null;
  private rapidFoam: Particles | null = null;
  private rapidAcc = 0;
  private plungeAt = new THREE.Vector3();
  private sprayAcc = 0;
  private sprayRate = 125;
  private sprayBudget = 1;
  readonly shared = {
    uCurrentDetail: { value: 1 },
    uUltra: { value: 0 },
    uTime: { value: 0 },
    uWorld: { value: WORLD.size },
    uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5).normalize() },
    uSunCol: { value: new THREE.Color(COLORS.sunWarm) },
    uSunI: { value: 3 },
    uSkyCol: { value: new THREE.Color(COLORS.sky) },
    uDay: { value: 1 },
    uStorm: { value: 0 },
    /** How hard it is raining (rings on the water). */
    uRain: { value: 0 },
    /** Swell set: (dir x, dir z, amplitude, packet centre) and (wavenumber, half-width, phase, 0). */
    uSet0: { value: new THREE.Vector4(1, 0, 0, 0) },
    uSet1: { value: new THREE.Vector4(0.25, 30, 0, 0) },
    uRip: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -100, 0)) },
  };
  readonly deepShadow: DeepSeaShadow;
  private deepPatch!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private deepSegments = 24;
  private ripSlot = 0;

  /** A disturbance on the sea (a whale coming up, a big splash): rings of waves spread out from it. */
  disturb(x: number, z: number, strength = 1): void {
    const slots = this.shared.uRip.value;
    slots[this.ripSlot].set(x, z, this.shared.uTime.value, strength);
    this.ripSlot = (this.ripSlot + 1) % slots.length;
  }
  /** A brief droplet ripple, sharing the six disturbance slots without extra meshes or particles. */
  tapRipple(x: number, z: number): void {
    this.disturb(x, z, -0.85);
  }
  /** The current (or next) swell set; `wait` counts down the calm before it. */
  private set = { wait: SWELL_SET.firstAfter, t: 0, dur: 1, amp: 0, k: 0.25, w: 0.8, width: 30, dx: 1, dz: 0, speed: 1, phi: 0, active: false };

  constructor(private world: World) {
    this.deepShadow = new DeepSeaShadow(world);
    this.currents = new FlowMap(world);
    this.res = world.N * 2;
    this.heightData = new Uint16Array(this.res * this.res * 4);
    this.shoreData = new Uint8Array(this.res * this.res * 4);
    this.shoreTex = new THREE.DataTexture(this.shoreData, this.res, this.res, THREE.RGBAFormat);
    this.shoreTex.magFilter = this.shoreTex.minFilter = THREE.LinearFilter;
    this.heightF = new Float32Array(this.res * this.res);
    this.shoreD = new Float32Array(this.res * this.res);
    this.heightTex = new THREE.DataTexture(this.heightData, this.res, this.res, THREE.RGBAFormat, THREE.HalfFloatType);
    this.heightTex.magFilter = THREE.LinearFilter;
    this.heightTex.minFilter = THREE.LinearFilter;
    this.updateHeight(0, 0, world.N - 1, world.N - 1);

    const colorUniforms = () => ({
      uLightNet: {value: causticTexture()},
      cDeep: { value: new THREE.Color(COLORS.deepOcean) },
      cDeep2: { value: new THREE.Color(COLORS.deepOcean2) },
      cMid: { value: new THREE.Color(COLORS.midWater) },
      cShallow: { value: new THREE.Color(COLORS.shallow) },
      cShallowB: { value: new THREE.Color(COLORS.shallowBright) },
      cFoam: { value: new THREE.Color(COLORS.foam) },
    });
    const make = (flow: number, deepen = 0) =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...this.shared,
          uDeepShadow: this.deepShadow.pose,
          uDeepShadowShape: this.deepShadow.shape,
          uDeepPressure: this.deepShadow.pressure,
          uDeepPatchSurface: { value: 0 },
          ...colorUniforms(),
          uHeight: { value: this.heightTex },
          uShore: { value: this.shoreTex },
          uCurrent: { value: this.currents.texture },
          uCloudShade: { value: null as THREE.Texture | null },
          uShadeScale: { value: 0 },
          uShadeStrength: { value: 0 },
          uFlow: { value: flow },
          uDeepen: { value: deepen },
          uSwash: { value: 0 },
          uSurface: { value: SEA_SURFACE },
          // Each material's own (never shared): only the sea is given the mirrored picture.
          uReflect: { value: null as THREE.Texture | null },
          uReflectMat: { value: new THREE.Matrix4() },
          uReflectK: { value: 0 },
          uMirror: { value: 0 },
        },
        vertexShader: waterVert,
        fragmentShader: waterFrag,
        transparent: true,
        fog: true,
        depthWrite: true,
      });
    this.oceanMat = make(0);
    // Mint in the surf, turquoise above the shelf, cobalt beyond the drop.
    // Keep the river and canal materials on their original inland palette.
    const sea = this.oceanMat.uniforms;
    sea.uSwash.value = 1;
    sea.cShallowB.value.setHex(0x85d4c1);
    sea.cShallow.value.setHex(0x219e99);
    sea.cMid.value.setHex(0x106883);
    sea.cDeep2.value.setHex(0x10456a);
    sea.cDeep.value.setHex(0x082c4b);
    this.riverMat = make(1, 0.5);
    this.canalMat = make(0.4, 0.7);

    // Shorter triangles limit interpolation error as the camera skims
    // the sea. Share the grid so the floor and surface still cost two draws.
    const span = WORLD.oceanSize * 4;
    const plane = new THREE.PlaneGeometry(span, span, 32, 32).rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(plane, this.oceanMat);
    ocean.name = 'ocean';
    ocean.position.y = SEA_SURFACE;
    ocean.renderOrder = 10;
    this.group.add(ocean);
    this.ocean = ocean;
    // A small grid only draws during a passing pressure wave. Its outer edge
    // remains flat and replaces the matching part of the main ocean.
    const pressureMat = new THREE.ShaderMaterial({
      uniforms: { ...this.oceanMat.uniforms, uDeepPatchSurface: { value: 1 } },
      vertexShader: waterVert, fragmentShader: waterFrag, transparent: true, fog: true, depthWrite: true,
    });
    const pressureGrid = new THREE.PlaneGeometry(112, 112, this.deepSegments, this.deepSegments).rotateX(-Math.PI / 2);
    pressureGrid.computeBoundingSphere();
    pressureGrid.boundingSphere!.radius += 2;
    this.deepPatch = new THREE.Mesh(pressureGrid, pressureMat);
    this.deepPatch.name = 'deepSeaPressure';
    this.deepPatch.renderOrder = ocean.renderOrder;
    this.deepPatch.visible = false;
    this.group.add(this.deepPatch);
    // Ocean floor under everything beyond the map, so looking through the water never shows the sky
    // colour behind. Coloured and lit like the island's own deep seabed (the terrain's fully absorbed
    // tint), so the sea looks the same over both and the map's square edge never shows.
    const floor = new THREE.Mesh(
      plane,
      new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.03, 0.15, 0.24, THREE.LinearSRGBColorSpace), roughness: 1, metalness: 0 })
    );
    floor.position.y = -6.2;
    floor.name = 'oceanFloor';
    this.group.add(floor);
    // The island mirrored in the sea: drawn just before the sea itself, from inside the frame's own
    // render (as three's Reflector does), so nothing in the frame loop has to call it.
    const ou = this.oceanMat.uniforms;
    this.reflection = new IslandReflection({ uReflect: ou.uReflect, uReflectMat: ou.uReflectMat, uReflectK: ou.uReflectK }, SEA_SURFACE, [ocean, floor, this.deepPatch]);
    this.reflection.inView = (camera) => seaInView(this.world, camera, SEA_SURFACE);
    ocean.onBeforeRender = (renderer, scene, camera) => {
      if (this.reflectionMode() === 'planar') this.reflection.render(renderer, scene as THREE.Scene, camera, this.frameNo);
      else this.reflection.off();
    };

    this.buildRivers();
    this.buildWaterfall();
    this.setCanals();
  }

  /** The sea's surface, and the mirrored view of the island it shows. */
  readonly ocean!: THREE.Mesh;
  readonly reflection!: IslandReflection;
  /** Which mirror the sea uses; until setReflections() says, only ultra gets one (the real one). */
  private mirror: ReflectionMode | null = null;
  private frameNo = 0;
  private poolMirror: IslandReflection | null = null;
  private mirrorPool = false;

  /** Leave something out of every mirror in the water (small life, effects, anything submerged). */
  excludeFromMirrors(...objects: THREE.Object3D[]): void {
    for (const o of objects) {
      this.reflection.exclude(o);
      this.poolMirror?.exclude(o);
    }
  }

  /** How detailed models are swapped for simple ones while a mirror is drawn. */
  simplifyMirrors(simplify: (on: boolean) => void): void {
    this.reflection.simplify = simplify;
    if (this.poolMirror) this.poolMirror.simplify = simplify;
  }

  /** Spray thins out under motion and load. Mirrors redraw less often under load, but only
   * while the view is still: a moving view always gets a fresh one (see IslandReflection). */
  paceReflections(moving: boolean, stressed: boolean): void {
    this.sprayBudget = stressed ? .52 : moving ? .78 : 1;
    if (this.mirror !== 'planar') return;
    this.reflection.every = (this.mirrorPool ? 1 : 2) + (stressed ? 1 : 0);
    if (this.poolMirror) this.poolMirror.every = stressed ? 6 : 3;
  }

  /**
   * How the sea mirrors the island, by graphics preset: a mirrored render of the scene on high and
   * ultra (every frame on ultra; every other on high while the view is still), a cheap dark mirror of the land close inshore
   * on medium, nothing on low.
   */
  setReflections(preset: string): void {
    this.deepShadow.setPreset(preset);
    this.sprayRate = preset === 'low' ? 38 : preset === 'medium' ? 80 : preset === 'high' ? 125 : 165;
    const segments = preset === 'low' ? 24 : preset === 'medium' ? 36 : 48;
    if (segments !== this.deepSegments) {
      this.deepSegments = segments;
      this.deepPatch.geometry.dispose();
      this.deepPatch.geometry = new THREE.PlaneGeometry(112, 112, segments, segments).rotateX(-Math.PI / 2);
      this.deepPatch.geometry.computeBoundingSphere();
      this.deepPatch.geometry.boundingSphere!.radius += 2;
    }
    this.mirrorPool = preset === 'ultra';
    if (!this.mirrorPool) this.poolMirror?.dispose();
    this.mirror = reflectionModeFor(preset);
    this.reflection.every = preset === 'ultra' ? 1 : 2;
    this.oceanMat.uniforms.uMirror.value = this.mirror === 'cheap' ? 1 : 0;
    if (this.mirror !== 'planar') this.reflection.dispose();
  }

  /** The mirror in use now. */
  reflectionMode(): ReflectionMode {
    return this.mirror ?? (this.shared.uUltra.value > 0.5 ? 'planar' : 'off');
  }

  private canalMesh: THREE.Mesh | null = null;

  /**
   * Rebuild the water surface of all player-dug canals: one continuous sheet on a fine grid (a
   * quarter cell) following the smooth channel, its level eased from cell to cell. It reaches a
   * little past the water's edge and sits below the banks, so the land itself draws the shoreline
   * where the sloping banks rise out of it: a smooth, curving edge, never a square.
   */
  setCanals(): void {
    const w = this.world;
    const N = w.N;
    const pos: number[] = [], idx: number[] = [];
    let n = 0;
    // Each channel cell's water level: just below its lowest bank (so it never floats over the
    // land) and above its bed. Cells flooded by the sea (no level of their own) are the sea's.
    const level = new Map<number, number>();
    let x0 = N, z0 = N, x1 = -1, z1 = -1;
    for (let i = 0; i < N * N; i++) {
      if (!w.canal[i] || Number.isNaN(w.riverY[i])) continue;
      const cx = i % N, cz = (i / N) | 0;
      let bank = Infinity;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (!w.inBounds(cx + ox, cz + oz)) continue;
        const j = w.idx(cx + ox, cz + oz);
        if (w.canal[j] || w.layer[j] <= 0 || !Number.isNaN(w.riverY[j])) continue;
        bank = Math.min(bank, w.heightAt(w.centerX(cx + ox), w.centerZ(cz + oz)));
      }
      const bed = w.heightAt(w.centerX(cx), w.centerZ(cz));
      level.set(i, Math.max(bed + 0.1, Math.min(w.riverY[i], bank - 0.08)));
      x0 = Math.min(x0, cx); z0 = Math.min(z0, cz); x1 = Math.max(x1, cx); z1 = Math.max(z1, cz);
    }
    if (level.size) {
      const S = 4, step = 1 / S;
      const gx0 = x0 - 1, gz0 = z0 - 1, cols = (x1 - x0 + 3) * S + 1, rows = (z1 - z0 + 3) * S + 1;
      // Level at a grid point: the nearby cells' levels, weighted by closeness (NaN: no channel near).
      const levelAt = (px: number, pz: number): number => {
        const ccx = Math.floor(px + w.half), ccz = Math.floor(pz + w.half);
        let sum = 0, wt = 0;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const cx = ccx + dx, cz = ccz + dz;
          if (!w.inBounds(cx, cz)) continue;
          const y = level.get(w.idx(cx, cz));
          if (y === undefined) continue;
          const d2 = (w.centerX(cx) - px) ** 2 + (w.centerZ(cz) - pz) ** 2;
          const k = Math.exp(-d2 / 0.6);
          sum += y * k; wt += k;
        }
        return wt > 1e-4 ? sum / wt : NaN;
      };
      const vid = new Int32Array(cols * rows).fill(-1);
      const vertex = (c: number, r: number): number => {
        const k = r * cols + c;
        if (vid[k] >= 0) return vid[k];
        const px = gx0 - w.half + c * step, pz = gz0 - w.half + r * step;
        const y = levelAt(px, pz);
        if (Number.isNaN(y)) return -1;
        pos.push(px, y, pz);
        vid[k] = n++;
        return vid[k];
      };
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const px = gx0 - w.half + (c + 0.5) * step, pz = gz0 - w.half + (r + 0.5) * step;
        // Wherever the channel is cut (with a margin the banks hide) and it is not the sea's own water.
        if (w.canalAt(px, pz) < 0.14) continue;
        const ci = w.cellIndexAt(px, pz);
        if (ci >= 0 && w.layer[ci] <= 0 && !w.canal[ci]) continue;
        const a = vertex(c, r), b = vertex(c + 1, r), cc = vertex(c + 1, r + 1), d = vertex(c, r + 1);
        if (a < 0 || b < 0 || cc < 0 || d < 0) continue;
        idx.push(a, cc, b, a, d, cc);
      }
    }
    if (this.canalMesh) {
      this.group.remove(this.canalMesh);
      this.canalMesh.geometry.dispose();
      this.canalMesh = null;
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.canalMesh = new THREE.Mesh(g, this.canalMat);
    this.canalMesh.renderOrder = 11;
    this.canalMesh.name = 'canals';
    this.group.add(this.canalMesh);
  }

  /** Recompute the seabed height texture for a cell rectangle. */
  updateHeight(cx0: number, cz0: number, cx1: number, cz1: number): void {
    const w = this.world;
    const r = this.res;
    const toH = THREE.DataUtils.toHalfFloat;
    const x0 = Math.max(0, (cx0 - 4) * 2), x1 = Math.min(r - 1, (cx1 + 5) * 2);
    const z0 = Math.max(0, (cz0 - 4) * 2), z1 = Math.min(r - 1, (cz1 + 5) * 2);
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) / 2 - w.half;
        const z = (j + 0.5) / 2 - w.half;
        const k = (j * r + i) * 4;
        const h = w.heightAt(x, z);
        this.heightF[j * r + i] = h;
        this.heightData[k] = toH(shoreSample(w, x, z, h));
        this.heightData[k + 1] = toH(w.sampleField(w.foam, x, z));
        // Alpha: how much of the water's own colour lies over the floor (less over coral).
        this.heightData[k + 3] = toH(1 - 0.62 * w.sampleField(w.clearWater, x, z));
      }
    }
    this.shoreDistance();
    // Exposure rays reach 16 units; active surf reaches 12. Refresh their combined influence only.
    buildShoreField(this.heightF, this.shoreD, this.res, this.shoreData, [x0 - 58, z0 - 58, x1 + 58, z1 + 58]);
    this.currents.refresh(this.shoreData, this.heightF, [cx0 - 34, cz0 - 34, cx1 + 34, cz1 + 34]);
    this.shoreTex.needsUpdate = true;
    this.heightTex.needsUpdate = true;
  }

  private heightF = new Float32Array(0);
  private shoreD = new Float32Array(0);

  /**
   * Distance from each water texel to the nearest land, in world units (blue channel), so surf
   * lines can roll in parallel to the real coastline even over flat shelves. Two-pass chamfer
   * distance transform, then a light blur so the contours curve smoothly.
   */
  private shoreDistance(): void {
    const r = this.res;
    const H = this.heightF, D = this.shoreD;
    const BIG = 1e6;
    for (let i = 0; i < r * r; i++) D[i] = H[i] > 0 ? 0 : BIG;
    const a = 1, b = Math.SQRT2;
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < r; i++) {
        const k = j * r + i;
        let v = D[k];
        if (v === 0) continue;
        if (i > 0) v = Math.min(v, D[k - 1] + a);
        if (j > 0) {
          v = Math.min(v, D[k - r] + a);
          if (i > 0) v = Math.min(v, D[k - r - 1] + b);
          if (i < r - 1) v = Math.min(v, D[k - r + 1] + b);
        }
        D[k] = v;
      }
    }
    for (let j = r - 1; j >= 0; j--) {
      for (let i = r - 1; i >= 0; i--) {
        const k = j * r + i;
        let v = D[k];
        if (v === 0) continue;
        if (i < r - 1) v = Math.min(v, D[k + 1] + a);
        if (j < r - 1) {
          v = Math.min(v, D[k + r] + a);
          if (i < r - 1) v = Math.min(v, D[k + r + 1] + b);
          if (i > 0) v = Math.min(v, D[k + r - 1] + b);
        }
        D[k] = v;
      }
    }
    const toH = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < r; i++) {
        // 3x3 blur (texels → world units: two texels per unit), capped far out at sea (80 units).
        let sum = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= r || jj >= r) continue;
          sum += Math.min(D[jj * r + ii], 160);
          n++;
        }
        this.heightData[(j * r + i) * 4 + 2] = toH((sum / n) * 0.5);
      }
    }
  }

  private buildRivers(): void {
    const w = this.world;
    for (const river of w.rivers) {
      // The waterfall is on the first river.
      const g = riverSurface(river.points, river === w.rivers[0] ? w.waterfall : null);
      if (!g) continue;
      const m = new THREE.Mesh(g, this.riverMat);
      m.renderOrder = 11;
      m.name = 'river';
      this.group.add(m);
    }
    if (w.waterfall) {
      const f = w.waterfall;
      // Covers the whole basin (a capsule from the foot of the cliff to the pool); clipped to it below.
      const R = Math.hypot(f.poolR + 0.6, f.poolR + 1.2) + 0.4;
      const mirrorUniforms = {
        uReflect: { value: null as THREE.Texture | null },
        uReflectMat: { value: new THREE.Matrix4() },
        uReflectK: { value: 0 },
      };
      const poolMat = new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.shared.uTime, uDay: this.shared.uDay, uR: { value: R }, ...mirrorUniforms, uLightNet: {value: causticTexture()} },
        vertexShader: poolVert,
        fragmentShader: poolFrag,
        transparent: true,
        depthWrite: false,
        fog: true,
      });
      // A polar grid, each vertex marked whether the basin holds water under it (ground below the
      // surface but not dropping away), so the surface is clipped to the basin.
      const cx0 = f.x + f.dx * (f.poolR + 1.2), cz0 = f.z + f.dz * (f.poolR + 1.2);
      const RINGS = 22, SEG = 72;
      const pp: number[] = [], uv: number[] = [], inn: number[] = [], ix: number[] = [];
      for (let j = 0; j <= RINGS; j++) {
        for (let k = 0; k <= SEG; k++) {
          const rr = (j / RINGS) * R, an = (k / SEG) * Math.PI * 2;
          const x = Math.cos(an) * rr, z = Math.sin(an) * rr;
          pp.push(x, 0, z);
          uv.push(0.5 + (x / R) * 0.5, 0.5 + (z / R) * 0.5);
          const gy = w.heightAt(cx0 + x, cz0 + z);
          // Water depth (0..1 over 0.45 units) where the basin holds water; -1 where the ground drops away.
          // Only inside the basin (a capsule from the foot of the cliff to the pool centre).
          const la = x * -f.dz + z * f.dx, ll = f.poolR + 1.2 + x * f.dx + z * f.dz;
          const dc = ll < f.poolR + 1.2 ? Math.abs(la) : Math.hypot(la, ll - f.poolR - 1.2);
          const basin = dc < f.poolR + 0.85 && ll > 0.2;
          inn.push(basin && gy > f.poolY - 1.1 ? THREE.MathUtils.clamp((f.poolY - gy) / 0.45, 0, 1) : -1);
          if (j < RINGS && k < SEG) {
            const a0 = j * (SEG + 1) + k;
            // Wound to face up.
            ix.push(a0, a0 + 1, a0 + SEG + 1, a0 + 1, a0 + SEG + 2, a0 + SEG + 1);
          }
        }
      }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      pg.setAttribute('aIn', new THREE.Float32BufferAttribute(inn, 1));
      pg.setIndex(ix);
      const pool = new THREE.Mesh(pg, poolMat);
      pool.position.set(cx0, f.poolY + 0.004, cz0);
      pool.renderOrder = 11;
      this.group.add(pool);
      // Different water heights need distinct clipping planes. Exclude both
      // surfaces from each other's pass to prevent recursive mirror draws.
      this.reflection.exclude(pool);
      const mirror = this.poolMirror = new IslandReflection(mirrorUniforms, pool.position.y,
        [pool, this.ocean, this.deepPatch]);
      mirror.maxSize = 512;
      mirror.scale = .35;
      mirror.every = 3;
      const eye = new THREE.Vector3();
      pool.name = 'waterfallPool';
      pool.onBeforeRender = (renderer, scene, camera) => {
        if (!this.mirrorPool) return;
        const distance = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(pool.position);
        if (distance >= 32) return mirror.off();
        mirror.render(renderer, scene as THREE.Scene, camera, this.frameNo);
        mirrorUniforms.uReflectK.value *= 1 - THREE.MathUtils.smoothstep(distance, 20, 32);
      };
    }
  }

  private buildWaterfall(): void {
    const f = this.world.waterfall;
    if (!f) return;
    const H = Math.max(0.5, f.topY - f.bottomY);
    const px = -f.dz, pz = f.dx; // across the fall
    const yaw = Math.atan2(f.dx, f.dz);
    const mkMat = (layer: number) =>
      new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.shared.uTime, uDay: this.shared.uDay, uLayer: { value: layer } },
        vertexShader: fallVert,
        fragmentShader: fallFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
      });
    // Curtain: over the rounded lip, then a falling arc that spreads a little toward the bottom.
    const curtain = (width: number, spread: number, throwK: number, layer: number) => {
      const cols = 14, rows = 22;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        // First 12% of the curtain wraps over the lip; the rest falls.
        const lip = Math.min(1, v / 0.12);
        const s = Math.max(0, (v - 0.12) / 0.88);
        const fwd = -0.45 * (1 - lip) + (lip < 1 ? Math.sin(lip * Math.PI * 0.5) * 0.3 : 0.3 + throwK * Math.sqrt(s) + s * 0.25);
        const y = lip < 1 ? f.topY + 0.02 - (1 - Math.cos(lip * Math.PI * 0.5)) * 0.2 : f.topY - 0.18 - (H - 0.18) * s;
        const w = width * (1 + spread * s * s);
        for (let i = 0; i <= cols; i++) {
          const u = i / cols;
          const across = (u - 0.5) * w + Math.sin(u * 9.0 + layer * 3) * 0.04 * s;
          // Slight bulge in the middle, where most of the water goes.
          const bul = Math.sin(u * Math.PI) * 0.12 * s;
          pos.push(f.x + px * across + f.dx * (fwd + bul), y, f.z + pz * across + f.dz * (fwd + bul));
          uv.push(u, v);
          if (i < cols && j < rows) {
            const a = j * (cols + 1) + i;
            idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
          }
        }
      }
      // Bridge steep upstream ledges with short spillways in the existing back curtain draw.
      if (layer === 0) {
        const points = this.world.rivers[0]?.points ?? [];
        for (let k = 1; k < points.length; k++) {
          const a = points[k - 1], b = points[k];
          if ((b.x - f.x) * f.dx + (b.z - f.z) * f.dz >= 0) break;
          if (a.y - b.y < 0.45) continue;
          const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
          if (len < 0.1) continue;
          for (let j = 0; j <= 8; j++) {
            const v = j / 8, advance = Math.sqrt(v) * 0.96 + 0.14;
            for (let i = 0; i <= 8; i++) {
              const u = i / 8, offset = (u - 0.5) * (1.7 + 0.2 * v) + 0.16 * Math.sin(k * 4);
              const index = pos.length / 3;
              pos.push(a.x + dx * advance - dz / len * offset,
                a.y + (b.y - a.y) * v + 0.065, a.z + dz * advance + dx / len * offset);
              uv.push(u, v);
              if (i < 8 && j < 8) idx.push(index, index + 9, index + 1, index + 1, index + 9, index + 10);
            }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mkMat(layer));
      m.renderOrder = 12 + layer;
      m.frustumCulled = false;
      this.group.add(m);
    };
    curtain(2.5, 0.3, 0.8, 0);
    curtain(1.7, 0.22, 1.05, 1);
    this.fallMat = null;

    // Plunge pool: churning foam and trailing bubbles where the water lands.
    const land = 0.3 + 0.8 * 1.0 + 0.25 + 0.2;
    this.plungeAt.set(f.x + f.dx * land, f.poolY + 0.03, f.z + f.dz * land);
    const plunge = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2).rotateY(yaw + Math.PI),
      new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.shared.uTime, uDay: this.shared.uDay, uLightNet: {value: causticTexture()} },
        vertexShader: fallVert,
        fragmentShader: plungeFrag,
        transparent: true,
        depthWrite: false,
        fog: true,
      })
    );
    plunge.position.copy(this.plungeAt).addScaledVector(new THREE.Vector3(f.dx, 0, f.dz), 0.6);
    plunge.renderOrder = 12;
    this.group.add(plunge);

    // Rock setting (after the reference art): tall faceted columns stepping up either side of the
    // fall, a rock face behind the curtain, blocks round the pool and stones on its bed, with
    // moss on the crowns and ferns, bushes and vines growing on the ledges.
    const rng = new RNG(this.world.seed * 17 + 5);
    const b = new GeoBuilder();
    const plants = new GeoBuilder(true);
    const leafy: THREE.BufferGeometry[] = [];
    const H0 = f.topY - f.poolY;
    const at = (a: number, l: number): [number, number] => [f.x + px * a + f.dx * l, f.z + pz * a + f.dz * l];
    /** A rock: across / along the fall, base height, size (across, height, along), turn, moss. */
    const rock = (a: number, l: number, y0: number, w: number, h: number, d: number, turn = 0, moss = 0.55, wet = f.poolY + 0.08) => {
      const [x, z] = at(a, l);
      const seed = Math.floor(rng.next() * 1e6);
      b.add(fractureStone(angularRockGeometry(seed), seed, h > 2 && w > 1.2), { facet: true, color: rockColor(moss, wet), ao: { y0: y0 - 0.2, y1: y0 + h * 0.6, min: 0.6 } }, M.t(x, y0, z, 0, yaw + turn, 0, w / 2, h, d / 2));
      // Solid: nobody walks through a boulder.
      this.world.blockCircle(x, z, Math.max(w, d) * 0.42);
      return { x, z, top: y0 + h * 1.02, w, d };
    };
    const ledges: { x: number; z: number; top: number; w: number; d: number; face: number }[] = [];
    for (const s of [-1, 1]) {
      const add = (r: ReturnType<typeof rock>, face = 1) => ledges.push({ ...r, face });
      // Tall columns flanking the fall, stepping back and up.
      add(rock(s * 1.6, -0.1, f.poolY - 0.5, 1.4, H0 + 0.8, 1.6, rng.range(-0.3, 0.3), 0.6));
      add(rock(s * 2.65, -1.0, f.poolY + 0.1, 1.9, H0 + 1.25, 1.9, rng.range(-0.3, 0.3), 0.6));
      add(rock(s * 4.4, -0.6, f.poolY + 0.4, 1.9, H0 * 0.8 + 0.5, 1.7, rng.range(-0.4, 0.4), 0.65));
      // A lower step down toward the pool, and a block sitting in its edge.
      add(rock(s * 3.5, 0.9, f.poolY - 0.4, 1.7, H0 * 0.55, 1.6, rng.range(-0.4, 0.4), 0.6));
      add(rock(s * 3.3, 2.7, f.poolY - 0.45, 1.5, 1.15, 1.4, rng.range(-0.6, 0.6), 0.5));
      // Stones framing the lip, and the ones the river splits round before the drop.
      rock(s * 1.2, 0.05, f.topY - 0.55, 0.85, 0.8, 0.9, rng.range(-0.5, 0.5), 0.75, f.topY - 0.2);
      rock(s * 0.72, -1.05, f.topY - 0.38, 0.55, 0.5, 0.6, rng.range(-0.5, 0.5), 0.4, f.topY - 0.1);
    }
    // Rock face behind the curtain, so the water falls against stone.
    rock(0, -0.6, f.poolY - 0.45, 2.7, H0 + 0.1, 1.0, 0, 0.3);
    // Pool: stones on the bed and a couple breaking the surface, blocks and pebbles round the rim.
    const pc = at(0, f.poolR + 1.2);
    const R = f.poolR + 1.4;
    rock(-1.7, 3.7, f.poolY - 0.5, 1.0, 0.62, 0.9, rng.next() * 3, 0.35);
    rock(2.0, 4.9, f.poolY - 0.5, 1.1, 0.68, 1.0, rng.next() * 3, 0.35);
    for (const [a, l, w] of [[0.5, 5.5, 0.9], [-1.1, 2.8, 0.8], [1.4, 6.7, 0.7], [-2.3, 6.0, 0.8]] as const) rock(a, l, f.poolY - 0.62, w, 0.38, w * 0.9, rng.next() * 3, 0);
    for (const deg of [32, 55, 80, 105, 135, 225, 255, 280, 305, 328]) {
      const ang = (deg * Math.PI) / 180;
      const rr = R * rng.range(0.92, 1.08);
      const a = Math.sin(ang) * rr, l = f.poolR + 1.2 + Math.cos(ang) * rr;
      const big = rng.chance(0.45);
      const [x, z] = at(a, l);
      // Bedded into the ground (never perched above it).
      const g0 = this.world.heightAt(x, z);
      const w = big ? rng.range(0.9, 1.3) : rng.range(0.45, 0.7);
      rock(a, l, g0 - 0.22, w, big ? rng.range(0.6, 0.95) : rng.range(0.3, 0.45), w * rng.range(0.8, 1.1), rng.next() * 3, 0.5);
    }
    // The front of the pool, where it spills: boulders either side of the notch, more along the
    // rim, and a few low stones in the spill itself with the water running between them.
    for (const [deg, sc] of [[-58, 0.9], [-40, 1.0], [-24, 1.25], [24, 1.2], [41, 1.0], [60, 0.85]] as const) {
      const ang = (deg * Math.PI) / 180;
      const rr = R * rng.range(0.98, 1.1);
      const a = Math.sin(ang) * rr, l = f.poolR + 1.2 + Math.cos(ang) * rr;
      const [x, z] = at(a, l);
      const g0 = this.world.heightAt(x, z);
      const w = sc * rng.range(0.85, 1.15);
      rock(a, l, g0 - 0.25, w, sc * rng.range(0.55, 0.85), w * rng.range(0.8, 1.1), rng.next() * 3, 0.55);
    }
    for (const [a, dl, w] of [[-0.55, 0.1, 0.42], [0.4, 0.25, 0.36], [0.05, 0.55, 0.3]] as const) {
      const l = f.poolR + 1.2 + R + dl;
      const [x, z] = at(a, l);
      rock(a, l, Math.min(this.world.heightAt(x, z), f.poolY) - 0.18, w, 0.3, w * 0.9, rng.next() * 3, 0.3);
    }
    void pc;
    // Boulders along the dangerous edges: the cliff top either side of the drop, and the front of
    // the cliff between the columns, so the gorge reads as enclosed without looking fenced.
    for (const s of [-1, 1]) {
      for (const [a, l, w0, h0] of [[3.5, 0.15, 1.1, 0.85], [5.3, -0.2, 1.3, 0.75], [2.4, -2.2, 0.9, 0.6], [4.2, -2.6, 1.0, 0.7], [2.6, 0.45, 1.2, 1.6], [3.9, 1.35, 1.1, 1.1], [5.2, 2.2, 1.0, 0.8]] as const) {
        const [x, z] = at(s * a, l);
        const g0 = this.world.heightAt(x, z);
        rock(s * a, l, g0 - 0.25, w0 * rng.range(0.85, 1.15), h0 * rng.range(0.85, 1.2), w0 * rng.range(0.8, 1.1), rng.next() * 3, 0.6);
      }
    }
    // The stream above the fall: where the ground under it drops away faster than the water (by its
    // spring, cut down when the cliff was shaped), it runs down a built-up mass of rock instead of
    // hanging in the air: a bed of broad, flat-topped rocks wider than the stream, banks standing
    // above the water either side with a lower row stepping down to the ground, and a big rock at
    // the spring the water comes out of. (Their own random stream: the rest stays as it was.)
    const srng = new RNG(this.world.seed * 29 + 7);
    const course = this.world.rivers[0]?.points ?? [];
    const lip = (x: number, z: number) => (x - f.x) * f.dx + (z - f.z) * f.dz;
    const stone = (x: number, y0: number, z: number, w: number, h: number, d: number, ry: number, moss: number, wet: number, flat = false, block = true) => {
      const geo = angularRockGeometry(Math.floor(srng.next() * 1e6), flat ? { taper: srng.range(0.88, 0.96), tilt: 0.04 } : {});
      b.add(geo, { facet: true, color: rockColor(moss, wet), ao: { y0: y0 - 0.2, y1: y0 + h * 0.6, min: 0.6 } }, M.t(x, y0, z, 0, ry, 0, w / 2, h, d / 2));
      if (block) this.world.blockCircle(x, z, Math.max(w, d) * 0.42);
    };
    let spring = true;
    stream: for (let k = 1; k < course.length; k++) {
      const p0 = course[k - 1], p1 = course[k];
      const len = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1, n = Math.max(1, Math.round(len / 0.6));
      const tx = (p1.x - p0.x) / len, tz = (p1.z - p0.z) / len, ry = Math.atan2(tx, tz);
      for (let j = 0; j <= n; j++) {
        const t = j / n, x = p0.x + (p1.x - p0.x) * t, z = p0.z + (p1.z - p0.z) * t;
        if (lip(x, z) > -0.3) break stream;
        const water = p0.y + (p1.y - p0.y) * t, ground = this.world.heightAt(x, z);
        if (water - ground < 0.2) continue;
        // Where the stream begins: a big rock behind, standing over the water.
        if (spring) {
          spring = false;
          const bx = x - tx * 1.3, bz = z - tz * 1.3, g0 = Math.min(this.world.heightAt(bx, bz), ground) - 0.25;
          stone(bx, g0, bz, srng.range(3.2, 3.8), water + srng.range(0.7, 1.0) - g0, srng.range(2.0, 2.4), ry + srng.range(-0.3, 0.3), 0.7, water);
        }
        this.rapids.push({ x, y: water, z, tx, tz });
        // The bed: flat-topped and wider than the stream, its top just under the water.
        const y0 = ground - 0.25;
        stone(x, y0, z, srng.range(3.3, 3.7), water - 0.1 - y0, srng.range(1.2, 1.5), ry + srng.range(-0.2, 0.2), 0.3, water - 0.05, true, false);
        // Banks either side above the water, and a lower row outside them down to the ground.
        for (const side of [-1, 1]) {
          const off = (o: number): [number, number] => [x - tz * side * o, z + tx * side * o];
          const [bx, bz] = off(srng.range(1.55, 1.8)), g0 = Math.min(this.world.heightAt(bx, bz), ground) - 0.25, bw = srng.range(1.3, 1.7);
          stone(bx, g0, bz, bw, water + srng.range(0.3, 0.6) - g0, bw * srng.range(0.9, 1.1), srng.next() * 6.28, 0.65, water);
          const [ox, oz] = off(srng.range(2.6, 3.0)), o0 = this.world.heightAt(ox, oz) - 0.25, ow = srng.range(1.1, 1.5);
          if (water - 0.2 > o0 + 0.4) stone(ox, o0, oz, ow, (water - 0.2 - o0) * srng.range(0.6, 0.85), ow * srng.range(0.9, 1.1), srng.next() * 6.28, 0.6, water);
        }
      }
    }
    // Plants on the ledges: ferns and bushes on the crowns, vines hanging down the faces.
    const fern = fernGeometry(false, 31, true), bush = bushGeometry(false, false, 41, false, true);
    const flower = bushGeometry(true, false, 42, false, true);
    const vine = new THREE.Color(0x4c702f), vineLeaf = new THREE.Color(0x7aa83f);
    for (const L of ledges) {
      const n = rng.int(2, 4);
      for (let k = 0; k < n; k++) {
        const ox = rng.range(-0.35, 0.35) * L.w, oz = rng.range(-0.35, 0.35) * L.d;
        const g = rng.chance(0.5) ? fern : rng.chance(0.7) ? bush : flower;
        const sc = g === fern ? rng.range(1.1, 1.6) : rng.range(0.72, 1.05);
        leafy.push(g.clone().applyMatrix4(M.t(L.x + ox, L.top - 0.13, L.z + oz, 0, rng.next() * 6.28, 0, sc)));
      }
      // Vines down the face turned toward the pool.
      for (let v = 0; v < rng.int(1, 3); v++) {
        const off = rng.range(-0.4, 0.4) * L.w;
        const top = new THREE.Vector3(L.x + f.dx * L.d * 0.42 + px * off, L.top - 0.05, L.z + f.dz * L.d * 0.42 + pz * off);
        hangingVine(plants, top, rng.range(0.6, Math.min(2.2, L.top - f.poolY)), rng, vine, vineLeaf);
      }
    }
    // Plant the exposed shoulders of the actual slope, tucked beneath each ledge.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 18; i++) {
        const [x, z] = at(side * rng.range(2.2, 5.1), rng.range(-3.6, 1.9));
        const y = this.world.heightAt(x, z);
        if (y < f.poolY + 0.18) continue;
        const g = i % 5 === 0 ? flower : i % 2 ? bush : fern;
        leafy.push(g.clone().applyMatrix4(M.t(x, y - 0.08, z, 0, rng.next() * 6.28, 0, rng.range(0.83, 1.36))));
      }
    }
    const rocks = new THREE.Mesh(b.build(), rockMaterial());
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.name = 'waterfallRocks';
    this.group.add(rocks);
    const foliage = maskedMaterial(treeMaterial());
    const greenery = [plants.build(), ...leafy];
    for (const part of greenery) {
      if (!part.hasAttribute('uv')) part.setAttribute('uv', new THREE.BufferAttribute(new Uint8Array(part.attributes.position.count * 2), 2, true));
    }
    this.fallFoliage = foliage;
    const green = new THREE.Mesh(mergeGeometries(greenery)!, foliage);
    green.castShadow = true;
    green.receiveShadow = true;
    green.name = 'waterfallPlants';
    this.group.add(green);

    // Spray droplets thrown up in arcs and soft mist rolling downstream.
    this.spray = new Particles(520, 0xf4fcff);
    this.fallMist = new Particles(160, 0xeef8ff, 0.19);
    this.group.add(this.spray.points, this.fallMist.points);
    // Gentle splashing over the rapids: droplets kicked up off the rocks, and soft puffs of foam.
    if (this.rapids.length) {
      this.rapidSpray = new Particles(200, 0xf4fcff, 0.85);
      this.rapidFoam = new Particles(90, 0xf2f9ff, 0.5);
      this.group.add(this.rapidSpray.points, this.rapidFoam.points);
    }
  }

  /** Waves at a point in world space (used for boats bobbing). */
  waveHeight(x: number, z: number, t: number): number {
    // The four longest of the shader's swells, at their average strength (the rest are too small
    // to move a boat; the crest bending and wave groups are left out).
    const amp = 1 + this.shared.uStorm.value * 1.7;
    let h = 0;
    for (let i = 0; i < 4; i++) {
      const lam = SWELL_L[i];
      const ang = 0.62 + SWELL_A[i];
      const k = (Math.PI * 2) / lam;
      const w = Math.sqrt(9.8 * k) * 0.55;
      h += lam * 0.0105 * amp * Math.sin((Math.cos(ang) * x + Math.sin(ang) * z) * k + t * w + i * 1.93);
    }
    // The occasional swell set, exactly as the shader adds it.
    const u0 = this.shared.uSet0.value, u1 = this.shared.uSet1.value;
    if (u0.z > 1e-4) {
      const s = u0.x * x + u0.y * z;
      const e = (s - u0.w) / u1.y;
      if (e * e < 16) {
        const S = this.set;
        h += u0.z * this.setFade(x, z) * Math.exp(-e * e) * Math.sin(s * u1.x - (S.w * t + S.phi));
      }
    }
    const i = Math.floor((x + this.world.half) * 2), j = Math.floor((z + this.world.half) * 2);
    const bed = i < 0 || j < 0 || i >= this.res || j >= this.res ? -7 : this.heightF[j * this.res + i];
    const f = THREE.MathUtils.smoothstep(Math.max(SEA_SURFACE - bed, 0), 5.5, 7);
    return h + this.deepShadow.waveHeight(x, z) * f;
  }

  /** Same shallow-water fade as the shader's gSetFade (depth from the seabed grid). */
  private setFade(x: number, z: number): number {
    const r = this.res, half = this.world.half;
    const i = Math.floor((x + half) * 2), j = Math.floor((z + half) * 2);
    const bed = i < 0 || j < 0 || i >= r || j >= r ? -7 : this.heightF[j * r + i];
    const f = THREE.MathUtils.clamp((Math.max(-bed, 0) - 0.6) / 3.9, 0, 1);
    return 0.15 + 0.85 * f * f * (3 - 2 * f);
  }

  /** Swell sets: calm, then a packet of a few bigger swells rolls across the sea and fades out. */
  private updateSwellSet(dt: number, time: number): void {
    const S = this.set, C = SWELL_SET;
    const u0 = this.shared.uSet0.value, u1 = this.shared.uSet1.value;
    if (!S.active) {
      u0.z = 0;
      S.wait -= dt;
      if (S.wait > 0) return;
      const a = Math.random() * Math.PI * 2;
      const lam = C.wavelength[0] + Math.random() * (C.wavelength[1] - C.wavelength[0]);
      const crests = C.crests[0] + Math.random() * (C.crests[1] - C.crests[0]);
      S.k = (Math.PI * 2) / lam;
      // Same dispersion as the regular swells; the packet travels at the group speed (half the crests').
      S.w = Math.sqrt(9.8 * S.k) * 0.55;
      S.speed = (S.w / S.k) * 0.5;
      // Gaussian packet: about `crests` wavelengths stand clearly above the background sea.
      S.width = (crests * lam) / 2.4;
      S.dur = C.duration[0] + Math.random() * (C.duration[1] - C.duration[0]);
      S.amp = C.amplitude[0] + Math.random() * (C.amplitude[1] - C.amplitude[0]);
      S.dx = Math.cos(a);
      S.dz = Math.sin(a);
      S.phi = Math.random() * Math.PI * 2;
      S.t = 0;
      S.active = true;
    }
    S.t += dt;
    const f = S.t / S.dur;
    if (f >= 1) {
      S.active = false;
      S.wait = C.every[0] + Math.random() * (C.every[1] - C.every[0]);
      u0.z = 0;
      return;
    }
    // Builds and fades smoothly; the packet crosses the island's centre half-way through.
    const env = Math.sin(f * Math.PI);
    u0.set(S.dx, S.dz, S.amp * env * env * (1 + this.shared.uStorm.value * 0.8), (S.t - S.dur * 0.5) * S.speed);
    u1.set(S.k, S.width, (S.w * time + S.phi) % (Math.PI * 2), 0);
  }

  update(dt: number, time: number): void {
    this.deepShadow.update(dt);
    const deepPose = this.deepShadow.pose.value;
    this.deepPatch.visible = this.deepShadow.pressure.value.x > .0001;
    this.deepPatch.position.set(deepPose.x, SEA_SURFACE, deepPose.y);
    this.shared.uTime.value = time;
    this.frameNo++;
    this.updateSwellSet(Math.max(0, dt), time);
    const f = this.world.waterfall;
    if (f && this.spray && this.fallMist && dt > 0) {
      const px = -f.dz, pz = f.dx;
      const P0 = this.plungeAt;
      // Pulses of falling water throw a fan of short droplets and occasional
      // taller jets. Cap catch-up after a paused tab or a frame hitch.
      const surge = .5 + .3 * Math.sin(time * 3.4) + .2 * Math.sin(time * 7.7);
      const visible = View.sees(P0.x, P0.y + 1, P0.z, 5);
      const range = View.ready ? View.dist2(P0.x, P0.y, P0.z) : 0;
      const density = visible ? 1 - THREE.MathUtils.smoothstep(range, 24 * 24, 74 * 74) : 0;
      this.sprayAcc += Math.min(dt, .1) * this.sprayRate * (.78 + .44 * surge) * density * this.sprayBudget;
      while (this.sprayAcc >= 1) {
        this.sprayAcc--;
        const across = (Math.random() - .5) * 2.1;
        const jet = Math.random() < .16 + .16 * surge;
        const lift = (jet ? 2.9 + surge : 1.1) + Math.random() * 1.35;
        const out = .45 + Math.random() * (jet ? 1.35 : 2.2);
        const side = across * .65 + (Math.random() - .5) * 1.8;
        const x = P0.x + px * across, z = P0.z + pz * across;
        this.spray.spawn(x, P0.y, z, f.dx * out + px * side, lift, f.dz * out + pz * side,
          2 * lift / 6.5, (jet ? .045 : .075) + Math.random() * .055);
        if (Math.random() < .09) {
          const drift = .26 + Math.random() * .48, eddy = .27 * Math.sin(time * 1.7 + across);
          this.fallMist.spawn(x, P0.y + .12 + Math.random() * .28, z,
            f.dx * drift + px * eddy, .18 + .34 * surge, f.dz * drift + pz * eddy,
            2.1 + Math.random() * 1.2, .65 + Math.random() * .55, .78);
        }
      }
      this.spray.update(dt, 6.5);
      this.fallMist.update(dt, -0.05);
      if (this.rapidSpray && this.rapidFoam) {
        this.rapidAcc += Math.min(.1, dt) * this.sprayBudget;
        while (this.rapidAcc > 0.03) {
          this.rapidAcc -= 0.03;
          const r = this.rapids[Math.floor(Math.random() * this.rapids.length)];
          if (!View.sees(r.x, r.y, r.z, 3) || (View.ready && View.dist2(r.x, r.y, r.z) > 70 * 70)) continue;
          // Across the stream, mostly where it breaks against the banks.
          const side = Math.random() < 0.5 ? -1 : 1, across = side * (0.3 + Math.random() * 1.0);
          const x = r.x - r.tz * across, z = r.z + r.tx * across, flow = 0.3 + Math.random() * 0.4;
          this.rapidSpray.spawn(x, r.y + 0.03, z, r.tx * flow + (Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 0.8, r.tz * flow + (Math.random() - 0.5) * 0.3, 0.4 + Math.random() * 0.3, 0.06 + Math.random() * 0.05);
          if (Math.random() < 0.35) this.rapidFoam.spawn(x, r.y + 0.05, z, r.tx * 0.25, 0.08 + Math.random() * 0.1, r.tz * 0.25, 0.9 + Math.random() * 0.6, 0.3 + Math.random() * 0.18, 0.35);
        }
        this.rapidSpray.update(dt, 5);
        this.rapidFoam.update(dt, 0);
      }
      const day = 0.35 + 0.65 * this.shared.uDay.value;
      ((this.spray.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setRGB(0.96 * day, 0.99 * day, day);
      ((this.fallMist.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setRGB(0.93 * day, 0.97 * day, day);
      for (const p of [this.rapidSpray, this.rapidFoam]) if (p) ((p.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setRGB(0.95 * day, 0.98 * day, day);
    }
  }
}
