import { clearWaterMove } from './WaterObstacles';
import { marinePathClear } from './MarineClearance';
import * as THREE from 'three';
import { MARINE } from '../config';
import { GeoBuilder, M, P } from '../render/GeoBuilder';
import { patchStylised } from '../render/materials';
import { View } from '../render/View';
import { RNG } from '../world/rng';
import { World } from '../world/World';
import { SEA_SURFACE, Water } from '../water/Water';
import { Particles } from './Boats';
import { poseWhale, sampleRise, sampleBreach, BREACH_IMPACT, riseSiteOk, RISE_T, RISE_REACH, WHALE_GIRTH, type WhaleDrive } from './WhaleMotion';
import { createWhale, type WhaleRig } from './WhaleModel';
import { CreatureAsset, CreatureRig, loadCreature } from './creatureAssets';

// Water writes depth before the transparent foam. Keep contact marks just
// above its plane so they remain visible at shallow photo angles.
const FOAM_Y = SEA_SURFACE + 0.012;

/** Dolphin rigs further than this from the camera pause (the instanced pod is all that's needed there). */
const DOLPHIN_RIG_FAR2 = 130 * 130;

/** Tint a dolphin rig's material toward the sea's blue-green with depth, as the instanced dolphins' shader does. */
function underwaterTint(mat: THREE.Material): THREE.Material {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWy;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vWy = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWy;')
      .replace('#include <fog_fragment>', '{ float uwD = max(-vWy, 0.0); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.035, 0.19, 0.26), (1.0 - exp(-uwD * 0.8)) * 0.55); }\n#include <fog_fragment>');
  };
  mat.customProgramCacheKey = () => 'dolphin-rig';
  return mat;
}
import { Whitewater, whitewaterTexture } from './Whitewater';

// ---------------- Surfacing to breathe ----------------
/** Seconds rising from cruising depth until the back breaks the surface. */
const SURF_RISE = 2.4;
/** The blow starts just as the blowhole clears the water, and lasts this long. */
const SURF_BLOW = 2.1;
const SURF_BLOW_LEN = 0.6;
/** Arching dive back under (optionally lifting the flukes). */
const SURF_DIVE = 3.6;
/** Body-centre height while gliding at the surface (the back and blowhole just show). */
const SURF_Y = -0.3;

// ---------------- Models (length 1 along +z, head at +z) ----------------

/** Smooth bottlenose dolphin: dark cape, pale flank blaze, white belly, beak, swept dorsal fin, flippers and flukes. */
function dolphinGeometry(): THREE.BufferGeometry {
  const TOP = new THREE.Color(0x3f505e), CAPE = new THREE.Color(0x34424e), FLANK = new THREE.Color(0x8e9eab), BLAZE = new THREE.Color(0xb7c3cc), BELLY = new THREE.Color(0xeef2f4);
  const k: [number, number][] = [[0, 0.012], [0.1, 0.028], [0.3, 0.072], [0.5, 0.1], [0.66, 0.099], [0.78, 0.086], [0.86, 0.064], [0.9, 0.034], [0.94, 0.022], [1, 0.011]];
  const rad = (t: number) => {
    for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) {
      const f = (t - k[i][0]) / (k[i + 1][0] - k[i][0]);
      return k[i][1] + (k[i + 1][1] - k[i][1]) * f * f * (3 - 2 * f);
    }
    return 0.011;
  };
  const RINGS = 40, SEG = 18;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const r = rad(t);
    const xs = t < 0.26 ? 0.55 + (t / 0.26) * 0.45 : 1;
    for (let j = 0; j < SEG; j++) {
      const an = (j / SEG) * Math.PI * 2;
      const sn = Math.sin(an);
      // Melon bulge above the beak.
      const melon = t > 0.8 && t < 0.9 && sn > 0 ? 1 + (1 - Math.abs(t - 0.85) / 0.05) * 0.12 * sn : 1;
      pos.push(Math.cos(an) * r * xs, sn * r * (sn < 0 ? 0.88 : 0.97) * melon, t - 0.5);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) {
    const p = i * SEG + j, q = i * SEG + ((j + 1) % SEG), u = p + SEG, v = q + SEG;
    idx.push(p, q, u, q, v, u);
  }
  const tail = pos.length / 3;
  pos.push(0, 0, -0.5);
  const nose = tail + 1;
  pos.push(0, 0, 0.5);
  for (let j = 0; j < SEG; j++) {
    idx.push(tail, (j + 1) % SEG, j);
    idx.push(nose, RINGS * SEG + j, RINGS * SEG + ((j + 1) % SEG));
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setIndex(idx);
  shell.computeVertexNormals();
  const colorAt = (p: THREE.Vector3) => {
    const t = p.z + 0.5;
    const sn = p.y / (Math.hypot(p.x, p.y) || 1);
    const c = TOP.clone().lerp(FLANK, THREE.MathUtils.smoothstep(sn, 0.45, -0.1));
    if (sn > 0.25 && t > 0.35 && t < 0.82) c.lerp(CAPE, 0.6);
    // Pale blaze sweeping from the eye back along the flank.
    const blaze = Math.abs(sn - (0.05 - (0.8 - t) * 0.35));
    if (t > 0.3 && t < 0.8 && blaze < 0.12) c.lerp(BLAZE, 0.6 * (1 - blaze / 0.12));
    if (sn < -0.3 && t > 0.2) c.lerp(BELLY, THREE.MathUtils.smoothstep(-sn, 0.3, 0.55));
    return c;
  };
  const bld = new GeoBuilder();
  bld.add(shell, { color: (p) => colorAt(p) });
  // Swept-back dorsal fin.
  const fin = new THREE.Shape();
  fin.moveTo(0.03, 0);
  fin.quadraticCurveTo(0.0, 0.07, -0.07, 0.12);
  fin.quadraticCurveTo(-0.05, 0.05, -0.08, 0);
  fin.lineTo(0.03, 0);
  const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 });
  fg.rotateY(Math.PI / 2);
  fg.translate(0.007, rad(0.52) * 0.9, 0.02);
  bld.add(fg, { color: CAPE });
  // Flippers and flukes.
  const flip = new THREE.Shape();
  flip.moveTo(0, 0.02);
  flip.quadraticCurveTo(0.08, 0.0, 0.12, -0.05);
  flip.quadraticCurveTo(0.05, -0.03, 0, -0.02);
  const pg = new THREE.ExtrudeGeometry(flip, { depth: 0.008, bevelEnabled: false, curveSegments: 5 });
  pg.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const g = pg.clone();
    if (side < 0) g.scale(-1, 1, 1);
    g.rotateZ(side * -0.5);
    g.translate(side * rad(0.72) * 0.75, -rad(0.72) * 0.45, 0.22);
    bld.add(g, { color: TOP });
  }
  const fluke = new THREE.Shape();
  fluke.moveTo(0, 0.01);
  fluke.quadraticCurveTo(0.1, -0.01, 0.15, -0.07);
  fluke.quadraticCurveTo(0.07, -0.05, 0, -0.03);
  const kg = new THREE.ExtrudeGeometry(fluke, { depth: 0.01, bevelEnabled: false, curveSegments: 6 });
  kg.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const g = kg.clone();
    if (side < 0) g.scale(-1, 1, 1);
    g.translate(0, 0, -0.49);
    bld.add(g, { color: TOP });
  }
  // Eyes.
  for (const x of [-1, 1]) bld.add(P.sphere(0.008, 1), { color: 0x0a0c0e }, M.t(x * rad(0.84) * 0.93, 0.008, 0.34));
  return bld.build();
}

/** Tint a material toward deep sea-water colour the further below the surface it is (light absorption). */
function underwater<T extends THREE.Material>(mat: T, key: string): T {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    if (!shader.vertexShader.includes('varying float vWy')) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;');
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWy = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWy;')
      .replace(
        '#include <fog_fragment>',
        '{ float uwD = max(-vWy, 0.0); float ab = (1.0 - exp(-uwD * 0.5)) * 0.5; gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.035, 0.19, 0.26), ab); }\n#include <fog_fragment>'
      );
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------------- Effects textures ----------------

/** A soft, broken ring of foam for dolphin ripples. */
function foamRingTexture(): THREE.Texture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const cx = s / 2;
  // RingGeometry UVs map the ring's bounding square onto the texture: radius 1 = texture edge.
  const grd = g.createRadialGradient(cx, cx, cx * 0.62, cx, cx, cx);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.7, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  // Break it up: gaps and bubbly specks.
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 70; k++) {
    const a = Math.random() * Math.PI * 2, r = cx * (0.72 + Math.random() * 0.26);
    g.fillStyle = `rgba(0,0,0,${0.2 + Math.random() * 0.4})`;
    g.beginPath();
    g.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 1.5 + Math.random() * 5, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  for (let k = 0; k < 140; k++) {
    const a = Math.random() * Math.PI * 2, r = cx * (0.7 + Math.random() * 0.28);
    g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`;
    g.beginPath();
    g.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 0.8 + Math.random() * 2, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function softTexture(): THREE.Texture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(235,255,255,0.9)');
  grd.addColorStop(1, 'rgba(235,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _ax = new THREE.Vector3();
const _bh = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _drive: WhaleDrive = { phase: 0, stroke: 1, turn: 0, turnLag: 0, arch: 0, fin: 0, flap: 0, flapPhase: 0, twist: 0 };

interface Whale {
  root: THREE.Group;
  rig: WhaleRig;
  swimPhase: number;
  /** Flipper beat phase, and the turn rate as the tail follows it (lagging the head). */
  flapPhase: number;
  turnLag: number;
  /** Last frame's body centre, axis and fluke tips (world): how fast water leaves them. */
  track: { c: THREE.Vector3; ax: THREE.Vector3; lobeL: THREE.Vector3; lobeR: THREE.Vector3; ok: boolean };
  x: number;
  z: number;
  heading: number;
  route: { x: number; z: number; r: number; a: number; dir: number; until?: number };
  /** Cruising, breathing quietly at the surface, or coming right up for air (head and back out). */
  state: 'swim' | 'rise' | 'surface';
  breach: boolean;
  /** Surfacing to breathe: start depth and pitch offset (eased out), time gliding at the surface, whether the flukes lift on the dive. */
  surf: { y0: number; p0: number; glide: number; fluke: boolean; pMax: number; pEnd: number };
  /** How far the pose is lowered to keep the body under while cruising, and raised to keep it off
   *  the seabed, each with its speed: springs, so neither correction ever jerks the body. */
  sink: number;
  sinkV: number;
  /** Cruising: how fast depth and pitch are changing (springs toward the swimming pose). */
  vy: number;
  vPitch: number;
  lift: number;
  liftV: number;
  /** Current pose: tilt from vertical toward yaw (90 = level), spin, depth. */
  pose: { y: number; pitch: number; roll: number; yaw: number };
  turnRate: number;
  wanderSeed: number;
  t: number;
  nextRise: number;
  nextSpout: number;
  nextPrint: number;
  /** Rising: the way it leans as its head comes out (signed degrees), how it was swimming when it began (eased out), travel so far (lengths). */
  lean: number;
  from: { y: number; pitch: number; roll: number };
  travelled: number;
  /** A rise is wanted: head for this deep, open water first (gives up at `until`). */
  seek: { x: number; z: number; until: number } | null;
  /** Tapped while busy: come up as soon as it can. */
  wantRise: boolean;
  requestedJump?: boolean;
  length: number;
  mother?: Whale;
  flags: Set<string>;
  glow: THREE.Mesh;
  patch: THREE.Mesh;
}

interface Pod {
  /** Shared leap rhythm (radians). */
  phase: number;
  x: number;
  z: number;
  a: number;
  r: number;
  cx: number;
  cz: number;
  dir: number;
  speed: number;
  ids: number[];
  leapIn:number;
  jumpAge:number;
  escort?:{boat:()=>{x:number;z:number;heading:number;speed:number}|null;clear:(x:number,z:number)=>boolean;side:number};
}

interface Dolphin {
  pod: number;
  /** Lag behind the pod's leap rhythm (fraction of a cycle), so a pod leaps in a rippling line. */
  lag: number;
  leapH: number;
  stroke: number;
  offX: number;
  offZ: number;
  phase: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
  wasUp: boolean;
  spin: boolean;
}

/**
 * Humpback whales that cruise the deep water, breathing quietly at the surface now and then and
 * sometimes coming right up for air (head and back out, a big blow, a fluke-up dive, the sea
 * moving all round them), and dolphin pods porpoising in leaping arcs.
 */
export class Marine {
  readonly group = new THREE.Group();
  whales: Whale[] = [];
  private pods: Pod[] = [];
  private dolphins: Dolphin[] = [];
  /** Read-only positions for the passive wildlife camera. */
  get dolphinSubjects(): readonly Dolphin[] { return this.dolphins; }
  private dolphinMesh: THREE.InstancedMesh;
  private dolphinBend: THREE.InstancedBufferAttribute;
  /** The artist's dolphin once loaded: then each dolphin near the camera is a skinned rig (the instanced dolphins stand in until then, and in tests). */
  private dolphinModel: CreatureAsset | null = null;
  private dolphinRigs: (CreatureRig | undefined)[] = [];
  private spray = new Particles(3200, 0xf2fcff);
  /** Heaving clumps of white water, and soft drifting mist (textured sprites). */
  private white: Whitewater;
  private churn: Whitewater;
  private fog: Whitewater;
  /** Fine misty spray of a whale's blow (its own pool, so other splashes never steal it). */
  private blowMist = new Particles(1100, 0xf4fbff, 0.32);
  private rings: { mesh: THREE.Mesh; t: number; life: number; r0: number; r1: number; alpha: number }[] = [];
  private rng: RNG;
  private time = 0;
  /** This frame's step, for easing done while posing. */
  private lastDt = 1 / 60;
  sfx: (n: string, x: number, z: number) => void = () => {};

  constructor(private world: World, private water: Water) {
    this.rng = new RNG(world.seed * 53 + 17);
    const wwTex = whitewaterTexture();
    this.white = new Whitewater(1600, wwTex, 8.5);
    this.churn = new Whitewater(256, wwTex, 0);
    this.fog = new Whitewater(420, wwTex, 0.25, 0.55);
    this.fog.points.renderOrder = 18;
    this.group.add(this.spray.points, this.blowMist.points, this.white.points, this.churn.points, this.fog.points);
    (this.blowMist.points.material as THREE.ShaderMaterial).blending = THREE.NormalBlending;

    const soft = softTexture();
    const ringTex = foamRingTexture();
    const ringGeo = new THREE.RingGeometry(0.72, 1, 64, 1).rotateX(-Math.PI / 2);
    for (let k = 0; k < 48; k++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, color: 0xf2fcff, transparent: true, opacity: 0, depthWrite: false, fog: true }));
      m.visible = false;
      m.renderOrder = 15;
      this.group.add(m);
      this.rings.push({ mesh: m, t: 1, life: 1, r0: 1, r1: 2, alpha: 0.6 });
    }

    // Whales live out in the open ocean, beyond the reef shelf.
    const spots = this.deepSpots(MARINE.whales, MARINE.riseBed, 0.78, 1.15);
    if (spots[1]) spots.push({ x: spots[1].x + 4.5, z: spots[1].z - 4.5 });
    spots.forEach((s, k) => {
      const L = MARINE.whaleLength * (k === 2 ? 0.48 : 0.9 + this.rng.next() * 0.2);
      const root = new THREE.Group();
      const bodyMat = underwater(patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), 0.13), 'whale-body');
      const rig = createWhale(bodyMat);
      root.add(rig.mesh);
      root.scale.setScalar(L);
      this.group.add(root);
      const mk = (geo: THREE.BufferGeometry, m: THREE.Material) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      };
      const glowMat = new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float a = pow(vUv.y, 2.2) * uA * (0.6 + 0.4 * sin(vUv.x * 6.2831 * 3.0)); gl_FragColor = vec4(vec3(0.75, 1.0, 1.0) * a, a); }',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const glow = mk(new THREE.CylinderGeometry(0.55, 0.9, 1, 16, 1, true).translate(0, -0.5, 0), glowMat);
      glow.renderOrder = 9;
      const patch = mk(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0, depthWrite: false, fog: true }));
      patch.renderOrder = 9;
      const a = this.rng.range(0, Math.PI * 2);
      this.whales.push({
        mother: k === 2 ? this.whales[1] : undefined,
        root, rig, x: s.x, z: s.z, heading: 0, flapPhase: 0, turnLag: 0,
        track: { c: new THREE.Vector3(), ax: new THREE.Vector3(), lobeL: new THREE.Vector3(), lobeR: new THREE.Vector3(), ok: false },
        route: { x: s.x, z: s.z, r: 10 + this.rng.next() * 10, a, dir: this.rng.chance(0.5) ? 1 : -1 },
        state: 'swim', breach: false, surf: { y0: -MARINE.swimDepth, p0: 0, glide: 3, fluke: false, pMax: 116, pEnd: 105 }, sink: 0, sinkV: 0, vy: 0, vPitch: 0, lift: 0, liftV: 0, t: 0,
        nextRise: MARINE.firstRise + k * 9 + this.rng.next() * 10, nextSpout: MARINE.firstSurface + k * 5 + this.rng.next() * 8, nextPrint: 1 + this.rng.next() * 3,
        lean: 12, from: { y: 0, pitch: 0, roll: 0 }, travelled: 0, seek: null, wantRise: false, length: L, flags: new Set(), glow, patch,
        swimPhase: k * 2.1, pose: { y: -MARINE.swimDepth, pitch: 90, roll: 0, yaw: a }, turnRate: 0, wanderSeed: this.rng.next() * 100,
      });
    });

    // Dolphin pods.
    const dgeo = dolphinGeometry();
    const total = MARINE.pods * MARINE.dolphinsPerPod;
    this.dolphinBend = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3);
    this.dolphinBend.setUsage(THREE.DynamicDrawUsage);
    dgeo.setAttribute('iBend', this.dolphinBend);
    const dmat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0 }), 0.3);
    const dBase = dmat.onBeforeCompile;
    dmat.onBeforeCompile = (shader, r) => {
      dBase.call(dmat, shader, r);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 iBend; varying float vWy;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            // Flexible body: tail strokes (x = phase, y = amplitude) and a leap arch (z).
            float zz = transformed.z;
            float wgt = smoothstep(0.3, -0.55, zz);
            transformed.y += iBend.y * (wgt * wgt + 0.06) * sin(iBend.x - zz * 6.0);
            transformed.y -= iBend.z * (zz * zz * 4.0 - 0.33);
          }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vWy = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWy;')
        .replace('#include <fog_fragment>', '{ float uwD = max(-vWy, 0.0); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.035, 0.19, 0.26), (1.0 - exp(-uwD * 0.8)) * 0.55); }\n#include <fog_fragment>');
    };
    dmat.customProgramCacheKey = () => 'dolphin';
    this.dolphinMesh = new THREE.InstancedMesh(dgeo, dmat, total);
    this.dolphinMesh.frustumCulled = false;
    this.dolphinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dolphinMesh.count = 0;
    this.group.add(this.dolphinMesh);
    // No models where there's no page to load them into (tests): the stand-in stays.
    if (typeof document !== 'undefined') try { loadCreature('dolphin').then((a) => (this.dolphinModel = a)).catch(() => undefined); } catch { /* stand-in stays */ }
    // Each pod swims a loop that lies entirely in deep water (checked all the way round).
    const loops: { cx: number; cz: number; r: number }[] = [];
    for (let k = 0; k < 3000 && loops.length < MARINE.pods; k++) {
      const a = this.rng.range(0, Math.PI * 2), d = this.rng.range(this.world.half * 0.72, this.world.half * 1.05);
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, r = 9 + this.rng.next() * 9;
      if (loops.some((l) => Math.hypot(l.cx - cx, l.cz - cz) < l.r + r + 12)) continue;
      let ok = true;
      for (let s = 0; s < 96 && ok; s++) {
        const t = (s / 96) * Math.PI * 2;
        const x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
        if (!marinePathClear(this.world, x, z, x, z, 4)) ok = false;
      }
      if (ok) loops.push({ cx, cz, r });
    }
    loops.forEach((l, k) => {
      const a0 = this.rng.range(0, 6.28);
      const s = { x: l.cx + Math.cos(a0) * l.r, z: l.cz + Math.sin(a0) * l.r };
      const pod: Pod = { phase: this.rng.next() * 6.28, x: s.x, z: s.z, cx: l.cx, cz: l.cz, a: a0, r: l.r, dir: k % 2 ? 1 : -1, speed: MARINE.dolphinSpeed, ids: [],leapIn:this.rng.range(45,90),jumpAge:1000 };
      for (let d = 0; d < MARINE.dolphinsPerPod; d++) {
        pod.ids.push(this.dolphins.length);
        this.dolphins.push({ pod: k, lag: d * 0.07 + this.rng.next() * 0.05, leapH: 0.85 + this.rng.next() * 0.3, stroke: this.rng.next() * 6.28, offX: (this.rng.next() - 0.5) * 3.2, offZ: (d - MARINE.dolphinsPerPod / 2) * 0.7 + (this.rng.next() - 0.5) * 0.6, phase: this.rng.next() * 6.28, x: s.x, y: -0.4, z: s.z, pitch: 0, yaw: 0, roll: 0, wasUp: false, spin: false });
      }
      this.pods.push(pod);
    });
    // Place every dolphin before the first frame (nothing sits at the origin).
    this.updateDolphins(0.0001);
  }

  /** Random deep-water points around the island (optionally within a radius band of the map). */
  private deepSpots(n: number, maxBed = -3.2, rMin = 0.5, rMax = 0.9): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    const w = this.world;
    for (let k = 0; k < 4000 && out.length < n; k++) {
      const a = this.rng.range(0, Math.PI * 2), d = this.rng.range(w.half * rMin, w.half * rMax);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (this.bedAt(x, z) > maxBed) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 25)) continue;
      if (out.length === 1 && out[0].x * x + out[0].z * z > -0.6 * Math.hypot(out[0].x, out[0].z) * Math.hypot(x, z)) continue;
      out.push({ x, z });
    }
    return out;
  }

  /** Seabed height (the dark ocean floor lies at -6.2 beyond the island's slopes; an inland lake reads as dry land). */
  private bedAt(x: number, z: number): number {
    const w = this.world;
    // Extend the shelf smoothly beyond the terrain grid so a head or tail
    // crossing its boundary cannot lift the entire whale in one frame.
    const edge = w.half - 0.5;
    const beyond = Math.max(Math.abs(x), Math.abs(z)) - edge;
    if (beyond >= 10) return -6.2;
    if (beyond > 0) {
      const bed = w.heightAt(THREE.MathUtils.clamp(x, -edge, edge), THREE.MathUtils.clamp(z, -edge, edge));
      return THREE.MathUtils.lerp(Math.min(0, bed), -6.2, THREE.MathUtils.smoothstep(beyond, 0, 10));
    }
    if (this.inland(x, z)) return 0;
    return Math.max(w.heightAt(x, z), -6.2);
  }

  /** Water not joined to the open sea (the willow glade's lake): no sea life there. */
  private inland(x: number, z: number): boolean {
    const w = this.world, i = w.cellIndexAt(x, z);
    return i >= 0 && w.layer[i] <= 0 && !w.isSea(i);
  }

  private deepEnough(x: number, z: number, bed = -2.6): boolean {
    const w = this.world;
    if (Math.abs(x) > w.half * 1.05 || Math.abs(z) > w.half * 1.05) return true;
    return w.heightAt(x, z) < bed && !this.inland(x, z);
  }

  /** Room to come up from here along a heading: deep water under the whole run, clear of any shallows. */
  private canRise(w: Whale, x = w.x, z = w.z, yaw = w.pose.yaw): boolean {
    const dx=Math.sin(yaw)*w.length, dz=Math.cos(yaw)*w.length;
    if (!clearWaterMove(this.world,x-dx*.5,z-dz*.5,x+dx*(RISE_REACH+.5),z+dz*(RISE_REACH+.5),w.length*.23)) return false;
    return riseSiteOk((bx, bz) => this.bedAt(bx, bz), x, z, yaw, w.length, MARINE.riseBed, MARINE.riseClear);
  }

  /**
   * Come right up for air (e.g. when the player taps a whale): head and back out, a big blow, and
   * a dive with the flukes lifting. Only in deep, open water: from anywhere else the whale first
   * swims out to the nearest spot with room, and comes up when it gets there.
   */
  rise(w: Whale): void {
    if (w.state !== 'swim') {
      if (w.state === 'surface') w.wantRise = true;
      return;
    }
    if (this.canRise(w)) {
      this.startRise(w);
      return;
    }
    if (w.seek) return;
    // Nowhere in reach: just head straight out to sea, and come up once there's room.
    let to = this.findRiseWater(w);
    if (!to) {
      const a = Math.atan2(w.x, w.z), r = this.world.half * 1.2;
      to = { x: Math.sin(a) * r, z: Math.cos(a) * r };
    }
    w.seek = { ...to, until: this.time + MARINE.riseSeek };
  }

  /** Nearest deep, open water to come up in, reachable without crossing the shallows. */
  private findRiseWater(w: Whale): { x: number; z: number } | null {
    for (let r = 10; r <= 70; r += 10) {
      let best: { x: number; z: number } | null = null, bestTurn = Infinity;
      const n = Math.ceil(r / 2.5);
      for (let k = 0; k < n; k++) {
        const a = w.pose.yaw + (k / n) * Math.PI * 2;
        const x = w.x + Math.sin(a) * r, z = w.z + Math.cos(a) * r;
        // Arriving heading away from here; prefer the smallest turn.
        const turn = Math.min(k / n, 1 - k / n) * Math.PI * 2;
        if (turn >= bestTurn || Math.hypot(x, z) > this.world.half * 1.25) continue;
        let clear = true;
        for (let d = 4; d < r && clear; d += 4) clear = this.bedAt(w.x + Math.sin(a) * d, w.z + Math.cos(a) * d) < MARINE.whaleBed;
        if (clear && this.canRise(w, x, z, a)) {
          best = { x, z };
          bestTurn = turn;
        }
      }
      if (best) return best;
    }
    return null;
  }

  private startRise(w: Whale): void {
    const L = w.length, P = w.pose;
    w.state = 'rise';
    // Natural rises alternate for adults. A tap always requests a breach.
    w.breach = !!w.requestedJump || (!w.mother && !w.breach);
    w.requestedJump = false;
    w.t = 0;
    w.seek = null;
    w.wantRise = false;
    w.travelled = 0;
    // Leans a little to one side or the other as the head comes out.
    w.lean = (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(6, 16);
    // Start from exactly how it is swimming; the difference eases out as it angles up.
    const k0 = sampleRise(0, w.lean);
    P.roll -= Math.round(P.roll / 360) * 360;
    w.from = { y: P.y - k0.y * L, pitch: P.pitch - k0.pitch, roll: P.roll - k0.roll };
    w.flags.clear();
    // No quiet breath straight after it (it has just breathed deeply).
    w.nextSpout = Infinity;
  }

  /** Come up to breathe: rise until the back breaks the surface, glide, blow, then arch and slip under. */
  surface(w: Whale): void {
    if (w.state !== 'swim') return;
    w.state = 'surface';
    w.t = 0;
    w.nextSpout = MARINE.surfaceEvery[0] + this.rng.next() * (MARINE.surfaceEvery[1] - MARINE.surfaceEvery[0]);
    // Only lift the flukes clear where the water is deep enough for the steep dive.
    const fluke = this.bedAt(w.x, w.z) < -5.4 && this.rng.chance(0.55);
    // How steeply it can tip into the dive here: the head (a body length below the raised tail
    // stock, less the tilt) must stay clear of the shallowest seabed along its path, or the seabed
    // guard would heave the whole body up mid-dive. Full-size whales in this sea need the cap.
    const L = w.length, fx = Math.sin(w.pose.yaw), fz = Math.cos(w.pose.yaw);
    let bed = -Infinity;
    for (const s of [0, 0.5, 1, 1.5]) bed = Math.max(bed, this.bedAt(w.x + fx * s * L, w.z + fz * s * L));
    const tilt = (tail: number, want: number) => {
      const room = (tail - WHALE_GIRTH * L - (bed + 1.2)) / L;
      return Math.min(want, 90 + THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(room, 0.08, 1))));
    };
    w.surf = {
      y0: w.pose.y, p0: w.pose.pitch - 90, glide: 2.6 + this.rng.next() * 1.6, fluke,
      pMax: tilt(fluke ? 0.35 : -0.45, fluke ? 140 : 116), pEnd: tilt(-1.2, 105),
    };
    w.flags.clear();
  }

  private updateSurfacing(w: Whale, dt: number): void {
    const L = w.length, P = w.pose, S = w.surf;
    w.t += dt;
    const t = w.t;
    const diveAt = SURF_RISE + S.glide, end = diveAt + SURF_DIVE;
    const sm = (x: number) => {
      const c = THREE.MathUtils.clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };
    // Cruise on slowly with only gentle turns while at the surface, but never on into the shallows
    // (gliding up the island's slope, the seabed guard heaved the body out of the water).
    const want = this.shallowsTurn(w) ?? Math.sin(this.time * 0.07 + w.wanderSeed) * 0.12;
    w.turnRate += (want - w.turnRate) * Math.min(1, dt * 0.8);
    P.yaw += w.turnRate * dt;
    // Eases down from cruising speed and back up to it by the end of the dive (no jolt either way).
    const sp = MARINE.whaleSpeed * (t < diveAt ? 1 - 0.3 * sm(t / 1.5) : 0.7 + 0.3 * sm((t - diveAt) / SURF_DIVE));
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    w.x += fx * sp * dt;
    w.z += fz * sp * dt;
    w.heading = P.yaw;
    P.roll += (-w.turnRate * 20 - P.roll) * Math.min(1, dt);
    let arch = 0, stroke = 0.8;
    let u = 0;
    if (t < SURF_RISE) {
      // Rise nose-up a little, levelling out as the back reaches the surface.
      // (sin² so the tilt starts and ends at rest; the swimming tilt it had eases out.)
      const r = t / SURF_RISE;
      P.y = S.y0 + (SURF_Y - S.y0) * sm(r);
      P.pitch = 90 - 9 * Math.sin(r * Math.PI) ** 2 + S.p0 * (1 - sm(t / 1.2));
    } else if (t < diveAt) {
      // Glide: a slow roll of the swell along the exposed back, fading in and out so the rise and
      // the dive join it without a jump.
      const g = t - SURF_RISE;
      const swell = sm(g / 0.8) * (1 - sm((g - (S.glide - 0.8)) / 0.8));
      P.y = SURF_Y + Math.sin(g * 1.3) * 0.05 * swell;
      P.pitch = 90 + Math.sin(g * 0.9) * 1.5 * swell;
      stroke = 0.8 - 0.42 * sm(g / 0.85);
    } else {
      // Arch and slip under: the head goes down, the back rolls over in a hump and the tail stock
      // (and sometimes the flukes) lifts as the body tips, then levels out below.
      u = Math.min(1, (t - diveAt) / SURF_DIVE);
      const pMax = S.pMax;
      P.pitch = u < 0.55 ? 90 + (pMax - 90) * sm(u / 0.55) : pMax + (S.pEnd - pMax) * sm((u - 0.55) / 0.45);
      const peak = S.fluke ? 0.35 : -0.45, endTail = -1.2;
      const tail = u < 0.5 ? SURF_Y + (peak - SURF_Y) * sm(u / 0.5) : peak + (endTail - peak) * sm((u - 0.5) / 0.5);
      // Tail-stock height = centre - half a body along the axis (whose vertical part is cos(pitch)).
      P.y = tail + 0.5 * L * Math.cos(THREE.MathUtils.degToRad(P.pitch));
      arch = -0.7 * Math.sin(Math.min(1, u / 0.45) * Math.PI);
      // Flukes held still while raised, then a strong stroke to drive down.
      const hold = S.fluke ? sm((u - 0.19) / 0.12) * (1 - sm((u - 0.55) / 0.16)) : 0;
      stroke = (0.38 + 0.72 * sm(u / 0.18)) * (1 - 0.8 * hold);
    }
    this.applyPose(w, w.x, P.y, w.z);
    // Flippers eased a little out from the flanks while it idles at the surface.
    const idle = t < SURF_RISE ? sm(t / SURF_RISE) : t < diveAt ? 1 : 1 - sm(u / 0.5);
    this.animateBody(w, dt, stroke, arch, 0.12 * idle);
    w.glow.visible = w.patch.visible = false;

    // White water around the exposed back while it's up.
    const collar = t < SURF_RISE ? sm((t - SURF_RISE * 0.72) / (SURF_RISE * 0.28)) : t < diveAt ? 1 : 1 - sm(u / 0.4);
    if (collar > 0.02) {
      this.surfaceWake(t, dt, w.x + fx * L * 0.06, w.z + fz * L * 0.06, fx, fz, L * 0.095, collar);
      // Bow wave off the head and a trickle of water off the back.
      if (this.rng.next() < dt * 14 * collar) {
        const hx = w.x + fx * L * 0.36, hz = w.z + fz * L * 0.36;
        this.spray.spawn(hx + (this.rng.next() - 0.5) * 0.4, 0.05, hz + (this.rng.next() - 0.5) * 0.4, fx * 0.5 + (this.rng.next() - 0.5) * 0.8, 0.5 + this.rng.next() * 0.8, fz * 0.5 + (this.rng.next() - 0.5) * 0.8, 0.5, 0.08 + this.rng.next() * 0.06);
      }
    }
    w.nextPrint -= dt;
    if (w.nextPrint <= 0 && collar > 0.3) {
      w.nextPrint = 0.9 + this.rng.next() * 0.5;
      this.whaleWash(w.x, w.z, fx, fz, L, collar);
    }

    const once = (id: string, at: number, fn: () => void) => {
      if (t >= at && !w.flags.has(id)) {
        w.flags.add(id);
        fn();
      }
    };
    once('break', SURF_RISE * 0.8, () => {
      // The back breaks the surface: a soft swirl, and waves spreading round it.
      this.burst(w.x + fx * L * 0.2, w.z + fz * L * 0.2, 24, 1.2, L * 0.12);
      this.water.disturb(w.x + fx * L * 0.15, w.z + fz * L * 0.15, 0.55);
    });
    // The blow: a bushy column of fine mist shooting up a couple of units, then hanging and drifting.
    if (t >= SURF_BLOW && t < SURF_BLOW + SURF_BLOW_LEN) {
      w.root.updateMatrixWorld(true);
      const bh = w.rig.blowhole.getWorldPosition(_bh);
      const by = Math.max(0.08, bh.y);
      once('blow', SURF_BLOW, () => {
        this.sfx('blow', bh.x, bh.z);
        this.burst(bh.x, bh.z, 14, 1.3, 0.18);
      });
      this.blow(bh.x, by, bh.z, (t - SURF_BLOW) / SURF_BLOW_LEN, dt, (L / MARINE.whaleLength) * 0.9);
    }
    if (S.fluke && t > diveAt) this.flukeStream(w, dt);
    if (S.fluke) {
      once('flukeup', diveAt + SURF_DIVE * 0.45, () => {
        // Water pouring off the raised flukes.
        w.root.updateMatrixWorld(true);
        const tail = w.rig.fluke.getWorldPosition(_bh);
        for (let k = 0; k < 40; k++) this.spray.spawn(tail.x + (this.rng.next() - 0.5) * L * 0.25, Math.max(0.1, tail.y) + this.rng.next() * 0.3, tail.z + (this.rng.next() - 0.5) * L * 0.25, (this.rng.next() - 0.5) * 0.4, this.rng.next() * 0.4, (this.rng.next() - 0.5) * 0.4, 0.7 + this.rng.next() * 0.6, 0.05 + this.rng.next() * 0.08, 0);
      });
    }
    once('under', diveAt + SURF_DIVE * (S.fluke ? 0.7 : 0.5), () => {
      // A smooth "fluke print" left where the tail went under.
      const tx = w.x - fx * L * 0.45, tz = w.z - fz * L * 0.45;
      this.burst(tx, tz, S.fluke ? 40 : 18, S.fluke ? 1.8 : 1.1, L * 0.1);
      this.water.disturb(tx, tz, S.fluke ? 0.5 : 0.3);
      if (S.fluke) this.sfx('splash', tx, tz);
    });
    if (t >= end) {
      // Carry on cruising from here (the swim state eases back to level at cruising depth).
      w.state = 'swim';
      w.vy = w.vPitch = 0;
      w.nextPrint = 2 + this.rng.next() * 2;
    }
  }

  /** Hit the submerged body along the viewing ray even at a low camera angle. */
  tapWhale(ray: THREE.Ray): boolean {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), hit = new THREE.Vector3();
    let best: Whale | undefined, nearest = Infinity;
    for (const w of this.whales) {
      const axis = a.set(0, 0, 1).applyQuaternion(w.root.quaternion);
      b.copy(w.root.position).addScaledVector(axis, 0.38 * w.length);
      a.multiplyScalar(-0.42 * w.length).add(w.root.position);
      if (ray.distanceSqToSegment(a, b, hit) > (0.17 * w.length) ** 2) continue;
      const d = hit.distanceToSquared(ray.origin);
      if (d < nearest) { nearest = d; best = w; }
    }
    if (!best) return false;
    if (best.state === 'rise' && best.breach) return true;
    best.requestedJump = true;
    if (best.state === 'swim') this.rise(best);
    else best.wantRise = true;
    return true;
  }

  /**
   * A skirt of white water thrown out low and wide round a splash (drawn out to `stretch` times as
   * long along `yaw`, the length of a whale), with droplets flung off its rim.
   */
  private skirt(x: number, z: number, r: number, speed: number, n: number, yaw: number, stretch: number, size = 1): void {
    const ax = Math.sin(yaw), az = Math.cos(yaw);
    for (let m = 0; m < n * 2.5; m++) {
      const a = this.rng.next() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const ox = -az * c + ax * s * stretch, oz = ax * c + az * s * stretch;
      const o = speed * (0.6 + this.rng.next() * 0.6);
      if (m < n) this.white.spawn(x + ox * r, 0.1, z + oz * r, ox * o, (1.2 + this.rng.next() * 2.2) * size, oz * o, 0.9 + this.rng.next() * 0.7, (0.4 + this.rng.next() * 0.6) * size, 0.5 * size, 0.9, 0.9);
      else this.spray.spawn(x + ox * r, 0.08, z + oz * r, ox * o * 1.4, 2 + this.rng.next() * 3, oz * o * 1.4, 0.8 + this.rng.next() * 0.6, 0.04 + this.rng.next() * 0.08, 0.02);
    }
  }

  /** A broadside landing displaces water along the whale, strongest at the shoulder.
   * The first sheet collapses as a second, lower fan breaks through it. */
  private impactFan(w: Whale, fx: number, fz: number, follow: boolean): void {
    const L = w.length;
    if (!View.sees(w.x, 2, w.z, L)) return;
    const count = View.dist2(w.x, 0, w.z) < 65 * 65 ? 96 : 40;
    const rng = new RNG(Math.floor(w.wanderSeed * 10000) + (follow ? 1 : 0));
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      // Leave the flukes visible behind the shoulder splash.
      const along = follow ? rng.range(-0.31, 0.4) : rng.range(-0.13, 0.46);
      const shoulder = 1 - Math.abs(along - 0.16);
      const reach = side * (follow ? 0.19 : 0.08) * L * rng.range(0.7, 1.15);
      const x = w.x + fx * along * L + fz * reach;
      const z = w.z + fz * along * L - fx * reach;
      const push = side * rng.range(3.4, 6.5) * (follow ? 0.75 : 1);
      const vx = fz * push + fx * (along * 4 + 0.7);
      const vz = -fx * push + fz * (along * 4 + 0.7);
      const up = rng.range(6, 10) * shoulder * (follow ? 0.62 : 1) * (side * w.lean > 0 ? 1.12 : 0.88);
      this.white.spawn(x, FOAM_Y, z, vx, up * 0.67, vz, 1.5, rng.range(0.65, 1.35), 0.5, 0.88, 0.36);
      // A dense lower lip connects the jets at the waterline.
      if (!follow) this.white.spawn(x, FOAM_Y, z, vx * 0.65, up * 0.42, vz * 0.65, 1.4, 1.42, 0.72, 0.74, 0.55);
      for (let j = 0; j < 2; j++) {
        const v = up * rng.range(0.9, 1.28);
        this.spray.spawn(x, FOAM_Y, z, vx + rng.range(-1.6, 1.6), v, vz + rng.range(-1.6, 1.6),
          v * 2 / 9, rng.range(0.05, 0.15), 0.04);
      }
      if (follow) {
        this.churn.spawn(x, FOAM_Y, z, vx * 0.38, 0, vz * 0.38, rng.range(3, 5), 0.65, 0.34, 0.8, 0.6);
        if (i % 3 === 0) this.fog.spawn(x, 0.5, z, vx * 0.6, up * 0.64, vz * 0.6, 2.6, 1, 0.84, 0.56, 1.1, 3);
      }
    }
  }

  /** Spawn an expanding ripple ring on the water. */
  private ring(x: number, z: number, r0: number, r1: number, life: number, delay = 0, alpha = 0.6): void {
    const slot = this.rings.find((r) => r.t >= r.life) ?? this.rings[0];
    slot.alpha = alpha;
    slot.t = -delay;
    slot.life = life;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.mesh.position.set(x, FOAM_Y, z);
  }

  update(dt: number, camTarget: THREE.Vector3): void {
    if (dt <= 0) {
      this.spray.update(0, 0);
      return;
    }
    this.time += dt;
    this.lastDt = dt;
    for (const w of this.whales) {
      this.updateWhale(w, dt, camTarget);
      // Drawn (and its skeleton skinned, and its shadow cast) only while on screen.
      w.rig.mesh.visible = View.sees(w.x, 0, w.z, w.length * 0.8);
    }
    this.updateDolphins(dt, camTarget);
    for (const r of this.rings) {
      if (r.t >= r.life) {
        r.mesh.visible = false;
        continue;
      }
      r.t += dt;
      if (r.t < 0) continue;
      const f = Math.min(1, r.t / r.life);
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - f) * (1 - f));
      r.mesh.visible = true;
      r.mesh.scale.set(rad, 1, rad);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f) * (1 - f) * r.alpha;
    }
    this.spray.update(dt, 9);
    this.white.update(dt);
    this.churn.update(dt);
    this.fog.update(dt);
    // The blow rises fast, slows and hangs as it drifts; greyer at night.
    this.blowMist.update(dt, 1.5);
    const day = 0.35 + 0.65 * this.water.shared.uDay.value;
    ((this.blowMist.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setRGB(0.95 * day, 0.98 * day, day);
    this.churn.color.setRGB(0.96 * day, 0.985 * day, day);
    this.white.color.setRGB(0.96 * day, 0.985 * day, day);
    this.fog.color.setRGB(0.93 * day, 0.97 * day, day);
  }

  /** Apply a pose (tilt from vertical toward yaw, spin about the body axis) to the whale root. */
  private applyPose(w: Whale, x: number, y: number, z: number): THREE.Quaternion {
    const p = w.pose;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.yaw, 0));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(p.pitch)));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(p.roll)));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    // Never touch the seabed (or a slope rising under the head or tail): lift the whole body if its
    // lowest point would dig in.
    const ax = _ax.set(0, 0, 1).applyQuaternion(q);
    const L = w.length;
    const lowest = y - Math.abs(ax.y) * 0.5 * L - WHALE_GIRTH * L;
    const floor = Math.max(this.bedAt(x, z), this.bedAt(x + ax.x * 0.5 * L, z + ax.z * 0.5 * L), this.bedAt(x - ax.x * 0.5 * L, z - ax.z * 0.5 * L)) + 0.3;
    const dt = this.lastDt;
    // Starts easing up a little before the margin, so a fast nose-down dive is caught smoothly.
    [w.lift, w.liftV] = spring(w.lift, w.liftV, Math.max(0, floor + 0.8 - lowest), dt, 8);
    // The spring may lag into the 0.3 clearance margin, never through it.
    w.lift = Math.max(w.lift, floor - 0.25 - lowest);
    y += w.lift;
    // Out of sight below the surface while cruising. Eased rather than snapped: straight after a
    // dive the tail is still near the surface, and a hard clamp jerked the whole body down.
    // A new rise may begin before the previous dive has settled. Release the
    // remaining offset through the same spring instead of dropping it in one frame.
    const highest = y + Math.abs(ax.y) * 0.5 * L + 0.16 * L;
    const sinkTarget = w.state === 'swim' ? Math.max(0, highest + 0.3) : 0;
    [w.sink, w.sinkV] = spring(w.sink, w.sinkV, sinkTarget, dt, 2.5);
    y -= w.sink;
    w.root.position.set(x, y, z);
    w.root.quaternion.copy(q);
    return q;
  }

  /**
   * Swim animation (see poseWhale): the body wave and fluke strokes, faster the harder it swims;
   * the body curving into turns, head first and the tail following; the flippers (`fin` 0 along
   * the flanks .. 1 flung wide, beating with `flap`, one up and one down as it twists at `twist`
   * degrees a second).
   */
  private animateBody(w: Whale, dt: number, strength: number, arch = 0, fin = 0, flap = 0, twist = 0): void {
    // Shorter calves beat faster. Keep the same phase through every transition.
    const cadence = w.mother ? 1.22 : 1;
    const rhythm = Math.sin(this.time * 0.49 + w.wanderSeed);
    w.swimPhase += dt * (1.18 + strength * 1.15 + 0.23 * rhythm) * cadence;
    w.flapPhase += dt * (0.85 + 0.18 * rhythm) * cadence;
    w.turnLag += (w.turnRate - w.turnLag) * Math.min(1, dt * 1.2);
    const d = _drive;
    d.phase = w.swimPhase;
    d.stroke = strength;
    // Keep steering separate from the stroke. A sustained bank otherwise
    // swings the flukes sideways even when the whale is beating vertically.
    const steering = w.state === 'swim' ? 0.3 : 1;
    d.turn = w.turnRate * steering;
    d.turnLag = w.turnLag * steering;
    d.arch = arch;
    d.fin = fin;
    d.flap = flap;
    d.flapPhase = w.flapPhase + w.wanderSeed;
    d.twist = twist;
    d.rollSide = Math.sign(w.lean);
    d.breachTime = w.state === 'rise' && w.breach ? w.t : undefined;
    poseWhale(w.rig, d);
  }

  /** Remember where the body and the fluke tips are, for how fast water leaves them next frame. */
  private track(w: Whale): void {
    const tr = w.track;
    tr.c.copy(w.root.position);
    tr.ax.set(0, 0, 1).applyQuaternion(w.root.quaternion);
    w.rig.lobeTipL.getWorldPosition(tr.lobeL);
    w.rig.lobeTipR.getWorldPosition(tr.lobeR);
    tr.ok = true;
  }

  /** Signed smallest angle from a to b. */
  private static turnTo(a: number, b: number): number {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * Turn rate that keeps a cruising whale in deep water: if the sea ahead shoals, swing toward
   * whichever side stays deepest (null when the way ahead is clear).
   */
  private shallowsTurn(w: Whale): number | null {
    const cruiseBed = w.mother ? -3.8 : -4.95; // The inner shelf bottoms out at -5.225. Keep the deeper rise checks.
    const yaw = w.pose.yaw, L = Math.max(w.length, 8);
    const depthAt = (a: number) => {
      const dx = Math.sin(yaw + a) * L, dz = Math.cos(yaw + a) * L;
      if (!clearWaterMove(this.world,w.x,w.z,w.x+dx*1.4,w.z+dz*1.4,w.length*.24)) return 0;
      return Math.max(this.bedAt(w.x + dx * 0.8, w.z + dz * 0.8), this.bedAt(w.x + dx * 1.4, w.z + dz * 1.4));
    };
    if (depthAt(0) < cruiseBed) return null;
    let best = 0, bestBed = Infinity;
    for (const a of [-1.1, -0.55, 0.55, 1.1]) {
      const tangent = Math.atan2(w.x, w.z) + (w.mother ?? w).route.dir * Math.PI / 2;
      const b = Math.max(depthAt(a), cruiseBed - 0.35) + Math.abs(a) * 0.1 + Math.abs(Marine.turnTo(yaw + a, tangent)) * 0.12;
      if (b < bestBed) {
        bestBed = b;
        best = a;
      }
    }
    // Nowhere deeper nearby: head out to sea, away from the island.
    if (bestBed >= cruiseBed) best = Marine.turnTo(yaw, Math.atan2(w.x, w.z));
    return Math.sign(best || 1) * 0.55;
  }

  private updateWhale(w: Whale, dt: number, camTarget: THREE.Vector3): void {
    const L = w.length;
    const P = w.pose;
    if (w.state === 'swim') {
      // Steer along the island tangent, weaving between reef edge and open sea.
      // Limit the radial correction so the circuit keeps advancing on either leg.
      const radius = Math.hypot(w.x, w.z);
      const offshore = 0.5 + 0.5 * Math.sin(this.time * 0.044 + w.wanderSeed);
      const lane = this.world.half * (0.78 + 0.35 * offshore);
      const radial = Math.atan2(w.x, w.z);
      // Probe the outer shelf ahead at four Hz. Approach from seaward so an
      // isolated deep lagoon never becomes the next waypoint.
      if (!w.mother && (!w.route.until || this.time >= w.route.until)) {
        const a = radial + w.route.dir * 0.18;
        const sx = Math.sin(a), sz = Math.cos(a);
        let r = this.world.half * 1.45;
        while (r > lane && this.bedAt(sx * r, sz * r) < -5) r -= 3;
        w.route.x = sx * (r + 11);
        w.route.z = sz * (r + 11);
        w.route.until = this.time + 0.25;
      }
      let course = Math.atan2(w.route.x - w.x, w.route.z - w.z);
      const follow = w.mother;
      let homeDistance = 0;
      if (follow) {
        const dx = follow.x - w.x + follow.length * (0.2 * Math.cos(follow.pose.yaw) - 0.55 * Math.sin(follow.pose.yaw));
        const dz = follow.z - w.z - follow.length * (0.2 * Math.sin(follow.pose.yaw) + 0.55 * Math.cos(follow.pose.yaw));
        homeDistance = Math.hypot(dx, dz);
        course = Math.atan2(dx, dz);
      }
      if (w.seek) course = Math.atan2(w.seek.x - w.x, w.seek.z - w.z);
      let want = THREE.MathUtils.clamp(Marine.turnTo(P.yaw, course), -0.65, 0.65);
      const calf = this.whales.find(other => other.mother === w);
      const waitForCalf = calf && Math.hypot(calf.x - w.x, calf.z - w.z) > 10;
      if (waitForCalf && !w.seek) {
        want = THREE.MathUtils.clamp(Marine.turnTo(P.yaw, Math.atan2(calf.x - w.x, calf.z - w.z)), -0.65, 0.65);
      }
      // Never into the shallows (this wins over everything else).
      want = this.shallowsTurn(w) ?? want;
      w.turnRate += (want - w.turnRate) * Math.min(1, dt * 1.5);
      P.yaw += w.turnRate * dt;
      const sp = MARINE.whaleSpeed * (follow ? THREE.MathUtils.clamp(homeDistance / 4, 0.25, 1.65) : waitForCalf && !w.seek ? 0.15 : 1);
      w.x += Math.sin(P.yaw) * sp * dt;
      w.z += Math.cos(P.yaw) * sp * dt;
      w.heading = P.yaw;
      // A few driving beats followed by a glide. Spread the pectorals
      // during the glide and work the tail harder when turning or pursuing.
      const glide = THREE.MathUtils.smoothstep(Math.sin(this.time * 0.73 + w.wanderSeed + 0.95 * Math.sin(this.time * 0.31 + w.wanderSeed)), -0.25, 0.88);
      const effort = THREE.MathUtils.clamp(Math.abs(w.turnRate) + sp / MARINE.whaleSpeed - 1, 0, 1);
      const coast = glide * (1 - effort);
      // Chest and flukes heave vertically. Fade the beat into a glide and
      // keep depth on the same spring so a breath can take over seamlessly.
      const beat = (1 - 0.8 * coast) * Math.sin(w.swimPhase + 0.45);
      // Dive progressively offshore. Leave room for the fluke stroke above the bed.
      const dive = THREE.MathUtils.smoothstep(radius / this.world.half, 0.8, 1.12);
      const room = -this.bedAt(w.x, w.z) - WHALE_GIRTH * L - 1.3;
      const depth = -Math.min(Math.max(MARINE.swimDepth, room),
        MARINE.swimDepth + dive * (1.05 + 0.36 * Math.sin(this.time * 0.16 + w.wanderSeed)));
      [P.y, w.vy] = spring(P.y, w.vy, depth + L * 0.024 * beat, dt, 2.6);
      const pitch = 90 - THREE.MathUtils.clamp(w.vy * 8, -4.5, 4.5);
      [P.pitch, w.vPitch] = spring(P.pitch, w.vPitch, pitch, dt, 4);
      P.roll += (-w.turnRate * 9 - P.roll) * Math.min(1, dt);
      this.applyPose(w, w.x, P.y, w.z);
      this.animateBody(w, dt, 1.04 + effort * 0.18 - 0.81 * coast, -0.09 * coast, 0.21 * coast, 0.12 + 0.12 * coast);
      // Come up once it's out in open water (or give up if it can't find any in time).
      if (w.seek) {
        if (this.time > w.seek.until) {
          w.seek = null;
          w.wantRise = !!w.requestedJump;
        }
        else if (Math.floor(this.time * 3) !== Math.floor((this.time - dt) * 3) && this.canRise(w)) this.startRise(w);
      } else if (w.wantRise) {
        w.wantRise = false;
        this.rise(w);
      }
      w.nextRise -= dt;
      if (!w.mother && (!calf || (calf.state === 'swim' && Math.hypot(calf.x - w.x, calf.z - w.z) < 6)) && w.state === 'swim' && !w.seek && w.nextRise <= 0) {
        w.nextRise = MARINE.riseEvery[0] + this.rng.next() * (MARINE.riseEvery[1] - MARINE.riseEvery[0]);
        // Prefer coming up where the player is looking.
        const near = Math.hypot(w.x - camTarget.x, w.z - camTarget.z) < 90;
        if ((near || this.rng.chance(0.4)) && this.canRise(w)) this.startRise(w);
      }
      w.nextSpout -= dt;
      if (w.state === 'swim' && !w.seek && w.nextSpout <= 0) {
        if (this.bedAt(w.x, w.z) < -4.2 && (!follow || homeDistance < 8) && (!calf || (!waitForCalf && calf.state === 'swim'))) {
          this.surface(w);
          // Never come right up in the middle of (or just after) a quiet breath.
          w.nextRise = Math.max(w.nextRise, 22);
        } else w.nextSpout = 4;
      }
      if (w.state !== 'swim') {
        this.track(w);
        return;
      }
      w.nextPrint -= dt;
      if (w.nextPrint <= 0) {
        w.nextPrint = 2.6 + this.rng.next() * 2;
        const tx = w.x - Math.sin(P.yaw) * L * 0.4, tz = w.z - Math.cos(P.yaw) * L * 0.4;
        if (P.y > -0.2 * L) this.whaleWash(tx, tz, Math.sin(P.yaw), Math.cos(P.yaw), L, 0.16);
      }
      w.glow.visible = w.patch.visible = false;
      this.track(w);
      return;
    }
    if (w.state === 'surface') {
      this.updateSurfacing(w, dt);
      this.track(w);
      return;
    }
    this.updateRise(w, dt);
    this.track(w);
  }

  /**
   * One moment (`v` 0..1 through it) of a blow from the blowholes at (x, y, z): a bushy column of
   * mist that shoots up and billows out, fine spray through it, heavier drops raining back, all
   * drifting downwind. `size` scales it (1 a quiet breath, more for a big one).
   */
  private blow(x: number, y: number, z: number, v: number, dt: number, size: number): void {
    // Soft puffs of vapour filling out the column, strongest at the start of the breath.
    let n = Math.floor(dt * 90 * size * (1.3 - v) + this.rng.next());
    for (let m = 0; m < n; m++) {
      const up = (1.7 + this.rng.next() * 1.3) * size * (1 - 0.4 * v), sx = (this.rng.next() - 0.5) * 0.6, sz = (this.rng.next() - 0.5) * 0.6;
      this.fog.spawn(x + (this.rng.next() - 0.5) * 0.12, y + this.rng.next() * 0.2, z + (this.rng.next() - 0.5) * 0.12,
        sx + 0.3, up, sz + 0.12, 1.7 + this.rng.next() * 1.4, (0.36 + this.rng.next() * 0.4) * size, (0.75 + this.rng.next() * 0.55) * size, 0.5, 1.3, 3);
    }
    // Fine mist through it, and heavier drops raining back down round it.
    n = Math.floor(dt * 300 * size * (1.3 - v) + this.rng.next());
    for (let m = 0; m < n; m++) {
      const up = (2.0 + this.rng.next() * 1.2) * size * (1 - 0.3 * v), sx = (this.rng.next() - 0.5) * 0.5, sz = (this.rng.next() - 0.5) * 0.5;
      this.blowMist.spawn(x + (this.rng.next() - 0.5) * 0.12, y + this.rng.next() * 0.15, z + (this.rng.next() - 0.5) * 0.12,
        sx + 0.3, up, sz + 0.12, 1.6 + this.rng.next() * 1.1, 0.04 + this.rng.next() * 0.05, 0.3 + this.rng.next() * 0.3);
      if (this.rng.next() < 0.1) this.spray.spawn(x, y + 0.1, z, sx * 1.5, up * 0.6, sz * 1.5, 1.0 + this.rng.next() * 0.5, 0.03 + this.rng.next() * 0.04, 0);
    }
  }

  /**
   * Coming right up for air (see WhaleMotion): it angles up and its head bursts through the
   * surface, heaving up a mound of water that pours off it; it blows; the back rolls up through the
   * surface with water sheeting off it; then it arches into a dive with the flukes lifting clear.
   * The sea moves all round it: a broken wake and bow wave where it meets the water, rings of
   * waves spreading out, and a smooth footprint where it goes down. Adults can also roll clear of the sea and
   * land on their flank along the same path.
   */
  private updateRise(w: Whale, dt: number): void {
    const L = w.length, P = w.pose, T = RISE_T, Ls = L / MARINE.whaleLength;
    w.t += dt;
    const t = w.t;
    const k = w.breach ? sampleBreach(t, w.lean, L) : sampleRise(t, w.lean);
    // Ease out of how it was swimming, and let any turn it was making die away.
    const ease = 1 - THREE.MathUtils.smoothstep(t, 0, 1.6);
    P.y = k.y * L + w.from.y * ease;
    P.pitch = k.pitch + w.from.pitch * ease;
    const lastRoll = P.roll;
    P.roll = k.roll + w.from.roll * ease;
    w.turnRate *= Math.exp(-dt * 1.5);
    P.yaw += w.turnRate * dt;
    w.heading = P.yaw;
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    w.x += fx * (k.h - w.travelled) * L;
    w.z += fz * (k.h - w.travelled) * L;
    w.travelled = k.h;
    const q = this.applyPose(w, w.x, P.y, w.z);
    const twist = w.breach && dt > 0 ? (P.roll - lastRoll) / dt : 0;
    this.animateBody(w, dt, k.stroke, k.arch, k.fin, 0, twist);
    w.root.updateMatrixWorld(true);

    // Where the body is: centre, axis, head and tail heights; how fast the skin moves.
    const cx = w.root.position.x, cy = w.root.position.y, cz = w.root.position.z;
    const axis = _ax.set(0, 0, 1).applyQuaternion(q);
    // Follow the posed nose and tail rather than projecting a rigid centreline.
    const nose = _bh.set(0, 0, 0.14).applyMatrix4(w.rig.head.matrixWorld);
    const headY = nose.y, hx = nose.x, hz = nose.z;
    const tailY = w.rig.fluke.matrixWorld.elements[13];
    const tr = w.track;
    const vc = _v1.set(cx, cy, cz).sub(tr.c).divideScalar(dt);
    const va = _v2.copy(axis).sub(tr.ax).divideScalar(dt);
    if (!tr.ok) vc.set(0, 0, 0), va.set(0, 0, 0);
    const once = (id: string, when: boolean, fn: () => void) => {
      if (when && !w.flags.has(id)) {
        w.flags.add(id);
        fn();
      }
    };
    const out = w.flags.has('break');
    // Across the body (horizontal), and the stretch of back above the water (axis offsets, in lengths).
    const hl = Math.hypot(axis.x, axis.z) || 1;
    const px = -axis.z / hl, pz = axis.x / hl;
    let s0 = Infinity, s1 = -Infinity;
    for (let s = -0.5; s <= 0.5001; s += 0.05) {
      const top = cy + axis.y * s * L + 0.09 * L * Math.sqrt(Math.max(0, 1 - (s / 0.52) ** 2));
      if (top > 0.02) {
        s0 = Math.min(s0, s);
        s1 = Math.max(s1, s);
      }
    }
    const exposed = s1 >= s0;
    const halfW = (s: number) => 0.11 * L * Math.sqrt(Math.max(0.05, 1 - (s / 0.55) ** 2));

    // A pale patch and a glow in the water where the head is about to come up.
    const rising = w.breach ? 0 : !out ? THREE.MathUtils.smoothstep(headY, -0.5 * L, -0.05 * L) * THREE.MathUtils.smoothstep(t, T.breakout - 1.8, T.breakout - 0.9) : THREE.MathUtils.clamp(1 - (t - T.breakout) / 0.8, 0, 1);
    w.glow.visible = w.patch.visible = rising > 0.01;
    if (rising > 0.01) {
      const gx = out ? w.glow.position.x : hx, gz = out ? w.glow.position.z : hz;
      w.glow.position.set(gx, -0.06, gz);
      w.glow.scale.set(L * 0.3, L * 0.9, L * 0.3);
      (w.glow.material as THREE.ShaderMaterial).uniforms.uA.value = rising * 0.3;
      w.patch.position.set(gx, -0.02, gz);
      w.patch.scale.set(L * 0.36, 1, L * 0.62);
      w.patch.rotation.y = P.yaw;
      (w.patch.material as THREE.MeshBasicMaterial).opacity = rising * 0.8;
    }

    // Keep the breach splash directional. Radial disturbances leave a circular wake.
    once('break', headY > -0.02 * L && t > T.breakout - 1, () => {
      this.sfx('splash', hx, hz);
      if (!w.breach) this.water.disturb(hx, hz, 1.1);
      this.burst(hx, hz, 90, w.breach ? 9.2 : 2.4, w.breach ? L * 0.13 : 0.5);
      for (let m = 0; m < 44; m++) {
        const a = this.rng.next() * Math.PI * 2, r = this.rng.next() * 0.14 * L, o = 0.5 + this.rng.next() * 1.4;
        if (w.breach) {
          // Two uneven sheets peel sideways as the head breaks through.
          const side = m % 2 ? 1 : -1;
          const across = side * (0.055 * L + r * 0.68);
          const along = (Math.sin(a) * 0.11 - 0.045) * L;
          this.white.spawn(hx + px * across + fx * along, FOAM_Y, hz + pz * across + fz * along,
            px * side * o * 2.15 - fx * 1.6, 6.2 + this.rng.next() * 4.1,
            pz * side * o * 2.15 - fz * 1.6, 1.8 + this.rng.next() * 0.5,
            (1.18 + this.rng.next() * 0.76) * Ls, 0.66, 0.94, 0.4);
          // Lower, wider whitewater stays at the base as the finer jets separate.
          if (m % 3 !== 0 && View.dist2(hx, 0, hz) < 65 * 65) {
            this.white.spawn(hx + px * across, FOAM_Y, hz + pz * across,
              px * side * o * 1.4 - fx * 2.3, 4.2 + o, pz * side * o * 1.4 - fz * 2.3,
              1.8, 1.95 * Ls, 0.82, 0.86, 0.5);
          }
          continue;
        }
        this.white.spawn(hx + Math.cos(a) * r, 0.05, hz + Math.sin(a) * r, Math.cos(a) * o + fx * 0.8, (1.8 + this.rng.next() * 2.4) * Ls, Math.sin(a) * o + fz * 0.8, 0.9 + this.rng.next() * 0.6, (0.4 + this.rng.next() * 0.55) * Ls, 0.4 * Ls, 0.9, 0.7);
      }
    });

    // Leave broken foam along the wet flanks, with no outline attached to the body.
    // On a steep breach only a narrow band of the exposed body touches water.
    // Keep spray on that band while droplets drain from the entire exposed skin.
    let wetStart = s0, wetEnd = s1;
    if (w.breach && Math.abs(axis.y) > 0.01) {
      const centre = -cy / (axis.y * L);
      const half = 0.09 / Math.abs(axis.y);
      wetStart = Math.max(s0, centre - half);
      wetEnd = Math.min(s1, centre + half);
    }
    if (out && wetEnd >= wetStart) {
      const sm = (wetStart + wetEnd) / 2;
      this.surfaceWake(t, dt, cx + axis.x * sm * L, cz + axis.z * sm * L, fx, fz, halfW(sm), 1);
      // Keep the upwash moving with the shoulders until the ascent slows.
      const surge = w.breach ? THREE.MathUtils.smoothstep(vc.y, 0.5, 4.2) : 0;
      const speed = Math.hypot(vc.x, vc.z);
      let n = Math.floor(dt * (34 + speed * 20 + surge * 42) + this.rng.next());
      for (let m = 0; m < n; m++) {
        // A point on the waterline down one side of the exposed stretch, water pushed out from it.
        const s = wetStart - 0.04 + this.rng.next() * (wetEnd - wetStart + 0.08), side = this.rng.chance(0.5) ? 1 : -1;
        const wx = cx + axis.x * s * L + px * side * halfW(s), wz = cz + axis.z * s * L + pz * side * halfW(s);
        const o = 0.6 + this.rng.next() * 1.6;
        this.white.spawn(wx, FOAM_Y, wz, px * side * o + vc.x * 0.4, 0.4 + this.rng.next() * 1.3 + 6.4 * surge,
          pz * side * o + vc.z * 0.4, 0.7 + this.rng.next() * 0.5 + 0.85 * surge,
          (0.26 + this.rng.next() * 0.34 + 1.06 * surge) * Ls, 0.3 * Ls, 0.8, 1 - 0.55 * surge);
      }
      // Bow wave: foam thrown forward and out at the front of the exposed stretch.
      const bs = wetEnd + 0.03;
      const bx = cx + axis.x * bs * L, bz = cz + axis.z * bs * L;
      n = Math.floor(dt * speed * 16 + this.rng.next());
      for (let m = 0; m < n; m++) {
        const side = this.rng.chance(0.5) ? 1 : -1, o = 0.8 + this.rng.next() * 1.2;
        this.white.spawn(bx + px * side * 0.2, 0.06, bz + pz * side * 0.2, fx * speed * 0.6 + px * side * o, 0.6 + this.rng.next() * 0.8, fz * speed * 0.6 + pz * side * o, 0.7 + this.rng.next() * 0.4, (0.24 + this.rng.next() * 0.3) * Ls, 0.3 * Ls, 0.8, 1);
      }
      // Broken streaks trail the shoulders.
      w.nextPrint -= dt;
      if (w.nextPrint <= 0) {
        w.nextPrint = 0.9;
        this.whaleWash(cx, cz, fx, fz, L, 1);
      }
    }

    if (exposed && out) {
      // Water pouring off the skin: droplets and little clumps, falling off the head and back.
      const n = Math.floor(dt * 90 + this.rng.next());
      for (let m = 0; m < n; m++) {
        const s = s0 + this.rng.next() * (s1 - s0), side = (this.rng.next() - 0.5) * 2;
        const x = cx + axis.x * s * L + px * side * halfW(s) * 0.8, z = cz + axis.z * s * L + pz * side * halfW(s) * 0.8;
        const y = cy + axis.y * s * L + 0.07 * L * (1 - Math.abs(side) * 0.6);
        if (y < 0.08) continue;
        const vx = (vc.x + va.x * s * L) * 0.8 + px * side * 0.8, vy = (vc.y + va.y * s * L) * 0.8, vz = (vc.z + va.z * s * L) * 0.8 + pz * side * 0.8;
        if (this.rng.next() < 0.2) this.white.spawn(x, y, z, vx, vy, vz, 0.5 + this.rng.next() * 0.4, (0.12 + this.rng.next() * 0.16) * Ls, 0.12 * Ls, 0.6, 0.3);
        else this.spray.spawn(x, y, z, vx + (this.rng.next() - 0.5) * 0.4, vy - 0.3, vz + (this.rng.next() - 0.5) * 0.4, 0.45 + this.rng.next() * 0.35, 0.04 + this.rng.next() * 0.06, 0.02);
      }
    }

    once('impact', w.breach && t >= BREACH_IMPACT, () => {
      this.sfx('splash', cx, cz);
      this.impactFan(w, fx, fz, false);
    });
    once('wash', w.breach && t >= BREACH_IMPACT + 0.23, () => {
      this.impactFan(w, fx, fz, true);
    });

    // The blow: a tall, bushy column of mist blasts out of the blowholes, then hangs and drifts.
    if (!w.breach && t >= T.blow && t < T.blow + 0.9) {
      const bh = w.rig.blowhole.getWorldPosition(_bh);
      const by = Math.max(0.1, bh.y);
      once('blow', true, () => {
        this.sfx('blow', bh.x, bh.z);
        this.water.disturb(bh.x, bh.z, 0.35);
        this.burst(bh.x, bh.z, 30, 1.8, 0.25);
      });
      this.blow(bh.x, by, bh.z, (t - T.blow) / 0.9, dt, 1.25 * Ls);
    }

    // The back rolls under: the last of the water slides off and the sea closes over it.
    once('backunder', !w.breach && out && t > T.blow + 1 && !exposed, () => {
      const bx = cx + axis.x * 0.1 * L, bz = cz + axis.z * 0.1 * L;
      this.water.disturb(bx, bz, 0.7);
      this.skirt(bx, bz, L * 0.12, 1.4 * Ls, 22, P.yaw, 1.8, Ls * 0.8);
    });
    // The flukes lift clear, streaming water, then slip in leaving a smooth "footprint".
    if (w.flags.has('break')) this.flukeStream(w, dt);
    const tailBeat = w.breach ? BREACH_IMPACT + 0.12 : T.flukes - 1.2;
    once('flukeup', t > tailBeat && tailY > 0.15, () => {
      const tail = w.rig.fluke.getWorldPosition(_bh);
      for (let m = 0; m < 50; m++) this.spray.spawn(tail.x + (this.rng.next() - 0.5) * L * 0.3, Math.max(0.1, tail.y) + this.rng.next() * 0.4, tail.z + (this.rng.next() - 0.5) * L * 0.3, (this.rng.next() - 0.5) * 0.4, this.rng.next() * 0.5, (this.rng.next() - 0.5) * 0.4, 0.8 + this.rng.next() * 0.6, 0.06 + this.rng.next() * 0.1, 0);
    });
    once('flukedown', w.flags.has('flukeup') && tailY < 0.02, () => {
      const tail = w.rig.fluke.matrixWorld.elements;
      const tx = tail[12], tz = tail[14];
      if (w.breach) {
        // A short tail slap in the existing wash, without a separate foam disc.
        this.burst(tx, tz, 52, 2.6, 0.55);
        return;
      }
      this.sfx('splash', tx, tz);
      this.burst(tx, tz, 70, 2.2, 0.45);
      this.whaleWash(tx, tz, fx, fz, L, 0.75);
    });

    if (t >= T.end) {
      // Cruising on from where it came out of the move.
      w.state = 'swim';
      w.vy = w.vPitch = 0;
      P.roll -= Math.round(P.roll / 360) * 360;
      w.turnRate = 0;
      w.glow.visible = w.patch.visible = false;
      w.nextRise = MARINE.riseEvery[0] + this.rng.next() * (MARINE.riseEvery[1] - MARINE.riseEvery[0]);
      // Breathes quietly again a while later.
      w.nextSpout = 18 + this.rng.next() * 12;
      w.nextPrint = 2 + this.rng.next() * 2;
    }
  }

  /** Water pouring off raised flukes: a curtain from the trailing edge, streaming hardest off the tips. */
  private flukeStream(w: Whale, dt: number): void {
    const tr = w.track;
    if (!tr.ok) return;
    const a = w.rig.lobeTipL.getWorldPosition(_t1), b = w.rig.lobeTipR.getWorldPosition(_t2);
    if (Math.max(a.y, b.y) < 0.1) return;
    const Ls = w.length / MARINE.whaleLength;
    const n = Math.floor(dt * 110 + this.rng.next());
    for (let m = 0; m < n; m++) {
      const u = this.rng.next() < 0.3 ? (this.rng.chance(0.5) ? 0 : 1) : this.rng.next();
      const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u;
      if (y < 0.1) continue;
      const vx = (((a.x - tr.lobeL.x) * (1 - u) + (b.x - tr.lobeR.x) * u) / dt) * 0.8;
      const vy = (((a.y - tr.lobeL.y) * (1 - u) + (b.y - tr.lobeR.y) * u) / dt) * 0.8;
      const vz = (((a.z - tr.lobeL.z) * (1 - u) + (b.z - tr.lobeR.z) * u) / dt) * 0.8;
      if (this.rng.next() < 0.18) this.white.spawn(x, y, z, vx, vy, vz, 0.7 + this.rng.next() * 0.4, (0.16 + this.rng.next() * 0.2) * Ls, 0.15 * Ls, 0.7, 0.3);
      else this.spray.spawn(x, y, z, vx + (this.rng.next() - 0.5) * 0.3, vy, vz + (this.rng.next() - 0.5) * 0.3, 0.6 + this.rng.next() * 0.5, 0.05 + this.rng.next() * 0.08, 0.02);
    }
  }

  /** Detached foam streaks slide aft and separate as they fade. */
  private whaleWash(x: number, z: number, fx: number, fz: number, L: number, strength: number): void {
    if (!View.sees(x, FOAM_Y, z, L)) return;
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      const phase = i * 2.4 + this.time;
      const aft = L * (i * 0.032 + 0.05 * Math.sin(phase));
      const offset = L * side * (0.105 + 0.018 * Math.cos(phase));
      const spread = side * (0.38 + 0.19 * Math.sin(phase));
      this.churn.spawn(x + fz * offset - fx * aft, FOAM_Y, z - fx * offset - fz * aft,
        fz * spread - fx * 0.3, 0, -fx * spread - fz * 0.3,
        1.9 + 0.5 * Math.cos(phase), L * 0.035, 0.26, 0.38 * strength, 0.25);
    }
  }

  /** Leave paired flecks at the waterline, drifting out behind the moving
   * animal. Rate is time-based and capped at one pair per frame. */
  private surfaceWake(t: number, dt: number, x: number, z: number, fx: number, fz: number, width: number, strength: number): void {
    if (Math.floor(t * 8) === Math.floor((t - dt) * 8) || !View.sees(x, FOAM_Y, z, 4)) return;
    const size = Math.min(0.56, 0.11 + width * 0.37);
    for (let side = -1; side <= 1; side += 2) {
      const offset = side * width * (1 + 0.09 * Math.sin(11 * t + side));
      this.churn.spawn(x + fz * offset, FOAM_Y, z - fx * offset,
        fz * side * size, 0, -fx * side * size, 1.15 + size, size, 0.18, 0.58 * strength, 0.5);
    }
  }

  /** Small contacts reuse the spray pool without consuming the wildlife RNG. */
  contactSpray(x: number, z: number, count: number): void {
    if (!View.sees(x, SEA_SURFACE, z, 2)) return;
    for (let k = 0; k < count; k++) {
      const angle = x + z + 2.39996 * k;
      const out = 0.34 + (k % 4) * 0.17;
      this.spray.spawn(x, SEA_SURFACE + 0.012, z, Math.cos(angle) * out,
        0.85 + (k % 5) * 0.19, Math.sin(angle) * out, 0.44, 0.055 + (k % 3) * 0.018);
    }
  }

  /** A splash of droplets (whales surfacing, birds diving, a lunging alligator). */
  splash(x: number, z: number, n: number, speed: number, radius: number, y = 0.05): void {
    this.burst(x, z, n, speed, radius, y);
  }

  private burst(x: number, z: number, n: number, speed: number, radius: number, y = 0.05): void {
    for (let k = 0; k < n; k++) {
      const a = this.rng.next() * Math.PI * 2, r = this.rng.next() * radius;
      const up = speed * (0.5 + this.rng.next() * 0.8);
      const out = speed * 0.35 * (0.3 + this.rng.next());
      // Mostly fine droplets, with the odd bigger clump of water.
      const big = this.rng.next() < 0.05;
      this.spray.spawn(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * out, up, Math.sin(a) * out, 0.8 + this.rng.next() * 0.9, big ? 0.14 + this.rng.next() * 0.12 : 0.04 + this.rng.next() * 0.08, big ? 0.12 : 0.03);
    }
  }

  // ---------------- Dolphins ----------------

  /** Borrow an existing pod for a short, safe swim alongside a moving canoe. */
  escortCanoe(boat:()=>{x:number;z:number;heading:number;speed:number}|null,clear:(x:number,z:number)=>boolean):{subject:string;valid:()=>boolean;finish:()=>void}|null{
    const b=boat();if(!b||b.speed<.5)return null;
    for(const pod of this.pods){
      if(pod.escort||Math.hypot(pod.x-b.x,pod.z-b.z)>35)continue;
      for(const side of [-1,1]){
        const x=b.x+Math.cos(b.heading)*side*5.5-Math.sin(b.heading)*2.5;
        const z=b.z-Math.sin(b.heading)*side*5.5-Math.cos(b.heading)*2.5;
        const safe=(x:number,z:number)=>clear(x,z)&&this.pods.every(other=>other===pod||Math.hypot(other.x-x,other.z-z)>8)&&this.whales.every(w=>Math.hypot(w.x-x,w.z-z)>w.length*.6+4);
        if(!safe(x,z)||!marinePathClear(this.world,pod.x,pod.z,x,z,3.5))continue;
        const escort={boat,clear:safe,side};pod.escort=escort;
        const finish=()=>{if(pod.escort===escort){pod.escort=undefined;pod.cx=pod.x-Math.cos(pod.a)*pod.r;pod.cz=pod.z-Math.sin(pod.a)*pod.r;}};
        return {subject:`dolphin-${pod.ids[0]}`,valid:()=>pod.escort===escort&&!!boat(),finish};
      }
    }return null;
  }

  /** An existing surfacing move, with the entire run checked before borrowing the whale. */
  offshoreRise(room:(x:number,z:number,radius:number)=>boolean=()=>true):{subject:string;valid:()=>boolean;finish:()=>void}|null{
    const clear = (w:Whale) => {
      const fx=Math.sin(w.pose.yaw),fz=Math.cos(w.pose.yaw),L=w.length;
      return room(w.x,w.z,L*.8)&&room(w.x+fx*L*RISE_REACH,w.z+fz*L*RISE_REACH,L*.8)&&this.canRise(w)&&marinePathClear(this.world,w.x-fx*L*.6,w.z-fz*L*.6,w.x+fx*L*(RISE_REACH+.8),w.z+fz*L*(RISE_REACH+.8),L*.3);
    };
    const index=this.whales.findIndex(w=>!w.mother&&w.state==='swim'&&!w.seek&&Math.hypot(w.x,w.z)<this.world.half*1.35&&clear(w)&&!this.whales.some(c=>c.mother===w&&(c.state!=='swim'||Math.hypot(c.x-w.x,c.z-w.z)>6)));
    if(index<0)return null;const w=this.whales[index];this.rise(w);
    let version=this.world.version,unsafe=false;
    return {subject:`whale-${index}`,valid:()=>{
      if(this.world.version!==version){version=this.world.version;unsafe=!clear(w);}
      unsafe ||= !room(w.x,w.z,w.length*.8);
      return !unsafe&&this.whales.includes(w)&&w.state!=='swim';
    },finish:()=>{
      if(unsafe){w.state='swim';w.nextRise=Math.max(w.nextRise,22);w.glow.visible=w.patch.visible=false;}
    }};
  }

  private updateDolphins(dt: number, camTarget?: THREE.Vector3): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const pod of this.pods) {
      pod.jumpAge=(pod.jumpAge??1000)+dt;pod.leapIn=(pod.leapIn??60)-dt;
      if(pod.leapIn<=0){pod.phase=0;pod.jumpAge=0;pod.leapIn=this.rng.range(45,90);}
      if(pod.escort){
        const b=pod.escort.boat();
        if(b&&b.speed>=.5){
          const tx=b.x+Math.cos(b.heading)*pod.escort.side*5.5-Math.sin(b.heading)*2.5;
          const tz=b.z-Math.sin(b.heading)*pod.escort.side*5.5-Math.cos(b.heading)*2.5;
          const d=Math.hypot(tx-pod.x,tz-pod.z),step=Math.min(d,Math.max(pod.speed,b.speed*1.15)*dt);
          const nx=pod.x+(tx-pod.x)/Math.max(d,.001)*step,nz=pod.z+(tz-pod.z)/Math.max(d,.001)*step;
          if(pod.escort.clear(nx,nz)&&marinePathClear(this.world,pod.x,pod.z,nx,nz,3.5)){
            const yaw=Math.atan2(nx-pod.x,nz-pod.z);pod.x=nx;pod.z=nz;pod.a=pod.dir>0?-yaw:Math.PI-yaw;continue;
          }
        }
        pod.escort=undefined;pod.cx=pod.x-Math.cos(pod.a)*pod.r;pod.cz=pod.z-Math.sin(pod.a)*pod.r;
      }
      pod.a += (dt * pod.speed * pod.dir) / pod.r;
      const nx = pod.cx + Math.cos(pod.a) * pod.r, nz = pod.cz + Math.sin(pod.a) * pod.r;
      pod.x = nx;
      pod.z = nz;
      // Shallows ahead (e.g. the land was raised): drift the whole loop further out to sea.
      if (!this.deepEnough(nx, nz, -2.2)) {
        const d = Math.hypot(pod.cx, pod.cz) || 1;
        pod.cx += (pod.cx / d) * dt * 4;
        pod.cz += (pod.cz / d) * dt * 4;
      }
    }
    const L = MARINE.dolphinLength;
    const cycle = (2 * Math.PI) / MARINE.leapPeriod;
    for (const pod of this.pods) pod.phase += dt * cycle;
    const bend = this.dolphinBend.array as Float32Array;
    const turnedPods = new Set<Pod>();
    this.dolphins.forEach((d, i) => {
      const pod = this.pods[d.pod];
      // Travel direction is the tangent of the pod's loop; the pod swims in a loose echelon.
      const yaw = Math.atan2(-Math.sin(pod.a) * pod.dir, Math.cos(pod.a) * pod.dir);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const tx = pod.x + fz * d.offX - fx * d.offZ, tz = pod.z - fx * d.offX - fz * d.offZ;
      const nx = dt < 0.001 ? tx : d.x + (tx - d.x) * Math.min(1, dt * 1.5);
      const nz = dt < 0.001 ? tz : d.z + (tz - d.z) * Math.min(1, dt * 1.5);
      if (marinePathClear(this.world, dt < 0.001 ? nx : d.x, dt < 0.001 ? nz : d.z, nx, nz)) {
        d.x = nx; d.z = nz;
      } else {
        // Turn the pod away rather than allowing even one dolphin to clip a rock.
        if (!turnedPods.has(pod)) { pod.dir *= -1; turnedPods.add(pod); }
        const away = Math.hypot(pod.cx, pod.cz) || 1;
        pod.cx += pod.cx / away * dt * 4;
        pod.cz += pod.cz / away * dt * 4;
      }
      // Porpoising together: the pod's rhythm, each dolphin a little behind the one ahead.
      const ph = (((pod.phase - d.lag * Math.PI * 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const jumping=pod.jumpAge>=d.lag*MARINE.leapPeriod&&pod.jumpAge<d.lag*MARINE.leapPeriod+MARINE.leapPeriod;
      const up = jumping && ph < Math.PI;
      const u = ph / Math.PI;
      const big = d.spin ? 1.45 : 1;
      const y=jumping?(up?Math.sin(u*Math.PI)*MARINE.leapHeight*d.leapH*big:-Math.sin((u-1)*Math.PI)*.65):-.45+Math.sin(d.stroke*.3+d.phase)*.08;
      d.y+=(y-d.y)*Math.min(1,dt*8);
      d.pitch=jumping?Math.cos(ph)*.75:Math.sin(d.stroke*.3+d.phase)*.05;
      // Splashes (rings and sound only near the camera: the droplets are cheap, rings are draw calls).
      const near = !camTarget || Math.abs(d.x - camTarget.x) + Math.abs(d.z - camTarget.z) < 110;
      // Follow the smoothed body across the surface on both sides of a leap.
      if (near && jumping && Math.abs(d.y - SEA_SURFACE) < 0.19 * L) {
        this.surfaceWake(pod.jumpAge, dt, d.x, d.z, fx, fz, L * 0.12, 0.9);
      }
      if (up && !d.wasUp) {
        d.spin = this.rng.chance(0.1);
        // Leaving the water: a small burst thrown forward off the head, and a faint ring.
        this.dolphinSplash(d.x, d.z, fx, fz, 16, 1.9, 0.2);
        if (near) {
          this.water.disturb(d.x, d.z, 0.38);
          this.ring(d.x, d.z, 0.15, 1.2, 2.1, 0, 0.48);
          this.dolphinChurn(d.x, d.z, fx, fz, false);
        }
      }
      if (!up && d.wasUp) {
        // Re-entry: a bigger splash, a tight ring of white water, then a spreading ripple.
        const ex = d.x + fx * 0.6, ez = d.z + fz * 0.6;
        this.dolphinSplash(ex, ez, fx, fz, d.spin ? 30 : 24, d.spin ? 2.9 : 2.3, 0.26);
        if (near) {
          this.water.disturb(ex, ez, 0.65);
          this.ring(ex, ez, 0.15, 1.1, 1.8, 0, 0.8);
          this.ring(ex, ez, 0.3, 2.0, 3.0, 0.15, 0.5);
          this.dolphinChurn(ex, ez, fx, fz, true);
          if (d.spin || this.rng.chance(0.06)) this.sfx('splash', ex, ez);
        }
      }
      d.wasUp = up;
      d.roll = up && d.spin ? u * Math.PI * 2 : Math.sin(pod.phase * 0.3 + d.lag * 9) * 0.15;
      d.yaw = yaw;
      // Strong tail strokes under water, a gentle flex and an arched back in the air.
      d.stroke += dt * (up ? 4 : 13);
      bend[i * 3] = d.stroke;
      bend[i * 3 + 1] = up ? 0.018 : 0.075;
      bend[i * 3 + 2] = up ? Math.sin(u * Math.PI) * 0.05 : 0;
      e.set(-d.pitch, yaw, d.roll, 'YXZ');
      q.setFromEuler(e);
      p.set(d.x, d.y, d.z);
      if (this.dolphinModel) {
        // The artist's dolphin: Swim fast under water, its beat matched to the pod's speed; a slow
        // Swim (just a flex of the tail) through the leap. Paused and hidden when off screen or far.
        const shown = View.sees(d.x, d.y, d.z, L) && View.dist2(d.x, d.y, d.z) < DOLPHIN_RIG_FAR2;
        let rig = this.dolphinRigs[i];
        if (!shown) {
          if (rig) rig.root.visible = false;
          return;
        }
        rig ??= this.dolphinRigs[i] = this.dolphinRig(this.dolphinModel, L);
        rig.root.visible = true;
        rig.root.position.copy(p);
        rig.root.quaternion.copy(q);
        if (up) rig.play('Swim', 0.25, 0.4);
        else rig.play('Swim fast', 0.25, THREE.MathUtils.clamp(pod.speed / MARINE.dolphinSpeed, 0.7, 1.6));
        rig.update(dt);
        return;
      }
      s.setScalar(L);
      this.dolphinMesh.setMatrixAt(i, m.compose(p, q, s));
    });
    this.dolphinBend.needsUpdate = true;
    // Only as many instances as there are dolphins (spare slots would sit frozen at the map centre);
    // none once the rigs have taken over.
    this.dolphinMesh.count = this.dolphinModel ? 0 : this.dolphins.length;
    this.dolphinMesh.instanceMatrix.needsUpdate = true;
  }

  /** A dolphin rig `L` long, centred on its middle like the instanced dolphin, with the depth tint. */
  private dolphinRig(model: CreatureAsset, L: number): CreatureRig {
    const rig = new CreatureRig(model, L, { material: underwaterTint });
    const k = L / model.length, b = model.box;
    rig.body.position.set(-(b.min.x + b.max.x) / 2 * k, -(b.min.y + b.max.y) / 2 * k, -(b.min.z + b.max.z) / 2 * k);
    this.group.add(rig.root);
    return rig;
  }

  /** Broken foam stays on the surface after the dolphin has disappeared below it. */
  private dolphinChurn(x: number, z: number, fx: number, fz: number, landing: boolean): void {
    for (let k = 0; k < (landing ? 14 : 8); k++) {
      const a = this.rng.next() * Math.PI * 2, r = this.rng.range(0.12, 0.45);
      const dx = Math.cos(a), dz = Math.sin(a);
      this.churn.spawn(x + dx * r - fx * k * 0.035, FOAM_Y, z + dz * r - fz * k * 0.035,
        dx * 0.2, 0, dz * 0.2, landing ? 2.8 : 1.8, this.rng.range(0.18, 0.3), 0.13, 0.65, 0);
    }
  }

  /** A dolphin-sized splash: the shared droplet burst plus a few drops carried along the direction of travel. */
  private dolphinSplash(x: number, z: number, fx: number, fz: number, n: number, speed: number, radius: number): void {
    this.burst(x, z, n, speed, radius);
    for (let k = 0; k < 5; k++) {
      const a = this.rng.next() * Math.PI * 2;
      this.white.spawn(x, 0.08, z, Math.cos(a) * 0.6, speed * 0.55, Math.sin(a) * 0.6, 0.5, 0.15, 0.04, 0.6, 0.65);
    }
    for (let k = 0; k < n >> 2; k++) {
      const f = 0.6 + this.rng.next() * 0.9;
      this.spray.spawn(x + (this.rng.next() - 0.5) * 0.2, 0.06, z + (this.rng.next() - 0.5) * 0.2, fx * f + (this.rng.next() - 0.5) * 0.4, speed * (0.4 + this.rng.next() * 0.4), fz * f + (this.rng.next() - 0.5) * 0.4, 0.6 + this.rng.next() * 0.3, 0.08 + this.rng.next() * 0.06);
    }
  }

  /** Positions for the minimap. */
  positions(): { x: number; z: number }[] {
    return this.whales.map((w) => ({ x: w.x, z: w.z }));
  }
}

/**
 * One step of a critically damped spring from `x` (moving at `v`) toward `target`: it starts from
 * its current speed and settles without overshoot. Returns the new position and speed.
 */
function spring(x: number, v: number, target: number, dt: number, omega: number): [number, number] {
  const d = x - target, e = Math.exp(-omega * dt), k = (v + omega * d) * dt;
  return [target + (d + k) * e, (v - omega * k) * e];
}
