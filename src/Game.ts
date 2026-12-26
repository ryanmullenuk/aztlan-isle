import { FramePacing, MotionWindow, PowerCadence } from './render/FramePacing';
import { WildlifeEncounters, type EncounterKind, type WildlifeEncounter } from './entities/WildlifeEncounters';
import { buildingNotice, QUIET_BUILDINGS } from './ui/buildingNotice';
import { BuildingThumbs } from './render/BuildingThumb';
import { fadeOceanShadows } from './render/OceanShadows';
import { StormFire } from './buildings/StormFire';
import { lodgeLevel } from './buildings/SafetyUpgrades';
import { animalName } from './entities/Animals';
import { buildingSafe } from './buildings/BuildingCondition';
import { snapPlacement, placementSlope } from './buildings/Placement';
import { pickBuilding } from './buildings/Picking';
import { Progression, STAGES, TITLES, BUILD_STAGE } from './economy/Progression';
import { HALL, HEAL, HOUSE_STYLES, type HouseStyle } from './buildings/models';
import { Research } from './economy/Research';
import { Forecaster, type Hazard } from './economy/Forecast';
import { idleForGroup, IdleGroupTap } from './ai/GroupSelection';
import { Volcano, VOLCANO_COST, VOLCANO_HAPPINESS } from './entities/Volcano';
import { Explore } from './render/Explore';
import { WildlifeView, wildlifeBehaviour, type WildlifeSubject } from './render/WildlifeView';
import * as THREE from 'three';
import { haptic, setHaptics } from './ui/Haptics';
import { PathWorkerClient } from './ai/PathWorkerClient';
import { RequestBoard, REQUESTS } from './economy/Requests';
import type { Where } from './ui/where';
import { WORLD, PATHS, BUILDINGS, BuildingKey, CAMERA, ISLANDER, MILESTONES, POWERS, PresetName, RENDER, SAVE, isFarm, SETTLERS, RESEARCH, RESEARCH_UPGRADE_LABEL, TEST_TOOLS, FIXED_HOURS, type FixedTime } from './config';
import { World } from './world/World';
import { cutRiver } from './world/riverCourse';
import { generateIsland, type IslandType } from './world/generator';
import { GameTime, dayFraction } from './world/Time';
import { RNG } from './world/rng';
import { Outcrops } from './terrain/Outcrops';
import { frameShadows, setupShadows } from './render/ShadowLayer';
import { Terrain } from './terrain/Terrain';
import { Sculptor, SculptMode } from './terrain/Sculpt';
import { Water } from './water/Water';
import { Lighting } from './render/Lighting';
import { auroraStrength, SkyBodies } from './render/SkyBodies';
import { Rainbow } from './render/Rainbow';
import { Fireworks } from './render/Fireworks';
import { buildingOperational } from './buildings/BuildingCondition';
import { buyRare, foundFlag, type RareSales } from './economy/RareGoods';
import { chestFor, dayKey, loadChest, saveChest } from './economy/DailyChest';
import { PostFX } from './render/PostFX';
import { CameraRig } from './render/CameraRig';
import { FX, setCanopyFade } from './render/materials';
import { Input } from './ui/Input';
import { UI } from './ui/UI';
import { GARDEN_TOOLS, PAINT_TOOLS, TOOLBAR, TOOLS, ToolId, miracleTool, toolMiracle } from './ui/tools';
import { MIRACLES, Miracles, miracleRadius, type MiracleId } from './economy/Miracles';
import { MiracleFX } from './render/MiracleFX';
import { PlantState, Vegetation, type Plant } from './vegetation/Vegetation';
import { GrassTufts } from './vegetation/GrassTufts';
import { Wildflowers } from './vegetation/Wildflowers';
import { GARDEN, Garden, GardenBrush } from './vegetation/Garden';
import { PeakClouds } from './render/PeakClouds';
import { DriftClouds, DRIFT_CLOUDS } from './render/DriftClouds';
import { Flotsam } from './water/Flotsam';
import { CoastRocks } from './render/CoastRocks';
import { SeaArch } from './water/SeaArch';
import { TubeCoral } from './entities/TubeCoral';
import { Bumblebees } from './entities/Bumblebees';
import { Body, Crowding } from './entities/Crowding';
import { Atmosphere } from './render/Atmosphere';
import { GodHand } from './entities/GodHand';
import type { Grave } from './render/Graves';
import { Flyover } from './render/Flyover';
import { Cinematics } from './render/Cinematics';
import { Letterbox } from './ui/Letterbox';
import { decorativeMotion } from './render/VisualQuality';
import { FoliageReactions } from './render/FoliageReactions';
import { setGroundSeason, setTramplers } from './terrain/groundFx';
import { MorayEels } from './entities/MorayEels';
import { SeaStacks } from './water/SeaStacks';
import { CanopyDrift } from './render/CanopyDrift';
import { Breeze } from './render/Breeze';
import { Economy } from './economy/Economy';
import { BuildingSystem, Building, turnsFreely } from './buildings/Buildings';
import { FX as UPGRADE_FX } from './buildings/Upgrades';
import { upgraded } from './buildings/UpgradeEffects';
import { Pathfinder } from './ai/Pathfinder';
import { Reach } from './ai/Reach';
import { Colony } from './ai/Colony';
import { IslanderRig } from './entities/IslanderRig';
import { Healers } from './ai/Healers';
import { Wildlife } from './entities/Wildlife';
import { Boats } from './entities/Boats';
import { Marine } from './entities/Marine';
import { Octopuses } from './entities/Octopuses';
import { Powers } from './economy/Powers';
import { AudioEngine } from './audio/Audio';
import { PEARL_CARRY_KEY, SaveData, applyRest, applyWorld, islandTypeToLoad, islandGenToLoad, readSave, writeSave } from './world/Save';
import { finishSwamps, generateSwamps } from './world/swamp';
import { growIslets } from './world/islets';
import { softenMapEdge } from './world/mapEdge';
import { shapeWaterfall } from './world/waterfallSite';
import { Bridges } from './buildings/Bridges';
import { TradeFleet, workingUpgrades } from './entities/Trade';
import { GOD_NAME, randomIslandName } from './world/names';
import { FullIsland } from './economy/FullIsland';
import { PearlShop } from './economy/PearlShop';
import { FAUNA, GREAT_HALL, SPECIES, TIME, FIREWORKS, GOODS, RARE_GOODS, WONDER_EFFECT, BELIEF_BUBBLE, isDecor, isWonder, type GoodKey, type WonderKey } from './config';
import { BeliefOrbs } from './render/BeliefOrbs';
import { hasBubble } from './economy/BeliefBubbles';
import { AWAY_PACE } from './economy/Economy';
import { WeddingSystem } from './economy/Weddings';
import { SeasonGoals } from './economy/SeasonGoals';
import { Raids } from './economy/Raids';
import { Passings } from './economy/Passings';
import { Devotion, DEVOTION } from './economy/Devotion';
import { Bathing, BATHE, freshWater } from './ai/Bathing';
import { BloodClouds } from './render/BloodCloud';
import { applyCameraLayout } from './ui/cameraCorner';
import { AncestorNight } from './economy/AncestorNight';
import { LanternNight } from './economy/LanternNight';
import { MONKEY_BASE } from './entities/Monkeys';
import { DOG_BASE, Dogs } from './entities/Dogs';
import { JAG_BASE, Jaguar, Jaguars } from './entities/Jaguars';
import { View } from './render/View';
import { WaterBirds } from './entities/WaterBirds';
import { Butterflies } from './entities/Butterflies';
import { Fireflies, JumpingFish } from './entities/NightLife';
import { MoodMarkers, type MarkerKind } from './render/MoodMarkers';
import { moodOf, type MoodWorld } from './economy/Mood';
import { RareEventSystem } from './economy/RareEventSystem';
import { addLapseFrame, lastLapseDay } from './world/LapseStore';
import { SeaTurtles } from './entities/SeaTurtles';
import { Jellyfish } from './entities/Jellyfish';
import { Alligators } from './entities/Alligators';
import { Defence } from './entities/Defence';
import { Voyages } from './entities/Voyage';
import { BeachPearls } from './entities/Pearls';
import { SwampView } from './water/Swamp';
import { SEA_SURFACE } from './water/Water';
import type { Islander } from './entities/Islander';
import { stripOverscan, viewportSize } from './render/AppViewport';
import { warmLoads, warmShelf } from './render/WarmUp';
import { showRestart } from './ui/Restart';
import { lakeDressing } from './render/LilyPads';
import { LakeFish } from './render/LakeFish';

/** Pearls carried from an island to the next one started from Settings. */

const _pathP = new THREE.Vector3();

/** Give the renderer and overlays the same edge-to-edge app dimensions. */
export function appViewport(): [number, number] {
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const [w, h] = viewportSize(window.innerWidth, window.innerHeight, window.visualViewport?.width, window.visualViewport?.height);
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  overscan = stripOverscan(ios, standalone, w, h, screen.width, screen.height);
  document.documentElement.classList.toggle('standalone-app', standalone);
  document.documentElement.style.setProperty('--app-h', `${h}px`);
  document.documentElement.style.setProperty('--overscan', `${overscan}px`);
  // Controls make room for a camera in a screen corner (the iPhone Duo) without pushing the rest off-centre.
  applyCameraLayout();
  return [w, h];
}

/** How far the game canvas reaches past the page at the top and bottom (see stripOverscan). */
let overscan = 0;

/** The game canvas's drawing size: the page, plus any overscan into an iOS status-bar strip. */
export function canvasSize(): [number, number] {
  const [w, h] = appViewport();
  return [w, h + overscan * 2];
}

export interface GameOptions {
  seed: number;
  preset: PresetName;
  /** Textured islander models (null = procedural figures). */
}

/** Share of the resolution drawn while the camera is moving. */
const MOTION_RES = 0.7;
const FRAME_BUDGET = { low: 30, medium: 42, high: 50, ultra: 55 };

export interface Settings {
  preset: PresetName;
  dof: boolean;
  /** Set once depth of field is opt-in (older saved settings had it on by default). */
  dofOptIn?: boolean;
  dofStrength: number;
  volume: number;
  music: number;
  muted: boolean;
  chatter: boolean;
  /** Badges over islanders who are hungry, tired, sick or worried. */
  moodIcons: boolean;
  wildlifeAlerts: boolean;
  /** Optional explanatory menu hover help and contextual tips. */
  menuInfo?: boolean;
  fps: boolean;
  showMap: boolean;
  /** Drop the graphics preset automatically if the frame rate is too low. */
  autoQuality: boolean;
  shadows: boolean;
  /** Day/night cycle; when off the island stays in warm afternoon light. */
  dayNight: boolean;
  /** Random rain and storms. */
  weather: boolean;
  /**
   * Island movement: trees, bushes, flowers, grass and crops swaying, coral and sea plants
   * swaying, leaves blowing across the ground and spray bursting over the sea rocks. Off holds
   * the scenery still (calmer, and a little lighter on the device).
   */
  motion: boolean;
  /** A short camera move for weddings, temples and other big moments. */
  cinematics: boolean;
  eventFlyover: boolean;
  idleFlyover: boolean;
  /** Chunky pixel-art rendering. */
  pixel: boolean;
  /** Testing (or god mode): buildings and upgrades finish the moment they are placed. */
  instantBuild: boolean;
  /** Pay for powers and miracles with pearls when there are enough (otherwise Belief). */
  payPearls?: boolean;
  /** Testing: the Full Island is open without buying it (turn off to try the unlock). */
  testFullIsland?: boolean;
  /** Testing: hold the clock at dawn, day, dusk or night (unset lets time run). */
  fixedTime?: FixedTime | '';
  /** Share of the preset's resolution actually rendered (auto quality lowers it on slow devices). */
  renderScale: number;
  /** Draw at a lower resolution while the camera moves, sharpening the moment it stops. */
  motionRes: boolean;
  /** Gentle taps on devices with haptics (placing, finishing and upgrading buildings, milestones). */
  haptics: boolean;
  /** Draw at 30 frames a second while the view is still (cooler, longer battery life). */
  batterySaver: boolean;
  /** Which pop-ups show: all, only important ones, or none. */
  popups?: 'all' | 'important' | 'off';
}

/** Minimal interface the UI and colony use for sound (implemented by the audio engine). */
export interface AudioLike {
  sfx(name: string, x?: number, z?: number): void;
}

let bubbleMat: THREE.SpriteMaterial | null = null;
/** A gold speech bubble with an exclamation mark, drawn once. */
function requestBubbleMaterial(): THREE.SpriteMaterial {
  if (bubbleMat) return bubbleMat;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = '#f3d27a'; x.strokeStyle = '#5a3a12'; x.lineWidth = 4;
    x.beginPath(); x.ellipse(32, 27, 25, 21, 0, 0, Math.PI * 2); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(24, 44); x.lineTo(20, 60); x.lineTo(36, 46); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#f3d27a'; x.fillRect(22, 40, 14, 6);
    x.fillStyle = '#5a3a12'; x.font = 'bold 32px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 32, 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  bubbleMat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  return bubbleMat;
}

/** Away at least this long (seconds) before the welcome back card. */
const WELCOME_AFTER = 300;
/** Tilt-shift strength a new game starts with: 5% of the slider (0..2). */
const NEW_GAME_DOF = 0.1;
/** Camera distance beyond which animals stop casting shadows. */
const SMALL_SHADOWS_TO = 70;
/** How far the camera closes in when it starts following an islander. */
const FOLLOW_DISTANCE = 13;

/** Owns the renderer, scene and every system; runs the main loop and routes input to tools. */
/** How far round a smiting the villagers run from it (metres). */
const SMITE_SCATTER = 8;

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly world = new World();
  readonly time = new GameTime();
  readonly rig: CameraRig;
  readonly eco = new Economy();
  terrain: Terrain;
  water: Water;
  bridges: Bridges;
  trade!: TradeFleet;
  /** The voyage ship (built at a Trade Dock) and pearl oysters on the beaches. */
  voyage!: Voyages;
  pearls!: BeachPearls;
  veg: Vegetation;
  tufts: GrassTufts;
  outcrops: Outcrops;
  /** Wildflowers, little ferns and small plants scattered in clumps. */
  flowers: Wildflowers;
  /** The player's planted flowers, bushes and shrubs. */
  garden: Garden;
  clouds: PeakClouds;
  /** High clouds passing below the camera when zoomed out. */
  driftClouds: DriftClouds;
  /** Rock clusters along the rocky coasts, with waves breaking on them. */
  coastRocks: CoastRocks;
  seaStacks: SeaStacks;
  seaArch: SeaArch;
  tubeCoral: TubeCoral;
  breeze: Breeze;
  private canopyDrift: CanopyDrift;
  buildings: BuildingSystem;
  pathfinder: Pathfinder;
  colony: Colony;
  rig3d: IslanderRig;
  /** The white-robed healers of the Healing Centres (scenery, not villagers). */
  healers!: Healers;
  sculptor: Sculptor;
  lighting: Lighting;
  skyBodies: SkyBodies;
  private rainbow = new Rainbow();
  /** Eclipses, comets and stranded whales. */
  rare!: RareEventSystem;
  /** Couples asking to marry, and their weddings. */
  weddings!: WeddingSystem;
  /** A goal for each season (more islanders, stores, food before winter, good cheer). */
  seasonGoals!: SeasonGoals;
  /** Rival raiders from other islands. */
  raids!: Raids;
  /** Elders passing away, their funerals and graves. */
  passings!: Passings;
  /** Lantern Night, once a year after the harvest. */
  lanternNight!: LanternNight;
  ancestors!: AncestorNight;
  /** Islanders swimming for pleasure in the lakes and pools. */
  bathing!: Bathing;
  /** Red clouds in the water where sharks have taken someone. */
  readonly blood = new BloodClouds();
  /** Fear or love: how the islanders see their god. */
  readonly devotion = new Devotion();
  /** Miracles that follow fear or love (set up with the powers). */
  miracles!: Miracles;
  private miracleFX!: MiracleFX;
  private ancestorNightsSeen = 0;
  /** Firework displays over the village. */
  readonly fireworks = new Fireworks();
  /** Rare goods bought from the traders today (saved). */
  rareSales: RareSales = { day: -1, bought: {} };
  /** Badges over the islanders saying how they feel. */
  private moodMarkers = new MoodMarkers();
  private moodIds: { id: number; kind: MarkerKind }[] = [];
  private moodTimer = 0;
  private readonly moodPoints: { x: number; y: number; z: number; seed: number; kind: MarkerKind }[] = [];
  private readonly drawnPeople: Islander[] = [];
  /** Growth time-lapse: this island's key, the last day pictured (null until read), and a picture due this frame. */
  private lapseIsland = '';
  private lapseDay: number | null = null;
  private lapsePending = false;
  private lapseCam = new THREE.PerspectiveCamera(36, 16 / 9, 1, 2000);
  /** Real seconds played since Play (no picture straight away while the clouds part). */
  private playedFor = 0;
  /** Seconds to the next check for today's chest, and the day one was last offered. */
  private chestTimer = 6;
  private chestOffered = '';
  /** Seconds to the next look round the view for sounds (fires, the village, damp ground). */
  private soundScan = .2;
  post: PostFX;
  input: Input;
  ui: UI;
  audio: AudioEngine;
  wildlife: Wildlife;
  dogs!: Dogs;
  waterBirds!: WaterBirds;
  butterflies!: Butterflies;
  bees!: Bumblebees;
  /** The grave waiting for the player to tap its new place. */
  private movingGrave: Grave | null = null;
  /** The way the grave being moved will face (free: any angle). */
  private graveYaw = 0;
  private graveSpin: { x: number; z: number } | null = null;
  hand!: GodHand;
  cinematics!: Cinematics;
  flyover!: Flyover;
  private letterbox!: Letterbox;
  atmosphere!: Atmosphere;
  crowding!: Crowding;
  eels!: MorayEels;
  private fireflies!: Fireflies;
  private jumpingFish!: JumpingFish;
  private flotsam!: Flotsam;
  turtles!: SeaTurtles;
  jellies!: Jellyfish;
  gators!: Alligators;
  swampView!: SwampView;
  jaguars!: Jaguars;
  private foliageReactions=new FoliageReactions();
  defence!: Defence;
  private lastDanger = -999;
  /** The Great Hall bell has called the village to sanctuary; seconds the coast has been clear. */
  private hallAlert = false;
  private hallClear = 0;
  /** Game seconds to the next call back to shelter while a storm rages. */
  private stormRecall = 0;
  boats: Boats;
  marine: Marine;
  /** Octopuses in the shallows. */
  octopuses!: Octopuses;
  encounters: WildlifeEncounters;
  powers: Powers;
  fires: StormFire;
  volcano!: Volcano;
  rng: RNG;
  settings: Settings;

  tool: ToolId = 'select';
  placing: BuildingKey | null = null;
  private placeRot = 0;
  /** Where a held press is turning the building being placed (its centre stays put meanwhile). */
  private spinAt: THREE.Vector3 | null = null;
  /** The free turn (within ±45° of the quarter turn) for pieces that can face any way. */
  private placeYaw = 0;
  explorer?: Explore;
  wildlifeView?: WildlifeView;
  selectedIslander = -1;
  readonly selectedIslanders = new Set<number>();
  private groupTap = new IdleGroupTap();
  selectedBuilding = -1;
  /** Selected land animal (index into wildlife.animals.list), or -1. */
  selectedAnimal = -1;
  followId = -1;
  /** Islanders' requests (see RequestBoard). */
  requests!: RequestBoard;
  /** Speech bubbles over islanders who have asked for something. */
  private requestMarkers = new THREE.Group();
  /** Photo Mode is open (the interface is hidden and the island can only be looked at). */
  photoMode = false;
  /** Photo Mode's chosen light (a time of day), or null for the island's own. */
  photoLight: number | null = null;
  stats = { sculpted: 0, marked: 0, boats: 0, cleared: 0, beliefCollected: 0 };
  /** The purple belief bubbles over homes and temples. */
  private beliefOrbs = new BeliefOrbs();
  /** The belief tune: how far up the scale the next tap goes, and when the last one was. */
  private melody = { step: 0, at: -Infinity };
  private beliefFullWarned = -Infinity;
  milestones = new Set<string>();
  /** Observatory research (village-wide: kept through damage, demolition and rebuilding). */
  readonly research = new Research({
    stage: () => this.progression.stage,
    bypass: () => this.eco.godMode,
    canAfford: (c) => this.eco.canAfford(c),
    spend: (c) => this.eco.spend(c),
  });
  /** Storm and volcano forecasts from a staffed Observatory. */
  readonly forecaster = new Forecaster();
  /** The Full Island purchase: every settlement stage after Village. */
  readonly fullIsland = new FullIsland();
  /** Pearl packs bought from the App Store. */
  readonly pearlShop = new PearlShop();
  readonly progression = new Progression(()=>({buildings:this.buildings.list,population:this.colony.list.length,food:this.eco.food,carved:this.eco.goods.carvedstone,sandbox:this.eco.godMode,milestones:this.milestones,day:this.time?.day??0,cap:this.fullIsland.cap}));
  /** -1, 0 or 1 while a rotate button is held. */
  rotateHold = 0;
  private defaultYaw = 0;
  /** True while it rains (set by the weather system). */
  raining = false;

  private clock = new THREE.Timer();
  private fps = { frames: 0, acc: 0, value: 60 };
  /** The longest frame (ms) in the last few seconds, and the one being measured now: judder shows here, not in the average. */
  private worstFrame = { shown: 0, current: 0, age: 0 };
  private wearTimer = 0;
  private milestoneTimer = 0;
  private hoverPoint: THREE.Vector3 | null = null;
  private brush: THREE.Mesh;
  private harvestDrag = false;
  /** The Select tool's area: the corner the drag began at, while dragging. */
  private areaFrom: { x: number; z: number } | null = null;
  /** The area selected for clearing (its corners and what it holds), shown with its card. */
  areaSel: { x0: number; z0: number; x1: number; z1: number; trees: Plant[]; logs: Plant[]; rocks: Plant[] } | null = null;
  /** The selected area drawn on the ground: a soft fill and a gold outline that follow the land. */
  private areaFill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffd257, transparent: true, opacity: 0.16, depthWrite: false }));
  private areaLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd257, transparent: true, opacity: 0.95, depthTest: false }));
  private preset: PresetName;

  /** Extra per-frame systems registered by later modules (wildlife, boats, powers, audio...). */
  readonly systems: ((realDt: number, dt: number) => void)[] = [];
  onSettingsChanged: ((s: Settings) => void) | null = null;
  powerHandler: ((tool: ToolId, p: THREE.Vector3) => void) | null = null;
  interactHandler: (() => void) | null = null;
  completeHandler: ((b: Building) => void) | null = null;
  boatHandler: ((b: Building) => void) | null = null;
  boatListHandler: (() => { x: number; z: number }[]) | null = null;
  saveHandler: (() => boolean) | null = null;

  constructor(private canvas: HTMLCanvasElement, opts: GameOptions) {
    this.settings = this.loadSettings(opts.preset);
    this.preset = this.settings.preset;
    this.rng = new RNG(opts.seed * 13 + 7);
    const cfg = RENDER.presets[this.preset];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(this.pixelRatio());
    const [cw, ch] = canvasSize();
    this.renderer.setSize(cw, ch, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = RENDER.exposure;
    this.renderer.shadowMap.enabled = this.settings.shadows;
    // PCF with the soft kernel (PCFSoftShadowMap was folded into PCFShadowMap in recent three.js).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // One shadow pass a frame (not one per post-processing pass), and the shadow stand-in layer.
    setupShadows(this.renderer);

    generateIsland(this.world, opts.seed, islandTypeToLoad(), islandGenToLoad());
    // Plants are generated from the untouched island so saved plant states line up.
    this.veg = new Vegetation(this.world, this.preset);
    // Swamps come from the seed and the untouched island too; their pools are dug afterwards,
    // so the trees standing there end up half-drowned in dark water.
    generateSwamps(this.world, opts.seed);
    // Then the outer islets grow into their current shape, with plants of their own.
    this.veg.growIslets(growIslets(this.world));
    this.veg.build();
    // The willow glade's lake: lily pads, lotuses and cattails (newer islands).
    const lake = lakeDressing(this.world);
    if (lake) this.scene.add(lake);
    this.lakeFish = new LakeFish(this.world);
    if (this.lakeFish.mesh) this.scene.add(this.lakeFish.mesh);
    const save = readSave(opts.seed);
    if (typeof save?.wildlifeAlerts === 'boolean') this.settings.wildlifeAlerts = save.wildlifeAlerts;
    if (!save) {
      try { this.eco.godMode = localStorage.getItem(SAVE.key + '-mode') === 'sandbox'; } catch { /* normal mode */ }
    }
    if (save) applyWorld(this.world, save);
    // The waterfall's cliff, basin and rim (after the save, so old saves get them too).
    shapeWaterfall(this.world);
    cutRiver(this.world);
    finishSwamps(this.world);
    // The sea deepens toward the map's edge along a rounded line, so no reef runs into it (old saves too).
    softenMapEdge(this.world, this.veg.plants.filter((p) => p.kind === 'searock' && p.state === PlantState.Alive).map((p) => p.cell));
    this.veg.refreshHeights(0, 0, this.world.N - 1, this.world.N - 1);

    this.rig = new CameraRig(cw / ch, this.world);
    this.scene.fog = new THREE.Fog(RENDER.fogColor, RENDER.fogNear, RENDER.fogFar);
    this.scene.background = new THREE.Color(RENDER.fogColor);

    this.terrain = new Terrain(this.world, cfg.terrainSubdiv);
    this.scene.add(this.terrain.mesh);
    this.scene.add(this.veg.group);
    this.tufts = new GrassTufts(this.world, cfg.vegDensity);
    this.scene.add(this.tufts.group);
    this.flowers = new Wildflowers(this.world, cfg.vegDensity);
    this.scene.add(this.flowers.group);
    this.garden = new Garden(this.world);
    this.garden.sfx = (n, x, z) => this.audio?.sfx(n, x, z);
    this.garden.veg = this.veg;
    this.garden.pay = (belief) => this.eco.spend({ wood: 0, stone: 0, belief });
    this.scene.add(this.garden.group);
    this.clouds = new PeakClouds(this.world);
    this.scene.add(this.clouds.group);
    this.driftClouds = new DriftClouds(opts.seed);
    this.scene.add(this.driftClouds.group);
    this.breeze = new Breeze(this.world, opts.seed);
    this.canopyDrift = new CanopyDrift(this.world);
    this.scene.add(this.breeze.group, this.canopyDrift.mesh);
    // Rocky coasts first: they stamp foam into the sea the water is built from.
    this.coastRocks = new CoastRocks(this.world, opts.seed, this.veg.plants.filter((p) => p.kind === 'searock' && p.state === PlantState.Alive).map((p) => ({ x: p.x, z: p.z })));
    this.scene.add(this.coastRocks.group);
    this.water = new Water(this.world);
    // The surf carries on up the beaches: the terrain reads the sea's coastline field and storm.
    this.water.oceanMat.uniforms.uCloudShade.value = this.driftClouds.shadowMap;
    this.water.oceanMat.uniforms.uShadeScale.value = 0.5 / DRIFT_CLOUDS.span;
    this.terrain.uniforms.uReefBed.value = this.water.heightTex;
    this.terrain.uniforms.uShore.value = this.water.shoreTex;
    this.terrain.uniforms.uStorm = this.water.shared.uStorm;
    this.bridges = new Bridges(this.world);
    this.scene.add(this.bridges.mesh);
    this.scene.add(this.water.group);

    this.buildings = new BuildingSystem(this.world, this.veg, this.eco, this.terrain, this.scene);
    this.scene.add(this.buildings.group);
    this.pathfinder = new Pathfinder(this.world);
    this.colony = new Colony(this.world, this.veg, this.eco, this.buildings, this.pathfinder, this.time, () => this.rng.next());
    this.colony.hooks.notify = (t, at, kind) => this.ui?.toast(t, kind ?? 'info', at);
    this.colony.hooks.sfx = (n, x, z) => this.audio?.sfx(n, x, z);
    this.colony.hooks.viewer = () => {
      const c = this.rig.camera.position, t = this.rig.target;
      return { x: c.x, y: c.y, z: c.z, tx: t.x, tz: t.z, r: this.rig.viewRadius };
    };
    // Islanders' requests: a wish now and then; granting it brings Belief and a happier islander.
    this.requests = new RequestBoard({
      people: () => this.colony.list,
      buildings: () => this.buildings.list,
      byId: (id) => this.buildings.byId(id),
      canBuild: (key) => this.buildings.constructionRequirement(key),
      freeBeds: () => this.buildings.freeBeds,
      sandbox: () => this.eco.godMode,
      // A village that loves its god asks more often (up to two and a half times as often).
      pace: () => 1 + this.devotion.love * 1.5,
    }, () => this.rng.next(), () => this.time.elapsed);
    this.requests.onAsked = (r, who) => {
      this.ui?.dialog.push({
        icon: 'ask', kicker: `${who.name} has a request`, title: `A ${BUILDINGS[r.key].name}, please`, body: r.text, image: this.buildingPicture(r.key),
        benefit: `Build it soon: +${r.belief} Belief and a happier islander`,
        actions: [
          { label: 'Show me', run: () => { if (this.colony.byId(who.id)) { this.focusAt({ x: who.x, z: who.z }); this.select({ islander: who.id }); } } },
          { label: 'Build it', primary: true, run: () => {
            const reason = this.buildings.constructionRequirement(r.key);
            if (reason) this.ui.toast(reason, 'warn');
            else this.startPlacing(r.key);
          } },
        ],
      });
    };
    this.requests.onGranted = (r, who) => {
      this.eco.add('belief', r.belief);
      this.devotion.shift(DEVOTION.wish);
      if (who) who.happy = Math.min(1, who.happy + REQUESTS.happy);
      this.ui?.dialog.forget((d) => d.body === r.text);
      this.ui?.notice({ title: 'Wish granted', line: r.thanks, benefit: `+${r.belief} Belief · ${who?.name ?? 'They'} ${who ? 'is' : 'are'} happier`, icon: 'tick', important: true, kicker: who ? `${who.name} is delighted` : 'A wish' });
      this.audio?.sfx('milestone');
      haptic('medium');
    };
    this.requests.onLapsed = (r) => this.ui?.dialog.forget((d) => d.body === r.text);
    this.requestMarkers.renderOrder = 30;
    this.scene.add(this.requestMarkers);
    // Long route searches run in a background worker where the browser allows it.
    if (typeof Worker === 'function') this.colony.pathWorker = new PathWorkerClient(this.world);
    // Interior of a solid adobe home only. Open structures, doorways and
    // construction sites must never be treated as opaque plots.
    View.blocker = (x, z) => {
      const cell = this.world.cellIndexAt(x, z);
      if (cell < 0) return -Infinity;
      const b = this.world.occ[cell] ? this.buildings.at(cell) : undefined;
      if (b?.key === 'home' && b.complete && !b.ruined && !b.upgrading && b.drop <= 0 && b.group.visible) {
        const [lx, lz] = b.toLocal(x, z);
        if (Math.abs(lx) < .84 && Math.abs(lz + .1) < .66) return b.y + .92;
      }
      return this.world.heightAt(x, z);
    };
    this.rig3d = new IslanderRig();
    // Each foot stands on the ground under it, on slopes and steps.
    this.rig3d.groundAt = (x, z) => this.world.groundY(x, z);
    this.rig3d.floorAt = (isl, x, z) => {
      const task = isl.task;
      if (task && (task.kind === 'hall' || task.kind === 'heal')) {
        const building = this.buildings.byId(task.target);
        if (building) {
          const [lx, lz] = building.toLocal(x, z);
          return building.y + (task.kind === 'hall' ? HALL : HEAL).floorY(lx, lz);
        }
      }
      return isl.floorY ?? isl.y;
    };
    this.healers = new Healers(this.buildings);
    this.scene.add(this.rig3d.group);
    this.sculptor = new Sculptor(this.world, this.terrain, this.water, this.veg, this.eco);
    this.buildings.earnedWorkshopTier = () => this.progression.workshopTier;
    this.buildings.population = () => this.colony?.list.length ?? 0;
    this.buildings.paywall = key => this.progression.paywall(key);
    this.buildings.progressionRequirement = key => this.progression.requirement(key) || this.research.requirement(key) ||
      (key === 'firemaker' && !this.found('gunpowder') ? 'Rare discovery: voyagers must first bring gunpowder home' : '');
    this.buildings.progressionUpgrade = b => this.progression.upgradeRequirement(b) ||
      (b.key === 'temple' ? this.research.upgradeRequirement('templeUpgrade') : b.key === 'boatworkshop' && b.tier === 2 ? this.research.upgradeRequirement('tradeBoats') : '');
    this.buildings.recordProgress = event => this.progression.record(event);
    this.buildings.recordPrayer = seconds => this.progression.pray(seconds);
    this.buildings.onComplete = (b) => this.onBuildingComplete(b);
    this.buildings.onRevealed = (b) => this.onBuildingRevealed(b);
    this.buildings.onLanded = (b) => this.onFoundationLanded(b);
    this.buildings.instantBuild = () => (TEST_TOOLS || (this.islandName.toUpperCase() === GOD_NAME && this.fullIsland.unlocked)) && this.settings.instantBuild;
    this.fullIsland.tester = () => TEST_TOOLS && this.settings?.testFullIsland !== false;
    this.fullIsland.onChange = () => this.onFullIslandChange();
    this.pearlShop.credit = (n) => this.addSavedPearls(n);
    this.pearlShop.onHeld = () => this.ui?.toast('Your pearls are safe with the App Store, but couldn’t be saved to your island yet. Close and reopen the game to receive them.', 'warn');
    this.pearlShop.onGranted = (n) => {
      this.ui.notice({ title: `${n} pearls are yours`, line: 'Added to your island’s treasure', benefit: 'Spend them on powers, miracles, rushing builds and rare goods', icon: 'star', important: true, kicker: 'Pearls' });
      this.audio?.sfx('milestone');
      haptic('success');
      this.ui.closePearlAd();
    };
    this.pearlShop.onChange = () => this.ui?.onShopChange();
    // The app tells the page about purchases that arrive by themselves (both kinds).
    if (typeof window !== 'undefined') (window as unknown as { aztlanStore: (s: object) => void }).aztlanStore = (s) => { this.fullIsland.apply(s); this.pearlShop.receive(s); };
    void this.fullIsland.refresh();

    this.lighting = new Lighting(this.scene, cfg.shadowSize);
    // Morning mist over water and valley floors, and shafts of low sun among the trees.
    this.atmosphere = new Atmosphere(this.world, this.preset);
    this.scene.add(this.atmosphere.group);
    this.skyBodies = new SkyBodies();
    this.scene.add(this.skyBodies.group, this.rainbow.mesh, this.moodMarkers.group, this.fireworks.points, this.beliefOrbs.group);
    this.fireworks.onSound = (n, x, z) => this.audio?.sfx(n, x, z);
    this.rare = new RareEventSystem(this);
    this.weddings = new WeddingSystem(this);
    this.seasonGoals = new SeasonGoals(this);
    this.raids = new Raids(this);
    this.passings = new Passings(this);
    this.scene.add(this.passings.graves.group);
    this.lanternNight = new LanternNight(this);
    this.scene.add(this.lanternNight.lanterns.points);
    this.ancestors = new AncestorNight(this);
    this.scene.add(this.blood.group);
    let swimNews = -Infinity;
    this.bathing = new Bathing({
      world: this.world,
      people: () => this.colony.list,
      walkTo: (isl, x, z) => this.colony.walkTo(isl, x, z),
      fair: () => this.time.hour >= BATHE.hours[0] && this.time.hour < BATHE.hours[1] && this.time.seasonIndex !== 3 && this.powers.state === 'clear',
      swam: (isl) => {
        // Refreshed: happier, and the village is a little brighter for it.
        isl.happy = Math.min(1, isl.happy + BATHE.happy);
        this.colony.moodBoost += BATHE.mood;
        isl.think = 0;
        if (this.time.elapsed - swimNews > 240) {
          swimNews = this.time.elapsed;
          this.ui?.toast(`${isl.name} climbs out of the water after a swim, happier for it.`, 'info', { x: isl.x, z: isl.z });
        }
      },
    }, () => this.rng.next());
    this.scene.add(this.ancestors.ghosts.group);
    const seaAngle = Math.atan2(this.world.seaDir.z, this.world.seaDir.x);
    this.lighting.eveningAzimuth = seaAngle + Math.PI;

    // Compose the default view: sea lower-left, highlands upper-right, sun behind the scene at upper-right.
    const m = this.world.meadow;
    const yaw = (3 * Math.PI) / 4 - seaAngle;
    this.rig.jumpTo(m.x + this.world.seaDir.x * 7, m.z + this.world.seaDir.z * 7, CAMERA.startDistance, yaw);
    this.defaultYaw = yaw;

    this.wildlife = new Wildlife(this.world, this.veg);
    this.scene.add(this.wildlife.group);
    this.boats = new Boats(this.world, this.water, this.buildings, this.colony, this.eco, this.wildlife, this.veg);
    this.scene.add(this.boats.group);
    this.trade = new TradeFleet(this.world, this.water, this.buildings, this.eco, this.boats);
    this.trade.fame = () => this.fame;
    this.trade.population = () => this.colony.list.length;
    this.scene.add(this.trade.group);
    this.voyage = new Voyages(this.world, this.buildings, this.eco, this.boats, this.colony);
    this.scene.add(this.voyage.group);
    this.pearls = new BeachPearls(this.world);
    this.scene.add(this.pearls.group);
    this.dogs = new Dogs(this.world, this.buildings, this.eco);
    this.jaguars = new Jaguars(this.world);
    this.dogs.jaguars = this.jaguars;
    this.jaguars.dogs = this.dogs;
    this.scene.add(this.dogs.meshes.group, this.jaguars.meshes.group);
    this.boats.blockCells(this.wildlife.coral.cells());
    // Rocks along the coast: boats keep a hull's width off them (canoes caught on them before).
    this.boats.blockCells(this.coastRocks.boatCells());
    // A few great sea stacks off the exposed coasts (clear of the reefs); boats steer round them.
    const reefs = [...this.wildlife.coral.patches.map((p) => ({ x: p.x, z: p.z, r: p.r + 1 })), ...this.veg.plants.filter((p) => p.kind === 'reef' || p.kind === 'searock').map((p) => ({ x: p.x, z: p.z, r: 1.2 }))];
    this.seaStacks = new SeaStacks(this.world, opts.seed, reefs);
    this.seaStacks.refreshWater(this.water);
    this.scene.add(this.seaStacks.group);
    this.boats.blockCells(this.seaStacks.cells());
    // A great sea arch off the main island's coast: boats steer round the rock and sail under it.
    const taken = [...reefs, ...this.coastRocks.sites.map((r) => ({ x: r.x, z: r.z, r: r.r + 0.8 })), ...this.seaStacks.sites.flatMap((s) => [s.main, ...s.rocks].map((r) => ({ x: r.x, z: r.z, r: r.r + 1.5 })))];
    this.seaArch = new SeaArch(this.world, opts.seed, taken);
    this.seaArch.refreshWater(this.water);
    this.scene.add(this.seaArch.group);
    this.boats.blockCells(this.seaArch.cells());
    // Purple tube coral in the shallows and round the rocks standing in the sea.
    const seaRocks = [
      ...this.veg.plants.filter((p) => p.kind === 'searock').map((p) => ({ x: p.x, z: p.z, r: 0.7 * p.scale })),
      ...this.coastRocks.sites.map((r) => ({ x: r.x, z: r.z, r: r.r })),
      ...this.seaStacks.sites.flatMap((s) => [s.main, ...s.rocks].map((r) => ({ x: r.x, z: r.z, r: r.r }))),
      // A many-coloured coral garden round the feet of the sea arch.
      ...this.seaArch.coralSpots(),
    ];
    this.tubeCoral = new TubeCoral(this.world, seaRocks);
    // Moray eels in holes among the reefs and sea rocks, ducking back in when a boat passes.
    this.eels = new MorayEels(this.world, [...this.wildlife.coral.patches.map((p) => ({ x: p.x, z: p.z })), ...seaRocks.map((r) => ({ x: r.x, z: r.z }))]);
    this.eels.threats = () => this.boats.list.map((b) => ({ x: b.x, z: b.z }));
    this.scene.add(this.eels.group);
    this.scene.add(this.tubeCoral.group);
    // The sea stacks and arch block their cells now: clear the seabed decoration from under them.
    this.wildlife.seabed.refresh(0, 0, this.world.N - 1, this.world.N - 1);
    this.sculptor.onTerrainChanged=(x0,z0,x1,z1)=>this.refreshHabitats(x0,z0,x1,z1);
    this.water.updateHeight(0, 0, this.world.N - 1, this.world.N - 1);
    for (const site of this.seaArch.surfSites()) this.seaStacks.addSurf(site);
    for (const i of this.seaArch.landCells()) this.veg.clearArea(i % this.world.N, (i / this.world.N) | 0, 1, 1);
    this.marine = new Marine(this.world, this.water);
    this.scene.add(this.marine.group);
    this.octopuses = new Octopuses(this.world);
    this.scene.add(this.octopuses.group);
    this.waterBirds = new WaterBirds(this.world, this.veg.plants.filter((p) => p.kind === 'searock').map((p) => ({ x: p.x, z: p.z })));
    this.scene.add(this.waterBirds.meshes.group);
    this.butterflies = new Butterflies(this.world, this.veg.plants.filter((p) => p.kind === 'flowerbush' || p.kind === 'bush'), Math.round(110 * cfg.vegDensity), this.flowers.blooms());
    this.scene.add(this.butterflies.mesh);
    // Bumblebees buzzing round the flowering bushes by day.
    this.bees = new Bumblebees(this.world, this.veg.plants.filter((p) => p.kind === 'flowerbush'));
    this.scene.add(this.bees.group);
    this.fireflies = new Fireflies(this.world, Math.round(70 * cfg.vegDensity));
    this.flotsam = new Flotsam(this.world);
    this.scene.add(this.flotsam.group);
    this.jumpingFish = new JumpingFish(this.world, this.water);
    this.wildlife.sharks.onStrike = (x, z, heading) => {
      if (!this.settings.motion || this.powers.state === 'storm') return;
      const eye = this.rig.camera.position;
      if ((eye.x-x)**2 + (eye.z-z)**2 > 55**2) return;
      this.jumpingFish.feedingBurst(x, z, heading, this.preset === 'low' ? 2 : this.preset === 'medium' ? 3 : 4);
    };
    this.jumpingFish.onSplash = (x, z, landing) => {
      this.audio.sfx('splash', x, z);
      this.marine.contactSpray(x, z, landing ? 10 : 6);
    };
    this.scene.add(this.fireflies.points, this.jumpingFish.group);
    this.turtles = new SeaTurtles(this.world, SEA_SURFACE);
    this.scene.add(this.turtles.meshes.group);
    this.jellies = new Jellyfish(this.world, this.water);
    this.scene.add(this.jellies.mesh);
    this.swampView = new SwampView(this.world, this.water.shared);
    this.scene.add(this.swampView.group);
    this.gators = new Alligators(this.world);
    // One rule for them all: no walking through rocks, buildings or each other (see Crowding).
    this.hand = new GodHand(this.world, {
      sharks: () => this.wildlife.sharks.sharks,
      jellies: () => this.jellies.spots(),
      splash: (x, z, big) => this.marine.splash(x, z, big ? 16 : 9, big ? 2.6 : 1.8, 0.35),
      release: (isl) => this.colony.cancelTask(isl),
      taken: (isl, by) => {
        // Thrown into the sea and caught before reaching the shore.
        this.marine.splash(isl.x, isl.z, 14, 2.2, 0.4);
        if (this.selectedIslander === isl.id) this.select(null);
        this.devotion.shift(DEVOTION.drowned);
        // A shark leaves nothing but a red cloud in the water: no body, no funeral.
        if (by === 'shark') {
          this.blood.spawn(isl.x, SEA_SURFACE, isl.z);
          this.passings.lost(isl, { kicker: 'Taken by a shark', line: `${isl.name} was thrown into the sea and taken by a shark before reaching the shore.` });
          return;
        }
        this.passings.take(isl, { kicker: 'Stung by jellyfish', line: `${isl.name} was thrown into the sea among the jellyfish, and was stung and drowned before reaching the shore.` });
      },
      freed: (isl, swam) => {
        // Shaken, not hurt: a knock to their happiness, and the village has seen what you can do.
        isl.happy = Math.max(0, isl.happy - 0.15);
        this.colony.moodBoost -= 0.01;
        this.devotion.shift(DEVOTION.thrown);
        if (swam) this.ui?.toast(`${isl.name} swam back to shore, shaken but unharmed.`);
      },
    });
    this.crowding = new Crowding(this.world);
    {
      type B = Body & Record<string, unknown>;
      const A = this.wildlife.animals, livestock: Record<string, number> = { chicken: 0.09, pig: 0.2, goat: 0.17, tapir: 0.3 };
      this.crowding.add({ list: () => A.list, radius: (b) => (livestock[(b as B).sp as string] ?? 0.15) * (((b as B).scale as number) ?? 1), skip: (b) => !(b as B).alive || !!(b as B).heldBy });
      this.crowding.add({ list: () => A.ambient, radius: (b) => ((b as B).sp === 'ox' ? 0.36 : 0.09) });
      this.crowding.add({ list: () => this.dogs.list, radius: (b) => 0.13 * (((b as B).scale as number) ?? 1), skip: (b) => ['dead', 'sleep', 'hide', 'fight'].includes((b as B).state as string) });
      this.crowding.add({ list: () => this.wildlife.critters.crabs, radius: () => 0.07 });
      this.crowding.add({ list: () => this.jaguars.list, radius: () => 0.24, skip: (b) => ['dead', 'fight'].includes((b as B).state as string) });
      this.crowding.add({ list: () => this.gators.list, radius: (b) => 0.3 * (((b as B).scale as number) ?? 1), skip: (b) => (b as B).state === 'dead' });
      const ashore = (b: Body) => ['rest', 'crawl', 'exit'].includes((b as B).state as string);
      const shell = (b: Body) => 0.24 * (((b as B).scale as number) ?? 1);
      this.crowding.add({ list: () => this.turtles.list, radius: shell, skip: (b) => !ashore(b) });
      this.crowding.add({ list: () => this.turtles.list, radius: shell, skip: ashore, water: true });
      this.crowding.add({ list: () => this.wildlife.critters.rays, radius: () => 0.3, water: true });
    }
    this.scene.add(this.gators.meshes.group);
    this.defence = new Defence(this.world, this.buildings);
    this.scene.add(this.defence.mesh);
    this.powers = new Powers(this.eco, this.buildings, this.lighting, this.water, this.time, () => this.rng.next());
    // Falling rain is left out of the sea's mirror: streaks do not belong in a reflection.
    for (const o of this.powers.group.children) if ((o as THREE.LineSegments).isLineSegments) this.water.reflection?.exclude(o);
    this.scene.add(this.powers.group);
    this.powers.onKindness = (kind) => this.devotion.shift(DEVOTION[kind]);
    this.devotion.onChange = (now, was) => {
      const worse = ['Terrified', 'Fearful', 'Respectful', 'Devoted', 'Adoring'].indexOf(now) < ['Terrified', 'Fearful', 'Respectful', 'Devoted', 'Adoring'].indexOf(was);
      const line: Record<string, string> = {
        Terrified: 'The islanders are terrified of you. They toil without rest, and without joy.',
        Fearful: worse ? 'The islanders have come to fear you: they work harder, but they are less happy.' : 'The islanders still fear you, though less than they did.',
        Respectful: worse ? 'The islanders’ love has cooled to plain respect.' : 'The islanders’ fear has eased into respect.',
        Devoted: worse ? 'The islanders are still devoted to you, though less than they were.' : 'The islanders have come to love you: they are happier, and their Belief flows more freely.',
        Adoring: 'The islanders adore you. Belief pours from their contented homes.',
      };
      this.ui?.toast(line[now], worse && now !== 'Respectful' ? 'warn' : 'milestone');
    };
    this.setupMiracles();
    this.fires = new StormFire(this.world, this.veg, this.eco, this.buildings, this.colony, () => this.rng.next());
    this.scene.add(this.fires.group);
    this.audio = new AudioEngine();
    if (this.world.waterfall) this.audio.waterfall = { x: this.world.waterfall.x, y: this.world.waterfall.bottomY, z: this.world.waterfall.z };
    this.audio.watch(this);
    this.connectSystems();

    if (save) this.loadFrom(save);
    this.volcano = new Volcano(this.world, save?.volcano);
    this.scene.add(this.volcano.group);
    // The volcano and the sea arch are permanent landmarks: the ground under them can't be sculpted.
    this.sculptor.protectedAt = (x, z) => this.seaArch.covers(x, z) || (this.volcano.group.visible &&
      Math.hypot(x - this.volcano.x, z - this.volcano.z) < this.volcano.radius + 0.8);
    // Rock breaking through the land: crags in the cliffs, bedrock on the rocky hills.
    this.outcrops = new Outcrops(this.world, (x, z) => this.seaArch.covers(x, z) ||
      (this.volcano.group.visible && Math.hypot(x - this.volcano.x, z - this.volcano.z) < this.volcano.radius + 2));
    this.outcrops.setUltra(this.preset === 'ultra');
    this.scene.add(this.outcrops.group);
    if (this.volcano.group.visible) {
      const [cx, cz] = this.world.cellOf(this.volcano.x, this.volcano.z);
      // Clear only the steep core; preserve the forest against the planted foothills.
      for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
        if (dx * dx + dz * dz < 26) this.veg.clearArea(cx + dx, cz + dz, 1, 1);
      }
    }

    this.brush = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false })
    );
    this.brush.renderOrder = 30;
    this.brush.visible = false;
    this.scene.add(this.brush);
    this.areaFill.visible = this.areaLine.visible = false;
    this.areaFill.renderOrder = 4;
    this.areaLine.renderOrder = 6;
    this.scene.add(this.areaFill, this.areaLine);

    // The water mirrors the lie of the land: ground, trees, rocks, buildings and boats, in simple
    // shapes. Small life, effects, markers and everything on the seabed stay out, so a fresh
    // mirror can be drawn for every frame the view moves. (Nothing left out may hold a light:
    // a changing number of lights rebuilds every shader.)
    this.water.excludeFromMirrors(...[
      this.lakeFish.mesh, this.tufts.group, this.flowers.group, this.garden.group, this.breeze.group, this.canopyDrift.mesh,
      this.clouds.group, this.driftClouds.group, this.atmosphere.group, this.skyBodies.group, this.rainbow.mesh, this.rare.comet.mesh,
      this.requestMarkers, this.moodMarkers.group, this.beliefOrbs.group, this.blood.group, this.ancestors.ghosts.group,
      this.rig3d.group, this.wildlife.group, this.dogs.meshes.group, this.jaguars.meshes.group, this.pearls.group,
      this.eels.group, this.tubeCoral.group, this.octopuses.group, this.waterBirds.meshes.group, this.butterflies.mesh,
      this.bees.group, this.fireflies.points, this.jumpingFish.group, this.turtles.meshes.group, this.jellies.mesh,
      this.gators.meshes.group, this.flotsam.group, this.miracleFX.group, this.brush, this.areaFill, this.areaLine,
    ].filter((o): o is NonNullable<typeof o> => !!o));
    this.water.simplifyMirrors((on) => this.veg.simplifyForMirror(on));

    this.post = new PostFX(this.renderer, this.scene, this.rig.camera);
    this.post.applyPreset(this.preset);
    this.post.setSize(cw, ch);

    this.input = new Input(canvas, this.rig, {
      // In Photo Mode the island can only be looked at: taps and tools do nothing.
      onTap: (x, y) => { if (!this.photoMode) this.onTap(x, y); },
      onPress: (x, y) => { if (!this.photoMode) this.oceanPress(x, y); },
      // The god's hand: drag from an islander to pick them up; let go to throw.
      wantsGrab: (x, y) => this.grabbable(x, y) !== null,
      onGrabStart: (x, y) => this.grabStart(x, y),
      onGrab: (x, y) => this.grabMove(x, y),
      onGrabEnd: () => this.hand.release(),
      wantsPlacementDrag: () => !!this.placing && !this.photoMode,
      onPlacementDrag: (x,y) => {this.touchPlacement=true;this.onHover(x,y);},
      wantsHoldRotate: () => (!!this.movingGrave && !!this.passings.graves.ghostAt) || (!!this.placing && !this.photoMode && this.placing !== 'jetty' && this.placing !== 'tradedock' && !!this.hoverPoint),
      onHoldRotateStart: (x, y) => { if (this.movingGrave) this.graveSpin = this.passings.graves.ghostAt; else this.spinStart(); void x; void y; },
      onHoldRotate: (x, y) => { if (this.movingGrave && this.graveSpin) this.spinGrave(x, y); else this.spinTo(x, y); },
      onHoldRotateEnd: () => { if (this.movingGrave) this.graveSpin = null; else this.spinEnd(); },
      onCancel: () => this.cancel(),
      wantsToolDrag: () => !this.photoMode && (this.tool === 'area' || this.tool === 'raise' || this.tool === 'lower' || this.tool === 'flatten' || this.tool === 'harvest' || PAINT_TOOLS.includes(this.tool)),
      onToolDragStart: (x, y) => this.toolDrag(x, y, true),
      onToolDrag: (x, y) => this.toolDrag(x, y, false),
      onToolDragEnd: () => this.toolDragEnd(),
      onHover: (x, y) => { if (!this.photoMode) this.onHover(x, y); },
      onKey: (e) => { if (this.photoMode) { if (e.key === 'Escape') this.ui.photo.close(); } else this.onKey(e); },
      onInteract: () => this.interactHandler?.(),
      pick: (x, y) => this.pickGround(x, y),
    });

    this.ui = new UI(this);
    // The tour uses actual island landmarks and live animal positions.
    this.flyover = new Flyover(this.rig, index => {
      const w = this.world, m = w.meadow;
      const coast = { x: m.x + w.seaDir.x * (m.r + 9), z: m.z + w.seaDir.z * (m.r + 9) };
      const route = [m, w.glade ?? coast, this.volcano.group.visible ? this.volcano : m, ...w.islets, coast];
      return route[index % route.length];
    }, () => this.wildlifeSubjects(true), () => this.settings.dayNight && this.lighting.overcast < .55 &&
      auroraStrength(this.world.seed, this.time.day, this.time.t) > .35, active => {
        document.body.classList.toggle('flyover', active);
        this.input.clear();
        this.cursorActive = false;
        if (!active && this.awaitingFire && !this.boats.arriving && !this.placing) this.promptCampfire();
      });
    this.cinematics = new Cinematics(this.rig, {
      enabled: () => !this.flyover.active && this.settings.cinematics !== false && (this.settings.motion || this.settings.eventFlyover),
      aerial: () => this.settings.eventFlyover,
      onRequest: subject => { if (this.settings.cinematics) this.flyover.event(subject); },
      canPlay: () => !this.input.touching && !this.input.navigating && !this.ui.menuOpen && !this.introFollow && !this.photoMode && !this.awaitingFire && !this.placing && !this.moving && !this.explorer?.active && !this.wildlifeView?.active && !this.ui.tutorialOpen && !this.ui.dialog.showing,
      onStart: () => {
        if (this.settings.eventFlyover) document.body.classList.add('flyover');
        this.letterbox.show();
      },
      onEnd: () => {
        document.body.classList.remove('flyover');
        this.letterbox.hide();
      },
    });
    // Consume the wake-up press before it can select, grab or issue a world action.
    const wake = (e: Event) => {
      const touring = this.flying;
      this.flyover.interrupt();
      if (touring && this.cinematics.playing) this.cinematics.skip();
      if (touring && e.type !== 'pointermove') {
        e.stopImmediatePropagation();
        if (e.cancelable) e.preventDefault();
      }
    };
    for (const name of ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const)
      window.addEventListener(name, wake, { capture: true, passive: false });
    window.addEventListener('blur', () => this.flyover.interrupt());
    document.addEventListener('visibilitychange', () => this.flyover.interrupt());
    this.letterbox = new Letterbox(() => this.cinematics.skip());
    this.encounters = new WildlifeEncounters({
      start: (kind, avoidBoat) => this.startEncounter(kind, avoidBoat),
      dismiss: () => this.ui.dismissAlert('wildlife-encounter'),
      notify: e => {
        if (this.flyover.active) this.flyover.event(() => this.encounterPosition(e));
        this.ui.toast(e.text, 'info', () => this.encounterPosition(e), {
          key: 'wildlife-encounter', label: 'Watch', noFocus: true,
          onView: () => { if (this.encounterPosition(e)) this.toggleWildlife(e.subject); },
        });
      },
    }, save?.encounters);
    if (save) this.fires.announceRestored();
    this.volcano.state.onErupt = () => { if (!this.volcano.state.forced) this.eco.res.belief = Math.max(0, this.eco.res.belief - 75); this.cinematics?.play('eruption', { x: this.volcano.x, z: this.volcano.z, radius: 14 }); };
    // No lava early on: until the fifth day and a skilled village, the mountain only smokes.
    this.volcano.state.allowErupt = () => this.time.day >= 5 && this.progression.stage >= 3;
    this.volcano.roofAt = cell => this.fires.roofAt(cell);
    this.volcano.onHotImpact = (cell, roll) => this.fires.lavaImpact(cell, roll);
    this.volcano.onWaterImpact = (x, z) => this.water.disturb(x, z, .7);
    this.volcano.notify = message => this.ui.toast(message, 'warn', () => ({ x: this.volcano.x, z: this.volcano.z }));
    // A new game (or a save from before anyone landed) starts with the arrival canoe.
    if (this.colony.list.length === 0) this.beginSettlement();
    else if (!this.buildings.hasCampfire) this.awaitingFire = true;
    fadeOceanShadows(this.scene, this.lighting.contactSun);
    this.applySettings();
    if (save) this.ui.toast('Welcome back. Your island was restored.');
    window.addEventListener('resize', () => this.resize());
  }

  // ---------------- Setup ----------------

  /** Wire the later systems (wildlife, boats, powers, audio, saving) into the colony, buildings and UI. */
  private connectSystems(): void {

    this.colony.hooks.penCount = (b) => this.wildlife.penCount(b);
    const A = this.wildlife.animals;
    this.colony.hooks.wildChicken = (x, z, r) => A.nearestWild('chicken', x, z, r);
    A.onEggs = (n) => this.eco.add('meat', n);
    this.colony.hooks.reserveSlaughter=(b,i,blocked)=>A.reserveSlaughter(b,i,blocked);
    this.colony.hooks.collectSlaughter=(id,i)=>A.collectSlaughter(id,i);
    this.colony.hooks.finishSlaughter=(id,i)=>A.finishSlaughter(id,i);
    this.colony.hooks.cancelSlaughter=(id,i)=>A.cancelSlaughter(id,i);
    const MK = this.wildlife.monkeys;
    MK.onContact=contact=>this.foliageReactions.pulse(contact);
    this.colony.hooks.animalInfo = (id) => {
      if (id >= MONKEY_BASE) return MK.get(id) ? { name: 'Spider monkey', food: true, needsPen: false, mode: 'hunt', meat: FAUNA.monkeyMeat } : null;
      const a = A.get(id);
      if (!a || !a.alive) return null;
      const d = SPECIES[a.sp];
      return { name: d.name, food: true, needsPen: d.needsPen, mode: d.capture, meat: d.meat };
    };
    this.colony.hooks.animalPos = (id) => {
      if (id >= MONKEY_BASE) {
        const m = MK.get(id);
        return m ? { x: m.x, z: m.z, free: true } : null;
      }
      const a = A.get(id);
      return a && a.alive ? { x: a.x, z: a.z, free: a.pen < 0 && !a.heldBy } : null;
    };
    this.colony.hooks.canCapture = (id) => {
      if (id >= MONKEY_BASE) return MK.canHunt(id);
      const a = A.get(id);
      return !!a && A.capturable(a);
    };
    this.colony.hooks.beginChase = (id, isl) => (id >= MONKEY_BASE ? MK.beginChase(id, isl) : A.beginChase(id, isl));
    this.colony.hooks.catchable = (id, isl) => (id >= MONKEY_BASE ? MK.catchable(id, isl) : A.catchable(id, isl));
    this.colony.hooks.grab = (id, isl) => {
      if (id < MONKEY_BASE) return A.grab(id, isl);
      MK.kill(id);
      return 'hunt';
    };
    this.colony.hooks.releaseAnimal = (id) => (id >= MONKEY_BASE ? MK.release(id) : A.release(id));
    this.colony.hooks.putInPen = (id, b) => A.putInPen(id, b);
    this.colony.hooks.consumeAnimal = (id) => (id >= MONKEY_BASE ? MK.kill(id) : A.consume(id));
    // Monkeys raid the food stores in daylight.
    MK.hooks = {
      targets: () => this.buildings.list.filter((b) => b.complete && (b.key === 'grainstore' || b.key === 'smokehouse' || b.key === 'campfire')).map((b) => ({ id: b.id, x: b.door.x, z: b.door.z })),
      steal: (n) => {
        if (this.eco.godMode) return null;
        // They go for fruit and grain first, then whatever else is lying about.
        const order = (['fruit', 'grain', 'fish', 'meat'] as const).filter((k) => this.eco.res[k] >= 1);
        const k = order.find((r) => this.eco.res[r] >= n) ?? order[0];
        if (!k) return null;
        const got = Math.min(n, Math.floor(this.eco.res[k]));
        this.eco.res[k] -= got;
        return { res: k, n: got };
      },
      day: () => !this.time.isNight,
      notify: (msg, at) => this.ui?.toast(msg, 'warn', at),
      guards: () => this.colony.list.filter((i) => i.warrior && !i.hidden).map((i) => ({ x: i.x, z: i.z })),
    };
    // Chickens and goats hang around the settlement.
    A.settlement = () => this.buildings.list.filter((b) => b.complete && b.key !== 'jetty').map((b) => ({ x: b.x, z: b.z }));
    this.colony.hooks.boardBoat = (isl, j) => this.boats.board(isl, j);
    this.boats.onLaunch = () => {
      this.stats.boats++;
    };
    this.boats.sfx = (n, x, z) => this.audio.sfx(n, x, z);
    this.marine.sfx = (n, x, z) => {
      this.audio.sfx(n, x, z);
      if (n === 'splash' && Math.random() < 0.3) this.audio.sfx('whale', x, z);
    };
    this.powers.notify = (t, k) => this.ui?.toast(t, k ?? 'info');
    this.powers.onThunder = (near) => this.audio.sfx(near ? 'thunderclap' : 'thunder');
    this.powers.camera = this.rig.camera;
    this.powers.isOpenSea = (x, z) => this.isOpenSea(x, z);
    this.powers.onStormStart = () => this.stormShelter(true);
    this.powers.onStormEnd = (calmed) => this.stormPassed(calmed);
    this.fires.onStrike = (x, y, z) => this.powers.strikeLand(x, y, z);
    this.fires.onAlert = (b, text) => this.ui?.toast(text, 'warn', () => {
      if (!this.buildings.byId(b.id) || b.fire <= 0) return null;
      return { x: b.x, z: b.z };
    }, { key: `fire:${b.id}`, onView: () => this.select({ building: b.id }) });
    this.colony.hooks.fireJob = isl => this.fires.job(isl);
    this.colony.hooks.fireRouteFailed = (isl, well, fire) => this.fires.routeFailed(isl, well, fire);
    this.colony.hooks.pourWater = b => this.fires.pour(b);
    this.colony.hooks.fireDanger = () => this.hallAlert || this.jaguarThreat();
    this.buildings.onRemove = (b) => {
      this.wildlife.releasePen(b.id);
      if (b.key === 'market') this.trade.removeDock(b);
      if (b.key === 'tradedock') {
        this.trade.removeDock(b);
        this.voyage.removeDock(b);
      }
      if (b.key === 'kennel') this.dogs.onKennelRemoved(b);
    };
    this.trade.notify = (t, at) => this.ui?.toast(t, 'info', at);
    this.voyage.hooks = {
      notify: (m, kind, at) => this.ui?.toast(m, kind ?? 'info', at),
      sfx: (n, x, z) => this.audio?.sfx(n, x, z),
      addChicken: (x, z) => this.wildlife.animals.addChicken(x, z),
      found: (k) => this.found(k),
      discover: (k, n, from) => this.discover(k, n, from),
      visitorOrbs: () => this.trade.visitors.filter((v) => v.state === 'moored' && v.deals.some((d) => !d.taken)).map((v) => ({ x: v.x, z: v.z, dock: v.dock })),
    };
    // Pearls: found on the beaches, or in an oyster in a fishing catch.
    this.pearls.onFound = (who, x, z) => {
      this.eco.goods.pearls += 1;
      this.audio?.sfx('mark', x, z);
      this.ui?.toast(who ? `${who.name} found a pearl in an oyster on the beach!` : 'You found a pearl in an oyster on the beach!', 'info', { x, z });
    };
    this.boats.onPearl = (fisher, x, z) => {
      this.eco.goods.pearls += 1;
      this.ui?.toast(`${fisher ? fisher.name : 'A fisher'} found a pearl in an oyster in the catch!`, 'info', { x, z });
    };
    // Dogs and jaguars.
    const alarm = (x: number, z: number, r: number) => void this.colony.alarm(x, z, r);
    const danger = (j: Jaguar, by: 'dogs' | 'villagers') => {
      // With a Great Hall, its bell rings and the whole village makes for sanctuary.
      const halls = this.buildings.list.filter((b) => b.key === 'greathall' && buildingSafe(b));
      if (halls.length) {
        this.colony.sanctuary(j.x, j.z);
        this.hallClear = 0;
        if (!this.hallAlert) {
          this.hallAlert = true;
          this.lastDanger = this.time.elapsed;
          for (const h of halls) this.buildings.ringBell(h);
          this.audio?.sfx('bell');
          this.ui?.toast('The Great Hall bell is ringing: a jaguar! Everyone is running to the hall or home for sanctuary.', 'warn', () => ({ x: j.x, z: j.z }));
          return;
        }
      }
      if (this.time.elapsed - this.lastDanger < 50) return;
      this.lastDanger = this.time.elapsed;
      this.ui?.toast(by === 'dogs' ? 'The dogs are barking: a jaguar is prowling near the village!' : 'A jaguar! Villagers are running for shelter.', 'warn', () => ({ x: j.x, z: j.z }));
      void j;
    };
    const sfx = (n: string, x: number, z: number) => this.audio?.sfx(n, x, z);
    this.dogs.hooks = {
      villagers: () => this.colony.list,
      byId: (id) => this.colony.byId(id),
      animals: () => this.wildlife.animals.list.filter((a) => a.alive && a.pen < 0 && !a.heldBy).map((a) => ({ x: a.x, z: a.z })),
      alarm, danger, sfx,
      notify: (m, k, at) => this.ui?.toast(m, k ?? 'info', at),
      godMode: () => this.eco.godMode,
      path: (x, z, tx, tz) => this.pathfinder.find(x, z, tx, tz, { goalRadius: 1 }),
      birdNear: (x, z, r) => this.waterBirds.groundedNear(x, z, r),
    };
    // A jaguar alert, a jaguar still prowling, or a storm raging: those in shelter stay in.
    this.colony.hooks.threat = () => this.hallAlert || this.powers.state === 'storm' || this.jaguarThreat();
    this.jaguars.hooks = {
      villagers: () => this.colony.list,
      byId: (id) => this.colony.byId(id),
      alarm, danger, sfx,
      maul: (isl, killed) => this.colony.maul(isl, killed),
      inVillage: (x, z) => this.inVillage(x, z),
      godMode: () => this.eco.godMode,
      arrived: (j) => this.ui?.toast('A jaguar has swum over from the mainland and come ashore to take the empty den.', 'warn', () => ({ x: j.x, z: j.z })),
      lodge: () => lodgeLevel(this.buildings.list),
    };
    const W = this.wildlife;
    this.waterBirds.hooks = {
      people: this.colony.grid,
      dogs: () => this.dogs.list.filter((d) => d.state !== 'dead').map((d) => ({ x: d.x, z: d.z, speed: d.speed })),
      schools: () => W.schools,
      fishNear: (x, z, r) => W.fishNear(x, z, r),
      takeFish: (i) => W.takeFish(i),
      scatterDeep: (x, z, r) => W.scatter(x, z, r),
      reefNear: (x, z, r) => W.reef.nearest(x, z, r),
      reefSchools: () => W.reef.schoolSpots(),
      reefFish: () => W.reef.fish,
      takeReef: (f) => W.reef.take(f),
      scatterReef: (x, z, r) => W.reef.scatter(x, z, r),
      canoes: () => this.boats.fishing(),
      buildings: () => this.buildings.list.map((b) => ({ x: b.x, z: b.z, key: b.key })),
      splash: (x, z, n, sp, r) => this.marine.splash(x, z, n, sp, r),
      waterContact: (x, z, diving) => {
        if (!View.sees(x, SEA_SURFACE, z, 3)) return;
        this.water.disturb(x, z, diving ? 0.46 : 0.28);
        if (!diving) this.marine.contactSpray(x, z, 12);
      },
      sfx,
      seaLevel: SEA_SURFACE,
    };
    this.gators.hooks = {
      people: this.colony.grid,
      dogs: () => this.dogs.list.map((d) => ({ id: d.id, x: d.x, z: d.z, puppy: d.puppy, dead: d.state === 'dead' })),
      bite: (isl, killed) => this.colony.maul(isl, killed, 'an alligator'),
      inVillage: (x, z) => this.inVillage(x, z),
      biteDog: (id, x, z) => {
        const d = this.dogs.byId(id);
        if (d) this.dogs.lungedAt(d, { x, z }, false, 'an alligator');
      },
      splash: (x, z, n, sp, r, y) => this.marine.splash(x, z, n, sp, r, y),
      sfx,
      godMode: () => this.eco.godMode,
    };
    // Watchtowers shoot at jaguars and alligators that come within range.
    type GatorRef = Parameters<Alligators['hitByArrow']>[0];
    this.defence.hooks = {
      quarry: () => [
        ...this.jaguars.targets.map((j) => ({ kind: 'jaguar' as const, ref: j, aimY: j.y + 0.3 * j.scale })),
        ...this.gators.targets.map((g) => ({ kind: 'alligator' as const, ref: g, aimY: g.y + 0.03 })),
      ],
      hit: (kind, ref) => (kind === 'jaguar' ? this.jaguars.hitByArrow(ref as Jaguar) : this.gators.hitByArrow(ref as GatorRef)),
      sfx,
      killed: (kind, at) =>
        this.ui?.toast(
          kind === 'jaguar' ? 'The watchtower has brought down a jaguar! Another will swim over from the mainland in time.' : 'The watchtower has killed an alligator. Another will come down the rivers to the swamp in time.',
          'info',
          () => at,
        ),
    };
    this.colony.onRemoved = (isl) => {
      this.dogs.onVillagerGone(isl.id);
      if (this.selectedIslander === isl.id) this.select(null);
      if (this.followId === isl.id) this.followId = -1;
    };
    this.buildings.styleAt = (x, z) => this.districtAt(x, z)?.style ?? 'village';
    this.buildings.onMoved = (b) => {
      this.wildlife.animals.movePen(b);
      this.tufts.refresh();
      this.flowers.refresh();
    };
    this.completeHandler = (b) => {
      if (b.key === 'farm' || b.key === 'butcher' || b.key === 'pigpen' || b.key === 'chickenpen') this.wildlife.registerPen(b);
      if (b.key === 'kennel') this.dogs.onKennelBuilt(b);
      // The first boat at each jetty is free.
      if (b.key === 'jetty' && b.boats.length === 0) b.boatBuild = 0.001;
    };
    this.buildings.onRebuilt = b => this.completeHandler?.(b);
    this.boatHandler = (b) => {
      if (this.boats.order(b)) this.ui.toast('A new boat is being built at the jetty.');
      else this.ui.toast('Cannot build a boat right now.', 'warn');
    };
    this.boatListHandler = () => this.boats.positions();
    this.powerHandler = (tool, p) => {
      const miracle = toolMiracle(tool);
      if (miracle) { if (this.miracles.cast(miracle, p.x, p.z)) this.saveHandler?.(); }
      else if (tool === 'bless') this.powers.bless(p.x, p.z);
      else if (tool === 'rain') this.powers.summonRain();
      else if (tool === 'calm') {
        const v = this.volcano;
        if (v?.group.visible && v.state.active &&
          (Math.hypot(p.x - v.x, p.z - v.z) < 15 || this.powers.state !== 'storm')) {
          if (v.state.calm(cost => !!this.eco.payPower(cost, POWERS.calm.pearls))) {
            for (const isl of this.colony.list) isl.happy = Math.min(1, isl.happy + VOLCANO_HAPPINESS);
            this.ui.toast('The volcano is calmed. Your islanders feel safer and happier.');
            this.saveHandler?.();
          } else this.ui.toast(`You need ${VOLCANO_COST} Belief or ${POWERS.calm.pearls} pearls to calm the volcano.`, 'warn');
        } else this.powers.calm();
      }
    };
    this.interactHandler = () => this.audio.unlock();
    this.onSettingsChanged = (s) => {
      this.audio.volume = s.volume;
      this.audio.music = s.music;
      this.audio.muted = s.muted;
      this.audio.applyVolumes();
    };
    this.saveHandler = () => {
      if (this.noSave) return false;
      if (writeSave(this)) { this.saveWarned = false; return true; }
      // Say so once, while the player can still do something about it.
      if (this.playing && !this.saveWarned) {
        this.saveWarned = true;
        this.ui?.toast('Your island can’t be saved: this device may be out of storage. Free some space, or use Settings → Copy Island to keep a copy.', 'warn');
      }
      return false;
    };
    // Autosave, and save when the page is hidden or closed. Writing the island takes a moment, so
    // it waits for a pause in touching and moving the view (at most half a minute longer).
    let acc = 0;
    this.systems.push((realDt) => {
      acc += realDt;
      const busy = this.input.touching || this.input.navigating;
      if (acc >= TIME.autosaveSeconds && (!busy || acc >= TIME.autosaveSeconds + 30)) {
        acc = 0;
        this.save();
      }
    });
    // On the title screen a saved island hasn't changed; saving it would only lose the time away.
    const flush = () => { if (this.playing || !this.awaySince) this.save(); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
        flush();
      } else if (this.hiddenAt && this.playing) {
        // Back in the app after a while (a phone often resumes rather than reloads).
        this.returned((Date.now() - this.hiddenAt) / 1000);
        this.hiddenAt = 0;
      }
    });
    window.addEventListener('pagehide', flush);

    const ray = new THREE.Ray();
    const ndc = new THREE.Vector2();
    this.systems.push((realDt, dt) => {
      // Cursor / touch point: birds scatter from the ray, fish and chickens from the ground point.
      const h = this.input.hover;
      let cursorRay: THREE.Ray | null = null;
      if (h.active) {
        const rect = this.canvas.getBoundingClientRect();
        ndc.set(((h.x - rect.left) / rect.width) * 2 - 1, -((h.y - rect.top) / rect.height) * 2 + 1);
        this.ray.setFromCamera(ndc, this.rig.camera);
        ray.copy(this.ray.ray);
        cursorRay = ray;
      }
      // Panning / rotating / pinching the camera must not panic wildlife under the finger.
      const calm = this.input.navigating || !!this.wildlifeView?.active || this.flyover.active;
      this.wildlife.update(dt, { ray: calm ? null : cursorRay, ground: h.active && !calm && this.cursorActive ? this.cursorWorld : null, camTarget: this.rig.target }, this.colony.grid);
      void realDt;
      this.boats.update(dt, this.time.elapsed);
      this.lakeFish.update(this.time.elapsed);
      this.trade.update(dt, this.time.elapsed);
      this.voyage.update(dt, this.time.elapsed);
      this.pearls.update(dt, this.time.elapsed, this.colony.grid);
      this.marine.update(dt, this.rig.target);
      this.octopuses.update(dt, this.boats.traffic());
      this.encounters?.update(dt > 0 ? realDt : 0, this.settings.wildlifeAlerts);
      this.powers.update(dt, realDt, this.rig.target);
      this.fires.update(dt, this.powers.state);
      this.fires.showBars = !this.photoMode;
      this.fires.render(this.time.elapsed, this.rig.camera);
      // Add the gentle gust after weather sets its base wind, without accumulating it.
      FX.uWind.value += this.breeze.strength;
      // Island movement off: nothing sways (the wind still sounds the same).
      const wind = FX.uWind.value;
      if (!decorativeMotion(this.preset,this.settings.motion)) FX.uWind.value = 0;
      const wasRaining = this.raining;
      this.raining = this.powers.raining;
      // A shower clearing in daylight leaves a rainbow out over the sea.
      if (wasRaining && !this.raining) this.rainbow.show();
      this.boats.storm = this.powers.state === 'storm';
      this.terrain.uniforms.uWet.value = this.powers.wetness;
      this.terrain.uniforms.uRainNow.value = this.powers.rainAmt;
      const L = this.audio.listener;
      const tg = this.rig.target;
      const ci = this.world.cellIndexAt(tg.x, tg.z);
      L.x = tg.x;
      L.y = tg.y;
      L.z = tg.z;
      L.zoom = this.rig.cur.dist;
      L.coast = ci >= 0 ? Math.max(0, 1 - this.world.distWater[ci] / 14) : 1;
      L.forest = this.world.sampleField(this.world.forest, tg.x, tg.z);
      L.wind = wind;
      L.night = this.lighting.state.night;
      L.rain = this.powers.rainAmt;
      // Damp ground for the frogs, and fires and busy buildings near the view, every half second.
      this.soundScan -= realDt;
      if (this.soundScan <= 0 && ci >= 0) {
        this.soundScan = 0.5;
        L.damp = Math.max(this.world.sampleField(this.world.swamp, tg.x, tg.z) * 2, Math.max(0, 1 - this.world.distWater[ci] / 10) * 0.5);
        let fire = 0, near = 0;
        for (const b of this.buildings.list) {
          if (!b.complete) continue;
          const d = Math.hypot(b.x - tg.x, b.z - tg.z);
          if (d > 16) continue;
          near += 1 - d / 16;
          if (b.key === 'campfire' || b.key === 'smokehouse') fire = Math.max(fire, 1 - d / 12);
        }
        L.fire = Math.max(0, fire);
        L.village = Math.min(1, near / 4);
      }
      L.storm = this.powers.state === 'storm' ? 1 : this.volcano.state.phase === 'erupting' ? 0.85 : this.volcano.state.phase === 'smoking' ? 0.3 : 0;
      this.audio.update(realDt);
      const cam = this.rig.camera, right = cam.matrixWorld.elements;
      this.audio.updateChatter(realDt, this.colony.list, {
        x: cam.position.x, y: cam.position.y, z: cam.position.z, rightX: right[0], rightZ: right[2],
        ...(this.wildlifeView?.active ? {} : { tx: this.rig.target.x, tz: this.rig.target.z }),
      }, !this.settings.chatter || dt <= 0 || !!this.wildlifeView?.active || this.powers.state === 'storm');
    });
  }

  /** Restore a saved island (terrain changes were applied before the meshes were built). */
  private loadFrom(save: SaveData): void {
    applyRest(this, save);
    if (Number.isFinite(save.savedAt)) this.awaySince = save.savedAt;
    this.freeStranded();
    this.terrain.updateWear();
  }

  /** Bring back anyone saved on a ledge with no way off (swimmers used to climb out under the waterfall). */
  private freeStranded(): void {
    const fire = this.buildings.list.find((b) => b.key === 'campfire');
    if (!fire) return;
    const reach = new Reach(this.world), home = { x: fire.door.x, z: fire.door.z };
    if (reach.pocket(home.x, home.z)) return;
    for (const isl of this.colony.list) {
      if (!reach.pocket(isl.x, isl.z)) continue;
      const to = reach.nearestOn(home, isl.x, isl.z);
      if (!to) continue;
      isl.x = to.x;
      isl.z = to.z;
      isl.y = this.world.groundY(to.x, to.z);
    }
  }

  /** The player's name for their island (saved with the game). */
  islandName = randomIslandName();

  /** Naming an island never changes its game mode. */
  setIslandName(name: string): { god: boolean; changed: boolean } {
    this.islandName = name.trim().slice(0, 32) || this.islandName;
    try { document.title = `${this.islandName} · Aztlan Isle`; } catch { /* no document */ }
    return {god:this.eco.godMode,changed:false};
  }

  /** Freshwater fish circling in the willow glade's lake. */
  private lakeFish!: LakeFish;

  /** Waiting for the player to choose the village site (no campfire yet). */
  awaitingFire = false;
  private settlerTimer = 200;
  /** The camera rides along with the first canoe until it lands (or the player takes over). */
  introFollow = false;
  private introElapsed = 0;
  private introDistance = 0;

  /**
   * A new game: the first two villagers paddle in from the open sea and land on the main
   * island's beach; then the player chooses where to light the campfire and found the village.
   */
  beginSettlement(): void {
    const m = this.world.meadow;
    this.awaitingFire = true;
    const land = this.boats.sendSettlers(['m', 'f'], m, (people) => {
      // The founding pair: always a man and a woman, already husband and wife.
      if (people.length === 2) this.colony.marry(people[0], people[1]);
      this.ui.toast('Your first villagers have landed. Choose a spot for the campfire to found your village.');
      // They walk a little way up the beach and wait.
      for (const p of people) this.colony.walkTo(p, p.x + (m.x - p.x) * 0.15, p.z + (m.z - p.z) * 0.15);
      this.promptCampfire();
    });
    if (land) {
      const start = this.boats.arrivalPos ?? land;
      this.rig.jumpTo(start.x, start.z, 30, this.rig.goal.yaw);
      this.introFollow = true;
    }
    this.ui.setHint('A canoe carrying your first two villagers approaches the island…');
  }

  /** Placement mode for the founding campfire. */
  promptCampfire(): void {
    if (this.buildings.hasCampfire) return;
    this.awaitingFire = true;
    if (this.wildlifeView?.active || this.flyover?.active) return;
    this.startPlacing('campfire');
    this.ui.setHint('Choose where to light the <b>campfire</b>: this is where your village begins. Pick open, flat land with room to grow.');
  }

  /** Testing: keep the clock at the chosen time of day (the day count stops too). */
  private holdTime(): void {
    const f = TEST_TOOLS ? this.settings?.fixedTime : '';
    if (f) this.time.t = dayFraction(FIXED_HOURS[f]);
  }

  /** Testing: turn god mode (unlimited resources, no dangers) on or off for this island. */
  setGodMode(on: boolean): void {
    if (!TEST_TOOLS) return;
    this.eco.godMode = on;
    this.ui.updateIslandName();
    this.save();
  }

  /** Testing: `n` grown islanders walk out from the campfire (or the meadow before there is one). */
  addTestIslanders(n: number): number {
    if (!TEST_TOOLS) return 0;
    const at = this.buildings.of('campfire')[0] ?? this.world.meadow;
    const room = Math.max(0, ISLANDER.max - this.colony.list.length);
    const count = Math.min(Math.max(0, Math.floor(n)), room);
    for (let k = 0; k < count; k++) {
      const a = this.rng.next() * Math.PI * 2, r = 2 + this.rng.next() * 3;
      const isl = this.colony.spawn(this.rng.next() < 0.5 ? 'm' : 'f', at.x + Math.cos(a) * r, at.z + Math.sin(a) * r);
      this.colony.walkTo(isl, isl.x + Math.cos(a) * 2, isl.z + Math.sin(a) * 2);
    }
    return count;
  }

  /** Canoes of new settlers come when there are free beds and spare food. */
  private updateSettlers(dt: number): void {
    if (!this.buildings.hasCampfire) return;
    this.settlerTimer -= dt;
    if (this.settlerTimer > 0) return;
    this.settlerTimer = SETTLERS.interval[0] + this.rng.next() * (SETTLERS.interval[1] - SETTLERS.interval[0]);
    // Up to 100 adults (children don't count), however many houses there are.
    const adults = this.colony.list.filter((i) => !i.child).length + this.boats.arriving;
    if (adults >= ISLANDER.maxAdults || this.colony.list.length + this.boats.arriving >= ISLANDER.max) return;
    // An island where everyone has died can grow no food: newcomers come anyway, so it can start again.
    if (adults > 0 && (this.buildings.freeBeds - this.boats.arriving < SETTLERS.minFreeBeds || this.eco.food < SETTLERS.minFood)) return;
    const fire = this.buildings.of('campfire')[0];
    const genders: ('m' | 'f')[] = this.rng.next() < 0.6 ? ['m', 'f'] : this.rng.next() < 0.5 ? ['m', 'm'] : ['f', 'f'];
    const land = this.boats.sendSettlers(genders, fire, (people) => {
      for (const p of people) this.colony.walkTo(p, fire.x + (this.rng.next() - 0.5) * 4, fire.z + (this.rng.next() - 0.5) * 4);
      this.ui.toast(`${people.map((p) => p.name).join(' and ')} have arrived by canoe to join the village.`, 'info', () => (people[0] ? { x: people[0].x, z: people[0].z } : null));
    });
    if (land) this.ui.toast('A canoe of new settlers has been spotted out at sea.', 'info', () => this.boats.arrivalPos ?? land);
  }

  private loadSettings(preset: PresetName): Settings {
    // Depth of field (the tilt-shift look) is off unless the player turns it on in Settings.
    const def: Settings = { preset, dofOptIn: true, dof: true, dofStrength: NEW_GAME_DOF, volume: 0.7, music: 0.5, muted: false, chatter: true, moodIcons: true, wildlifeAlerts: true, menuInfo: true, fps: false, showMap: false, autoQuality: true, shadows: true, dayNight: true, weather: true, motion: true, cinematics: true, eventFlyover: false, idleFlyover: true, pixel: false, instantBuild: false, testFullIsland: true, renderScale: 1, motionRes: true, haptics: true, batterySaver: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches };
    try {
      const s = JSON.parse(localStorage.getItem(SAVE.settingsKey) ?? 'null');
      // Settings saved before depth of field became opt-in had it on by default: start those off too.
      if (s && !s.dofOptIn) s.dof = false;
      if (s) return { ...def, ...s, dofOptIn: true };
    } catch {
      /* storage unavailable */
    }
    return def;
  }

  /** Render resolution: device pixels capped by the preset, or ~380 px tall in pixel style. */
  private pixelRatio(): number {
    if (this.settings.pixel) return Math.min(1, Math.max(0.18, RENDER.pixelStyleHeight / Math.max(1, window.innerHeight)));
    const scale = Math.min(1, Math.max(0.5, this.settings.renderScale || 1)) * (this.lowRes ? this.motionScale : 1);
    return Math.min(window.devicePixelRatio, RENDER.presets[this.preset ?? this.settings.preset].pixelRatio) * scale;
  }

  private applied: Partial<Settings> = {};

  applySettings(): void {
    const s = this.settings;
    setHaptics(s.haptics);
    this.holdTime();
    if (this.preset !== s.preset) this.setPreset(s.preset);
    FX.uSurfaceDetail.value = this.preset === 'low' ? 0 : this.preset === 'medium' ? 0.6 : 1;
    this.wildlife?.coral.setPreset(this.preset);
    if (this.marine) this.marine.detailedSpray = this.preset === 'high' || this.preset === 'ultra';
    this.wildlife?.seabed.setPreset(this.preset);
    this.tubeCoral?.setPreset(this.preset);
    const ultra = this.preset === 'ultra';
    this.veg.ultra = ultra;
    this.veg.setLeafMasks(this.preset !== 'low');
    this.tufts.setUltra(ultra);
    this.outcrops?.setUltra(ultra);
    if (this.applied.preset !== s.preset)
      this.wildlife?.reef.refreshTerrain(0,0,this.world.N-1,this.world.N-1);
    this.terrain.uniforms.uUltra.value = Number(ultra);
    this.water.shared.uUltra.value = Number(ultra);
    this.water.setSurfaceDetail(FX.uSurfaceDetail.value);
    this.water.setReflections(this.preset);
    this.lighting.ultra = ultra;
    const was = this.applied;
    if (was.shadows !== s.shadows) {
      this.renderer.shadowMap.enabled = s.shadows;
      this.lighting.sun.castShadow = s.shadows;
      // Shadow support is compiled into shaders: rebuild them.
      if (was.shadows !== undefined) this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
      });
    }
    if (was.pixel !== s.pixel || (was.renderScale !== undefined && was.renderScale !== s.renderScale)) {
      this.canvas.classList.toggle('pixel', s.pixel);
      this.post.setPixelStyle(s.pixel);
      this.renderer.setPixelRatio(this.pixelRatio());
      this.resize();
    }
    this.powers.randomWeather = s.weather;
    this.eco.preferPearls = !!s.payPearls;
    this.breeze.still = !decorativeMotion(this.preset,s.motion);
    this.buildings.fireLights.still = !s.motion;
    this.coastRocks.calm = !decorativeMotion(this.preset,s.motion);
    this.seaStacks.calm = !decorativeMotion(this.preset,s.motion);
    if (!s.weather && was.weather) this.powers.clearWeather();
    this.applied = { ...s };
    this.post.dofEnabled = s.dof && !this.explorer?.active;
    this.post.dofStrength = s.dofStrength;
    this.onSettingsChanged?.(s);
    try {
      localStorage.setItem(SAVE.settingsKey, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  }

  setPreset(p: PresetName): void {
    this.atmosphere?.setPreset(p);
    this.preset = p;
    const cfg = RENDER.presets[p];
    this.renderer.setPixelRatio(this.pixelRatio());
    this.lighting.setShadowSize(cfg.shadowSize);
    this.post.applyPreset(p);
    this.resize();
  }

  resize(): void {
    const [w, h] = canvasSize();
    // Hidden or collapsed views report zero size; keep the last good size.
    if (w < 2 || h < 2) return;
    if (this.settings.pixel) this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
  }

  private playing = false;
  /** The player has pressed Play (the splash is gone). */
  get isPlaying(): boolean {
    return this.playing;
  }
  private stopped = false;

  start(onReady: () => void, onError: (error: unknown) => void): void {
    this.clock.connect(document);
    const cadence = new PowerCadence();
    let ready = false;
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (this.stopped) return;
      // Only the picture is lost: keep everything up to this moment.
      if (this.playing) this.save();
      this.stop();
      const lost = new Error('The graphics had to restart. Try again to carry on with your island.');
      lost.name = 'ContextLost';
      onError(lost);
    });
    this.renderer.setAnimationLoop((now: number) => {
      // One preview frame is enough behind the opaque splash. Do not keep
      // simulating/drawing the entire island at 60 Hz while waiting for PLAY.
      if (this.stopped || (ready && !this.playing)) return;
      // Battery saver avoids rendering 120 frames per second on ProMotion.
      // Respond to touches immediately, even before the first camera delta.
      const saver = this.settings?.batterySaver && this.playing;
      const resting = this.stillFor > 1.5 && !this.input.navigating && !this.input.touching &&
        !this.explorer?.active && !this.wildlifeView?.active;
      if (!cadence.due(now, !saver ? 0 : resting ? 30 : 60)) return;
      try {
        if (this.frame() && !ready) {
          ready = true;
          // Shaders compile in parallel where the device allows (the splash stays smooth), then
          // one warm frame is drawn; only then is the island ready.
          this.warmUp().then(() => { if (!this.stopped) onReady(); }, onError);
        }
      } catch (error) {
        this.stop();
        onError(error);
      }
    });
  }

  /** Start the arrival only after the player has dismissed the splash. */
  play(): void {
    if (this.playing) return;
    this.playing = true; this.clock.reset();
    // Bought pearls can be added now the island is loaded; then the shop, once the island is in view.
    if (this.pearlShop && this.eco) {
      this.carryPearls();
      this.pearlShop.start();
      void this.pearlShop.load();
      if (this.pearlShop.canBuy) setTimeout(() => this.ui?.showPearlAd(true), 6500);
    }
    // Back to a saved island: once the clouds have parted, say what happened while you were away.
    if (this.awaySince) {
      const away = (Date.now() - this.awaySince) / 1000;
      this.awaySince = 0;
      setTimeout(() => this.returned(away), 3400);
    }
    if (this.introFollow) {
      this.introElapsed = 0;
      this.introDistance = this.rig.maxDist * 1.04;
      this.rig.goal.tilt = 0;
      this.rig.jumpTo(0, 0, this.introDistance, this.rig.camera.aspect < 1 ? Math.PI / 2 : 0);
    }
  }

  private updateIntroCamera(realDt: number): void {
    if (!this.introFollow || !this.playing) return;
    const a = this.boats.arrivalPos;
    if (!a || this.input.navigating) { this.introFollow = false; return; }
    this.introElapsed += realDt;
    // Hold the island overview, then ease down towards the moving canoe over six seconds.
    const t = Math.min(1, Math.max(0, (this.introElapsed - 1.2) / 6));
    const ease = t * t * t * (t * (t * 6 - 15) + 10);
    this.rig.goal.x = a.x * ease;
    this.rig.goal.z = a.z * ease;
    this.rig.goal.dist = this.introDistance + (30 - this.introDistance) * ease;
  }

  private stop(): void {
    this.stopped = true;
    this.noSave = true;
    this.renderer.setAnimationLoop(null);
    this.clock.dispose();
  }

  private reloadIsland(): void {
    const url = `${location.pathname}?r=${Date.now().toString(36)}`;
    showRestart(url);
    // The browser releases this page's GPU resources when it navigates. Forcing
    // context loss here clears the canvas before the replacement page is ready.
    this.noSave = true;
    this.stopped = true;
    try {
      this.renderer.setAnimationLoop(null);
    } catch (error) {
      console.warn('Could not stop the old render loop during restart', error);
    }
    location.replace(url);
  }

  // ---------------- Time controls ----------------

  togglePause(): void {
    this.time.paused = !this.time.paused;
  }
  setSpeed(s: number): void {
    this.time.speed = s;
    this.time.paused = false;
  }
  toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.applySettings();
  }

  get flying(): boolean {
    return !!this.flyover?.active || (this.settings.eventFlyover && this.cinematics?.playing);
  }

  startFlyover(): void {
    if (this.flyover.active || this.explorer?.active || this.wildlifeView?.active || this.photoMode) return;
    this.cinematics.skip();
    if (this.moving) this.endMove();
    this.sculptor.end();
    this.setTool('select');
    this.select(null);
    this.introFollow = false;
    this.rotateHold = 0;
    this.flyover.start();
  }

  toggleExplore(): void {
    if (this.wildlifeView?.active) this.toggleWildlife();
    this.explorer ??= new Explore(this.rig, this.world, () => this.toggleExplore());
    if (this.explorer.active) {
      this.explorer.exit(); this.input.clear(); this.input.enabled = true;
      this.post.dofEnabled = this.settings.dof;
      return;
    }
    const person = this.colony.byId(this.selectedIslander) ?? this.colony.list.find(i => !i.child && !i.hidden);
    this.explorer.enter(person?.x ?? this.rig.cur.x, person?.z ?? this.rig.cur.z, this.rig3d.eyeHeight(person), person?.heading);
    this.setTool('select'); this.select(null); this.followId = -1; this.introFollow = false; this.rotateHold = 0;
    this.input.clear(); this.input.enabled = false; this.cursorActive = false;
    this.post.dofEnabled = false;
  }

  private encounterPosition(e: WildlifeEncounter): {x:number;z:number} | null {
    if (this.encounters.active !== e || !e.valid()) return null;
    const index = Number(e.subject.split('-')[1]);
    const animal = e.kind === 'whale' ? this.marine.whales[index] : e.kind === 'turtle' ? this.turtles.list[index] : this.marine.dolphinSubjects[index];
    return animal ? {x:animal.x,z:animal.z} : null;
  }

  private startEncounter(kind: EncounterKind, avoidBoat?: string): WildlifeEncounter | null {
    if (kind === 'whale') {
      const visit = this.marine.offshoreRise((x,z,radius) => this.boats.traffic().every(h => Math.hypot(x-h.x,z-h.z) > radius+h.half+2));
      return visit ? {...visit,kind,text:'A whale is surfacing offshore.',duration:80} : null;
    }
    if (kind === 'turtle') {
      const visit = this.turtles.visitBay();
      return visit ? {...visit,kind,text:'A turtle family is passing through a sheltered bay.',duration:90} : null;
    }
    for (const boat of this.boats.list) {
      const id = `canoe-${boat.id}`;
      if (id === avoidBoat || boat.sail || boat.speed < .5) continue;
      const current = () => this.boats.list.includes(boat) && !boat.sail && boat.speed >= .5 ? boat : null;
      const clear = (x:number,z:number) => this.boats.traffic().every(h => Math.hypot(x-h.x,z-h.z) > h.half+4);
      const visit = this.marine.escortCanoe(current, clear);
      if (visit) return {...visit,kind,boat:id,text:'A dolphin pod is swimming beside a canoe.',duration:40};
    }
    return null;
  }

  toggleWildlife(subjectId?: string): void {
    if (subjectId && !this.wildlifeSubjects().some(s => s.id === subjectId && s.position())) return;
    if (subjectId && this.wildlifeView?.active) { this.wildlifeView.watch(subjectId); return; }
    if (this.wildlifeView?.active) {
      this.wildlifeView.exit();
      this.input.clear();
      this.cursorActive = false;
      if (this.awaitingFire && !this.boats.arriving) this.promptCampfire();
      return;
    }
    if (this.explorer?.active) this.toggleExplore();
    this.wildlifeView ??= new WildlifeView(this.rig, () => this.wildlifeSubjects(), () => this.toggleWildlife());
    // Complete cancellation before changing modes, including a pending building move.
    if (this.moving) this.endMove();
    this.sculptor.end();
    this.setTool('select'); this.select(null);
    this.followId = -1; this.introFollow = false; this.rotateHold = 0;
    this.ui.closePopups();
    this.input.clear(); this.cursorActive = false;
    if (!this.wildlifeView.enter(subjectId)) this.ui.toast('No wildlife is available to follow.', 'warn');
  }

  private wildlifeSubjects(flyover = false): WildlifeSubject[] {
    const position = (x: number, y: number, z: number) => new THREE.Vector3(x, Math.max(0, y), z);
    return [
      ...this.wildlife.animals.list.map(a => ({
        behaviour: () => this.wildlife.animals.describe(a),
        id: `animal-${a.id}`, name: animalName(a), distance: Math.max(8, a.scale * 10),
        position: () => a.alive && !a.heldBy ? position(a.x, a.y + 0.4 * a.scale, a.z) : null,
      })),
      ...this.wildlife.monkeys.list.map(m => ({
        behaviour: () => wildlifeBehaviour(m.state),
        id: `monkey-${m.id}`, name: 'Spider monkey', distance: 10,
        position: () => !m.dead ? position(m.x, m.y + 0.3, m.z) : null,
      })),
      ...this.wildlife.birds.gulls.map((b, i) => ({
        id: `gull-${i}`, name: 'Seagull', distance: 9,
        behaviour: () => b.state === 'ground' ? ['Standing on the shore', 'Walking', 'Pecking', 'Preening', 'Stretching its wings'][b.act] ?? 'On the shore' : wildlifeBehaviour(b.state),
        position: () => position(b.x, b.y, b.z),
      })),
      ...this.wildlife.birds.toucans.map((b, i) => ({
        id: `toucan-${i}`, name: 'Toucan', distance: 9,
        behaviour: () => wildlifeBehaviour(b.state), position: () => position(b.x, b.y, b.z),
      })),
      ...this.waterBirds.list.map(b => ({
        id: `waterbird-${b.id}`, name: b.kind === 'heron' ? 'Heron' : 'Pelican', distance: 10,
        behaviour: () => wildlifeBehaviour(b.state), position: () => position(b.x, b.y + 0.3, b.z),
      })),
      ...this.turtles.list.map((t, i) => ({
        id: `turtle-${i}`, name: t.family >= 0 ? t.mother >= 0 ? 'Baby sea turtle' : 'Mother sea turtle' : 'Sea turtle', distance: t.mother >= 0 ? 7 : t.family >= 0 ? 14 : 10,
        behaviour: () => t.state === 'breathe' ? 'Surfacing to breathe' : t.mother >= 0 ? 'Following mother' : t.family >= 0 ? 'Swimming with her babies' : wildlifeBehaviour(t.state), position: () => position(t.x, t.y + 0.2, t.z),
      })),
      ...this.wildlife.sharks.sharks.map((s, i) => ({
        id: `shark-${i}`, name: 'Scalloped hammerhead', distance: 14,
        behaviour: () => wildlifeBehaviour(this.wildlife.sharks.pods[s.pod]?.state ?? 'cruise'),
        position: () => position(s.x, s.y, s.z),
      })),
      ...this.jaguars.list.map(j => ({
        id: `jaguar-${j.id}`, name: 'Jaguar', distance: 12,
        behaviour: () => wildlifeBehaviour(j.state),
        position: () => j.state !== 'dead' && this.jaguars.list.includes(j) ? position(j.x, j.y + 0.5 * j.scale, j.z) : null,
      })),
      ...this.marine.whales.map((w, i) => ({
        behaviour: () => wildlifeBehaviour(w.state),
        id: `whale-${i}`, name: w.mother ? 'Humpback calf' : 'Humpback whale', distance: w.length * 3.5,
        position: () => flyover && w.root.position.y < -1.5 ? null : position(w.x, w.root.position.y, w.z),
      })),
      ...(this.octopuses?.list ?? []).map((o, i) => ({
        id: `octopus-${i}`, name: 'Octopus', distance: 6,
        behaviour: () => Octopuses.behaviour(o),
        position: () => position(o.x, o.y + 0.2, o.z),
      })),
      ...this.marine.dolphinSubjects.map((d, i) => ({
        behaviour: () => d.y > 0 ? 'Leaping above the waves' : 'Swimming with its pod',
        id: `dolphin-${i}`, name: 'Dolphin', distance: 14,
        position: () => position(d.x, d.y, d.z),
      })),
    ];
  }

  // ---------------- Tools & selection ----------------

  setTool(id: ToolId): void {
    this.audio?.sfx('click');
    if (this.tool === id && id !== 'select' && !this.placing) id = 'select';
    if (id !== 'area') this.clearAreaSelection();
    this.showDistricts(id === 'area');
    this.tool = id;
    this.placing = null;
    this.moving = null;
    this.buildings.showGhost(null);
    this.brush.visible = false;
    const hints: Partial<Record<ToolId, string>> = {
      raise: 'Hold and drag to <b>raise</b> the land one layer',
      lower: 'Hold and drag to <b>lower</b> the land one layer',
      flatten: 'Hold and drag to <b>level</b> land to the layer you start on',
      harvest: 'Tap or drag over trees, rocks and fruit to mark them · tap a pig, goat, chicken or tapir to hunt it',
      area: 'Drag over trees and rocks to <b>select an area</b>, then choose <b>Clear area</b> · Esc to finish',
      bless: `Tap near your farms to bless their crops · ${POWERS.bless.cost} Belief or ${POWERS.bless.pearls} pearls`,
      rain: `Tap anywhere to summon rain · ${POWERS.rain.cost} Belief or ${POWERS.rain.pearls} pearls`,
      calm: `Tap the active volcano or a storm to calm it · ${POWERS.calm.cost} Belief or ${POWERS.calm.pearls} pearls`,
      m_healrain: `Tap near your people or fields to let the <b>healing rain</b> fall · ${POWERS.miracles.healrain.cost} Belief or ${POWERS.miracles.healrain.pearls} pearls`,
      m_harvest: `Tap over your fields for a <b>bountiful harvest</b> · ${POWERS.miracles.harvest.cost} Belief or ${POWERS.miracles.harvest.pearls} pearls`,
      m_quake: `Tap the ground to <b>shake</b> it · ${POWERS.miracles.quake.cost} Belief or ${POWERS.miracles.quake.pearls} pearls`,
      m_locusts: `Tap over fields to send the <b>locusts</b> · ${POWERS.miracles.locusts.cost} Belief or ${POWERS.miracles.locusts.pearls} pearls`,
      path: `Hold and drag to lay a <b>stone path</b> · ${PATHS.stonePerCell} stone per cell · Esc to finish`,
      dirtpath: 'Hold and drag to tread a <b>dirt path</b> · free · Esc to finish',
      unpath: 'Hold and drag over a path or bridge to <b>remove</b> it · Esc to finish',
      regrass: 'Hold and drag over bare earth to <b>restore the grass</b> · free · Esc to finish',
      flowers: 'Hold and drag to <b>plant flowers</b> · each stroke picks its own colours · free · Esc to finish',
      bushes: 'Hold and drag to <b>plant bushes</b>: hibiscus, bougainvillea and more · free · Esc to finish',
      shrubs: 'Hold and drag to <b>plant shrubs</b>: ferns, crotons, agaves and grasses · free · Esc to finish',
      trees: `Hold and drag to <b>plant trees</b>: palms, jungle and meadow trees, orange and banana trees · ${GARDEN.treeCost} Belief each · Esc to finish`,
      unplant: 'Hold and drag over garden plants to <b>dig them up</b> · Esc to finish',
      canal: `Hold and drag outward from water to dig a <b>canal</b> into the village · ${PATHS.canalWood} wood per section · Esc to finish`,
      bridge: `Hold and drag from the shore across shallow water to build a <b>rope bridge</b> · ${PATHS.bridgeWood} wood per section · Esc to finish`,
    };
    this.ui.setHint(hints[id] ?? null);
  }

  /** A building picked up to be moved (placement mode, with its own cells counting as free). */
  moving: Building | null = null;

  startMove(b: Building): void {
    if (!this.buildings.canRelocate(b)) {
      this.ui.toast('Docks are tied to their shore and cannot be moved.', 'warn');
      return;
    }
    this.audio?.sfx('click');
    this.select(null);
    this.tool = 'build';
    this.placing = b.key;
    this.placementFeedback = null;
    this.moving = b;
    this.placeRot = b.rot;
    this.placeYaw = b.yaw;
    this.ui.setHint(`Tap to move the <b>${b.label}</b> · <b>R</b> rotates · right-click or Esc cancels`);
    if (this.hoverPoint) this.updateGhost(this.hoverPoint);
    this.initialiseTouchPreview();
  }

  private endMove(): void {
    this.moving = null;
    this.placing = null;
    this.buildings.showGhost(null);
    this.tool = 'select';
    this.ui.setHint(null);
  }

  rotateBuilding(b: Building): void {
    const r = this.buildings.rotate(b);
    if (!r.ok) {
      this.ui.toast(r.reason === 'Something is already built here' ? 'No room to turn it here.' : r.reason, 'warn');
      this.audio?.sfx('deny');
      return;
    }
    this.audio?.sfx('place', b.x, b.z);
  }

  touchPlacement = false;
  placementSnap = true;
  placementFeedback: { ok: boolean; reason: string; slope: string; snapped: boolean } | null = null;
  togglePlacementSnap(): void {
    this.placementSnap = !this.placementSnap;
    if (this.hoverPoint) this.updateGhost(this.hoverPoint);
  }
  private refreshHabitats(x0:number,z0:number,x1:number,z1:number):void{
    this.wildlife.coral.refresh(x0,z0,x1,z1);
    this.wildlife.seabed.refresh(x0,z0,x1,z1);
    this.tubeCoral.refresh(x0,z0,x1,z1);
    this.wildlife.reef.setHabitats(this.wildlife.reefHotspots());
    this.wildlife.reef.refreshTerrain(x0,z0,x1,z1);
  }

  refreshPlacement(): void { if (this.placing && this.hoverPoint) this.updateGhost(this.hoverPoint); }

  get touchPlacementActive():boolean {return this.touchPlacement || (typeof matchMedia==='function' && matchMedia('(pointer: coarse)').matches);}
  confirmPlacement():void {if(this.placing && this.hoverPoint)this.onTap(0,0,this.hoverPoint.clone());}
  /** Held still: the ghost stays where it is and turns to face the pointer. */
  private spinStart(): void {
    if (!this.placing || !this.hoverPoint) return;
    this.spinAt = this.hoverPoint.clone();
    haptic('light');
    this.ui.setHint('Drag round to turn the building · its arrow shows the front · let go to set it');
  }

  private spinTo(x: number, y: number): void {
    const a = this.spinAt, p = this.pickGround(x, y);
    if (!a || !p || !this.placing) return;
    const dx = p.x - a.x, dz = p.z - a.z;
    if (Math.hypot(dx, dz) < 0.35) return;
    // The front (local +z) turns toward the pointer; the footprint keeps to the nearest quarter turn.
    const angle = Math.atan2(dx, dz);
    const rot = ((Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4;
    if (rot !== this.placeRot) haptic('light');
    this.placeRot = rot;
    this.placeYaw = turnsFreely(this.placing) ? angle - (rot * Math.PI) / 2 : 0;
    this.updateGhost(a);
    this.buildings.spinGhost(angle);
  }

  private spinEnd(): void {
    const a = this.spinAt;
    this.spinAt = null;
    this.buildings.spinGhost(null);
    if (a && this.placing) { this.hoverPoint = a; this.updateGhost(a); }
  }

  rotatePlacement():void {this.placeRot=(this.placeRot+1)%4;if(this.hoverPoint)this.updateGhost(this.hoverPoint);}
  cancelPlacement():void {this.cancel();}
  private initialiseTouchPreview():void {
    if(!this.touchPlacementActive)return;
    const r=this.canvas.getBoundingClientRect();this.onHover(r.left+r.width/2,r.top+r.height*.45);
  }

  startPlacing(key: BuildingKey): void {
    this.audio?.sfx('click');
    this.tool = 'build';
    this.placing = key;
    this.placeYaw = 0;
    this.placementFeedback = null;
    this.ui.setHint(`Place the <b>${BUILDINGS[key].name}</b> on flat land · <b>R</b> rotates · right-click or Esc cancels`);
    if (this.hoverPoint) this.updateGhost(this.hoverPoint);
    this.initialiseTouchPreview();
  }

  select(s: { islander?: number; building?: number; animal?: number } | null): void {
    this.selectedIslanders.clear();
    this.selectedIslander = s?.islander ?? -1;
    this.selectedBuilding = s?.building ?? -1;
    this.selectedAnimal = s?.animal ?? -1;
    if (!s) this.followId = -1;
  }

  private cancel(): void {
    if (this.movingGrave) { this.movingGrave = null; this.passings.graves.showGhost(null); this.ui.setHint(null); return; }
    if (this.wildlifeView?.active) { this.toggleWildlife(); return; }
    // The founding fire can't be cancelled; there is nowhere else to go.
    if (this.placing === 'campfire' && this.awaitingFire) return;
    if (this.moving) {
      const b = this.moving;
      this.endMove();
      this.select({ building: b.id });
      return;
    }
    if (this.placing) {
      this.placing = null;
      this.buildings.showGhost(null);
      this.setTool('build');
      return;
    }
    if (this.tool !== 'select') this.setTool('select');
    else this.select(null);
  }

  /** Footprint origin cell and rotation for a building centred on a ground point. */
  private footprintAt(p: THREE.Vector3, key: BuildingKey): [number, number, number] {
    const [sw, sd] = BUILDINGS[key].size;
    let rot = this.placeRot;
    const w0 = rot % 2 ? sd : sw, d0 = rot % 2 ? sw : sd;
    const cx = Math.round(p.x + this.world.half - w0 / 2);
    const cz = Math.round(p.z + this.world.half - d0 / 2);
    if (key === 'jetty' || key === 'tradedock') rot = this.buildings.jettyRot(cx, cz);
    const site = { cx, cz, rot };
    // Shore buildings choose their orientation from the coastline, rather than snapping inland.
    const snapped = this.touchPlacementActive && this.placementSnap && key !== 'jetty' && key !== 'tradedock'
      ? snapPlacement(site, s => this.buildings.canPlace(key, s.cx, s.cz, s.rot, this.moving ?? undefined).ok) : site;
    return [snapped.cx, snapped.cz, snapped.rot];
  }

  private updateGhost(p: THREE.Vector3): void {
    if (!this.placing) return;
    const [cx, cz, rot] = this.footprintAt(p, this.placing);
    this.buildings.ghostYaw = this.placeYaw;
    const res = this.buildings.showGhost(this.placing, cx, cz, rot, this.moving ?? undefined);
    const [sw, sd] = BUILDINGS[this.placing].size;
    const w = rot % 2 ? sd : sw, d = rot % 2 ? sw : sd;
    const originalX = Math.round(p.x + this.world.half - w / 2), originalZ = Math.round(p.z + this.world.half - d / 2);
    this.placementFeedback = { ...res, slope: placementSlope(this.world, cx, cz, w, d), snapped: cx !== originalX || cz !== originalZ };
    if (this.spinAt) return;
    if (this.touchPlacementActive) {
      this.ui.setHint('Drag to position · hold still, then drag round to turn it · two fingers move the view');
      return;
    }
    if (!res.ok && res.reason) this.ui.setHint(`<b>${res.reason}</b> · hold and drag or R to turn · Esc cancels`);
    else if (this.moving) this.ui.setHint(`Tap to move the <b>${this.moving.label}</b> here · hold and drag or <b>R</b> to turn · right-click or Esc cancels`);
    else if (this.placing === 'campfire') this.ui.setHint('Tap to light the <b>campfire</b> here: your village will grow around it');
    else this.ui.setHint(`Tap to place a <b>${BUILDINGS[this.placing].name}</b> · keep tapping to place more · hold and drag or <b>R</b> to turn it · right-click or Esc to finish`);
  }

  /** Show the ghost of the grave being moved at (x, z): green where it may go, red where it may not. */
  /** Press, hold and drag while moving a grave: it turns to face (its headstone away from) the pointer. */
  private spinGrave(sx: number, sy: number): void {
    const at = this.graveSpin, p = this.pickGround(sx, sy, false);
    if (!at || !p || Math.hypot(p.x - at.x, p.z - at.z) < 0.15) return;
    // Snapped to 5° so rows line up easily by hand.
    const step = Math.PI / 36;
    this.graveYaw = Math.round(Math.atan2(p.x - at.x, p.z - at.z) / step) * step;
    this.ghostGrave(at.x, at.z);
  }

  private ghostGrave(x: number, z: number): void {
    const mg = this.movingGrave;
    if (!mg) return;
    this.passings.graves.showGhost({ x, y: this.world.groundY(x, z), z, yaw: this.graveYaw }, !this.passings.graveSpot(mg, x, z));
  }

  private onHover(x: number, y: number): void {
    if (this.movingGrave) {
      const gp = this.pickGround(x, y);
      if (gp) this.ghostGrave(gp.x, gp.z);
    }
    if (this.wildlifeView?.active) { this.cursorActive = false; return; }
    if (this.spinAt) return;
    const p = this.pickGround(x, y);
    this.hoverPoint = p;
    this.hoverAt = performance.now();
    this.cursorActive = !!p;
    if (!p) {
      if (this.placing) { this.placementFeedback = null; this.buildings.showGhost(null); }
      return;
    }
    this.cursorWorld.copy(p);
    if (this.placing) this.updateGhost(p);
    const sculpt = this.tool === 'raise' || this.tool === 'lower' || this.tool === 'flatten';
    const miracle = toolMiracle(this.tool);
    const area = this.tool === 'harvest' || this.tool === 'bless' || PAINT_TOOLS.includes(this.tool) || (!!miracle && MIRACLES[miracle].area);
    this.brush.visible = sculpt || area;
    if (this.brush.visible) {
      const r = miracle ? miracleRadius(miracle) : this.tool === 'bless' ? POWERS.bless.radius : this.tool === 'harvest' ? 2 : this.tool === 'regrass' ? PATHS.regrassRadius + 0.3 : GARDEN_TOOLS.includes(this.tool) ? GARDEN.radius[this.tool as GardenBrush] + 0.15 : PAINT_TOOLS.includes(this.tool) ? PATHS.radius + 0.4 : POWERS.sculptRadius;
      this.brush.scale.setScalar(r);
      this.brush.position.set(p.x, Math.max(0, p.y) + 0.08, p.z);
    }
  }

  /** Ocean feedback starts on contact, so a camera drag still leaves one ripple. */
  private oceanPress(x: number, y: number): void {
    const p = this.pickGround(x, y);
    if (!p || p.y > SEA_SURFACE) return;
    // pickGround handles foreground terrain; refine its sea hit to the rendered water plane.
    const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_SURFACE), new THREE.Vector3());
    if (!hit || Math.abs(hit.x) > WORLD.oceanSize / 2 || Math.abs(hit.z) > WORLD.oceanSize / 2 || this.world.heightAt(hit.x, hit.z) >= 0) return;
    this.water.tapRipple(hit.x, hit.z);
    // Interaction feedback stays audible when the clicked water is far from the camera target.
    this.audio?.sfx('waterdrop');
  }

  private onTap(x: number, y: number, preview?:THREE.Vector3): void {
    if (this.wildlifeView?.active) {
      if (!this.wildlifeView.watchingWhale) return;
      const p = this.pickGround(x, y);
      if (!p || p.y <= 0.05) this.marine.tapWhale(this.ray.ray);
      return;
    }
    // A belief bubble under the finger: pop it (before anything else is picked).
    if (!this.placing) {
      const b = this.beliefOrbs.pick(x, y, this.rig.camera, this.canvas.getBoundingClientRect());
      if (b) { this.collectBelief(b); return; }
    }
    const p = preview ?? this.pickGround(x, y);
    if (p) {
      this.cursorWorld.copy(p);
      this.cursorActive = true;
    }
    if (this.placing) {
      if (!p) return;
      const [cx, cz, rot] = this.footprintAt(p, this.placing);
      const ok = this.buildings.canPlace(this.placing, cx, cz, rot, this.moving ?? undefined);
      if (!ok.ok) {
        this.ui.toast(ok.reason, 'warn');
        this.audio?.sfx('deny');
        return;
      }
      if (this.placing === 'campfire') {
        // Found the village: the fire is lit at once and everyone gathers round.
        const fire = this.buildings.place('campfire', cx, cz, rot, true);
        this.buildings.completeNow(fire);
        this.awaitingFire = false;
        this.placing = null;
        this.buildings.showGhost(null);
        this.setTool('select');
        for (const isl of this.colony.list) this.colony.walkTo(isl, fire.x + (this.rng.next() - 0.5) * 3, fire.z + (this.rng.next() - 0.5) * 3);
        this.audio?.sfx('complete', fire.x, fire.z);
        this.ui.toast('The campfire is lit and your village is founded! Now build homes, farms and stores around it.');
        this.ui.setHint(null);
        return;
      }
      if (this.moving) {
        // Moving an existing building: drop it at the new spot.
        const mb = this.moving;
        const r = this.buildings.relocate(mb, cx, cz, rot, this.placeYaw);
        if (!r.ok) {
          this.ui.toast(r.reason, 'warn');
          this.audio?.sfx('deny');
          return;
        }
        this.audio?.sfx('place', mb.x, mb.z);
        this.endMove();
        this.select({ building: mb.id });
        return;
      }
      const b = this.buildings.place(this.placing, cx, cz, rot, false, this.placeYaw);
      // The foundation drops into place and lands with a thud (see onLanded); straight down with reduced motion.
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        b.drop = 0;
        this.onFoundationLanded(b);
      }
      // Stay in placement so rows of huts, farms or torches can go down one after another.
      if (this.eco.canAfford(b.def.cost)) {
        if (this.hoverPoint) this.updateGhost(this.hoverPoint);
      } else {
        this.ui.toast(`${b.def.name} site placed. Not enough resources for another.`);
        this.placing = null;
        this.buildings.showGhost(null);
        this.setTool('select');
        this.select({ building: b.id });
      }
      return;
    }
    switch (this.tool) {
      case 'area':
        // A tap (no drag) lets go of the selected area.
        this.clearAreaSelection();
        return;
      case 'select':
      case 'build': {
        // A spirit of the dead under the finger: who they were.
        const k = p && this.ancestors.ghosts.shown > 0.3 ? this.ancestors.ghosts.ghostAt(p.x, p.z) : -1;
        // Tapping a spirit shows its name over it and who they were; tapping anything else hides it.
        if (k >= 0) { this.ancestors.ghosts.select(k); this.ui.toast(this.ancestors.story(k), 'info', { x: p!.x, z: p!.z }); return; }
        this.ancestors.ghosts.select(-1);
        return this.selectAt(x, y, p);
      }
      case 'harvest': {
        const rect = this.canvas.getBoundingClientRect();
        const an = this.wildlife.animals.pick(this.rig.camera, x, y, rect, 18);
        if (an && an.pen < 0 && !an.heldBy) {
          this.captureAnimal(an.id);
          return;
        }
        const mk = this.wildlife.monkeys.pick(this.rig.camera, x, y, rect, 16);
        if (mk) {
          this.captureAnimal(MONKEY_BASE + mk.id);
          return;
        }
        if (p) this.markAt(p, true);
        return;
      }
      case 'raise':
      case 'lower':
      case 'flatten':
        return;
      case 'path':
      case 'dirtpath':
      case 'unpath':
        if (p) this.paintPath(p, this.tool !== 'unpath', this.tool === 'dirtpath');
        return;
      case 'regrass':
        if (p) this.paintGrass(p);
        return;
      case 'flowers':
      case 'bushes':
      case 'shrubs':
      case 'unplant':
        if (p) this.paintGarden(p, true);
        return;
      case 'bridge':
        if (p) this.paintBridge(p);
        return;
      case 'canal':
        if (p) this.paintCanal(p);
        return;
      default:
        if (p) this.powerHandler?.(this.tool, p);
    }
  }

  private selectAt(x: number, y: number, p: THREE.Vector3 | null): void {
    const rect = this.canvas.getBoundingClientRect();
    this.rig.camera.updateMatrixWorld();
    this.ndc.set((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1);
    this.ray.setFromCamera(this.ndc,this.rig.camera);
    const cell=p?this.world.cellIndexAt(p.x,p.z):-1;
    const pickedBuilding=pickBuilding(this.ray,this.buildings.list,p) ?? (cell>=0?this.buildings.at(cell):undefined) ?? this.jettyAt(p);
    if(pickedBuilding){
      const b=pickedBuilding;
      this.groupTap.clear();
      if(this.selectedIslanders.size>0){
        const people=[...this.selectedIslanders].map(id=>this.colony.byId(id)).filter((i):i is Islander=>!!i);
        const count=this.colony.assignGroup(people,b,null);
        this.ui.toast(count?`${count} islanders assigned to ${b.label}.`:'No available work or storage space for this group.',count?'info':'warn');
      }else if(this.selectedIslander>=0 && this.colony.byId(this.selectedIslander) && !this.colony.byId(this.selectedIslander)!.child){
        this.ui.toast(this.colony.assign(this.colony.byId(this.selectedIslander)!,b,null));
      }else this.select({building:b.id});
      this.audio?.sfx('select',b.x,b.z);
      return;
    }
    // A pearl oyster on the beach: tapping it finds the pearl.
    if (this.pearls.tap(this.rig.camera, x, y, rect)) return;
    // An octopus: it jets away in a puff of ink.
    const octo = this.octopuses.pick(this.rig.camera, x, y, rect);
    if (octo) {
      this.octopuses.startle(octo, this.rig.camera.position.x, this.rig.camera.position.z);
      this.ui.toast('An octopus jets away in a cloud of ink!');
      this.audio?.sfx('splash', octo.x, octo.z);
      return;
    }
    // A grave: who lies there.
    const gp = this.pickGround(x, y), grave = gp && this.passings.graves.near(gp.x, gp.z, 0.45);
    // Moving a grave: this tap chooses its new place (tapping the grave itself calls it off).
    if (this.movingGrave) {
      const mg = this.movingGrave, G = this.passings.graves;
      if (grave === mg || !gp) { this.movingGrave = null; G.showGhost(null); this.ui.setHint(null); return; }
      // With a mouse the ghost is already under the pointer. By touch, the first tap sets the ghost
      // down to look at; tapping the ghost again places the grave there.
      const shown = G.ghostAt && Math.hypot(G.ghostAt.x - gp.x, G.ghostAt.z - gp.z) < 0.7;
      if (!shown) {
        this.ghostGrave(gp.x, gp.z);
        this.ui.setHint(`Tap the ghost again to place ${mg.name}’s grave there, or tap somewhere else (tap the grave to cancel).`);
        return;
      }
      const at = G.ghostAt!, why = this.passings.moveGrave(mg, at.x, at.z, this.graveYaw);
      if (why) { this.ui.toast(why, 'warn'); return; }
      this.movingGrave = null;
      G.showGhost(null);
      this.ui.setHint(null);
      this.audio?.sfx('select', mg.x, mg.z);
      this.ui.toast(`${mg.name}’s grave has been moved.`);
      return;
    }
    if (grave) {
      const yard = this.passings.inGraveyard(grave), free = this.passings.plotFree;
      this.ui.dialog.push({
        icon: 'home', kicker: `${grave.urn ? 'Given to the pyre' : 'Laid to rest'} on day ${grave.day}`, always: true, art: 'death',
        title: grave.urn ? `The ashes of ${grave.name}` : `Here lies ${grave.name}`,
        body: yard ? `This ${grave.urn ? 'urn rests' : 'grave lies'} in the graveyard. You can move it to open ground of your choosing.`
          : free ? `You can move this ${grave.urn ? 'urn' : 'grave'} to open ground of your choosing, or into a free plot in the graveyard.`
          : `You can move this ${grave.urn ? 'urn' : 'grave'} to open ground of your choosing. Build a graveyard (or free a plot) to move it there.`,
        actions: [
          { label: grave.urn ? 'Move urn' : 'Move grave', primary: true, run: () => { this.movingGrave = grave; this.graveYaw = grave.yaw; this.ui.setHint(`Choose where ${grave.name}’s grave should go. Turn it with R (Shift+R the other way), or press, hold and drag (tap the grave to cancel).`); } },
          ...(!yard && free ? [{ label: 'Move to graveyard', run: () => { if (this.passings.moveToGraveyard(grave)) this.ui.toast(`${grave.name} now rests in the graveyard.`); } }] : []),
          { label: 'Leave it' },
        ],
      });
      return;
    }
    // A rope bridge: offer to take it down.
    const bi = gp ? this.world.cellIndexAt(gp.x, gp.z) : -1;
    if (bi >= 0 && this.world.bridge[bi]) {
      const cells = this.bridgeCells(bi), back = Math.floor((cells.length * PATHS.bridgeWood) / 2);
      this.ui?.dialog.push({
        icon: 'ask', kicker: 'Rope bridge', always: true, art: 'bridge',
        title: `Rope bridge · ${cells.length} section${cells.length === 1 ? '' : 's'}`,
        body: `Take the whole bridge down? Half its wood comes back (${back} wood).`,
        actions: [
          { label: 'Demolish', primary: true, run: () => this.demolishBridge(bi) },
          { label: 'Keep it' },
        ],
      });
      this.audio?.sfx('select', gp!.x, gp!.z);
      return;
    }
    // The voyage ship (or a green orb over goods or bargains waiting): its Trade Dock's card.
    const vdock = this.voyage.pick(this.rig.camera, x, y, rect);
    if (vdock) {
      this.select({ building: vdock.id });
      this.audio?.sfx('select', vdock.x, vdock.z);
      return;
    }
    const isl = this.colony.pick(this.rig.camera, x, y, rect);
    const current = this.selectedIslander >= 0 ? this.colony.byId(this.selectedIslander) : undefined;
    if (isl) {
      const point = new THREE.Vector3(), idleIds: number[] = [];
      for (const person of this.colony.list) {
        if (!idleForGroup(person)) continue;
        point.set(person.x, person.y + 0.5, person.z).project(this.rig.camera);
        if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && point.z >= -1 && point.z <= 1) idleIds.push(person.id);
      }
      if (idleForGroup(isl) && !idleIds.includes(isl.id)) idleIds.push(isl.id);
      const group = this.groupTap.tap(isl.id, performance.now(), x, y, idleIds);
      this.select({ islander: isl.id });
      if (group) {
        for (const id of group) if (this.colony.byId(id)) this.selectedIslanders.add(id);
        this.ui.toast(`${this.selectedIslanders.size} islanders selected. Choose Collect wood or Collect stone, or tap a resource.`);
      }
      this.audio?.sfx('select', isl.x, isl.z);
      return;
    }
    this.groupTap.clear();
    // Animals: with an islander selected, send them after it; otherwise select it.
    const animal = this.wildlife.animals.pick(this.rig.camera, x, y, rect);
    if (animal && animal.pen < 0 && !animal.heldBy) {
      if (current && !current.child) {
        this.captureAnimal(animal.id, current);
        return;
      }
      this.select({ animal: animal.id });
      this.audio?.sfx('select', animal.x, animal.z);
      return;
    }
    const dog = this.dogs.pick(this.rig.camera, x, y, rect, 16);
    if (dog) {
      this.select({ animal: DOG_BASE + dog.id });
      this.audio?.sfx('select', dog.x, dog.z);
      return;
    }
    const jag = this.jaguars.pick(this.rig.camera, x, y, rect, 20);
    if (jag) {
      this.select({ animal: JAG_BASE + jag.id });
      this.audio?.sfx('select', jag.x, jag.z);
      return;
    }
    const monkey = this.wildlife.monkeys.pick(this.rig.camera, x, y, rect, 14);
    if (monkey) {
      if (current && !current.child) {
        this.captureAnimal(MONKEY_BASE + monkey.id, current);
        return;
      }
      this.select({ animal: MONKEY_BASE + monkey.id });
      this.audio?.sfx('select', monkey.x, monkey.z);
      return;
    }
    if ((!p || p.y <= 0.05) && this.marine.tapWhale(this.ray.ray)) return;

    if (this.selectedIslanders.size > 0) {
      const plant = p ? this.veg.findNearest(p.x, p.z, 2, q => this.veg.isChoppable(q) || this.veg.isMineable(q) || this.veg.hasFruit(q)) : null;
      if (plant && p && Math.hypot(plant.x - p.x, plant.z - p.z) < 1.5) {
        const people = [...this.selectedIslanders].map(id => this.colony.byId(id)).filter((i): i is Islander => !!i);
        const count = this.colony.assignGroup(people, null, plant);
        this.ui.toast(count ? `${count} islanders assigned to ${plant?.kind === 'rock' ? 'collect stone' : plant && (plant.kind === 'apple' || plant.kind === 'banana') ? 'gather fruit' : 'collect wood'}.` : 'No available work or storage space for this group.', count ? 'info' : 'warn');
        this.audio?.sfx('click');
        return;
      }
    }
    // With an islander selected, clicking a building or resource assigns them to it.
    if (current && !current.child) {
      if (p) {
        const plant = this.veg.findNearest(p.x, p.z, 2, (q) => this.veg.isChoppable(q) || this.veg.isMineable(q) || this.veg.hasFruit(q));
        if (plant && Math.hypot(plant.x - p.x, plant.z - p.z) < 1.5) {
          this.ui.toast(this.colony.assign(current, null, plant));
          this.audio?.sfx('click');
          return;
        }
      }
    }
    this.select(null);
  }

  collectWithSelectedGroup(resource: 'wood' | 'stone'): void {
    const people = [...this.selectedIslanders].map(id => this.colony.byId(id)).filter((i): i is Islander => !!i);
    if (!people.length) return;
    const x = people.reduce((sum, i) => sum + i.x, 0) / people.length;
    const z = people.reduce((sum, i) => sum + i.z, 0) / people.length;
    const plant = this.veg.findNearest(x, z, 60, p => resource === 'wood' ? this.veg.isChoppable(p) : this.veg.isMineable(p));
    if (!plant) { this.ui.toast(`No available ${resource === 'wood' ? 'trees' : 'stone'} nearby.`, 'warn'); return; }
    const count = this.colony.assignGroup(people, null, plant);
    this.ui.toast(count ? `${count} islanders collecting ${resource}.` : 'No available workers or storage space.', count ? 'info' : 'warn');
  }

  /** Player order: capture / hunt an animal (optionally with a chosen islander). */
  roundUpAnimals(pen: Building): void {
    if (!pen.complete || (pen.key !== 'pigpen' && pen.key !== 'chickenpen')) return;
    const species = pen.key === 'pigpen' ? 'pig' : 'chicken';
    const animals = this.wildlife.animals.list.filter(a => a.sp === species && this.wildlife.animals.capturable(a));
    const n = this.colony.roundUp(pen, animals);
    this.ui.toast(n ? `${n} idle islander${n === 1 ? '' : 's'} rounding up ${species === 'pig' ? 'pigs' : 'chickens'} for this pen.` :
      animals.length ? 'No idle adults are available to round up animals.' : `No wild ${species === 'pig' ? 'pigs' : 'chickens'} are available.`, n ? 'info' : 'warn');
  }

  captureAnimal(id: number, who: Islander | null = null): boolean {
    const r = this.colony.orderCapture(who, id);
    this.ui.toast(r.msg, r.ok ? 'info' : 'warn');
    this.audio?.sfx(r.ok ? 'click' : 'deny');
    return r.ok;
  }

  private jettyAt(p: THREE.Vector3 | null): Building | undefined {
    if (!p) return undefined;
    return this.buildings.list.filter((b) => b.key === 'jetty' || b.key === 'tradedock').find((j) => {
      // Anywhere along the deck counts.
      for (let t = 0; t <= 1; t += 0.2) {
        if (Math.hypot(j.x + (j.dockX - j.x) * t - p.x, j.z + (j.dockZ - j.z) * t - p.z) < 1.3) return true;
      }
      return false;
    });
  }

  /** Lay (or lift) stone or dirt paths on the cells under the brush (path = 1 stone, 2 dirt). */
  private paintPath(p: THREE.Vector3, add: boolean, dirt = false): void {
    const w = this.world;
    const ccx = Math.floor(p.x + w.half), ccz = Math.floor(p.z + w.half);
    let changed = 0, short = false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        if (!w.inBounds(cx, cz)) continue;
        if (Math.hypot(w.centerX(cx) - p.x, w.centerZ(cz) - p.z) > PATHS.radius) continue;
        const i = w.idx(cx, cz);
        if (add) {
          // A stone path can be laid over dirt (upgrading it), not the other way round.
          if (w.path[i] === 1 || (dirt && w.path[i]) || !w.isLandCell(i) || w.occ[i] !== 0) continue;
          const cost = { wood: 0, stone: dirt ? PATHS.dirtCost : PATHS.stonePerCell, belief: 0 };
          if (!this.eco.canAfford(cost)) {
            short = true;
            continue;
          }
          this.eco.spend(cost);
          w.path[i] = dirt ? 2 : 1;
          changed++;
        } else if (w.canal[i]) {
          // Fill the canal back in.
          w.canal[i] = 0;
          w.layer[i] += 1;
          w.riverY[i] = NaN;
          this.markCanal(cx, cz);
          changed++;
        } else if (w.path[i] || w.bridge[i]) {
          if (w.bridge[i]) this.bridgeDirty = true;
          w.path[i] = 0;
          w.bridge[i] = 0;
          changed++;
        }
      }
    }
    if (short) this.ui.setHint('<b>Not enough stone</b> for more path');
    if (changed) {
      this.pathDirty = true;
      w.navigationVersion++;
      this.audio?.sfx(add ? 'place' : 'click', p.x, p.z);
    }
  }
  /** Plant (or dig up) the garden under the brush. */
  private paintGarden(p: THREE.Vector3, start: boolean): void {
    this.garden.paint(p.x, p.z, this.tool as GardenBrush, start);
    if (this.tool === 'trees' && this.garden.short) this.ui.setHint(`<b>Not enough Belief</b> to plant more trees (${GARDEN.treeCost} each)`);
    else if (this.garden.full && this.tool !== 'unplant') this.ui.setHint(`<b>The garden is full</b> (${GARDEN.max} plants): dig some up to plant more`);
  }

  /**
   * Restore grass under the brush: trodden wear, dirt tracks and any stray bare soil grow back to
   * grass (the tufts and flowers return too). Stone paths are left alone.
   */
  private paintGrass(p: THREE.Vector3): void {
    const w = this.world;
    const R = PATHS.regrassRadius;
    const ccx = Math.floor(p.x + w.half), ccz = Math.floor(p.z + w.half);
    const n = Math.ceil(R);
    let changed = 0;
    for (let dz = -n; dz <= n; dz++) {
      for (let dx = -n; dx <= n; dx++) {
        const cx = ccx + dx, cz = ccz + dz;
        if (!w.inBounds(cx, cz)) continue;
        if (Math.hypot(w.centerX(cx) - p.x, w.centerZ(cz) - p.z) > R) continue;
        const i = w.idx(cx, cz);
        if (!w.isLandCell(i)) continue;
        if (w.wear[i] > 0) {
          w.wear[i] = 0;
          changed++;
        }
        if (w.path[i] === 2) {
          w.path[i] = 0;
          changed++;
        }
        if (w.soil[i] > 0 && w.occ[i] === 0) {
          w.soil[i] = 0;
          changed++;
        }
      }
    }
    if (changed) {
      this.pathDirty = true;
      this.audio?.sfx('harvest', p.x, p.z);
    }
  }
  private pathDirty = false;
  private bridgeDirty = false;
  private canalDirty: [number, number, number, number] | null = null;

  private markCanal(cx: number, cz: number): void {
    const d = this.canalDirty;
    this.canalDirty = d ? [Math.min(d[0], cx), Math.min(d[1], cz), Math.max(d[2], cx), Math.max(d[3], cz)] : [cx, cz, cx, cz];
  }

  /**
   * Dig a canal: each new section must touch existing water (sea, river, pool or canal), so
   * channels grow out from the water into the land. The ground is dug down a terrace and filled.
   */
  private paintCanal(p: THREE.Vector3): void {
    const w = this.world;
    const ccx = Math.floor(p.x + w.half), ccz = Math.floor(p.z + w.half);
    const cost = { wood: PATHS.canalWood, stone: 0, belief: 0 };
    const cells: [number, number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      if (!w.inBounds(cx, cz)) continue;
      const d = Math.hypot(w.centerX(cx) - p.x, w.centerZ(cz) - p.z);
      if (d <= 0.72) cells.push([cx, cz, d]);
    }
    cells.sort((a, b) => a[2] - b[2]);
    let n = 0, short = false;
    const isWater = (i: number) => w.layer[i] <= 0 || !Number.isNaN(w.riverY[i]);
    for (const [cx, cz] of cells) {
      const i = w.idx(cx, cz);
      if (w.layer[i] < 1 || !Number.isNaN(w.riverY[i]) || w.occ[i] || w.bridge[i]) continue;
      let wet = false;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.inBounds(cx + ox, cz + oz) && isWater(w.idx(cx + ox, cz + oz))) wet = true;
      if (!wet) continue;
      if (!this.eco.canAfford(cost)) {
        short = true;
        break;
      }
      this.eco.spend(cost);
      this.eco.add('wood', this.veg.clearArea(cx, cz, 1, 1));
      w.layer[i] -= 1;
      // Dug down to sea level on the shore, it simply floods as part of the sea; inland it holds
      // its own channel water (levelled against its banks when the water surface is rebuilt).
      w.riverY[i] = w.layer[i] <= 0 ? NaN : w.layerY(w.layer[i]) + 0.7 * w.H;
      w.canal[i] = 1;
      w.path[i] = 0;
      w.forest[i] = 0;
      this.markCanal(cx, cz);
      n++;
    }
    if (short) this.ui.setHint('<b>Not enough wood</b> to dig further');
    if (n) this.audio?.sfx('sculpt', p.x, p.z);
  }

  /** Every deck of the rope bridge that cell `i` is part of. */
  private bridgeCells(i: number): number[] {
    const w = this.world, seen = new Set([i]), todo = [i];
    while (todo.length) {
      const c = todo.pop()!, x = c % w.N, z = Math.floor(c / w.N);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!w.inBounds(x + dx, z + dz)) continue;
        const n = w.idx(x + dx, z + dz);
        if (w.bridge[n] && !seen.has(n)) { seen.add(n); todo.push(n); }
      }
    }
    return [...seen];
  }

  /** Take a rope bridge down, with half its wood back. */
  demolishBridge(i: number): number {
    const w = this.world;
    if (!w.bridge[i]) return 0;
    const cells = this.bridgeCells(i);
    for (const c of cells) w.bridge[c] = 0;
    this.eco.add('wood', Math.floor((cells.length * PATHS.bridgeWood) / 2));
    this.bridgeDirty = true;
    this.pathDirty = true;
    w.navigationVersion++;
    const c = cells[0];
    this.audio?.sfx('treefall', w.centerX(c % w.N), w.centerZ(Math.floor(c / w.N)));
    this.ui?.toast('The rope bridge has been taken down.');
    this.save();
    return cells.length;
  }

  /** Lay rope bridge decks over shallow water under the brush, growing out from the shore. */
  private paintBridge(p: THREE.Vector3): void {
    const w = this.world;
    const ccx = Math.floor(p.x + w.half), ccz = Math.floor(p.z + w.half);
    const cost = { wood: PATHS.bridgeWood, stone: 0, belief: 0 };
    let n = 0, short = false;
    // Nearest cells first so a drag grows the bridge continuously.
    const cells: [number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      if (!w.inBounds(cx, cz)) continue;
      const d = Math.hypot(w.centerX(cx) - p.x, w.centerZ(cz) - p.z);
      if (d <= 0.75) cells.push([w.idx(cx, cz), d]);
    }
    cells.sort((a, b) => a[1] - b[1]);
    for (const [i] of cells) {
      if (!this.bridges.canBridge(i)) continue;
      if (!this.eco.canAfford(cost)) {
        short = true;
        break;
      }
      this.eco.spend(cost);
      w.bridge[i] = 1;
      n++;
    }
    if (short) this.ui.setHint('<b>Not enough wood</b> for more bridge');
    if (n) {
      this.bridgeDirty = true;
      w.navigationVersion++;
      this.audio?.sfx('build', p.x, p.z);
    }
  }
  private pathLast: { x: number; z: number } | null = null;

  private markAt(p: THREE.Vector3, tap: boolean): void {
    let n = this.veg.markArea(p.x, p.z, 2, true);
    if (tap && n === 0) n = this.veg.markArea(p.x, p.z, 1.5, false);
    if (n) this.audio?.sfx('mark', p.x, p.z);
    this.stats.marked = this.veg.markedCount;
  }

  private toolDrag(x: number, y: number, start: boolean): void {
    this.onHover(x, y);
    const p = this.pickGround(x, y, false);
    if (!p) return;
    if (this.tool === 'harvest') {
      this.harvestDrag = true;
      this.markAt(p, false);
      return;
    }
    if (this.tool === 'area') {
      if (start || !this.areaFrom) { this.areaFrom = { x: p.x, z: p.z }; this.areaSel = null; }
      const a = this.areaFrom, found = this.veg.inRect(a.x, a.z, p.x, p.z);
      this.drawArea(a.x, a.z, p.x, p.z);
      this.ui.setHint(`Selecting · <b>${found.trees.length}</b> trees · <b>${found.rocks.length}</b> rocks${found.logs.length ? ` · <b>${found.logs.length}</b> fallen logs` : ''} · let go to choose`);
      this.areaTo = { x: p.x, z: p.z };
      return;
    }
    if (PAINT_TOOLS.includes(this.tool)) {
      // Fill in between pointer samples so a quick drag still lays a continuous path.
      const last = start ? null : this.pathLast;
      const n = last ? Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.z - last.z) / 0.4)) : 1;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        _pathP.set(last ? last.x + (p.x - last.x) * t : p.x, p.y, last ? last.z + (p.z - last.z) * t : p.z);
        if (this.tool === 'bridge') this.paintBridge(_pathP);
        else if (this.tool === 'canal') this.paintCanal(_pathP);
        else if (this.tool === 'regrass') this.paintGrass(_pathP);
        else if (GARDEN_TOOLS.includes(this.tool)) this.paintGarden(_pathP, start && k === 1);
        else this.paintPath(_pathP, this.tool !== 'unpath', this.tool === 'dirtpath');
      }
      this.pathLast = { x: p.x, z: p.z };
      return;
    }
    const mode = this.tool as SculptMode;
    if (start) this.sculptor.begin(mode, p.x, p.z);
    else this.sculptor.apply(p.x, p.z);
    if (this.sculptor.starved) this.ui.setHint('<b>Not enough Belief</b> to keep sculpting');
    this.audio?.sfx('sculpt', p.x, p.z);
  }

  private areaTo: { x: number; z: number } | null = null;

  /** Draw the selected area on the ground between two corners (a fill and an outline following the land). */
  private drawArea(x0: number, z0: number, x1: number, z1: number): void {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), az = Math.min(z0, z1), bz = Math.max(z0, z1);
    const nx = Math.min(40, Math.max(1, Math.ceil((bx - ax) / 0.5))), nz = Math.min(40, Math.max(1, Math.ceil((bz - az) / 0.5)));
    const ground = (x: number, z: number) => Math.max(this.world.groundY(x, z), SEA_SURFACE) + 0.05;
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = ax + ((bx - ax) * i) / nx, z = az + ((bz - az) * j) / nz;
      pos.push(x, ground(x, z), z);
      if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const fill = this.areaFill.geometry;
    fill.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fill.setIndex(idx);
    fill.computeBoundingSphere();
    const ring: number[] = [];
    const edge = (xa: number, za: number, xb: number, zb: number, n: number) => { for (let k = 0; k < n; k++) { const t = k / n, x = xa + (xb - xa) * t, z = za + (zb - za) * t; ring.push(x, ground(x, z) + 0.02, z); } };
    edge(ax, az, bx, az, nx); edge(bx, az, bx, bz, nz); edge(bx, bz, ax, bz, nx); edge(ax, bz, ax, az, nz);
    this.areaLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    this.areaLine.geometry.computeBoundingSphere();
    this.areaFill.visible = this.areaLine.visible = true;
  }

  /** Forget the selected area (and stop drawing it). */
  clearAreaSelection(): void {
    this.areaSel = null;
    this.areaFrom = this.areaTo = null;
    this.areaFill.visible = this.areaLine.visible = false;
  }

  /** Order the selected area cleared: islanders fell its trees, carry off its logs and quarry its rocks. */
  /**
   * Warriors with a jaguar or alligator within reach turn to face it and fight (see shownAnim);
   * the foe is only remembered for the pose.
   */
  private markFoes(dt: number): void {
    const foes: { x: number; z: number }[] = [];
    for (const j of this.jaguars.list) if (j.state !== 'dead' && j.state !== 'rest') foes.push(j);
    for (const g of this.gators.list) if (g.state !== 'dead' && g.state !== 'float' && g.state !== 'dive') foes.push(g);
    for (const isl of this.colony.list) {
      if (!isl.warrior) continue;
      let best: { x: number; z: number } | null = null, bd = 7;
      if (!isl.hidden && foes.length) for (const f of foes) {
        const d = Math.hypot(f.x - isl.x, f.z - isl.z);
        if (d < bd) { bd = d; best = f; }
      }
      isl.foe = best ? { x: best.x, z: best.z } : null;
      if (best && dt > 0) {
        let diff = Math.atan2(best.x - isl.x, best.z - isl.z) - isl.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        isl.heading += diff * Math.min(1, dt * 8);
      }
    }
  }

  // ---------------- Districts ----------------

  /** Painted districts: houses built (or upgraded) inside take the district's style. Newest wins where they overlap. */
  districts: { name: string; style: HouseStyle; x0: number; z0: number; x1: number; z1: number }[] = [];
  private districtGroup = new THREE.Group();
  private districtsShown = false;

  districtAt(x: number, z: number): (typeof this.districts)[number] | undefined {
    for (let i = this.districts.length - 1; i >= 0; i--) {
      const d = this.districts[i];
      if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d;
    }
    return undefined;
  }

  /** Districts overlapping the selected area. */
  districtsInSelection(): (typeof this.districts)[number][] {
    const s = this.areaSel;
    if (!s) return [];
    const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1), z0 = Math.min(s.z0, s.z1), z1 = Math.max(s.z0, s.z1);
    return this.districts.filter((d) => d.x0 < x1 && d.x1 > x0 && d.z0 < z1 && d.z1 > z0);
  }

  /** Make the selected area a district of a style. Houses in it take the look as they are built or upgraded. */
  makeDistrict(style: HouseStyle): void {
    const s = this.areaSel;
    if (!s || !this.districts) return;
    const base = HOUSE_STYLES[style].quarter;
    const taken = new Set(this.districts.map((d) => d.name));
    let name = base, n = 2;
    while (taken.has(name)) name = `${base} ${['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n] ?? n}`, n++;
    this.districts.push({ name, style, x0: Math.min(s.x0, s.x1), z0: Math.min(s.z0, s.z1), x1: Math.max(s.x0, s.x1), z1: Math.max(s.z0, s.z1) });
    if (this.districts.length > 64) this.districts.shift();
    this.audio?.sfx('place');
    this.ui.toast(`${name} founded: new homes here are built in the ${HOUSE_STYLES[style].name.toLowerCase()} style, and homes already here take it on when they are next upgraded.`);
    this.clearAreaSelection();
    this.showDistricts(this.tool === 'area');
  }

  /** Remove the districts the selected area overlaps (their houses keep the look they have). */
  removeDistricts(): void {
    const gone = new Set(this.districtsInSelection());
    if (!gone.size) return;
    this.districts = this.districts.filter((d) => !gone.has(d));
    this.ui.toast(gone.size === 1 ? `${[...gone][0].name} removed. Its homes keep their look.` : `${gone.size} districts removed. Their homes keep their look.`);
    this.clearAreaSelection();
    this.showDistricts(this.tool === 'area');
  }

  /** While the Select tool is out, tint each district on the ground and float its name over it. */
  private showDistricts(on: boolean): void {
    if (!this.districtGroup.parent) this.scene.add(this.districtGroup);
    for (const o of [...this.districtGroup.children]) {
      o.removeFromParent();
      const m = o as THREE.Mesh | THREE.Sprite;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material & { map?: THREE.Texture | null };
      mat.map?.dispose();
      mat.dispose();
    }
    this.districtsShown = on;
    if (!on) return;
    const ground = (x: number, z: number) => Math.max(this.world.groundY(x, z), SEA_SURFACE) + 0.04;
    for (const d of this.districts) {
      const nx = Math.min(40, Math.max(1, Math.ceil((d.x1 - d.x0) / 0.6))), nz = Math.min(40, Math.max(1, Math.ceil((d.z1 - d.z0) / 0.6)));
      const pos: number[] = [], idx: number[] = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = d.x0 + ((d.x1 - d.x0) * i) / nx, z = d.z0 + ((d.z1 - d.z0) * j) / nz;
        pos.push(x, ground(x, z), z);
        if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const tint = HOUSE_STYLES[d.style].tint;
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.18, depthWrite: false }));
      fill.renderOrder = 3;
      const ring: number[] = [];
      const edge = (xa: number, za: number, xb: number, zb: number, n: number) => { for (let k = 0; k < n; k++) { const t = k / n, x = xa + (xb - xa) * t, z = za + (zb - za) * t; ring.push(x, ground(x, z) + 0.02, z); } };
      edge(d.x0, d.z0, d.x1, d.z0, nx); edge(d.x1, d.z0, d.x1, d.z1, nz); edge(d.x1, d.z1, d.x0, d.z1, nx); edge(d.x0, d.z1, d.x0, d.z0, nz);
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ring, 3)), new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.85 }));
      // The name on a banner over the middle.
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 96;
      const c2 = canvas.getContext('2d');
      if (c2) {
        c2.fillStyle = 'rgba(16,35,41,0.82)';
        c2.beginPath(); c2.roundRect(8, 12, 496, 72, 18); c2.fill();
        c2.strokeStyle = '#' + tint.toString(16).padStart(6, '0'); c2.lineWidth = 4; c2.stroke();
        c2.fillStyle = '#e8c66b'; c2.font = '700 38px Trebuchet MS, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
        c2.fillText(d.name.toUpperCase(), 256, 50);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      const mx = (d.x0 + d.x1) / 2, mz = (d.z0 + d.z1) / 2;
      label.position.set(mx, ground(mx, mz) + 2.2, mz);
      label.scale.set(5.3, 1, 1);
      label.renderOrder = 30;
      this.districtGroup.add(fill, line, label);
    }
  }

  clearSelectedArea(): void {
    const s = this.areaSel;
    if (!s) return;
    const n = this.veg.orderClearing([...s.trees, ...s.logs, ...s.rocks]);
    if (n) this.colony.startClearing();
    this.stats.cleared += n;
    this.stats.marked = this.veg.markedCount;
    this.audio?.sfx('mark', (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
    const parts = [s.trees.length && `${s.trees.length} tree${s.trees.length > 1 ? 's' : ''}`, s.logs.length && `${s.logs.length} fallen log${s.logs.length > 1 ? 's' : ''}`, s.rocks.length && `${s.rocks.length} rock${s.rocks.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    this.ui.toast(n ? `Islanders will clear the area: ${parts}.` : 'That area is already being cleared.');
    this.clearAreaSelection();
    this.ui.setHint(null);
  }

  private toolDragEnd(): void {
    if (this.tool === 'area' && this.areaFrom) {
      const a = this.areaFrom, b = this.areaTo ?? a;
      this.areaFrom = null;
      const found = this.veg.inRect(a.x, a.z, b.x, b.z);
      // Bare ground can still be made a district; only a tap (no area at all) selects nothing.
      if (Math.abs(b.x - a.x) < 1.5 || Math.abs(b.z - a.z) < 1.5) {
        this.clearAreaSelection();
        this.ui.setHint('Drag over an area to select it');
        return;
      }
      this.select(null);
      this.areaSel = { x0: a.x, z0: a.z, x1: b.x, z1: b.z, ...found };
      this.ui.setHint(null);
      return;
    }
    if (this.harvestDrag) {
      this.harvestDrag = false;
      this.stats.marked = this.veg.markedCount;
      return;
    }
    if (this.sculptor.active) {
      this.sculptor.end();
      this.stats.sculpted = this.sculptor.total;
    }
  }

  private onKey(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if (this.wildlifeView?.active) {
      if (k === 'escape') this.toggleWildlife();
      return;
    }
    if (k >= '1' && k <= '9') {
      const t = TOOLBAR[parseInt(k, 10) - 1];
      if (t?.id === 'terrain') this.ui.toggleTerrain();
      else if (t?.id === 'flora') this.ui.toggleFlora();
      else if (t?.id === 'blessings') this.ui.toggleBlessings();
      else if (k === '6' || k === '7') { this.ui.closePopups(); this.setTool(k === '6' ? 'rain' : 'calm'); }
      else if (t) {
        this.ui.closePopups();
        this.setTool(t.id);
      }
    } else if (k === ' ') {
      e.preventDefault();
      this.togglePause();
    } else if (k === 'escape') {
      if (!this.ui.closeModals()) this.cancel();
    } else if (k === 'r' && this.movingGrave) {
      // Turn the grave in 15° steps (R one way, Shift+R the other) so rows can be lined up.
      this.graveYaw += (e.shiftKey ? -1 : 1) * Math.PI / 12;
      const at = this.passings.graves.ghostAt;
      if (at) this.ghostGrave(at.x, at.z);
    } else if (k === 'r' && this.placing) {
      this.placeRot = (this.placeRot + 1) % 4;
      if (this.hoverPoint) this.updateGhost(this.hoverPoint);
    } else if (k === 'h' || k === '?') this.ui.toggleHelp();
    else if (k === 'm') this.toggleMute();
    else if (k === 'o') this.rig.toggleOverview();
    else if (k === 'v') this.ui.toggleZen();
    else if (k === 'f' && this.selectedIslander >= 0) this.follow(this.followId === this.selectedIslander ? -1 : this.selectedIslander);
  }

  private onBuildingComplete(b: Building): void {
    this.completeHandler?.(b);
    const shot = b.key === 'greattemple' ? 'greatTemple' : b.key === 'temple' ? 'temple' : isWonder(b.key) ? 'wonder' : null;
    if (shot) this.cinematics?.play(shot, { x: b.x, z: b.z, radius: Math.max(b.w, b.d) / 2 });
  }

  /**
   * Follow an islander with the camera (or stop, with -1): it glides over and closes in to a
   * comfortable distance. Zoom and turning still work while following. Their life goes on exactly
   * as before; only the camera moves.
   */
  follow(id: number): void {
    this.followId = id;
    const f = this.colony.byId(id);
    if (!f) return;
    // Aim straight at them (the rig glides the camera over); after that the aim eases along behind them.
    this.rig.goal.dist = Math.min(this.rig.goal.dist, FOLLOW_DISTANCE);
    this.rig.goal.x = f.x;
    this.rig.goal.z = f.z;
  }

  /**
   * The next frame as a picture: just the island, as drawn (the interface is HTML over the canvas,
   * so it is never in it). Read straight after the frame renders, before the canvas is cleared.
   */
  capturePhoto(type = 'image/jpeg', quality = 0.92): Promise<Blob | null> {
    return new Promise((resolve) => {
      const post = this.post, render = post.render;
      post.render = (...args: Parameters<PostFX['render']>) => {
        render.apply(post, args);
        post.render = render;
        this.renderer.domElement.toBlob(resolve, type, quality);
      };
    });
  }

  /**
   * Zoomed far out, animals are a few pixels across and their shadows smaller still: they stop
   * casting them (each animal is thousands of triangles drawn a second time for the shadow map).
   */
  private smallShadowsOff = false;
  private smallShadows(dist: number): void {
    const off = this.smallShadowsOff ? dist > SMALL_SHADOWS_TO * 0.9 : dist > SMALL_SHADOWS_TO;
    if (off === this.smallShadowsOff) return;
    this.smallShadowsOff = off;
    for (const root of [this.wildlife.animals.group, this.dogs.meshes.group, this.jaguars.meshes.group]) root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      if (off) { o.userData.castShadowWas = o.castShadow; o.castShadow = false; }
      else if (o.userData.castShadowWas !== undefined) o.castShadow = o.userData.castShadowWas;
    });
  }

  /** Offer today's chest if it hasn't been opened (not in sandbox, nor during the tutorial). */
  private offerChest(): void {
    if (this.eco.godMode || this.stopped || this.ui.tutorialOpen || this.photoMode) return;
    const now = new Date(), today = dayKey(now);
    if (this.chestOffered === today) return;
    const chest = chestFor(loadChest(), now);
    if (!chest) return;
    this.chestOffered = today;
    this.ui.dailyChest(chest.day, chest.pearls, () => {
      // Re-check on opening, in case it was opened in another window meanwhile.
      const again = chestFor(loadChest(), new Date());
      if (!again) return;
      saveChest({ last: dayKey(new Date()), streak: again.day });
      this.eco.goods.pearls += again.pearls;
      this.save();
      this.audio?.sfx('milestone');
      this.ui.toast(`+${again.pearls} pearl${again.pearls === 1 ? '' : 's'} from the daily chest`);
    });
  }

  /** When the saved island being played was last saved (0 once welcomed back), and when the app was hidden. */
  private awaySince = 0;
  private hiddenAt = 0;

  /**
   * The player has been away `seconds`: if it was a while, the islanders kept gathering (see
   * Economy.awayGains) and a welcome card says what they brought in and what the village needs next.
   */
  /**
   * Belief bubbles each frame: the Observatory's stargazers add to its bubble; once the Great
   * Temple stands, bubbles half full pop by themselves; and the bubbles are drawn.
   */
  private updateBelief(dt: number, realDt: number): void {
    const B = this.buildings.bubbles, list = this.buildings.list;
    if (dt > 0) {
      for (const b of list) if (b.key === 'observatory' && b.complete && b.workers.size) B.gather(b, BELIEF_BUBBLE.observatoryPerSecond * dt);
      B.auto = list.some((b) => b.key === 'greattemple' && b.complete && !b.ruined);
      if (B.auto) for (const b of list) if (hasBubble(b) && B.fill(b) >= BELIEF_BUBBLE.autoAt && B.collect(b) > 0) this.beliefOrbs.pop(b);
    }
    const shown = !this.photoMode && !this.flying && !this.wildlifeView?.active && !this.eco.godMode;
    this.beliefOrbs.update(list, (b) => (hasBubble(b) ? B.fill(b) : 0), BELIEF_BUBBLE.showFrom, shown, this.rig.cur.dist, realDt);
  }

  /** Tapped a belief bubble: it pops with a note of the tune and its belief goes into the store. */
  private collectBelief(b: Building): void {
    const got = this.buildings.bubbles.collect(b);
    if (got <= 0) {
      // The store is full: the bubble waits.
      this.audio?.sfx('deny');
      if (performance.now() - this.beliefFullWarned > 20000) {
        this.beliefFullWarned = performance.now();
        this.ui.toast('Your Belief is full. Spend it on god powers, or raise and upgrade temples to hold more.', 'info');
      }
      return;
    }
    const now = performance.now() / 1000;
    this.melody.step = now - this.melody.at < BELIEF_BUBBLE.melodyGap ? (this.melody.step + 1) % 8 : 0;
    this.melody.at = now;
    this.audio?.note(this.melody.step);
    haptic('light');
    if (b.belief < 0.01) this.beliefOrbs.pop(b);
    this.stats.beliefCollected++;
  }

  private returned(seconds: number): void {
    if (!(seconds >= WELCOME_AFTER) || this.stopped || this.eco.godMode) return;
    const gains = this.eco.awayGains(seconds);
    // Belief kept gathering in the bubbles over homes and temples, waiting to be collected.
    this.buildings.bubbles.away(this.buildings.list, Math.min(seconds, 4 * 3600), AWAY_PACE, (id) => this.colony.byId(id)?.happy ?? 0,
      // The temples', decree's and people's love's shares, as when playing (not the Rainbow Blessing's: that is brief).
      this.colony.sacredFactor() * this.buildings.decreeFactor('gods') * this.devotion.belief);
    this.ui.welcomeBack(seconds, gains);
  }

  private markerTime = 0;
  /** A small gold speech bubble bobbing over each islander with a request (hidden indoors and in Photo Mode). */
  private updateRequestMarkers(realDt: number): void {
    const list = this.requests?.list ?? [];
    const M = this.requestMarkers;
    while (M.children.length < list.length) {
      const m = new THREE.Sprite(requestBubbleMaterial());
      m.renderOrder = 30;
      M.add(m);
    }
    this.markerTime += realDt;
    M.children.forEach((m, i) => {
      const r = list[i], who = r ? this.colony.byId(r.who) : undefined;
      // Like the mood badges: only when zoomed in close enough to see the islanders.
      m.visible = !!who && !who.hidden && !this.photoMode && !this.flying && this.rig.cur.dist < 36;
      if (!who || !m.visible) return;
      const s = 0.45 * Math.min(1.3, Math.max(1, this.rig.cur.dist / 20));
      m.position.set(who.x, who.y + 0.95 + Math.sin(this.markerTime * 2.4 + i) * 0.06 + s * 0.3, who.z);
      m.scale.set(s, s, 1);
    });
  }

  /** The islander under a screen point that the hand may pick up (not while building, sculpting or in a cinematic). */
  private grabbable(sx: number, sy: number): Islander | null {
    if (this.photoMode || this.placing || this.moving || this.awaitingFire || this.introFollow || this.explorer?.active || this.wildlifeView?.active || this.hand.held) return null;
    const isl = this.colony.pick(this.rig.camera, sx, sy, this.canvas.getBoundingClientRect());
    return isl && !isl.hidden && (!isl.flung || isl.flung.mode === 'bathe') && !isl.npc ? isl : null;
  }

  private grabStart(sx: number, sy: number): void {
    const isl = this.grabbable(sx, sy);
    if (!isl) return;
    this.cinematics?.skip();
    this.hand.grab(isl, isl.x, isl.z);
    this.select({ islander: isl.id });
    haptic('medium');
    this.audio?.sfx('select', isl.x, isl.z);
  }

  private grabMove(sx: number, sy: number): void {
    if (!this.hand.held) return;
    const p = this.pickGround(sx, sy);
    if (p) this.hand.moveTo(p.x, p.z);
  }

  /**
   * Strike the selected islander dead with a bolt from a clear sky. The village mourns and buries
   * them as usual, and is frightened by it.
   */
  smite(isl: Islander): void {
    this.smiteAll([isl]);
  }

  /**
   * Strike islanders dead at once, a bolt for each (a few at a time, so a crowd is a volley). The
   * first is mourned with a funeral; the rest are laid straight into graves, with one word for all.
   */
  smiteAll(people: Islander[]): void {
    const doomed = people.filter((p) => (!p.flung || p.flung.mode === 'bathe') && !p.hidden && !p.npc && this.colony.list.includes(p));
    if (!doomed.length) return;
    const camera = this.rig.camera;
    doomed.forEach((p, k) => {
      if (k < 6) this.powers.smiteBolt(p.x, p.y, p.z, camera.position.distanceTo(new THREE.Vector3(p.x, p.y + 10, p.z)));
    });
    haptic('medium');
    this.select(null);
    this.colony.moodBoost -= Math.min(0.3, 0.06 * doomed.length);
    this.devotion.smote(doomed.length);
    // They drop where they stand and lie there a moment (see fallen) before the village is told
    // and comes for the body.
    for (const p of doomed) {
      this.colony.cancelTask(p);
      p.sleeping = false;
      p.flung = { mode: 'dead', rx: 0, rz: 0, vx: 0, vy: 0, vz: 0, t: 0, wx: (p.id % 2 ? 1 : -1) * (0.8 + (p.id % 5) * 0.1), wz: 0 };
    }
    this.struck.push({ people: doomed, t: 0 });
    // Those standing near run for their lives.
    const cx = doomed.reduce((s, p) => s + p.x, 0) / doomed.length, cz = doomed.reduce((s, p) => s + p.z, 0) / doomed.length;
    const spread = Math.max(...doomed.map((p) => Math.hypot(p.x - cx, p.z - cz)));
    this.colony.scatter(cx, cz, SMITE_SCATTER + spread, (i) => doomed.includes(i));
  }

  /** When the pointer last moved over the island (a mouse hovering, not a finger that tapped once). */
  private hoverAt = -Infinity;
  private fearTimer = 0;
  private giftTimer = 240;

  /**
   * A village that fears its god shrinks from the god's hand: islanders near the pointer (or near
   * someone the hand is holding) back away from it. More afraid, from further off.
   */
  private fearOfTheHand(dt: number): void {
    const fear = this.devotion.fear;
    if (fear < 0.25 || dt <= 0 || (this.fearTimer -= dt) > 0) return;
    this.fearTimer = 0.5;
    const held = this.hand.held;
    const at = held ? { x: held.x, z: held.z } : this.cursorActive && performance.now() - this.hoverAt < 1200 ? this.cursorWorld : null;
    if (!at) return;
    this.colony.scatter(at.x, at.z, 1.4 + fear * 2.4, (i) => i === held || !!i.warrior || i.task?.kind === 'flee');
  }

  /**
   * A village that loves its god brings it offerings now and then: fruit, grain or fish from the
   * harvest, wood, or a pearl, left for the gods (more often the more they love you).
   */
  private offerings(dt: number): void {
    const love = this.devotion.love;
    if (love < 0.25 || dt <= 0 || this.eco.godMode || (this.giftTimer -= dt) > 0) return;
    this.giftTimer = 420 - love * 220 + this.rng.next() * 120;
    const givers = this.colony.list.filter((i) => !i.child && !i.npc && !i.hidden && !i.sleeping && !i.flung && i.happy > 0.6);
    if (!givers.length) return;
    const who = givers[Math.floor(this.rng.next() * givers.length)];
    const gifts: { what: string; give: () => void }[] = [
      { what: '12 fruit', give: () => this.eco.add('fruit', 12) },
      { what: '12 grain', give: () => this.eco.add('grain', 12) },
      { what: '10 fish', give: () => this.eco.add('fish', 10) },
      { what: '10 wood', give: () => this.eco.add('wood', 10) },
      { what: `${8 + Math.round(love * 10)} Belief`, give: () => this.eco.add('belief', 8 + Math.round(love * 10)) },
      { what: 'a pearl', give: () => { this.eco.goods.pearls += 1; } },
    ];
    const g = gifts[Math.floor(this.rng.next() * gifts.length)];
    g.give();
    this.ui?.toast(`${who.name} leaves an offering for you: ${g.what}.`, 'milestone', { x: who.x, z: who.z });
  }

  /** Islanders struck down and fallen, not yet mourned: each batch waits a moment on the ground. */
  private struck: { people: Islander[]; t: number }[] = [];
  private fallen(dt: number): void {
    if (!this.struck.length || dt <= 0) return;
    for (const s of this.struck) {
      s.t += dt;
      for (const p of s.people) {
        const f = p.flung;
        if (!f) continue;
        // Knees give, then over onto the ground (some forward, some back), with a small settle.
        const u = Math.min(1, s.t / 0.55), fall = u * u * (3 - 2 * u), settle = s.t > 0.55 ? Math.exp(-(s.t - 0.55) * 7) * Math.sin((s.t - 0.55) * 22) * 0.06 : 0;
        f.rx = Math.sign(f.wx) * (Math.PI / 2) * fall * (1 + settle);
        f.rz = (f.wx - Math.sign(f.wx)) * 0.5 * fall;
        // (A swimmer struck down floats at the surface.)
        p.y = Math.max(this.world.groundY(p.x, p.z) + 0.03 * fall, (freshWater(this.world, p.x, p.z)?.y ?? -Infinity) - 0.05);
      }
    }
    while (this.struck.length && this.struck[0].t >= 2.2) {
      const { people } = this.struck.shift()!;
      const here = people.filter((p) => this.colony.list.includes(p));
      for (const p of here) p.flung = undefined;
      const [first, ...rest] = here;
      if (!first) continue;
      for (const p of rest) this.passings.take(p, { kicker: '', line: '' }, true);
      const others = rest.length ? ` ${rest.length === 1 ? `${rest[0].name} fell` : `${rest.length} others fell`} with them.` : '';
      this.passings.take(first, { kicker: 'Struck down', line: `${first.name} was struck down by a bolt from a clear sky.${others} The village is afraid.` });
    }
  }

  /** Miracles of fear and love: the island they work on, and how they look and sound. */
  private setupMiracles(): void {
    this.miracleFX = new MiracleFX((x, z) => this.world.groundY(x, z));
    this.scene.add(this.miracleFX.group);
    this.miracles = new Miracles(this.eco, this.devotion, {
      people: () => this.colony.list,
      buildings: () => this.buildings.list,
      heal: (i) => this.colony.heal(i),
      scatter: (x, z, r) => this.colony.scatter(x, z, r, (i) => !!i.warrior),
      flourish: (x, z, r, grow, fruit) => { this.veg.flourish(x, z, r, grow, fruit); },
      canWakeVolcano: () => {
        const v = this.volcano;
        if (!v?.group.visible) return 'There is no volcano on this island.';
        if (v.state.phase === 'dormant') return '';
        return v.state.phase === 'cooling' ? 'The volcano is still cooling from its last stirring.' : 'The volcano is already awake.';
      },
      wakeVolcano: (rumble) => !!this.volcano?.state.wake(rumble),
      volcanoPhase: () => (this.volcano?.group.visible ? this.volcano.state.phase : null),
      moodShift: (d) => { this.colony.moodBoost += d; },
      notify: (t, k, at) => this.ui?.toast(t, k ?? 'info', at),
      effect: (id, x, z, r) => this.miracleEffect(id, x, z, r),
      unlocked: (id, on) => this.ui?.toast(on
        ? `A new miracle is yours: ${MIRACLES[id].name}. Find it under Power (6).`
        : `${MIRACLES[id].name} is lost to you until your people ${MIRACLES[id].path === 'love' ? 'love' : 'fear'} you as they did.`, on ? 'milestone' : 'info'),
    }, () => this.rng.next());
  }

  /** A miracle's sight and sound. */
  private miracleEffect(id: MiracleId, x: number, z: number, r: number): void {
    if (id === 'rainbow') {
      const fire = this.buildings.list.find((b) => b.key === 'campfire');
      x = fire?.x ?? this.rig.target.x; z = fire?.z ?? this.rig.target.z; r = 26;
      this.rainbow.show(120, 2.2);
    }
    if (id === 'volcano') { x = this.volcano.x; z = this.volcano.z; }
    this.miracleFX.start(id, x, z, r);
    const sound: Record<MiracleId, string> = { healrain: 'miracleheal', harvest: 'miracleharvest', rainbow: 'miraclerainbow', quake: 'quake', locusts: 'locusts', volcano: 'quake' };
    if (id === 'rainbow') this.audio?.sfx(sound[id]);
    else this.audio?.sfx(sound[id], x, z);
    if (MIRACLES[id].path === 'fear') haptic('medium');
  }

  /** Call one of the island-wide miracles (the Rainbow Blessing, Wake the Volcano), or pick up an area one to tap with. */
  chooseMiracle(id: MiracleId): void {
    const why = this.miracles.reason(id);
    if (why) { this.ui.toast(why, 'warn'); this.audio?.sfx('deny'); return; }
    if (MIRACLES[id].area) { if (this.tool !== miracleTool(id)) this.setTool(miracleTool(id)); return; }
    if (this.tool !== 'select') this.setTool('select');
    if (this.miracles.cast(id)) this.saveHandler?.();
  }

  /** How things are round the island, for reading moods. */
  moodWorld(): MoodWorld {
    return { storm: this.powers.state === 'storm', night: this.time.isNight, winter: this.time.seasonIndex === 3, afraid: this.rare.afraid || this.eruptionFear };
  }

  /** The volcano is erupting (or still hot from it): everyone out of doors is frightened. */
  private get eruptionFear(): boolean {
    const v = this.volcano;
    return !!v?.group.visible && (v.state.phase === 'erupting' || (v.state.phase === 'cooling' && v.state.coolingHot));
  }

  private quakeT = 0;
  private fearClock = 0;
  private jolted = false;
  /**
   * Short tremors around the volcano fade with distance. The view is offset after
   * the camera settles, so it never drifts. Motion settings also apply in eruptions.
   * And the people are afraid: when the lava comes they drop what they are doing and run for the
   * village fire, and huddle there until it is over.
   */
  private quake(realDt: number): void {
    const v = this.volcano;
    const level = v ? v.shaking : 0;
    // An Earthquake (the miracle) shakes the view too, hardest when looking at it.
    const mq = this.miracleFX?.shaking ?? 0;
    if ((level > 0 || mq > 0) && this.settings.motion && !this.photoMode) {
      this.quakeT += realDt;
      const cam = this.rig.camera, t = this.quakeT;
      const near = level > 0 ? 1 - THREE.MathUtils.smoothstep(Math.hypot(this.rig.target.x - v.x, this.rig.target.z - v.z), 25, 140) : 0;
      const qa = this.miracleFX.quakeAt;
      const nearQ = mq > 0 ? 1 - THREE.MathUtils.smoothstep(Math.hypot(this.rig.target.x - qa.x, this.rig.target.z - qa.z), 20, 120) : 0;
      // Scaled with the zoom, so it reads the same close in and far out.
      const tremor = level * (.09 + .91 * near);
      const amp = Math.max(tremor, mq * (0.3 + 0.7 * nearQ)) * this.rig.cur.dist * 0.0075;
      cam.position.x += (Math.sin(t * 37.1) + Math.sin(t * 61.7 + 1.3) * 0.6) * amp;
      cam.position.y += (Math.sin(t * 43.3 + 0.7) + Math.sin(t * 71.9) * 0.5) * amp * 0.7;
      cam.position.z += (Math.sin(t * 40.9 + 2.1) + Math.sin(t * 57.3) * 0.6) * amp;
      cam.rotation.z += Math.sin(t * 29.3) * Math.max(tremor * .45, mq) * 0.004;
      cam.updateMatrixWorld();
    }
    // A buzz in the hand at each spurt.
    const jolt = !!v && v.spurt > 0.6;
    if (jolt && !this.jolted) haptic('medium');
    this.jolted = jolt;
    if (!this.eruptionFear || v.state.phase !== 'erupting') { this.fearClock = 0; return; }
    // Run for the fire: at once when it starts, and again every so often for anyone who has wandered off.
    this.fearClock -= realDt;
    if (this.fearClock > 0) return;
    const first = this.fearClock === 0;
    this.fearClock = 9;
    if (first) this.colony.moodBoost -= 0.1;
    const fire = this.buildings.list.find((b) => b.key === 'campfire');
    if (!fire) return;
    for (const isl of this.colony.list) {
      if (isl.hidden || Math.hypot(isl.x - fire.x, isl.z - fire.z) < 3.2) continue;
      const a = Math.random() * Math.PI * 2, r = 1.3 + Math.random() * 1.6;
      this.colony.walkTo(isl, fire.x + Math.cos(a) * r, fire.z + Math.sin(a) * r);
    }
  }

  /** Twice a second, read each islander's mood; every frame, keep the badges over their heads. */
  private updateMoods(realDt: number): void {
    this.moodMarkers.group.visible = !this.flying && !this.explorer?.active;
    this.moodTimer -= realDt;
    if (this.moodTimer <= 0) {
      this.moodTimer = 0.5;
      this.moodIds.length = 0;
      // A couple who wish to marry: a red heart over each, at any zoom, so they can be found and tapped.
      const wish = this.weddings?.wish, lovers = new Set(wish ? [wish.a, wish.b] : []);
      if (!this.photoMode && !this.wildlifeView?.active) for (const id of lovers) this.moodIds.push({ id, kind: 'love' });
      if (this.settings.moodIcons !== false && !this.photoMode && !this.wildlifeView?.active) {
        const w = this.moodWorld();
        // Anyone with a request already has a bubble over them.
        const asking = new Set((this.requests?.list ?? []).map((r) => r.who));
        for (const i of this.colony.list) {
          if (i.hidden || asking.has(i.id) || lovers.has(i.id)) continue;
          const kind = moodOf(i, w);
          if (kind) this.moodIds.push({ id: i.id, kind });
        }
      }
    }
    const list = this.moodPoints;
    let used = 0;
    for (const m of this.moodIds) {
      if (this.rig.cur.dist >= 38 && m.kind !== 'love') continue;
      const i = this.colony.byId(m.id);
      if (!i || i.hidden) continue;
      const point = list[used++] ??= { x: 0, y: 0, z: 0, seed: 0, kind: m.kind };
      point.x = i.x; point.y = i.y; point.z = i.z;
      point.kind = m.kind; point.seed = i.id;
    }
    list.length = used;
    this.moodMarkers.update(realDt, list, this.rig.cur.dist);
  }

  /** Which island the time-lapse pictures belong to. */
  get lapseKey(): string {
    return this.lapseIsland || `${this.world.seed}-${this.world.islandType}`;
  }

  /** Once a day, in the afternoon light, a picture of the island for its time-lapse. */
  private scheduleLapse(realDt: number): void {
    if (!this.playing || this.stopped) return;
    this.playedFor += realDt;
    if (!this.lapseIsland) {
      this.lapseIsland = `${this.world.seed}-${this.world.islandType}`;
      void lastLapseDay(this.lapseIsland).then((d) => { this.lapseDay = d; });
    }
    if (this.lapseDay === null || this.lapseDay >= this.time.day || this.playedFor < 8 || this.photoMode) return;
    const t = this.settings.dayNight ? this.time.t : 0.47;
    if (t < 0.44 || t > 0.62 || this.time.paused) return;
    this.lapseDay = this.time.day;
    this.lapsePending = true;
  }

  /**
   * Draw the island from the time-lapse camera into a corner of the canvas and copy it out,
   * before this frame's real picture covers it. Always from the same side and angle, over the
   * first fire, pulling back as the village spreads (never closer again).
   */
  private lapseRadius = 0;
  private captureLapse(): void {
    this.lapsePending = false;
    const r = this.renderer, cv = r.domElement;
    const W = Math.min(960, cv.width, Math.floor((cv.height * 16) / 9));
    const H = Math.round((W * 9) / 16);
    if (W < 320) return;
    const fire = this.buildings.list.find((b) => b.key === 'campfire');
    const cx = fire ? fire.x : this.rig.target.x, cz = fire ? fire.z : this.rig.target.z;
    let reach = 26;
    for (const b of this.buildings.list) reach = Math.max(reach, Math.hypot(b.x - cx, b.z - cz) + 10);
    this.lapseRadius = Math.max(this.lapseRadius, Math.min(reach, this.world.N * 0.55));
    const cam = this.lapseCam, pitch = (50 * Math.PI) / 180;
    const d = (this.lapseRadius / Math.tan((cam.fov * Math.PI) / 360)) * 1.05;
    const gy = Math.max(0, this.world.heightAt(cx, cz));
    cam.position.set(cx + Math.sin(this.defaultYaw) * Math.cos(pitch) * d, gy + Math.sin(pitch) * d, cz + Math.cos(this.defaultYaw) * Math.cos(pitch) * d);
    cam.lookAt(cx, gy, cz);
    cam.far = d * 3 + 400;
    cam.updateProjectionMatrix();
    cam.layers.mask = this.rig.camera.layers.mask;
    cam.updateMatrixWorld();
    // Things that belong to the player's own view stay out of the picture.
    const hide = [this.fireworks.points, this.lanternNight.lanterns.points, this.moodMarkers.group, this.beliefOrbs.group, this.requestMarkers, this.rainbow.mesh, this.rare.comet.mesh, this.brush, this.skyBodies.group];
    const was = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    const fog = this.scene.fog as THREE.Fog, near = fog.near, far = fog.far;
    fog.near = d * 1.2;
    fog.far = fog.near + RENDER.fogFar;
    const pr = r.getPixelRatio(), vp = new THREE.Vector4(), sc = new THREE.Vector4(), scOn = r.getScissorTest();
    r.getViewport(vp);
    r.getScissor(sc);
    try {
      r.setRenderTarget(null);
      r.setViewport(0, 0, W / pr, H / pr);
      r.setScissor(0, 0, W / pr, H / pr);
      r.setScissorTest(true);
      r.render(this.scene, cam);
      const out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      out.getContext('2d')?.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H);
      const frame = { island: this.lapseIsland, day: this.time.day, pop: this.colony.list.length, title: TITLES[this.progression.stage - 1] ?? 'Camp', season: this.time.season, year: this.time.year };
      out.toBlob((blob) => {
        if (!blob) return;
        void addLapseFrame({ ...frame, blob }).then((ok) => {
          // Once there are a few days to watch, say where to find it (once per island).
          if (ok && frame.day === 4) this.ui?.toast('Your island’s time-lapse has begun: open Photo Mode and choose Time-lapse to watch the village grow.');
        });
      }, 'image/jpeg', 0.82);
    } catch (e) {
      console.warn('Time-lapse picture failed', e);
    } finally {
      r.setViewport(vp);
      r.setScissor(sc);
      r.setScissorTest(scOn);
      fog.near = near;
      fog.far = far;
      hide.forEach((o, k) => (o.visible = was[k]));
    }
  }

  /** A new foundation has dropped into place. */
  private onFoundationLanded(b: Building): void {
    this.audio?.sfx('thud', b.x, b.z);
    haptic('light');
  }

  /** A finished building stands clear of its scaffold: announce it in the gold banner. */
  private onBuildingRevealed(b: Building): void {
    haptic(b.lastWork?.upgrade ? 'medium' : 'light');
    if (QUIET_BUILDINGS.has(b.key)) return;
    this.audio?.sfx('complete', b.x, b.z);
    const text = buildingNotice(b);
    const image = this.thumbs.get(`${b.key}:${b.tier}`, b.finishedHi ?? b.finished.geometry);
    this.ui?.notice({ ...text, image, icon: 'tick' });
  }
  /** A picture of a building as it first stands, for the build menu (null until it can be drawn). */
  buildingPicture(key: BuildingKey): string | null {
    const cached = this.thumbs.cached(`menu:${key}`);
    if (cached !== undefined) return cached;
    const geo = this.buildings.previewGeometry(key);
    if (!geo) return null;
    const url = this.thumbs.get(`menu:${key}`, geo);
    geo.dispose();
    return url;
  }
  private thumbsCache: BuildingThumbs | null = null;
  private get thumbs(): BuildingThumbs {
    return (this.thumbsCache ??= new BuildingThumbs(this.renderer));
  }

  // ---------------- Hooks for later systems ----------------

  buildBoat(b: Building): void {
    this.boatHandler?.(b);
  }

  /**
   * Is (x, z) in the village: near the fire or within a few cells of any building (torches and
   * banners aside)? Wild animals rarely attack there; out beyond it, islanders take their chances.
   */
  inVillage(x: number, z: number): boolean {
    for (const b of this.buildings.list) {
      if (b.key === 'torch' || isDecor(b.key)) continue;
      const r = (b.key === 'campfire' ? 14 : 7) + Math.max(b.w, b.d) / 2;
      if ((b.x - x) ** 2 + (b.z - z) ** 2 < r * r) return true;
    }
    return false;
  }

  /** A finished, standing wonder of this kind. */
  /** The island's fame: one for each wonder and for the Great Temple. Traders come sooner and offer more. */
  get fame(): number {
    let f = 0;
    for (const b of this.buildings.list) if ((isWonder(b.key) || b.key === 'greattemple') && b.complete && !b.ruined) f++;
    return f;
  }

  wonder(key: WonderKey): boolean {
    return this.buildings.list.some((b) => b.key === key && b.complete && !b.ruined);
  }

  // ---------------- Rare goods and fireworks ----------------

  /** Has this rare good been discovered (always, in sandbox)? */
  found(k: GoodKey): boolean {
    return this.eco.godMode || this.milestones.has(foundFlag(k));
  }

  /** Voyagers bring a rare good home for the first time: it stays unlocked for good. */
  discover(k: GoodKey, n: number, from: string): void {
    if (this.milestones.has(foundFlag(k))) return;
    this.milestones.add(foundFlag(k));
    if (k !== 'gunpowder') return;
    this.ui?.dialog.push({
      icon: 'star', kicker: 'Rare discovery', important: true, always: true, image: this.buildingPicture('firemaker'),
      title: 'Rare Discovery: Gunpowder!',
      body: `Your voyagers have returned with a mysterious new resource: ${n} jar${n === 1 ? '' : 's'} of black powder from ${from || 'a distant shore'}.`,
      benefit: 'Unlocked: the Firemaker’s Workshop, and gunpowder for pearls at the Trade Dock',
    });
    this.audio?.sfx('milestone');
    this.audio?.flourish();
    haptic('success');
  }

  /** Buy `n` of a rare good for pearls at a Trade Dock; returns what happened. */
  buyRareGood(k: GoodKey, n = 1): string {
    const o = RARE_GOODS.find((x) => x.key === k);
    if (!o) return 'Not on offer.';
    const why = buyRare(this.eco, this.rareSales, this.time.day, o, this.found(k), n);
    if (why) return why + '.';
    this.audio?.sfx('drop');
    return `Bought ${n} ${n === 1 ? GOODS[k].one : GOODS[k].name.toLowerCase()} for ${o.pearls * n} pearls.`;
  }

  /** The nearest finished, working Firemaker's Workshop to (x, z), if any. */
  firemaker(x = this.rig.target.x, z = this.rig.target.z): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.buildings.list) {
      if (b.key !== 'firemaker' || !buildingOperational(b)) continue;
      const d = (b.x - x) ** 2 + (b.z - z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  /** Why fireworks can't go up from this workshop now ('' if they can). */
  fireworksBlock(b: Building | null): string {
    if (!b || !buildingOperational(b)) return 'Needs a finished Firemaker’s Workshop';
    if (this.fireworks.active) return 'A display is already lighting up the sky';
    if (!this.eco.godMode && this.eco.goods.fireworks < FIREWORKS.perShow) return `Needs ${FIREWORKS.perShow} fireworks`;
    return '';
  }

  /** Send up a display from the workshop's yard; the village loves it. */
  launchFireworks(b: Building | null = this.firemaker(), focus = false): string {
    const why = this.fireworksBlock(b);
    if (why || !b) return why + '.';
    if (!this.eco.godMode) this.eco.goods.fireworks -= FIREWORKS.perShow;
    const [x, z] = b.local(-0.2, 1.0);
    if (focus) this.focusAt({ x: b.x, z: b.z });
    // Stand back a little to watch (closer in, the display is scaled down to fit).
    this.rig.goal.dist = Math.max(this.rig.goal.dist, 34);
    // A rocket rack sends up more; coloured powders cheer the village more.
    this.fireworks.show(x, this.world.groundY(x, z), z, Math.round(FIREWORKS.perShow * FIREWORKS.rocketsPer * (upgraded(b, 2) ? UPGRADE_FX.firemaker.salvo : 1)));
    this.colony.moodBoost += FIREWORKS.mood * (upgraded(b, 3) ? UPGRADE_FX.firemaker.mood : 1);
    haptic('medium');
    return this.lighting.state.night > 0.5 ? 'Fireworks light up the night sky!' : 'Fireworks burst over the village (they look their best after dark).';
  }

  /** A moment worth celebrating: offer a display if there are fireworks to spare. */
  offerCelebration(what: string): void {
    const b = this.firemaker();
    if (this.eco.godMode || this.fireworksBlock(b)) return;
    this.ui?.dialog.push({
      icon: 'star', kicker: 'Celebrate', title: `Fireworks for ${what}?`, important: true, art: 'fireworks',
      body: `The firemaker has ${Math.floor(this.eco.goods.fireworks)} fireworks ready. A display uses ${FIREWORKS.perShow}.`,
      actions: [
        { label: 'Launch fireworks', primary: true, run: () => this.ui?.toast(this.launchFireworks(this.firemaker(), true)) },
        { label: 'Not now' },
      ],
    });
  }
  boatList(): { x: number; z: number }[] {
    return this.boatListHandler?.() ?? [];
  }
  /** Save the island now. False if it couldn't be. */
  save(): boolean {
    return this.saveHandler?.() ?? false;
  }
  /** The player has been told that saving is failing. */
  private saveWarned = false;

  /** Add pearls only if the island holding them can be saved. */
  private addSavedPearls(n: number): boolean {
    this.eco.goods.pearls += n;
    if (this.save()) return true;
    this.eco.goods.pearls -= n;
    return false;
  }

  /** Set when leaving for a new island so the old one isn't saved on unload. */
  private noSave = false;

  importIsland(save: SaveData): void {
    // Pearls belong to the player (they may be bought): loading an island never leaves them with fewer.
    save.goods = { ...save.goods, pearls: Math.max(Number(save.goods?.pearls) || 0, this.eco.goods.pearls) } as SaveData['goods'];
    // Write first: if storage is full, keep playing the current island unchanged.
    try { localStorage.setItem(SAVE.key, JSON.stringify(save)); }
    catch { throw new Error('Not enough browser storage to load this island. Your current island is unchanged.'); }
    // Prevent visibility/unload autosaves from replacing the imported snapshot.
    this.reloadIsland();
  }

  /** Pearls kept from the island before (a new island starts with the old one's pearls). */
  private carryPearls(): void {
    try {
      const n = Math.floor(Number(localStorage.getItem(PEARL_CARRY_KEY) ?? 0));
      if (n > 0 && !this.addSavedPearls(n)) return;
      localStorage.removeItem(PEARL_CARRY_KEY);
    } catch { /* storage unavailable */ }
  }

  newIsland(sandbox = false, type: IslandType = 'classic'): void {
    // Pearls (bought or found) go with the player to the new island.
    try { if (this.eco.goods.pearls >= 1) localStorage.setItem(PEARL_CARRY_KEY, String(Math.floor(this.eco.goods.pearls))); } catch { /* storage unavailable */ }
    // A new game starts with a gentle tilt-shift (the player can still turn it off in Settings).
    if (this.settings) {
      this.settings.dof = true;
      this.settings.dofStrength = NEW_GAME_DOF;
      try { localStorage.setItem(SAVE.settingsKey, JSON.stringify(this.settings)); } catch { /* storage unavailable */ }
    }
    try {
      localStorage.setItem(SAVE.key + '-mode', sandbox ? 'sandbox' : 'normal');
      localStorage.setItem(SAVE.key + '-type', type);
      localStorage.removeItem(SAVE.key);
    } catch {
      this.ui.toast('Your saved island could not be cleared. Please free browser storage and try again.', 'warn');
      return;
    }
    this.reloadIsland();
  }

  // ---------------- Picking ----------------

  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  /** Take the camera to a notification's place (zooming in a little if far out). */
  focusAt(where: Where): void {
    const p = typeof where === 'function' ? where() : where;
    if (!p) return;
    this.followId = -1;
    this.rig.goal.x = p.x;
    this.rig.goal.z = p.z;
    this.rig.goal.dist = Math.min(this.rig.goal.dist, 26);
  }

  /** The player rings a Great Hall's bell: a sanctuary drill (everyone goes in for a little while). */
  ringHallBell(b: Building): void {
    if (b.key !== 'greathall' || !b.complete) return;
    this.buildings.ringBell(b);
    this.audio?.sfx('bell');
    const n = this.colony.sanctuary(b.x, b.z, true);
    this.ui?.toast(n ? `The bell rings: ${n} villager${n === 1 ? '' : 's'} hurry to sanctuary (a drill).` : 'The bell rings, but nobody is near enough to answer it.');
  }

  /**
   * A storm: the village takes shelter. Its bell calls everyone in;
   * workers and guards head for the nearest home or hall. They stay in while
   * the storm lasts (the colony's threat hook). Returns true when the village was told.
   */
  private stormShelter(announce: boolean): boolean {
    this.stormRecall = POWERS.stormRecall;
    const halls = this.buildings.list.filter((b) => b.key === 'greathall' && buildingSafe(b));
    this.colony.shelterFromStorm();
    if (!announce) return false;
    const hall = halls[0];
    if (hall) {
      // Already in sanctuary from a jaguar: no need to ring again.
      if (!this.hallAlert) {
        for (const h of halls) this.buildings.ringBell(h);
        this.audio?.sfx('bell');
      }
      this.ui?.toast('A storm is coming: the bell calls everyone to shelter. Use Calm (7) to settle it.', 'warn', () => ({ x: hall.x, z: hall.z }));
    } else this.ui?.toast('A storm is coming: the villagers hurry home to shelter. Use Calm (7) to settle it.', 'warn');
    return true;
  }

  /** The storm is over: out of shelter (unless a jaguar still prowls). Calming it cheers everyone. */
  private stormPassed(calmed: boolean): void {
    this.stormRecall = 0;
    if (calmed) {
      // (Powers has already announced that the people rejoice.)
      for (const isl of this.colony.list) isl.happy = Math.min(1, isl.happy + POWERS.calmHappy);
      return;
    }
    this.ui?.toast(this.hallAlert ? 'The storm has passed, but a jaguar keeps the village in sanctuary.' : 'The storm has passed. Villagers are coming out of shelter.');
  }

  /** Open, deep sea well away from any coast (where lightning may strike). */
  private isOpenSea(x: number, z: number): boolean {
    const w = this.world;
    if (Math.abs(x) > 600 || Math.abs(z) > 600) return false;
    if (w.heightAt(x, z) > -1.8) return false;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      if (w.heightAt(x + Math.cos(a) * 6, z + Math.sin(a) * 6) > -0.6) return false;
    }
    return true;
  }

  /** A jaguar is hunting near the village (its fire, or any villager out in the open). */
  private jaguarThreat(): boolean {
    const fire = this.buildings.list.find((b) => b.key === 'campfire');
    const R = GREAT_HALL.threatRadius;
    return this.jaguars.hunting.some(
      (j) => (fire && Math.hypot(j.x - fire.x, j.z - fire.z) < R) || this.colony.list.some((v) => !v.hidden && !v.safe && Math.hypot(v.x - j.x, v.z - j.z) < 18)
    );
  }

  /** Cursor / touch point on the ground (wildlife flees from it). */
  readonly cursorWorld = new THREE.Vector3();
  cursorActive = false;

  /** Screen point to the ground (terrain, or sea surface where lower). Ray-marched against the height field. */
  pickGround(sx: number, sy: number, includeWater = true): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(((sx - rect.left) / rect.width) * 2 - 1, -((sy - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.rig.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    const surf = (x: number, z: number) => {
      const h = this.world.heightAt(x, z);
      return includeWater ? Math.max(h, 0) : h;
    };
    let t = 0, prevT = 0;
    const step = Math.max(0.25, this.rig.cur.dist / 160);
    while (t < 1500) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= surf(x, z)) {
        let a = prevT, b = t;
        for (let i = 0; i < 12; i++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m <= surf(o.x + d.x * m, o.z + d.z * m)) b = m;
          else a = m;
        }
        return new THREE.Vector3(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
      }
      prevT = t;
      t += step * (1 + t / 120);
    }
    return null;
  }

  // ---------------- Loop ----------------

  private frame(): boolean {
    this.clock.update();
    if (document.hidden || this.canvas.clientWidth < 2 || this.canvas.clientHeight < 2) return false;
    const rawDt = this.clock.getDelta();
    const realDt = this.playing ? Math.min(rawDt, 0.1) : 0;
    if (this.playing) this.trackWorstFrame(rawDt);
    const dt = this.time.advance(realDt);
    this.holdTime();
    const c0 = performance.now();
    this.update(realDt, dt);
    this.render(realDt);
    this.cpuTime += (performance.now() - c0 - this.cpuTime) * 0.1;
    if (this.playing && rawDt > 0) {
      this.fps.frames++;
      this.fps.acc += rawDt;
    }
    if (this.fps.acc > 1) {
      this.fps.value = this.fps.frames / this.fps.acc;
      this.fps.frames = 0;
      this.fps.acc = 0;
      this.autoQuality();
    }
    return true;
  }

  private slowSeconds = 0;
  private fastSeconds = 0;
  private qualityChecks = 0;
  /**
   * After a few seconds of low frame rate, step quality down: the preset (high → medium → low),
   * then the rendered resolution (to as little as half), then shadows, then depth of field. A
   * phone that is slow even on low is nearly always filling too many pixels, so resolution goes
   * before anything you'd notice more.
   */
  private autoQuality(): void {
    if (!this.settings.autoQuality || document.hidden || this.qualityChecks++ < 4) return;
    // The battery saver's 30 frames a second is a choice, not a struggle: judge only full-rate play.
    if (this.settings.batterySaver && this.stillFor > 1.5) { this.slowSeconds = 0; return; }
    const target = FRAME_BUDGET[this.preset];
    const s = this.settings, scale = s.renderScale || 1;
    this.slowSeconds = this.fps.value < target * .94 ? this.slowSeconds + 1 : 0;
    // Comfortably fast for a good while after a cut in resolution: win a step of it back.
    this.fastSeconds = this.fps.value > Math.min(58, target * 1.25) ? this.fastSeconds + 1 : 0;
    if (this.fastSeconds >= 30 && !this.pacing.sustained && scale < 1) {
      this.fastSeconds = 0;
      s.renderScale = Math.min(1, Math.round((scale + 0.1) * 100) / 100);
      this.applySettings();
      return;
    }
    // Let temporary reductions settle before changing any stored preference.
    if (this.slowSeconds < (this.fps.value < target * .65 ? 2 : this.pacing.sustained ? 3 : 4)) return;
    this.slowSeconds = 0;
    this.fastSeconds = 0;
    this.qualityChecks = 0;
    // Gently: a little less resolution first (hardly visible on a phone), then a lighter preset
    // (at slightly reduced resolution), and only then shadows and depth of field.
    let change: string;
    if (scale > 0.82) {
      s.renderScale = Math.round(scale * 0.9 * 100) / 100;
      change = `Resolution lowered to ${Math.round(s.renderScale * 100)}%`;
    } else if (this.preset !== 'low') {
      s.preset = this.preset === 'ultra' ? 'high' : this.preset === 'high' ? 'medium' : 'low';
      s.renderScale = 0.9;
      change = `Graphics set to ${s.preset}`;
    } else if (scale > 0.55) {
      s.renderScale = Math.max(0.5, Math.round(scale * 0.85 * 100) / 100);
      change = `Resolution lowered to ${Math.round(s.renderScale * 100)}%`;
    } else if (s.shadows) {
      s.shadows = false;
      change = 'Shadows turned off';
    } else if (s.dof) {
      s.dof = false;
      change = 'Depth of field turned off';
    } else return;
    this.applySettings();
    // Small resolution steps happen quietly; a change of preset or effect is worth a word.
    if (!change.startsWith('Resolution') || s.renderScale < 0.7) this.ui.toast(`${change} for a smoother frame rate (change it in Settings).`);
  }

  /** Graphics in use, for the Show FPS readout: preset, and the share of its resolution if lowered. */
  get qualityLabel(): string {
    const scale = this.settings.renderScale || 1;
    return scale < 1 ? `${this.preset} ${Math.round(scale * 100)}%` : this.preset;
  }

  /** Milliseconds of script per frame (simulation and issuing the draw), smoothed. The rest of a slow frame is the graphics chip. */
  get cpuMs(): number {
    return this.cpuTime;
  }
  private cpuTime = 0;

  /** Advance the simulation without rendering (debugging and tests). */
  simulate(seconds: number, step = 0.1): void {
    for (let t = 0; t < seconds; t += step) this.update(step, this.time.advance(step));
  }

  get fpsValue(): number {
    return this.fps.value;
  }

  /** Longest frame in milliseconds over the last ~3 seconds (shown with Show FPS). */
  get worstFrameMs(): number {
    return this.worstFrame.shown;
  }

  private trackWorstFrame(rawDt: number): void {
    const w = this.worstFrame;
    w.current = Math.max(w.current, rawDt * 1000);
    w.age += rawDt;
    if (w.age >= 3) {
      w.shown = w.current;
      w.current = 0;
      w.age = 0;
    }
  }

  /** Turn back to the default composed view direction (shortest way round). */
  resetRotation(): void {
    const r = this.rig;
    let d = this.defaultYaw - r.goal.yaw;
    d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    r.goal.yaw += d;
  }

  private update(realDt: number, dt: number): void {
    this.input.update(realDt);
    this.requests?.update(dt);
    this.updateRequestMarkers(realDt);
    this.buildings.updateDrops(realDt);
    if (this.rotateHold) this.rig.rotate(this.rotateHold * CAMERA.rotateSpeed * realDt);
    if (this.followId >= 0) {
      const f = this.colony.byId(this.followId);
      if (f && !f.hidden) {
        // Eased, so their small steps and turns don't jiggle the view (the rig smooths it again).
        const k = 1 - Math.exp(-5 * realDt);
        this.rig.goal.x += (f.x - this.rig.goal.x) * k;
        this.rig.goal.z += (f.z - this.rig.goal.z) * k;
      } else if (!f) this.followId = -1;
    }
    this.cinematics.update(realDt);
    const canTour = this.playing && this.settings.idleFlyover && !this.time.paused && !this.introFollow &&
      !this.awaitingFire && !this.photoMode && !this.explorer?.active && !this.wildlifeView?.active &&
      !this.cinematics.playing && this.followId < 0 && this.tool === 'select' && !this.placing &&
      !this.moving && !this.movingGrave && !this.hand.held && !this.rotateHold && !this.input.touching &&
      !this.input.navigating && !this.ui.dialog.showing && !this.ui.tutorialOpen;
    this.flyover.updateIdle(realDt, canTour, () => !this.ui.menuOpen);
    this.flyover.update(realDt);
    this.wildlifeView?.update(realDt);
    this.post.contactShade(this.explorer?.cornerShade ?? 1);
    if (this.explorer?.active) this.explorer.update(realDt);
    else this.rig.update(realDt);
    this.quake(realDt);
    // What the camera sees this frame: off-screen entities skip posing and drawing.
    View.update(this.rig.camera, realDt);
    // Islanders smaller than about 14 screen pixels are drawn as simple far-away figures.
    this.rig3d.lodDist = 0.62 * this.canvas.clientHeight / (2 * Math.tan(this.rig.camera.fov * Math.PI / 360)) / 14;
    this.terrain.setDetail(this.rig.cur.dist, RENDER.presets[this.preset].lodDist);
    this.smallShadows(this.rig.cur.dist);
    this.wildlife.coral.cull(this.rig.camera.position);
    this.wildlife.seabed.cull(this.rig.camera.position);
    this.tubeCoral.cull(this.rig.camera.position);
    this.breeze.update(realDt, this.rig.target, this.rig.viewRadius);
    // Volcano warnings use unpaused real play time, even at increased game speed.
    this.volcano.update(dt > 0 ? realDt : 0);
    const t = this.time.elapsed;
    // With the day/night cycle off, the light stays at warm mid-afternoon (the clock still runs for the islanders).
    // Photo Mode's dawn, day or night light is for the picture only: the island's clock is untouched.
    this.lighting.update(this.photoLight ?? (this.settings.dayNight ? this.time.t : RENDER.fixedTimeOfDay), this.rig.target, this.rig.viewRadius);
    const ls = this.lighting.state;
    const ambient=decorativeMotion(this.preset,this.settings.motion);
    this.atmosphere.update(realDt, ls, this.settings.motion);
    const driftLight = ambient ? ls.day * (1 - this.lighting.overcast) * (1 - this.lighting.eclipse) : 0;
    this.canopyDrift.update(realDt, this.preset, this.rig.target, this.rig.viewRadius, driftLight);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(ls.fog);
    (this.scene.background as THREE.Color).copy(ls.fog);
    // Keep the focus plane clear and separate distant ridges in low, hazy light.
    const haze = (.12 * ls.day + .15 * ls.golden + .15 * ls.mist)
      * (1 - .65 * THREE.MathUtils.smoothstep(this.rig.cur.dist, 45, 125));
    fog.near = Math.max(RENDER.fogNear * (1 - haze), this.rig.cur.dist * (1.6 - haze));
    fog.far = fog.near + RENDER.fogFar * (1 - haze * 0.7);
    this.renderer.toneMappingExposure = ls.exposure;
    // The sun and moon in the sky (seen when the view looks up: free-roam, or tilted low).
    const skyTime = this.photoLight ?? (this.settings.dayNight ? this.time.t : RENDER.fixedTimeOfDay);
    this.skyBodies.update(this.rig.camera, ls, this.lighting.overcast, skyTime, t, this.rare.cover,
      auroraStrength(this.world.seed, this.time.day, skyTime), ambient);
    this.rainbow.update(realDt, this.rig.camera, this.rig.target, ls, this.lighting.overcast);
    this.fireworks.update(realDt, this.rig.camera, this.renderer.domElement.height, ls.night);
    this.lanternNight.lanterns.update(realDt, this.renderer.domElement.height, ls.night);
    this.ancestors.ghosts.update(realDt, t);
    this.blood.update(realDt);

    const ws = this.water.shared;
    ws.uSunDir.value.copy(ls.sunDir);
    ws.uSunCol.value.copy(ls.sunColor);
    ws.uSunI.value = ls.sunIntensity;
    ws.uDay.value = 0.25 + 0.75 * ls.day;
    ws.uSkyCol.value.copy(this.lighting.hemi.color);
    this.water.oceanMat.uniforms.uShadeStrength.value = driftLight * (this.preset === 'low' ? .6 : 1);
    this.water.deepShadow.enabled = this.settings.motion;
    this.water.update(realDt, t);
    this.flotsam.update(this.settings.motion ? t : 0, this.rig.camera.position, this.water, this.preset);
    this.coastRocks.update(realDt, t, this.water);
    this.seaStacks.update(realDt, t, this.water);
    this.terrain.uniforms.uCaustic.value = ls.day * (1 - this.lighting.eclipse) * (this.preset === 'low' ? 0.55 : 1);
    this.terrain.update(t);

    FX.uTime.value = t;
    FX.uSunView.value.copy(ls.sunDir).transformDirection(this.rig.camera.matrixWorldInverse);
    FX.uSunCol.value.copy(ls.sunColor);
    FX.uSunI.value = ls.sunIntensity;
    FX.uNight.value = ls.night;
    FX.uCamPos.value.copy(this.rig.camera.position);
    FX.uFocus.value.copy(this.rig.target);
    // Trees and awnings in the way thin out only when zoomed right in (from further out they stay whole).
    FX.uCut.value = this.photoMode ? 0 : 1 - THREE.MathUtils.smoothstep(this.rig.cur.dist, 7, 15);
    setCanopyFade(FX.uCut.value);

    const growth = [1.2, 1.0, 0.85, 0.5][this.time.seasonIndex] * (this.raining ? 1.6 : 1);
    const vcfg = RENDER.presets[this.preset];
    this.veg.update(dt, this.rig.camera.position, this.rig.target, vcfg.lodDist, growth, t, vcfg.vegLod, realDt);
    this.colony.update(dt);
    this.markFoes(dt);
    // Observatory research: priests on duty this frame study the active tier.
    // The Sky Tower: the star-watchers see further.
    const studied = this.research.advance(dt * (this.wonder('skytower') ? WONDER_EFFECT.research : 1) * Research.boost(this.observatoryUpgrades, this.colony.observing), this.colony.observing);
    if (studied) this.onResearched(studied);
    this.forecaster.tick(dt > 0 ? realDt : 0);
    const fire = this.buildings.list.find((b) => b.key === 'campfire');
    this.jaguars.update(dt, this.time.isNight, fire ? { x: fire.x, z: fire.z } : null);
    // Sanctuary: once no jaguar has prowled near for a few seconds, sound the all clear.
    if (this.hallAlert) {
      this.hallClear = this.jaguarThreat() ? 0 : this.hallClear + dt;
      if (this.hallClear > 4) {
        this.hallAlert = false;
        this.ui?.toast(this.powers.state === 'storm' ? 'The jaguar has gone, but the storm keeps everyone in shelter.' : 'All clear: the jaguar has gone. Villagers are coming out of sanctuary.');
      }
    }
    // While a storm rages, anyone who has wandered back out is called in again.
    if (this.powers.state === 'storm') {
      this.stormRecall -= dt;
      if (this.stormRecall <= 0) this.stormShelter(false);
    }
    this.dogs.update(dt, this.time.isNight);
    this.waterBirds.update(dt, this.time.hour, this.input.hover.active && !this.input.navigating && !this.wildlifeView?.active && this.cursorActive ? this.cursorWorld : null);
    const beeCursor = this.input.hover.active && !this.input.navigating && !this.wildlifeView?.active && this.cursorActive ? this.cursorWorld : null;
    this.bees.update(dt, realDt, ls.day, this.raining, beeCursor);
    this.butterflies.update(dt, realDt, ls.day, this.raining, this.input.hover.active && !this.input.navigating && !this.wildlifeView?.active && this.cursorActive ? this.cursorWorld : null);
    this.fireflies.points.visible=ambient;
    if(ambient)this.fireflies.update(realDt, t, ls.night, this.powers.rainAmt, this.renderer.domElement.height);
    this.jumpingFish.update(dt, this.rig.target, this.boats.fishing(), this.powers.state === 'storm');
    this.jellies.update(dt, this.input.hover.active && !this.input.navigating && !this.wildlifeView?.active && this.cursorActive ? this.cursorWorld : null);
    this.turtles.people = this.colony.grid;
    this.turtles.update(dt);
    this.eels.update(dt);
    this.gators.update(dt);
    // After everything has moved: nothing stands in a rock, a building or another animal.
    this.crowding.update();
    this.hand.update(realDt > 0 && dt > 0 ? Math.min(realDt, 0.05) : 0);
    this.fallen(dt > 0 ? Math.min(realDt, 0.05) : 0);
    this.defence.update(dt);
    this.buildings.camPos.copy(this.rig.camera.position);
    this.buildings.lodDist = RENDER.presets[this.preset].lodDist;
    this.buildings.dayTime = this.time.t;
    this.buildings.update(dt, t, ls.night, this.time.seasonIndex, this.raining, this.rig.target, realDt);
    this.updateSettlers(dt);
    this.updateIntroCamera(realDt);
    this.eco.update(dt);
    this.sculptor.update(realDt);
    // The ground follows the season, and grass bends under the feet of people and animals near the view.
    setGroundSeason(this.time.day, this.time.t);
    setTramplers(this.rig.target, this.preset==='low'?[]:[this.colony.list, this.dogs.list, this.wildlife.animals.list, this.wildlife.animals.ambient,this.groundWildlife()]);
    this.foliageReactions.update(realDt,this.rig.target,this.preset,ambient);
    this.tufts.update(realDt, this.rig.camera.position, RENDER.presets[this.preset].lodDist);
    this.outcrops.update(realDt);
    this.flowers.update(realDt);
    this.garden.update(realDt);
    this.clouds.group.visible=ambient;
    if(ambient)this.clouds.update(realDt, ls.day, this.rig.cur.dist);
    this.volcano.daylight = ls.day;
    if(ambient)this.driftClouds.update(realDt, ls.day, this.rig.cur.dist, this.rig.camera.position);
    else this.driftClouds.group.visible=false;
    for (const s of this.systems) s(realDt, dt);
    // After the islanders have moved: those gathered at a whale or a ritual are held in place.
    this.rare.update(realDt, dt);
    this.weddings.update(dt);
    this.seasonGoals.update();
    this.raids.update();
    this.passings.update(dt);
    this.lanternNight.update(dt);
    this.ancestors.update(dt);
    this.bathing.update(dt);
    // A night with the ancestors wins the village's love.
    if (this.ancestors.held > this.ancestorNightsSeen) { if (this.ancestorNightsSeen || this.ancestors.held === 1) this.devotion.shift(DEVOTION.ancestors); this.ancestorNightsSeen = this.ancestors.held; }
    this.devotion.update(dt);
    this.miracles.update(dt);
    this.miracleFX.update(realDt, this.miracles.swarms[0] ?? null, this.rig.camera, this.renderer.domElement.height);
    this.fearOfTheHand(dt);
    this.offerings(dt);
    // The Rainbow Blessing cheers everyone and doubles the Belief of the happy.
    this.colony.devotion = { pace: this.devotion.pace, mood: this.devotion.mood + this.miracles.mood, belief: this.devotion.belief * this.miracles.beliefFactor };
    if (this.post) this.post.mood = this.devotion.value;
    // The Sun Stone's favour: a steady trickle of Belief.
    if (dt > 0 && this.wonder('sunstone')) this.eco.add('belief', (WONDER_EFFECT.beliefPerMinute * dt) / 60);
    this.updateBelief(dt, realDt);
    this.healers.update(dt);
    const healers = this.healers.list;
    this.rig3d.wildlife = this.wildlife.animals.list;
    this.rig3d.celebrate = this.fireworks.active;
    // How the people carry themselves: afraid (an eclipse, the volcano), or gathered in grief at a funeral.
    this.rig3d.afraid = this.rare.afraid || this.eruptionFear;
    this.rig3d.mournAt = this.passings.mourningAt;
    if (healers.length) {
      this.drawnPeople.length = 0;
      for (const person of this.colony.list) this.drawnPeople.push(person);
      for (const healer of healers) this.drawnPeople.push(healer);
    } else if (this.drawnPeople.length) this.drawnPeople.length = 0;
    this.rig3d.update(healers.length ? this.drawnPeople : this.colony.list, this.selectedIslander, realDt, this.selectedIslanders, this.explorer?.active ? this.rig.camera.position : undefined);
    this.updateMoods(realDt);
    this.scheduleLapse(realDt);

    if (this.canalDirty) {
      const [x0, z0, x1, z1] = this.canalDirty;
      this.canalDirty = null;
      const w = this.world;
      w.countCanals();
      w.computeSmooth(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
      w.classifyGround(x0 - 2, z0 - 2, x1 + 2, z1 + 2);
      this.terrain.rebuild(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
      this.water.updateHeight(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
      this.water.setCanals();
      this.veg.refreshHeights(x0 - 2, z0 - 2, x1 + 2, z1 + 2);
      this.refreshHabitats(x0-2,z0-2,x1+2,z1+2);
      this.terrain.updateWear();
      this.tufts.refresh();
      this.flowers.refresh();
      w.version++;
    }
    if (this.bridgeDirty) {
      this.bridgeDirty = false;
      this.bridges.rebuild();
    }
    if (this.pathDirty) {
      this.pathDirty = false;
      this.terrain.updateWear();
      this.tufts.refresh();
      this.flowers.refresh();
    }
    this.wearTimer -= dt;
    if (this.wearTimer <= 0) {
      // Trodden grass grows back where nobody walks any more (also while the village is quiet).
      this.wearTimer = 2;
      this.colony.wearDirty = false;
      const decay = ISLANDER.wearDecayPerSecond * 2;
      let any = false;
      for (let i = 0; i < this.world.wear.length; i++) if (this.world.wear[i] > 0) { this.world.wear[i] = Math.max(0, this.world.wear[i] - decay); any = true; }
      if (any) this.terrain.updateWear();
    }
    // Once a day (on this device), a chest of pearls.
    this.chestTimer -= realDt;
    if (this.chestTimer <= 0) {
      this.chestTimer = 15;
      this.offerChest();
    }
    this.milestoneTimer -= realDt;
    if (this.milestoneTimer <= 0) {
      this.milestoneTimer = 1;
      this.progression.refresh();
      this.announceStage();
      this.offerFullIsland();
      this.checkMilestones();
      this.updateForecasts();
    }
    this.ui.update(realDt);
  }

  /** A staffed, operational Observatory (forecasts and research need one). */
  get observatoryStaffed(): boolean {
    return this.colony.observatoryStaff() > 0;
  }

  /** Upgrades of the best operational Observatory (research speed, earlier warnings). */
  get observatoryUpgrades(): number {
    return this.buildings.of('observatory').reduce((n, b) => Math.max(n, workingUpgrades(b)), 0);
  }

  /** The volcano's next stirring, while it sleeps (none on islands without one). */
  get volcanoOutlook(): { cycle: number; inSeconds: number; erupts: boolean } | null {
    const v = this.volcano;
    return v?.group.visible && v.state.phase === 'dormant' ? { cycle: v.state.cycle, inSeconds: v.state.remaining, erupts: v.state.erupts && v.state.allowErupt() } : null;
  }

  /** Once a second: post, re-state or withdraw the Observatory's forecasts. */
  private updateForecasts(): void {
    if (!this.ui) return;
    const actions = this.forecaster.update({
      staffed: this.observatoryStaffed,
      storm: this.powers.stormOutlook,
      stormActive: this.powers.state === 'storm',
      volcano: this.volcanoOutlook,
      volcanoActive: !!this.volcano?.group.visible && this.volcano.state.active,
      speed: this.time.speed,
      tier: this.research.done,
      upgrades: this.observatoryUpgrades,
    });
    const key = (h: Hazard) => `forecast:${h}`;
    for (const a of actions) {
      if (a.kind === 'announce') this.ui.toast(a.text, 'warn', undefined, { key: key(a.hazard), onView: () => {}, noFocus: true });
      else if (a.kind === 'update') this.ui.updateAlert(key(a.hazard), a.text);
      else if (a.kind === 'withdraw') {
        this.ui.dismissAlert(key(a.hazard));
        if (a.reason === 'cancelled') this.ui.toast(a.hazard === 'storm' ? 'Observatory: the storm the priests foresaw has passed the island by.' : 'Observatory: the fire mountain has settled again.');
      }
    }
  }

  /** A research tier has been completed: say what it unlocked. */
  private onResearched(tier: number): void {
    const t = RESEARCH[tier - 1];
    const unlocks = [...t.unlocks.map((k) => BUILDINGS[k].name), ...t.upgrades.map((u) => RESEARCH_UPGRADE_LABEL[u]), ...t.gains];
    this.ui?.toast(`Research complete: ${t.name}. Unlocked: ${unlocks.join(', ')}.`, 'milestone');
    this.ui?.renderInfo(true);
    this.saveHandler?.();
  }

  /** When the Full Island was last offered at the stage gate (real ms; once a game day is plenty). */
  private fullIslandOffered = -Infinity;
  private fullIslandWasOpen?: boolean;

  /**
   * The village has done everything the next title asks, but the stages after Village need the
   * Full Island: say so in a pop-up (not again for a while if the player says Not now).
   */
  private offerFullIsland(): void {
    if (!this.progression.waitingForUnlock || this.ui.tutorialOpen) return;
    const now = performance.now();
    if (now - this.fullIslandOffered < 20 * 60 * 1000) return;
    this.fullIslandOffered = now;
    this.ui.offerFullIsland(true);
  }

  /** Bought, restored or refunded: open (or close) the later stages straight away. */
  private onFullIslandChange(): void {
    const open = this.fullIsland.unlocked;
    if (this.fullIslandWasOpen === false && open) {
      this.progression.refresh();
      this.ui.notice({ title: 'The whole island is yours', line: 'Every settlement stage is open', benefit: 'Temples, the palace, wonders and the ancestors await', icon: 'tick', important: true, kicker: 'Full Island' });
      haptic('success');
    }
    this.fullIslandWasOpen = open;
    this.ui?.onFullIslandChange();
  }

  /** The settlement stage last seen (undefined until the first check, so loading never announces). */
  private seenStage?: number;

  /** The settlement grows a title (Camp, Hamlet, Village … Capital of the Isle): banner it when it rises. */
  private announceStage(): void {
    const stage = this.progression.stage;
    if (this.seenStage === undefined || this.eco.godMode) { this.seenStage = stage; this.ui.updateIslandName(); return; }
    if (stage <= this.seenStage) return;
    this.seenStage = stage;
    this.ui.updateIslandName();
    const title = TITLES[stage - 1];
    const opens = Object.entries(BUILD_STAGE).filter(([, s]) => s === stage).map(([k]) => BUILDINGS[k as BuildingKey].name);
    this.ui.notice({ title: `${this.islandName} is now a ${title}`, line: STAGES[stage - 1], benefit: opens.length ? `New: ${opens.slice(0, 4).join(', ')}${opens.length > 4 ? '…' : ''}` : null, icon: 'tick', important: true, kicker: 'A new title' });
    this.offerCelebration(`the new ${title}`);
    this.audio?.sfx('milestone');
    this.audio?.flourish();
    haptic('success');
  }

  private checkMilestones(): void {
    const has = (k: BuildingKey) => this.buildings.list.some((b) => b.key === k && b.complete);
    const pop = this.colony.list.length;
    const checks: Record<string, boolean> = {
      firstHut: has('hut') || has('home'),
      firstTemple: has('temple'),
      firstFarm: this.buildings.list.some((b) => b.complete && isFarm(b.key)),
      pop10: pop >= 10,
      pop20: pop >= 20,
      firstBoat: this.stats.boats > 0,
      firstWarrior: this.colony.list.some((i) => !!i.warrior),
      greatPyramid: this.buildings.list.some((b) => b.key === 'temple' && b.tier >= 3 && b.complete && !b.upgrading),
    };
    for (const m of MILESTONES) {
      if (!this.milestones.has(m.id) && checks[m.id]) {
        this.milestones.add(m.id);
        this.ui.milestone(m.id);
        this.audio?.sfx('milestone');
        haptic('medium');
        this.offerCelebration('this milestone');
      }
    }
  }

  /** Additional grounded wildlife uses the same eight nearby grass-contact slots. */
  private *groundWildlife():IterableIterator<{x:number;y:number;z:number}> {
    for(const j of this.jaguars.list)if(j.state!=='dead')yield j;
    for(const m of this.wildlife.monkeys.list)if(!m.dead && (m.state==='run'||m.state==='steal'))yield m;
    for(const b of this.waterBirds.list)if(b.feetOk && b.state!=='swim')yield b;
  }

  /** Drawing at the lower moving resolution, and how long the camera has been still. */
  private readonly pacing = new FramePacing();
  private readonly rendererSize = new THREE.Vector2();
  private readonly motionWindow = new MotionWindow();
  private lowRes = false;
  private motionScale = MOTION_RES;
  private stillFor = 0;
  private lastCam = new THREE.Matrix4();

  /**
   * While the camera pans, zooms or turns, draw fewer pixels (motion hides the softness and the
   * frame rate holds up); once it has been still for a moment, switch back to full sharpness. The
   * switch itself costs a few milliseconds, so it happens only when movement starts and stops.
   */
  private motionResolution(realDt: number): void {
    const cam = this.rig.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, l = this.lastCam.elements;
    let change = 0;
    for (let i = 0; i < 16; i++) change = Math.max(change, Math.abs(e[i] - l[i]));
    this.lastCam.copy(cam.matrixWorld);
    // Translation is in world units: compare it against how far out the camera is.
    const moved = change > 0.0015 * Math.max(1, cam.position.distanceTo(this.rig.target) * 0.05);
    this.stillFor = moved ? 0 : this.stillFor + realDt;
    const auto = this.settings.autoQuality;
    const idleCap = this.settings.batterySaver && this.stillFor > 1.5;
    if (auto && this.playing) this.pacing.sample(realDt, idleCap ? 30 : FRAME_BUDGET[this.preset]);
    const stressed = auto && this.pacing.constrained;
    const want = this.motionWindow.update(this.settings.motionRes && !this.settings.pixel && this.playing,
      moved, this.stillFor, realDt, stressed);
    if (want === this.lowRes) return;
    // Pick once per camera gesture, avoiding repeated render-target allocations.
    if (want) {
      const underLoad = this.settings.autoQuality && this.slowSeconds > 0 && this.fps.value < FRAME_BUDGET[this.preset] * .8;
      this.motionScale = stressed || underLoad ? .62 : MOTION_RES;
    }
    this.lowRes = want;
    // setPixelRatio already resizes the drawing buffer. The CSS size, camera
    // projection and layout are unchanged during a gesture.
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.getSize(this.rendererSize);
    this.post.setSize(this.rendererSize.x, this.rendererSize.y);
  }

  private flareTurn = 0;
  private flareK = 0;
  private lastFwd = new THREE.Vector3(0, 0, -1);

  /**
   * Lens flare from the sun when it is in (or just outside) the view by day: it glints up as the
   * camera swings round, then settles to a faint trace while the view is still.
   */
  private lensFlare(realDt: number): void {
    const cam = this.rig.camera, ls = this.lighting.state;
    const fwd = _flareV.set(0, 0, -1).transformDirection(cam.matrixWorld);
    const turn = realDt > 0 ? fwd.angleTo(this.lastFwd) / realDt : 0;
    this.lastFwd.copy(fwd);
    // Turning builds it up quickly; it fades over a couple of seconds once the turning stops.
    const turning = THREE.MathUtils.clamp(turn / 0.5, 0, 1);
    this.flareTurn = turning > this.flareTurn ? this.flareTurn + (turning - this.flareTurn) * Math.min(1, realDt * 6) : Math.max(0, this.flareTurn - realDt * 0.45);
    const p = _flareP.copy(ls.sunDir).multiplyScalar(1000).add(cam.position).project(cam);
    const behind = ls.sunDir.dot(this.lastFwd) <= 0.05;
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const inView = behind ? 0 : 1 - THREE.MathUtils.smoothstep(edge, 0.95, 1.45);
    const day = THREE.MathUtils.smoothstep(ls.sunDir.y, 0.02, 0.12) * (1 - ls.night) * (1 - this.lighting.overcast) * (this.raining ? 0 : 1);
    const want = this.settings.pixel ? 0 : inView * day * (0.25 + 0.75 * this.flareTurn);
    this.flareK += (want - this.flareK) * Math.min(1, realDt * 5);
    this.post.setFlare(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, this.flareK < 0.003 ? 0 : this.flareK, ls.sunColor);
  }

  private render(realDt: number): void {
    this.motionResolution(realDt);
    const pressure = this.settings.autoQuality && (this.pacing.constrained || this.pacing.sustained);
    // Lighting recomputes the close-view shadow weight every update. Avoid
    // the extra blocker probes during prolonged load and retain photo detail.
    if (pressure && this.pacing.sustained && !this.photoMode) this.lighting.contactSun.value = 0;
    this.post.reduceFocusCost = !this.photoMode && (this.lowRes || (pressure && this.pacing.sustained));
    this.water.paceReflections(this.lowRes && !this.photoMode, pressure && !this.photoMode);
    this.lensFlare(realDt);
    // Refresh on camera movement, including automatic flyovers.
    const reuse = this.preset === 'low' || this.preset === 'medium' || (pressure && !this.photoMode);
    const fresh = this.stillFor === 0 || this.input.navigating || this.lighting.flash > .01 || !this.playing;
    frameShadows(this.renderer, realDt, reuse ? 1 / 30 : 0, fresh);
    if (this.lapsePending) this.captureLapse();
    const focus = this.rig.camera.position.distanceTo(this.rig.target);
    this.post.render(realDt, focus, this.lighting.state.night);
  }

  /**
   * Compile every shader before play begins. A shader compiles the first time something using it
   * is drawn, and on iPhones (WebGL running on Metal) each one can freeze a frame: torches and
   * stars at dusk, rain, the volcano, a selection ring. Behind the opaque splash, draw one frame
   * with everything switched on (through the full post chain, so the GPU pipelines are made for
   * the real render targets too), then put it all back as it was.
   */
  private async warmUp(): Promise<void> {
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    const empty: THREE.InstancedMesh[] = [];
    const dark: THREE.Light[] = [];
    const shelf = new THREE.Group();
    try {
      // The character models (and the like) first: their shaders are warmed with everything else.
      let wait: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([Promise.allSettled(warmLoads), new Promise((r) => { wait = setTimeout(r, 8000); })]);
      clearTimeout(wait);
      // Things made only later in play, lent for the warm-up (see WarmUp), out of sight below the sea.
      for (const o of warmShelf) shelf.add(o);
      shelf.position.set(this.rig.target.x, -30, this.rig.target.z);
      this.scene.add(shelf);
      // Lights that are out of play (themselves or a parent hidden) stay out while warming up.
      this.scene.traverse((o) => {
        if (!(o as THREE.Light).isLight || !o.visible) return;
        for (let p: THREE.Object3D | null = o.parent; p; p = p.parent) if (!p.visible) { dark.push(o as THREE.Light); break; }
      });
      this.scene.traverse((o) => {
        // Lights stay as they are: shaders are compiled for the number of lights in view, so
        // warming up with extra lights switched on would leave every material to recompile
        // (a hitch) the first time it is drawn in play.
        if (!o.visible && !(o as THREE.Light).isLight) { hidden.push(o); o.visible = true; }
        // Off-screen things too: each must actually be drawn once.
        if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
        const m = o as THREE.InstancedMesh;
        if (m.isInstancedMesh && m.count === 0 && m.instanceMatrix.count > 0) { empty.push(m); m.count = 1; }
      });
      for (const l of dark) l.visible = false;
      // Never wait on it for long: a driver that doesn't report back must not hold up loading.
      await Promise.race([this.renderer.compileAsync(this.scene, this.rig.camera), new Promise((r) => setTimeout(r, 3000))]);
      this.renderer.compile(this.scene, this.rig.camera);
      this.post.warmFlare = true;
      this.render(0);
    } catch {
      // Best effort: anything not warmed here simply compiles when first drawn, as before.
    } finally {
      this.scene?.remove(shelf);
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
      for (const m of empty) m.count = 0;
      for (const l of dark) l.visible = true;
      if (this.post) this.post.warmFlare = false;
    }
  }
}

const _flareV = new THREE.Vector3();
const _flareP = new THREE.Vector3();
