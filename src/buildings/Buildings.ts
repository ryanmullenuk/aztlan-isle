import { DetailBlend, DETAIL_SECONDS } from '../render/DetailBlend';
import { View } from '../render/View';
import { TRADE_WIND } from '../render/wind';
import { busyEntrance, withBuildingGround } from './BuildingGround';
import { buildingOperational, buildingSafe } from './BuildingCondition';
import { Demolition, rubbleSample } from './Demolition';
import { warmWith } from '../render/WarmUp';
import { SHADOW_LAYER } from '../render/ShadowLayer';
import { villageFire, fireEmbers } from './VillageFire';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { processMedicine } from './Herbalist';
import { seasonFloor } from './SafetyUpgrades';
import { needsStonemason, masonryCost, STONEMASON, BOAT_WORKSHOP, DECREES, PALACE_RULES, type DecreeKey } from '../config';
import { TIME, BUILDINGS, BUILD_RISE, BUILD_SITES, BuildingDef, BuildingKey, ECONOMY, FARM, HOMES, JETTY, TEMPLE, FARM_TYPES, isFarm, isDecor, isPhased, isWonder } from '../config';
import { Economy, Cost } from '../economy/Economy';
import { BeliefBubbles } from '../economy/BeliefBubbles';
import { finerFaces } from './handmade';
import { buildingMaterial, canopyMaterial, fireMaterial, flameMaterial, FX, patchStylised } from '../render/materials';
import { Terrain } from '../terrain/Terrain';
import { Vegetation } from '../vegetation/Vegetation';
import { World } from '../world/World';
import { RNG } from '../world/rng';
import * as models from './models';
import { upgradeLooks } from './looks';
import { hasUpgradePath, nextUpgrade, upgrades, upgradeSum } from './Upgrades';
import { growthFactor } from './foodUpgrades';
import { lightRange, upgraded } from './UpgradeEffects';

/** Flame size per building; fires are visible only from dusk until dawn. */
/** Triangles smaller than this (m²) are left out of a building's far-away model. */
const LOD_MIN_AREA = 0.002;
/** The deepest sea bed a Fisherman's Hut's stilts can reach. */
const FISH_HUT_DEPTH = -1.3;
/** Monuments built phase by phase (their model records where each phase's geometry ends). */
const phased = (b: Building): boolean => !!b.finishedHi?.userData.constructionPhases;

const FLAME_SCALE: Partial<Record<BuildingKey, number>> = { campfire: 0.85, bonfire: 1, firepit: 0.9, torch: 1.25, greathall: 3.0, watchtower: 1.1, greattemple: 1.5, palace: 1.2 };
/** A brazier's wide bowl burns bigger than a torch. */
const flameScale = (b: Building): number => (FLAME_SCALE[b.key] ?? 1) * (b.key === 'torch' && b.tier > 1 ? 1.3 : 1);
import { Particles } from '../render/Particles';
import { GeoBuilder } from '../render/GeoBuilder';
import { FireLights, FireSpot } from './FireLights';
import { BATCHED_LAYER, BuildingShadows, batchingWorks } from './BuildingShadows';
import { WATER_UNIFORMS, leanWater, waterGeometry, waterMaterial, type BuildingWater } from './water';
import { VillageSmoke, hearthStrength, type SmokeSpot } from './VillageSmoke';
import { finishWalls } from './Patina';
import { homeProps, type Cloth } from './HomeProps';
import { Doors, Washing } from './Doors';
import { wearInPlace, wearLean, wearLevel, withWearMarks } from './Wear';

/**
 * Round and square-plinthed pieces that can face any way: the model turns freely within its plot
 * (the footprint, door and walkway keep to the nearest quarter turn).
 */
const FREE_TURN = new Set<BuildingKey>(['well', 'bonfire', 'firepit', 'torch', 'bannersun', 'bannereagle', 'bannerteal', 'pennants', 'featherbanner', 'olmechead', 'sunstone']);
export const turnsFreely = (key: BuildingKey): boolean => FREE_TURN.has(key);

/** Door direction per rotation (door faces +z at rot 0). */
export const ROT_DIR: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** The cell just outside the middle of a footprint's front edge: where you step in through the door. */
export function doorStep(cx: number, cz: number, w: number, d: number, rot: number): [number, number] {
  const [fx, fz] = ROT_DIR[rot];
  return [fx ? (fx > 0 ? cx + w : cx - 1) : cx + (w >> 1), fz ? (fz > 0 ? cz + d : cz - 1) : cz + (d >> 1)];
}

export interface Torch {
  pos: THREE.Vector3;
  flame: THREE.Mesh;
  phase: number;
}

/** Seconds a newly placed foundation takes to drop the last little way and settle. */
export const DROP_SECONDS = 0.32;
/** Seconds the scaffold takes to sink into the ground once a building is finished. */
export const SCAFFOLD_SINK = 2.5;
/** Ease in and out (0..1). */
const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

export class Building {
  id: number;
  key: BuildingKey;
  def: BuildingDef;
  cx: number;
  cz: number;
  /** Footprint in world cells after rotation. */
  w: number;
  d: number;
  rot: number;
  layer: number;
  /** A free turn on top of the quarter turns (radians, within ±45°), for pieces that turn freely. */
  yaw = 0;
  x: number;
  z: number;
  y: number;
  complete = false;
  integrity = 1;
  fire = 0;
  ruined = false;
  repairing = false;
  repairProgress = 0;
  /** One alert for each continuous fire, retained across reloads. */
  fireAlerted = false;
  /** Construction (or upgrade) progress 0..1. */
  progress = 0;
  tier = 1;
  upgrading = false;
  builders = new Set<number>();
  workers = new Set<number>();
  /** Belief gathered in the bubble over this building, waiting to be collected (see BeliefBubbles). */
  belief = 0;
  /** How tall the finished model stands (its bubble floats above it). */
  modelHeight = 1;
  residents: number[] = [];
  group = new THREE.Group();
  foundation!: THREE.Mesh;
  scaffold!: THREE.Mesh;
  /** Seconds left of the scaffold sinking into the ground once the work is done (0 = not sinking). */
  scaffoldSink = 0;
  /** The work just finished: a new building or an upgrade (and from which tier), for its announcement. */
  lastWork: { upgrade: boolean; fromTier: number } = { upgrade: false, fromTier: 0 };
  /** A house that replaced a hut (its announcement counts only the extra room). */
  fromHut = false;
  finished!: THREE.Mesh;
  torches: Torch[] = [];
  /** Door / access point in world space (where islanders walk to). */
  door = { x: 0, z: 0 };
  // Farm
  growth = 0;
  stock = 0;
  /** Paid monument phases; undefined means a legacy site paid its full cost up front. */
  monumentPaid?: number;
  /** Tlatoani's Palace: the decree in force (the first one until the player picks another). */
  decree?: DecreeKey;
  /** The palace's second throne: another decree in force beside the first. */
  decree2?: DecreeKey;
  /** Goods displayed for exchange; included in the village stockpile, not extra resources. */
  marketStock: Partial<Record<import('../config').ResourceKey, number>> = {};
  tendTimer = 0;
  blessTimer = 0;
  /** Bountiful Harvest: the next harvest yields this share more again (0 = none). */
  bounty = 0;
  crops: THREE.Mesh | null = null;
  /** The finished model at full detail (the mesh shows a simpler copy when far away). */
  finishedHi: THREE.BufferGeometry | null = null;
  /** Lamplight in its windows and doorways at night, and how deep into dusk it comes on (0..1). */
  glow?: THREE.Mesh;
  glowAt?: number;
  /** Its moving water (pools and fountains: see water.ts), and how many of its indices are pools (all that is drawn far away). */
  water?: THREE.Mesh;
  waterPools = 0;
  /** Its fountains (model-local middle of their jets, and how many jets), for their sound. */
  fountain?: { x: number; y: number; z: number; n: number };
  /** Its doors (open by day, shut at night: see Doors) and how far each stands open just now. */
  doors?: models.Door[];
  doorOpen?: number[];
  /** Washing on its line (see Washing). */
  cloths?: Cloth[];
  /** How worn its model was last drawn (0 sound, 1 damaged, 2 badly damaged: see Wear). */
  wear = 0;
  // Cosmetic only. Saturate after six days, independent of damage and repairs.
  exposure = 0;
  patina = 0;
  tracked = false;
  /** Seconds left of the drop as a new foundation is set down (see BuildingSystem.updateDrops). */
  drop = 0;
  /** The look its houses were built in (the district style when it was built or last upgraded). */
  style?: string;
  /** Far from the camera: drawn with the simpler model and crops. */
  lodFar = false;
  // Stores
  fills: THREE.Mesh[] = [];
  // Jetty
  dockX = 0;
  dockZ = 0;
  boatBuild = 0;
  boatSail = false;
  boatsWanted = 0;
  boats: number[] = [];
  /** Trade boats moored at a Trade Dock. */
  tradeBoats = 0;
  // Kennel: a litter on the way (seconds), rest before the next, and how its dogs behave.
  breedT = 0;
  breedCool = 0;
  dogRole: 'roam' | 'guard' = 'roam';
  // War room: queued trainees
  training: { id: number; t: number; type: 'jaguar' | 'eagle' }[] = [];
  // Great Hall: the bell (swings while ringing, seconds left).
  bell: THREE.Object3D | null = null;
  ring = 0;
  // Butcher
  penX = 0;
  penZ = 0;
  meatStock = 0;

  constructor(id: number, key: BuildingKey, cx: number, cz: number, rot: number, layer: number, world: World) {
    this.id = id;
    this.key = key;
    this.def = BUILDINGS[key];
    this.cx = cx;
    this.cz = cz;
    this.rot = rot;
    const [sw, sd] = this.def.size;
    this.w = rot % 2 ? sd : sw;
    this.d = rot % 2 ? sw : sd;
    this.layer = layer;
    this.x = cx + this.w / 2 - world.half;
    this.z = cz + this.d / 2 - world.half;
    this.y = world.layerY(layer);
    const [dx, dz] = ROT_DIR[rot];
    const depth = sd / 2 + 0.55;
    this.door = { x: this.x + dx * depth, z: this.z + dz * depth };
  }

  get dir(): [number, number] {
    return ROT_DIR[this.rot];
  }

  /** The model's facing: its quarter turns plus any free turn. */
  get angle(): number {
    return (this.rot * Math.PI) / 2 + this.yaw;
  }

  /** Model-local (x, z) to world (x, z), matching the group's rotation. */
  local(lx: number, lz: number): [number, number] {
    const t = this.angle;
    const c = Math.cos(t), s = Math.sin(t);
    return [this.x + lx * c + lz * s, this.z - lx * s + lz * c];
  }

  /** World (x, z) to model-local (x, z): the inverse of local(). */
  toLocal(wx: number, wz: number): [number, number] {
    const t = this.angle;
    const c = Math.cos(t), s = Math.sin(t);
    const dx = wx - this.x, dz = wz - this.z;
    return [dx * c - dz * s, dx * s + dz * c];
  }

  /** Builders still wanted on the construction site. */
  get needsBuilders(): number {
    if (this.fire > 0 || (this.ruined && !this.repairing) || (this.integrity < 1 && !this.repairing)) return 0;
    if (this.complete && !this.upgrading && !this.repairing) return 0;
    return Math.max(0, this.def.builders - this.builders.size);
  }

  get housing(): number {
    if (!buildingSafe(this)) return 0;
    if (this.key === 'home') return HOMES.housing[Math.min(HOMES.housing.length, this.tier) - 1];
    return (this.def.housing ?? 0) + upgradeSum(this, 'housing');
  }

  /** Jobs once complete, upgrades included. */
  get jobs(): number {
    return this.def.workers + upgradeSum(this, 'workers');
  }

  /** House level shown to the player (hut = 1, home tiers = 2–5). */
  get houseLevel(): number {
    return this.key === 'hut' ? 1 : this.key === 'home' ? this.tier + 1 : 0;
  }

  get label(): string {
    if (hasUpgradePath(this.key) && this.tier > 1) return `${this.def.name} (level ${this.tier})`;
    if (this.key === 'temple') return this.tier === 3 ? 'Great Pyramid' : `Temple (tier ${this.tier})`;
    if (this.key === 'home') return `Home (level ${this.tier + 1})`;
    if (this.key === 'hut') return 'Hut (level 1)';
    return this.def.name;
  }
}

/**
 * Placement rules, ghost previews, staged construction visuals (foundation → scaffolding → finished),
 * temple tiers, farm growth, storage fill visuals and night-time torches.
 */
/** Simpler copies of models and crops for buildings far from the camera. */
const CASTER = new THREE.MeshBasicMaterial();
const LO_GEOS = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** Far-away crops are shared between farms like their full crops. */
const CROP_LOS = new Set<THREE.BufferGeometry>();

/**
 * A building model for far away: the same vertices without its smallest triangles (pots, trim,
 * pegs and other details too small to see from there), so it costs no extra memory.
 */
export function modelLo(hi: THREE.BufferGeometry): THREE.BufferGeometry {
  let lo = LO_GEOS.get(hi);
  if (lo) return lo;
  // A model whose faces were split finer (handmade.ts) is judged on its faces as built: split
  // faces are all small, and dropping them would leave nothing of the building.
  const whole = hi.userData.whole as THREE.BufferGeometry | undefined;
  if (whole) {
    lo = modelLo(whole);
    LO_GEOS.set(hi, lo);
    return lo;
  }
  const P = hi.getAttribute('position');
  const I = hi.index;
  const n = I ? I.count / 3 : P.count / 3;
  const keep: number[] = [];
  const a = new THREE.Vector3(), b2 = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    const i0 = I ? I.getX(t * 3) : t * 3, i1 = I ? I.getX(t * 3 + 1) : t * 3 + 1, i2 = I ? I.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(P, i0);
    b2.fromBufferAttribute(P, i1).sub(a);
    c.fromBufferAttribute(P, i2).sub(a);
    if (b2.cross(c).length() * 0.5 >= LOD_MIN_AREA) keep.push(i0, i1, i2);
  }
  lo = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(hi.attributes)) lo.setAttribute(name, attr);
  lo.setIndex(keep);
  lo.boundingSphere = hi.boundingSphere;
  lo.boundingBox = hi.boundingBox;
  LO_GEOS.set(hi, lo);
  return lo;
}

/**
 * Crops for far away: the field cut into small squares, each one lump the height and colour of
 * the plants in it (a few hundred triangles instead of thousands of leaves).
 */
export function cropLo(hi: THREE.BufferGeometry): THREE.BufferGeometry {
  let lo = LO_GEOS.get(hi);
  if (lo) return lo;
  // A model whose faces were split finer (handmade.ts) is judged on its faces as built: split
  // faces are all small, and dropping them would leave nothing of the building.
  const whole = hi.userData.whole as THREE.BufferGeometry | undefined;
  if (whole) {
    lo = modelLo(whole);
    LO_GEOS.set(hi, lo);
    return lo;
  }
  const P = hi.getAttribute('position'), C = hi.getAttribute('color'), V = hi.getAttribute('aVeg');
  const cell = 0.32;
  const cells = new Map<string, { x: number; z: number; xx: number; zz: number; top: number; r: number; g: number; b: number; w: number; n: number }>();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    let e = cells.get(k);
    if (!e) cells.set(k, (e = { x: 0, z: 0, xx: 0, zz: 0, top: 0, r: 0, g: 0, b: 0, w: 0, n: 0 }));
    e.x += x; e.z += z; e.xx += x * x; e.zz += z * z; e.top = Math.max(e.top, y); e.n++;
    // Leaves make up most of what is seen from afar: they count for more than cobs and stems.
    const wgt = V && V.getY(i) > 0.5 ? 4 : 1;
    if (C) { e.r += C.getX(i) * wgt; e.g += C.getY(i) * wgt; e.b += C.getZ(i) * wgt; e.w += wgt; }
  }
  const gb = new GeoBuilder();
  const lump = new THREE.IcosahedronGeometry(0.5, 0);
  for (const e of cells.values()) {
    if (e.n < 6 || e.top < 0.03) continue;
    const h = e.top * 0.85;
    const mx = e.x / e.n, mz = e.z / e.n;
    // As wide as the plants in this square actually spread (soil shows between thin rows).
    const sx = Math.min(cell, 2.2 * Math.sqrt(Math.max(0, e.xx / e.n - mx * mx)));
    const sz = Math.min(cell, 2.2 * Math.sqrt(Math.max(0, e.zz / e.n - mz * mz)));
    const w = Math.max(1e-6, e.w);
    // A solid lump catches more sun than thin leaves seen edge-on: a shade darker to match.
    gb.add(lump, { color: new THREE.Color(e.r / w, e.g / w, e.b / w).multiplyScalar(0.72), leaf: 1 }, new THREE.Matrix4().compose(
      new THREE.Vector3(mx, h / 2, mz), new THREE.Quaternion(), new THREE.Vector3(Math.max(0.05, sx), h, Math.max(0.05, sz))));
  }
  lo = gb.build();
  LO_GEOS.set(hi, lo);
  CROP_LOS.add(lo);
  return lo;
}

/** Swap in a building's new finished model (an upgrade), freeing the old one and its simple copy. */
function replaceFinished(b: Building, geo: THREE.BufferGeometry): void {
  const old = b.finishedHi ?? b.finished.geometry;
  const lo = LO_GEOS.get(old);
  old.dispose();
  lo?.dispose();
  LO_GEOS.delete(old);
  b.finishedHi = geo;
  b.finished.geometry = b.lodFar ? modelLo(geo) : geo;
}

/**
 * Firelight in windows and doorways. One shared additive material: each opening is brightest low
 * in the middle, where the hearth inside would be, fading to deep orange at its edges; a soft halo
 * warms the wall round it, and a doorway spills a pool of light onto the ground in front. Each
 * building fades in at its own moment of dusk (aAt) and flickers on its own phase, all on the GPU.
 */
const GLOW_UNIFORMS = { uNight: { value: 0 }, uTime: { value: 0 } };
const GLOW_MAT = new THREE.ShaderMaterial({
  uniforms: GLOW_UNIFORMS,
  defines: { CANDLE_SIZE: '0.2' },
  vertexShader: /* glsl */ `
    attribute vec3 aGlow; // x: dusk threshold, y: flicker phase, z: kind (0 opening, 1 halo, 2 ground pool, 3 candle)
    varying vec2 vUv;
    varying float vOn, vKind, vFlick, vWho;
    uniform float uNight, uTime;
    void main() {
      vUv = uv;
      vKind = aGlow.z;
      // Someone inside crosses a window now and then (each window in its own time): where their
      // shadow is across it, from just off one side to just off the other, or far off when no one is.
      float walk = fract(uTime * 0.021 + aGlow.y * 0.37);
      float dir = step(0.5, fract(aGlow.y * 0.61));
      float across = walk / 0.13;
      vWho = walk < 0.13 ? mix(-0.4, 1.4, mix(across, 1.0 - across, dir)) : -9.0;
      vOn = smoothstep(aGlow.x, aGlow.x + 0.1, uNight);
      float p = aGlow.y;
      vFlick = 0.88 + 0.07 * sin(uTime * 6.3 + p) + 0.05 * sin(uTime * 15.7 + p * 2.3) * sin(uTime * 2.1 + p);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      // A candle: every corner of its quad sits at the flame, spread out here to face the camera.
      if (vKind > 2.5) {
        mv.xy += (uv - 0.5) * CANDLE_SIZE;
        vFlick = 0.85 + 0.1 * sin(uTime * 9.1 + p * 3.0) + 0.05 * sin(uTime * 23.0 + p);
      }
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    varying float vOn, vKind, vFlick, vWho;
    void main() {
      vec2 c = vUv - 0.5;
      vec3 ember = vec3(0.55, 0.13, 0.02), flame = vec3(1.0, 0.56, 0.18);
      vec3 col;
      if (vKind < 0.5) {
        // The opening: hottest low and central, darker at the frame.
        float h = clamp(1.0 - length(c * vec2(1.3, 1.0)) * 1.5 + (0.5 - vUv.y) * 0.35, 0.0, 1.0);
        col = mix(ember, flame, h) * (0.64 + 0.72 * h);
        // A window (not a doorway): the soft shadow of a head and shoulders passing the fire.
        if (vKind > 0.1) {
          float body = 1.0 - smoothstep(0.1, 0.34, abs(vUv.x - vWho) * (1.0 + 1.6 * smoothstep(0.45, 0.8, vUv.y)));
          col *= 1.0 - 0.78 * body * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        }
      } else if (vKind > 2.5) {
        // A candle: a small white-hot flame drawn upward, inside a soft warm halo.
        float r = length(c * vec2(1.0, 0.9));
        float halo = 1.0 - smoothstep(0.0, 0.5, r);
        float core = 1.0 - smoothstep(0.0, 0.09, length((c - vec2(0.0, 0.015)) * vec2(1.6, 0.75)));
        col = mix(ember, flame, halo) * halo * halo * 0.55 + vec3(1.0, 0.82, 0.5) * core * 1.3;
      } else {
        // Halo on the wall, or the pool on the ground: a soft round falloff.
        float f = 1.0 - smoothstep(0.0, 0.5, length(c));
        col = mix(ember, flame, f * 0.6) * f * f * (vKind < 1.5 ? 0.56 : 0.68);
      }
      gl_FragColor = vec4(col * vFlick * vOn, 1.0);
    }`,
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  toneMapped: false,
  fog: false,
});

/** One opening's quad set: the lit opening, a halo round it, and for doorways a pool on the ground. */
function glowParts(g: models.Glow, at: number, phase: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const tag = (geo: THREE.BufferGeometry, kind: number) => {
    const n = geo.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([at, phase, kind], i * 3);
    geo.setAttribute('aGlow', new THREE.BufferAttribute(a, 3));
    parts.push(geo);
  };
  // (A window's kind is 0.25: lit like any opening, and it shows who passes inside.)
  tag(new THREE.BoxGeometry(g.w, g.h, g.d).translate(g.x, g.y, g.z), g.win ? 0.25 : 0);
  // Which way the opening faces: its thin axis, away from the middle of the building.
  const side = g.w < g.d;
  const out = Math.sign(side ? g.x : g.z) || 1;
  const span = side ? g.d : g.w;
  const halo = new THREE.PlaneGeometry(span * 2.6 + 0.12, g.h * 2.2 + 0.1);
  if (side) halo.rotateY(out * Math.PI / 2);
  else if (out < 0) halo.rotateY(Math.PI);
  const off = (side ? g.w : g.d) / 2 + 0.012;
  tag(halo.translate(side ? g.x + out * off : g.x, g.y, side ? g.z : g.z + out * off), 1);
  const foot = g.y - g.h / 2;
  if (foot < 0.25 && g.h > 0.25) {
    // A doorway: firelight falls out across the ground in front.
    const pool = new THREE.PlaneGeometry(span * 3.3 + 0.3, 1.38).rotateX(-Math.PI / 2);
    if (side) pool.rotateY(Math.PI / 2);
    tag(pool.translate(side ? g.x + out * 0.61 : g.x, foot + 0.025, side ? g.z : g.z + out * 0.61), 2);
  }
  return parts;
}

/**
 * Windows and doorways that glow at nightfall: one small mesh per building, riding on its
 * finished model. Each building lights at its own point in the dusk, so the village's windows
 * come on one by one.
 */
/** A candle's glow: one quad whose corners all sit at the flame (the shader turns it to face the camera). */
function candleGlow(p: THREE.Vector3, at: number, phase: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, p.x, p.y, p.z);
  const a = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) a.set([at, phase, 3], i * 3);
  geo.setAttribute('aGlow', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Candles come on together, early in the dusk. */
const CANDLE_AT = 0.12;

function setGlow(b: Building, windows: models.Glow[] | undefined, candles?: THREE.Vector3[]): void {
  if (b.glow) {
    b.glow.removeFromParent();
    b.glow.geometry.dispose();
    b.glow = undefined;
  }
  if ((!windows?.length && !candles?.length) || !b.finished) return;
  const at = 0.12 + (Math.abs(Math.sin(b.id * 91.7 + 13.1)) % 1) * 0.6;
  // (The mesh shows from the earliest of its lights; each part fades in at its own threshold.)
  b.glowAt = candles?.length ? Math.min(at, CANDLE_AT) : at;
  const parts = (windows ?? []).flatMap((g, k) => glowParts(g, at, b.id * 1.7 + k * 0.6));
  candles?.forEach((p, k) => parts.push(candleGlow(p, CANDLE_AT, b.id * 1.3 + k * 2.17)));
  const geo = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  // Candle quads spread out in the shader: make room for them when culling.
  geo.computeBoundingSphere();
  if (candles?.length && geo.boundingSphere) geo.boundingSphere.radius += 0.15;
  b.glow = new THREE.Mesh(geo, GLOW_MAT);
  b.glow.visible = false;
  b.glow.renderOrder = 2;
  b.finished.add(b.glow);
}

/** A building's look with the things that ride on it: its washing as well as its lights and doors. */
type Look = models.BuildingModel & { cloths?: Cloth[] };

/**
 * A building's moving water: one small mesh riding on its finished model (pools first, then the
 * fountains, which are left out far away), drawn with the one shared water material.
 */
function setWater(b: Building, water: BuildingWater | undefined): void {
  if (b.water) {
    b.water.removeFromParent();
    b.water.geometry.dispose();
    b.water = undefined;
  }
  const jets = water?.jets ?? [], n = jets.length;
  b.fountain = n ? { x: jets.reduce((s, j) => s + j.x, 0) / n, y: jets.reduce((s, j) => s + j.y, 0) / n, z: jets.reduce((s, j) => s + j.z, 0) / n, n } : undefined;
  const w = waterGeometry(water);
  if (!w || !b.finished) return;
  b.water = new THREE.Mesh(w.geo, waterMaterial());
  b.water.name = 'Building water';
  b.waterPools = w.pools;
  b.water.visible = false;
  b.water.renderOrder = 1;
  if (b.lodFar) w.geo.setDrawRange(0, w.pools);
  b.finished.add(b.water);
}

/** A building's lit openings, its doors and its washing, from its (new) model. */
function setOpenings(b: Building, model: Look): void {
  setGlow(b, model.windows, model.candles);
  setWater(b, model.water);
  b.doors = model.doors?.length ? model.doors : undefined;
  b.doorOpen = undefined;
  b.cloths = model.cloths?.length ? model.cloths : undefined;
}

/** The seed of a building's own details (what stands round it, where it cracks): from where it stands, so it is the same every session. */
const lookSeed = (b: Building): number => ((b.cx * 7919 + b.cz * 104729) ^ (b.def.size[0] * 97 + b.def.size[1] * 31)) >>> 0;

/** Buildings that never show wear: fields, fires and other things with no walls to crack. */
const NO_WEAR = new Set<BuildingKey>(['torch', 'campfire', 'bonfire', 'firepit', 'well', 'herbalgarden', 'graveyard', 'pyre', 'ancestoraltar', 'ceremony', 'jetty', 'tradedock']);
/** How worn a building should look (see Wear). */
const wearOf = (b: Building): number => (NO_WEAR.has(b.key) || isFarm(b.key) || isDecor(b.key) || isWonder(b.key) ? 0 : wearLevel(b));

/** Where a home's hearth smoke leaves it (model-local), or null for a building with no hearth. */
function hearthOf(b: Building): [number, number, number] | null {
  if (b.key === 'hut') return models.HUT_HEARTH;
  if (b.key === 'home') return models.HOME_HEARTH[Math.min(4, Math.max(1, b.tier))];
  // The fisherman's hut stands on stilts from the sea bed: its ridge is a fixed height above the water.
  if (b.key === 'fishhut') return [0.1, 1.5 - b.y, -0.32];
  return null;
}

/** Seconds of work the current build (or upgrade) takes in all. */
function buildSeconds(b: Building): number {
  if (b.upgrading && hasUpgradePath(b.key)) return nextUpgrade(b)?.time ?? b.def.buildTime;
  return b.upgrading ? (b.key === 'boatworkshop' ? (BOAT_WORKSHOP.upgrades[b.tier-1]?.time ?? b.def.buildTime) : b.key === 'stonemason' ? (STONEMASON.upgrades[b.tier - 1]?.time ?? b.def.buildTime) : b.key === 'home' ? HOMES.upgradeTime[b.tier + 1] : TEMPLE.upgradeTime[b.tier + 1]) : b.def.buildTime;
}

const _fountainP = new THREE.Vector3();

export class BuildingSystem {
  readonly group = new THREE.Group();
  private demolitions: Demolition[] = [];
  list: Building[] = [];
  private nextId = 1;
  private ghost: THREE.Group | null = null;
  private ghostKey: BuildingKey | null = null;
  private ghostRot = -1;
  private ghostMat = new THREE.MeshBasicMaterial({ color: 0x9df08a, transparent: true, opacity: 0.45, depthWrite: false });
  private ghostOutlineGeo: THREE.BufferGeometry | null = null;
  private ghostOutlineMat = new THREE.LineBasicMaterial({ color: 0x9df08a, depthTest: false, transparent: true, opacity: 0.95 });
  private ringGeo = new THREE.RingGeometry(0.5, 0.56, 4, 1).rotateX(-Math.PI / 2);
  /** The ghost's front arrow: a flat chevron pointing out along +z, drawn over the ground. */
  private ghostArrowGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(-0.11, 0); s.lineTo(0.11, 0); s.lineTo(0.11, 0.22); s.lineTo(0.26, 0.22);
    s.lineTo(0, 0.5); s.lineTo(-0.26, 0.22); s.lineTo(-0.11, 0.22); s.closePath();
    return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
  })();
  private ghostArrowMat = new THREE.MeshBasicMaterial({ color: 0xf2c14e, depthTest: false, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
  /** While a held press turns the ghost: its angle, free of the quarter turns (null = follow rot). */
  private ghostSpin: number | null = null;
  /** The free turn the ghost will be placed with (pieces that turn freely). */
  ghostYaw = 0;
  /** Footprint squares, the walkway ring and a hut's room to grow into a Home. */
  private spaceMesh = (() => {
    const geo = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false });
    const m = new THREE.InstancedMesh(geo, mat, 128);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(128 * 3), 3);
    m.frustumCulled = false;
    m.renderOrder = 19;
    m.count = 0;
    m.visible = false;
    return m;
  })();
  private spaceCol = new THREE.Color();
  private spaceM4 = new THREE.Matrix4();
  /** God mode's "instant build": new buildings and upgrades finish the moment they are placed. */
  instantBuild: () => boolean = () => false;
  private flameGeo = models.flameGeometry();
  /** Firelight: a glow under every lit fire and real lights on the ones that matter most. */
  readonly fireLights = new FireLights();
  private fireSpots: FireSpot[] = [];
  private spotTimer = 0;
  private cropGeos = new Map<string, THREE.BufferGeometry>();
  private lodTimer = 0;
  private detail = new DetailBlend();
  private lodReady = false;
  private departing = new Map<Building, THREE.Mesh>();
  /** Camera position and the preset's detail distance (set by the game each frame). */
  readonly camPos = new THREE.Vector3(0, 1e4, 0);
  lodDist = 60;
  /** Chimney and rack smoke from smokehouses. */
  private smoke = new Particles(360, 0xc9c2ba, 0.6);
  /** Hearth smoke from every occupied home, cooking fire and working kiln (one draw: see VillageSmoke). */
  readonly villageSmoke = new VillageSmoke();
  /** Doors that open by day and shut at night, and the washing on the lines (one draw each). */
  readonly doors = new Doors();
  readonly washing = new Washing();
  /**
   * The day fraction (0..1), for meal-time smoke. Optional: the game may set it each frame; left
   * at -1, dusk and dawn stand in for the meals.
   */
  dayTime = -1;
  private livedTimer = 0;
  /** A puff of dust where a new foundation lands. */
  private dust = new Particles(160, 0xcdb894, 0.55);
  /** Finished buildings cast their shadows from one batched mesh (see BuildingShadows). */
  private shadows = new BuildingShadows(modelLo, (b, used) => { b.finished.castShadow = !used; });
  /** Whether this browser draws batches correctly (not on Apple's WebKit: see batchingWorks). */
  private batching = batchingWorks();
  /** Without batching, each building has its own simple shadow-caster in place of its detailed model. */
  private casters = new WeakMap<Building, THREE.Mesh>();
  /** Far, settled buildings are drawn together in one batch from their simple models. */
  private far = new BuildingShadows(modelLo, (b, used) => {
    b.finished.layers.set(used ? BATCHED_LAYER : 0);
    // Store contents (baskets, log stacks) are too small to see from that far.
    for (const f of (b as Building).fills) f.layers.set(used ? BATCHED_LAYER : 0);
  },
    patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), 0.35, false));
  /** A new foundation has just landed (for the thud and a haptic tap). */
  onLanded: (b: Building) => void = () => {};
  private smokeAcc = 0;
  private logGeos = [models.logPileGeometry(1), models.logPileGeometry(2), models.logPileGeometry(3)];
  private stoneGeos = [models.stonePileGeometry(4), models.stonePileGeometry(5)];
  private basketGeos = [models.basketGeometry(0), models.basketGeometry(1), models.basketGeometry(2)];
  private bellGeo = models.hallBellGeometry();
  /** Called when a building completes (for milestones, sounds, AI). */
  earnedWorkshopTier: () => number = () => 0;
  progressionRequirement: (key: BuildingKey) => string = () => '';
  /** Why a building waits for the Full Island ('' when it doesn't), even in sandbox. */
  paywall: (key: BuildingKey) => string = () => '';
  progressionUpgrade: (b: Building) => string = () => '';
  recordProgress: (event:string) => void = () => {};
  recordPrayer: (seconds:number) => void = () => {};
  /** True while rebuilding from a save: nothing is replayed or announced. */
  private restoring = false;
  onComplete: (b: Building) => void = () => {};
  /** Called once a newly finished building stands clear, its scaffold sunk away (the moment to announce it). */
  onRevealed: (b: Building) => void = () => {};
  onRebuilt: (b: Building) => void = () => {};
  /** Called when a building is removed (pens release animals, etc.). */
  onRemove: (b: Building) => void = () => {};

  /** The belief bubbles over homes, temples and the like (see BeliefBubbles). */
  readonly bubbles: BeliefBubbles;

  constructor(private world: World, private veg: Vegetation, private eco: Economy, private terrain: Terrain, private scene: THREE.Scene) {
    this.bubbles = new BeliefBubbles(eco);
    this.group.add(this.smoke.points, this.dust.points, this.shadows.mesh, this.far.mesh);
    this.group.add(this.villageSmoke.points, this.doors.mesh, this.washing.mesh);
    this.scene.add(this.spaceMesh);
    this.group.add(this.fireLights.group);
    warmWith(rubbleSample());
  }

  byId(id: number): Building | undefined {
    return this.list.find((b) => b.id === id);
  }

  /** Where fountains are playing now (world x, z and how many jets), filled into `out` (for their sound). */
  fountains(out: { x: number; z: number; n: number }[] = []): { x: number; z: number; n: number }[] {
    out.length = 0;
    for (const b of this.list) {
      const f = b.fountain;
      if (!f || !b.water?.visible || !b.finished) continue;
      _fountainP.set(f.x, f.y, f.z);
      b.finished.localToWorld(_fountainP);
      out.push({ x: _fountainP.x, z: _fountainP.z, n: f.n });
    }
    return out;
  }

  at(cellIndex: number): Building | undefined {
    const o = this.world.occ[cellIndex];
    return o ? this.byId(o - 1) : undefined;
  }

  /** The decree in force from a standing palace, or null with none. */
  decree(): DecreeKey | null {
    const p = this.of('palace')[0];
    return p ? p.decree ?? PALACE_RULES.firstDecree : null;
  }

  /** Every decree in force: the first, and the second throne's once the palace has one. */
  decrees(): DecreeKey[] {
    const first = this.decree(), p = this.of('palace')[0];
    if (!first) return [];
    return p.decree2 && p.decree2 !== first && upgraded(p, 3) ? [first, p.decree2] : [first];
  }

  /** How much a decree speeds up its work (1 when it isn't in force). */
  decreeFactor(k: DecreeKey): number {
    return this.decrees().includes(k) ? DECREES[k].factor : 1;
  }

  /** Issue a new decree from a palace, or from its second throne (costs Belief); false if it is already in force or unaffordable. */
  setDecree(b: Building, k: DecreeKey, second = false): boolean {
    if (b.key !== 'palace' || !b.complete || (b.decree ?? PALACE_RULES.firstDecree) === k || b.decree2 === k) return false;
    if (second && !upgraded(b, 3)) return false;
    const cost = { wood: 0, stone: 0, belief: PALACE_RULES.decreeCost };
    if (!this.eco.spend(cost)) return false;
    if (second) b.decree2 = k;
    else b.decree = k;
    return true;
  }

  /** How many of each kind stand (any state), recounted when buildings come or go (or a second on, for upgrades). */
  private counts = { n: -1, id: -1, at: 0, by: new Map<string, number>() };
  private countOf(key: BuildingKey): number {
    const c = this.counts, now = Date.now();
    if (c.n !== this.list.length || c.id !== this.nextId || now - c.at > 1000) {
      c.at = now;
      c.by.clear();
      for (const b of this.list) c.by.set(b.key, (c.by.get(b.key) ?? 0) + 1);
      c.n = this.list.length;
      c.id = this.nextId;
    }
    return c.by.get(key) ?? 0;
  }

  /** Islanders in the village (set by the game), for how many sites can be under way at once. */
  population: () => number = () => 0;
  /** Building sites that may be under construction at once. */
  siteCap(): number {
    return Math.min(BUILD_SITES.max, BUILD_SITES.base + Math.floor(this.population() / BUILD_SITES.perPeople));
  }

  /** What the next building of this kind costs: the base price, rising with each one already standing (see BUILD_RISE). */
  costFor(key: BuildingKey): BuildingDef['cost'] {
    const base = BUILDINGS[key].cost;
    if (isDecor(key) || isPhased(key) || BUILD_RISE.never.includes(key) || this.eco.godMode) return base;
    const extra = this.countOf(key) - (BUILD_RISE.freeOf[key] ?? BUILD_RISE.free);
    if (extra < 0) return base;
    const k = Math.min(BUILD_RISE.cap, 1 + BUILD_RISE.step * (extra + 1));
    const up = (v: number) => (v ? Math.ceil(v * k) : 0);
    return { wood: up(base.wood), stone: up(base.stone), belief: up(base.belief), ...(base.carvedStone ? { carvedStone: up(base.carvedStone) } : {}) };
  }

  of(key: BuildingKey, completeOnly = true): Building[] {
    return this.list.filter((b) => b.key === key && (!completeOnly || buildingOperational(b)));
  }

  // ------------- Placement -------------

  /** Best jetty rotation at a position: the one whose deck runs over the most water. */
  jettyRot(cx: number, cz: number): number {
    let best = 0, bestN = -1;
    for (let r = 0; r < 4; r++) {
      const n = this.jettyWater(cx, cz, r);
      if (n > bestN) {
        bestN = n;
        best = r;
      }
    }
    return best;
  }

  private jettyWater(cx: number, cz: number, rot: number): number {
    const w = this.world;
    const [dx, dz] = ROT_DIR[rot];
    const s = BUILDINGS.jetty.size[0];
    // Centre of the front edge.
    const fx = cx + s / 2 - 0.5 + dx * (s / 2 + 0.5), fz = cz + s / 2 - 0.5 + dz * (s / 2 + 0.5);
    let n = 0;
    for (let k = 1; k <= JETTY.length; k++) {
      const x = Math.round(fx + dx * k), z = Math.round(fz + dz * k);
      if (w.inBounds(x, z) && w.isSea(w.idx(x, z))) n++; // (Boats can't leave an inland lake.)
    }
    return n;
  }

  /** Water cells (sea, river or pool) in the two-cell ring around a footprint. */
  private waterAround(cx: number, cz: number, w: number, d: number): number {
    const W = this.world;
    let n = 0;
    for (let z = cz - 2; z < cz + d + 2; z++) {
      for (let x = cx - 2; x < cx + w + 2; x++) {
        const footprint = x >= cx && x < cx + w && z >= cz && z < cz + d;
        if (!W.inBounds(x, z)) continue;
        const i = W.idx(x, z);
        if (W.layer[i] <= 0 || !Number.isNaN(W.riverY[i])) n++;
      }
    }
    return n;
  }

  get hasCampfire(): boolean {
    return this.list.some((b) => b.key === 'campfire');
  }

  /** Free beds across all finished homes and huts. */
  get freeBeds(): number {
    return this.list.reduce((s, b) => s + (b.complete ? Math.max(0, b.housing - b.residents.length) : 0), 0);
  }

  /** Finish a building at once (the founding campfire). */
  completeNow(b: Building): void {
    if (!b.complete) this.finish(b);
  }

  /**
   * Can this building go here? `moving` is a building being moved or rotated: its own cells count
   * as free and it costs nothing.
   */
  boatRequirement(level: number): string {
    if(this.eco.godMode)return '';
    const tier=Math.max(0,...this.list.filter(b=>b.key==='boatworkshop'&&b.complete).map(b=>b.tier));
    return tier>=level?'':level===1?'Complete a coastal Boat Workshop first':level===2?'Research larger boats at the Boat Workshop (level 2)':'Research trade boats at the Boat Workshop (level 3)';
  }

  constructionRequirement(key: BuildingKey): string {
    const paid = this.paywall?.(key); if (paid) return paid;
    if (!this.eco.godMode) { const reason=this.progressionRequirement?.(key); if(reason)return reason; }
    if (this.eco.godMode || !needsStonemason(key)) return '';
    const tier = Math.max(this.earnedWorkshopTier?.() ?? 0, ...this.list.filter(b => b.key === 'stonemason' && b.complete).map(b => b.tier));
    if (tier === 0) return 'Complete a Stonemason’s Workshop first';
    if (key === 'temple' && tier < 2) return 'Stonemason upgrade 1 required: unlock Temples';
    if (key === 'greattemple' && tier < 4) return 'Stonemason upgrade 3 required: unlock the Great Temple';
    if (isWonder(key) && this.list.some((b) => b.key === key)) return `The island already has its ${BUILDINGS[key].name}`;
    return '';
  }

  canPlace(key: BuildingKey, cx: number, cz: number, rot: number, moving?: Building): { ok: boolean; reason: string } {
    if (!moving && this.constructionRequirement(key)) return { ok: false, reason: this.constructionRequirement(key) };
    if (!moving) return this.siteCheck(key, cx, cz, rot);
    const cells: number[] = [];
    for (let z = moving.cz; z < moving.cz + moving.d; z++) for (let x = moving.cx; x < moving.cx + moving.w; x++) cells.push(this.world.idx(x, z));
    for (const i of cells) this.world.occ[i] = 0;
    const res = this.siteCheck(key, cx, cz, rot, moving);
    for (const i of cells) this.world.occ[i] = moving.id + 1;
    return res;
  }

  /**
   * Torches, farms and docks need no walkway ring: people walk past or through them (and docks sit
   * on the shoreline). Everything else keeps a one-square path clear all round.
   */
  private static open(key: BuildingKey): boolean {
    return key === 'torch' || key === 'market' || key === 'ceremony' || key === 'graveyard' || isFarm(key) || key === 'jetty' || key === 'tradedock' || isDecor(key);
  }

  /**
   * The area a building keeps for itself: its footprint, or for a hut the 3×3 Home it grows into
   * (as [x0, z0, x1, z1), exclusive max), plus the walkway margin kept clear around that.
   */
  private space(key: BuildingKey, cx: number, cz: number, w: number, d: number): { x0: number; z0: number; x1: number; z1: number; m: number } {
    const big = key === 'hut' ? BUILDINGS.home.size[0] : 0;
    return { x0: cx, z0: cz, x1: cx + Math.max(w, big), z1: cz + Math.max(d, big), m: BuildingSystem.open(key) ? 0 : 1 };
  }

  /** Is (x, z) a cell a hut at (cx, cz) would need for its Home but can't have? */
  private growBlocked(x: number, z: number, layer: number): boolean {
    const W = this.world;
    if (!W.inBounds(x, z)) return true;
    const i = W.idx(x, z);
    return !!W.occ[i] || W.layer[i] !== layer || !Number.isNaN(W.riverY[i]);
  }

  /** The open sea (not an inland lake) within a few paces behind a footprint (the side away from its door), along most of that edge. */
  seaBehind(cx: number, cz: number, w: number, d: number, rot: number): boolean {
    const [fx, fz] = ROT_DIR[rot], W = this.world;
    // The back edge's cells, and the way out from it.
    const edge: [number, number][] = [];
    if (fx) for (let z = cz; z < cz + d; z++) edge.push([fx > 0 ? cx : cx + w - 1, z]);
    else for (let x = cx; x < cx + w; x++) edge.push([x, fz > 0 ? cz : cz + d - 1]);
    let wet = 0;
    for (const [x, z] of edge) {
      for (let k = 1; k <= 4; k++) {
        const nx = x - fx * k, nz = z - fz * k;
        if (W.inBounds(nx, nz) && W.isSea(W.idx(nx, nz))) { wet++; break; }
      }
    }
    return wet >= Math.ceil(edge.length * 0.6);
  }

  nearSea(cx:number,cz:number,w:number,d:number):boolean {
    for(let z=cz-6;z<cz+d+6;z++)for(let x=cx-6;x<cx+w+6;x++) {
      if(!this.world.inBounds(x,z))continue;
      const dx=Math.max(cx-x,0,x-(cx+w-1)),dz=Math.max(cz-z,0,z-(cz+d-1));
      if(dx*dx+dz*dz<=36 && this.world.isSea(this.world.idx(x,z)))return true;
    }
    return false;
  }

  private siteCheck(key: BuildingKey, cx: number, cz: number, rot: number, movingB?: Building): { ok: boolean; reason: string } {
    const moving = !!movingB;
    const def = BUILDINGS[key];
    if (key === 'campfire' && this.hasCampfire && !moving) return { ok: false, reason: 'The village already has its fire' };
    if (key !== 'campfire' && !this.hasCampfire) return { ok: false, reason: 'Found your village first: place the campfire' };
    const [sw, sd] = def.size;
    const w = rot % 2 ? sd : sw, d = rot % 2 ? sw : sd;
    const shallows = key === 'fishhut' ? this.shallowsCheck(cx, cz, w, d, movingB) : '';
    if (shallows) return { ok: false, reason: shallows };
    const f = key === 'fishhut' ? { ok: true, layer: 0 } : this.world.isFlatFree(cx, cz, w, d);
    let fixed = false;
    for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++) {
      if (this.world.inBounds(x, z) && this.world.blockFixed[this.world.idx(x, z)]) fixed = true;
    }
    if (!f.ok || fixed) {
      // Distinguish "not flat" from "occupied".
      for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++) {
        if (!this.world.inBounds(x, z)) return { ok: false, reason: 'The footprint extends beyond the island: move it inward' };
        const i = this.world.idx(x, z);
        if (this.world.blockFixed[i]) return { ok: false, reason: 'A natural landmark occupies this ground' };
        if (this.world.occ[i]) return { ok: false, reason: `Footprint overlaps ${this.byId(this.world.occ[i] - 1)?.label ?? 'an existing building'}: move it clear` };
        if (this.world.layer[i] < 1 || !Number.isNaN(this.world.riverY[i])) return { ok: false, reason: 'Water or a river crosses the footprint: choose dry ground' };
      }
      return { ok: false, reason: 'The footprint crosses different ground heights: sculpt it level first' };
    }
    if ((key === 'jetty' || key === 'tradedock') && this.jettyWater(cx, cz, rot) < JETTY.length - 2) return { ok: false, reason: `A ${key === 'jetty' ? 'jetty' : 'trade dock'} must face the open sea at the shore` };
    if (key === 'boatworkshop' && !this.nearSea(cx,cz,w,d)) return {ok:false,reason:'Build the Boat Workshop on dry land within 6 paces of the sea'};
    if (key === 'ceremony' && !this.seaBehind(cx, cz, w, d, rot)) return { ok: false, reason: 'Build the platform on the beach with its back to the sea (turn it so the arch faces the water)' };
    if (key === 'chinampa' && this.waterAround(cx, cz, w, d) < 4) return { ok: false, reason: 'A chinampa must be built right beside water (river, pool or shore)' };
    // Room to grow and walk: a hut keeps the flat 3×3 it will become a Home on, and buildings keep
    // a clear square all round so islanders and animals can always get past (and upgrades fit).
    const sp = this.space(key, cx, cz, w, d);
    const layer = this.world.layer[this.world.idx(cx, cz)];
    for (let z = sp.z0; z < sp.z1; z++) for (let x = sp.x0; x < sp.x1; x++) {
      if (x < cx + w && z < cz + d) continue;
      if (this.growBlocked(x, z, layer)) return { ok: false, reason: 'The gold expansion area must stay level, dry and clear so this hut can grow into a Home' };
    }
    const nOpen = sp.m === 0;
    for (const e of this.list) {
      if (e === movingB) continue;
      const es = this.space(e.key, e.cx, e.cz, e.w, e.d);
      const gap = nOpen || es.m === 0 ? 0 : 1;
      if (sp.x0 - gap < es.x1 && sp.x1 + gap > es.x0 && sp.z0 - gap < es.z1 && sp.z1 + gap > es.z0) {
        return { ok: false, reason: gap ? `Too close to ${e.label}: keep the pale walkway clear` : `The expansion area overlaps ${e.label}: leave room for it to grow` };
      }
    }
    const entrance = this.entranceBlocked(key, cx, cz, w, d, rot, layer, movingB);
    if (entrance) return { ok: false, reason: entrance };
    if (!moving && !this.eco.godMode && !isDecor(key) && !BUILD_RISE.never.includes(key)) {
      const cap = this.siteCap(), open = this.list.filter((b) => !b.complete && !isDecor(b.key) && !BUILD_RISE.never.includes(b.key)).length;
      if (open >= cap) return { ok: false, reason: `Your builders have ${open} buildings under way: finish one first (more at once as the village grows)` };
    }
    const cost = this.costFor(key);
    if (!moving && !this.eco.canAfford(cost)) {
      const shortages: string[] = [];
      const need = (label: string, required: number, available: number) => {
        if (required > available) shortages.push(`${Math.ceil(required - available)} ${label}`);
      };
      need('wood', cost.wood, this.eco.res.wood);
      need('stone', cost.stone, this.eco.res.stone);
      need('belief', cost.belief, this.eco.res.belief);
      need('carved stone', cost.carvedStone ?? 0, this.eco.goods.carvedstone);
      return { ok: false, reason: `Need ${shortages.join(', ')} more to build` };
    }
    return { ok: true, reason: '' };
  }

  /** A Fisherman's Hut stands on stilts in shallow sea water (not a river), clear of anything else. */
  private shallowsCheck(cx: number, cz: number, w: number, d: number, movingB?: Building): string {
    const W = this.world;
    for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++) {
      if (!W.inBounds(x, z)) return 'The footprint extends beyond the island: move it inward';
      const i = W.idx(x, z);
      const o = W.occ[i];
      if (o && o - 1 !== movingB?.id) return `Footprint overlaps ${this.byId(o - 1)?.label ?? 'an existing building'}: move it clear`;
      if (W.blockFixed[i] || W.blockRock[i]) return 'Rocks are in the way: find clear shallows';
      if (W.layer[i] >= 1 || W.bridge[i] || !Number.isNaN(W.riverY[i])) return 'Build the Fisherman’s Hut in shallow sea water, just off the beach';
      if (W.heightAt(W.centerX(x), W.centerZ(z)) < FISH_HUT_DEPTH) return 'The water is too deep here: move it closer to the shore';
    }
    return '';
  }

  /**
   * Islanders only go in and out through the front, so the ground before a door must be walkable,
   * and a new footprint may not cover the doorstep of a building already there.
   */
  private entranceBlocked(key: BuildingKey, cx: number, cz: number, w: number, d: number, rot: number, layer: number, movingB?: Building): string {
    const wd = this.world;
    if (!BuildingSystem.open(key)) {
      const [sx, sz] = doorStep(cx, cz, w, d, rot);
      if (!wd.inBounds(sx, sz)) return 'The doorway faces off the island: turn it round';
      const i = wd.idx(sx, sz);
      const o = wd.occ[i];
      if ((o && o - 1 !== movingB?.id && !wd.passable(o - 1)) || wd.blocked(i) || (!wd.bridge[i] && wd.layer[i] < 1) ||
          Math.abs(wd.layer[i] - layer) > 1) return 'The doorway would be blocked: turn it so its front faces open ground';
    }
    for (const e of this.list) {
      if (e === movingB || !wd.doorways.has(e.id)) continue;
      const [sx, sz] = doorStep(e.cx, e.cz, e.w, e.d, e.rot);
      if (sx >= cx && sx < cx + w && sz >= cz && sz < cz + d) return `That would block the doorway of ${e.label}`;
    }
    return '';
  }

  /** Buildings that can be turned or moved once placed (docks are tied to their shore). */
  canRelocate(b: Building): boolean {
    return b.fire <= 0 && !b.ruined && !b.repairing && b.key !== 'jetty' && b.key !== 'tradedock';
  }

  /** The house style of the district at a point (the game's districts; 'village' where none is painted). */
  styleAt: (x: number, z: number) => string = () => 'village';
  /** While restoring a saved house: the style it was built in. */
  private restoreStyle?: string;

  /** Called after a building is moved or rotated (pens, paths, grass). */
  onMoved: (b: Building) => void = () => {};

  /** Turn a building a quarter turn about its centre. */
  rotate(b: Building): { ok: boolean; reason: string } {
    if (!this.canRelocate(b)) return { ok: false, reason: 'Docks face the water and cannot be turned' };
    const rot = (b.rot + 1) % 4;
    const [sw, sd] = b.def.size;
    const w = rot % 2 ? sd : sw, d = rot % 2 ? sw : sd;
    const cx = Math.round(b.x + this.world.half - w / 2), cz = Math.round(b.z + this.world.half - d / 2);
    return this.relocate(b, cx, cz, rot);
  }

  /**
   * Move (and/or turn) an existing building, finished or not, keeping everything about it: its
   * residents, workers, progress, stock and animals.
   */
  relocate(b: Building, cx: number, cz: number, rot: number, yaw = b.yaw): { ok: boolean; reason: string } {
    if (!this.canRelocate(b)) return { ok: false, reason: 'Docks are tied to their shore and cannot be moved' };
    const chk = this.canPlace(b.key, cx, cz, rot, b);
    if (!chk.ok) return chk;
    const w = this.world;
    const farm = isFarm(b.key);
    for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) {
      const i = w.idx(x, z);
      w.occ[i] = 0;
      if (farm) w.soil[i] = 0;
    }
    const [sw, sd] = b.def.size;
    b.cx = cx;
    b.cz = cz;
    b.rot = rot;
    b.yaw = turnsFreely(b.key) ? yaw : 0;
    b.w = rot % 2 ? sd : sw;
    b.d = rot % 2 ? sw : sd;
    b.layer = w.layer[w.idx(cx, cz)];
    b.x = cx + b.w / 2 - w.half;
    b.z = cz + b.d / 2 - w.half;
    b.y = w.layerY(b.layer);
    const [dx, dz] = ROT_DIR[rot];
    const depth = sd / 2 + 0.55;
    b.door = { x: b.x + dx * depth, z: b.z + dz * depth };
    for (let z = cz; z < cz + b.d; z++) for (let x = cx; x < cx + b.w; x++) {
      const i = w.idx(x, z);
      w.occ[i] = b.id + 1;
      if (w.path[i] && b.key !== 'torch') w.path[i] = 0;
      if (farm) w.soil[i] = 1;
    }
    this.eco.add('wood', this.veg.clearArea(cx, cz, b.w, b.d));
    this.markDoorway(b);
    this.setPen(b);
    if (b.finished) { const model=this.modelFor(b); replaceFinished(b, withBuildingGround(model.finished,b,this.world)); model.canopy?.dispose(); setOpenings(b, model); }
    b.group.position.set(b.x, b.y, b.z);
    b.group.rotation.y = b.angle;
    const e = new THREE.Euler(0, b.angle, 0);
    for (const t of b.torches) t.pos.copy(t.flame.position).applyEuler(e).add(b.group.position);
    this.terrain.updateWear();
    w.navigationVersion++;
    this.onMoved(b);
    return { ok: true, reason: '' };
  }

  /**
   * Buildings entered through a front door get a doorway (see Pathfinder.crossOk). Docks are walked
   * onto from their landward ramp, open ground (fields, the market, decorations) from anywhere, and
   * a Fisherman's Hut stands in the water. If the ground before a door can't be walked on (an old
   * save with something built across it, or the land sculpted away), the building keeps free entry
   * rather than becoming unreachable.
   */
  private markDoorway(b: Building): void {
    const w = this.world;
    if (BuildingSystem.open(b.key) || b.key === 'fishhut') {
      w.doorways.delete(b.id);
      return;
    }
    const [sx, sz] = doorStep(b.cx, b.cz, b.w, b.d, b.rot);
    const i = w.inBounds(sx, sz) ? w.idx(sx, sz) : -1;
    const o = i < 0 ? 0 : w.occ[i];
    const open = i >= 0 && !w.blocked(i) && (w.bridge[i] || w.layer[i] >= 1) && (!o || w.passable(o - 1)) && Math.abs(w.layer[i] - b.layer) <= 1;
    if (open) w.doorways.set(b.id, { cx: b.cx, cz: b.cz, w: b.w, d: b.d, rot: b.rot });
    else w.doorways.delete(b.id);
  }

  /** Terrain or obstacles changed since doorways were last checked. */
  private doorwaysSeen = '';
  private refreshDoorways(): void {
    const key = `${this.world.version}:${this.world.navigationVersion}`;
    if (key === this.doorwaysSeen) return;
    this.doorwaysSeen = key;
    for (const b of this.list) this.markDoorway(b);
  }

  place(key: BuildingKey, cx: number, cz: number, rot: number, instant = false, yaw = 0): Building {
    const def = BUILDINGS[key], cost = this.costFor(key);
    if (!instant) {
      const reason = this.constructionRequirement(key);
      if (reason || !this.eco.canAfford(cost)) throw new Error(reason || 'Not enough resources');
    }
    const b = new Building(this.nextId++, key, cx, cz, rot, this.world.layer[this.world.idx(cx, cz)], this.world);
    if (turnsFreely(key)) b.yaw = yaw;
    // Houses take the look of the district they are built in (a saved house keeps the one it had).
    if (key === 'hut' || key === 'home') b.style = this.restoreStyle ?? this.styleAt(b.x, b.z);
    if (!instant) this.eco.spend(cost);
    if (isPhased(key)) b.monumentPaid = instant ? 4 : 1;
    let paved = false;
    for (let z = cz; z < cz + b.d; z++) for (let x = cx; x < cx + b.w; x++) {
      const i = this.world.idx(x, z);
      this.world.occ[i] = b.id + 1;
      // Buildings replace any stone path under them (torches stand beside the flagstones).
      if (this.world.path[i] && key !== 'torch') {
        this.world.path[i] = 0;
        paved = true;
      }
    }
    if (paved) this.terrain.updateWear();
    const wood = this.veg.clearArea(cx, cz, b.w, b.d);
    this.eco.add('wood', wood);
    if (key === 'torch' || key === 'market' || key === 'ceremony' || key === 'graveyard' || isDecor(key)) this.world.passableBuildings.add(b.id);
    if (isFarm(key)) {
      this.world.passableBuildings.add(b.id);
      for (let z = cz; z < cz + b.d; z++) for (let x = cx; x < cx + b.w; x++) this.world.soil[this.world.idx(x, z)] = 1;
      this.terrain.updateWear();
    }
    this.markDoorway(b);
    if (key === 'jetty' || key === 'tradedock') {
      // Boats dock at the T-end of the deck; islanders reach the jetty from the ramp on land.
      [b.dockX, b.dockZ] = b.local(0.5, 1.2 + JETTY.length + 1.0);
      const [rx, rz] = b.local(0.5, 0.4);
      b.door = { x: rx, z: rz };
    }
    this.setPen(b);
    this.buildVisuals(b);
    this.list.push(b);
    this.group.add(b.group);
    this.world.navigationVersion++;
    if (instant || this.instantBuild()) this.finish(b);
    if (!instant) b.drop = DROP_SECONDS;
    return b;
  }

  /** Upgrade a hut into a home, or a temple to the next tier. */
  canUpgrade(b: Building): { ok: boolean; reason: string; cost: Cost } {
    const progression = this.progressionUpgrade?.(b);
    if (progression) return {ok:false,reason:progression,cost:{wood:0,stone:0,belief:0}};
    if (!buildingOperational(b) || b.upgrading) return { ok: false, reason: 'Busy', cost: { wood: 0, stone: 0, belief: 0 } };
    if (b.key === 'stonemason' || b.key === 'boatworkshop') {
      const next = (b.key==='boatworkshop'?BOAT_WORKSHOP:STONEMASON).upgrades[b.tier - 1];
      if (!next) return { ok: false, reason: 'Fully upgraded', cost: { wood: 0, stone: 0, belief: 0 } };
      return this.eco.canAfford(next.cost) ? { ok: true, reason: '', cost: next.cost } : { ok: false, reason: b.key==='boatworkshop'?'Not enough wood, stone, food or Belief':'Not enough wood, stone or food', cost: next.cost };
    }
    if (hasUpgradePath(b.key)) {
      const next = nextUpgrade(b);
      if (!next) return { ok: false, reason: 'Fully upgraded', cost: { wood: 0, stone: 0, belief: 0 } };
      if (!this.eco.godMode && next.cost.carvedStone && !(this.earnedWorkshopTier?.() || this.list.some(x => x.key === 'stonemason' && x.complete))) return { ok: false, reason: 'Complete a Stonemason’s Workshop first', cost: next.cost };
      return this.eco.canAfford(next.cost) ? { ok: true, reason: '', cost: next.cost } : { ok: false, reason: 'Not enough resources', cost: next.cost };
    }
    if (!this.eco.godMode && !(this.earnedWorkshopTier?.() || this.list.some(x => x.key === 'stonemason' && x.complete))) return { ok: false, reason: 'Complete a Stonemason’s Workshop first', cost: { wood: 0, stone: 0, belief: 0 } };
    if (b.key === 'temple') {
      if (b.tier >= (b.def.maxTier ?? 1)) return { ok: false, reason: 'Already the Great Pyramid', cost: { wood: 0, stone: 0, belief: 0 } };
      const cost = masonryCost(this.eco.templeUpgradeCost(b.tier + 1));
      if (!this.eco.godMode && !((this.earnedWorkshopTier?.() ?? 0) >= 3 || this.list.some(x => x.key === 'stonemason' && x.complete && x.tier >= 3))) return { ok: false, reason: 'Stonemason upgrade 2 required: unlock Great Pyramid upgrades', cost };
      return this.eco.canAfford(cost) ? { ok: true, reason: '', cost } : { ok: false, reason: 'Not enough resources', cost };
    }
    if (b.key === 'home') {
      if (b.tier >= (b.def.maxTier ?? 1)) return { ok: false, reason: 'Already the largest house', cost: { wood: 0, stone: 0, belief: 0 } };
      const cost = masonryCost(HOMES.upgradeCost[b.tier + 1]);
      return this.eco.canAfford(cost) ? { ok: true, reason: '', cost } : { ok: false, reason: 'Not enough resources', cost };
    }
    if (b.key === 'hut') {
      // The hut is replaced by a new Home, so it costs (and needs) what the next Home would.
      const cost = this.costFor('home');
      const reason = this.constructionRequirement('home');
      if (reason) return { ok: false, reason, cost };
      // The home needs a 3x3 flat area including the hut's cells.
      for (let z = b.cz; z < b.cz + 3; z++) for (let x = b.cx; x < b.cx + 3; x++) {
        if (!this.world.inBounds(x, z)) return { ok: false, reason: 'No room', cost };
        const i = this.world.idx(x, z);
        const o = this.world.occ[i];
        if ((o && o - 1 !== b.id) || this.world.layer[i] !== b.layer || !Number.isNaN(this.world.riverY[i])) return { ok: false, reason: 'Needs a flat 3×3 area', cost };
      }
      return this.eco.canAfford(cost) ? { ok: true, reason: '', cost } : { ok: false, reason: 'Not enough resources', cost };
    }
    return { ok: false, reason: 'No upgrade', cost: { wood: 0, stone: 0, belief: 0 } };
  }

  /** Performs an upgrade; for huts, returns the new Home building. */
  upgrade(b: Building): Building | null {
    const chk = this.canUpgrade(b);
    if (!chk.ok) return null;
    if (b.key === 'temple' || b.key === 'home' || b.key === 'stonemason' || b.key === 'boatworkshop' || hasUpgradePath(b.key)) {
      this.eco.spend(chk.cost);
      b.upgrading = true;
      b.progress = 0;
      b.scaffold.visible = true;
      if (this.instantBuild()) this.finish(b);
      return b;
    }
    const residents = b.residents.slice();
    this.remove(b, false);
    const home = this.place('home', b.cx, b.cz, 0);
    home.fromHut = true;
    home.residents = residents;
    return home;
  }

  /** Recreate a building from a save without paying or re-running completion effects. */
  restore(key: BuildingKey, cx: number, cz: number, rot: number, d: { complete: boolean; progress: number; tier: number; upgrading: boolean; growth: number; stock: number; bless: number; integrity?: number; fire?: number; ruined?: boolean; repairing?: boolean; repairProgress?: number; fireAlerted?: boolean; style?: string; exposure?: number; yaw?: number }): Building {
    const hook = this.onComplete;
    this.onComplete = () => {};
    this.restoring = true;
    this.restoreStyle = d.style ?? 'village';
    const b = this.place(key, cx, cz, rot, true, Number.isFinite(d.yaw) ? d.yaw : 0);
    this.restoreStyle = undefined;
    this.restoring = false;
    this.onComplete = hook;
    b.exposure = Math.min(6, Math.max(0, d.exposure ?? 0));
    if (d.tier > 1 || b.exposure >= 1) {
      b.tier = d.tier;
      const model = this.modelFor(b);
      replaceFinished(b, withBuildingGround(model.finished,b,this.world));
      this.setTorches(b, model.torches);
      setOpenings(b, model);
    }
    b.growth = d.growth;
    b.stock = d.stock;
    b.blessTimer = d.bless;
    if (!d.complete || d.upgrading) {
      b.complete = !!d.upgrading;
      b.upgrading = d.upgrading;
      b.progress = d.progress;
      this.updateStageVisuals(b);
    }
    b.integrity = Math.max(0, Math.min(1, d.integrity ?? 1));
    b.fire = d.ruined ? 0 : Math.max(0, Math.min(1, d.fire ?? 0));
    b.ruined = d.ruined ?? false; b.repairing = d.repairing ?? false;
    b.repairProgress = Math.max(0, Math.min(1, d.repairProgress ?? 0));
    b.fireAlerted = d.fireAlerted ?? b.fire > 0;
    this.updateStageVisuals(b);
    this.recomputeCaps();
    return b;
  }

  /** Fire destroys function, not identity: upgrades and the footprint remain rebuildable. */
  ruin(b: Building): void {
    if (b.ruined) return;
    b.integrity = 0; b.fire = 0; b.ruined = true; b.repairing = false; b.repairProgress = 0;
    b.builders.clear(); b.workers.clear();
    this.onRemove(b); // Release pens, ships and kennel dependants through existing hooks.
    b.boats.length = 0; b.tradeBoats = 0;
    this.updateStageVisuals(b); this.recomputeCaps();
  }

  repairCost(b: Building): Cost {
    const scale = (b.ruined ? 1 : .5 * (1 - b.integrity)) * Math.max(1, b.tier * .6);
    return { wood: Math.max(2, Math.ceil(b.def.cost.wood * scale)), stone: Math.max(1, Math.ceil(b.def.cost.stone * scale)), belief: 0 };
  }
  repair(b: Building): string {
    if (!this.list.includes(b)) return 'This building no longer exists.';
    if (b.fire > 0) return 'Extinguish the fire before repairing.';
    if (b.repairing) return 'Repairs are already underway.';
    if (b.integrity >= 1 && !b.ruined) return 'This building does not need repairs.';
    const cost = this.repairCost(b);
    if (!this.eco.spend(cost)) return `Repairs need ${cost.wood} wood and ${cost.stone} stone.`;
    b.repairing = true; b.repairProgress = 0;
    this.updateStageVisuals(b);
    return b.ruined ? 'Rebuilding queued. Automatic builders will restore these ruins.' : 'Repairs queued. Automatic builders will restore this building.';
  }

  remove(b: Building, refund = true): void {
    if (!this.list.includes(b)) return;
    this.onRemove(b);
    const clear = () => {
      for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) {
        const i = this.world.idx(x, z);
        if (this.world.occ[i] === b.id + 1) this.world.occ[i] = 0;
      }
      this.world.version++;
      this.world.navigationVersion++;
    };
    if (refund) {
      const demolition = new Demolition(b, clear);
      this.demolitions.push(demolition);
      this.group.add(demolition.group);
    } else clear();
    if (b.key === 'torch' || b.key === 'market' || b.key === 'ceremony' || b.key === 'graveyard' || isDecor(b.key)) this.world.passableBuildings.delete(b.id);
    this.world.doorways.delete(b.id);
    if (isFarm(b.key)) {
      this.world.passableBuildings.delete(b.id);
      for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) this.world.soil[this.world.idx(x, z)] = 0;
      this.terrain.updateWear();
    }
    this.world.navigationVersion++;
    if (refund) this.eco.refund(b.def.cost, 0.5 * (isPhased(b.key) ? (b.monumentPaid??4) : 1));
    this.group.remove(b.group);
    // Free the full model too when the simple copy is showing (the copy goes with it).
    if (b.finishedHi && b.finished.geometry !== b.finishedHi) {
      const lo = b.finished.geometry;
      b.finished.geometry = b.finishedHi;
      lo.dispose();
      LO_GEOS.delete(b.finishedHi);
    }
    b.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry && !this.sharedGeo((o as THREE.Mesh).geometry)) (o as THREE.Mesh).geometry.dispose();
    });
    this.list = this.list.filter((x) => x !== b);
    this.recomputeCaps();
  }

  private sharedGeo(g: THREE.BufferGeometry): boolean {
    return g === this.flameGeo || g === this.bellGeo || CROP_LOS.has(g) || this.logGeos.includes(g) || this.stoneGeos.includes(g) || this.basketGeos.includes(g) || [...this.cropGeos.values()].includes(g);
  }

  /** Where a building's animal pen is: the butcher's on its +x half, the vegetable farm's chicken run in its front corner, the pig and chicken pens' open yards. */
  private setPen(b: Building): void {
    const [sw, sd] = b.def.size;
    if (b.key === 'butcher') [b.penX, b.penZ] = b.local(sw / 4 + 0.15, 0.1);
    else if (b.key === 'farm') [b.penX, b.penZ] = b.local(...models.FARM_PEN.centre(sw, sd));
    else if (b.key === 'pigpen') [b.penX, b.penZ] = b.local(...models.PIG_PEN.centre(sw, sd));
    else if (b.key === 'chickenpen') [b.penX, b.penZ] = b.local(...models.CHICKEN_PEN.centre(sw, sd));
  }

  private modelFor(b: Building): Look {
    const model: Look = models.collectGlows(() => this.modelOf(b));
    const n = upgrades(b);
    if (n > 0 && b.key !== 'torch') {
      // Each upgrade adds what it says (see looks/); a building without looks of its own shows a
      // marker by its front corner with a gold disc for each upgrade, a banner and a fire.
      const extra = upgradeLooks(b.key, n, b.def.size[0], b.def.size[1], b.y) ?? models.upgradeDressing(b.def.size[0], b.def.size[1], n);
      const merged = mergeGeometries([model.finished, extra.geo]);
      if (merged) {
        merged.userData = model.finished.userData;
        model.finished.dispose();
        model.finished = merged;
        model.torches.push(...extra.torches);
        const more = (extra as { water?: BuildingWater }).water;
        if (more && (more.pools.length || more.jets.length)) {
          model.water = { pools: [...(model.water?.pools ?? []), ...more.pools], jets: [...(model.water?.jets ?? []), ...more.jets] };
        }
      }
      extra.geo.dispose();
    }
    // Lived in: the household's things round the house, different for every home and the same
    // every session, more of them with each level (part of the one model, so they cost no draw).
    const seed = lookSeed(b);
    b.patina = Math.floor(b.exposure);
    if (!isFarm(b.key) && !isDecor(b.key) && !NO_WEAR.has(b.key)) {
      finishWalls(model.finished, seed, b.patina);
    }
    if (b.key === 'hut' || b.key === 'home') {
      const props = homeProps(b.key, b.tier, seed, !b.style || b.style === 'village');
      const merged = props.geo && mergeGeometries([model.finished, props.geo]);
      if (merged) {
        merged.userData = model.finished.userData;
        model.finished.dispose();
        model.finished = merged;
      }
      props.geo?.dispose();
      model.cloths = props.cloths;
    } else if (b.key === 'market') {
      // Woven samples hang from the front beams of the rear stalls. Reuse
      // the village cloth batch, including its wind and distance controls.
      model.cloths = [-1.5, 0, 1.5].flatMap((x, i) => [-1, 1].map(side => ({
        x: x + side * .385, y: 1.05, z: -1.39, ry: 0, w: .17,
        h: side < 0 ? .31 : .23, color: [0xbb442e, 0xefae41, 0x258784][i],
      })));
    }
    // Worn: a damaged building is cracked, patchy and leaning until it is repaired. Everything
    // that rides on the model (flames, lit windows, doors, washing) leans with it.
    const wear = wearOf(b);
    b.wear = wear;
    if (wear > 0) {
      model.finished = withWearMarks(model.finished, wear, seed);
      const [lx, lz] = wearLean(wear, seed);
      for (const t of model.torches) { t.x += lx * t.y; t.z += lz * t.y; }
      model.windows = model.windows?.map((g) => ({ ...g, x: g.x + lx * g.y, z: g.z + lz * g.y }));
      for (const p of model.candles ?? []) { p.x += lx * p.y; p.z += lz * p.y; }
      if (model.water) model.water = leanWater(model.water, lx, lz);
      model.doors = model.doors?.map((d) => ({ ...d, x: d.x + lx * d.y, z: d.z + lz * d.y }));
      model.cloths = model.cloths?.map((c) => ({ ...c, x: c.x + lx * c.y, z: c.z + lz * c.y }));
    }
    // Finer faces, so the hand-made lean and sag bend walls and rooflines (not just tilt boxes).
    // (The far-away copy is cut from the model as built, whose faces are still whole: see modelLo.)
    const fine = finerFaces(model.finished);
    if (fine !== model.finished) {
      fine.userData = { ...model.finished.userData, whole: model.finished };
      model.finished = fine;
    }
    if (wear > 0) {
      wearInPlace(model.finished, wear, seed);
      const whole = model.finished.userData.whole as THREE.BufferGeometry | undefined;
      if (whole) wearInPlace(whole, wear, seed);
    }
    return model;
  }

  /** A building's finished model on its own (first tier, plain look), for a picture of it; null if it can't be made. */
  previewGeometry(key: BuildingKey): THREE.BufferGeometry | null {
    try {
      return this.modelOf(new Building(-1, key, 0, 0, 0, 1, this.world)).finished;
    } catch {
      return null;
    }
  }

  private modelOf(b: Building): models.BuildingModel {
    const [sw, sd] = b.def.size;
    switch (b.key) {
      case 'campfire': return models.campfireModel();
      case 'hut': return models.styledHutModel(b.style as models.HouseStyle | undefined);
      case 'home': return models.styledHomeModel(b.tier, b.style as models.HouseStyle | undefined);
      case 'temple': return models.templeModel(b.tier);
      case 'greattemple': return models.greatTempleModel();
      case 'farm': return models.farmModel(sw, sd, 'veg');
      case 'maizefarm': return models.farmModel(sw, sd, 'maize');
      case 'chinampa': return models.chinampaModel(sw, sd);
      case 'smokehouse': return models.smokehouseModel(sw, sd);
      case 'torch': return b.tier > 1 ? models.brazierModel() : models.torchModel();
      case 'bonfire': return models.bonfireModel();
      case 'firepit': return models.firepitModel();
      case 'kennel': return models.kennelModel();
      case 'greathall': return models.greatHallModel();
      case 'palace': return models.palaceModel();
      case 'observatory': return models.observatoryModel();
      case 'market': return models.marketSquareModel();
      case 'boatworkshop': return models.boatWorkshopModel(b.tier);
      case 'stonemason': return models.stonemasonModel(b.tier);
      case 'herbalgarden': return models.herbalGardenModel();
      case 'herbalist': return models.herbalistModel();
      case 'firemaker': return models.firemakerModel();
      case 'olmechead': return models.colossalHeadModel();
      case 'sunstone': return models.sunStoneModel();
      case 'skytower': return models.skyTowerModel();
      case 'healer': return models.healingCentreModel(b.tier);
      case 'well': return models.wellModel();
      case 'butcher': return models.butcherModel(sw, sd);
      case 'pigpen': return models.pigpenModel(sw, sd);
      case 'chickenpen': return models.chickenpenModel(sw, sd);
      case 'woodstore': return models.woodstoreModel(sw, sd);
      case 'grainstore': return models.grainstoreModel();
      case 'warroom': return models.warroomModel();
      case 'jetty': return models.jettyModel(b.y, JETTY.length);
      case 'tradedock': return models.tradeDockModel(b.y, JETTY.length);
      case 'watchtower': return models.watchtowerModel();
      case 'fishhut': return models.fishHutModel(b.y);
      case 'ceremony': return models.ceremonyModel(sw, sd);
      case 'graveyard': return models.graveyardModel(sw, sd);
      case 'pyre': return models.pyreModel();
      case 'ancestoraltar': return models.ancestorAltarModel();
      default: return models.decorModel(b.key);
    }
  }

  private buildVisuals(b: Building): void {
    const mat = buildingMaterial();
    const [sw, sd] = b.def.size;
    const model = this.modelFor(b);
    b.group.position.set(b.x, b.y, b.z);
    b.group.rotation.y = b.angle;
    model.finished = withBuildingGround(model.finished,b,this.world);
    b.finished = new THREE.Mesh(model.finished, mat);
    b.finishedHi = model.finished;
    b.lodFar = false;
    b.finished.castShadow = true;
    b.finished.receiveShadow = true;
    b.foundation = new THREE.Mesh(models.foundationGeometry(sw, sd), mat);
    b.foundation.receiveShadow = true;
    b.scaffold = new THREE.Mesh(models.scaffoldGeometry(sw, sd, model.height), mat);
    b.modelHeight = model.height;
    b.scaffold.castShadow = true;
    b.group.add(b.foundation, b.scaffold, b.finished);
    if (model.canopy) {
      // Rides on the finished model (shown and raised with it).
      const roof = new THREE.Mesh(model.canopy, canopyMaterial());
      roof.castShadow = true;
      roof.receiveShadow = true;
      b.finished.add(roof);
    }
    this.setTorches(b, model.torches);
    setOpenings(b, model);

    if (isFarm(b.key)) {
      b.crops = new THREE.Mesh(this.cropGeo(sw, sd, false, FARM_TYPES[b.key]!.crop), mat);
      b.crops.castShadow = true;
      b.crops.receiveShadow = true;
      b.group.add(b.crops);
    }
    if (b.key === 'woodstore') {
      const rng = new RNG(b.id);
      for (let k = 0; k < 8; k++) {
        const stone = k >= 6;
        const m = new THREE.Mesh(stone ? this.stoneGeos[k % 2] : this.logGeos[k % 3], mat);
        const col = k % 3, row = Math.floor(k / 3);
        m.position.set(-0.85 + col * 0.85 + rng.range(-0.05, 0.05), row === 2 ? 0 : row * 0.36, -0.3 + (row === 2 ? 0.55 : 0));
        if (stone) m.position.set(-1.1 + (k - 6) * 2.2, 0, 0.55);
        m.rotation.y = rng.range(-0.1, 0.1);
        m.castShadow = true;
        m.visible = false;
        b.fills.push(m);
        b.group.add(m);
      }
    }
    if (b.key === 'grainstore' || b.key === 'campfire') {
      const rng = new RNG(b.id + 9);
      const n = b.key === 'campfire' ? 4 : 8;
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(this.basketGeos[k % 3], mat);
        const a = (k / n) * Math.PI * 2 + 0.3;
        if (b.key === 'grainstore') m.position.set(models.GRAIN_SLOTS[k][0] + rng.range(-0.03, 0.03), 0.06, models.GRAIN_SLOTS[k][1] + rng.range(-0.03, 0.03));
        else m.position.set(Math.cos(a) * 1.25 + rng.range(-0.05, 0.05), 0, Math.sin(a) * 1.25 * 0.9);
        m.castShadow = true;
        m.visible = false;
        b.fills.push(m);
        b.group.add(m);
      }
    }
    if (b.key === 'greathall') {
      const pivot = new THREE.Group();
      pivot.position.copy(models.HALL.bell);
      const bell = new THREE.Mesh(this.bellGeo, mat);
      bell.castShadow = true;
      pivot.add(bell);
      b.bell = pivot;
      b.group.add(pivot);
    }
    this.updateStageVisuals(b);
  }

  /** Ring a Great Hall's bell (it swings for a few seconds). */
  ringBell(b: Building, seconds = 6): void {
    b.ring = Math.max(b.ring, seconds);
  }

  private setTorches(b: Building, points: THREE.Vector3[]): void {
    for (const t of b.torches) {
      b.group.remove(t.flame);
      t.flame.traverse(o => {
        if (o instanceof THREE.Mesh && o.geometry !== this.flameGeo) o.geometry.dispose();
      });
    }
    b.torches = [];
    for (const p of points) {
      const flame = b.key === 'campfire' || b.key === 'bonfire'
        ? villageFire() : new THREE.Mesh(this.flameGeo, fireMaterial());
      if (b.key !== 'campfire' && b.key !== 'bonfire') {
        // Translucent: drawn after the sea (which writes depth), or the sea would erase it.
        flame.renderOrder = 12;
        flame.add(fireEmbers());
      }
      if (b.key === 'greathall') {
        // A lit coal bed replaces the black disk beneath the rooftop flames.
        const coal = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 4), flameMaterial());
        coal.scale.y = 0.18;
        coal.position.y = -0.004;
        flame.add(coal);
      }
      flame.position.copy(p);
      flame.scale.setScalar(flameScale(b));
      b.group.add(flame);
      const pos = p.clone().applyEuler(new THREE.Euler(0, b.angle, 0)).add(b.group.position);
      b.torches.push({ pos, flame, phase: Math.random() * 10 });
    }
  }

  /** Every lit fire, a building's flames that burn close together (a bonfire's) counted as one. */
  private litFires(): FireSpot[] {
    const out: FireSpot[] = [];
    for (const b of this.list) {
      if (!buildingOperational(b) || b.upgrading || !b.torches.length) continue;
      const big = b.key === 'campfire' || b.key === 'bonfire' || b.key === 'firepit' || b.key === 'greathall';
      const mine: FireSpot[] = [];
      b.torches.forEach((t, k) => {
        if (mine.some((m) => m.pos.distanceToSquared(t.pos) < 0.8 * 0.8)) return;
        mine.push({ key: `${b.id}:${k}`, pos: t.pos, ground: this.world.heightAt(t.pos.x, t.pos.z), big, range: lightRange(b),
          outward: big ? undefined : Math.atan2(t.pos.x - b.x, t.pos.z - b.z) });
      });
      out.push(...mine);
    }
    return out;
  }

  /** Redraw a building whose look has changed without an upgrade (it has been damaged, or repaired). */
  private refreshLook(b: Building): void {
    const model = this.modelFor(b);
    replaceFinished(b, withBuildingGround(model.finished, b, this.world));
    model.canopy?.dispose();
    this.setTorches(b, model.torches);
    setOpenings(b, model);
    this.updateStageVisuals(b);
  }

  /**
   * Every fire that is smoking: the hearths of occupied homes (a thin wisp by day, more at meal
   * times and most in the evening, each house lighting and banking its fire in its own time), the
   * village's open fires, and the firemaker's kiln while someone is at work.
   */
  private smokeSpots(time: number, night: number, raining: boolean): SmokeSpot[] {
    const out: SmokeSpot[] = [];
    const meal = hearthStrength(night, this.dayTime) * (raining ? 0.7 : 1);
    for (const b of this.list) {
      if (!buildingOperational(b) || b.upgrading || !b.finished?.visible) continue;
      const hearth = hearthOf(b);
      if (hearth) {
        if (!b.residents.length) continue;
        // Its own slow rhythm: between meals some fires are out; at meal times every house cooks.
        const mood = 0.5 + 0.5 * Math.sin(time * 0.023 + b.id * 2.39);
        const power = meal > 0.6 ? meal * (0.75 + 0.25 * mood) : mood > 0.3 ? meal * (0.55 + 0.6 * mood) : 0;
        if (power <= 0) continue;
        const [x, z] = b.local(hearth[0], hearth[2]);
        out.push({ key: b.id, x, y: b.y + hearth[1], z, power });
      } else if (b.key === 'firemaker') {
        if (!b.workers.size || night > 0.6) continue;
        const [x, z] = b.local(-0.82, -0.52);
        out.push({ key: b.id, x, y: b.y + 2.0, z, power: 0.9 });
      } else if ((b.key === 'campfire' || b.key === 'bonfire' || b.key === 'firepit') && b.torches.length) {
        // Smouldering by day, burning from dusk.
        const p = b.torches[0].pos;
        out.push({ key: b.id, x: p.x, y: p.y + 0.3, z: p.z, power: night > 0.12 ? 0.85 : 0.3 });
      }
    }
    return out;
  }

  /** Smoke curling from the smokehouse chimney and racks; thicker while someone is at work. */
  private smokeFrom(b: Building, dt: number): void {
    if (b.upgrading) return;
    const busy = b.tendTimer > 0;
    this.smokeAcc += dt * (busy ? 9 : 2.5);
    while (this.smokeAcc > 1) {
      this.smokeAcc -= 1;
      const rack = Math.random() < (busy ? 0.55 : 0.2);
      const [x, z] = rack ? b.local(0.8 + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4) : b.local(-0.2, -0.45);
      const y = b.y + (rack ? 0.25 : 1.32);
      const drift = .035 + .105 * Math.min(3, FX.uWind.value);
      this.smoke.spawn(x, y, z, (Math.random() - 0.5) * 0.06 + TRADE_WIND.x * drift, 0.35 + Math.random() * 0.25, (Math.random() - 0.5) * 0.06 + TRADE_WIND.y * drift, 3 + Math.random() * 2, 0.34 + Math.random() * 0.16, 0.45);
    }
  }


  /** Cast a building's shadow from its simple far model (`on`), or from the building itself. */
  private castSimply(b: Building, on: boolean): void {
    let caster = this.casters.get(b);
    if (on && b.finishedHi) {
      if (!caster) {
        caster = new THREE.Mesh(b.finishedHi, CASTER);
        caster.name = 'Building shadow';
        caster.layers.set(SHADOW_LAYER);
        caster.castShadow = true;
        caster.raycast = () => {};
        this.casters.set(b, caster);
      }
      if (caster.parent !== b.finished) b.finished.add(caster);
      caster.geometry = modelLo(b.finishedHi);
    }
    if (caster) caster.visible = on;
    b.finished.castShadow = !(on && b.finishedHi);
  }

  /** Buildings far from the camera switch to their simpler models (with some slack, so none flickers). */
  private updateLod(): void {
    const enter = this.lodDist * 0.75, leave = this.lodDist * 0.65;
    for (const b of this.list) {
      if (!b.finished || !b.finishedHi) continue;
      const d = this.camPos.distanceTo(b.group.position);
      const far = phased(b) && !b.complete ? false : b.lodFar ? d > leave : d > enter;
      if (far === b.lodFar) continue;
      // Keep the previous shell only while it contributes pixels. Window lights,
      // doors and props stay on the original parent and are drawn just once.
      if (this.lodReady && b.complete && !b.upgrading && !b.ruined && b.finished.visible &&
          this.departing.size < 24 && View.sees(b.x, b.y, b.z, Math.max(b.w, b.d))) {
        const shell = new THREE.Mesh(b.finished.geometry, this.detail.material(buildingMaterial(), 'out'));
        shell.receiveShadow = true;
        b.finished.add(shell);
        b.finished.material = this.detail.material(buildingMaterial(), 'in');
        this.departing.set(b, shell);
      }
      b.lodFar = far;
      b.finished.geometry = far ? modelLo(b.finishedHi) : b.finishedHi;
      // Far away a building's pools still shine, but its fountains are too fine to see.
      b.water?.geometry.setDrawRange(0, far ? b.waterPools : Infinity);
      // Crops follow on the next farm update (they also change as they grow and ripen).
    }
  }

  private cropGeo(w: number, d: number, ripe: boolean, crop: 'veg' | 'maize' | 'chinampa' | 'herbs'): THREE.BufferGeometry {
    const k = `${w}x${d}${ripe}${crop}`;
    let g = this.cropGeos.get(k);
    if (!g) {
      g = models.cropModel(w, d, ripe, crop);
      this.cropGeos.set(k, g);
    }
    return g;
  }

  private updateStageVisuals(b: Building): void {
    if (b.ruined) {
      b.foundation.visible = true; b.finished.visible = true; b.finished.scale.y = .15;
      b.scaffold.visible = b.repairing;
      for (const t of b.torches) t.flame.visible = false;
      if (b.crops) b.crops.visible = false;
      if (b.bell) b.bell.visible = false;
      for (const f of b.fills) f.visible = false;
      return;
    }
    if (b.bell) b.bell.visible = b.complete;
    if (b.complete && !b.upgrading) {
      b.foundation.visible = false;
      b.scaffold.visible = b.repairing || b.scaffoldSink > 0;
      if (!b.scaffoldSink) { b.scaffold.position.y = 0; b.scaffold.scale.y = 1; }
      b.finished.visible = true;
      b.finished.scale.y = 1;
      if(phased(b)) b.finished.geometry.setDrawRange(0,Infinity);
      for (const t of b.torches) t.flame.visible = true;
      return;
    }
    if (b.upgrading) {
      b.foundation.visible = false;
      b.scaffold.visible = true;
      b.scaffold.position.y = 0;
      // The scaffold goes up round the old building before work on the new storey starts.
      b.scaffold.scale.y = Math.max(0.02, ease(Math.min(1, b.progress / 0.25)));
      b.finished.visible = true;
      b.finished.scale.y = 1;
      return;
    }
    const p = b.progress;
    if (phased(b)) {
      // Monuments go up phase by phase (platform, stairs, halls, roofs), each drawn in as it is built.
      const ranges=b.finishedHi!.userData.constructionPhases as number[], n=ranges.length;
      const phase=Math.min(n-1,Math.floor(p*n)), fraction=p*n-phase;
      const start=phase===0?0:ranges[phase-1];
      b.finishedHi!.setDrawRange(0,start+Math.floor((ranges[phase]-start)*fraction/3)*3);
      b.finished.geometry=b.finishedHi!;b.lodFar=false;b.finished.visible=true;b.finished.scale.y=1;
      b.foundation.visible=p<1/n;b.scaffold.visible=p<1;
      for(const t of b.torches)t.flame.visible=false;
      return;
    }
    // The foundation is laid, the scaffold is raised round it, then the building rises inside it.
    b.foundation.visible = p < 0.35;
    b.scaffold.visible = p > 0;
    b.scaffold.position.y = 0;
    b.scaffold.scale.y = Math.max(0.02, ease(Math.min(1, p / 0.3)));
    b.finished.visible = p >= 0.3;
    b.finished.scale.y = Math.max(0.01, ease((p - 0.3) / 0.7));
    for (const t of b.torches) t.flame.visible = false;
    if (b.crops) b.crops.visible = false;
    for (const f of b.fills) f.visible = false;
  }

  waitingForMaterials(b: Building): boolean {
    if (b.fire > 0 || ((b.ruined || b.integrity < 1) && !b.repairing)) return true;
    return isPhased(b.key) && !b.complete && b.monumentPaid!==undefined && b.monumentPaid<4 && b.progress>=b.monumentPaid/4 && !this.eco.canAfford(b.def.cost);
  }

  /** Called by builders every frame they work. */
  addProgress(b: Building, dt: number): void {
    if (dt <= 0 || b.fire > 0) return;
    if (b.repairing) {
      // Repairs take a fraction of the original build (at least 20 seconds of work).
      b.repairProgress = Math.min(1, b.repairProgress + (dt * (this.decreeFactor?.('build') ?? 1)) / Math.max(20, b.def.buildTime * .3));
      if (b.repairProgress >= 1) {
        const wasRuined = b.ruined;
        b.repairing = false; b.ruined = false; b.integrity = 1; b.fireAlerted = false; b.builders.clear();
        this.updateStageVisuals(b); this.recomputeCaps();
        if (wasRuined) this.onRebuilt(b);
      }
      return;
    }
    if (b.ruined || b.integrity < 1) return;
    const time = buildSeconds(b);
    let next = Math.min(1, b.progress + (dt * (this.decreeFactor?.('build') ?? 1)) / time);
    if(isPhased(b.key) && !b.complete && b.monumentPaid!==undefined) {
      while(next>b.monumentPaid/4 && b.monumentPaid<4) {
        if(!this.eco.spend(b.def.cost)){next=b.monumentPaid/4;break;}
        b.monumentPaid++;
      }
    }
    b.progress = next;
    if (b.progress >= 1) this.finish(b);
    else this.updateStageVisuals(b);
  }

  /**
   * Seconds of work left on a build or upgrade that pearls can finish now, or null when it can't be
   * hurried (finished, damaged, under repair, or a monument built phase by phase).
   */
  rushSeconds(b: Building): number | null {
    if ((b.complete && !b.upgrading) || b.ruined || b.repairing || b.integrity < 1) return null;
    if (isPhased(b.key) || b.key === 'palace') return null;
    return (1 - b.progress) * buildSeconds(b);
  }

  /** Finish a build or upgrade straight away (the pearls are paid by the caller). */
  rush(b: Building): boolean {
    if (this.rushSeconds(b) === null) return false;
    this.finish(b);
    return true;
  }

  private finish(b: Building): void {
    b.lastWork = { upgrade: b.upgrading, fromTier: b.tier };
    if (b.upgrading) {
      b.upgrading = false;
      b.tier++;
      // An upgraded house takes on the look of the district it now stands in.
      if (b.key === 'hut' || b.key === 'home') b.style = this.styleAt(b.x, b.z);
      const model = this.modelFor(b);
      replaceFinished(b, withBuildingGround(model.finished,b,this.world));
      this.setTorches(b, model.torches);
      setOpenings(b, model);
      b.scaffold.geometry.dispose();
      b.scaffold.geometry = models.scaffoldGeometry(b.def.size[0], b.def.size[1], model.height + 1);
      b.modelHeight = model.height;
    }
    b.complete = true;
    b.progress = 1;
    b.builders.clear();
    // Built in play: the scaffold sinks away before the building is announced.
    if (b.scaffold.visible && !this.restoring) b.scaffoldSink = SCAFFOLD_SINK;
    else if (!this.restoring) this.onRevealed(b);
    this.updateStageVisuals(b);
    if (b.crops) b.crops.visible = true;
    this.recomputeCaps();
    this.onComplete(b);
  }

  recomputeCaps(): void {
    let wood = 0, food = 0, tiers = 0;
    for (const b of this.list) {
      if (!b.complete || b.ruined) continue;
      if (b.key === 'campfire') {
        wood += ECONOMY.baseWoodCap;
        food += ECONOMY.baseFoodCap;
      }
      wood += (b.def.woodCap ?? 0) + upgradeSum(b, 'woodCap');
      food += (b.def.foodCap ?? 0) + upgradeSum(b, 'foodCap');
      if (b.key === 'temple') tiers += b.tier;
      if (b.key === 'greattemple') tiers += TEMPLE.greatBeliefCapTiers;
    }
    this.eco.recomputeCaps(wood, food, tiers);
  }

  // ------------- Ghost preview -------------

  /** Turn the ghost freely while the player drags it round (null: back to its quarter turn). */
  spinGhost(angle: number | null): void {
    this.ghostSpin = angle;
    if (this.ghost) this.ghost.rotation.y = angle ?? (this.ghostRot * Math.PI) / 2 + (this.ghostKey && turnsFreely(this.ghostKey) ? this.ghostYaw : 0);
  }

  showGhost(key: BuildingKey | null, cx = 0, cz = 0, rot = 0, moving?: Building): { ok: boolean; reason: string } {
    if (!key) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = null;
      this.ghostOutlineGeo?.dispose(); this.ghostOutlineGeo = null;
      this.ghostKey = null;
      this.spaceMesh.visible = false;
      return { ok: false, reason: '' };
    }
    if (key === 'jetty' || key === 'tradedock') rot = this.jettyRot(cx, cz);
    if (this.ghostKey !== key || this.ghostRot !== rot) {
      if (this.ghost) this.scene.remove(this.ghost);
      const tmp = new Building(0, key, 0, 0, rot, 1, this.world);
      const model = this.modelFor(tmp);
      this.ghost = new THREE.Group();
      const m = new THREE.Mesh(model.finished, this.ghostMat);
      m.renderOrder = 20;
      this.ghost.add(m);
      const [sw, sd] = BUILDINGS[key].size;
      this.ghostOutlineGeo?.dispose();
      this.ghostOutlineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-sw / 2, 0.08, -sd / 2), new THREE.Vector3(sw / 2, 0.08, -sd / 2),
        new THREE.Vector3(sw / 2, 0.08, sd / 2), new THREE.Vector3(-sw / 2, 0.08, sd / 2),
      ]);
      const outline = new THREE.LineLoop(this.ghostOutlineGeo, this.ghostOutlineMat);
      outline.renderOrder = 22;
      this.ghost.add(outline);
      // An arrow on the ground off the front edge: which way the building will face.
      if (key !== 'jetty' && key !== 'tradedock') {
        const arrow = new THREE.Mesh(this.ghostArrowGeo, this.ghostArrowMat);
        arrow.position.set(0, 0.1, sd / 2 + 0.25);
        arrow.renderOrder = 23;
        this.ghost.add(arrow);
      }
      this.scene.add(this.ghost);
      this.ghostKey = key;
      this.ghostRot = rot;
    }
    const def = BUILDINGS[key];
    const [sw, sd] = def.size;
    const w = rot % 2 ? sd : sw, d = rot % 2 ? sw : sd;
    const res = this.canPlace(key, cx, cz, rot, moving);
    const layer = this.world.layerAt(cx, cz);
    const y = key === 'jetty' ? this.world.layerY(Math.max(1, layer)) : this.world.layerY(Math.max(1, layer));
    this.ghost!.position.set(cx + w / 2 - this.world.half, y + 0.02, cz + d / 2 - this.world.half);
    this.ghost!.rotation.y = this.ghostSpin ?? (rot * Math.PI) / 2 + (turnsFreely(key) ? this.ghostYaw : 0);
    this.ghostMat.color.setHex(res.ok ? 0x9df08a : 0xff7a5a);
    this.ghostOutlineMat.color.copy(this.ghostMat.color);
    this.ghostArrowMat.color.setHex(res.ok ? 0xf2c14e : 0xff7a5a);
    this.showSpace(key, cx, cz, w, d, moving);
    return res;
  }

  /**
   * Show green footprint squares, gold expansion space and pale walkway clearance.
   * Red squares identify water, uneven ground, landmarks or occupied space.
   */
  private showSpace(key: BuildingKey, cx: number, cz: number, w: number, d: number, moving?: Building): void {
    const W = this.world, m = this.spaceMesh;
    const sp = this.space(key, cx, cz, w, d);
    const layer = W.inBounds(cx, cz) ? W.layer[W.idx(cx, cz)] : 1;
    let n = 0;
    for (let z = sp.z0 - sp.m; z < sp.z1 + sp.m; z++) for (let x = sp.x0 - sp.m; x < sp.x1 + sp.m; x++) {
      const footprint = x >= cx && x < cx + w && z >= cz && z < cz + d;
      if (!W.inBounds(x, z) || n >= 128) continue;
      const i = W.idx(x, z);
      if (W.layer[i] <= 0 && !footprint) continue;
      const grow = x < sp.x1 && z < sp.z1 && x >= sp.x0 && z >= sp.z0;
      const o = W.occ[i];
      const other = o && (!moving || o - 1 !== moving.id) ? this.byId(o - 1) : undefined;
      let bad = grow ? !!other || !!W.blockFixed[i] || W.layer[i] < 1 || W.layer[i] !== layer || !Number.isNaN(W.riverY[i]) : !!other && !BuildingSystem.open(other.key);
      if (!grow && !bad) {
        // A walkway square may not cut into a neighbouring hut's room to grow either.
        for (const e of this.list) {
          if (e === moving || e.key !== 'hut') continue;
          if (x >= e.cx && x < e.cx + 3 && z >= e.cz && z < e.cz + 3) bad = true;
        }
      }
      const wx = x + 0.5 - W.half, wz = z + 0.5 - W.half;
      this.spaceM4.makeTranslation(wx, Math.max(0, W.heightAt(wx, wz)) + 0.06, wz);
      m.setMatrixAt(n, this.spaceM4);
      m.setColorAt(n, this.spaceCol.setHex(bad ? 0xff6a4a : footprint ? 0x9df08a : grow ? 0xf2c14e : 0xdff7e8));
      n++;
    }
    m.count = n;
    m.visible = n > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  get ghostRotation(): number {
    return this.ghostRot;
  }

  // ------------- Per-frame -------------

  /**
   * New foundations drop the last few hand-spans into place: falling (gathering speed) for most of
   * the time, then a small settle as they land, with a puff of dust on dry ground. Real time, so it
   * plays even while the game is paused.
   */
  updateDrops(realDt: number): void {
    this.dust.update(realDt, 0.5);
    for (const b of this.list) {
      if (b.drop <= 0) continue;
      const before = 1 - b.drop / DROP_SECONDS;
      b.drop = Math.max(0, b.drop - realDt);
      const t = 1 - b.drop / DROP_SECONDS, fall = 0.7;
      const off = t < fall ? 0.35 * (1 - (t / fall) ** 2) : -0.035 * Math.sin(((t - fall) / (1 - fall)) * Math.PI);
      b.group.position.y = b.y + off;
      if (before < fall && t >= fall) {
        if (b.key !== 'fishhut') this.puff(b);
        this.onLanded(b);
      }
    }
  }

  private puff(b: Building): void {
    const n = Math.min(26, 8 + (b.w + b.d) * 2);
    for (let k = 0; k < n; k++) {
      // Round the edge of the footprint, blowing outward.
      const a = (k / n) * Math.PI * 2, ex = Math.cos(a), ez = Math.sin(a);
      const r = Math.max(b.w, b.d) * 0.5 / Math.max(Math.abs(ex), Math.abs(ez)) * Math.min(1, Math.min(b.w, b.d) / Math.max(b.w, b.d) + 0.4);
      const x = b.x + ex * r, z = b.z + ez * r;
      const sp = 0.5 + Math.random() * 0.5;
      this.dust.spawn(x, this.world.groundY(x, z) + 0.05, z, ex * sp, 0.25 + Math.random() * 0.2, ez * sp, 0.5 + Math.random() * 0.35, 0.22 + Math.random() * 0.12, 0.9);
    }
  }

  update(dt: number, time: number, night: number, seasonIndex: number, raining: boolean, camTarget: THREE.Vector3, realDt = dt): void {
    this.refreshDoorways();
    this.lodTimer -= realDt;
    const sweep = this.lodTimer <= 0;
    for (const [b, shell] of this.departing) {
      if (!sweep && shell.parent === b.finished && !b.upgrading && !b.ruined &&
          (b.lodFar ? b.finishedHi === shell.geometry : b.finishedHi === b.finished.geometry)) continue;
      shell.removeFromParent();
      b.finished.material = buildingMaterial();
      this.departing.delete(b);
    }
    if (sweep) {
      this.lodTimer = DETAIL_SECONDS;
      this.updateLod();
      this.lodReady = true;
    }
    this.detail.advance(this.lodTimer);
    const settled = (b: Building) => b.complete && !b.upgrading && !b.ruined && !b.repairing && b.fire <= 0 && b.scaffoldSink <= 0 && b.drop <= 0 && b.finished.visible && b.group.visible;
    if (this.batching) {
      this.shadows.sync(this.list, settled);
      this.far.sync(this.list, (b) => b.lodFar && !this.departing.has(b) && settled(b));
    } else for (const b of this.list) if (b.finished) this.castSimply(b, settled(b));
    this.demolitions = this.demolitions.filter(effect => !effect.update(dt));
    // Night lights: each building comes on at its own moment as dusk deepens, and goes dark at dawn.
    GLOW_UNIFORMS.uNight.value = night;
    GLOW_UNIFORMS.uTime.value = time;
    WATER_UNIFORMS.uTime.value = time;
    WATER_UNIFORMS.uDay.value = 0.25 + 0.75 * (1 - night);
    for (const b of this.list) {
      if (b.complete && !b.ruined && b.exposure < 6 && !NO_WEAR.has(b.key) && !isFarm(b.key) && !isDecor(b.key)) {
        b.exposure = Math.min(6, b.exposure + dt / TIME.dayLength);
      }
      if (b.glow) b.glow.visible = b.complete && !b.ruined && b.fire <= 0 && night > (b.glowAt ?? 0.4);
      // Water stands in a finished building (not one still going up, nor a ruin).
      if (b.water) b.water.visible = b.complete && !b.ruined && b.finished.visible && b.finished.scale.y === 1;
    }
    for (const b of this.list) {
      if (b.scaffoldSink <= 0) continue;
      b.scaffoldSink = Math.max(0, b.scaffoldSink - dt);
      // Down into the ground, slowly at first; gone, the building is announced.
      const h = b.scaffold.geometry.boundingBox?.max.y ?? (b.scaffold.geometry.computeBoundingBox(), b.scaffold.geometry.boundingBox!.max.y);
      b.scaffold.position.y = -h * ease(1 - b.scaffoldSink / SCAFFOLD_SINK);
      if (b.scaffoldSink === 0) {
        this.updateStageVisuals(b);
        this.onRevealed(b);
      }
    }
    if (sweep) {
      // A building whose condition has changed (damaged, or repaired) is redrawn: one at a time, so a
      // storm that harms a whole street never stalls a frame.
      const worn = this.list.find((b) => b.finished && b.finishedHi && b.complete && wearOf(b) !== b.wear)
        ?? this.list.find(b => b.finishedHi && settled(b) && (b.patina !== Math.floor(b.exposure)
          || (b.finishedHi.userData.hasApron && b.tracked !== busyEntrance(b, this.world))));
      if (worn) this.refreshLook(worn);
    }
    // Lived in: doors, washing and hearth smoke.
    const standing = (d: { id: number }) => { const b = d as Building; return b.complete && !b.ruined && b.finished.visible && b.group.visible; };
    this.doors.update(this.list, dt, night, raining, (d) => standing(d) && !(d as Building).lodFar, (d) => !hearthOf(d as Building) || (d as Building).residents.length > 0);
    this.washing.update(this.list, dt, raining, standing);
    this.livedTimer -= dt;
    if (this.livedTimer <= 0) {
      this.livedTimer = 0.5;
      this.villageSmoke.sync(this.smokeSpots(time, night, raining));
    }
    this.villageSmoke.light(night, this.lodDist * 2.2);
    for (const b of this.list) {
      if (!buildingOperational(b)) continue;
      if (b.key === 'herbalist') processMedicine(b, this.eco, dt);
      if (b.bell) {
        // Swinging hard while it rings, settling as it stops.
        b.ring = Math.max(0, b.ring - dt);
        b.bell.rotation.x = Math.sin(time * 7.5) * 0.55 * Math.min(1, b.ring / 1.5);
      }
      if (b.key === 'smokehouse') {
        b.tendTimer = Math.max(0, b.tendTimer - dt);
        this.smokeFrom(b, dt);
      }
      const ft = FARM_TYPES[b.key];
      if (ft) {
        b.blessTimer = Math.max(0, b.blessTimer - dt);
        b.tendTimer = Math.max(0, b.tendTimer - dt);
        if (b.growth < 1 && b.stock <= 0) {
          const season = Math.max(seasonFloor(b, ft.seasonFloor), FARM.seasonGrowth[seasonIndex]);
          let rate = ((season * ft.grow * growthFactor(b)) / FARM.growSeconds) * (b.tendTimer > 0 ? FARM.tendBoost : 0.5);
          if (b.blessTimer > 0) rate *= FARM.blessMultiplier;
          if (raining) rate *= 1.3;
          b.growth = Math.min(1, b.growth + rate * dt);
        }
        if (b.crops) {
          const ripe = b.growth >= 0.85;
          const full = this.cropGeo(b.def.size[0], b.def.size[1], ripe, ft.crop);
          const g = b.lodFar ? cropLo(full) : full;
          if (b.crops.geometry !== g) b.crops.geometry = g;
          b.crops.visible = b.growth > 0.02;
          b.crops.scale.y = 0.12 + 0.88 * b.growth;
        }
      }
    }
    this.updateFills();
    this.smoke.update(dt, -0.02);
    const day = 0.4 + 0.6 * (1 - night);
    ((this.smoke.points.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setRGB(0.79 * day, 0.76 * day, 0.73 * day);
    // Torches: flicker, visible from dusk (FireLights lights the ground and the nearest walls).
    const lit = night > 0.12;
    for (const b of this.list) {
      for (const t of b.torches) {
        const on = (buildingOperational(b) && !b.upgrading && lit) as boolean;
        t.flame.visible = on;
        if (on) {
          const village = b.key === 'campfire' || b.key === 'bonfire';
          const f = village
            ? 0.94 + Math.sin(time * 2.2 + t.phase) * 0.025 + Math.sin(time * 3.8 + t.phase * 2) * 0.015
            : 0.93 + Math.sin(time * 5.5 + t.phase) * 0.035 + Math.sin(time * 9.7 + t.phase * 2) * 0.025;
          const base = flameScale(b);
          t.flame.scale.set(base * f, base * (0.9 + (1 - f) * 1.5), base * f);
        }
      }
    }
    this.spotTimer -= dt;
    if (this.spotTimer <= 0) {
      this.spotTimer = 0.25;
      this.fireSpots = lit ? this.litFires() : [];
    }
    this.fireLights.update(dt, time, night, this.fireSpots, camTarget);
    void FX;
  }

  private fillTimer = 0;
  private updateFills(): void {
    if (--this.fillTimer > 0) return;
    this.fillTimer = 20;
    const woodFrac = this.eco.woodCap > 0 ? this.eco.res.wood / this.eco.woodCap : 0;
    const stoneFrac = this.eco.woodCap > 0 ? this.eco.res.stone / this.eco.woodCap : 0;
    const foodFrac = this.eco.foodCap > 0 ? this.eco.food / this.eco.foodCap : 0;
    for (const b of this.list) {
      if (!b.complete || b.ruined || !b.fills.length) continue;
      if (b.key === 'woodstore') {
        b.fills.forEach((m, k) => {
          m.visible = k < 6 ? k < Math.ceil(woodFrac * 6) : k - 6 < Math.ceil(stoneFrac * 2);
        });
      } else {
        const n = b.fills.length;
        b.fills.forEach((m, k) => (m.visible = k < Math.ceil(foodFrac * n)));
      }
    }
  }

  /** Nearest completed store that accepts a resource. */
  nearestStore(x: number, z: number, food: boolean): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.list) {
      if (!buildingOperational(b)) continue;
      const ok = b.key === 'campfire' || (food ? b.key === 'grainstore' || b.key === 'smokehouse' : b.key === 'woodstore');
      if (!ok) continue;
      const d = (b.door.x - x) ** 2 + (b.door.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }
}
