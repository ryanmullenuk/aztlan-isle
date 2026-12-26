import { LATEST_GEN, isIslandGen, isIslandType, type IslandType } from './generator';
import type { RareSave } from '../economy/RareEvents';
import { restoreSales, type RareSales } from '../economy/RareGoods';
import { isHouseStyle } from '../buildings/models';
import type { EncounterSave } from '../entities/WildlifeEncounters';
import type { StormFireSave } from '../buildings/StormFire';
import { villagePriority, type VillagePriority } from '../ai/VillagePriority';
import { GOD_NAME } from './names';
import type { VolcanoSave } from '../entities/Volcano';
import type { ResearchSave } from '../economy/Research';
import type { ForecastSave } from '../economy/Forecast';
import { BUILDINGS, BuildingKey, DECREES, GOOD_KEYS, GoodKey, ResourceKey, SAVE, type DecreeKey } from '../config';
import type { Game } from '../Game';
import type { Islander, Role } from '../entities/Islander';
import { PlantState } from '../vegetation/Vegetation';
import { World } from './World';
import { regrowSavedIslets } from './islets';

/** Compact save format. The island is regenerated from the seed; only changes are stored. */
export interface SaveData {
  v: 1;
  villagePriority?: VillagePriority;
  progression?: {prayer:number; sandbox:boolean; reached?:Record<number,number>};
  seed: number;
  savedAt: number;
  time: { elapsed: number; day: number; t: number; speed: number };
  camera: { x: number; z: number; dist: number; yaw: number };
  res: Record<ResourceKey, number>;
  /** Which kind of island (absent in saves from before island types: the original). */
  islandType?: IslandType;
  /** Island layout version (see World.gen); saves from before it were layout 1. */
  gen?: number;
  /** Islanders' open requests. */
  requests?: unknown[];
  /** Smoothed income per minute (what the village gathers while the player is away). */
  income?: Partial<Record<ResourceKey, number>>;
  milestones: string[];
  stats: { sculpted: number; marked: number; boats: number };
  /** Weather: its state, and the storm already decided on (if any), so a forecast storm still comes after loading. */
  weather: { state: string; delay?: number; id?: number; length?: number };
  /** Observatory research (absent in saves from before the Observatory: migrated on load). */
  research?: ResearchSave;
  /** The forecasts already announced, so loading doesn't repeat them. */
  forecast?: ForecastSave;
  /** The next rare event planned (an eclipse, a comet, a stranded whale). */
  rare?: RareSave;
  /** Rare goods bought from the traders today (gunpowder and so on). */
  rareSales?: RareSales;
  /** When the next couple will ask to marry, and the year Lantern Night was last held. */
  weddings?: { next: number };
  seasonGoals?: unknown;
  raids?: unknown;
  passings?: unknown;
  lanterns?: { held: number };
  ancestors?: unknown;
  devotion?: unknown;
  /** Miracles of fear and love: cooldowns, the rainbow's blessing, swarms and prayers to come. */
  miracles?: unknown;
  volcano?: VolcanoSave;
  fires?: StormFireSave;
  encounters?: EncounterSave;
  wildlifeAlerts?: boolean;
  world: { layer: string; sandy: string; forest: string; rocky: string; wear: string; path?: string; bridge?: string; canal?: string };
  plants: string;
  /** Felled trees still lying where they fell: [plant id, direction (hundredths)] pairs. */
  logs?: number[];
  /** Terrain layout version: 1 = the grown islets are part of the stored terrain. */
  layout?: number;
  buildings: {
    id: number; key: BuildingKey; cx: number; cz: number; rot: number; complete: boolean; progress: number; tier: number;
    /** A free turn (radians) for pieces that face any way. */
    yaw?: number;
    upgrading: boolean; growth: number; stock: number; boats: number; bless: number;
    /** Bountiful Harvest's extra share on the next harvest. */
    bounty?: number;
    /** Kennel: litter timer, breeding rest, dog role (1 = guard). */
    breed?: number; cool?: number; guard?: number;
    monumentPaid?: number;
    decree?: DecreeKey;
    decree2?: DecreeKey;
    boatBuild?: number;
    boatSail?: boolean;
    boatSails?: boolean[];
    marketStock?: Partial<Record<ResourceKey, number>>;
    integrity?: number; fire?: number; ruined?: boolean; repairing?: boolean; repairProgress?: number; fireAlerted?: boolean;
    /** Days of cosmetic sun and soil weathering. */
    exposure?: number;
    /** Houses: the district style they were built in. */
    style?: string;
    /** Belief waiting in the building's bubble. */
    belief?: number;
  }[];
  /** Districts painted on the island (house styles by area). */
  districts?: { name: string; style: string; x0: number; z0: number; x1: number; z1: number }[];
  islanders: Partial<Islander>[];
  schools: number[];
  /** The player's name for the island. */
  name?: string;
  /** Land animals: [alive, x, z, pen building id, respawn, kind (only for pigs and goats born in pens)]. */
  animals?: number[][];
  /** Pearls, herbs and spices. */
  goods?: Partial<Record<GoodKey, number>>;
  /** The voyage ship: its dock, state, hold, haul, crew away at sea and news. */
  voyage?: Record<string, unknown> | null;
  /** Trees the player planted, in order: [kind, variant, x, z, rotation, scale] flattened (hundredths). */
  trees?: number[];
  /** The player's garden plants: [variant, x, z, rotation, scale] flattened (hundredths). */
  garden?: number[];
  /** Village dogs, and whether the first kennel's strays have arrived. */
  dogs?: number[][];
  dogsFounded?: boolean;
}

// ---------- base64 helpers ----------

function toB64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}
function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const q8 = (f: Float32Array) => {
  const u = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) u[i] = Math.round(Math.max(0, Math.min(1, f[i])) * 255);
  return toB64(u);
};
const dq8 = (s: string, f: Float32Array) => {
  const u = fromB64(s);
  for (let i = 0; i < f.length && i < u.length; i++) f[i] = u[i] / 255;
};

/** The saved island, or null if there is none. Throws if there is one but it is damaged, so it is never quietly replaced. */
export function readSave(seed: number): SaveData | null {
  let raw: string | null;
  try { raw = localStorage.getItem(SAVE.key); } catch { return null; }
  if (!raw) return null;
  let d: SaveData;
  try { d = JSON.parse(raw) as SaveData; } catch { throw new Error('Your saved island is damaged and could not be read.'); }
  if (d?.v !== 1 || d.seed !== seed) return null;
  return d;
}

/** Pearls waiting to be added to the next island the player starts. */
export const PEARL_CARRY_KEY = 'aztlan-pearl-carry';

/** Pearls held in a saved island, even one too damaged to load. */
export function pearlsInSave(raw: string): number {
  let n = 0;
  try { n = Number((JSON.parse(raw) as SaveData)?.goods?.pearls); } catch { n = Number(/"goods":\{[^{}]*"pearls":(\d+(?:\.\d+)?)/.exec(raw)?.[1]); }
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * The kind of island to generate: the saved island's, or (starting afresh) the one chosen for the
 * new game, or the original.
 */
export function islandTypeToLoad(): IslandType {
  try {
    const raw = localStorage.getItem(SAVE.key);
    if (raw) {
      const t = (JSON.parse(raw) as SaveData).islandType;
      return isIslandType(t) ? t : 'classic';
    }
    const chosen = localStorage.getItem(SAVE.key + '-type');
    return isIslandType(chosen) ? chosen : 'classic';
  } catch {
    return 'classic';
  }
}

/** The layout to generate: the saved island's (1 if it predates layouts), or the newest for a new game. */
export function islandGenToLoad(): number {
  try {
    const raw = localStorage.getItem(SAVE.key);
    if (raw) {
      const g = (JSON.parse(raw) as SaveData).gen;
      return isIslandGen(g) ? g : 1;
    }
  } catch {
    return 1;
  }
  return LATEST_GEN;
}

/** Seed of whatever island is saved (used when the URL has no seed). */
export function savedSeed(): number | null {
  try {
    const raw = localStorage.getItem(SAVE.key);
    if (!raw) return null;
    return (JSON.parse(raw) as SaveData).seed ?? null;
  } catch {
    return null;
  }
}

export function serialize(g: Game): SaveData {
  const w = g.world;
  const plants = new Uint8Array(g.veg.plants.length * 4);
  g.veg.plants.forEach((p, i) => {
    plants[i * 4] = p.state | (p.marked ? 8 : 0) | (p.clearing ? 16 : 0);
    plants[i * 4 + 1] = Math.round(p.growth * 255);
    plants[i * 4 + 2] = Math.min(255, Math.round(p.amount * 4));
    plants[i * 4 + 3] = Math.min(255, Math.round(p.fruit * 20));
  });
  const layerU = new Uint8Array(w.layer.buffer.slice(0));
  return {
    v: 1,
    villagePriority: villagePriority(g.colony.villagePriority),
    ...(g.progression ? {progression:{prayer:g.progression.prayer,sandbox:g.eco.godMode,reached:{...g.progression.reached}}} : {}),
    seed: w.seed,
    ...(w.islandType ? { islandType: w.islandType } : {}),
    ...(w.gen > 1 ? { gen: w.gen } : {}),
    savedAt: Date.now(),
    time: { elapsed: g.time.elapsed, day: g.time.day, t: g.time.t, speed: g.time.speed },
    camera: { x: g.rig.goal.x, z: g.rig.goal.z, dist: g.rig.goal.dist, yaw: g.rig.goal.yaw },
    res: { ...g.eco.res },
    income: { ...g.eco.steady },
    ...(g.requests ? { requests: g.requests.save() } : {}),
    milestones: [...g.milestones],
    stats: { ...g.stats },
    weather: { state: g.powers?.state ?? 'clear', ...(g.powers ? g.powers.schedule : {}) },
    ...(g.research ? { research: g.research.save() } : {}),
    ...(g.forecaster ? { forecast: g.forecaster.save() } : {}),
    ...(g.rare?.save() ? { rare: g.rare.save()! } : {}),
    ...(g.weddings ? { weddings: g.weddings.save() } : {}),
    ...(g.seasonGoals ? { seasonGoals: g.seasonGoals.save() } : {}),
    ...(g.raids ? { raids: g.raids.save() } : {}),
    ...(g.passings ? { passings: g.passings.save() } : {}),
    ...(g.lanternNight ? { lanterns: g.lanternNight.save() } : {}),
    ...(g.ancestors ? { ancestors: g.ancestors.save() } : {}),
    ...(g.devotion ? { devotion: g.devotion.save() } : {}),
    ...(g.miracles ? { miracles: g.miracles.save() } : {}),
    ...(g.rareSales ? { rareSales: { day: g.rareSales.day, bought: { ...g.rareSales.bought } } } : {}),
    ...(g.volcano ? { volcano: g.volcano.save() } : {}),
    world: { layer: toB64(layerU), sandy: q8(w.sandy), forest: q8(w.forest), rocky: q8(w.rocky), wear: q8(w.wear), path: toB64(w.path), bridge: toB64(w.bridge), canal: toB64(w.canal) },
    ...(g.fires ? { fires: g.fires.save() } : {}),
    ...(g.encounters ? {encounters:g.encounters.save(),wildlifeAlerts:g.settings.wildlifeAlerts} : {}),
    plants: toB64(plants),
    logs: g.veg.serializeLogs(),
    layout: 1,
    buildings: g.buildings.list.map((b) => ({
      ...(b.monumentPaid!==undefined ? {monumentPaid:b.monumentPaid} : {}),
      ...(b.decree ? { decree: b.decree } : {}),
      ...(b.decree2 ? { decree2: b.decree2 } : {}),
      ...(b.exposure > 0 ? { exposure: b.exposure } : {}),
      ...(b.style && b.style !== 'village' ? { style: b.style } : {}),
      ...((b.integrity < 1 || b.ruined || b.fire > 0 || b.repairing) ? {
        integrity: b.integrity, fire: b.fire, ruined: b.ruined, repairing: b.repairing,
        repairProgress: b.repairProgress, fireAlerted: b.fireAlerted,
      } : {}),
      ...(b.yaw ? { yaw: Math.round(b.yaw * 1000) / 1000 } : {}),
      ...(b.belief > 0 ? { belief: Math.round(b.belief * 100) / 100 } : {}),
      ...(b.bounty > 0 ? { bounty: b.bounty } : {}),
      id: b.id, key: b.key, cx: b.cx, cz: b.cz, rot: b.rot, complete: b.complete, progress: b.progress, tier: b.tier,
      upgrading: b.upgrading, growth: b.growth, stock: b.stock, boats: b.key === 'tradedock' ? b.tradeBoats : b.boats.length, bless: b.blessTimer,
      ...(['jetty','tradedock'].includes(b.key) ? {boatBuild:b.boatBuild??0,boatSail:b.boatSail??false} : {}),
      ...(b.key==='jetty' && g.boats ? {boatSails:g.boats.list.filter(x=>x.jetty===b.id).map(x=>x.sail)} : {}),
      ...(b.key === 'market' ? { marketStock: { ...b.marketStock } } : {}),
      ...(b.key === 'kennel' ? { breed: b.breedT, cool: b.breedCool, guard: b.dogRole === 'guard' ? 1 : 0 } : {}),
    })),
    islanders: g.colony.list.map((i) => ({
      id: i.id, name: i.name, gender: i.gender, child: i.child, age: i.age, ...g.colony.savePos(i), hunger: i.hunger, rest: i.rest, happy: i.happy,
      role: i.role, manualRole: i.manualRole, workplace: i.workplace, home: i.home, skin: i.skin, cloth: i.cloth, cloth2: i.cloth2,
      ...(i.appearance ? {appearance:i.appearance} : {}), headdress: i.headdress, jewel: i.jewel, warrior: i.warrior, heading: i.heading,
      ...(i.lastFamilyGather !== undefined ? { lastFamilyGather: i.lastFamilyGather } : {}),
      ...(i.lastHallVisit !== undefined ? { lastHallVisit: i.lastHallVisit } : {}),
      ...(i.greatTemplePrayer ? { greatTemplePrayer: i.greatTemplePrayer } : {}),
      ...(i.condition !== 'well' ? { condition: i.condition, conditionT: i.conditionT } : {}),
      ...(i.spouse !== undefined ? { spouse: i.spouse } : {}),
      ...(i.grief ? { grief: { ...i.grief } } : {}),
      ...(i.skilled ? { skilled: true, teacher: i.teacher } : {}),
      ...(i.taught ? { taught: i.taught } : {}),
      ...(i.lifeLeft !== undefined ? { lifeLeft: i.lifeLeft } : {}),
    })),
    schools: g.wildlife?.schools.map((s) => Math.round(s.stock * 10) / 10) ?? [],
    animals: g.wildlife?.animals.serialize() ?? [],
    dogs: g.dogs?.serialize() ?? [],
    dogsFounded: g.dogs?.founded ?? false,
    garden: g.garden?.serialize() ?? [],
    trees: g.veg.serializePlanted(),
    goods: { ...g.eco.goods },
    voyage: g.voyage?.serialize() ?? null,
    name: g.islandName,
    ...(g.districts?.length ? { districts: g.districts.map((d) => ({ ...d })) } : {}),
  };
}

/** Step 1 of loading: terrain changes, applied before meshes are built. */
export function applyWorld(w: World, d: SaveData): void {
  const L = fromB64(d.world.layer);
  const li = new Int8Array(L.buffer);
  for (let i = 0; i < w.layer.length && i < li.length; i++) w.layer[i] = li[i];
  dq8(d.world.sandy, w.sandy);
  dq8(d.world.forest, w.forest);
  dq8(d.world.rocky, w.rocky);
  dq8(d.world.wear, w.wear);
  if ((d.layout ?? 0) < 1) regrowSavedIslets(w);
  if (d.world.canal) {
    // Canals: their dug-out layers are already restored; refill them with water.
    const p = fromB64(d.world.canal);
    for (let i = 0; i < w.canal.length && i < p.length; i++) {
      w.canal[i] = p[i];
      if (p[i] && w.layer[i] > 0) w.riverY[i] = w.layerY(w.layer[i]) + 0.7 * w.H;
    }
  }
  if (d.world.bridge) {
    const p = fromB64(d.world.bridge);
    for (let i = 0; i < w.bridge.length && i < p.length; i++) w.bridge[i] = p[i];
  }
  if (d.world.path) {
    const p = fromB64(d.world.path);
    for (let i = 0; i < w.path.length && i < p.length; i++) w.path[i] = p[i];
  }
  w.countCanals();
  w.computeSmooth();
  w.computeDistWater();
  w.classifyGround();
  w.version++;
}

/** Step 2 of loading: plants, buildings, islanders, economy and time. */
export function applyRest(g: Game, d: SaveData): void {
  g.colony.setVillagePriority(d.villagePriority);
  g.eco.godMode = d.progression?.sandbox ?? (d.name?.toUpperCase() === GOD_NAME);
  if (d.name) g.setIslandName(d.name);
  // Planted trees first: their states follow the island's own plants in the saved list.
  g.veg.restorePlanted(d.trees ?? []);
  const u = fromB64(d.plants);
  g.veg.plants.forEach((p, i) => {
    if (i * 4 + 3 >= u.length) return;
    p.state = (u[i * 4] & 7) as PlantState;
    p.marked = (u[i * 4] & 8) !== 0;
    p.clearing = (u[i * 4] & 16) !== 0;
    p.growth = u[i * 4 + 1] / 255;
    p.amount = u[i * 4 + 2] / 4;
    p.fruit = u[i * 4 + 3] / 20;
    g.veg.touch(p);
  });
  // Districts before the buildings, so houses still being built carry on in their district's style.
  g.districts = (d.districts ?? []).flatMap((x) => (isHouseStyle(x.style) ? [{ ...x, style: x.style }] : []));
  g.veg.restoreLogs(d.logs ?? []);
  g.veg.syncClearing?.();
  g.veg.refreshHeights(0, 0, g.world.N - 1, g.world.N - 1);
  const idMap = new Map<number, number>();
  for (const b of d.buildings) {
    // A kind of building the game no longer has (from a test build) is left out rather than failing the load.
    if (!(b.key in BUILDINGS)) continue;
    const nb = g.buildings.restore(b.key, b.cx, b.cz, b.rot, b);
    nb.monumentPaid = b.monumentPaid;
    if (typeof b.belief === 'number' && b.belief > 0) nb.belief = b.belief;
    if (typeof b.bounty === 'number' && b.bounty > 0 && b.bounty <= 2) nb.bounty = b.bounty;
    if (b.decree && b.decree in DECREES) nb.decree = b.decree;
    if (b.decree2 && b.decree2 in DECREES) nb.decree2 = b.decree2;
    nb.boatBuild = b.boatBuild??0;nb.boatSail=b.boatSail??false;
    idMap.set(b.id, nb.id);
    if (b.key === 'market') nb.marketStock = { ...(b.marketStock ?? {}) };
    if (!nb.ruined && b.key === 'jetty' && b.boats > 0) g.boats?.restore(nb, b.boats, b.boatSails);
    if (!nb.ruined && b.key === 'tradedock') for (let k = 0; k < (b.boats ?? 0); k++) g.trade?.launch(nb);
    if (!nb.ruined && (b.key === 'farm' || b.key === 'butcher' || b.key === 'pigpen' || b.key === 'chickenpen')) g.wildlife?.registerPen(nb);
    if (b.key === 'kennel') {
      nb.breedT = b.breed ?? 0;
      nb.breedCool = b.cool ?? 0;
      nb.dogRole = b.guard ? 'guard' : 'roam';
    }
  }
  for (const data of d.islanders) {
    const i = g.colony.restore(data as Islander);
    i.home = idMap.get(i.home) ?? -1;
    i.workplace = idMap.get(i.workplace) ?? -1;
    if (i.role === 'warrior' && !i.warrior) i.role = 'idle' as Role;
    // Watchtowers used to be manned by an archer; they need nobody now.
    if ((i.role as string) === 'archer') {
      i.role = 'idle';
      i.workplace = -1;
      i.manualRole = false;
    }
  }
  g.requests?.restore(d.requests, idMap);
  Object.assign(g.eco.res, d.res);
  if (d.income && typeof d.income === 'object') for (const [k, v] of Object.entries(d.income)) if (Number.isFinite(v) && (v as number) >= 0) g.eco.steady[k as ResourceKey] = v as number;
  g.buildings.recomputeCaps();
  g.time.elapsed = d.time.elapsed;
  g.time.day = d.time.day;
  g.time.t = d.time.t;
  g.time.speed = d.time.speed || 1;
  for (const m of d.milestones) g.milestones.add(m);
  if(g.progression){
    g.progression.prayer=d.progression?.prayer??0;
    for(const [k,v] of Object.entries(d.progression?.reached??{}))if(Number.isFinite(v))g.progression.reached[Number(k)]=Number(v);
    g.progression.renumber();
    if(!d.progression)g.progression.migrate();
  }
  Object.assign(g.stats, d.stats);
  g.rig.jumpTo(d.camera.x, d.camera.z, d.camera.dist, d.camera.yaw);
  if (g.wildlife && d.animals) g.wildlife.animals.restore(d.animals, idMap);
  if (g.dogs) g.dogs.restore(d.dogs ?? [], idMap, d.dogsFounded ?? (d.dogs?.length ?? 0) > 0);
  if (g.wildlife) d.schools.forEach((s, i) => g.wildlife!.schools[i] && (g.wildlife!.schools[i].stock = s));
  if (g.powers && d.weather.state === 'storm') g.powers.startStorm();
  else if (g.powers) g.powers.restoreSchedule(d.weather);
  if (g.forecaster && d.forecast) g.forecaster.restore(d.forecast);
  g.rare?.restore(d.rare);
  g.rareSales = restoreSales(d.rareSales);
  g.weddings?.restore(d.weddings);
  g.seasonGoals?.restore(d.seasonGoals);
  g.raids?.restore(d.raids);
  g.passings?.restore(d.passings);
  // Saved before marriages counted for children (nobody married yet): the men and women already
  // sharing a house are taken to be married, so the families that were growing keep growing.
  if (!d.islanders.some((i) => i.spouse !== undefined) && g.colony.marryHousemates) g.colony.marryHousemates();
  g.lanternNight?.restore(d.lanterns);
  g.ancestors?.restore(d.ancestors);
  g.devotion?.restore(d.devotion);
  g.miracles?.restore(d.miracles);
  if (g.research) {
    if (d.research) g.research.restore(d.research);
    else {
      // Saves from before the Observatory: credit the research the village has already achieved.
      const built = (k: BuildingKey) => g.milestones.has('progress:built:' + k) || g.buildings.list.some((b) => b.key === k && b.complete);
      const tier = (k: BuildingKey) => Math.max(0, ...g.buildings.list.filter((b) => b.key === k && b.complete).map((b) => b.tier));
      g.research.migrate(built, { templeTier: tier('temple'), boatTier: tier('boatworkshop') });
    }
  }
  g.garden?.restore(d.garden ?? []);
  for (const k of GOOD_KEYS) g.eco.goods[k] = Math.max(0, Number(d.goods?.[k]) || 0);
  g.fires?.restore(d.fires);
  g.voyage?.restore(d.voyage as Record<string, unknown> | null | undefined, idMap);
}

/** Set when the game failed to start: a half-loaded island must never overwrite the real save. */
let savesBlocked = false;
export function blockSaves(): void {
  savesBlocked = true;
}

export function writeSave(g: Game): boolean {
  if (savesBlocked) return false;
  try {
    localStorage.setItem(SAVE.key, JSON.stringify(serialize(g)));
    return true;
  } catch {
    return false;
  }
}
