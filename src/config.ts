/**
 * Every tuning value in the game lives here.
 * Distances are in world units (1 unit = 1 terrain cell), times in game seconds
 * (1x speed = real seconds) unless noted.
 */

export type PresetName = 'ultra' | 'high' | 'medium' | 'low';

/**
 * Testing tools in Settings (god mode, instant building, a fixed time of day, extra islanders) for
 * play-testing and screenshots. Turn off for the App Store release.
 */
export const TEST_TOOLS = false;

/** Times of day the testing tools can hold the clock at (clock hours). */
export const FIXED_HOURS = { dawn: 6.3, day: 12, dusk: 18.6, night: 23 } as const;
export type FixedTime = keyof typeof FIXED_HOURS;

export const WORLD = {
  /** Grid cells along each side of the square map. */
  size: 200,
  /** Height of one sculpted contour layer. */
  layerHeight: 0.55,
  minLayer: -9,
  maxLayer: 18,
  /** Terrain mesh vertices per cell side (2 = smooth rounded terraces). */
  meshSubdiv: 3,
  isletCount: [5, 8] as [number, number],
  riverCount: [1, 3] as [number, number],
  /** Radius (cells) of the open starting meadow. */
  meadowRadius: 24,
  /** Size of the ocean plane that reaches the horizon. */
  oceanSize: 2400,
  /** Everyone plays the same hand-designed island (this seed sets its trees, rocks and wildlife). */
  islandSeed: 20260926,
};

export const COLORS = {
  // Open ocean: deep navy-teal like a real sea seen from above; tropical turquoise only in the shallows.
  deepOcean: 0x08253f,
  deepOcean2: 0x0c3558,
  midWater: 0x15668a,
  shallow: 0x2cc6d2,
  shallowBright: 0x7ee9de,
  foam: 0xf5fbff,
  sand: 0xf2ddb0,
  sandGold: 0xe8c98e,
  wetSand: 0xc9a86e,
  // Cool leaf shadows and warm sunlit meadow and palm tips.
  grass: 0x729043,
  grassBright: 0xa4af59,
  grassOlive: 0x456839,
  jungleDark: 0x164628,
  jungleBright: 0x4c803b,
  frondTip: 0xb4bf58,
  flowerRed: 0xe4572e,
  flowerOrange: 0xf28c28,
  rock: 0x857b72,
  rockLight: 0xa79c90,
  rockShadow: 0x77716d,
  moss: 0x64803a,
  dirt: 0xc08a55,
  dirtDark: 0xa8744a,
  soil: 0x7a4f30,
  thatch: 0xd9a95b,
  timber: 0x8b5a34,
  terracotta: 0xb8452f,
  stone: 0xbfb2a0,
  gold: 0xd4a017,
  jade: 0x3fa27a,
  sky: 0x9fd4ff,
  hemiGround: 0xc9a46a,
  sunWarm: 0xffd9a0,
  sunGold: 0xffc680,
};

export const RENDER = {
  /** Pixel style renders at about this many pixels tall, scaled up with hard edges. */
  pixelStyleHeight: 380,
  /** Day fraction the light holds at when the day/night cycle is switched off (warm mid-afternoon). */
  fixedTimeOfDay: 0.5,
  fov: 32,
  exposure: 1.1,
  near: 0.5,
  far: 1800,
  /** Warm distance haze. */
  fogColor: 0xf3d6b0,
  fogNear: 140,
  fogFar: 700,
  presets: {
    ultra: { pixelRatio: 2, shadowSize: 4096, ssao: true, dofSamples: 48, smaa: true, bloom: true, vegDensity: 1.0, lodDist: 120, vegLod: 120, terrainSubdiv: 3 },
    high: { pixelRatio: 1.75, shadowSize: 2048, ssao: true, dofSamples: 36, smaa: true, bloom: true, vegDensity: 1.0, lodDist: 80, vegLod: 80, terrainSubdiv: 3 },
    medium: { pixelRatio: 1.35, shadowSize: 2048, ssao: false, dofSamples: 24, smaa: false, bloom: true, vegDensity: 0.8, lodDist: 62, vegLod: 46, terrainSubdiv: 2 },
    low: { pixelRatio: 1, shadowSize: 1024, ssao: false, dofSamples: 12, smaa: false, bloom: false, vegDensity: 0.55, lodDist: 48, vegLod: 32, terrainSubdiv: 2 },
  } as Record<PresetName, {
    pixelRatio: number; shadowSize: number; ssao: boolean; dofSamples: number; smaa: boolean; bloom: boolean; vegDensity: number;
    /** Plants: small ones fade and shadows stop beyond this (scaled per type); full-detail plants within a share of it. */
    lodDist: number;
    /** Plants switch to their low-detail shapes beyond this (sooner than lodDist on phones). */
    vegLod: number;
    terrainSubdiv: number;
  }>,
  dof: {
    /** Default strength (0 = off). */
    strength: 1.0,
    /** Max blur radius in pixels (at 1080p, scaled by resolution). */
    maxBlur: 12,
    /** Base aperture; scaled by (refDistance / focusDistance)^0.6 so the band narrows when zoomed in. */
    aperture: 1.25,
    refDistance: 70,
    /** Foreground (closer than focus) blur multiplier. */
    foregroundBoost: 1.7,
    /** Extra screen-space tilt: blur grows towards top/bottom edges. */
    tilt: 0.32,
  },
  bloom: { strength: 0.32, radius: 0.5, threshold: 0.86 },
  grade: { saturation: 0.94, warmth: 0.058, teal: 0.022, contrast: 1.015, vignette: 0.21 },
  ssao: { radius: 1.2, thickness: 1.2, scale: 1.0, blend: 0.85 },
};

export const CAMERA = {
  /** Degrees from horizontal. */
  pitch: 53,
  pitchClose: 38,
  minDistance: 6,
  /** Normal furthest zoom; beyond it the view keeps pulling back to fit the whole map. */
  maxDistance: 230,
  /** Near top-down angle for the whole-map overview. */
  overviewPitch: 80,
  startDistance: 62,
  startYaw: -0.62,
  panSpeed: 1.0,
  keyPanSpeed: 0.9,
  rotateSpeed: 1.6,
  /** Radians per pixel when rotating by dragging (middle mouse, Alt/Shift-drag, compass). */
  dragRotateSpeed: 0.008,
  /** Degrees of tilt per pixel of two-finger (or right-button) vertical drag. */
  tiltSpeed: 0.18,
  zoomSpeed: 0.0015,
  damping: 8,
};

export const TIME = {
  /** Real seconds per game day at 1x. */
  dayLength: 600,
  daysPerSeason: 3,
  seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
  /** Day fraction the game starts at (golden hour). */
  startTime: 0.52,
  speeds: [1, 2, 3],
  autosaveSeconds: 60,
};

/** Keyframes of the day cycle. `t` = real fraction of the day. Golden hour gets the widest span. */
export const DAY_KEYS = [
  // Night: bright silvery moonlight, blue sky bounce.
  { t: 0.0, elev: -30, sun: 0xc4d6ff, sunI: 1.55, hemiSky: 0x44639f, hemiGround: 0x263150, hemiI: 1.05, amb: 0.22, fog: 0x1b2c50, exposure: 1.1, night: 1 },
  { t: 0.14, elev: -8, sun: 0xc0d2ff, sunI: 1.45, hemiSky: 0x4a66a6, hemiGround: 0x283050, hemiI: 1.0, amb: 0.21, fog: 0x24385e, exposure: 1.08, night: 1 },
  { t: 0.2, elev: 4, sun: 0xffa36a, sunI: 1.6, hemiSky: 0xd3a5a8, hemiGround: 0x8a6b55, hemiI: 0.8, amb: 0.14, fog: 0xf0b890, exposure: 1.05, night: 0.1 },
  { t: 0.27, elev: 22, sun: 0xffe2b8, sunI: 2.6, hemiSky: 0x9fd4ff, hemiGround: 0xc9a46a, hemiI: 1.0, amb: 0.18, fog: 0xdde6ea, exposure: 1.05, night: 0 },
  { t: 0.4, elev: 48, sun: 0xfff0d8, sunI: 3.0, hemiSky: 0x9fd4ff, hemiGround: 0xc9a46a, hemiI: 1.05, amb: 0.2, fog: 0xe6ecee, exposure: 1.0, night: 0 },
  { t: 0.48, elev: 40, sun: 0xffe0a8, sunI: 3.1, hemiSky: 0x9fd4ff, hemiGround: 0xc9a46a, hemiI: 1.0, amb: 0.18, fog: 0xf0dcc0, exposure: 1.08, night: 0 },
  // Golden hour: long, low, warm.
  { t: 0.56, elev: 31, sun: 0xffd9a0, sunI: 3.4, hemiSky: 0x9fd4ff, hemiGround: 0xc9a46a, hemiI: 0.95, amb: 0.16, fog: 0xf3d6b0, exposure: 1.1, night: 0 },
  { t: 0.74, elev: 19, sun: 0xffc680, sunI: 3.2, hemiSky: 0x9ccfff, hemiGround: 0xc99c62, hemiI: 0.9, amb: 0.15, fog: 0xf5c99a, exposure: 1.12, night: 0 },
  { t: 0.8, elev: 5, sun: 0xff9a5c, sunI: 1.9, hemiSky: 0x9b8fb8, hemiGround: 0x8a6048, hemiI: 0.75, amb: 0.13, fog: 0xe89c78, exposure: 1.08, night: 0.35 },
  { t: 0.86, elev: -10, sun: 0xc0d2ff, sunI: 1.45, hemiSky: 0x4a66a6, hemiGround: 0x2a3050, hemiI: 1.0, amb: 0.21, fog: 0x2a3c64, exposure: 1.08, night: 1 },
  { t: 1.0, elev: -30, sun: 0xc4d6ff, sunI: 1.55, hemiSky: 0x44639f, hemiGround: 0x263150, hemiI: 1.05, amb: 0.22, fog: 0x1b2c50, exposure: 1.1, night: 1 },
];
/** Sun azimuth (radians, world space) at golden hour; sun sits upper-right of the default view so shadows fall lower-left. */
export const SUN_AZIMUTH_EVENING = -1.55;
export const SUN_AZIMUTH_MORNING = 1.55;

export const VEG = {
  /** Fraction of the LOD distance within which trees and bushes show every leaf, root and vine. */
  fineDetail: 0.4,
  /** Most plants of one type drawn at full detail at once (the nearest ones). */
  fineCap: 36,
  /** Base spawn chance per cell by zone for each plant type. */
  palmBeach: 0.07,
  palmMeadow: 0.018,
  palmJungle: 0.16,
  broadleafJungle: 0.34,
  fernPerJungleCell: 1.1,
  bushJungle: 0.16,
  bushMeadow: 0.06,
  flowerBushChance: 0.35,
  bananaJungle: 0.035,
  appleJungle: 0.03,
  appleMeadow: 0.012,
  rockHighland: 0.12,
  rockHill: 0.02,
  rockShore: 0.08,
  woodPerBroadleaf: 6,
  woodPerPalm: 3,
  stonePerRock: 14,
  fruitPerBush: 4,
  fruitPerBanana: 6,
  fruitRegrowSeconds: 240,
  saplingGrowSeconds: 900,
  stumpToSaplingSeconds: 200,
  /** A felled tree's stump rots away this many seconds after it was cut. */
  stumpSeconds: 60,
  windStrength: 1.0,
  /** Plants are drawn in chunks of the map (this many a side), each culled when off screen. */
  chunks: 6,
  /** Decorative swaying grass clumps per open grass cell (scaled by the preset's vegetation density). */
  tuftsPerCell: 4,
};

export const ISLANDER = {
  startMale: 1,
  startFemale: 1,
  /** Everyone on the island (adults plus one child per house), for drawing and safety. */
  max: 200,
  /** Adults: new settlers stop coming at this many, however many houses are built. */
  maxAdults: 100,
  /** Share of adults who wear the elder look (grey hair; beards on the men). A look only: nobody ages. */
  elderShare: 0.2,
  walkSpeed: 1.1,
  /** Walking speed multiplier on stone paths. */
  pathSpeed: 1.3,
  runSpeed: 2.3,
  childScale: 0.62,
  /** Closest two adults stand to one another (world units; children take a little less). */
  personalSpace: 0.26,
  childGrowDays: 4,
  /** Work pace of islanders an elder taught as they came of age. */
  skilledPace: 1.25,
  /** Needs drain per game second (0..1 scale). */
  hungerDrain: 1 / 420,
  restDrain: 1 / 700,
  eatThreshold: 0.35,
  sleepThreshold: 0.2,
  carryAmount: 4,
  chopSeconds: 6,
  mineSeconds: 7,
  harvestSeconds: 4,
  praySeconds: 12,
  birthChancePerDay: 0.7,
  birthFoodMin: 30,
  /** Belief from each happy islander, before any temple: a slow trickle (temples multiply it, see TEMPLE.beliefFactor). */
  beliefPerHappyPerSecond: 0.014,
  happyThreshold: 0.6,
  aiThinkInterval: 0.6,
  pathRequestsPerFrame: 5,
  pathBudgetMs: 3,
  wearPerStep: 0.016,
  wearDecayPerSecond: 0.0004,
};

export const NAMES = {
  male: ['Cuauhtemoc', 'Itzcoatl', 'Tenoch', 'Yaotl', 'Ollin', 'Tochtli', 'Mixcoatl', 'Ehecatl', 'Tezcatl', 'Nezahual', 'Acatl', 'Huitzil', 'Ocelotl', 'Tonatiuh', 'Chimalli', 'Cuetlachtli', 'Xiuhcoatl', 'Tlacael', 'Matlal', 'Coaxoch', 'Etzli', 'Tecuani', 'Mazatl', 'Quauhtli', 'Axolotl', 'Tlalli', 'Ilhuicamina', 'Cipactli'],
  female: ['Citlali', 'Xochitl', 'Itzel', 'Nenetl', 'Metztli', 'Yaretzi', 'Tonalli', 'Quetzalli', 'Atzin', 'Izel', 'Miyahuatl', 'Nochtli', 'Tlanextli', 'Ameyali', 'Citlalmina', 'Xoco', 'Yolotl', 'Papan', 'Centehua', 'Eztli', 'Huitzilin', 'Necahual', 'Teicuih', 'Tlalli', 'Xiuhtonal', 'Yoloxochitl', 'Zyanya', 'Malinalli'],
};

export type ResourceKey = 'wood' | 'stone' | 'grain' | 'fruit' | 'meat' | 'fish' | 'belief';
export const FOOD_KEYS: ResourceKey[] = ['grain', 'fruit', 'meat', 'fish'];

export const ECONOMY = {
  start: { wood: 40, stone: 12, grain: 24, fruit: 12, meat: 0, fish: 0, belief: 60 } as Record<ResourceKey, number>,
  /** Storage of the starting campfire. */
  baseWoodCap: 100,
  baseFoodCap: 90,
  beliefBaseCap: 200,
  beliefCapPerTempleTier: 250,
  foodPerMeal: 1,
  mealRestore: 0.7,
  varietyHappiness: 0.05,
};

export type BuildingKey = 'boatworkshop' | 'campfire' | 'hut' | 'home' | 'temple' | 'greattemple' | 'farm' | 'maizefarm' | 'chinampa' | 'butcher' | 'smokehouse' | 'woodstore' | 'grainstore' | 'warroom' | 'jetty' | 'torch' | 'bonfire' | 'firepit' | 'well' | 'tradedock' | 'kennel' | 'greathall' | 'pigpen' | 'chickenpen' | 'healer' | 'herbalist' | 'herbalgarden' | 'stonemason' | 'market' | 'watchtower' | 'palace' | 'observatory' | 'fishhut' | 'firemaker' | 'ceremony' | 'graveyard' | 'pyre' | 'ancestoraltar' | WonderKey | DecorKey;

/** Wonders: rare late monuments, one of each per island, built in four phases with a lasting bonus. */
export type WonderKey = 'olmechead' | 'sunstone' | 'skytower';
export const WONDER_KEYS: WonderKey[] = ['olmechead', 'sunstone', 'skytower'];
export const isWonder = (key: string): key is WonderKey => (WONDER_KEYS as string[]).includes(key);
/** Built phase by phase (each phase pays the building's cost again): the Great Temple and the wonders. */
export const isPhased = (key: string): boolean => key === 'greattemple' || isWonder(key);
export const WONDERS: Record<WonderKey, { phases: [string, string, string, string]; bonus: string }> = {
  olmechead: { phases: ['Quarrying the basalt', 'Hauling the boulder', 'Carving the face', 'Polishing'], bonus: 'Islanders feel watched over: everyone is a little happier' },
  sunstone: { phases: ['Raising the plinth', 'Cutting the disc', 'Carving the rays', 'Painting'], bonus: 'The sun’s favour: a steady trickle of Belief' },
  skytower: { phases: ['Foundations', 'Lower terraces', 'Upper terraces', 'Sky shrine'], bonus: 'Star-watchers see further: research is half as fast again' },
};
export const WONDER_EFFECT = { happy: 0.1, beliefPerMinute: 6, research: 1.5 };

/** Placeable decorations: Aztec banners and flags (no workers, islanders walk past them). */
export type DecorKey = 'bannersun' | 'bannereagle' | 'bannerteal' | 'pennants' | 'featherbanner' | 'flagstring' | 'paperflags';
export const DECOR_KEYS: DecorKey[] = ['bannersun', 'bannereagle', 'bannerteal', 'pennants', 'featherbanner', 'flagstring', 'paperflags'];
export const isDecor = (key: string): key is DecorKey => (DECOR_KEYS as string[]).includes(key);

/**
 * Each further building of a kind costs a little more than the last (once a few stand), so growing
 * is a choice rather than a spree. Decorations, torches and the one-of-a-kind monuments don't rise.
 */
/** Building sites under construction at once: a couple to start, one more for every few islanders. */
/** Fame (each wonder, and the Great Temple): per point, better trader rates and more frequent visits. */
export const TRADE_FAME = { rate: 0.1, often: 0.25 };

export const BUILD_SITES = { base: 2, perPeople: 6, max: 8 };

export const BUILD_RISE = {
  /** How many of a kind come at the base price (houses and farms: more). */
  free: 2,
  freeOf: { hut: 4, home: 3, farm: 3, maizefarm: 3, chinampa: 3, fishhut: 3 } as Partial<Record<string, number>>,
  /** Added to the price for each one beyond those, up to `cap` times the base. */
  step: 0.15,
  cap: 2.5,
  never: ['torch', 'campfire'] as string[],
};

export interface BuildingDef {
  key: BuildingKey;
  name: string;
  description: string;
  /** Footprint in cells (width x depth). */
  size: [number, number];
  cost: { wood: number; stone: number; belief: number; carvedStone?: number };
  /** Seconds for one islander working alone; each extra builder (up to `builders`) adds the same again. */
  buildTime: number;
  /** Max builders at once. */
  builders: number;
  /** Max job workers once complete. */
  workers: number;
  housing?: number;
  woodCap?: number;
  foodCap?: number;
  upgradeTo?: BuildingKey;
  maxTier?: number;
  placeable: boolean;
}

export const BUILDINGS: Record<BuildingKey, BuildingDef> = {
  campfire: { key: 'campfire', name: 'Tribal Fire', description: 'The heart of the tribe. Stores a little of everything.', size: [2, 2], cost: { wood: 0, stone: 0, belief: 0 }, buildTime: 1, builders: 1, workers: 0, placeable: false },
  hut: { key: 'hut', name: 'Hut', description: 'Level 1 house: a small adobe home for 2 islanders.', size: [2, 2], cost: { wood: 12, stone: 0, belief: 0 }, buildTime: 60, builders: 2, workers: 0, housing: 2, upgradeTo: 'home', placeable: true },
  market: { key: 'market', name: 'Market Square', description: 'Sandstone stalls and woven awnings around an open courtyard. Two market keepers carry surplus food, wood and stone here from the stores. Visiting canoes stop at the nearest accessible shore and offer occasional exchanges. Accept their bargains from this square’s card.', size: [5, 5], cost: { wood: 36, stone: 24, belief: 0 }, buildTime: 360, builders: 4, workers: 2, placeable: true },
  boatworkshop: { key: 'boatworkshop', name: 'Boat Workshop', description: 'A coastal adobe boatyard with a half-built hull. Complete it to build canoes at Fishing Jetties. Research larger fishing boats, then trade boats. Must stand on dry land near the sea.', size: [4, 4], cost: { wood: 24, stone: 8, belief: 0 }, buildTime: 240, builders: 3, workers: 0, maxTier: 3, placeable: true },
  stonemason: { key: 'stonemason', name: 'Stonemason’s Workshop', description: 'Stone blocks, unfinished carvings and tools beneath a shaded timber workspace. Two stonemasons turn 4 raw stone into 2 carved stone per minute of work. Complete this workshop to enable masonry; settlement milestones unlock houses and advanced village buildings. Three further upgrades unlock Temples, Great Pyramid upgrades and the Great Temple. Carved stone is required for stone buildings and house or temple upgrades.', size: [4, 3], cost: { wood: 24, stone: 12, belief: 0 }, buildTime: 240, builders: 3, workers: 2, maxTier: 4, placeable: true },
  home: { key: 'home', name: 'Family House', description: 'Adobe family house (level 2, 4 people). Upgrade it up to level 5 for 16. A married couple living in any house may have one child, who plays around the village.', size: [3, 3], cost: { wood: 26, stone: 14, belief: 0 }, buildTime: 180, builders: 3, workers: 0, housing: 4, maxTier: 4, placeable: true },
  temple: { key: 'temple', name: 'Temple', description: 'Stepped pyramid that generates Belief. Upgrade twice to raise the Great Pyramid.', size: [4, 4], cost: { wood: 20, stone: 36, belief: 20 }, buildTime: 480, builders: 4, workers: 2, maxTier: 3, placeable: true },
  greattemple: { key: 'greattemple', name: 'Great Temple', description: 'A monumental twin-shrine sanctuary, four times the Great Pyramid footprint. Built in four phases, each costing 40 wood, 120 stone, 30 carved stone and 50 Belief. Each worshipper earns 1 Belief per 5 minutes of prayer; progress is kept between visits.', size: [8, 8], cost: { wood: 40, stone: 120, belief: 50 }, buildTime: 2400, builders: 8, workers: 12, placeable: true },
  farm: { key: 'farm', name: 'Vegetable Farm', description: 'Beans climbing poles, squash and chillies. Quick to grow; farmers also catch wild chickens for the pen.', size: [4, 4], cost: { wood: 16, stone: 0, belief: 0 }, buildTime: 120, builders: 2, workers: 2, placeable: true },
  maizefarm: { key: 'maizefarm', name: 'Maize Farm', description: 'A big field of tall maize with a granary crib. Slower to ripen but the richest grain harvest.', size: [5, 5], cost: { wood: 26, stone: 4, belief: 0 }, buildTime: 150, builders: 3, workers: 3, placeable: true },
  chinampa: { key: 'chinampa', name: 'Water Garden', description: 'Raised garden beds between water channels, built beside a river, pool or shore. Rich, wet soil grows crops fast in every season.', size: [4, 4], cost: { wood: 20, stone: 8, belief: 0 }, buildTime: 180, builders: 3, workers: 2, placeable: true },
  tradedock: { key: 'tradedock', name: 'Trade Dock', description: 'A long pier and trading house on the shore, facing open water. Build trade boats here and send them to trade your spare goods for what you need.', size: [2, 2], cost: { wood: 40, stone: 20, belief: 0 }, buildTime: 300, builders: 3, workers: 0, placeable: true },
  torch: { key: 'torch', name: 'Torch', description: 'A tall torch on a post. Place it along paths or anywhere to light the village at night. Villagers can walk past it.', size: [1, 1], cost: { wood: 3, stone: 0, belief: 0 }, buildTime: 15, builders: 1, workers: 0, placeable: true },
  bonfire: { key: 'bonfire', name: 'Bonfire', description: 'A great stone-ringed fire with towering orange flames. In the evenings villagers gather here to sing and tell stories: they grow happier and the tribe gains Belief.', size: [3, 3], cost: { wood: 20, stone: 6, belief: 0 }, buildTime: 90, builders: 2, workers: 0, placeable: true },
  olmechead: { key: 'olmechead', name: 'Colossal Head', description: 'A colossal head carved from a single basalt boulder, wearing a ruler’s helmet, gazing out over the island. A wonder: built in four phases (each costing 30 wood, 140 stone, carved stone and 40 Belief) by many hands. When it stands, every islander feels watched over and a little happier. One per island.', size: [5, 5], cost: { wood: 30, stone: 140, belief: 40 }, buildTime: 2000, builders: 8, workers: 0, placeable: true },
  sunstone: { key: 'sunstone', name: 'Sun Stone', description: 'A great carved stone disc of the sun, its rays, days and ages painted in ochre, red and turquoise, standing on a stepped plinth. A wonder: built in four phases (each costing 30 wood, 120 stone, carved stone and 60 Belief). When it stands, the sun’s favour brings a steady trickle of Belief. One per island.', size: [5, 5], cost: { wood: 30, stone: 120, belief: 60 }, buildTime: 2000, builders: 8, workers: 0, placeable: true },
  skytower: { key: 'skytower', name: 'Sky Tower', description: 'A tall stepped tower of four terraces crowned with a star-watchers’ shrine, fires burning at its corners. A wonder: built in four phases (each costing 80 wood, 120 stone, carved stone and 40 Belief). When it stands, the Observatory’s research goes half as fast again. One per island.', size: [6, 6], cost: { wood: 80, stone: 120, belief: 40 }, buildTime: 2200, builders: 8, workers: 0, placeable: true },
  firemaker: { key: 'firemaker', name: 'Firemaker’s Workshop', description: 'A stone kiln and a thatched workbench stacked with rockets. A firemaker packs gunpowder into fireworks, three from each jar. Launch them from here to celebrate. Unlocked once voyagers bring gunpowder home.', size: [4, 3], cost: { wood: 30, stone: 20, belief: 0 }, buildTime: 240, builders: 3, workers: 1, placeable: true },
  firepit: { key: 'firepit', name: 'Cooking Firepit', description: 'A large stone hearth with roaring flames. Islanders gather and dance here at night; roasted meat also makes meals more filling.', size: [2, 2], cost: { wood: 12, stone: 8, belief: 0 }, buildTime: 75, builders: 2, workers: 0, placeable: true },
  well: { key: 'well', name: 'Well', description: 'Provides fresh water for the village and supplies islanders fighting building fires. Keep a well nearby and accessible to help protect your buildings.', size: [2, 2], cost: { wood: 6, stone: 20, belief: 0 }, buildTime: 120, builders: 2, workers: 0, placeable: true },
  observatory: { key: 'observatory', name: 'Observatory', description: 'Priests observe the sky and volcanic signs to warn of approaching storms and eruptions. Staff the Observatory to receive forecasts and research new village developments.', size: [3, 3], cost: { wood: 30, stone: 16, belief: 0 }, buildTime: 240, builders: 3, workers: 2, placeable: true },
  ceremony: { key: 'ceremony', name: 'Ceremonial Platform', description: 'A wooden deck on the beach facing out to sea, with benches either side of an aisle and a garlanded archway at the water’s end. Weddings are held here: a priest marries the couple under the arch while the village gathers on the deck. Build it on the beach with its back to the sea.', size: [6, 6], cost: { wood: 60, stone: 6, belief: 20 }, buildTime: 360, builders: 4, workers: 0, placeable: true },
  ancestoraltar: { key: 'ancestoraltar', name: 'Ancestor Altar', description: 'A stepped shrine to the island’s dead, crowned with a great carved skull wreathed in marigolds and lit with candles. Once it stands, islanders will now and again ask to visit the ancestors, or you may honour them any night yourself: the spirits of the dead come out to greet the living, everyone who comes is happier, and the spirits are gone by morning.', size: [3, 3], cost: { wood: 12, stone: 45, belief: 20 }, buildTime: 220, builders: 3, workers: 0, placeable: true },
  pyre: { key: 'pyre', name: 'Funeral Pyre', description: 'A raised stone hearth ringed with blocks, where the dead are burned. With a pyre built, the village carries each islander who dies here: the fire is lit as they pray, and their ashes are kept in an urn in the graveyard (or given to the wind without one). Without a pyre, the dead are buried.', size: [3, 3], cost: { wood: 30, stone: 12, belief: 0 }, buildTime: 90, builders: 2, workers: 0, placeable: true },
  graveyard: { key: 'graveyard', name: 'Graveyard', description: 'A walled garden of rest with an arched gate, a path to a shrine and rows of plots either side. When an islander dies they are carried here and laid in the next plot under a headstone; with a Funeral Pyre, it keeps urns of their ashes instead. Holds sixteen.', size: [8, 8], cost: { wood: 24, stone: 50, belief: 15 }, buildTime: 420, builders: 4, workers: 0, placeable: true },
  palace: { key: 'palace', name: 'Tlatoani’s Palace', description: 'The ruler’s palace, twice the size of the Great Hall: a raised sandstone platform with a grand serpent stair, a red-columned portico under golden frets, a garden courtyard with a pool, and the throne hall crowned with a great sun. From the throne the Tlatoani issues one decree at a time for the whole island: Build Together, Bountiful Harvest or Honour the Gods.', size: [14, 14], cost: { wood: 140, stone: 220, belief: 60, carvedStone: 60 }, buildTime: 1800, builders: 10, workers: 0, placeable: true },
  greathall: { key: 'greathall', name: 'Great Hall', description: 'A raised stone hall under a striped canopy, with fire braziers and a bronze bell. Seats up to 100 islanders on its benches; when a jaguar is spotted the bell rings and everyone runs to the hall or home for sanctuary.', size: [7, 7], cost: { wood: 70, stone: 60, belief: 20 }, buildTime: 720, builders: 5, workers: 0, placeable: true },
  herbalist: { key: 'herbalist', name: 'Herbalist’s Garden', description: 'An adobe shelter with drying herbs and clay pots. Processes one delivered herb bundle into one medicine every three game minutes. Medicine supplies automatic treatment at Healing Centres.', size: [4, 4], cost: { wood: 30, stone: 18, belief: 0 }, buildTime: 210, builders: 3, workers: 0, placeable: true },
  herbalgarden: { key: 'herbalgarden', name: 'Herbal Garden', description: 'A small garden of multicoloured medicinal plants. Two islanders tend and harvest its raised beds, then carry herbs to a completed Herbalist’s Garden for processing into medicine.', size: [3, 3], cost: { wood: 14, stone: 8, belief: 0 }, buildTime: 120, builders: 2, workers: 2, placeable: true },
  healer: { key: 'healer', name: 'Healing Centre', description: 'A walled sandstone courtyard with four beds and a herb table under a striped awning. The sick and the injured come here to be cared for: cure them with food before their time runs out.', size: [5, 5], cost: { wood: 40, stone: 30, belief: 0 }, buildTime: 300, builders: 3, workers: 0, placeable: true },
  kennel: { key: 'kennel', name: 'Dog Kennel', description: 'A timber-and-adobe dog house with a shaded run. Village dogs sleep here, raise puppies and bark the alarm when a jaguar comes near. Each kennel holds up to 3 dogs.', size: [2, 2], cost: { wood: 18, stone: 6, belief: 0 }, buildTime: 90, builders: 2, workers: 0, placeable: true },
  smokehouse: { key: 'smokehouse', name: 'Smokehouse', description: 'Smokes raw fish and meat over a slow fire: 4 raw become 7 preserved (burns a little wood). Also stores food.', size: [3, 3], cost: { wood: 20, stone: 10, belief: 0 }, buildTime: 150, builders: 2, workers: 1, foodCap: 40, placeable: true },
  butcher: { key: 'butcher', name: 'Slaughterhouse & Animal Yard', description: 'Workers collect penned pigs, goats and chickens, bring them here, then prepare meat for delivery. Pens keep animals alive until a completed, working slaughterhouse is available.', size: [4, 3], cost: { wood: 22, stone: 6, belief: 0 }, buildTime: 180, builders: 3, workers: 1, placeable: true },
  pigpen: { key: 'pigpen', name: 'Pig Pen', description: 'A wattle-fenced yard with a thatched sty, a muddy wallow and troughs. Captured pigs and goats led home on a leash are kept here; workers collect them for meat only after a working Slaughterhouse is complete.', size: [5, 5], cost: { wood: 24, stone: 6, belief: 0 }, buildTime: 140, builders: 2, workers: 0, placeable: true },
  chickenpen: { key: 'chickenpen', name: 'Chicken Pen', description: 'A fenced, straw-strewn yard with a raised thatched coop, nest boxes, perches and feeders. Captured chickens are carried here to scratch and peck. A completed Slaughterhouse is needed before workers can collect them for meat.', size: [5, 5], cost: { wood: 22, stone: 4, belief: 0 }, buildTime: 130, builders: 2, workers: 0, placeable: true },
  woodstore: { key: 'woodstore', name: 'Wood & Stone Store', description: 'Stores wood and stone. Logs stack up as it fills.', size: [3, 2], cost: { wood: 16, stone: 0, belief: 0 }, buildTime: 100, builders: 2, workers: 0, woodCap: 120, placeable: true },
  grainstore: { key: 'grainstore', name: 'Food Store', description: 'Stores grain, fruit, meat and fish. Baskets fill visibly.', size: [2, 2], cost: { wood: 18, stone: 4, belief: 0 }, buildTime: 110, builders: 2, workers: 0, foodCap: 140, placeable: true },
  warroom: { key: 'warroom', name: 'Warrior Lodge', description: 'Trains Jaguar and Eagle warriors who patrol the island.', size: [3, 3], cost: { wood: 30, stone: 30, belief: 15 }, buildTime: 300, builders: 3, workers: 0, placeable: true },
  jetty: { key: 'jetty', name: 'Fishing Jetty', description: 'Wooden pier into the shallows. Builds canoes and fishing boats.', size: [2, 2], cost: { wood: 24, stone: 0, belief: 0 }, buildTime: 150, builders: 2, workers: 3, placeable: true },
  fishhut: { key: 'fishhut', name: 'Fisherman’s Hut', description: 'A small thatched home on stilts over the shallows, with nets, baskets and a canoe tied alongside. Houses 2 islanders, and fishers move in first. Build it in shallow coastal water with its front facing the shore.', size: [2, 2], cost: { wood: 18, stone: 0, belief: 0 }, buildTime: 80, builders: 2, workers: 0, housing: 2, placeable: true },
  bannersun: { key: 'bannersun', name: 'Sun Banner', description: 'A tall red banner with a cream sun and stepped border, on a stone-footed pole. Decoration: islanders walk past it.', size: [1, 1], cost: { wood: 4, stone: 1, belief: 0 }, buildTime: 12, builders: 1, workers: 0, placeable: true },
  bannereagle: { key: 'bannereagle', name: 'Eagle Banner', description: 'A cream banner with red fret borders and a turquoise eagle, hung between two poles. Decoration.', size: [1, 1], cost: { wood: 5, stone: 1, belief: 0 }, buildTime: 12, builders: 1, workers: 0, placeable: true },
  bannerteal: { key: 'bannerteal', name: 'Turquoise Banner', description: 'A turquoise banner with a cream sun-wheel and tassels. Decoration.', size: [1, 1], cost: { wood: 4, stone: 1, belief: 0 }, buildTime: 12, builders: 1, workers: 0, placeable: true },
  pennants: { key: 'pennants', name: 'Pennant Pole', description: 'A lashed timber pole flying three triangular pennants in red, turquoise and gold. Decoration.', size: [1, 1], cost: { wood: 4, stone: 0, belief: 0 }, buildTime: 10, builders: 1, workers: 0, placeable: true },
  featherbanner: { key: 'featherbanner', name: 'Feather Banner', description: 'A ceremonial red banner crowned with bright feathers. Decoration for temples and plazas.', size: [1, 1], cost: { wood: 5, stone: 1, belief: 2 }, buildTime: 14, builders: 1, workers: 0, placeable: true },
  paperflags: { key: 'paperflags', name: 'Paper Flags', description: 'Five cut-paper flags in purple, orange, gold and pink, each with a skull and flowers cut out of it, strung between two rope-bound posts. Decoration for the Ancestor Altar and the streets round it.', size: [3, 1], cost: { wood: 6, stone: 2, belief: 0 }, buildTime: 14, builders: 1, workers: 0, placeable: true },
  flagstring: { key: 'flagstring', name: 'String of Flags', description: 'Small flags in red, turquoise, cream and gold strung between two posts. Decoration for markets and streets.', size: [3, 1], cost: { wood: 6, stone: 2, belief: 0 }, buildTime: 14, builders: 1, workers: 0, placeable: true },
  watchtower: { key: 'watchtower', name: 'Watchtower', description: 'A tall closed timber lookout on a stone footing, with a torch burning on its roof at night. It needs nobody to man it: arrows fly from its windows at jaguars and alligators that come close.', size: [2, 2], cost: { wood: 30, stone: 16, belief: 0 }, buildTime: 240, builders: 3, workers: 0, placeable: true },
};

/** Watchtowers: how far they shoot, how often, and how hard predators are to bring down. */
export const DEFENCE = {
  range: 13,
  /** Seconds between arrows, and the arrow's speed (world units a second). */
  reload: 2.4,
  arrowSpeed: 20,
  /** Chance an arrow flies true. */
  accuracy: 0.8,
  /** Arrows it takes to bring one down (each hit sends it running). */
  jaguarHits: 3,
  gatorHits: 2,
  /** Seconds before a replacement arrives: a new jaguar swims in from far out at sea, a new alligator moves into the swamp. */
  respawn: [150, 300] as [number, number],
};

/** New settlers arriving by canoe once the village has room and food to spare. */
export const SETTLERS = {
  /** Seconds (game time) between possible arrivals. */
  interval: [150, 260] as [number, number],
  /** Free beds and food needed before a canoe comes. */
  minFreeBeds: 2,
  minFood: 15,
};

/** Stone paths laid with the Build menu's path tool. */
export const PATHS = {
  /** Stone per paved cell. */
  stonePerCell: 1,
  /** Dirt paths are free: villagers just clear and tread the ground. */
  dirtCost: 0,
  /** Walking speed bonus on a dirt path, as a share of the stone path bonus. */
  dirtSpeedShare: 0.6,
  /** Brush radius in cells (about two cells wide). */
  radius: 0.85,
  /** Wood per rope bridge deck cell. */
  bridgeWood: 2,
  /** Wood per cell of water canal (the channel is lined with posts and wattle). */
  canalWood: 1,
  /** Restore grass: brush radius in cells (a little wider than a path). */
  regrassRadius: 1.5,
};

/** Adobe homes grow in place: tier 1–4 are house levels 2–5. */
/**
 * Belief bubbles (after Godus): the belief a building's people bring gathers in a purple bubble
 * over it, to be tapped and collected; a full bubble stops filling until it is. Once the Great
 * Temple stands, they collect themselves.
 */
export const BELIEF_BUBBLE = {
  /** A full bubble over a home: this much per bed, times the home's own multiplier below. */
  homeCapPerBed: 6,
  /** Homes earn and hold more as they're improved: a hut, then the Family House's tiers 1–4. */
  homeTierMult: [1, 1.2, 1.4, 1.65, 1.9],
  /** Temples: per tier. The Great Temple, the Tribal Fire, the Bonfire and the Observatory: fixed. */
  templeCapPerTier: 40,
  greatTempleCap: 60,
  campfireCap: 30,
  bonfireCap: 25,
  observatoryCap: 25,
  /** The Observatory's stargazers, while it is staffed (per second). */
  observatoryPerSecond: 0.02,
  /** Below this share of full, no bubble shows yet. */
  showFrom: 0.04,
  /** With the Great Temple, bubbles collect themselves once this full. */
  autoAt: 0.5,
  /** Taps this close together (seconds) climb the scale into a tune; a pause starts it again. */
  melodyGap: 1.6,
};

export const HOMES = {
  housing: [4, 7, 12, 16],
  /** Cost to reach each tier (index = target tier). */
  upgradeCost: [
    { wood: 0, stone: 0, belief: 0 },
    { wood: 0, stone: 0, belief: 0 },
    { wood: 30, stone: 26, belief: 0 },
    { wood: 45, stone: 45, belief: 10 },
    { wood: 60, stone: 70, belief: 25 },
  ],
  upgradeTime: [0, 0, 240, 300, 360],
};

export const TEMPLE = {
  /** The village's Belief from happy islanders, multiplied by its best working temple's tier (none: 1);
   *  a Great Temple adds greatBelief on top. The temple is the big step up in Belief. */
  beliefFactor: [1, 2.5, 3.2, 4],
  greatBelief: 1,
  upgradeCost: [
    { wood: 0, stone: 0, belief: 0 },
    { wood: 0, stone: 0, belief: 0 },
    { wood: 40, stone: 90, belief: 60 },
    { wood: 70, stone: 180, belief: 150 },
  ],
  upgradeTime: [0, 0, 600, 900],
  prayBelief: 0.06,
  greatPrayerSeconds: 300,
  greatBeliefCapTiers: 12,
};

/** Per farm type: growth speed multiplier, grain per harvest, lowest seasonal growth, crop label. */
export const FARM_TYPES: Partial<Record<BuildingKey, { grow: number; yield: number; seasonFloor: number; crop: 'veg' | 'maize' | 'chinampa' | 'herbs'; label: string }>> = {
  farm: { grow: 1.35, yield: 12, seasonFloor: 0, crop: 'veg', label: 'Beans and squash' },
  maizefarm: { grow: 0.85, yield: 28, seasonFloor: 0, crop: 'maize', label: 'Maize' },
  herbalgarden: { grow: 1.0, yield: 4, seasonFloor: 0.35, crop: 'herbs', label: 'Medicinal herbs' },
  chinampa: { grow: 1.6, yield: 18, seasonFloor: 0.85, crop: 'chinampa', label: 'Chinampa crops' },
};
export const isFarm = (k: BuildingKey): boolean => k in FARM_TYPES;

/** A trade: goods loaded at the dock, and what the boat brings back. */
export interface TradeOffer {
  id: string;
  give: Partial<Record<ResourceKey, number>>;
  get: Partial<Record<ResourceKey, number>>;
}

/** Trade Dock boats and the bargains on offer (more goods and materials will join this list). */
export const TRADE = {
  boatCost: { wood: 40, stone: 10, belief: 0 },
  boatBuildSeconds: 40,
  maxBoats: 2,
  /** Seconds a boat is away over the horizon trading (plus the sail out and back). */
  voyageSeconds: 55,
  /** Sailing speed, and how far beyond the pier end the boats moor (so hulls clear the T-end). */
  boatSpeed: 3,
  berthOut: 1.1,
  offers: [
    { id: 'wood-stone', give: { wood: 20 }, get: { stone: 12 } },
    { id: 'stone-wood', give: { stone: 20 }, get: { wood: 26 } },
    { id: 'grain-fish', give: { grain: 20 }, get: { fish: 16 } },
    { id: 'fish-grain', give: { fish: 16 }, get: { grain: 20 } },
    { id: 'fruit-meat', give: { fruit: 20 }, get: { meat: 10 } },
    { id: 'wood-fruit', give: { wood: 24 }, get: { fruit: 18 } },
    { id: 'meat-belief', give: { meat: 10 }, get: { belief: 25 } },
    { id: 'stone-belief', give: { stone: 30 }, get: { belief: 20 } },
  ] as TradeOffer[],
  /** Goods traders talk about but that aren't on the market yet. */
  comingSoon: ['Obsidian', 'Cacao', 'Cotton', 'Quetzal feathers', 'Jade', 'Copper'],
  /**
   * Foreign trade boats that now and then sail in to a finished Trade Dock with a few bargains,
   * accepted from the dock's card. Only one visits at a time; visitors aren't saved.
   */
  visitors: {
    /** Game seconds between visits (20-40 minutes), and how long they stay moored (4-6 minutes). */
    every: [1200, 2400] as [number, number],
    stay: [240, 360] as [number, number],
    /** Seconds allowed for sailing away before they are taken as gone. */
    leave: 400,
    /** Bargains per visit; seconds they linger once every deal is done. */
    deals: [1, 3] as [number, number],
    leaveAfterDeals: 6,
    /** They ask for goods the village has at least minGive of: this share of its stock (5..maxGive). */
    minGive: 8,
    giveShare: [0.15, 0.35] as [number, number],
    maxGive: 60,
    /** Rough worth of each good, and how much better than fair their offers are. */
    values: { wood: 1, stone: 1.4, grain: 1, fruit: 1, meat: 1.8, fish: 1.2, belief: 1.4 } as Record<ResourceKey, number>,
    rate: [1.1, 1.45] as [number, number],
    /** Seconds before trying again if no sea route to the dock was found. */
    retry: 60,
    homes: ['Cozumel', 'Xicalango', 'Tulum', 'Chetumal', 'Potonchan', 'Cempoala', 'Champoton', 'Coatzacoalcos', 'Naco', 'Tamuin', 'the Jade Coast', 'the Cloud Isles', 'the Salt Lagoons', 'the Cacao Shore'],
  },
};

/** Precious goods kept apart from the stores: pearls for trading, herbs and spices for healing. */
export type GoodKey = 'pearls' | 'herbs' | 'spices' | 'medicine' | 'carvedstone' | 'gunpowder' | 'fireworks';
export const GOOD_KEYS: GoodKey[] = ['pearls', 'herbs', 'spices', 'medicine', 'carvedstone', 'gunpowder', 'fireworks'];
export const GOODS: Record<GoodKey, { name: string; one: string; value: number }> = {
  pearls: { name: 'Pearls', one: 'pearl', value: 14 },
  herbs: { name: 'Herbs', one: 'bundle of herbs', value: 6 },
  carvedstone: { name: 'Carved Stone', one: 'carved stone block', value: 4 },
  medicine: { name: 'Medicine', one: 'dose of medicine', value: 10 },
  spices: { name: 'Spices', one: 'pouch of spices', value: 8 },
  gunpowder: { name: 'Gunpowder', one: 'jar of gunpowder', value: 30 },
  fireworks: { name: 'Fireworks', one: 'firework', value: 12 },
};

/**
 * Gunpowder and fireworks. Voyagers may bring home gunpowder from abroad (rarely, and only once
 * they have sailed a few times); after that it can be bought for pearls at a Trade Dock, a few jars
 * a day, and a Firemaker's Workshop turns it into fireworks for celebrations.
 */
export const FIREWORKS = {
  /** Chance a returning voyage carries gunpowder before it is discovered, and after. */
  findFirst: 0.2,
  findAgain: 0.08,
  /** Jars brought home the first time, and on later finds. */
  firstJars: 3,
  againJars: [1, 2] as [number, number],
  /** Seconds of work to pack one jar of gunpowder into fireworks, and how many it makes. */
  batchSeconds: 90,
  perJar: 3,
  /** Most fireworks kept in store. */
  cap: 30,
  /** Fireworks used by one display, and rockets sent up for each. */
  perShow: 3,
  rocketsPer: 4,
  /** A display cheers the village a little. */
  mood: 0.05,
};

/** Rare goods sold for pearls at a Trade Dock, each once it has been discovered. More can join later. */
export interface RareOffer { key: GoodKey; pearls: number; perDay: number; note: string }
export const RARE_GOODS: RareOffer[] = [
  { key: 'gunpowder', pearls: 6, perDay: 3, note: 'Black powder from distant shores. A Firemaker packs it into fireworks.' },
];

/** Pearls: oyster shells washed up on the beaches (picked up by villagers or tapped), and now and then one in a fishing catch. */
export const PEARLS = {
  /** Game seconds between shells washing up, most lying on the beaches at once, and how long one lasts before the tide takes it back. */
  every: [55, 120] as [number, number],
  maxShells: 4,
  shellLife: 360,
  /** A villager passing this close picks it up. */
  pickRadius: 0.7,
  /** Chance a fishing boat's catch holds a pearl. */
  fishChance: 0.12,
};

/**
 * The voyage ship: one big ship, built at a Trade Dock, that the player loads with goods and sends
 * off beyond the edge of the map with a crew. Out there the voyage meets storms, raiders, markets
 * and islands; it comes back (or doesn't) with chickens, herbs, spices and goods.
 */
export const VOYAGE = {
  shipCost: { wood: 80, stone: 24, belief: 0 },
  buildSeconds: 60,
  /** Villagers who sail with it, and how many adults must stay at home. */
  crew: 2,
  minHome: 2,
  /** Game seconds away beyond the horizon. */
  seconds: [170, 280] as [number, number],
  speed: 3.2,
  /** Least worth of cargo worth sending, and how many of each good a +/- click moves. */
  minValue: 18,
  step: { wood: 10, stone: 10, grain: 10, fruit: 10, meat: 5, fish: 10, pearls: 1, herbs: 1, spices: 1, medicine: 1, carvedstone: 1 } as Record<string, number>,
  /** What the cargo is worth abroad, and how much better than fair a voyage does. */
  values: { wood: 1, stone: 1.4, grain: 1, fruit: 1, meat: 1.8, fish: 1.2, pearls: 14, herbs: 6, spices: 8, medicine: 10, carvedstone: 4 } as Record<string, number>,
  rate: [1.25, 1.7] as [number, number],
  /** Worth of a chicken brought home, and the most chickens one voyage brings. */
  chickenValue: 4,
  maxChickens: 6,
  /** Things that happen out there: how many per voyage, and the odds of each. */
  events: [1, 3] as [number, number],
  odds: { storm: 0.24, raiders: 0.16, market: 0.2, winds: 0.14, becalmed: 0.12, isle: 0.14 } as Record<string, number>,
  /** A storm can be calmed from afar (Belief) within this many seconds of the news; if not, the odds of losing the ship. */
  calmCost: 35,
  calmWindow: 35,
  stormLoss: 0.3,
  raidLoss: 0.18,
  /** Chance raiders carry off one of the crew. */
  raidCrew: 0.3,
  places: ['Cozumel', 'Xicalango', 'Tulum', 'Chetumal', 'Potonchan', 'the Jade Coast', 'the Cloud Isles', 'the Cacao Shore', 'the Salt Lagoons', 'the Turtle Keys'],
};

/** Village comforts: evening gatherings at bonfires, wells and roasted meat. */
/**
 * Pelicans and herons. Numbers follow the habitat (beach and rock resting places for pelicans,
 * wading shallows for herons) but are capped so wildlife stays an occasional sight.
 * Performance: one small instanced mesh per body part for all birds; off-screen birds skip
 * posing; reactions to people/dogs run ~3 times a second, spot searches only when a bird
 * decides to move (sampling ~10 candidates).
 */
export const WATERBIRDS = {
  pelicans: [3, 9] as [number, number],
  herons: [2, 5] as [number, number],
  /** Herons keep this far apart (two may share a wetland, never crowd it). */
  heronSpacing: 12,
  /** Deepest water a heron wades into (below the sea surface). */
  wadeDepth: 0.22,
  pelicanSpeed: 3.0,
  heronSpeed: 2.2,
  /** Seconds for a bird to go from full to starving; hunts begin below 'hungry'. */
  hungerSeconds: 260,
  hungry: 0.5,
  /** Catch odds for a pelican dive and a heron strike; how far a heron can reach. */
  pelicanCatch: 0.45,
  heronCatch: 0.4,
  strikeReach: 0.62,
  /** Chance a hungry pelican goes after a canoe that's netting rather than a school. */
  followCanoe: 0.35,
  /** Villagers: noticed at alertRange, flee at fleeRange; relocate up to this far. */
  alertRange: 5,
  fleeRange: 3,
  relocate: 25,
  /** Active hours (they settle down at dusk and stay quiet until morning). */
  wake: 5.8,
  settle: 18.4,
};

/** Sea turtles: a handful per island (more with more beach), slow on land, graceful in water. */
export const TURTLES = {
  count: [5, 9] as [number, number],
  crawlSpeed: 0.09,
  swimSpeed: 0.45,
  restSeconds: [60, 200] as [number, number],
  /** Seconds between breaths (they rise to the surface). */
  breathEvery: [35, 80] as [number, number],
  /** Chance, at each wander point, that a swimming turtle heads for a beach to haul out. */
  comeAshore: 0.08,
};

/** Swampland: low jungle basins far from the village, with pools of dark water. */
export const SWAMP = {
  count: 2,
  radius: [7, 11] as [number, number],
  awayFromVillage: 32,
  /** How deep pools are dug below the ground, and how much the wet mud sinks. */
  poolDepth: 0.6,
  mudDepth: 0.06,
};

/** Alligators: uncommon ambush predators that never leave the swamp. */
export const ALLIGATORS = {
  perSwamp: [1, 2] as [number, number],
  max: 4,
  /** Lunges at a villager or dog this close to the water's edge where it lies in wait. */
  lungeRange: 2.2,
  lungeSpeed: 5,
  /** Seconds before it can strike again. */
  cooldown: 70,
  /** Odds a lunge connects, and that a villager it catches is killed (else injured). */
  hitChance: 0.45,
  killChance: 0.2,
};

/** Village dogs: companions, and the first line of defence against jaguars. */
export const DOGS = {
  perKennel: 3,
  /** Hard ceiling on the whole village's dogs, however many kennels. */
  maxTotal: 12,
  /** Two stray dogs adopt the village when its first kennel is finished. */
  foundingDogs: 2,
  /** Breeding: food spent, time until the puppy is born, then a rest before the next litter. */
  breedFood: 12,
  gestation: 45,
  breedCooldown: 150,
  /** Seconds for a puppy to grow up. */
  puppyGrow: 300,
  /** Food each adult eats per minute (puppies half). A long hungry spell and a dog wanders off for good. */
  foodPerMinute: 0.35,
  starveLeave: 240,
  /** Dogs smell a jaguar from much farther away than villagers can see one. */
  detect: 17,
  /** Barking rallies other dogs within this range. */
  rally: 20,
  /** How far dogs stray from the village: guards stay close, free-roamers explore and follow hunters. */
  guardRange: 14,
  roamRange: 30,
  followRange: 45,
  walkSpeed: 0.9,
  runSpeed: 3.0,
  /** An injured dog limps for this long. */
  injuredTime: 120,
  /** Chance an adult dog attaches itself to a household. */
  attachChance: 0.65,
};

/** Jaguars: rare jungle predators that sometimes stalk the village. */
export const JAGUARS = {
  count: 2,
  /** Seconds between hunts (a jaguar grows hungry, then heads for the village); halved at night. */
  huntEvery: [260, 480] as [number, number],
  prowlSpeed: 0.7,
  stalkSpeed: 1.05,
  chargeSpeed: 3.3,
  retreatSpeed: 3.0,
  /** Villagers only notice a jaguar this close (dogs sense it much farther). */
  villagerNotice: 5.5,
  chargeRange: 7,
  pounceRange: 0.8,
  /** Gives up the stalk after this long. */
  stalkTime: 70,
  /** Gives up a charge after this long (its prey is somewhere it can't get to). */
  chargeTime: 25,
  /** Making for its den this long, it has lost its way: it turns up there (out of sight, or after twice as long). */
  homeTime: 120,
  /** A caught villager is killed this often (otherwise injured); halved with a dog or warrior close by. */
  killChance: 0.3,
  /** Retreat odds against n dogs: base + perDog * n (capped); warriors count as several dogs. */
  retreatBase: 0.3,
  retreatPerDog: 0.2,
  retreatMax: 0.93,
  warriorAsDogs: 3,
  /** Of the encounters that are not an immediate retreat, the share that become a scuffle (the rest press on). */
  fightShare: 0.6,
  /** A dog lunged at: it escapes, is injured, or is killed. */
  dogEscape: 0.6,
  dogInjured: 0.28,
  /** A dog close to a pouncing jaguar can throw itself in the way this often. */
  interceptChance: 0.4,
  /** Hunts go after islanders out beyond the village; only this share of jaguars are bold enough to come in. */
  boldChance: 0.06,
};

export const COMFORTS = {
  /** Evening hours when villagers gather round a bonfire (before bed). */
  bonfireHours: [18.6, 22.5] as [number, number],
  bonfireSeconds: [30, 55] as [number, number],
  bonfireBelief: 0.035,
  bonfireHappy: 0.006,
  /** Distance (from home or where they are) within which a well cheers villagers up. */
  wellRadius: 16,
  wellHappy: 0.07,
  /** Extra hunger restored and happiness from a meat meal when the village has a firepit. */
  firepitMeal: 0.25,
  firepitHappy: 0.04,
  /** Villagers answering a call to help build: how many and from how far. */
  helpersMax: 6,
  helpersRadius: 45,
};

/** The Great Hall: resting place for idle villagers and sanctuary when danger comes. */
export const GREAT_HALL = {
  /** Idle villagers within this distance may come to rest here (chance per idle decision). */
  restRadius: 45,
  restChance: 0.45,
  restSeconds: [20, 45] as [number, number],
  /** Rest and happiness regained per second sitting in the hall. */
  restGain: 0.012,
  happyGain: 0.004,
  /** Sanctuary: the bell calls everyone within this distance; they stay at least this long. */
  callRadius: 80,
  shelterMin: 18,
  /** A jaguar still counts as a threat while hunting within this distance of the village. */
  threatRadius: 45,
};

/**
 * Sickness and injury. Anyone may fall sick now and then; a jaguar or alligator attack leaves its
 * victim mauled. Either way they stop working and go to a Healing Centre (or rest at home), and
 * die if they are not cured in time. Curing costs food, paid from the Healing Centre's card.
 */
export const HEALTH = {
  /** Chance per islander (adults and children) per game day of falling sick. */
  sickChancePerDay: 0.02,
  /**
   * Nobody falls sick until the village has more than 50 islanders: by then it usually has a
   * herbalist and a Healing Centre to look after them.
   */
  minPopulation: 51,
  /** Chance per game day that a sick islander passes it to each person sharing their home. */
  spreadChancePerDay: 0.3,
  /** A working herbalist's remedies cut the spread to this share. */
  herbalistSpread: 0.4,
  /** How often (game seconds) the sickness rolls are made. */
  checkSeconds: 10,
  /** Game seconds a sick or mauled islander lives without treatment. */
  deathSeconds: 3600,
  /** Where a Healing Centre can't be had (the free island), rest at home mends the unwell this long after they fell ill. */
  homeMendSeconds: 1500,
  /** A warning goes out when this many seconds are left. */
  warnSeconds: 600,
  /** Food to cure each condition. */
  cureFood: { sick: 50, mauled: 100 },
  /** Walking speed while unwell (the mauled also limp). */
  sickSpeed: 0.75,
};

/** Smokehouse batches: raw fish or meat in, more (preserved) food out. */
export const SMOKE = { batchSeconds: 20, input: 4, output: 7, wood: 1 };

export const FARM = {
  growSeconds: 260,
  grainYield: 16,
  harvestSeconds: 10,
  tendBoost: 1.6,
  seasonGrowth: [1.25, 1.0, 0.8, 0.35],
  blessMultiplier: 2.5,
};

export const WARRIOR = {
  trainSeconds: 30,
  cost: { wood: 5, stone: 5, belief: 10 },
  patrolRadius: 30,
  scareRadius: 5,
};

/** How every boat rides the sea and keeps clear of others (fishing boats, canoes, trade boats, visitors). */
export const BOATS = {
  /** Share of the swell height a hull rises and falls by (the sea is drawn flat; the waves are in its shading). */
  bob: 0.16,
  /** Pitch and roll per unit of water slope bow to stern and side to side, and their limit (radians). */
  pitch: 0.85,
  roll: 0.6,
  maxTilt: 0.14,
  /** Moored boats lie in the lee of the pier: this share of the motion. */
  mooredSway: 0.55,
  /** Wake: foam puffs every this far travelled (so it scales with speed), and its overall opacity. */
  wakeSpacing: 0.2,
  wakeOpacity: 0.5,
  /** Seconds between ripple rings round a boat lying still with its net out. */
  rippleEvery: 1.4,
  /** Keeping clear: side gap a boat wants past another hull, look-ahead per unit of speed, hardest avoiding turn (rad/s). */
  clearance: 0.3,
  lookAhead: 1.2,
  avoidTurn: 1.4,
  /** Hulls that touch are pushed this far apart. */
  minGap: 0.06,
  /** Mooring: turn round this far out from the berth (staggered per berth so neighbours don't swing into each other), then back in stern first. */
  approach: 2.2,
  approachStagger: 1.2,
  backSpeed: 0.55,
  pivotSpeed: 1.1,
  /** Sea route cost for water right next to rocks, reefs, piers, bridges and shores (boats keep off them). */
  edgeCost: 0.8,
};

export const JETTY = {
  length: 6,
  boatCost: { wood: 15, stone: 0, belief: 0 },
  boatBuildSeconds: 25,
  maxBoats: 3,
  boatSpeed: 2.6,
  /** Seconds per net cast; boats cast again and again during a trip. */
  netSeconds: 16,
  /**
   * A boat fishes this long (5 minutes) from reaching the grounds, casting again and again as it
   * follows the school, then sails home with the catch.
   */
  fishingSeconds: 300,
  catchPerCast: 2,
  /** Most fish a boat can bring home from one trip (the hold; it keeps fishing out the time). */
  catchPerTrip: 45,
  /** Moored boats lie this far beyond the pier end so their hulls clear the T-end. */
  berthOut: 0.6,
  /** Choosing a school: extra distance a boat will sail rather than work a school with another boat on it. */
  shareCost: 40,
  /** Boats on the same school hold stations this far out round it, spread evenly. */
  stationRadius: 4.5,
  /** Paddling pace keeping station on the school with the net out; after a cast, sail to the new station if it is further than this. */
  followSpeed: 1.2,
  rehop: 4,
};

export const POWERS = {
  sculptCostPerCell: 1,
  sculptRadius: 1.6,
  /** Each power and miracle can be paid in Belief (`cost`) or in pearls (`pearls`, about 1 pearl to 8 Belief). */
  bless: { cost: 30, pearls: 4, radius: 12, duration: 180 },
  rain: { cost: 40, pearls: 5, duration: 120 },
  calm: { cost: 50, pearls: 6 },
  /** Chance, rolled at each dusk, of a thunderstorm that night (x1.4 in autumn). */
  stormChancePerNight: 0.35,
  /** Chance, rolled at each dawn, of a (rarer) daytime storm (x1.4 in autumn). */
  stormChancePerDay: 0.06,
  /** Game seconds after dusk / dawn before a rolled storm arrives (a day is 600 s; night ~200 s). */
  nightStormDelay: [5, 90] as [number, number],
  dayStormDelay: [40, 260] as [number, number],
  /** Storm length in game seconds (at night roughly 3-5 in-game hours). */
  stormDuration: [70, 130] as [number, number],
  /** Game seconds before dusk (and dawn) at which the coming night's (or day's) storm is decided, so it can be forecast. */
  stormRollLead: 300,
  rainChancePerDay: [0.4, 0.2, 0.45, 0.35],
  /** Happiness every islander gains when the player calms a storm. */
  calmHappy: 0.15,
  /** Game seconds between re-calls to shelter while a storm rages (villagers who wandered out go back in). */
  stormRecall: 20,
  /**
   * Miracles that follow fear or love (see economy/Miracles). Each path's three unlock as the
   * Fear-or-love meter fills toward its end (`tiers`). Costs are Belief; cooldowns are game
   * seconds (a day is 600). Fear miracles pay back in the frantic prayer that follows them.
   */
  miracles: {
    tiers: [0.25, 0.5, 0.75] as [number, number, number],
    healrain: { cost: 35, pearls: 4, cooldown: 150, radius: 10, happy: 0.15, cropGrowth: 0.2, seconds: 7 },
    harvest: { cost: 50, pearls: 6, cooldown: 300, radius: 12, bonus: 0.5 },
    rainbow: { cost: 80, pearls: 9, cooldown: 900, seconds: 600, happy: 0.1, mood: 0.1, belief: 2 },
    quake: { cost: 30, pearls: 4, cooldown: 180, radius: 11, damage: 0.35, floor: 0.45, belief: 50, prayDelay: 15, seconds: 4.5 },
    locusts: { cost: 45, pearls: 5, cooldown: 300, radius: 12, seconds: 20, stock: 0.5, belief: 80, prayDelay: 10 },
    volcano: { cost: 90, pearls: 11, cooldown: 1200, rumble: 12, belief: 170 },
  },
};

export const WILDLIFE = {
  chickens: 22,
  pigs: 12,
  goats: 12,
  parrots: 28,
  gulls: 26,
  /** Rough budget of decorative reef fish (schools stop spawning once it's reached). */
  reefFish: 280,
  schools: 4,
  /** Big open-water schools that boats track down: fishing stock per school (gameplay). */
  fishPerSchool: 110,
  /** Fish drawn per deep school at full stock (the school visibly thins as its stock falls). */
  schoolFishShown: 220,
  /** Fish (reef and deep) further than this from the camera are sub-pixel: not drawn or steered. */
  fishDrawDistance: 110,
  /** Radius around the cursor/touch point that scares birds. */
  birdFleeRadius: 6,
  fishFleeRadius: 5,
  chickenFleeRadius: 3,
  birdFleeSpeed: 10,
  birdSettleSeconds: 3.5,
  schoolRegrowPerSecond: 0.02,
  animalRegrowSeconds: 240,
  boids: { separation: 1.6, alignment: 0.8, cohesion: 0.6, sepRadius: 1.4, neighbourRadius: 5 },
};

export type SpeciesKey = 'chicken' | 'pig' | 'goat' | 'tapir';

export interface SpeciesDef {
  name: string;
  /** Population on a medium island. */
  count: [number, number];
  group: [number, number];
  habitat: 'settlement' | 'jungleEdge' | 'hills' | 'jungle';
  wanderSpeed: number;
  fleeSpeed: number;
  /** Distances to islanders: notice (look), step away, run. */
  alertRadius: number;
  avoidRadius: number;
  fleeRadius: number;
  /** Stamina seconds of flight before tiring, and seconds of close pursuit to catch. */
  stamina: number;
  captureTime: number;
  meat: number;
  /** Must be led to a Butcher's pen (otherwise delivered straight to the food store). */
  needsPen: boolean;
  /** How the captured animal is brought home. */
  capture: 'carry' | 'lead' | 'hunt';
  /** Seconds before a consumed animal is replaced in the wild. */
  regrow: number;
  maxSlope: number;
}

/** Land animal species (data-driven: add new livestock here). */
export const SPECIES: Record<SpeciesKey, SpeciesDef> = {
  chicken: { name: 'Chicken', count: [12, 16], group: [2, 5], habitat: 'settlement', wanderSpeed: 0.5, fleeSpeed: 1.9, alertRadius: 1.4, avoidRadius: 0.9, fleeRadius: 0.5, stamina: 2.5, captureTime: 1.2, meat: 3, needsPen: false, capture: 'carry', regrow: 200, maxSlope: 0.4 },
  pig: { name: 'Pig', count: [9, 13], group: [2, 5], habitat: 'jungleEdge', wanderSpeed: 0.45, fleeSpeed: 2.3, alertRadius: 5.5, avoidRadius: 3.6, fleeRadius: 1.8, stamina: 6, captureTime: 2.6, meat: 10, needsPen: true, capture: 'lead', regrow: 300, maxSlope: 0.45 },
  goat: { name: 'Goat', count: [5, 8], group: [2, 4], habitat: 'hills', wanderSpeed: 0.45, fleeSpeed: 1.8, alertRadius: 1.8, avoidRadius: 0.9, fleeRadius: 0.5, stamina: 4, captureTime: 1.4, meat: 8, needsPen: true, capture: 'lead', regrow: 280, maxSlope: 0.75 },
  tapir: { name: 'Tapir', count: [3, 5], group: [1, 2], habitat: 'jungle', wanderSpeed: 0.4, fleeSpeed: 2.5, alertRadius: 9, avoidRadius: 6.5, fleeRadius: 3.5, stamina: 11, captureTime: 5, meat: 18, needsPen: false, capture: 'hunt', regrow: 480, maxSlope: 0.45 },
};

/**
 * Ambient land animals with no part in the economy: never hunted, penned or saved, and placed from
 * the island's seed (so they're the same every load). Sizes are nose to tail in world units (an
 * islander is ~0.62 tall); speeds in world units a second.
 */
export const AMBIENT_FAUNA = {
  /** A small herd of oxen grazing the grassland near the village: slow, and they rarely run. */
  ox: { count: [2, 4] as [number, number], size: [0.86, 0.98] as [number, number], walkSpeed: 0.22, runSpeed: 1.0, range: 5, avoidRadius: 1.3, fleeRadius: 0.7 },
  /** Ducks pottering along the shores of fresh water (rivers, pools, the glade's lake), the first flock nearest the village. */
  duck: { flocks: [2, 3] as [number, number], perFlock: [2, 4] as [number, number], size: [0.2, 0.24] as [number, number], walkSpeed: 0.3, runSpeed: 1.5, range: 1.8, avoidRadius: 1.4, fleeRadius: 0.9 },
};

/** Pink jellyfish drifting in swarms in the shallows off the beaches. */
export const JELLYFISH = {
  swarms: 5,
  perSwarm: [18, 28] as [number, number],
  /** Bell diameter (world units; an islander is ~0.62 tall). */
  size: [0.36, 0.62] as [number, number],
  /** They scatter from the pointer within this distance, and for this long. */
  fleeRadius: 2.8,
  fleeSeconds: 1.6,
  /** Swarm homes: open water this many cells off the beach, and at least this far apart. */
  shore: [2, 7] as [number, number],
  spacing: 24,
  /** Beyond this camera distance they are not drawn (they'd be specks). */
  drawDistance: 140,
};

export const FAUNA = {
  monkeys: [6, 10] as [number, number],
  monkeyGroup: [2, 5] as [number, number],
  /** Longest believable leap between tree canopies. */
  monkeyJump: 4.6,
  /** Village raids: seconds between raids, how far troops roam for food, raiders per raid. */
  monkeyRaidEvery: [75, 150] as [number, number],
  monkeyRaidRange: 70,
  monkeyRaiders: [1, 3] as [number, number],
  /** Food one monkey makes off with, and how long it rummages first. */
  monkeySteal: [3, 6] as [number, number],
  monkeyStealTime: 3.5,
  /** Raiders bolt from the pointer (and warriors) within this range. */
  monkeyFear: 3.6,
  monkeyRunSpeed: 1.5,
  monkeyFleeSpeed: 2.1,
  monkeyMeat: 5,
  /** A lost monkey is replaced by a newcomer after this long. */
  monkeyRespawn: 300,
  toucans: [6, 9] as [number, number],
  gullFlocks: 3,
  gullsPerFlock: [4, 7] as [number, number],
  /** Graduated pointer disturbance for gulls: notice → bank away → scatter. */
  gullNotice: 11,
  gullBank: 6.5,
  gullScatter: 3,
  reefSchools: [11, 15] as [number, number],
  reefSchoolSize: [10, 40] as [number, number],
  /** Beyond this distance from the camera target, animals think less often. */
  lodDistance: 70,
};

export const CRITTERS = {
  crabs: 40,
  crabSize: 1,
  crabFleeRadius: 2.2,
  rays: 14,
  rayFleeRadius: 3,
};

export const MARINE = {
  whales: 2, // Adults; the second is accompanied by a calf.
  /** Whale length in world units (islanders are ~0.62 tall). */
  whaleLength: 11.7,
  whaleSpeed: 1.5,
  /** Cruising depth of the whale's body centre below the surface. */
  swimDepth: 2.55,
  /**
   * Seconds until a whale first comes right up for air (head and back out, a big blow, flukes up
   * as it dives), then a random gap between those per whale (it breathes more quietly between).
   */
  firstRise: 40,
  riseEvery: [70, 130] as [number, number],
  /** Only in deep, open water: seabed below this under the whole run... */
  riseBed: -6.0,
  /** ...and nothing shallower than the deep sea (land, reef shelf) within this of it. */
  riseClear: 8,
  /** Seconds a whale spends swimming out to open water to come up before giving up. */
  riseSeek: 60,
  /** Cruising whales turn away from water shallower than this ahead of them. */
  whaleBed: -5.6,
  /** Seconds until a whale first comes up to breathe (back, blow, dive), then the gap between breaths. */
  firstSurface: 6,
  surfaceEvery: [20, 40] as [number, number],
  pods: 2,
  dolphinsPerPod: 6,
  dolphinLength: 1.15,
  dolphinSpeed: 3.2,
  /** Seconds per porpoising cycle (half leaping, half gliding under). */
  leapPeriod: 3.2,
  leapHeight: 0.85,
};

export const SEA_STACKS = {
  /** How many great sea stacks stand off the exposed coasts. */
  count: [5, 8] as [number, number],
  /** Cells out from the shore they stand, and the least distance between two. */
  offshore: [3, 6] as [number, number],
  spacing: 30,
  /** Radius of the main stack and its height above the sea (world units). */
  radius: [1.6, 2.3] as [number, number],
  height: [3.8, 6.2] as [number, number],
  /** Kept this far beyond the village plain's edge, and off the settlers' canoe route. */
  plainClear: 16,
  canoeClear: 10,
  /** Open water needed straight out to sea from a stack (exposed coast only). */
  exposure: 30,
  /** How high the biggest bursts of white water climb, and the distance within which they play. */
  burstHeight: 8.5,
  viewRange: 150,
};

export const AUDIO = {
  masterVolume: 0.7,
  musicVolume: 0.35,
  ambientVolume: 0.7,
  sfxVolume: 0.8,
  hearingRadius: 45,
};

export const MILESTONES = [
  { id: 'firstHut', text: 'Build your first Hut' },
  { id: 'firstTemple', text: 'Build your first Temple' },
  { id: 'firstFarm', text: 'Plant your first Farm' },
  { id: 'pop10', text: 'Reach 10 islanders' },
  { id: 'pop20', text: 'Reach 20 islanders' },
  { id: 'firstBoat', text: 'Launch a fishing boat' },
  { id: 'firstWarrior', text: 'Train a warrior' },
  { id: 'greatPyramid', text: 'Complete the Great Pyramid' },
];

export const SAVE = {
  key: 'aztlan-isle-save-v7',
  settingsKey: 'aztec-isle-settings-v1',
  tutorialKey: 'aztec-isle-tutorial-v1',
  /** Which kinds of pop-up have already offered to be turned off (each offers once). */
  optOutKey: 'aztec-isle-popup-offers-v1',
};

/** Medicinal gardens supply the existing herb stores; treatment requires a completed garden. */
export const HERBALIST = { processSeconds: 180, medicineCap: 40, sickSeconds: 60, mauledSeconds: 90 };

/** The founding fire, huts and the workshop remain available during the first village stage. */
export const needsStonemason = (key: BuildingKey): boolean => !isDecor(key) && !['ceremony', 'fishhut', 'boatworkshop', 'campfire', 'hut', 'stonemason', 'farm', 'woodstore', 'grainstore', 'jetty', 'pigpen', 'chickenpen', 'torch', 'firepit', 'observatory'].includes(key);
export const masonryCost = (cost: { wood: number; stone: number; belief: number; carvedStone?: number }) =>
  ({ ...cost, ...(cost.stone > 0 ? { carvedStone: cost.carvedStone ?? Math.ceil(cost.stone / 4) } : {}) });
for (const def of Object.values(BUILDINGS)) if (needsStonemason(def.key)) def.cost = masonryCost(def.cost);
export const STONEMASON = {
  batchSeconds: 60, input: 4, output: 2, cap: 200,
  upgrades: [
    { cost: { wood: 40, stone: 40, food: 40, belief: 0 }, time: 300, unlock: 'Temples' },
    { cost: { wood: 70, stone: 80, food: 80, belief: 0 }, time: 420, unlock: 'Great Pyramid upgrades' },
    { cost: { wood: 110, stone: 140, food: 120, belief: 0 }, time: 540, unlock: 'Great Temple' },
  ],
};

/**
 * Decrees issued from Tlatoani's Palace: one is in force at a time, island-wide, while a palace
 * stands; changing it costs Belief.
 */
export type DecreeKey = 'build' | 'harvest' | 'gods';
export const DECREES: Record<DecreeKey, { name: string; text: string; factor: number }> = {
  build: { name: 'Build Together', text: 'Construction and repairs go 25% faster', factor: 1.25 },
  harvest: { name: 'Bountiful Harvest', text: 'Farm harvests yield 25% more', factor: 1.25 },
  gods: { name: 'Honour the Gods', text: 'Happy islanders bring 30% more Belief', factor: 1.3 },
};
export const PALACE_RULES = { decreeCost: 15, firstDecree: 'build' as DecreeKey };

/** An upgrade gated by Observatory research (beside its Stonemason or Boat Workshop requirement). */
export type ResearchUpgrade = 'tradeBoats' | 'templeUpgrade';
export interface ResearchTier {
  name: string;
  text: string;
  /** Buildings that need this tier before they can be placed. */
  unlocks: BuildingKey[];
  upgrades: ResearchUpgrade[];
  /** Capabilities gained, as shown to the player (forecast improvements and the like). */
  gains: string[];
  cost: { wood: number; stone: number; belief: number; food: number };
  /** Seconds of research at full staffing (two priests on duty). */
  time: number;
  /** Settlement stage the village must have reached to start it. */
  stage: number;
}
/**
 * Observatory research: ten tiers, studied in order, one at a time, by the priests of a staffed
 * Observatory. Each gates buildings or upgrades in addition to the existing settlement stages
 * and Stonemason / Boat Workshop requirements (it never replaces them).
 */
export const RESEARCH: ResearchTier[] = [
  { name: 'The Count of Seasons', text: 'The 365-day calendar tells when to plant and when to store.', unlocks: ['maizefarm', 'chinampa', 'smokehouse'], upgrades: [], gains: ['The coming season, shown at the Observatory'], cost: { food: 20, wood: 10, stone: 0, belief: 0 }, time: 120, stage: 3 },
  { name: 'Moon and Herb Lore', text: 'Herbs are planted and gathered by the phases of the moon.', unlocks: ['herbalgarden', 'herbalist', 'healer'], upgrades: [], gains: [], cost: { food: 30, wood: 15, stone: 0, belief: 0 }, time: 180, stage: 4 },
  { name: 'Signs of Fire and Water', text: 'Priests read the smoke and the springs.', unlocks: ['well'], upgrades: [], gains: ['Volcano warnings come earlier (about 5–7 minutes)'], cost: { food: 30, wood: 20, stone: 10, belief: 0 }, time: 240, stage: 4 },
  { name: 'Market Days', text: 'The calendar sets days for exchange.', unlocks: ['market'], upgrades: [], gains: [], cost: { food: 40, wood: 25, stone: 15, belief: 0 }, time: 300, stage: 5 },
  { name: 'Horizon Watch', text: 'Watchers learn the signs of danger on the horizon.', unlocks: ['watchtower', 'kennel'], upgrades: [], gains: [], cost: { food: 40, wood: 30, stone: 20, belief: 0 }, time: 300, stage: 5 },
  { name: 'Council of the Calendar', text: 'The village meets on the days the calendar names.', unlocks: ['greathall'], upgrades: [], gains: [], cost: { food: 50, wood: 40, stone: 30, belief: 0 }, time: 360, stage: 5 },
  { name: 'The Sacred Count', text: 'The 260-day ritual calendar orders worship and war.', unlocks: ['temple', 'warroom'], upgrades: [], gains: [], cost: { food: 60, wood: 40, stone: 40, belief: 20 }, time: 420, stage: 6 },
  { name: 'Star Paths', text: 'Navigators steer by the stars.', unlocks: ['tradedock'], upgrades: ['tradeBoats'], gains: [], cost: { food: 70, wood: 60, stone: 40, belief: 20 }, time: 540, stage: 7 },
  { name: 'The Tribute Calendar', text: 'The ruler counts tribute by the calendar.', unlocks: ['palace'], upgrades: ['templeUpgrade'], gains: [], cost: { food: 90, wood: 80, stone: 80, belief: 40 }, time: 660, stage: 7 },
  { name: 'The Binding of the Years', text: 'The 52-year New Fire ceremony binds the calendars together.', unlocks: ['greattemple'], upgrades: [], gains: ['Storm forecasts also tell how long the storm will last'], cost: { food: 120, wood: 100, stone: 120, belief: 60 }, time: 900, stage: 8 },
];
export const RESEARCH_UPGRADE_LABEL: Record<ResearchUpgrade, string> = { tradeBoats: 'Trade-boat research at the Boat Workshop', templeUpgrade: 'Great Pyramid upgrades' };

/** Observatory staffing, research speed and forecast windows. */
export const OBSERVATORY = {
  /** Research speed with one priest on duty, and with two or more (the cap, however many Observatories). */
  speedOne: 0.6,
  speedFull: 1,
  /** Storm warning: announced once the storm is at most this many game seconds away. */
  stormWindow: 240,
  /** Volcano warning: announced once smoking is at most this many seconds away (its own clock), before and after Signs of Fire and Water. */
  volcanoWindow: 300,
  volcanoWindowEarly: 420,
  /** A forecast is re-announced only if its timing moves by more than this many seconds. */
  retime: 45,
  /** Seconds a priest stays at the sighting post or the stela before choosing again. */
  watchSeconds: 18,
};

export const MARKET = { batch: 8, stallCap: 32, foodReserve: 30, foodPerIslander: 4, woodReserve: 40, stoneReserve: 30 };

export const BOAT_WORKSHOP = {
  upgrades: [
    {cost:{wood:40,stone:16,food:24,belief:0},time:360,unlock:'Larger fishing boats'},
    {cost:{wood:70,stone:30,food:50,belief:20},time:540,unlock:'Trade boats'},
  ],
  largeCost:{wood:28,stone:4,belief:0},
};

/** Game-time storm hazards; two simultaneous fires and four firefighters at most. */
export const BUILDING_FIRE = {
  strikeSeconds: [22, 38] as const, buildingChance: .18, maxFires: 2, firefighters: 2,
  // A healthy unattended building lasts ~60 game seconds in rain/storms (~49 when dry).
  initialStrength: .12, damagePerSecond: .026, wetDamageMultiplier: .85, dryGrowth: .03, wetGrowth: .022,
  waterReduction: .9, retrySeconds: 20,
  // Firefighters carry water from a well to fires this far from it (paces).
  wellReach: 40,
};
