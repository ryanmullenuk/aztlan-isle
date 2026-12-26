import { FX, jobsAt, upgrades } from '../buildings/Upgrades';
import { anyUpgraded, eveningFire, fireworksPerJar, upgraded, upgradeMood } from '../buildings/UpgradeEffects';
import { buildingOperational, buildingSafe } from '../buildings/BuildingCondition';
import { isElder } from '../entities/CharacterVariants';
import type { FireJob } from '../buildings/StormFire';
import { butcherSeconds, catchesChickens, FARM_RUN, harvestFactor, harvestFish, meatFactor, nightFishing, penRoom, smokeSeconds, smokeWood } from '../buildings/foodUpgrades';
import { healerBeds, lastLonger, loreSpread, rareHerbs, trainSeconds, wellRefill } from '../buildings/SafetyUpgrades';
import { gatheringWeights, jobRank, specialistShare, villagePriority, type VillagePriority } from './VillagePriority';
import { marketBatch } from '../economy/Market';
import { packFireworks } from '../economy/RareGoods';
import { needsSelfCare } from './GroupSelection';
import * as THREE from 'three';
import type { Where } from '../ui/where';
import { ECONOMY, FARM, FOOD_KEYS, ISLANDER, JETTY, NAMES, OBSERVATORY, ResourceKey, TEMPLE, WARRIOR, FARM_TYPES, isFarm, SMOKE, COMFORTS, PATHS, GREAT_HALL, HEALTH, HERBALIST, STONEMASON, TIME, FIREWORKS, WONDER_EFFECT } from '../config';
import { Building, BuildingSystem, doorStep } from '../buildings/Buildings';
import { HALL, HEAL, OBS } from '../buildings/models';
import { Economy } from '../economy/Economy';
import { Condition, Islander, Role, Task, makeIslander } from '../entities/Islander';
import { homeMult } from '../economy/BeliefBubbles';
import { Plant, PlantState, TREE_FALL, Vegetation } from '../vegetation/Vegetation';
import { GameTime } from '../world/Time';
import { World } from '../world/World';
import { escortSurfaceY } from '../entities/livestockTravel';
import { SpatialHash } from '../world/SpatialHash';
import { Pathfinder, PathOptions } from './Pathfinder';
import type { PathWorkerClient } from './PathWorkerClient';
import { avoidCrowd } from './CrowdAvoidance';

/** Hooks into systems built later (wildlife, boats, audio) so the colony can use them if present. */
export interface ColonyHooks {
  fireJob?: (isl: Islander) => FireJob | null;
  fireRouteFailed?: (isl: Islander, well: number, fire: number) => void;
  pourWater?: (b: Building) => void;
  /** Predators outrank firefighting, whereas rain alone does not. */
  fireDanger?: () => boolean;
  /** Where the player is looking from: camera position, the point it looks at, and view radius. */
  viewer?: () => { x: number; y: number; z: number; tx: number; tz: number; r: number };
  /** Take an animal from a butcher's pen; returns true if one was available. */
  reserveSlaughter?: (b:Building,worker:Islander,blocked:(id:number)=>boolean)=>{id:number;pen:number;meat:number}|null;
  collectSlaughter?: (id:number,worker:Islander)=>'carry'|'lead'|null;
  finishSlaughter?: (id:number,worker:Islander)=>boolean;
  cancelSlaughter?: (id:number,worker:Islander)=>void;
  /** Fisher reached the jetty: board a boat. Returns true if a boat accepted the crew. */
  boardBoat?: (isl: Islander, jetty: Building) => boolean;
  sfx?: (name: string, x: number, z: number) => void;
  notify?: (text: string, at?: Where, kind?: 'info' | 'warn') => void;
  /** Animals kept in a building's pen. */
  penCount?: (b: Building) => number;
  /** Capture API (animals are only ever caught when the player orders it). */
  animalInfo?: (id: number) => { name: string; food: boolean; needsPen: boolean; mode: 'carry' | 'lead' | 'hunt'; meat: number } | null;
  animalPos?: (id: number) => { x: number; z: number; free: boolean } | null;
  canCapture?: (id: number) => boolean;
  beginChase?: (id: number, isl: Islander) => void;
  catchable?: (id: number, isl: Islander) => boolean;
  grab?: (id: number, isl: Islander) => 'carry' | 'lead' | 'hunt';
  releaseAnimal?: (id: number) => void;
  putInPen?: (id: number, b: Building) => void;
  /** The nearest wild chicken within r of (x, z), or -1. */
  wildChicken?: (x: number, z: number, r: number) => number;
  consumeAnimal?: (id: number) => void;
  /** A jaguar is still prowling near the village (sheltering villagers wait until it has gone). */
  threat?: () => boolean;
}

interface PathReq {
  isl: Islander;
  task: Task | null;
  x: number;
  z: number;
  opts: PathOptions;
  readyAt?: number;
  priority?: number;
}

interface RouteState extends PathReq {
  remaining?: number[];
  progress?: { best: number; elapsed: number };
  path: Islander['path'];
  version: number;
  navigationVersion: number;
  requestedAt: number;
  checkAt: number;
}

const GENERAL_ROLES: Role[] = ['woodcutter', 'miner', 'gatherer'];

/**
 * All islanders: needs (hunger, rest, happiness), a utility AI choosing what to do next,
 * automatic job assignment with player overrides, housing, births and growing up.
 */
/** How much mourning someone close weighs on an islander's happiness at first (see Passings.bereave). */
const MOURNING = 0.18;

export class Colony {
  list: Islander[] = [];
  private nextId = 1;
  private queue: PathReq[] = [];
  /** Long route searches handed to the background worker (when the game has one). */
  pathWorker?: PathWorkerClient;
  /** Each islander's search out with the worker (a newer request replaces it). */
  private inflight = new Map<Islander, PathReq>();
  private routes = new WeakMap<Islander, RouteState>();
  readonly pathStats = { queued: 0, reused: 0, pendingReused: 0, completed: 0 };
  private jobTimer = 0;
  private priority: VillagePriority = 'balanced';
  get villagePriority(): VillagePriority { return this.priority; }
  /** Apply on the normal job tick, without cancelling work or starting routes. */
  setVillagePriority(value: unknown): void { this.priority = villagePriority(value); }
  private houseTimer = 0;
  private wearTimer = 0;
  private healthTimer = 0;
  private avoidanceGrid = new SpatialHash<Islander>(2);
  wearDirty = false;
  private blacklist = new Map<number, number>();
  private usedNames = new Set<string>();
  readonly grid = new SpatialHash<Islander>(4);
  hooks: ColonyHooks = {};
  /** A lift (or dent) to everyone's spirits from something that happened (an omen, a rescue), wearing off over a few minutes. */
  moodBoost = 0;
  /** How the islanders feel about their god (see Devotion): their pace of work, a lift or weight on their mood, and their Belief. */
  devotion = { pace: 1, mood: 0, belief: 1 };
  private lastDay = -1;
  /** Game-time clock for blacklist expiry. */
  private clock = 0;
  onBirth: (isl: Islander) => void = () => {};

  constructor(
    private world: World,
    private veg: Vegetation,
    private eco: Economy,
    private bld: BuildingSystem,
    private pf: Pathfinder,
    private time: GameTime,
    private rnd: () => number
  ) {}

  byId(id: number): Islander | undefined {
    return this.list.find((i) => i.id === id);
  }

  get adults(): Islander[] {
    return this.list.filter((i) => !i.child);
  }

  private pickName(g: 'm' | 'f'): string {
    const pool = g === 'm' ? NAMES.male : NAMES.female;
    const free = pool.filter((n) => !this.usedNames.has(n));
    const name = free.length ? free[Math.floor(this.rnd() * free.length)] : `${pool[Math.floor(this.rnd() * pool.length)]} ${['the Younger', 'II', 'of the Shore', 'of the Hill'][Math.floor(this.rnd() * 4)]}`;
    this.usedNames.add(name);
    return name;
  }

  spawn(gender: 'm' | 'f', x: number, z: number, child = false, name?: string): Islander {
    const isl = makeIslander(this.nextId++, name ?? this.pickName(gender), gender, x, z, this.rnd, child);
    isl.y = this.world.groundY(x, z);
    this.list.push(isl);
    return isl;
  }

  /** Restore an islander from a save. */
  restore(data: Partial<Islander> & { id: number; name: string; gender: 'm' | 'f' }): Islander {
    const isl = makeIslander(data.id, data.name, data.gender, data.x ?? 0, data.z ?? 0, this.rnd, data.child);
    Object.assign(isl, data, { task: null, path: null, pathPending: false, hidden: false, carry: null, sleeping: false });
    if (isl.condition !== 'well' && !(isl.conditionT > 0)) isl.conditionT = HEALTH.deathSeconds;
    isl.y = this.world.groundY(isl.x, isl.z);
    this.usedNames.add(isl.name);
    this.nextId = Math.max(this.nextId, isl.id + 1);
    this.list.push(isl);
    return isl;
  }

  // ---------------- Movement ----------------

  private sameOptions(a: PathOptions, b: PathOptions, includeAvoid = true): boolean {
    return (a.allowBuilding ?? -1) === (b.allowBuilding ?? -1) &&
      !!a.allowWater === !!b.allowWater && (a.goalRadius ?? 0) === (b.goalRadius ?? 0) &&
      !!a.requireGoal === !!b.requireGoal &&
      a.maxIterations === b.maxIterations && (!includeAvoid || a.avoid === b.avoid);
  }

  private sameGoal(r: RouteState, x: number, z: number): boolean {
    // Exact destinations stay exact; only radius-based approaches tolerate small target motion.
    const tolerance = Math.min(.75, (r.opts.goalRadius ?? 0) * .75);
    return Math.hypot(r.x - x, r.z - z) <= Math.max(.001, tolerance);
  }

  private validRoute(isl: Islander, r: RouteState, full = false): boolean {
    if (!isl.path || isl.path !== r.path || isl.pathIdx >= isl.path.length) return false;
    let x = isl.x, z = isl.z;
    const end = full ? isl.path.length : isl.pathIdx + 1;
    for (let i = isl.pathIdx; i < end; i++) {
      const p = isl.path[i];
      if (!this.pf.segmentClear(x,z,p.x,p.z,r.opts)) return false;
      x = p.x; z = p.z;
    }
    return true;
  }

  private requestPath(isl: Islander, x: number, z: number, opts: PathOptions = {}, force = false): void {
    const old = this.routes.get(isl);
    const compatible = old && old.task === isl.task && this.sameOptions(old.opts, opts);
    const moving = isl.task?.kind === 'capture' || isl.task?.kind === 'follow' || (isl.task?.kind==='butcher'&&isl.task.phase===1);
    if (!force && old && compatible && isl.pathPending && (this.sameGoal(old,x,z) || moving)) {
      // Track a moving target at execution time without sending its pending request to the back.
      if (moving && !this.sameGoal(old,x,z)) { old.x = x; old.z = z; }
      this.pathStats.pendingReused++;
      return; // Keep its original queue position, rather than restarting the same request.
    }
    if (!force && old && compatible && !isl.pathPending &&
        (this.sameGoal(old,x,z) || (moving &&
          this.clock - old.requestedAt < .75)) && this.validRoute(isl, old,
            old.version !== this.world.version || old.navigationVersion !== this.world.navigationVersion)) {
      old.version = this.world.version;
      old.navigationVersion = this.world.navigationVersion;
      this.pathStats.reused++;
      return;
    }
    const urgent = isl.task?.kind === 'firefight' || isl.task?.kind === 'flee' || isl.task?.kind === 'heal' ||
      (isl.task?.kind === 'hall' && isl.task.phase === 1) || (isl.task?.kind === 'eat' && isl.hunger < .1);
    const ordered = isl.manualRole || isl.task?.kind === 'goto' || isl.task?.kind === 'capture';
    const req: RouteState = { isl, task: isl.task, x, z, opts: { ...opts }, path: null,
      version: this.world.version, navigationVersion: this.world.navigationVersion,
      progress: old && old.task === isl.task && this.sameOptions(old.opts,opts,false) && this.sameGoal(old,x,z) && old.version === this.world.version &&
        old.navigationVersion === this.world.navigationVersion ? old.progress : undefined,
      requestedAt: this.clock, checkAt: 0, priority: urgent ? 2 : ordered ? 1 : 0,
      readyAt: this.clock + (urgent || ordered || force ? 0 : (isl.id % 8) * .05) };
    isl.pathPending = true;
    isl.path = null;
    isl.pathIdx = 0;
    isl.progD = undefined;
    this.queue = this.queue.filter((q) => q.isl !== isl);
    this.inflight.delete(isl);
    this.routes.set(isl, req);
    this.queue.push(req);
    this.pathStats.queued++;
  }

  /** Drives walking for the current task. Returns 'arrived', 'walking' or 'failed'. */
  private travel(isl: Islander, dt: number, x: number, z: number, opts: PathOptions = {}, run = false): 'arrived' | 'walking' | 'failed' {
    const t = isl.task!;
    isl.slipping = false;
    if (Math.hypot(isl.x - x, isl.z - z) < 0.35 + (opts.goalRadius ?? 0) * 0.9 && !isl.pathPending && (!isl.path || isl.pathIdx >= isl.path.length)) {
      isl.path = null;
      return 'arrived';
    }
    if (t.stage === 0) {
      this.requestPath(isl, x, z, opts);
      t.stage = 1;
      return 'walking';
    }
    // Shut inside a building's footprint they don't belong in (it went up, or was moved, where
    // they stood): walk straight out to open ground first, then find the way again.
    if (this.escape(isl, dt, opts)) return 'walking';
    // Measure the whole remaining journey, not just a waypoint. Replanning and repeatedly
    // visiting the start waypoint must not reset the recovery timer for the same destination.
    const activeRoute = this.routes.get(isl);
    if (activeRoute?.remaining && isl.path && isl.pathIdx < isl.path.length && this.sameGoal(activeRoute,x,z)) {
      const wp = isl.path[isl.pathIdx];
      const remaining = Math.hypot(wp.x-isl.x,wp.z-isl.z) + activeRoute.remaining[isl.pathIdx];
      const progress = activeRoute.progress ??= { best: remaining, elapsed: 0 };
      if (remaining < progress.best - .3) { progress.best = remaining; progress.elapsed = 0; }
      else progress.elapsed += dt;
      if (progress.elapsed > 18) {
        isl.path = null;
        return 'failed';
      }
    }
    const route = this.routes.get(isl);
    if (route?.task === t) {
      const changed = route.version !== this.world.version || route.navigationVersion !== this.world.navigationVersion;
      if (!this.sameOptions(route.opts,opts,false) || (!this.sameGoal(route,x,z) &&
          Math.hypot(route.x-x,route.z-z) > (t.kind === 'capture' || t.kind === 'follow' || (t.kind==='butcher'&&t.phase===1) ? 1.5 : .001))) {
        this.requestPath(isl,x,z,opts);
      } else if (!isl.pathPending && (changed || this.clock >= route.checkAt)) {
        route.checkAt = this.clock + .5 + (isl.id % 8) * .03;
        if (isl.path && isl.pathIdx < isl.path.length && !this.validRoute(isl,route,changed)) {
          this.requestPath(isl,x,z,opts,true);
        } else {
          route.version = this.world.version;
          route.navigationVersion = this.world.navigationVersion;
        }
      }
    }
    if (isl.pathPending) {
      isl.anim = isl.carry ? 'carry' : 'idle';
      return 'walking';
    }
    if (!isl.path) return 'failed';
    if (isl.pathIdx >= isl.path.length) {
      isl.path = null;
      return 'arrived';
    }
    const wp = isl.path[isl.pathIdx];
    const dx = wp.x - isl.x, dz = wp.z - isl.z;
    const d = Math.hypot(dx, dz);
    let speed = (run ? ISLANDER.runSpeed : ISLANDER.walkSpeed) * (isl.child ? 0.8 : 1);
    if (isl.hunger <= 0.02) speed *= 0.7;
    if (isl.injured > 0) speed *= 0.6;
    if (isl.condition !== 'well') speed *= HEALTH.sickSpeed;
    // Freshly mauled: crawling, very slowly.
    if (isl.condition === 'mauled' && isl.injured > 0) speed *= 0.35;
    const cell = this.world.cellIndexAt(isl.x, isl.z);
    if (cell >= 0) {
      speed *= 1 - this.world.forest[cell] * 0.35;
      if (!this.world.bridge[cell] && (this.world.layer[cell] < 1 || !Number.isNaN(this.world.riverY[cell]))) speed *= 0.5;
      const pv = this.world.path[cell];
      if (pv) speed *= pv === 1 ? ISLANDER.pathSpeed : 1 + (ISLANDER.pathSpeed - 1) * PATHS.dirtSpeedShare;
    }
    const velocity = avoidCrowd(isl, dx, dz, speed, this.avoidanceGrid, (nx, nz) => {
      const next = this.world.cellIndexAt(nx, nz);
      return next >= 0 && this.pf.segmentClear(isl.x, isl.z, nx, nz, opts)
        && Math.abs((opts.allowWater ? escortSurfaceY(this.world, nx, nz, 0.48) : this.world.groundY(nx, nz)) - isl.y) < 0.65;
    });
    // Boxed in by people (a knot round the fire or a store door, where nobody has a clear way, or
    // only sidesteps that never get anywhere): slip past them at a shuffle rather than freezing.
    const forward = d > 0.001 ? (velocity.x * dx + velocity.z * dz) / d : speed;
    if (forward < speed * 0.25 && (isl.noProg ?? 0) > 1.5 && d > 0.001) {
      const vx = (dx / d) * speed * 0.6, vz = (dz / d) * speed * 0.6;
      const nx = isl.x + vx * 0.3, nz = isl.z + vz * 0.3, next = this.world.cellIndexAt(nx, nz);
      if (next >= 0 && this.pf.segmentClear(isl.x, isl.z, nx, nz, opts)
        && Math.abs((opts.allowWater ? escortSurfaceY(this.world, nx, nz, 0.48) : this.world.groundY(nx, nz)) - isl.y) < 0.65) {
        velocity.x = vx; velocity.z = vz;
        isl.slipping = true;
      }
    }
    const actualSpeed = Math.hypot(velocity.x, velocity.z);
    isl.stuck = actualSpeed < speed * 0.1 ? isl.stuck + dt : 0;
    // Held up is measured by progress, not motion: sidestepping back and forth in a crowd, or
    // circling a corner, counts as held up just like standing still.
    if (isl.progIdx !== isl.pathIdx || isl.progD === undefined || d < isl.progD - 0.3) {
      isl.progIdx = isl.pathIdx;
      isl.progD = d;
      isl.noProg = 0;
      // Steady progress wears off being held up.
      isl.jam = Math.max(0, (isl.jam ?? 0) - 0.1);
    } else isl.noProg = (isl.noProg ?? 0) + dt;
    // Held up: first find the way again (terrain or buildings may have changed), then a way
    // round the knot of people in the way. If even that fails: near enough counts as there (a
    // place in the circle round the fire); otherwise give up and do something else.
    if (isl.noProg > 5) {
      isl.noProg = 0;
      isl.progD = undefined;
      isl.jam = (isl.jam ?? 0) + 1;
      if (isl.jam >= 3) {
        isl.jam = 0;
        isl.path = null;
        if (!opts.requireGoal && Math.hypot(isl.x - x, isl.z - z) < 2.5 + (opts.goalRadius ?? 0)) return 'arrived';
        return 'failed';
      }
      this.requestPath(isl, x, z, isl.jam >= 2 ? { ...opts, avoid: this.crowdCells(isl) } : opts, true);
      return 'walking';
    }
    const aligned = actualSpeed > 0 && (velocity.x * dx + velocity.z * dz) / (actualSpeed * (d || 1)) > 0.99;
    if (d < 0.05 || (aligned && d <= actualSpeed * dt)) {
      isl.x = wp.x; isl.z = wp.z; isl.pathIdx++;
    } else if (actualSpeed > 0) {
      const moveDt = Math.min(dt, d / actualSpeed);
      isl.x += velocity.x * moveDt; isl.z += velocity.z * moveDt;
      this.faceTo(isl, velocity.x, velocity.z, dt);
    }
    isl.anim = actualSpeed < 0.01 ? 'idle' : isl.carry ? 'carry' : run ? 'run' : 'walk';
    isl.speed = actualSpeed;
    // Wear paths into the grass.
    if (cell >= 0 && cell !== isl.lastCell) {
      isl.lastCell = cell;
      this.world.wear[cell] = Math.min(1, this.world.wear[cell] + ISLANDER.wearPerStep);
      this.wearDirty = true;
    }
    return 'walking';
  }

  /** Cells round a held-up walker where other people are standing or barely moving (the jam). */
  private crowdCells(isl: Islander): Set<number> {
    const cells = new Set<number>();
    this.grid.query(isl.x, isl.z, 3.5, (o) => {
      if (o === isl || o.hidden || o.speed > 0.3) return;
      const c = this.world.cellIndexAt(o.x, o.z);
      if (c >= 0) cells.add(c);
    });
    return cells;
  }

  /**
   * Inside a footprint they can't walk in (not the building they're going to, and not raised up
   * on a floor): step straight toward the nearest open ground. True while getting out.
   */
  private escape(isl: Islander, dt: number, opts: PathOptions): boolean {
    if (isl.hidden || isl.floorY !== null) return false;
    const w = this.world;
    const here = w.cellIndexAt(isl.x, isl.z);
    if (here < 0 || this.pf.walkable(here, opts.allowBuilding, opts.allowWater)) return false;
    const [cx, cz] = w.cellOf(isl.x, isl.z);
    let best = -1, bd = Infinity;
    // Inside a building with a front door: out through the doorway, not the back or side walls.
    const f = w.doorways.get(w.occ[here] - 1);
    if (f) {
      const [sx, sz] = doorStep(f.cx, f.cz, f.w, f.d, f.rot);
      if (w.inBounds(sx, sz) && this.pf.walkable(w.idx(sx, sz), opts.allowBuilding, opts.allowWater)) best = w.idx(sx, sz);
    }
    for (let r = 1; r <= 6 && best < 0; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || !w.inBounds(cx + dx, cz + dz)) continue;
          const i = w.idx(cx + dx, cz + dz);
          if (!this.pf.walkable(i, opts.allowBuilding, opts.allowWater)) continue;
          const d = (w.centerX(cx + dx) - isl.x) ** 2 + (w.centerZ(cz + dz) - isl.z) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      }
    }
    if (best < 0) return false;
    const tx = w.centerX(best % w.N), tz = w.centerZ((best / w.N) | 0);
    const dx = tx - isl.x, dz = tz - isl.z, d = Math.hypot(dx, dz);
    const step = Math.min(d, ISLANDER.walkSpeed * dt);
    isl.x += (dx / (d || 1)) * step;
    isl.z += (dz / (d || 1)) * step;
    isl.y = w.groundY(isl.x, isl.z);
    this.faceTo(isl, dx, dz, dt);
    isl.anim = isl.carry ? 'carry' : 'walk';
    isl.speed = ISLANDER.walkSpeed;
    isl.stuck = 0;
    // Out: find the way on from here.
    if (this.pf.walkable(w.cellIndexAt(isl.x, isl.z), opts.allowBuilding, opts.allowWater)) {
      isl.pathPending = false;
      isl.path = null;
      this.routes.delete(isl);
      isl.task!.stage = 0;
    }
    return true;
  }

  /**
   * Standing about with nothing to do: now and then, when the player is looking their way,
   * an islander turns, looks up at the camera and waves.
   */
  private idle(isl: Islander, dt: number): void {
    if (isl.waveT > 0) {
      isl.waveT -= dt;
      isl.anim = 'wave';
      const v = this.hooks.viewer?.();
      if (v) this.faceTo(isl, v.x - isl.x, v.z - isl.z, dt * 0.6);
      return;
    }
    isl.anim = 'idle';
    isl.waveCool -= dt;
    if (isl.waveCool > 0 || isl.carry || isl.hidden || isl.sleeping) return;
    isl.waveCool = 5 + this.rnd() * 12;
    const v = this.hooks.viewer?.();
    // Only when they're in view and the camera is close enough to see them.
    if (v && Math.hypot(v.tx - isl.x, v.tz - isl.z) < v.r * 0.9 && v.r < 45 && this.rnd() < 0.5) isl.waveT = 1.8 + this.rnd() * 1.6;
  }

  private faceTo(isl: Islander, dx: number, dz: number, dt: number): void {
    const target = Math.atan2(dx, dz);
    let diff = target - isl.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    isl.heading += diff * Math.min(1, dt * 10);
  }

  private setTask(isl: Islander, kind: Task['kind'], target: number, x: number, z: number, res?: ResourceKey): void {
    this.releaseTask(isl);
    isl.stuck = 0;
    isl.jam = 0;
    isl.noProg = 0;
    isl.progD = undefined;
    isl.slipping = false;
    isl.task = { kind, stage: 0, target, timer: 0, x, z, res };
    isl.path = null;
    isl.pathPending = false;
  }

  /** Release any reservations held by the current task. */
  private slaughterBlocked=new Map<number,{until:number;version:number}>();

  private releaseTask(isl: Islander): void {
    isl.slipping = false;
    const t = isl.task;
    if (!t) return;
    if (t.kind === 'chop' || t.kind === 'mine' || t.kind === 'gather') {
      const p = this.veg.plants[t.target];
      if (p && p.reservedBy === isl.id) p.reservedBy = -1;
    }
    if (t.kind === 'build') this.bld.byId(t.target)?.builders.delete(isl.id);
    if (t.kind === 'hall') this.leaveHall(isl, t);
    if (t.kind === 'heal') this.leaveHeal(isl, t);
    if (t.kind === 'observe' && t.phase === 1 && t.stage >= 2) isl.floorY = null;
    // Abandoned capture: the animal gets away (or is let go).
    if (t.kind === 'capture' && (t.phase ?? 0) < 2) {
      this.hooks.releaseAnimal?.(t.target);
      if (isl.carry?.kind === 'chicken') isl.carry = null;
    }
    if(t.kind==='butcher'&&t.animal!==undefined){
      this.hooks.cancelSlaughter?.(t.animal,isl);
      if(isl.carry?.kind==='chicken')isl.carry=null;
    }
    isl.task = null;
    isl.path = null;
    isl.pathPending = false;
    this.routes.delete(isl);
  }

  cancelTask(isl: Islander): void {
    this.releaseTask(isl);
    if (isl.hidden && !isl.sleeping) isl.hidden = false;
    isl.path = null;
    isl.pathPending = false;
  }

  /** Priests at work at an Observatory this frame (counted as they observe: research speed). */
  observing = 0;

  /**
   * An area the player asked to be cleared comes first: gatherers, woodcutters, miners and idle
   * hands fell its trees, carry off the logs and quarry its rocks (and, while it is short of hands,
   * so do others not on a player's order). The wood and stone go to the stores as usual.
   */
  private clearWork(isl: Islander): boolean {
    const ids = this.veg.clearingIds;
    if (!ids?.length || isl.child || isl.manualRole || isl.role === 'warrior' || isl.condition !== 'well' || isl.carry) return false;
    // Drop the plants already cleared.
    let kept = 0;
    for (const id of ids) {
      const p = this.veg.plants[id];
      if (!p?.clearing) continue;
      if (this.veg.cleared(p)) { p.clearing = false; continue; }
      ids[kept++] = id;
    }
    ids.length = kept;
    if (!kept) {
      this.hooks.notify?.('The area is cleared: ready to build on.');
      return false;
    }
    const crew = this.list.filter((o) => (o.task?.kind === 'chop' || o.task?.kind === 'mine') && this.veg.plants[o.task.target]?.clearing).length;
    const general = isl.role === 'idle' || isl.role === 'woodcutter' || isl.role === 'miner' || isl.role === 'gatherer';
    const cap = Math.max(2, Math.ceil(this.list.filter((o) => !o.child).length * 0.35));
    if (crew >= cap || (!general && crew >= 2)) return false;
    let best: Plant | null = null, bd = Infinity;
    for (const id of ids) {
      const p = this.veg.plants[id];
      const free = p.kind === 'rock' ? this.veg.isMineable(p) : this.veg.isChoppable(p) || this.veg.isLog(p);
      if (!free || !this.okPlant(p)) continue;
      const d = (p.x - isl.x) ** 2 + (p.z - isl.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return false;
    best.reservedBy = isl.id;
    this.setTask(isl, best.kind === 'rock' ? 'mine' : 'chop', best.id, best.x, best.z);
    return true;
  }

  /**
   * A clearing has just been ordered: gatherers, woodcutters, miners and idle hands who are out
   * gathering (carrying nothing) drop that and turn to it now, rather than after their next load.
   */
  startClearing(): void {
    for (const isl of this.list) {
      if (isl.child || isl.manualRole || isl.carry || isl.condition !== 'well' || isl.hidden || isl.sleeping) continue;
      if (!['idle', 'woodcutter', 'miner', 'gatherer'].includes(isl.role)) continue;
      const k = isl.task?.kind;
      if (k && k !== 'chop' && k !== 'mine' && k !== 'gather' && k !== 'wander') continue;
      if (k && this.veg.plants[isl.task!.target]?.clearing) continue;
      this.releaseTask(isl);
      if (this.clearWork(isl)) continue;
      isl.think = 0;
    }
  }

  /** A priest of a working Observatory: keeps the night watch until tired, like a warrior. */
  private stargazer(isl: Islander): boolean {
    if (isl.role !== 'priest' || isl.workplace < 0) return false;
    const b = this.bld.byId(isl.workplace);
    return !!b && b.key === 'observatory' && buildingOperational(b);
  }

  /** Priests on the staff of an operational Observatory, well and able to work (asleep counts: the watch is kept). */
  observatoryStaff(): number {
    let n = 0;
    for (const i of this.list) if (i.role === 'priest' && i.condition === 'well' && !i.child && this.stargazer(i)) n++;
    return n;
  }

  // ---------------- Jobs ----------------

  /** Give a group the same job, reserving different resources before the next person starts. */
  assignGroup(people: Islander[], building: Building | null, plant: Plant | null): number {
    let count = 0;
    for (const person of people) {
      if (person.child || person.hidden || person.sleeping || person.warrior || person.condition !== 'well') continue;
      const target = plant ? this.veg.findNearest(plant.x, plant.z, 40, q => this.okPlant(q) &&
        (plant.kind === 'rock' ? this.veg.isMineable(q) : plant.kind === 'apple' || plant.kind === 'banana' ? this.veg.hasFruit(q) : this.veg.isChoppable(q) || this.veg.isLog(q))) : null;
      this.assign(person, building, target ?? plant);
      if (!person.manualRole) continue;
      if (plant && !this.okPlant(plant)) person.focusPlant = -1;
      person.think = 0;
      if (this.work(person)) count++;
    }
    return count;
  }

  /** Player override: make this islander work at a building or on a resource. */
  assign(isl: Islander, b: Building | null, plant: Plant | null): string {
    if (isl.child) return `${isl.name} is too young to work.`;
    if (b && (b.fire > 0 || b.ruined || (b.integrity < 1 && !b.repairing))) return 'Extinguish and repair this building before assigning work.';
    if (isl.condition !== 'well') return `${isl.name} is ${isl.condition === 'sick' ? 'sick' : 'badly hurt'} and cannot work until cured.`;
    this.cancelTask(isl);
    isl.manualRole = true;
    if (plant) {
      isl.focusPlant = plant.id;
      isl.workplace = -1;
      if (plant.kind === 'rock') isl.role = 'miner';
      else if (plant.kind === 'apple' || (plant.kind === 'banana' && plant.fruit >= 1)) isl.role = 'gatherer';
      else isl.role = 'woodcutter';
      return `${isl.name} is now a ${isl.role === 'miner' ? 'stonecutter' : isl.role === 'gatherer' ? 'fruit gatherer' : 'woodcutter'}.`;
    }
    if (!b) return '';
    if (!b.complete || b.upgrading || b.repairing) {
      isl.role = 'builder';
      isl.workplace = b.id;
      return `${isl.name} will help build the ${b.label}.`;
    }
    const map: Partial<Record<string, Role>> = { farm: 'farmer', maizefarm: 'farmer', chinampa: 'farmer', herbalgarden: 'farmer', temple: 'priest', greattemple: 'priest', observatory: 'priest', jetty: 'fisher', butcher: 'butcher', smokehouse: 'smoker', stonemason: 'mason', firemaker: 'firemaker', market: 'merchant', woodstore: 'woodcutter', grainstore: 'gatherer' };
    if (b.key === 'warroom') {
      isl.manualRole = false;
      return this.trainWarrior(b, this.rnd() < 0.5 ? 'jaguar' : 'eagle', isl) ? `${isl.name} is training as a warrior.` : 'Not enough resources to train a warrior.';
    }
    const role = map[b.key];
    if (!role) {
      isl.manualRole = false;
      return `Nothing to do at the ${b.label}.`;
    }
    isl.role = role;
    isl.workplace = isFarm(b.key) || ['temple', 'greattemple', 'observatory', 'jetty', 'butcher', 'smokehouse', 'stonemason', 'firemaker', 'market', 'watchtower'].includes(b.key) ? b.id : -1;
    return `${isl.name} now works as a ${role}.`;
  }

  /** Queue warrior training at a war room (pays the cost). */
  trainWarrior(b: Building, type: 'jaguar' | 'eagle', who?: Islander): boolean {
    if (!buildingOperational(b) || !this.eco.canAfford(WARRIOR.cost)) return false;
    const cand = who ?? this.nearestFree(b.door.x, b.door.z);
    if (!cand) return false;
    this.eco.spend(WARRIOR.cost);
    this.cancelTask(cand);
    cand.manualRole = true;
    cand.role = 'warrior';
    cand.workplace = b.id;
    cand.warrior = null;
    this.setTask(cand, 'train', b.id, b.door.x, b.door.z);
    cand.task!.res = type === 'jaguar' ? 'meat' : 'fish'; // encode type in res field
    return true;
  }

  private nearestFree(x: number, z: number): Islander | null {
    let best: Islander | null = null, bd = Infinity;
    for (const i of this.list) {
      if (i.child || i.role === 'warrior' || i.manualRole || i.condition !== 'well') continue;
      const d = (i.x - x) ** 2 + (i.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  private assignJobs(): void {
    // The sick and injured are off work: others take their places until they are cured.
    for (const i of this.list) {
      if (i.condition === 'well' || i.child || i.manualRole || i.role === 'warrior') continue;
      i.workplace = -1;
      i.role = 'idle';
    }
    const workers = this.list.filter((i) => !i.child && i.role !== 'warrior' && i.condition === 'well');
    // Drop invalid workplaces.
    for (const i of workers) {
      if (i.workplace >= 0) {
        const b = this.bld.byId(i.workplace);
        if (b?.key === 'stonemason' && buildingOperational(b) && !b.repairing) {
          if (b.upgrading && i.role === 'mason') i.role = 'builder';
          else if (!b.upgrading && i.role === 'builder') i.role = 'mason';
        }
        const pausedOrder = i.manualRole && b && !b.ruined && (b.fire > 0 || b.integrity < 1);
        const valid = b && (pausedOrder || (i.role === 'builder' ? (!b.complete || b.upgrading || b.repairing) && !this.bld.waitingForMaterials?.(b) : b.complete && !b.ruined));
        if (!valid) {
          i.workplace = -1;
          if (i.manualRole && i.role === 'builder') i.manualRole = false;
          if (!i.manualRole) i.role = 'idle';
        }
      }
    }
    const pool = workers.filter(i => !i.manualRole);
    // A preference only takes effect between tasks. Carriers, reservations, care and orders
    // retain their entire task, path and workplace until their existing activity finishes.
    const available = (i: Islander) => !i.task && !i.carry && !i.pathPending && !i.hidden && !i.sleeping;
    let changes = 2; // At most two automatic job changes per normal 2.5-second tick.
    const counts = new Map<number, number>();
    const manual = new Map<number, number>();
    for (const i of workers) if (i.workplace >= 0) {
      counts.set(i.workplace, (counts.get(i.workplace) ?? 0) + 1);
      if (i.manualRole) manual.set(i.workplace, (manual.get(i.workplace) ?? 0) + 1);
    }

    const slots: { b: Building; role: Role; n: number }[] = [];
    for (const b of this.bld.list) {
      if (this.bld.waitingForMaterials?.(b)) continue;
      if (!b.complete || b.upgrading || b.repairing) slots.push({ b, role: 'builder', n: b.def.builders });
      else if (!buildingOperational(b)) continue;
      else if (isFarm(b.key)) slots.push({ b, role: 'farmer', n: jobsAt(b) });
      else if (b.key === 'market') slots.push({ b, role: 'merchant', n: jobsAt(b) });
      else if (b.key === 'stonemason') slots.push({ b, role: 'mason', n: jobsAt(b) });
      // A firemaker only while there is gunpowder to pack and room in the store.
      else if (b.key === 'firemaker') slots.push({ b, role: 'firemaker', n: this.eco.goods.gunpowder >= 1 && this.eco.goods.fireworks <= FIREWORKS.cap - fireworksPerJar(b, FIREWORKS.perJar) ? jobsAt(b) : 0 });
      else if (b.key === 'smokehouse') slots.push({ b, role: 'smoker', n: jobsAt(b) });
      else if (b.key === 'temple' || b.key === 'greattemple' || b.key === 'observatory') slots.push({ b, role: 'priest', n: jobsAt(b) });
      else if (b.key === 'butcher') slots.push({ b, role: 'butcher', n: jobsAt(b) });
      else if (b.key === 'jetty') slots.push({ b, role: 'fisher', n: Math.min(jobsAt(b), b.boats.length) });
    }
    slots.sort((a, b) => jobRank(this.priority, a.role, a.b.key === 'herbalgarden') -
      jobRank(this.priority, b.role, b.b.key === 'herbalgarden'));
    // Priests only once the tribe can spare them; scarce food still reserves gatherers.
    for (const s of slots) if (s.role === 'priest') s.n = Math.min(s.n, s.b.key === 'observatory'
      // A small village can still spare one sky-watcher (two once it has eight workers).
      ? (workers.length >= 12 ? 3 : workers.length >= 8 ? 2 : workers.length >= 4 ? 1 : 0)
      : Math.max(0, Math.floor((workers.length - 4) / 3)));
    const lowFood = this.eco.food < this.list.length * 3;
    const maxSpecial = Math.max(1, Math.floor(pool.length * specialistShare(this.priority, lowFood)));
    let budget = maxSpecial;
    const desired = new Map<number, number>();
    for (const s of slots) {
      const ordered = manual.get(s.b.id) ?? 0;
      const auto = Math.min(budget, Math.max(0, s.n - ordered));
      desired.set(s.b.id, ordered + auto);
      budget -= auto;
    }
    // Release only idle excess workers. Busy workers count against capacity until finished.
    for (const i of pool) {
      if (changes <= 0) break;
      if (i.workplace < 0 || !available(i)) continue;
      const have = counts.get(i.workplace) ?? 0;
      if (have <= (desired.get(i.workplace) ?? 0)) continue;
      counts.set(i.workplace, have - 1);
      i.workplace = -1;
      i.role = 'idle';
      changes--;
    }
    let special = pool.filter(i => i.workplace >= 0).length;
    for (const s of slots) {
      let have = counts.get(s.b.id) ?? 0;
      while (have < desired.get(s.b.id)! && special < maxSpecial && changes > 0) {
        let best: Islander | null = null, bd = Infinity;
        for (const i of pool) {
          if (i.workplace >= 0 || !available(i)) continue;
          const d = (i.x - s.b.x) ** 2 + (i.z - s.b.z) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
        if (!best) break;
        best.role = s.role;
        best.workplace = s.b.id;
        counts.set(s.b.id, ++have);
        special++;
        changes--;
      }
    }
    // Split the rest among wood, stone and fruit by need.
    const general = pool.filter((i) => i.workplace < 0);
    if (!general.length) return;
    const pop = this.list.length;
    const foodNeed = Math.max(0, 1 - this.eco.food / Math.max(10, pop * 6));
    const woodNeed = Math.max(0.15, 1 - this.eco.res.wood / Math.max(1, this.eco.woodCap));
    const stoneNeed = Math.max(0.08, (1 - this.eco.res.stone / Math.max(1, this.eco.woodCap)) * 0.7);
    const w = gatheringWeights(this.priority, 0.25 + foodNeed * 1.2, woodNeed, stoneNeed);
    const total = w.gatherer + w.woodcutter + w.miner;
    const want: Record<string, number> = {
      gatherer: Math.round((w.gatherer / total) * general.length),
      woodcutter: Math.round((w.woodcutter / total) * general.length),
    };
    want.miner = general.length - want.gatherer - want.woodcutter;
    const have: Record<string, number> = { gatherer: 0, woodcutter: 0, miner: 0 };
    for (const i of general) if (GENERAL_ROLES.includes(i.role)) have[i.role]++;
    for (const i of general) {
      if (changes <= 0) break;
      if (!available(i)) continue;
      if (GENERAL_ROLES.includes(i.role) && have[i.role] <= want[i.role]) continue;
      // Reassign to the role with the largest shortfall.
      let pick: Role = 'gatherer', short = -Infinity;
      for (const r of GENERAL_ROLES) {
        const s = want[r] - have[r];
        if (s > short) {
          short = s;
          pick = r;
        }
      }
      if (GENERAL_ROLES.includes(i.role)) have[i.role]--;
      i.role = pick;
      have[pick]++;
      changes--;
    }
  }

  // ---------------- Housing & births ----------------

  private assignHousing(): void {
    // Beds are for adults; each house's one child lives there too without taking a bed.
    for (const b of this.bld.list) b.residents = b.residents.filter((id) => { const r = this.byId(id); return !!r && r.home === b.id && !r.child; });
    const homeless = () => this.list.filter((i) => !i.child && (i.home < 0 || !buildingSafe(this.bld.byId(i.home))));
    for (const i of homeless()) i.home = -1;
    const move = (isl: Islander, b: Building) => {
      isl.home = b.id;
      b.residents.push(isl.id);
    };
    const nearest = (b: Building, pred: (i: Islander) => boolean) => {
      let best: Islander | null = null, bd = Infinity;
      for (const i of homeless()) {
        if (!pred(i)) continue;
        const d = (b.x - i.x) ** 2 + (b.z - i.z) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    // Larger homes house several couples (and leave room for their children).
    const couplesFor = (b: Building) => Math.max(1, Math.floor(b.housing / 3.5));
    // 0) Rebalance: a Home keeps its couples; extra adults move out once there is room elsewhere.
    const spare = (except: Building) => this.bld.list.reduce((s, b) => (b === except ? s : s + Math.max(0, b.housing - b.residents.length)), 0);
    for (const b of this.bld.of('home')) {
      const adults = b.residents.map((r) => this.byId(r)).filter((r): r is Islander => !!r && !r.child);
      const maxAdults = couplesFor(b) * 2;
      if (adults.length <= maxAdults || spare(b) <= 0) continue;
      let room = spare(b);
      const keep: Islander[] = [];
      const men = adults.filter((x) => x.gender === 'm'), women = adults.filter((x) => x.gender === 'f');
      for (let k = 0; k < couplesFor(b); k++) {
        if (men[k]) keep.push(men[k]);
        if (women[k]) keep.push(women[k]);
      }
      while (keep.length < maxAdults) keep.push(adults.find((x) => !keep.includes(x))!);
      for (const x of adults) {
        if (keep.includes(x) || room <= 0) continue;
        room--;
        x.home = -1;
        b.residents = b.residents.filter((id) => id !== x.id);
      }
    }
    // 1) Homes take couples (leaving room for children), and children follow their parents.
    for (const b of this.bld.of('home')) {
      const adults = () => b.residents.map((r) => this.byId(r)).filter((r): r is Islander => !!r && !r.child);
      while (adults().length < couplesFor(b) * 2 && b.residents.length < b.housing) {
        const have = adults();
        const nm = have.filter((x) => x.gender === 'm').length, nf = have.length - nm;
        const want = nm > nf ? 'f' : nf > nm ? 'm' : null;
        const pick = nearest(b, (i) => !i.child && (!want || i.gender === want));
        if (!pick) break;
        move(pick, b);
      }
    }
    // 1b) Fisherman's huts are for fishers: one living elsewhere (or nowhere) moves in when there's room.
    for (const b of this.bld.of('fishhut')) {
      if (!buildingSafe(b)) continue;
      while (b.residents.length < b.housing) {
        let pick: Islander | null = null, bd = Infinity;
        for (const i of this.list) {
          if (i.child || i.role !== 'fisher' || this.bld.byId(i.home)?.key === 'fishhut') continue;
          const d = (b.x - i.x) ** 2 + (b.z - i.z) ** 2;
          if (d < bd) { bd = d; pick = i; }
        }
        if (!pick) break;
        const old = this.bld.byId(pick.home);
        if (old) old.residents = old.residents.filter((id) => id !== pick!.id);
        move(pick, b);
      }
    }
    // 2) Everyone else: huts first, then any spare room (nearest); fishers' huts last for anyone else.
    for (const isl of homeless()) {
      let best: Building | null = null, bd = Infinity;
      for (const b of this.bld.list) {
        if (b.housing <= b.residents.length) continue;
        const d = (b.x - isl.x) ** 2 + (b.z - isl.z) ** 2 + (b.key === 'home' && !isl.child ? 2500 : 0) + (b.key === 'fishhut' && isl.role !== 'fisher' ? 5000 : 0);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      if (best) move(isl, best);
    }
    // 2b) The married live together: one moves in with the other, or both to a house with room for two.
    for (const isl of this.list) {
      const sp = isl.spouse !== undefined ? this.byId(isl.spouse) : undefined;
      if (!sp || isl.child || isl.home === sp.home && isl.home >= 0 || isl.id > sp.id) continue;
      // (Within a Home's couples, so the rebalancing above never moves them apart again.)
      const room = (b: Building | undefined, n: number) => !!b && buildingSafe(b) && b.key !== 'fishhut' && b.housing - b.residents.length >= n &&
        (b.key !== 'home' || b.residents.length + n <= couplesFor(b) * 2);
      const leave = (x: Islander) => {
        const old = this.bld.byId(x.home);
        if (old) old.residents = old.residents.filter((id) => id !== x.id);
        x.home = -1;
      };
      const into = (x: Islander, b: Building) => { leave(x); move(x, b); };
      const a = this.bld.byId(isl.home), b = this.bld.byId(sp.home);
      if (room(b, 1)) into(isl, b!);
      else if (room(a, 1)) into(sp, a!);
      else {
        const both = this.bld.list.filter((h) => (h.key === 'home' || h.key === 'hut') && room(h, 2))
          .sort((h1, h2) => ((h1.x - isl.x) ** 2 + (h1.z - isl.z) ** 2) - ((h2.x - isl.x) ** 2 + (h2.z - isl.z) ** 2))[0];
        if (both) { into(isl, both); into(sp, both); }
      }
    }
    // 3) Children: one per house. A child whose house is gone moves to the nearest house without one.
    const isHouse = (b: Building | undefined) => buildingSafe(b) && (b!.key === 'hut' || b!.key === 'home');
    for (const kid of this.list) {
      if (!kid.child || isHouse(this.bld.byId(kid.home))) continue;
      let best: Building | null = null, bd = Infinity;
      for (const b of this.bld.list) {
        if (!isHouse(b) || this.list.some((i) => i.child && i.home === b.id)) continue;
        const d = (b.x - kid.x) ** 2 + (b.z - kid.z) ** 2;
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      kid.home = best ? best.id : -1;
    }
  }

  /** How fast an islander works: those taught by an elder work faster. */
  private pace(isl: Islander): number {
    return (isl.skilled ? ISLANDER.skilledPace : 1) * this.devotion.pace;
  }

  /**
   * Children come of age after a few days. If the village has an elder (from their own home if
   * one lives there), the elder passes on their skills: the young adult works faster for life.
   */
  private growUp(): void {
    const elders = this.list.filter((i) => !i.child && !i.npc && isElder(i));
    for (const kid of this.list) {
      if (!kid.child || kid.age < ISLANDER.childGrowDays * TIME.dayLength) continue;
      kid.child = false;
      const teacher = elders.find((e) => e.home === kid.home && e.home >= 0) ?? elders[Math.floor(this.rnd() * elders.length)];
      if (teacher) {
        kid.skilled = true;
        kid.teacher = teacher.name;
        teacher.taught = (teacher.taught ?? 0) + 1;
      }
      this.hooks.notify?.(teacher
        ? `${kid.name} has come of age, taught by the elder ${teacher.name}: they will work faster all their life.`
        : `${kid.name} has come of age and joins the village’s work.`, () => (kid.hidden ? null : { x: kid.x, z: kid.z }));
    }
  }

  /** Dawn: a married couple living in a house without a child may have one (one child per house, huts too). */
  private dawn(): void {
    this.growUp();
    // The palace treasury: a pearl each day.
    if (anyUpgraded(this.bld.list, 'palace', 2)) this.eco.goods.pearls += FX.palace.pearlsPerDay;
    for (const b of this.bld.list) {
      if (!buildingSafe(b) || (b.key !== 'hut' && b.key !== 'home')) continue;
      if (this.list.length >= ISLANDER.max) return;
      if (this.list.some((i) => i.child && i.home === b.id)) continue;
      const adults = b.residents.map((id) => this.byId(id)).filter((i): i is Islander => !!i && !i.child);
      // Only a husband and wife living here together have children.
      const mother = adults.find((a) => a.gender === 'f' && a.spouse !== undefined && adults.some((o) => o.id === a.spouse && o.gender === 'm'));
      if (!mother) continue;
      if (this.eco.food < ISLANDER.birthFoodMin) continue;
      if (this.rnd() > ISLANDER.birthChancePerDay) continue;
      const g = this.rnd() < 0.5 ? 'm' : 'f';
      const kid = this.spawn(g, b.door.x, b.door.z, true);
      // The child lives here but takes no bed.
      kid.home = b.id;
      const parent = mother;
      kid.skin = parent.skin;
      this.hooks.notify?.(`${kid.name} was born to ${parent.name}!`, () => (kid.hidden ? null : { x: kid.x, z: kid.z }));
      this.onBirth(kid);
    }
  }

  // ---------------- Decision making ----------------

  private think(isl: Islander): void {
    // Test mode: nobody tires or goes hungry, so orders are carried out day and night.
    const god = this.eco.godMode;
    if (god) {
      isl.rest = 1;
      isl.hunger = 1;
    }
    const night = this.time.isNight && !god;
    // Target happiness.
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    let target = 0.3;
    if (home) target += home.key === 'home' ? 0.32 : 0.22;
    if (isl.hunger > 0.45) target += 0.2;
    if (this.bld.of('greattemple').length) target += 0.15;
    // The Colossal Head watches over the island.
    if (this.bld.list.some((b) => b.key === 'olmechead' && b.complete && !b.ruined)) target += WONDER_EFFECT.happy;
    if (this.bld.of('temple').length) target += 0.1 + Math.min(0.1, this.bld.of('temple').reduce((s, b) => s + b.tier, 0) * 0.03);
    if (FOOD_KEYS.filter((k) => this.eco.res[k] > 0).length >= 3) target += ECONOMY.varietyHappiness;
    // Fresh water close to home.
    const hx = home ? home.x : isl.x, hz = home ? home.z : isl.z;
    const r2 = COMFORTS.wellRadius * COMFORTS.wellRadius;
    if (this.bld.list.some((w) => w.key === 'well' && w.complete && (w.x - hx) ** 2 + (w.z - hz) ** 2 < r2)) target += COMFORTS.wellHappy;
    target += upgradeMood(this.bld.list, hx, hz);
    target += this.moodBoost + this.devotion.mood;
    // Mourning someone close: heavier at first, easing as the days pass.
    if (isl.grief) target -= MOURNING * Math.min(1, isl.grief.left / (TIME.dayLength * 1.5)) + 0.04;
    isl.happy += (Math.min(1, Math.max(0, target)) - isl.happy) * 0.08;

    // Sick or hurt: off to a Healing Centre (or home to rest) until cured.
    if (isl.condition !== 'well') return this.goHeal(isl);
    if (isl.child) {
      if (night) return this.goSleep(isl);
      if (this.familyGather(isl)) return;
      if (isl.age > ISLANDER.childGrowDays * 600 * 0.4 && this.rnd() < 0.4) {
        const parent = this.list.find((p) => !p.child && p.home === isl.home && p.home >= 0);
        if (parent) {
          this.setTask(isl, 'follow', parent.id, parent.x, parent.z);
          return;
        }
      }
      // Children never work: they play around the village, a little further from home.
      return this.wander(isl, home ? home.door.x : isl.x, home ? home.door.z : isl.z, 9);
    }
    if (isl.hunger < ISLANDER.eatThreshold && this.eco.food >= 1) {
      const store = this.bld.nearestStore(isl.x, isl.z, true);
      if (store) return this.setTask(isl, 'eat', store.id, store.door.x, store.door.z);
    }
    if (isl.carry && isl.carry.kind !== 'chicken') {
      this.deliver(isl);
      if (!isl.task) isl.think = 5;
      return;
    }
    // Evenings: gather round a bonfire to sing and tell stories before bed.
    const hr = this.time.hour;
    if (isl.role !== 'warrior' && isl.lastBonfire !== this.time.day && hr >= COMFORTS.bonfireHours[0] && hr < COMFORTS.bonfireHours[1] && isl.rest > 0.15) {
      let fire: Building | null = null, fd = Infinity;
      for (const b of this.bld.list) {
        if (!['bonfire', 'firepit', 'campfire'].includes(b.key) || !buildingOperational(b)) continue;
        if (this.list.filter(o => o.task?.kind === 'bonfire' && o.task.target === b.id).length >= 12) continue;
        // Distance as the fire's pull sees it: an upgraded ring draws from further away.
        const d = ((b.x - isl.x) ** 2 + (b.z - isl.z) ** 2) / eveningFire(b).range ** 2;
        if (d < fd) {
          fd = d;
          fire = b;
        }
      }
      if (fire && fd < 70 * 70) {
        const taken = new Set(this.list.filter(o => o.task?.kind === 'bonfire' && o.task.target === fire!.id).map(o => o.task!.slot));
        for (let k = 0; k < 12; k++) {
          const slot = (isl.id + k) % 12, a = slot / 12 * Math.PI * 2;
          if (taken.has(slot)) continue;
          const x = fire.x + Math.cos(a) * 1.75, z = fire.z + Math.sin(a) * 1.75;
          const cell = this.world.cellIndexAt(x, z);
          if (cell < 0 || !this.pf.walkable(cell)) continue;
          isl.lastBonfire = this.time.day;
          this.setTask(isl, 'bonfire', fire.id, x, z);
          isl.task!.slot = slot;
          return;
        }
      }
    }
    // Warriors keep watch through the night, until they tire; so do the Observatory's sky-watchers.
    const watchman = isl.role === 'warrior' || this.stargazer(isl) || (isl.role === 'fisher' && nightFishing(this.bld.byId(isl.workplace)));
    if ((night && !watchman) || isl.rest < ISLANDER.sleepThreshold) return this.goSleep(isl);
    if (night && watchman && isl.rest < 0.5) return this.goSleep(isl);
    if (!night && !god && !this.hooks.threat?.()) {
      if (this.familyGather(isl)) return;
      // A staggered midday break, only when the village has food to spare.
      if (hr >= 11 && hr < 14 && isl.role !== 'warrior' && isl.rest > 0.35 &&
          this.eco.food >= this.list.length * 3 && (isl.id + this.time.day) % 4 === 0 &&
          isl.lastHallVisit !== this.time.day && this.goToHall(isl, false)) {
        isl.lastHallVisit = this.time.day;
        return;
      }
    }
    if (this.clearWork(isl)) return;
    if (this.work(isl)) return;
    if (this.priority === 'construction' && !isl.manualRole && isl.role !== 'warrior' && this.helpBuild(isl)) return;
    // Nothing to do in their own job (store full, nothing left nearby): decide for themselves.
    if (isl.role !== 'warrior' && isl.role !== 'builder' && this.selfDirected(isl)) return;
    // Nothing to gather (the stores are full): lend a hand on a building site that needs one.
    if (!night && !isl.manualRole && isl.role !== 'warrior' && this.helpBuild(isl)) return;
    // Truly idle: rest a while in the Great Hall if there is one nearby, else mill about.
    if (!night && this.rnd() < GREAT_HALL.restChance && this.goToHall(isl, false)) return;
    this.wander(isl, isl.x, isl.z, 4);
  }

  /** Housemates meet at their own doorstep before work and before the evening fires. */
  private familyGather(isl: Islander): boolean {
    const hr = this.time.hour;
    const period = hr >= 6.5 && hr < 8.5 ? 0 : hr >= 17 && hr < 19 ? 1 : -1;
    const token = this.time.day * 2 + period;
    if (period < 0 || this.eco.godMode || this.hooks.threat?.() || isl.carry ||
        isl.role === 'warrior' || isl.hunger < 0.45 || isl.rest < 0.35 ||
        isl.lastFamilyGather === token || isl.home < 0) return false;
    const home = this.bld.byId(isl.home);
    if (!home || !buildingSafe(home) || this.list.filter(p => p.home === isl.home).length < 2) return false;
    const taken = new Set(this.list.filter(p => p.task?.kind === 'family' && p.task.target === home.id).map(p => p.task!.slot));
    for (let k = 0; k < 8; k++) {
      const slot = (isl.id + k) % 8, a = slot * Math.PI / 4;
      if (taken.has(slot)) continue;
      const x = home.door.x + Math.cos(a) * 1.8, z = home.door.z + Math.sin(a) * 1.8;
      const cell = this.world.cellIndexAt(x, z);
      if (cell < 0 || !this.pf.walkable(cell)) continue;
      this.setTask(isl, 'family', home.id, x, z);
      isl.task!.slot = slot;
      isl.task!.timer = 18 + this.rnd() * 6;
      isl.lastFamilyGather = token;
      return true;
    }
    return false;
  }

  /**
   * Autonomous choice when an islander's own job has nothing to do: pick whatever the tribe needs
   * most that they can actually do right now (food from fruit or the shore, wood, or stone).
   */
  private selfDirected(isl: Islander): boolean {
    const e = this.eco;
    const foodRoom = e.space('fruit') >= 2;
    const foodNeed = foodRoom ? 1 - e.food / Math.max(1, e.foodCap) + (e.food < this.list.length * 3 ? 0.4 : 0) : -1;
    const woodNeed = e.space('wood') >= 2 ? 1 - e.res.wood / Math.max(1, e.woodCap) : -1;
    const stoneNeed = e.space('stone') >= 2 ? (1 - e.res.stone / Math.max(1, e.woodCap)) * 0.75 : -1;
    const demand = gatheringWeights(isl.manualRole ? 'balanced' : this.priority, foodNeed, woodNeed, stoneNeed);
    const opts: [number, () => boolean][] = [
      [demand.gatherer + this.rnd() * 0.25, () => (this.rnd() < 0.5 ? this.startSpearfish(isl) || this.startGather(isl) : this.startGather(isl) || this.startSpearfish(isl))],
      [demand.woodcutter + this.rnd() * 0.25, () => this.startChop(isl)],
      [demand.miner + this.rnd() * 0.25, () => this.startMine(isl)],
    ];
    opts.sort((a, b) => b[0] - a[0]);
    for (const [score, go] of opts) if (score > 0.05 && go()) return true;
    return false;
  }

  /** Join the builders on the nearest site still short of hands (back to their own work once it's up). */
  private helpBuild(isl: Islander): boolean {
    let site: Building | null = null, bd = 45 * 45;
    for (const b of this.bld.list) {
      if (b.needsBuilders <= 0) continue;
      const d = (b.x - isl.x) ** 2 + (b.z - isl.z) ** 2;
      if (d < bd) {
        bd = d;
        site = b;
      }
    }
    if (!site) return false;
    isl.role = 'builder';
    isl.workplace = site.id;
    return this.work(isl);
  }

  private startChop(isl: Islander): boolean {
    if (!this.bld.nearestStore(isl.x, isl.z, false) || this.eco.space('wood') < 1) return false;
    // Finish cutting up fallen trees before felling more.
    const p = this.veg.findNearest(isl.x, isl.z, 40, (q) => this.veg.isLog(q) && this.okPlant(q))
      ?? this.veg.findNearest(isl.x, isl.z, 40, (q) => q.marked && this.veg.isChoppable(q) && this.okPlant(q))
      ?? this.veg.findNearest(isl.x, isl.z, 40, (q) => this.veg.isChoppable(q) && this.okPlant(q));
    if (!p) return false;
    p.reservedBy = isl.id;
    this.setTask(isl, 'chop', p.id, p.x, p.z);
    return true;
  }
  private startMine(isl: Islander): boolean {
    if (!this.bld.nearestStore(isl.x, isl.z, false) || this.eco.space('stone') < 1) return false;
    const p = this.veg.findNearest(isl.x, isl.z, 50, (q) => this.veg.isMineable(q) && this.okPlant(q)) ?? this.farRock(isl);
    if (!p) return false;
    p.reservedBy = isl.id;
    this.setTask(isl, 'mine', p.id, p.x, p.z);
    return true;
  }
  private farRockAt = -1;
  /** Rocks never grow back: once those near the village are used up, miners go further afield. */
  private farRock(isl: Islander): Plant | null {
    if (this.clock < this.farRockAt) return null;
    let best: Plant | null = null, bd = 130 * 130;
    for (const q of this.veg.plants) {
      const d = (q.x - isl.x) ** 2 + (q.z - isl.z) ** 2;
      if (d < bd && this.veg.isMineable(q) && this.okPlant(q)) { bd = d; best = q; }
    }
    if (!best) this.farRockAt = this.clock + 30;
    return best;
  }
  private startGather(isl: Islander): boolean {
    if (!this.bld.nearestStore(isl.x, isl.z, true) || this.eco.space('fruit') < 1) return false;
    const p = this.veg.findNearest(isl.x, isl.z, 45, (q) => this.veg.hasFruit(q) && this.okPlant(q));
    if (!p) return false;
    p.reservedBy = isl.id;
    this.setTask(isl, 'gather', p.id, p.x, p.z);
    return true;
  }

  private shoreCache: { v: number; spots: { x: number; z: number; wx: number; wz: number }[] } | null = null;
  /** Beach and rock edges next to fishable shallow water. */
  private shoreSpots(): { x: number; z: number; wx: number; wz: number }[] {
    const w = this.world;
    if (this.shoreCache && this.shoreCache.v === w.version) return this.shoreCache.spots;
    const spots: { x: number; z: number; wx: number; wz: number }[] = [];
    const N = w.N;
    for (let cz = 2; cz < N - 2; cz++) {
      for (let cx = 2; cx < N - 2; cx++) {
        const i = cz * N + cx;
        if (!w.isLandCell(i) || w.distWater[i] !== 1 || w.occ[i] !== 0 || w.layer[i] > 2) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = i + dx + dz * N;
          if (w.layer[j] > 0) continue;
          const wx = w.centerX(cx + dx), wz = w.centerZ(cz + dz);
          if (w.heightAt(wx, wz) > -0.25) continue;
          spots.push({ x: w.centerX(cx) + dx * 0.35, z: w.centerZ(cz) + dz * 0.35, wx, wz });
          break;
        }
      }
    }
    this.shoreCache = { v: w.version, spots };
    return spots;
  }
  /** Wade to the water's edge and try to spear a fish. */
  private startSpearfish(isl: Islander): boolean {
    if (!this.bld.nearestStore(isl.x, isl.z, true) || this.eco.space('fish') < 1) return false;
    const spots = this.shoreSpots();
    let best: { x: number; z: number; wx: number; wz: number } | null = null, bd = 45 * 45;
    for (let k = 0; k < spots.length; k++) {
      const s = spots[k];
      // The glade's lake draws fishers from further off (its fish bite more readily).
      const g = this.world.glade, lake = !!g && Math.hypot(s.x - g.x, s.z - g.z) < g.r + 4;
      const d = ((s.x - isl.x) ** 2 + (s.z - isl.z) ** 2) * (lake ? 0.45 : 1) + this.rnd() * 30;
      // Spread out along the shore.
      if (d < bd && !this.list.some((o) => o !== isl && o.task?.kind === 'spearfish' && Math.hypot(o.task.x - s.x, o.task.z - s.z) < 2.5)) {
        bd = d;
        best = s;
      }
    }
    if (!best) return false;
    this.setTask(isl, 'spearfish', -1, best.x, best.z);
    isl.task!.res = 'fish';
    isl.task!.building = Math.round(Math.atan2(best.wx - best.x, best.wz - best.z) * 1000);
    return true;
  }

  private goSleep(isl: Islander): void {
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    const fire = this.bld.of('campfire')[0];
    if (home && buildingSafe(home)) return this.setTask(isl, 'sleep', home.id, home.door.x, home.door.z);
    if (fire) {
      const a = this.rnd() * Math.PI * 2;
      return this.setTask(isl, 'sleep', -1, fire.x + Math.cos(a) * 2.2, fire.z + Math.sin(a) * 2.2);
    }
    this.setTask(isl, 'sleep', -1, isl.x, isl.z);
  }

  private wander(isl: Islander, cx: number, cz: number, r: number): void {
    for (let k = 0; k < 6; k++) {
      const x = cx + (this.rnd() - 0.5) * 2 * r, z = cz + (this.rnd() - 0.5) * 2 * r;
      const i = this.world.cellIndexAt(x, z);
      if (i >= 0 && this.world.isLandCell(i) && this.world.occ[i] === 0) {
        this.setTask(isl, 'wander', -1, x, z);
        isl.task!.timer = 2 + this.rnd() * 5;
        return;
      }
    }
    this.setTask(isl, 'wander', -1, isl.x, isl.z);
    isl.task!.timer = 3;
  }

  private okPlant(p: Plant): boolean {
    const until = this.blacklist.get(p.id);
    return until === undefined || until < this.clock;
  }

  /** Start a job task for the islander's role. Returns false if nothing to do. */
  private work(isl: Islander): boolean {
    const workplace = isl.workplace >= 0 ? this.bld.byId(isl.workplace) : undefined;
    if (workplace && isl.role !== 'builder' && !buildingOperational(workplace)) return false;
    const fromX = isl.x, fromZ = isl.z;
    const store = (food: boolean) => this.bld.nearestStore(isl.x, isl.z, food);
    switch (isl.role) {
      case 'builder': {
        let site = isl.workplace >= 0 ? this.bld.byId(isl.workplace) : undefined;
        if (!site || (site.complete && !site.upgrading && !site.repairing)) {
          site = this.bld.list.filter((b) => (!b.complete || b.upgrading || b.repairing) && !this.bld.waitingForMaterials?.(b)).sort((a, b) => (a.x - fromX) ** 2 + (a.z - fromZ) ** 2 - ((b.x - fromX) ** 2 + (b.z - fromZ) ** 2))[0];
        }
        if (!site || this.bld.waitingForMaterials?.(site)) return false;
        // Stand around the edge of the site.
        const a = this.rnd() * Math.PI * 2;
        const r = Math.max(site.w, site.d) / 2 + 0.5;
        this.setTask(isl, 'build', site.id, site.x + Math.cos(a) * r, site.z + Math.sin(a) * r);
        site.builders.add(isl.id);
        return true;
      }
      case 'woodcutter': {
        if (!store(false) || this.eco.space('wood') < 1) return false;
        const focus = isl.focusPlant >= 0 ? this.veg.plants[isl.focusPlant] : null;
        let p = focus && this.okPlant(focus) && (this.veg.isChoppable(focus) || this.veg.isLog(focus)) ? focus : null;
        isl.focusPlant = -1;
        // Finish cutting up fallen trees before felling more.
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => this.veg.isLog(q) && this.okPlant(q));
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => q.marked && this.veg.isChoppable(q) && this.okPlant(q));
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => q.kind === 'broadleaf' && this.veg.isChoppable(q) && this.okPlant(q));
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => this.veg.isChoppable(q) && this.okPlant(q));
        if (!p) return false;
        p.reservedBy = isl.id;
        this.setTask(isl, 'chop', p.id, p.x, p.z);
        return true;
      }
      case 'miner': {
        if (!store(false) || this.eco.space('stone') < 1) return false;
        const focus = isl.focusPlant >= 0 ? this.veg.plants[isl.focusPlant] : null;
        let p = focus && this.okPlant(focus) && this.veg.isMineable(focus) ? focus : null;
        isl.focusPlant = -1;
        p = p ?? this.veg.findNearest(fromX, fromZ, 50, (q) => q.marked && this.veg.isMineable(q) && this.okPlant(q));
        p = p ?? this.veg.findNearest(fromX, fromZ, 50, (q) => this.veg.isMineable(q) && this.okPlant(q));
        if (!p) return false;
        p.reservedBy = isl.id;
        this.setTask(isl, 'mine', p.id, p.x, p.z);
        return true;
      }
      case 'gatherer': {
        if (!store(true) || this.eco.space('fruit') < 1) return false;
        // Gatherers also spear fish from the shore now and then, for variety at meals.
        if (this.rnd() < (this.eco.res.fish < 4 ? 0.35 : 0.15) && this.startSpearfish(isl)) return true;
        const focus = isl.focusPlant >= 0 ? this.veg.plants[isl.focusPlant] : null;
        let p = focus && this.okPlant(focus) && this.veg.hasFruit(focus) ? focus : null;
        isl.focusPlant = -1;
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => q.marked && this.veg.hasFruit(q) && this.okPlant(q));
        p = p ?? this.veg.findNearest(fromX, fromZ, 40, (q) => this.veg.hasFruit(q) && this.okPlant(q));
        if (!p) {
          // No fruit around: help with wood instead.
          if (!isl.manualRole) {
            isl.role = 'woodcutter';
            return this.work(isl);
          }
          return false;
        }
        p.reservedBy = isl.id;
        this.setTask(isl, 'gather', p.id, p.x, p.z);
        return true;
      }
      case 'farmer': {
        const farm = this.bld.byId(isl.workplace);
        if (!farm) return false;
        const hw = farm.w / 2 - 0.8, hd = farm.d / 2 - 0.8;
        const x = farm.x + (this.rnd() - 0.5) * 2 * hw, z = farm.z + (this.rnd() - 0.5) * 2 * hd;
        this.setTask(isl, 'farm', farm.id, x, z);
        return true;
      }
      case 'merchant': {
        const market = this.bld.byId(isl.workplace);
        if (!market || !buildingOperational(market)) return false;
        const choice = marketBatch(this.eco, this.list.length, market, this.bld.list, this.list);
        if (!choice) return false;
        const store = this.bld.nearestStore(isl.x, isl.z, FOOD_KEYS.includes(choice.res));
        if (!store) return false;
        this.setTask(isl, 'market', store.id, store.door.x, store.door.z, choice.res);
        isl.task!.building = market.id;
        return true;
      }
      case 'mason': {
        const b = this.bld.byId(isl.workplace);
        if (!b || !b.complete || b.upgrading || this.eco.res.stone < STONEMASON.input || this.eco.goods.carvedstone > STONEMASON.cap - STONEMASON.output) return false;
        const slot = Math.max(0, this.list.filter(i => i.workplace === b.id && i.role === 'mason').indexOf(isl));
        const [x,z] = b.local(slot % 2 ? 0.65 : -0.65, b.d / 2 + 0.55);
        this.setTask(isl, 'mason', b.id, x, z);
        return true;
      }
      case 'firemaker': {
        const b = this.bld.byId(isl.workplace);
        if (!b || !buildingOperational(b) || this.eco.goods.gunpowder < 1 || this.eco.goods.fireworks > FIREWORKS.cap - fireworksPerJar(b, FIREWORKS.perJar)) return false;
        // At the workbench under the thatch.
        const [x, z] = b.local(0.75, 0.95);
        this.setTask(isl, 'firework', b.id, x, z);
        return true;
      }
      case 'smoker': {
        const b = this.bld.byId(isl.workplace);
        if (!b) return false;
        // Only when there is raw fish or meat to smoke and a little firewood.
        if ((this.eco.res.fish < SMOKE.input && this.eco.res.meat < SMOKE.input) || this.eco.res.wood < smokeWood(b, SMOKE.wood)) return false;
        const [rx, rz] = b.local(0.45, 0.0);
        this.setTask(isl, 'smoke', b.id, rx, rz);
        return true;
      }
      case 'priest': {
        const t = this.bld.byId(isl.workplace);
        if (!t) return false;
        if (t.key === 'observatory') {
          if (!buildingOperational(t) || t.upgrading) return false;
          // By night at the sighting post on the deck; by day at the stela keeping the count.
          const night = this.time.isNight, at = night ? OBS.night : OBS.day;
          const [x, z] = t.local(at.x, at.z);
          this.setTask(isl, 'observe', t.id, x, z);
          isl.task!.phase = night ? 1 : 0;
          return true;
        }
        if (t.key === 'greattemple') {
          // Spread the congregation in rows in front of the staircase, outside the blocked footprint.
          const slot = Math.max(0, this.list.filter(i => i.workplace === t.id && i.role === 'priest').indexOf(isl));
          const [x,z] = t.local((slot % 6 - 2.5) * 0.9, 4.8 + Math.floor(slot / 6) * 0.9);
          this.setTask(isl, 'pray', t.id, x, z);
        } else {
          const [dx, dz] = t.dir;
          this.setTask(isl, 'pray', t.id, t.door.x + dx * 0.4 + (this.rnd() - 0.5) * 1.2, t.door.z + dz * 0.4 + (this.rnd() - 0.5) * 1.2);
        }
        return true;
      }
      case 'butcher': {
        const b = this.bld.byId(isl.workplace);
        if (!b || !buildingOperational(b)) return false;
        for(const [id,failed] of this.slaughterBlocked)if(failed.until<=this.clock||failed.version!==this.world.navigationVersion)this.slaughterBlocked.delete(id);
        const stock=this.hooks.reserveSlaughter?.(b,isl,id=>{
          const failed=this.slaughterBlocked.get(id);
          return !!failed&&failed.until>this.clock&&failed.version===this.world.navigationVersion;
        });
        if(!stock)return false;
        const pen=this.bld.byId(stock.pen);
        if(!pen){this.hooks.cancelSlaughter?.(stock.id,isl);return false;}
        this.setTask(isl,'butcher',b.id,pen.door.x,pen.door.z);
        Object.assign(isl.task!,{animal:stock.id,sourcePen:stock.pen,meatYield:Math.round(stock.meat*meatFactor(b,pen)),building:b.id,phase:0});
        return true;
      }
      case 'fisher': {
        const j = this.bld.byId(isl.workplace);
        if (!j || !j.boats.length) return false;
        this.setTask(isl, 'fish', j.id, j.door.x, j.door.z);
        return true;
      }
      case 'warrior': {
        const fire = this.bld.of('campfire')[0];
        const cx = fire ? fire.x : isl.x, cz = fire ? fire.z : isl.z;
        for (let k = 0; k < 10; k++) {
          const a = this.rnd() * Math.PI * 2, r = 6 + this.rnd() * WARRIOR.patrolRadius;
          const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
          const i = this.world.cellIndexAt(x, z);
          if (i >= 0 && this.world.isLandCell(i) && this.world.occ[i] === 0) {
            this.setTask(isl, 'patrol', -1, x, z);
            return true;
          }
        }
        return false;
      }
      default:
        return false;
    }
  }

  /** The pen a captured animal should go to (pig pen, then butcher or farm for livestock; chicken pen, then farm or butcher for chickens). */
  private penFor(mode: 'carry' | 'lead', x: number, z: number): Building | null {
    const order: Building['key'][] = mode === 'carry' ? ['chickenpen', 'farm', 'butcher'] : ['pigpen', 'butcher', 'farm'];
    for (const key of order) {
      let best: Building | null = null, bd = Infinity;
      for (const b of this.bld.of(key, true)) {
        if (this.penFull(b)) continue;
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** A pen with no room left, counting animals already on their way to it. */
  private penFull(b: Building, room = penRoom(b)): boolean {
    if (room === Infinity) return false;
    const coming = this.list.filter((i) => i.task?.kind === 'capture' && i.task.building === b.id && (i.task.phase ?? 0) < 2).length;
    return (this.hooks.penCount?.(b) ?? 0) + coming >= room;
  }

  /** Terraced beds: now and then a farmer catches a wild chicken near the farm for its run. */
  private farmChicken(isl: Islander, f: Building): void {
    if (!catchesChickens(f) || this.rnd() > 0.3 || this.penFull(f, FARM_RUN)) return;
    const id = this.hooks.wildChicken?.(f.x, f.z, 14) ?? -1;
    if (id >= 0) this.orderCapture(isl, id, f);
  }

  /** Nearest adult who could go hunting (not a warrior on duty, not asleep). */
  nearestHunter(x: number, z: number): Islander | null {
    let best: Islander | null = null, bd = Infinity;
    for (const i of this.list) {
      if (i.child || i.sleeping || i.hidden || i.warrior || i.condition !== 'well' || i.task?.kind === 'capture') continue;
      const d = (i.x - x) ** 2 + (i.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** A one-off round-up uses only unoccupied adults and reserves each animal once. */
  roundUp(pen: Building, animals: { id: number; x: number; z: number }[]): number {
    if (!pen.complete || !['pigpen', 'chickenpen'].includes(pen.key)) return 0;
    const free = this.list.filter(i => !i.child && !i.sleeping && !i.hidden && !i.warrior && i.condition === 'well' &&
      !i.carry && !i.manualRole && i.workplace < 0 && i.hunger > 0.25 && i.rest > 0.25 &&
      (!i.task || i.task.kind === 'wander'));
    let count = 0;
    for (const animal of [...animals].sort((a, b) =>
      Math.hypot(a.x - pen.x, a.z - pen.z) - Math.hypot(b.x - pen.x, b.z - pen.z))) {
      if (!free.length || this.penFull(pen)) break;
      if (!this.hooks.canCapture?.(animal.id)) continue;
      free.sort((a, b) => Math.hypot(a.x - animal.x, a.z - animal.z) - Math.hypot(b.x - animal.x, b.z - animal.z));
      if (this.orderCapture(free[0], animal.id, pen).ok) { free.shift(); count++; }
    }
    return count;
  }

  /** Player order: this islander tracks down, catches and brings home a specific animal. */
  orderCapture(isl: Islander | null, animalId: number, destination?: Building): { ok: boolean; msg: string } {
    const info = this.hooks.animalInfo?.(animalId);
    if (!info) return { ok: false, msg: 'That animal cannot be found.' };
    if (!info.food) return { ok: false, msg: `The ${info.name.toLowerCase()} is wild and not for eating.` };
    if (!this.hooks.canCapture?.(animalId)) return { ok: false, msg: `That ${info.name.toLowerCase()} is already being dealt with.` };
    const pos = this.hooks.animalPos?.(animalId);
    if (!pos) return { ok: false, msg: 'That animal cannot be found.' };
    if (info.needsPen && !this.penFor('lead', pos.x, pos.z)) return { ok: false, msg: this.bld.of('pigpen', true).length ? 'The Pig Pens are full: build another, or a Butcher or Farm.' : `Build a Pig Pen (or a Butcher or Farm) first: a ${info.name.toLowerCase()} needs a pen.` };
    const who = isl ?? this.nearestHunter(pos.x, pos.z);
    if (!who) return { ok: false, msg: this.list.some((i) => !i.child && i.sleeping) ? 'Everyone is asleep. Try again in the morning.' : 'Nobody is free to go hunting.' };
    if (who.child) return { ok: false, msg: `${who.name} is too young to hunt.` };
    if (who.condition !== 'well') return { ok: false, msg: `${who.name} is too unwell to hunt.` };
    this.setTask(who, 'capture', animalId, pos.x, pos.z);
    who.task!.phase = 0;
    if (destination) who.task!.building = destination.id;
    this.hooks.beginChase?.(animalId, who);
    const verb = info.mode === 'hunt' ? 'hunt' : info.mode === 'carry' ? 'catch' : 'catch and pen';
    return { ok: true, msg: `${who.name} sets off to ${verb} the ${info.name.toLowerCase()}.` };
  }


  // ---------------- Task execution ----------------

  private deliver(isl: Islander): void {
    if (!isl.carry) return;
    if (isl.carry.market !== undefined) {
      const market = this.bld.byId(isl.carry.market);
      if (market && buildingOperational(market) && market.key === 'market') {
        this.setTask(isl, 'deliver', market.id, market.door.x, market.door.z);
        return;
      }
      delete isl.carry.market; // Return goods to storage if their market is out of service.
    }
    if (isl.carry.res === 'herbs') {
      const processor = this.bld.list.filter(b => b.key === 'herbalist' && buildingOperational(b) && !b.upgrading)
        .sort((a,b) => Math.hypot(a.x-isl.x,a.z-isl.z)-Math.hypot(b.x-isl.x,b.z-isl.z))[0];
      if (processor) this.setTask(isl, 'deliver', processor.id, processor.door.x, processor.door.z);
      return;
    }
    const food = FOOD_KEYS.includes(isl.carry.res);
    const store = this.bld.nearestStore(isl.x, isl.z, food);
    if (!store) {
      isl.think = 2; // Keep the load while all suitable stores are out of service.
      return;
    }
    this.setTask(isl, 'deliver', store.id, store.door.x, store.door.z, isl.carry.res);
  }

  private fail(isl: Islander): void {
    const t = isl.task;
    if (t && (t.kind === 'chop' || t.kind === 'mine' || t.kind === 'gather')) this.blacklist.set(t.target, this.clock + 90);
    this.releaseTask(isl);
    isl.think = 0.5 + this.rnd();
  }

  private runTask(isl: Islander, dt: number): void {
    const t = isl.task!;
    const w = this.world;
    if (['farm','pray','mason','firework','smoke','butcher','market','train','fish','bonfire','eat','deliver'].includes(t.kind)) {
      const b = this.bld.byId(t.target);
      if (b && !buildingOperational(b) && !(t.kind === 'fish' && t.stage >= 3)) return this.releaseTask(isl);
      if (t.kind === 'market' && !buildingOperational(this.bld.byId(t.building ?? -1))) return this.releaseTask(isl);
    }
    switch (t.kind) {
      case 'wander': {
        const r = this.travel(isl, dt, t.x, t.z);
        if (r === 'arrived') {
          this.idle(isl, dt);
          t.timer -= dt;
          if (t.timer <= 0) this.releaseTask(isl);
        } else if (r === 'failed') this.releaseTask(isl);
        break;
      }
      case 'family': {
        const home = this.bld.byId(t.target);
        if (!home || !buildingSafe(home) || this.hooks.threat?.()) return this.releaseTask(isl);
        const r = this.travel(isl, dt, t.x, t.z);
        if (r === 'failed') return this.releaseTask(isl);
        if (r === 'arrived') {
          isl.heading = Math.atan2(home.door.x - isl.x, home.door.z - isl.z);
          isl.tool = 'none';
          isl.anim = t.timer > 17 && t.timer < 19 ? 'wave' : 'idle';
          isl.happy = Math.min(1, isl.happy + dt * 0.002);
          t.timer -= dt;
          if (t.timer <= 0) this.releaseTask(isl);
        }
        break;
      }
      case 'follow': {
        const p = this.byId(t.target);
        if (!p || p.hidden) return this.releaseTask(isl);
        if (Math.hypot(p.x - isl.x, p.z - isl.z) > 1.5) {
          if (t.stage === 1 && !isl.pathPending && (!isl.path || isl.pathIdx >= isl.path.length)) t.stage = 0;
          const r = this.travel(isl, dt, p.x, p.z, { goalRadius: 1 }, true);
          if (r === 'failed') this.releaseTask(isl);
        } else {
          isl.anim = 'idle';
          t.timer += dt;
          if (t.timer > 6) this.releaseTask(isl);
        }
        break;
      }
      case 'patrol': {
        isl.tool = 'spear';
        const r = this.travel(isl, dt, t.x, t.z);
        if (r === 'arrived') {
          isl.anim = 'idle';
          t.timer += dt;
          if (t.timer > 4) this.releaseTask(isl);
        } else if (r === 'failed') this.fail(isl);
        break;
      }
      case 'chop':
      case 'mine':
      case 'gather': {
        const p = this.veg.plants[t.target];
        // A woodcutter fells a standing tree, or cuts a load from one lying where it fell.
        const log = t.kind === 'chop' && p.state === PlantState.Stump;
        const valid = t.kind === 'chop' ? p.state === PlantState.Alive || (log && (t.stage === 3 || this.veg.hasLog(p))) : t.kind === 'mine' ? p.state === PlantState.Alive && p.amount > 0 : p.fruit >= 1;
        if (!valid) return this.releaseTask(isl);
        isl.tool = t.kind === 'chop' ? 'axe' : t.kind === 'mine' ? 'pick' : 'none';
        const spot = log && t.stage < 3 ? this.veg.logSpot(p) : p;
        if (t.stage === 3) {
          // Stand back and watch it come down, then cut the first load from it.
          isl.anim = 'idle';
          this.faceTo(isl, p.x - isl.x, p.z - isl.z, dt);
          t.timer -= dt;
          if (t.timer > 0) return;
          const n = this.veg.takeWood(p, ISLANDER.carryAmount);
          p.reservedBy = -1;
          this.releaseTask(isl);
          if (n > 0) {
            isl.carry = { kind: 'log', res: 'wood', n };
            this.deliver(isl);
          }
          return;
        }
        if (t.stage < 2) {
          const r = this.travel(isl, dt, spot.x, spot.z, { goalRadius: 1 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = t.kind === 'chop' ? ISLANDER.chopSeconds * (log ? 0.45 : 1) : t.kind === 'mine' ? ISLANDER.mineSeconds : ISLANDER.harvestSeconds;
        }
        this.faceTo(isl, spot.x - isl.x, spot.z - isl.z, dt);
        isl.anim = t.kind === 'chop' ? 'chop' : t.kind === 'mine' ? 'mine' : 'harvest';
        isl.reachHigh = p.kind === 'banana' || (p.kind === 'apple' && p.variant === 1);
        const before = t.timer;
        t.timer -= dt * this.pace(isl);
        // A chop / clink sound on each swing.
        if (t.kind !== 'gather' && Math.floor(before * 1.4) !== Math.floor(t.timer * 1.4)) this.hooks.sfx?.(t.kind === 'chop' ? 'chop' : 'mine', isl.x, isl.z);
        if (t.timer > 0) return;
        let n = 0;
        if (t.kind === 'chop' && p.state === PlantState.Alive) {
          // Timber! It topples away from the axe; the woodcutter waits for it to land.
          this.veg.fell(p, isl.x, isl.z);
          this.hooks.sfx?.('treefall', p.x, p.z);
          t.stage = 3;
          t.timer = TREE_FALL.dur + 0.4;
          return;
        } else if (t.kind === 'chop') {
          n = this.veg.takeWood(p, ISLANDER.carryAmount);
          isl.carry = { kind: 'log', res: 'wood', n };
        } else if (t.kind === 'mine') {
          n = this.veg.mine(p, ISLANDER.carryAmount);
          isl.carry = { kind: 'stone', res: 'stone', n };
        } else {
          n = this.veg.harvest(p, ISLANDER.carryAmount);
          isl.carry = { kind: 'fruit', res: 'fruit', n };
        }
        p.reservedBy = -1;
        this.releaseTask(isl);
        if (n > 0) this.deliver(isl);
        else isl.carry = null;
        break;
      }
      case 'deliver': {
        const b = this.bld.byId(t.target);
        if (!b || !isl.carry) {
          this.releaseTask(isl);
          if (isl.carry) this.deliver(isl);
          return;
        }
        const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 1 });
        if (r === 'failed') {
          if (isl.carry.res !== 'herbs') isl.carry = null;
          return this.fail(isl);
        }
        if (r !== 'arrived') return;
        if (isl.carry.market !== undefined) {
          if (b.key === 'market' && b.complete && isl.carry.res !== 'herbs') b.marketStock[isl.carry.res] = Math.min(32, (b.marketStock[isl.carry.res] ?? 0) + isl.carry.n);
        } else if (isl.carry.res === 'herbs') {
          if (b.key !== 'herbalist' || !b.complete || b.upgrading) {
            this.releaseTask(isl);
            this.deliver(isl);
            return;
          }
          this.eco.goods.herbs += isl.carry.n;
        } else this.eco.add(isl.carry.res, isl.carry.n);
        this.hooks.sfx?.('drop', isl.x, isl.z);
        isl.carry = null;
        this.releaseTask(isl);
        break;
      }
      case 'firefight': return this.fightFire(isl, dt);
      case 'build': {
        const b = this.bld.byId(t.target);
        if (!b || (b.complete && !b.upgrading && !b.repairing) || this.bld.waitingForMaterials?.(b)) return this.releaseTask(isl);
        isl.tool = 'hammer';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 1 });
          if (r === 'failed') {
            // Try standing anywhere next to the site.
            t.stage = 0;
            t.timer += 1;
            if (t.timer > 3) return this.fail(isl);
            const a = this.rnd() * Math.PI * 2;
            t.x = b.x + Math.cos(a) * (Math.max(b.w, b.d) / 2 + 0.6);
            t.z = b.z + Math.sin(a) * (Math.max(b.w, b.d) / 2 + 0.6);
            return;
          }
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = 8 + this.rnd() * 6;
        }
        this.faceTo(isl, b.x - isl.x, b.z - isl.z, dt);
        isl.anim = 'build';
        b.builders.add(isl.id);
        this.bld.addProgress(b, dt * this.pace(isl));
        const before = t.timer;
        t.timer -= dt;
        if (Math.floor(before * 1.5) !== Math.floor(t.timer * 1.5)) this.hooks.sfx?.('build', isl.x, isl.z);
        if (t.timer <= 0 || (b.complete && !b.upgrading && !b.repairing)) this.releaseTask(isl);
        break;
      }
      case 'farm': {
        const f = this.bld.byId(t.target);
        if (!f || !f.complete) return this.releaseTask(isl);
        if (t.stage < 2) {
          isl.tool = 'hoe';
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: f.id });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = f.growth >= 1 || f.stock > 0 ? FARM.harvestSeconds : 7 + this.rnd() * 4;
        }
        const harvesting = f.growth >= 1 || f.stock > 0;
        isl.anim = harvesting ? 'harvest' : 'farm';
        isl.tool = harvesting ? 'none' : 'hoe';
        if (!harvesting) f.tendTimer = 12;
        t.timer -= dt * this.pace(isl);
        if (t.timer > 0) return;
        if (harvesting) {
          if (f.key === 'herbalgarden' && !this.bld.list.some(b => b.key === 'herbalist' && buildingOperational(b) && !b.upgrading)) return this.releaseTask(isl);
          if (f.growth >= 1) {
            f.stock += Math.round((FARM_TYPES[f.key]?.yield ?? FARM.grainYield) * (this.bld.decreeFactor?.('harvest') ?? 1) * harvestFactor(f) * (1 + (f.bounty > 0 ? f.bounty : 0)));
            f.bounty = 0;
            f.growth = 0;
            // Fish caught in the chinampa's channels go straight to the stores.
            if (harvestFish(f)) this.eco.add('fish', harvestFish(f));
            this.hooks.sfx?.('harvest', isl.x, isl.z);
          }
          const n = Math.min(f.stock, ISLANDER.carryAmount * 2);
          f.stock -= n;
          if(n>0 && f.key!=='herbalgarden') this.bld.recordProgress?.('harvest');
          isl.carry = f.key === 'herbalgarden' ? { kind: 'herbs', res: 'herbs', n: rareHerbs(f, n, this.rnd) } : { kind: 'grain', res: 'grain', n };
          this.releaseTask(isl);
          this.deliver(isl);
        } else {
          this.releaseTask(isl);
          this.farmChicken(isl, f);
        }
        break;
      }
      case 'market': {
        const market = this.bld.byId(t.building ?? -1), store = this.bld.byId(t.target);
        if (!market?.complete || market.key !== 'market' || !store?.complete) return this.releaseTask(isl);
        const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: store.id, goalRadius: 0.6 });
        if (r === 'failed') return this.fail(isl);
        if (r !== 'arrived') return;
        const choice = marketBatch(this.eco, this.list.length, market, this.bld.list, this.list, t.res);
        this.releaseTask(isl);
        if (!choice) return;
        isl.carry = { kind: choice.res === 'wood' ? 'log' : choice.res, res: choice.res, n: choice.n, market: market.id };
        this.deliver(isl);
        break;
      }
      case 'mason': {
        const b = this.bld.byId(t.target);
        if (!b || !b.complete || b.upgrading) return this.releaseTask(isl);
        isl.tool = 'hammer';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 0.25 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = STONEMASON.batchSeconds;
        }
        this.faceTo(isl, b.x - isl.x, b.z - isl.z, dt);
        isl.anim = 'build';
        t.timer -= dt * this.pace(isl);
        if (t.timer > 0) return;
        if (this.eco.res.stone >= STONEMASON.input && this.eco.goods.carvedstone <= STONEMASON.cap - STONEMASON.output) {
          this.eco.res.stone -= STONEMASON.input;
          this.eco.goods.carvedstone += STONEMASON.output;
          this.hooks.sfx?.('build', isl.x, isl.z);
        }
        this.releaseTask(isl);
        break;
      }
      case 'firework': {
        const b = this.bld.byId(t.target);
        if (!b || !b.complete || b.upgrading) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 0.3 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = FIREWORKS.batchSeconds;
        }
        const [bx, bz] = b.local(0.75, 0.4);
        this.faceTo(isl, bx - isl.x, bz - isl.z, dt);
        isl.anim = 'build';
        t.timer -= dt;
        if (t.timer > 0) return;
        if (packFireworks(this.eco, fireworksPerJar(b, FIREWORKS.perJar))) this.hooks.sfx?.('build', isl.x, isl.z);
        this.releaseTask(isl);
        break;
      }
      case 'smoke': {
        const b = this.bld.byId(t.target);
        if (!b || !b.complete) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 0.6 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = smokeSeconds(b, SMOKE.batchSeconds);
        }
        // Hanging fish and meat on the racks and tending the fire.
        const [fx, fz] = b.local(0.8, 0);
        this.faceTo(isl, fx - isl.x, fz - isl.z, dt);
        isl.anim = 'harvest';
        isl.reachHigh = Math.sin(t.timer * 0.9) > -0.2;
        b.tendTimer = 2;
        t.timer -= dt;
        if (t.timer > 0) return;
        const kind = this.eco.res.fish >= this.eco.res.meat ? 'fish' : 'meat';
        const wood = smokeWood(b, SMOKE.wood);
        if (this.eco.res[kind] >= SMOKE.input && this.eco.res.wood >= wood) {
          this.eco.res[kind] -= SMOKE.input;
          this.eco.res.wood -= wood;
          this.eco.add(kind, SMOKE.output);
          this.hooks.sfx?.('harvest', isl.x, isl.z);
        }
        this.releaseTask(isl);
        break;
      }
      case 'observe': {
        const ob = this.bld.byId(t.target);
        if (!ob || !buildingOperational(ob) || ob.upgrading) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: ob.id, goalRadius: 0.3 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = OBSERVATORY.watchSeconds;
          // Up on the observation deck.
          if (t.phase === 1) isl.floorY = ob.y + OBS.h;
        }
        const look = t.phase === 1 ? OBS.post : OBS.stela;
        const [lx, lz] = ob.local(look.x, look.z);
        this.faceTo(isl, lx - isl.x, lz - isl.z, dt);
        // Arms raised to the sky at the sighting post; hands at work on the codex by day.
        isl.anim = t.phase === 1 ? 'pray' : 'build';
        this.observing++;
        t.timer -= dt;
        if (t.timer <= 0) this.releaseTask(isl);
        break;
      }
      case 'pray': {
        const tp = this.bld.byId(t.target);
        if (!tp || !tp.complete || tp.upgrading) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 1 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = ISLANDER.praySeconds;
        }
        this.faceTo(isl, tp.x - isl.x, tp.z - isl.z, dt);
        isl.anim = 'pray';
        if(tp.key==='temple') this.bld.recordPrayer?.(dt);
        if (tp.key === 'greattemple') {
          const elapsed = (isl.greatTemplePrayer ?? 0) + dt;
          const offerings = Math.floor((elapsed + 1e-8) / TEMPLE.greatPrayerSeconds);
          isl.greatTemplePrayer = Math.max(0, elapsed - offerings * TEMPLE.greatPrayerSeconds);
          if (offerings > 0) this.gatherBelief(tp, offerings);
        } else this.gatherBelief(tp, TEMPLE.prayBelief * tp.tier * dt);
        t.timer -= dt;
        if (t.timer <= 0) this.releaseTask(isl);
        break;
      }
      case 'butcher': {
        const b=this.bld.byId(t.target),pen=this.bld.byId(t.sourcePen??-1),id=t.animal;
        if(!b||!buildingOperational(b)||id===undefined)return this.releaseTask(isl);
        const pos=this.hooks.animalPos?.(id);
        if(!pos)return this.releaseTask(isl);
        const phase=t.phase??0;
        const failed=()=>{this.slaughterBlocked.set(id,{until:this.clock+30,version:w.navigationVersion});this.fail(isl);};
        isl.tool='none';
        if(phase===0){
          if(!pen||!buildingOperational(pen))return this.releaseTask(isl);
          const r=this.travel(isl,dt,pen.door.x,pen.door.z,{allowBuilding:pen.id,goalRadius:1,requireGoal:true});
          if(r==='failed')return failed();if(r!=='arrived')return;
          t.phase=1;
        }
        if(t.phase===1){
          t.timer+=dt;if(t.timer>30)return failed();
          if(!pen||!buildingOperational(pen))return this.releaseTask(isl);
          const r=this.travel(isl,dt,pos.x,pos.z,{allowBuilding:pen.id,goalRadius:.6,requireGoal:true});
          if(r==='failed')return failed();if(r!=='arrived')return;
          if(Math.hypot(pos.x-isl.x,pos.z-isl.z)>1.1){t.stage=0;return;}
          const mode=this.hooks.collectSlaughter?.(id,isl);if(!mode)return this.releaseTask(isl);
          if(mode==='carry')isl.carry={kind:'chicken',res:'meat',n:0};
          t.phase=2;t.stage=0;t.timer=0;return;
        }
        if(t.phase===2){
          const info=this.hooks.animalInfo?.(id);
          const r=this.travel(isl,dt,b.door.x,b.door.z,{allowBuilding:b.id,goalRadius:.7,requireGoal:true,allowWater:info?.mode==='lead'});
          if(r==='failed')return failed();if(r!=='arrived')return;
          // A leashed animal must arrive too; do not slaughter it remotely across an obstacle.
          if(info?.mode==='lead'&&Math.hypot(pos.x-isl.x,pos.z-isl.z)>1.2){
            isl.anim='idle';t.timer+=dt;if(t.timer>12)return failed();return;
          }
          t.phase=3;t.timer=butcherSeconds(b,8);
        }
        isl.tool='axe';isl.anim='chop';t.timer-=dt;
        if(t.timer<=0){
          const meat=t.meatYield??0;
          if(!this.hooks.finishSlaughter?.(id,isl))return this.releaseTask(isl);
          this.releaseTask(isl);isl.carry={kind:'meat',res:'meat',n:meat};this.deliver(isl);
        }
        break;
      }
      case 'spearfish': {
        isl.tool = 'spear';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 0.4 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = 6 + this.rnd() * 6;
        }
        // Face the water, spear raised, and strike now and then.
        const face = (t.building ?? 0) / 1000;
        this.faceTo(isl, Math.sin(face), Math.cos(face), dt);
        isl.anim = 'fish';
        const before = t.timer;
        t.timer -= dt;
        if (Math.floor(before / 1.7) !== Math.floor(t.timer / 1.7)) this.hooks.sfx?.('splash', isl.x + Math.sin(face) * 0.6, isl.z + Math.cos(face) * 0.6);
        if (t.timer > 0) return;
        // The glade's lake is well stocked with fresh fish: they bite more often there.
        const g = this.world.glade, lake = !!g && Math.hypot(isl.x - g.x, isl.z - g.z) < g.r + 4;
        const caught = this.rnd() < (lake ? 0.9 : 0.75);
        this.releaseTask(isl);
        if (caught) {
          isl.carry = { kind: 'fish', res: 'fish', n: 2 + (lake ? 1 : 0) + (this.rnd() < 0.3 ? 1 : 0) };
          this.deliver(isl);
        }
        break;
      }
      case 'capture': {
        isl.tool = 'spear';
        const phase = t.phase ?? 0;
        if (phase === 0) {
          // A round-up stays tied to the selected pen, even if another is closer.
          if (t.building !== undefined && !this.bld.byId(t.building)?.complete) return this.releaseTask(isl);
          const pos = this.hooks.animalPos?.(t.target);
          if (!pos || !pos.free) return this.releaseTask(isl);
          const d = Math.hypot(pos.x - isl.x, pos.z - isl.z);
          t.timer += dt;
          // Give up after a long fruitless chase.
          if (t.timer > 90) {
            this.hooks.notify?.(`${isl.name} lost track of the animal.`);
            return this.releaseTask(isl);
          }
          if (this.hooks.catchable?.(t.target, isl)) {
            // Look it up before the grab: a hunted animal is gone afterwards.
            const info = this.hooks.animalInfo?.(t.target);
            const mode = this.hooks.grab!(t.target, isl);
            this.hooks.sfx?.('harvest', isl.x, isl.z);
            if (mode === 'hunt') {
              t.phase = 2;
              isl.carry = { kind: 'meat', res: 'meat', n: info?.meat ?? 10 };
              this.releaseTask(isl);
              this.deliver(isl);
              return;
            }
            const pen = t.building !== undefined ? this.bld.byId(t.building) : this.penFor(mode, isl.x, isl.z);
            if (!pen) {
              // No pen for a chicken: it goes straight to the food store.
              this.hooks.consumeAnimal?.(t.target);
              t.phase = 2;
              isl.carry = { kind: 'meat', res: 'meat', n: info?.meat ?? 3 };
              this.releaseTask(isl);
              this.deliver(isl);
              return;
            }
            if (mode === 'carry') isl.carry = { kind: 'chicken', res: 'meat', n: 0 };
            t.phase = 1;
            t.building = pen.id;
            t.stage = 0;
            t.x = pen.key === 'farm' ? pen.x : pen.door.x;
            t.z = pen.key === 'farm' ? pen.z : pen.door.z;
            return;
          }
          if (d < 2.6) {
            // Close: run straight at it.
            isl.path = null;
            isl.pathPending = false;
            const dx = pos.x - isl.x, dz = pos.z - isl.z;
            const step = Math.min(d, ISLANDER.runSpeed * dt);
            const nx = isl.x + (dx / (d || 1)) * step, nz = isl.z + (dz / (d || 1)) * step;
            const ci = w.cellIndexAt(nx, nz);
            if (ci >= 0 && w.isLandCell(ci)) {
              isl.x = nx;
              isl.z = nz;
            }
            this.faceTo(isl, dx, dz, dt);
            isl.anim = d > 0.3 ? 'run' : 'harvest';
            isl.speed = ISLANDER.runSpeed;
            t.stage = 0;
            return;
          }
          // Far: path toward where it is now, re-aiming as it moves.
          if (Math.hypot(pos.x - t.x, pos.z - t.z) > 1.5 && !isl.pathPending) {
            t.x = pos.x;
            t.z = pos.z;
            t.stage = 0;
          }
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 1 }, true);
          if (r === 'failed') return this.fail(isl);
          if (r === 'arrived') t.stage = 0;
          return;
        }
        // Bring it home to the pen (led on a leash, or carried).
        const b = this.bld.byId(t.building ?? -1);
        if (!b || !buildingOperational(b)) return this.releaseTask(isl);
        isl.tool = 'none';
        const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 1, allowWater: isl.carry?.kind !== 'chicken' });
        if (r === 'failed') return this.fail(isl);
        if (r !== 'arrived') return;
        this.hooks.putInPen?.(t.target, b);
        if (isl.carry?.kind === 'chicken') isl.carry = null;
        t.phase = 2;
        this.hooks.notify?.(`${isl.name} penned an animal at the ${b.label}.`, { x: b.x, z: b.z });
        this.releaseTask(isl);
        break;
      }
      case 'fish': {
        const j = this.bld.byId(t.target);
        if (!j || !j.complete) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: j.id, goalRadius: 1 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
        }
        if (t.stage === 2) {
          if (this.hooks.boardBoat?.(isl, j)) {
            isl.hidden = true;
            t.stage = 3;
          } else {
            isl.anim = 'fish';
            t.timer += dt;
            if (t.timer > 8) this.releaseTask(isl);
          }
        }
        // Stage 3: in the boat; the boat system ends the task by calling disembark().
        break;
      }
      case 'train': {
        const b = this.bld.byId(t.target);
        if (!b || !b.complete) {
          isl.role = 'idle';
          isl.manualRole = false;
          return this.releaseTask(isl);
        }
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 1 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = trainSeconds(b);
          isl.hidden = true;
        }
        t.timer -= dt;
        if (t.timer <= 0) {
          isl.hidden = false;
          isl.warrior = t.res === 'meat' ? 'jaguar' : 'eagle';
          isl.role = 'warrior';
          isl.tool = 'spear';
          isl.x = b.door.x;
          isl.z = b.door.z;
          this.hooks.notify?.(`${isl.name} is now ${isl.warrior === 'jaguar' ? 'a Jaguar' : 'an Eagle'} warrior.`, () => (isl.hidden ? null : { x: isl.x, z: isl.z }));
          this.onWarrior(isl);
          this.releaseTask(isl);
        }
        break;
      }
      case 'bonfire': {
        const b = this.bld.byId(t.target);
        if (!b || !b.complete) return this.releaseTask(isl);
        isl.tool = 'none';
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 0.10 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          t.stage = 2;
          t.timer = COMFORTS.bonfireSeconds[0] + this.rnd() * (COMFORTS.bonfireSeconds[1] - COMFORTS.bonfireSeconds[0]);
        }
        // Dance and rest in individual places around the village fire.
        this.faceTo(isl, b.x - isl.x, b.z - isl.z, dt);
        isl.anim = Math.sin(t.timer * 0.18 + isl.id * 1.7) > -0.4 ? 'dance' : 'sit';
        isl.speed = 0;
        const fx = eveningFire(b);
        isl.happy = Math.min(1, isl.happy + COMFORTS.bonfireHappy * fx.mood * dt);
        this.gatherBelief(b, COMFORTS.bonfireBelief * fx.belief * dt);
        t.timer -= dt;
        if (t.timer <= 0) this.releaseTask(isl);
        break;
      }
      case 'eat': {
        const b = this.bld.byId(t.target);
        if (!b) return this.releaseTask(isl);
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { allowBuilding: b.id, goalRadius: 1 });
          if (r === 'failed') return this.fail(isl);
          if (r !== 'arrived') return;
          const meal = this.eco.takeMeal(isl.lastMeal);
          if (!meal) return this.releaseTask(isl);
          if (meal !== isl.lastMeal) isl.happy = Math.min(1, isl.happy + 0.03);
          // Meat roasted at a firepit: more filling, and a treat.
          if (meal === 'meat' && this.bld.list.some((f) => f.key === 'firepit' && f.complete)) {
            // A clay oven: the whole roasted meal goes a quarter further.
            const oven = anyUpgraded(this.bld.list, 'firepit', 1) ? (FX.firepit.meal - 1) * (ECONOMY.mealRestore + COMFORTS.firepitMeal) : 0;
            isl.hunger = Math.min(1, isl.hunger + COMFORTS.firepitMeal + oven);
            isl.happy = Math.min(1, isl.happy + COMFORTS.firepitHappy);
          }
          isl.lastMeal = meal;
          t.stage = 2;
          t.timer = 3;
          isl.tool = 'none';
        }
        isl.anim = 'eat';
        t.timer -= dt;
        if (t.timer <= 0) {
          isl.hunger = Math.min(1, isl.hunger + ECONOMY.mealRestore);
          this.releaseTask(isl);
        }
        break;
      }
      case 'sleep': {
        const home = t.target >= 0 ? this.bld.byId(t.target) : undefined;
        if (home && !buildingSafe(home)) { isl.sleeping = false; isl.hidden = false; return this.releaseTask(isl); }
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, home ? { allowBuilding: home.id, goalRadius: 1 } : { goalRadius: 1 });
          if (r === 'failed') {
            t.stage = 2;
            t.target = -1;
          } else if (r !== 'arrived') return;
          t.stage = 2;
          isl.sleeping = true;
          isl.tool = 'none';
          if (home && t.target >= 0) isl.hidden = true;
        }
        isl.anim = 'sleep';
        isl.rest = Math.min(1, isl.rest + dt / 140);
        if (!this.time.isNight && isl.rest > 0.55) {
          isl.sleeping = false;
          isl.hidden = false;
          if (home) {
            isl.x = home.door.x;
            isl.z = home.door.z;
          }
          this.releaseTask(isl);
        }
        break;
      }
      case 'goto': {
        const r = this.travel(isl, dt, t.x, t.z);
        if (r !== 'walking') this.releaseTask(isl);
        break;
      }
      case 'hall': {
        this.runHall(isl, t, dt);
        break;
      }
      case 'heal': {
        this.runHeal(isl, t, dt);
        break;
      }
      case 'flee': {
        const roof = t.target >= 0 ? this.bld.byId(t.target) : undefined;
        if (roof && !buildingSafe(roof)) { isl.hidden = false; return this.releaseTask(isl); }
        // Running for shelter; indoors at home they stay hidden until the danger passes.
        if (t.stage < 2) {
          const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 0.6 }, true);
          if (r === 'walking') return;
          t.stage = 2;
          t.timer = 12 + this.rnd() * 8;
          const home = this.bld.byId(t.target);
          if (home && buildingSafe(home) && r === 'arrived') isl.hidden = true;
        }
        isl.anim = 'idle';
        t.timer -= dt;
        // Sheltering at home: stay in until the jaguar has gone.
        if (t.timer <= 0 && isl.hidden && this.hooks.threat?.()) t.timer = 3 + this.rnd() * 3;
        if (t.timer <= 0) {
          isl.hidden = false;
          this.releaseTask(isl);
        }
        break;
      }
    }
    void w;
  }

  onWarrior: (isl: Islander) => void = () => {};

  // ---------------- Danger ----------------

  /**
   * A predator is near: villagers within range drop what they're doing and run for shelter (their
   * home, else the nearest finished building away from the threat); warriors go to meet it.
   */
  /**
   * Something terrible has happened at (x, z) (a bolt from the sky): everyone within `r` runs,
   * away from it, and stands a while catching their breath before going back to their lives.
   * Returns how many ran.
   */
  scatter(x: number, z: number, r: number, spare: (isl: Islander) => boolean = () => false): number {
    let n = 0;
    for (const isl of this.list) {
      if (isl.hidden || isl.sleeping || isl.npc || isl.flung || spare(isl)) continue;
      const d = Math.hypot(isl.x - x, isl.z - z);
      if (d > r) continue;
      // Straight away from it, a good few strides past the edge of the danger.
      const a = d > 0.05 ? Math.atan2(isl.z - z, isl.x - x) : this.rnd() * Math.PI * 2, go = r - d + 6 + this.rnd() * 4;
      this.cancelTask(isl);
      this.setTask(isl, 'flee', -1, isl.x + Math.cos(a) * go, isl.z + Math.sin(a) * go);
      n++;
    }
    return n;
  }

  alarm(x: number, z: number, r: number): Islander[] {
    const warriors: Islander[] = [];
    for (const isl of this.list) {
      if (isl.hidden || isl.sleeping) continue;
      const d = Math.hypot(isl.x - x, isl.z - z);
      if (d > r) continue;
      if (isl.warrior) {
        if (isl.task?.kind !== 'capture') {
          this.cancelTask(isl);
          this.setTask(isl, 'goto', -1, x + (isl.x - x) * 0.25, z + (isl.z - z) * 0.25);
        }
        warriors.push(isl);
        continue;
      }
      if (isl.task?.kind === 'flee') continue;
      // Already at (or on the way to) the Great Hall: stay there, now as sanctuary.
      if (isl.task?.kind === 'hall') {
        this.toShelter(isl.task);
        continue;
      }
      this.cancelTask(isl);
      if (this.shelter(isl, 30)) continue;
      const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
      let dest = home && buildingSafe(home) && Math.hypot(home.door.x - isl.x, home.door.z - isl.z) < 30 ? home : undefined;
      if (!dest) {
        // The nearest finished building that isn't toward the threat.
        let bd = Infinity;
        for (const b of this.bld.list) {
          if (!buildingSafe(b) || b.key === 'torch' || b.key === 'jetty' || b.key === 'tradedock') continue;
          const db = Math.hypot(b.door.x - isl.x, b.door.z - isl.z);
          const toward = (b.door.x - isl.x) * (x - isl.x) + (b.door.z - isl.z) * (z - isl.z) > 0 && db > d * 0.5;
          if (toward || db > 35) continue;
          if (db < bd) {
            bd = db;
            dest = b;
          }
        }
      }
      if (dest) this.setTask(isl, 'flee', dest === home ? dest.id : -1, dest.door.x, dest.door.z);
      else {
        const a = Math.atan2(isl.z - z, isl.x - x);
        this.setTask(isl, 'flee', -1, isl.x + Math.cos(a) * 10, isl.z + Math.sin(a) * 10);
      }
    }
    return warriors;
  }

  // ---------------- Great Hall ----------------

  private halls(): Building[] {
    return this.bld.list.filter((b) => b.key === 'greathall' && buildingSafe(b));
  }

  /** Places packed in to shelter beyond the seats and standing room (the hall's More benches). */
  hallCrowd(b: Building): number {
    if (!upgraded(b, 1)) return 0;
    return Math.min(HALL.crowd.length, Math.max(0, FX.greathall.seats[upgrades(b)] - HALL.seats.length - HALL.stands.length));
  }

  /** How far a hall's bell is heard: across the whole island from a bell tower. */
  private bellReach(): number {
    return this.halls().some((b) => upgraded(b, 2)) ? Infinity : GREAT_HALL.callRadius;
  }

  /** A free place in a hall: a seat (index < seats), or standing room when sheltering. */
  private freeSlot(b: Building, standing: boolean): number {
    const taken = new Set<number>();
    for (const o of this.list) if (o.task?.kind === 'hall' && o.task.target === b.id && o.task.slot !== undefined) taken.add(o.task.slot);
    const n = HALL.seats.length + (standing ? HALL.stands.length + this.hallCrowd(b) : 0);
    const free: number[] = [];
    for (let k = 0; k < n; k++) if (!taken.has(k)) free.push(k);
    if (!free.length) return -1;
    // Seats fill from the front rows back; otherwise any free spot.
    const seats = free.filter((k) => k < HALL.seats.length);
    const pool = seats.length ? seats : free;
    return pool[Math.floor(this.rnd() * Math.min(pool.length, 6))];
  }

  private slotPos(k: number): { x: number; z: number } {
    const s = k - HALL.seats.length;
    return s < 0 ? HALL.seats[k] : s < HALL.stands.length ? HALL.stands[s] : HALL.crowd[s - HALL.stands.length];
  }

  /** The nearest hall with room, within reach. */
  private nearestHall(isl: Islander, maxD: number, standing: boolean): { b: Building; slot: number; d: number } | null {
    let best: { b: Building; slot: number; d: number } | null = null;
    for (const b of this.halls()) {
      const d = Math.hypot(b.door.x - isl.x, b.door.z - isl.z);
      if (d > maxD || (best && d >= best.d)) continue;
      const slot = this.freeSlot(b, standing);
      if (slot >= 0) best = { b, slot, d };
    }
    return best;
  }

  /** Head for the Great Hall: to rest on a bench, or (shelter) for sanctuary. */
  private goToHall(isl: Islander, shelter: boolean, found?: { b: Building; slot: number }): boolean {
    const h = found ?? this.nearestHall(isl, shelter ? GREAT_HALL.callRadius : GREAT_HALL.restRadius, shelter);
    if (!h) return false;
    this.setTask(isl, 'hall', h.b.id, h.b.door.x, h.b.door.z);
    const t = isl.task!;
    t.slot = h.slot;
    t.phase = shelter ? 1 : 0;
    t.timer = shelter ? GREAT_HALL.shelterMin : GREAT_HALL.restSeconds[0] + this.rnd() * (GREAT_HALL.restSeconds[1] - GREAT_HALL.restSeconds[0]);
    return true;
  }

  /** A hall visit turns into sanctuary: stay put (at least a while) until the danger has passed. */
  private toShelter(t: Task): void {
    if (t.phase === 1) return;
    t.phase = 1;
    if ((t.stage ?? 0) <= 3) t.timer = Math.max(t.timer, GREAT_HALL.shelterMin);
    // Already on the way out: turn round and go back in.
    if (t.stage === 4 || t.stage === 5) {
      t.stage = 2;
      t.route = undefined;
    }
  }

  /**
   * Run for sanctuary: home or the Great Hall, whichever door is nearer (the hall only while it
   * has room). Returns false when neither is in reach.
   */
  private shelter(isl: Islander, homeRange: number): boolean {
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    const dHome = home && buildingSafe(home) ? Math.hypot(home.door.x - isl.x, home.door.z - isl.z) : Infinity;
    const hall = this.nearestHall(isl, homeRange === Infinity ? Infinity : GREAT_HALL.callRadius, true);
    if (hall && hall.d < dHome) return this.goToHall(isl, true, hall);
    if (home && dHome < homeRange) {
      this.setTask(isl, 'flee', home.id, home.door.x, home.door.z);
      return true;
    }
    return false;
  }

  /** Rain sends guards and distant workers indoors too; boats finish their safe return. */
  shelterFromStorm(): number {
    let n = 0;
    for (const isl of this.list) {
      if (isl.hidden || isl.sleeping || isl.safe || isl.task?.kind === 'heal' || isl.task?.kind === 'firefight') continue;
      const t = isl.task;
      if (t?.kind === 'hall') { this.toShelter(t); continue; }
      if (t?.kind === 'flee' || t?.kind === 'sleep' || (t?.kind === 'fish' && t.stage >= 2)) continue;
      if (this.shelter(isl, Infinity)) { n++; continue; }
      // Homeless villagers use a completed roof, rather than standing in the rain.
      const roof = this.bld.list.filter(b => buildingSafe(b) && ['hut', 'home', 'healer', 'greathall'].includes(b.key))
        .sort((a, b) => Math.hypot(a.door.x - isl.x, a.door.z - isl.z) - Math.hypot(b.door.x - isl.x, b.door.z - isl.z))[0];
      if (roof) { this.setTask(isl, 'flee', roof.id, roof.door.x, roof.door.z); n++; }
    }
    return n;
  }

  /**
   * The Great Hall's bell has rung: every villager within earshot drops what they are doing and
   * makes for sanctuary (home or the hall). Warriors go to meet the jaguar instead (a drill, rung
   * by the player, leaves them at their posts).
   */
  sanctuary(x: number, z: number, drill = false): number {
    let n = 0;
    const reach = this.bellReach();
    for (const isl of this.list) {
      if (isl.hidden || isl.sleeping) continue;
      if (isl.warrior) {
        if (!drill && isl.task?.kind !== 'capture' && Math.hypot(isl.x - x, isl.z - z) < 30) {
          this.cancelTask(isl);
          this.setTask(isl, 'goto', -1, x + (isl.x - x) * 0.25, z + (isl.z - z) * 0.25);
        }
        continue;
      }
      if (isl.task?.kind === 'flee') continue;
      if (isl.task?.kind === 'hall') {
        this.toShelter(isl.task);
        n++;
        continue;
      }
      // Out at sea, or carried off somewhere: leave them be.
      if (isl.task?.kind === 'fish' && (isl.task.stage ?? 0) >= 2) continue;
      if (!this.halls().some((b) => Math.hypot(b.door.x - isl.x, b.door.z - isl.z) < reach)) continue;
      this.cancelTask(isl);
      if (this.shelter(isl, reach)) n++;
    }
    return n;
  }

  /** Villagers now in (or heading to) the hall: resting and sheltering. */
  hallCount(b: Building): { resting: number; sheltering: number } {
    let resting = 0, sheltering = 0;
    for (const o of this.list) {
      if (o.task?.kind !== 'hall' || o.task.target !== b.id) continue;
      if (o.task.phase === 1) sheltering++;
      else resting++;
    }
    return { resting, sheltering };
  }

  /** The walk from the door up the stair to a place on the platform (local points). */
  private hallRoute(k: number): { x: number; z: number }[] {
    const p = this.slotPos(k);
    const top = HALL.edge - 0.2;
    const r = [{ x: 0, z: HALL.stairFoot + 0.1 }, { x: 0, z: top }];
    if (k < HALL.seats.length) {
      // Down the aisle, along behind the row, then into the seat.
      r.push({ x: 0, z: p.z + 0.14 }, { x: p.x, z: p.z + 0.14 }, { x: p.x, z: p.z });
    } else {
      if (Math.abs(p.x) > 2) r.push({ x: Math.sign(p.x) * 2.25, z: top });
      if (Math.abs(p.x) > 2.3) r.push({ x: Math.sign(p.x) * 2.25, z: p.z });
      // Packed in among the benches: down the aisle (short of the dais), then across.
      else if (Math.abs(p.x) <= 2 && p.z < top - 0.5) r.push({ x: 0, z: Math.max(p.z, -1.95) });
      r.push({ x: p.x, z: p.z });
    }
    return r;
  }

  /**
   * Great Hall visit: walk to the door, climb the stair to a seat (or standing place), stay there
   * (resting, or sheltering until the danger has gone), then walk back down and out.
   * Stages: 0-1 to the door, 2 climbing in, 3 in place, 4 walking out.
   */
  private runHall(isl: Islander, t: Task, dt: number): void {
    const b = this.bld.byId(t.target);
    if (!b || !buildingSafe(b)) return this.releaseTask(isl);
    const shelter = t.phase === 1;
    isl.tool = 'none';
    if (t.stage < 2) {
      const r = this.travel(isl, dt, t.x, t.z, { goalRadius: 0.6 }, shelter);
      if (r === 'failed') {
        // Can't reach the hall: sanctuary at home instead, or give up.
        this.releaseTask(isl);
        if (shelter) this.shelterHome(isl);
        return;
      }
      if (r !== 'arrived') return;
      // The path gave out short of the door (blocked): don't walk through walls to get in.
      if (Math.hypot(isl.x - t.x, isl.z - t.z) > 1.2) {
        this.releaseTask(isl);
        if (shelter) this.shelterHome(isl);
        return;
      }
      t.stage = 2;
    }
    if (t.stage === 2 || t.stage === 4) {
      if (!t.route) {
        const inRoute = this.hallRoute(t.slot ?? 0);
        t.route = t.stage === 2 ? inRoute : [...inRoute].reverse().slice(1).concat([{ x: 0, z: HALL.stairFoot + 0.55 }]);
        t.step = 0;
      }
      const wp = t.route[t.step ?? 0];
      const [wx, wz] = b.local(wp.x, wp.z);
      const dx = wx - isl.x, dz = wz - isl.z, d = Math.hypot(dx, dz);
      const speed = (shelter && t.stage === 2 ? ISLANDER.runSpeed * 0.8 : ISLANDER.walkSpeed) * (isl.child ? 0.8 : 1);
      const step = speed * dt;
      if (d <= step) {
        isl.x = wx;
        isl.z = wz;
        t.step = (t.step ?? 0) + 1;
      } else {
        isl.x += (dx / d) * step;
        isl.z += (dz / d) * step;
        this.faceTo(isl, dx, dz, dt);
      }
      isl.anim = shelter && t.stage === 2 ? 'run' : 'walk';
      isl.speed = speed;
      const [lx, lz] = b.toLocal(isl.x, isl.z);
      isl.floorY = b.y + HALL.floorY(lx, lz);
      isl.safe = shelter && HALL.floorY(lx, lz) >= HALL.h - 0.01;
      if ((t.step ?? 0) >= t.route.length) {
        t.route = undefined;
        if (t.stage === 2) t.stage = 3;
        else {
          isl.floorY = null;
          isl.safe = false;
          return this.releaseTask(isl);
        }
      }
      return;
    }
    // In place: seated facing the dais, or standing facing the middle of the hall.
    const k = t.slot ?? 0;
    const seated = k < HALL.seats.length;
    if (seated) {
      const [fx, fz] = b.local(0, -1);
      const [ox, oz] = b.local(0, 0);
      this.faceTo(isl, fx - ox, fz - oz, dt);
      isl.anim = 'sit';
    } else {
      this.faceTo(isl, b.x - isl.x, b.z - isl.z, dt);
      isl.anim = 'idle';
    }
    isl.floorY = b.y + HALL.h;
    isl.safe = shelter;
    if (!shelter) {
      isl.rest = Math.min(1, isl.rest + GREAT_HALL.restGain * dt);
      isl.happy = Math.min(1, isl.happy + GREAT_HALL.happyGain * dt);
    }
    t.timer -= dt;
    if (t.timer > 0) return;
    // Sheltering: stay until the jaguar has gone (then leave a few at a time).
    if (shelter && this.hooks.threat?.()) {
      t.timer = 2 + this.rnd() * 4;
      return;
    }
    t.stage = 4;
  }

  /** Sanctuary at home (when the hall can't be reached). */
  private shelterHome(isl: Islander): void {
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    if (home && buildingSafe(home)) this.setTask(isl, 'flee', home.id, home.door.x, home.door.z);
  }

  /** Taken off a hall visit part-way (new orders, the hall gone): step down to the door. */
  private leaveHall(isl: Islander, t: Task): void {
    isl.safe = false;
    if (isl.floorY === null) return;
    isl.floorY = null;
    const b = this.bld.byId(t.target);
    if (b) {
      const [x, z] = b.local(0, HALL.stairFoot + 0.55);
      isl.x = x;
      isl.z = z;
    }
  }

  /** Where to save a villager: someone in the hall (or in the Healing Centre) is saved at its door. */
  savePos(isl: Islander): { x: number; z: number } {
    const t = isl.task;
    if ((t?.kind === 'hall' || t?.kind === 'observe' || (t?.kind === 'heal' && t.phase === 1)) && (isl.floorY !== null || isl.hidden)) {
      const b = this.bld.byId(t.target);
      if (b) return { x: b.door.x, z: b.door.z };
    }
    return { x: isl.x, z: isl.z };
  }

  /** Evacuate occupants safely; unrelated workers and resource reservations stay intact. */
  evacuateBuilding(b: Building): void {
    for (const isl of this.list) {
      const t = isl.task;
      if (!t || t.target !== b.id || !['sleep','flee','hall','heal','family','farm','pray','observe','mason','firework','smoke','butcher','build','train','bonfire'].includes(t.kind)) continue;
      const inside = isl.hidden || isl.sleeping || isl.floorY !== null;
      this.releaseTask(isl); isl.hidden = false; isl.sleeping = false; isl.safe = false; isl.floorY = null;
      if (inside) { isl.x = b.door.x; isl.z = b.door.z; isl.y = this.world.groundY(isl.x, isl.z); }
      isl.think = .5 + (isl.id % 8) * .15;
    }
  }

  private tryFirefighting(isl: Islander): void {
    const t = isl.task;
    const shelter = t?.kind === 'flee' || (t?.kind === 'hall' && t.phase === 1);
    if (!this.hooks.fireJob || (t && !shelter) || isl.child || isl.warrior || isl.manualRole ||
        isl.sleeping || (isl.hidden && !shelter) || isl.carry || isl.condition !== 'well' ||
        isl.hunger < .45 || isl.rest < .35 || this.hooks.fireDanger?.()) return;
    const job = this.hooks.fireJob(isl);
    if (!job) return;
    this.releaseTask(isl); isl.hidden = false; isl.safe = false; isl.floorY = null;
    this.setTask(isl, 'firefight', job.fire.id, job.well.door.x, job.well.door.z);
    isl.task!.building = job.well.id; isl.task!.phase = 0;
  }

  private fightFire(isl: Islander, dt: number): void {
    const t = isl.task!, fire = this.bld.byId(t.target), well = this.bld.byId(t.building ?? -1);
    const phase = t.phase ?? 0;
    if (!fire || fire.ruined || fire.fire <= 0 || (phase < 2 && !buildingOperational(well))) return this.releaseTask(isl);
    isl.tool = 'none';
    if (phase === 0 || phase === 2) {
      const destination = phase === 0 ? well! : fire;
      isl.anim = phase === 2 ? 'carry' : 'walk';
      const result = this.travel(isl, dt, destination.door.x, destination.door.z,
        { goalRadius: .6, requireGoal: true, ...(phase === 0 ? { allowBuilding: well!.id } : {}) });
      if (phase === 2 && result === 'walking') isl.anim = 'carry';
      const closeEnough = result !== 'arrived' || (Math.hypot(isl.x - destination.door.x, isl.z - destination.door.z) <= 1 &&
        this.pf.segmentClear(isl.x, isl.z, destination.door.x, destination.door.z, phase === 0 ? { allowBuilding: well!.id } : {}));
      if (result === 'failed' || !closeEnough) {
        this.hooks.fireRouteFailed?.(isl, t.building!, fire.id);
        this.releaseTask(isl); isl.think = 2 + (isl.id % 8) * .2; return;
      }
      if (result !== 'arrived') return;
      t.phase = phase + 1; t.timer = phase === 0 ? 2 / wellRefill(well!) : 2; t.stage = 2;
    } else {
      this.faceTo(isl, (phase === 1 ? well! : fire).x - isl.x, (phase === 1 ? well! : fire).z - isl.z, dt);
      isl.anim = 'harvest'; isl.speed = 0; t.timer -= dt;
      if (t.timer > 0) return;
      if (phase === 1) {
        t.water = true; t.phase = 2; t.stage = 0;
        isl.path = null; isl.pathPending = false; this.routes.delete(isl);
      } else { this.hooks.pourWater?.(fire); this.releaseTask(isl); }
    }
  }

  // ---------------- Health ----------------

  private healers(): Building[] {
    return this.bld.list.filter((b) => b.key === 'healer' && buildingOperational(b));
  }

  private nearestHealer(isl: Islander): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.healers()) {
      const d = (b.door.x - isl.x) ** 2 + (b.door.z - isl.z) ** 2;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  /**
   * Falls sick, or is mauled: stops what they are doing (unless out at sea) and goes for care. A
   * mauling outranks sickness; the clock already running keeps going.
   */
  afflict(isl: Islander, c: Exclude<Condition, 'well'>): void {
    if (isl.condition === c || isl.condition === 'mauled') return;
    isl.conditionT = isl.condition === 'well' ? HEALTH.deathSeconds : Math.min(isl.conditionT, HEALTH.deathSeconds);
    isl.condition = c;
    const t = isl.task;
    // Out in a boat, already heading for care, or asleep (they wake up unwell): carry on for now.
    if (t && ((t.kind === 'fish' && t.stage >= 2) || t.kind === 'heal' || t.kind === 'sleep')) return;
    this.cancelTask(isl);
    isl.think = 0;
  }

  /** The free island has no Healing Centre to build, so there the unwell slowly recover in their own home. */
  mendsAtHome(isl: Islander): boolean {
    if (!this.bld.paywall?.('healer') || this.healers().length) return false;
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    return !!home && buildingSafe(home);
  }

  /** What happens next, for the notification: care at the Healing Centre, or a deadline. */
  private careNote(isl: Islander): string {
    if (this.healers().length) return 'They are going to the Healing Centre.';
    const within = `within ${Math.ceil(isl.conditionT / 60)} minutes`;
    if (this.mendsAtHome(isl)) return 'They will recover slowly at home, or at once under the Healing Rain miracle.';
    if (this.bld.paywall?.('healer')) return `With a home to rest in they will recover; or let the Healing Rain miracle fall on them ${within}.`;
    // Not a building the village can have yet: point to the cure it can.
    if (this.bld.constructionRequirement?.('healer')) return `Let the Healing Rain miracle fall on them ${within} to cure them.`;
    return `Build a Healing Centre to cure them ${within}.`;
  }

  /**
   * Now and then someone falls sick (only once the village is large), and the sick pass it to the
   * people they share a home with, less so when a herbalist is making remedies.
   */
  private sicken(): void {
    if (this.list.length < HEALTH.minPopulation) return;
    const p = (HEALTH.sickChancePerDay * HEALTH.checkSeconds) / TIME.dayLength;
    const herbs = this.bld.list.some((b) => b.key === 'herbalist' && buildingOperational(b) && !b.upgrading);
    const spread = (HEALTH.spreadChancePerDay * HEALTH.checkSeconds / TIME.dayLength) * (herbs ? HEALTH.herbalistSpread * loreSpread(this.bld.list) : 1);
    for (const isl of this.list) {
      if (isl.condition !== 'well' || isl.hidden) continue;
      let from: Islander | undefined;
      if (isl.home >= 0) for (const o of this.list) {
        if (o !== isl && o.home === isl.home && o.condition === 'sick' && this.rnd() < spread) { from = o; break; }
      }
      if (!from && this.rnd() >= p) continue;
      this.afflict(isl, 'sick');
      const how = from ? `caught ${from.name}'s sickness at home` : 'fallen sick';
      this.hooks.notify?.(`${isl.name} has ${how}. ${this.careNote(isl)}`, () => (isl.hidden ? null : { x: isl.x, z: isl.z }), 'warn');
    }
  }

  /**
   * Sick or mauled: the clock runs down (it stands still in god mode), with a warning near the end,
   * then death. Returns true if they died.
   */
  private ail(isl: Islander, dt: number): boolean {
    if (this.eco.godMode) return false;
    const before = isl.conditionT;
    if (this.mendsAtHome(isl) && isl.task?.kind === 'heal' && isl.task.phase === 0 && isl.task.stage === 3 && isl.hidden &&
        HEALTH.deathSeconds - before >= HEALTH.homeMendSeconds) {
      this.heal(isl);
      this.hooks.notify?.(`${isl.name} is well again after resting at home.`, () => (isl.hidden ? null : { x: isl.x, z: isl.z }), 'info');
      return false;
    }
    const t = isl.task, care = t?.kind === 'heal' && t.phase === 1 && t.stage >= 2 ? this.bld.byId(t.target) : undefined;
    isl.conditionT = Math.max(0, before - dt / lastLonger(this.bld.list, care));
    const at = () => (isl.hidden ? null : { x: isl.x, z: isl.z });
    if (before > HEALTH.warnSeconds && isl.conditionT <= HEALTH.warnSeconds) {
      const left = `${isl.name} will die in ${Math.round(HEALTH.warnSeconds / 60)} minutes`;
      this.hooks.notify?.(this.healers().length ? `${left} unless cured at the Healing Centre!`
        : this.bld.paywall?.('healer') ? `${left} without a home to rest in, or the Healing Rain miracle!`
        : `${left}: build a Healing Centre to cure them!`, at, 'warn');
    }
    if (isl.conditionT > 0) return false;
    // Out at sea: they hold on until the boat is back.
    if (isl.task?.kind === 'fish' && isl.task.stage >= 2) return false;
    this.hooks.notify?.(`${isl.name} has died of ${isl.condition === 'sick' ? 'their sickness' : 'their wounds'}.`, isl.hidden ? undefined : { x: isl.x, z: isl.z }, 'warn');
    this.remove(isl);
    return true;
  }

  /** Food it takes to cure an islander (free in god mode). */
  cureCost(isl: Islander): number {
    return isl.condition === 'well' || this.eco.godMode ? 0 : HEALTH.cureFood[isl.condition];
  }

  canCure(isl: Islander): boolean {
    return isl.condition !== 'well' && (this.eco.godMode || this.eco.food >= this.cureCost(isl));
  }

  /** Cure an islander, paying in food: they get up and go back to work. */
  cure(isl: Islander): boolean {
    if (!this.canCure(isl)) return false;
    this.takeFood(this.cureCost(isl));
    this.heal(isl);
    return true;
  }

  /** Back on their feet: well again, and back to work (a cure, or a miracle). */
  heal(isl: Islander): void {
    isl.condition = 'well';
    isl.conditionT = 0;
    isl.injured = 0;
    isl.happy = Math.min(1, isl.happy + 0.1);
    const t = isl.task;
    const b = t?.kind === 'heal' && t.phase === 1 ? this.bld.byId(t.target) : undefined;
    if (t && b && t.stage === 3) this.leaveCare(isl, t, b);
    else if (t?.kind === 'heal' && t.stage !== 2 && t.stage !== 4) this.releaseTask(isl);
    isl.think = 0;
  }

  /** Can medicine or spices cure them (one bundle or pouch)? */
  canCureWith(isl: Islander, good: 'medicine' | 'spices'): boolean {
    return isl.condition !== 'well' && this.eco.goods[good] >= 1;
  }

  /** Cure an islander with medicine or spices instead of food. */
  cureWith(isl: Islander, good: 'medicine' | 'spices'): boolean {
    if (!this.canCureWith(isl, good)) return false;
    this.eco.goods[good] -= 1;
    this.heal(isl);
    return true;
  }

  /** Take food from the stores, a unit at a time from whichever kind there is most of. */
  private takeFood(n: number): void {
    if (this.eco.godMode) return;
    const res = this.eco.res;
    for (let left = n; left > 1e-6; ) {
      const k = FOOD_KEYS.reduce((a, b) => (res[b] > res[a] ? b : a));
      const take = Math.min(left, 1, res[k]);
      if (take <= 0) break;
      res[k] -= take;
      left -= take;
    }
  }

  /** Patients in (or on their way to) a Healing Centre. */
  patients(b: Building): Islander[] {
    return this.list.filter((o) => o.task?.kind === 'heal' && o.task.phase === 1 && o.task.target === b.id && o.condition !== 'well');
  }

  /** A free bed in a Healing Centre, or -1 (then they are cared for indoors). */
  private freeBed(b: Building): number {
    const taken = new Set<number>();
    for (const o of this.list) if (o.task?.kind === 'heal' && o.task.phase === 1 && o.task.target === b.id && (o.task.slot ?? -1) >= 0) taken.add(o.task.slot!);
    for (let k = 0; k < healerBeds(b); k++) if (!taken.has(k)) return k;
    return -1;
  }

  /** Off for care: to the nearest Healing Centre (a bed there if one is free), else home to rest. */
  private goHeal(isl: Islander): void {
    const b = this.nearestHealer(isl);
    if (!b) return this.restHome(isl);
    this.setTask(isl, 'heal', b.id, b.door.x, b.door.z);
    const t = isl.task!;
    t.phase = 1;
    t.slot = this.freeBed(b);
    t.timer = 5;
  }

  /** No Healing Centre (or no way there): rest at home, or by the fire, looking again now and then. */
  private restHome(isl: Islander): void {
    const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
    const fire = this.bld.of('campfire')[0];
    if (home && buildingSafe(home)) this.setTask(isl, 'heal', home.id, home.door.x, home.door.z);
    else if (fire) {
      const a = this.rnd() * Math.PI * 2;
      this.setTask(isl, 'heal', -1, fire.x + Math.cos(a) * 2.2, fire.z + Math.sin(a) * 2.2);
    } else this.setTask(isl, 'heal', -1, isl.x, isl.z);
    isl.task!.phase = 0;
    isl.task!.timer = 20;
  }

  /** The walk from the foot of the Healing Centre's steps to the side of bed k (or, k < 0, into the hall). */
  private healRoute(k: number): { x: number; z: number }[] {
    const r = [{ x: 0, z: HEAL.stairFoot + 0.3 }, { x: 0, z: HEAL.front - 0.1 }];
    if (k < 0) r.push({ x: 0, z: HEAL.hallFront + 0.1 });
    else {
      const sx = HEAL.bedSide(k), mid = HEAL.beds[k].z0 + HEAL.bedLen / 2;
      r.push({ x: 0, z: 0.6 }, { x: sx, z: 0.6 }, { x: sx, z: mid });
    }
    return r;
  }

  /**
   * Care: walk to the Healing Centre, up the steps to a bed (or in to the hall when the beds are
   * full) and stay there until cured, then walk back out. With no Healing Centre, rest at home.
   * Stages: 0-1 to the door, 2 walking in, 3 in care, 4 walking out (cured).
   */
  private runHeal(isl: Islander, t: Task, dt: number): void {
    const b = t.target >= 0 ? this.bld.byId(t.target) : undefined;
    if (t.target >= 0 && (!b || !buildingSafe(b))) return this.releaseTask(isl);
    isl.tool = 'none';
    const centre = t.phase === 1 ? b : undefined;
    if (t.stage < 2) {
      if (isl.condition === 'well') return this.releaseTask(isl);
      const r = this.travel(isl, dt, t.x, t.z, centre ? { goalRadius: 0.6 } : b ? { allowBuilding: b.id, goalRadius: 1 } : { goalRadius: 1 });
      if (r === 'walking') return;
      if (centre) {
        // Can't get there (or the path gave out short of the door): rest at home instead.
        if (r === 'failed' || Math.hypot(isl.x - t.x, isl.z - t.z) > 1.2) {
          this.releaseTask(isl);
          return this.restHome(isl);
        }
        t.stage = 2;
      } else {
        // Indoors at home, or lying down where they are.
        t.stage = 3;
        isl.sleeping = true;
        if (b && r === 'arrived') isl.hidden = true;
      }
    }
    if (!centre) {
      isl.anim = 'sleep';
      if (isl.condition === 'well') return this.releaseTask(isl);
      t.timer -= dt;
      if (t.timer <= 0) {
        t.timer = 20;
        // A Healing Centre has been finished: go there.
        if (this.healers().length) {
          this.releaseTask(isl);
          isl.think = 0;
        }
      }
      return;
    }
    if (t.stage === 2 || t.stage === 4) {
      if (!t.route) {
        const inRoute = this.healRoute(t.slot ?? -1);
        t.route = t.stage === 2 ? inRoute : [...inRoute].reverse().slice(1).concat([{ x: 0, z: centre.def.size[1] / 2 + 0.55 }]);
        t.step = 0;
      }
      const wp = t.route[t.step ?? 0];
      const [wx, wz] = centre.local(wp.x, wp.z);
      const dx = wx - isl.x, dz = wz - isl.z, d = Math.hypot(dx, dz);
      const speed = ISLANDER.walkSpeed * (isl.child ? 0.8 : 1) * (isl.condition === 'well' ? 1 : HEALTH.sickSpeed);
      const step = speed * dt;
      if (d <= step) {
        isl.x = wx;
        isl.z = wz;
        t.step = (t.step ?? 0) + 1;
      } else {
        isl.x += (dx / d) * step;
        isl.z += (dz / d) * step;
        this.faceTo(isl, dx, dz, dt);
      }
      isl.anim = 'walk';
      isl.speed = speed;
      const [lx, lz] = centre.toLocal(isl.x, isl.z);
      isl.floorY = centre.y + HEAL.floorY(lx, lz);
      if ((t.step ?? 0) >= t.route.length) {
        t.route = undefined;
        if (t.stage === 2) t.stage = 3;
        else {
          isl.floorY = null;
          return this.releaseTask(isl);
        }
      }
      return;
    }
    // In care: lying on a bed, or looked after indoors (moving to a bed when one comes free).
    if (isl.condition === 'well') return this.leaveCare(isl, t, centre);
    isl.sleeping = true;
    isl.safe = true;
    isl.anim = 'sleep';
    isl.speed = 0;
    isl.path = null;
    isl.pathPending = false;
    if (buildingOperational(centre) && this.eco.goods.medicine >= 1) {
      t.care = (t.care ?? 0) + dt;
      const duration = isl.condition === 'mauled' ? HERBALIST.mauledSeconds : HERBALIST.sickSeconds;
      if (t.care >= duration) {
        this.eco.goods.medicine -= 1;
        this.heal(isl);
        return;
      }
    }
    const k = t.slot ?? -1;
    if (k >= 0) {
      const bed = HEAL.beds[k];
      [isl.x, isl.z] = centre.local(bed.x, bed.z0 + 0.16);
      isl.heading = (centre.rot * Math.PI) / 2;
      isl.floorY = centre.y + HEAL.h + HEAL.bedTop - 0.01;
      isl.hidden = false;
      return;
    }
    isl.hidden = true;
    t.timer -= dt;
    if (t.timer <= 0) {
      t.timer = 5;
      t.slot = this.freeBed(centre);
    }
  }

  /** Cured in the Healing Centre: up from bed (or out of the hall) and walk back out. */
  private leaveCare(isl: Islander, t: Task, b: Building): void {
    const route = this.healRoute(t.slot ?? -1);
    const last = route[route.length - 1];
    [isl.x, isl.z] = b.local(last.x, last.z);
    isl.floorY = b.y + HEAL.h;
    isl.hidden = false;
    isl.sleeping = false;
    isl.safe = false;
    t.stage = 4;
    t.route = undefined;
  }

  /** Care over or interrupted: up and out (someone inside steps out of the door). */
  private leaveHeal(isl: Islander, t: Task): void {
    const inside = isl.floorY !== null || isl.hidden;
    isl.sleeping = false;
    isl.hidden = false;
    isl.safe = false;
    isl.floorY = null;
    const b = t.target >= 0 ? this.bld.byId(t.target) : undefined;
    if (inside && b) {
      isl.x = b.door.x;
      isl.z = b.door.z;
    }
  }

  /** Caught by a jaguar (or an alligator): mauled (limping, badly hurt, needing care), or killed. */
  maul(isl: Islander, killed: boolean, by = 'a jaguar'): void {
    if (killed) {
      this.hooks.notify?.(`${isl.name} was killed by ${by}.`, { x: isl.x, z: isl.z });
      this.remove(isl);
      return;
    }
    isl.injured = 180;
    isl.happy = Math.max(0, isl.happy - 0.3);
    isl.rest = Math.max(0, isl.rest - 0.3);
    this.alarm(isl.x, isl.z, 1);
    this.afflict(isl, 'mauled');
    this.hooks.notify?.(`${isl.name} was ${by === 'a jaguar' ? 'mauled' : 'bitten'} by ${by} and is badly hurt. ${this.careNote(isl)}`, () => (isl.hidden ? null : { x: isl.x, z: isl.z }));
  }

  /** Remove an islander from the village for good. */
  /** Marry two islanders (a man and a woman): they will share a home and may have children. */
  marry(a: Islander, b: Islander): void {
    if (a.gender === b.gender || a.child || b.child) return;
    a.spouse = b.id;
    b.spouse = a.id;
  }

  /**
   * Saves from before weddings: each man and woman already sharing a house are taken to be married,
   * so the families that were growing keep growing.
   */
  marryHousemates(): void {
    for (const b of this.bld.list) {
      if (b.key !== 'hut' && b.key !== 'home') continue;
      // (By each islander's home: a loaded house's resident list is rebuilt later.)
      const adults = this.list.filter((i) => i.home === b.id && !i.child && i.spouse === undefined);
      const men = adults.filter((i) => i.gender === 'm'), women = adults.filter((i) => i.gender === 'f');
      for (let k = 0; k < Math.min(men.length, women.length); k++) this.marry(men[k], women[k]);
    }
  }

  remove(isl: Islander): void {
    this.releaseTask(isl);
    for (const b of this.bld.list) {
      b.residents = b.residents.filter((id) => id !== isl.id);
      b.workers.delete(isl.id);
      b.builders.delete(isl.id);
    }
    this.list = this.list.filter((i) => i !== isl);
    for (const o of this.list) if (o.spouse === isl.id) o.spouse = undefined;
    this.onRemoved(isl);
  }

  onRemoved: (isl: Islander) => void = () => {};

  /**
   * The player calls for help on a building site: the nearest free adults drop what they're
   * doing and come to build it (back to their usual work once it's finished).
   */
  callHelpers(b: Building): Islander[] {
    const r2 = COMFORTS.helpersRadius * COMFORTS.helpersRadius;
    const cand = this.list
      .filter((i) => !i.child && i.role !== 'warrior' && !i.hidden && i.condition === 'well' && !(i.role === 'builder' && i.workplace === b.id))
      .map((i) => ({ i, d: (i.x - b.x) ** 2 + (i.z - b.z) ** 2 }))
      .filter((c) => c.d < r2)
      .sort((a, c) => a.d - c.d)
      .slice(0, COMFORTS.helpersMax)
      .map((c) => c.i);
    for (const i of cand) {
      if (i.task?.kind === 'fish' && i.task.stage >= 3) continue; // out in a boat
      this.releaseTask(i);
      i.role = 'builder';
      i.workplace = b.id;
      // Manual until the site is done; then assignJobs returns them to automatic work.
      i.manualRole = true;
      i.think = 0;
    }
    return cand;
  }

  /** Send an islander walking to a point (new settlers heading to the village). */
  walkTo(isl: Islander, x: number, z: number): void {
    this.releaseTask(isl);
    this.setTask(isl, 'goto', -1, x, z);
  }

  /** Called by the boat system when a fishing trip ends at the jetty. */
  disembark(isl: Islander, fish: number, x: number, z: number): void {
    isl.hidden = false;
    isl.x = x;
    isl.z = z;
    this.releaseTask(isl);
    // The jetty receives the catch. A second carry task would credit it twice.
    if (fish > 0) {
      this.eco.add('fish', fish);
      this.hooks.sfx?.('drop', x, z);
    }
  }

  // ---------------- Update ----------------

  /** Limit a storm/order burst by elapsed CPU time as well as request count. */
  private processPaths(): void {
    const start = performance.now();
    let done = 0;
    this.queue = this.queue.filter(q => q.isl.pathPending && q.isl.task === q.task);
    this.queue.sort((a,b) => (b.priority ?? 0) - (a.priority ?? 0));
    for (let i = 0; i < this.queue.length && done < ISLANDER.pathRequestsPerFrame;) {
      const q = this.queue[i];
      if ((q.readyAt ?? 0) > this.clock) { i++; continue; }
      this.queue.splice(i,1);
      // A changed/cancelled job must never inherit its previous destination's route.
      if (!q.isl.pathPending || q.isl.task !== q.task) continue;
      const worker = this.pathWorker;
      if (worker?.ok && worker.busy < 24 && !this.pf.isDirect(q.isl.x, q.isl.z, q.x, q.z, q.opts)) {
        // A real search: done in the background, answered in a frame or two.
        this.inflight.set(q.isl, q);
        worker.find(q.isl.x, q.isl.z, q.x, q.z, q.opts, (path) => {
          if (this.inflight.get(q.isl) !== q) return;
          this.inflight.delete(q.isl);
          if (!worker.ok) { this.queue.push(q); return; }
          if (!q.isl.pathPending || q.isl.task !== q.task) return;
          this.applyRoute(q, path);
        });
        done++;
        continue;
      }
      this.applyRoute(q, this.pf.find(q.isl.x, q.isl.z, q.x, q.z, q.opts));
      done++;
      // Complete at least one request so long searches cannot starve the queue.
      if (performance.now() - start >= ISLANDER.pathBudgetMs) break;
    }
  }

  /** A route found (here or in the background): the islander sets off along it. */
  private applyRoute(q: PathReq, path: { x: number; z: number }[] | null): void {
    q.isl.path = path;
    q.isl.pathIdx = 0;
    q.isl.pathPending = false;
    const previous = this.routes.get(q.isl);
    const remaining = path?.map(() => 0);
    if (remaining && path) for (let k = remaining.length - 2; k >= 0; k--) {
      const a = path[k], b = path[k+1];
      remaining[k] = remaining[k+1] + Math.hypot(b.x-a.x,b.z-a.z);
    }
    this.routes.set(q.isl, { ...q, remaining, progress: previous?.progress, path, version: this.world.version,
      navigationVersion: this.world.navigationVersion, requestedAt: this.clock,
      checkAt: this.clock + .5 + (q.isl.id % 8) * .03 });
    this.pathStats.completed++;
  }

  update(dt: number): void {
    this.observing = 0;
    this.pathWorker?.sync(this.clock);
    if (dt <= 0) return;
    this.clock += dt;
    this.processPaths();
    this.jobTimer -= dt;
    if (this.jobTimer <= 0) {
      this.jobTimer = 2.5;
      this.assignJobs();
    }
    this.houseTimer -= dt;
    if (this.houseTimer <= 0) {
      this.houseTimer = 3;
      this.assignHousing();
    }
    if (this.time.day !== this.lastDay) {
      if (this.lastDay >= 0) this.dawn();
      this.lastDay = this.time.day;
    }
    this.healthTimer -= dt;
    if (this.healthTimer <= 0) {
      this.healthTimer = HEALTH.checkSeconds;
      this.sicken();
    }

    this.moodBoost *= Math.exp(-dt / 360);
    let happy = 0;
    const content: Islander[] = [];
    // Seed all neighbours before anyone moves, including those later in the update order.
    this.avoidanceGrid.clear();
    for (const person of this.list) if (!person.hidden) this.avoidanceGrid.insert(person);
    this.grid.clear();
    for (const isl of this.list) {
      isl.animT += dt;
      isl.age += dt;
      if (isl.injured > 0) isl.injured = Math.max(0, isl.injured - dt);
      if (isl.grief && (isl.grief.left -= dt) <= 0) isl.grief = undefined;
      // In the god's hand, flying, swimming back or dazed: GodHand moves them, not the colony.
      if (isl.flung) { isl.anim = isl.flung.mode === 'dazed' || isl.flung.mode === 'dead' ? 'idle' : 'run'; continue; }
      if (isl.condition !== 'well' && this.ail(isl, dt)) continue;
      isl.hunger = Math.max(0, isl.hunger - ISLANDER.hungerDrain * dt * (isl.child ? 0.6 : 1));
      if (!isl.sleeping) isl.rest = Math.max(0, isl.rest - ISLANDER.restDrain * dt);
      if (this.eco.godMode) {
        isl.hunger = 1;
        isl.rest = 1;
        // Anyone already in bed gets straight back up to work.
        if (isl.task?.kind === 'sleep') {
          this.releaseTask(isl);
          isl.sleeping = false;
          isl.hidden = false;
        }
      }
      if (isl.happy > ISLANDER.happyThreshold) { happy++; content.push(isl); }
      this.tryFirefighting(isl);
      if (!isl.task) {
        isl.think -= dt;
        this.idle(isl, dt);
        if (isl.think <= 0) {
          isl.think = ISLANDER.aiThinkInterval * (0.7 + this.rnd() * 0.6);
          this.think(isl);
        }
      } else {
        // Unassigned workers look after their needs; explicit orders retain priority.
        const wantsCare = !this.eco.godMode && needsSelfCare(isl, this.time.isNight, this.eco.food);
        const canEat = !wantsCare || isl.hunger >= ISLANDER.eatThreshold || this.eco.food < 1 ||
          !!this.bld.nearestStore(isl.x, isl.z, true);
        const fireCare = isl.task.kind === 'firefight' && (isl.hunger < ISLANDER.eatThreshold || isl.rest < ISLANDER.sleepThreshold || this.hooks.fireDanger?.());
        if (fireCare || (wantsCare && needsSelfCare(isl, this.time.isNight, this.eco.food, canEat))) {
          this.releaseTask(isl);
          this.think(isl);
        } else this.runTask(isl, dt);
      }
      if (!isl.hidden) {
        isl.y = isl.floorY ?? (((isl.task?.kind === 'capture' && isl.task.phase === 1) || (isl.task?.kind === 'butcher' && (isl.task.phase ?? 0) >= 2)) && isl.carry?.kind !== 'chicken'
          ? escortSurfaceY(this.world, isl.x, isl.z, 0.48) : this.world.groundY(isl.x, isl.z));
        this.grid.insert(isl);
      }
    }
    this.separate(dt);
    // Contented islanders' belief gathers in the bubble over their home (more in a better home), or
    // over the Tribal Fire for anyone without one.
    const fire = this.bld.list.find((b) => b.key === 'campfire');
    const each = ISLANDER.beliefPerHappyPerSecond * this.sacredFactor() * (this.bld.decreeFactor?.('gods') ?? 1) * this.devotion.belief * dt;
    for (const isl of content) {
      const home = isl.home >= 0 ? this.bld.byId(isl.home) : undefined;
      this.gatherBelief(home ?? fire, each * (home ? homeMult(home) : 1));
    }
    // The Tribal Fire's eternal flame.
    if (anyUpgraded(this.bld.list, 'campfire', 3)) this.gatherBelief(fire, (FX.campfire.beliefPerMinute / 60) * dt);
    void JETTY;
  }

  /**
   * People don't walk through each other: anyone on the move (or standing idle) who overlaps a
   * neighbour is eased apart a little each frame, so crowds part smoothly. Someone seated, lying
   * down or busy at a fixed spot holds their place and the walker steps round them. Nudges only
   * ever land on open ground (never into water or a building they aren't already in).
   */
  /** The temples' Belief multiplier, worked out at most once a second (see sacredFactor). */
  private sacred = { at: -Infinity, f: 1 };

  /** How much the village's temples multiply its Belief: the best working temple's tier, and a Great Temple on top. */
  /** Belief earned at a building: into its bubble, to be collected (or straight in, if it has none). */
  private gatherBelief(b: Building | null | undefined, amount: number): void {
    if (this.bld.bubbles) this.bld.bubbles.gather(b, amount);
    else this.eco.add('belief', amount);
  }

  sacredFactor(): number {
    const now = this.time.elapsed;
    if (now - this.sacred.at < 1 && now >= this.sacred.at) return this.sacred.f;
    let f = TEMPLE.beliefFactor[0], great = 0;
    for (const b of this.bld.list) {
      if (!b.complete || !buildingOperational(b)) continue;
      if (b.key === 'temple') f = Math.max(f, TEMPLE.beliefFactor[Math.min(3, b.tier)]);
      else if (b.key === 'greattemple') great = TEMPLE.greatBelief;
    }
    this.sacred = { at: now, f: f + great };
    return f + great;
  }

  private separate(dt: number): void {
    const W = this.world;
    const free = (i: Islander) => i.anim === 'walk' || i.anim === 'run' || i.anim === 'carry' ||
      (i.anim === 'idle' && (!i.task || (!i.pathPending && !!i.path && i.pathIdx < i.path.length)));
    const size = (i: Islander) => ISLANDER.personalSpace * (i.child ? 0.75 : 1) * 0.5;
    const k = Math.min(1, dt * 8);
    for (const a of this.list) {
      if (a.hidden || a.sleeping || a.slipping || !free(a)) continue;
      const ra = size(a);
      let px = 0, pz = 0;
      this.grid.query(a.x, a.z, ISLANDER.personalSpace, (b, d2) => {
        if (b === a || b.hidden) return;
        const min = ra + size(b);
        if (d2 >= min * min) return;
        const d = Math.sqrt(d2);
        let dx = a.x - b.x, dz = a.z - b.z, len = d;
        // Standing exactly on top of each other: each steps off in their own direction.
        if (d < 1e-4) {
          const ang = a.id * 2.39996;
          dx = Math.cos(ang);
          dz = Math.sin(ang);
          len = 1;
        }
        // Two walkers each take half; a walker gives way fully to someone who is busy or seated.
        const share = free(b) && !b.sleeping ? 0.5 : 1;
        const over = (min - d) * share;
        px += (dx / len) * over;
        pz += (dz / len) * over;
      });
      if (px === 0 && pz === 0) continue;
      const nx = a.x + px * k, nz = a.z + pz * k;
      const from = W.cellIndexAt(a.x, a.z), to = W.cellIndexAt(nx, nz);
      if (to < 0 || (!W.isLandCell(to) && !W.bridge[to]) || W.blocked(to)) continue;
      if (to !== from && W.occ[to] && W.occ[to] !== (from >= 0 ? W.occ[from] : 0) && !W.passable(W.occ[to] - 1)) continue;
      a.x = nx;
      a.z = nz;
    }
  }

  /** Screen-space pick (closest islander to the pointer within a radius in pixels). */
  pick(camera: THREE.Camera, sx: number, sy: number, rect: DOMRect, radius = 22): Islander | null {
    const v = new THREE.Vector3();
    let best: Islander | null = null, bd = radius * radius;
    for (const isl of this.list) {
      if (isl.hidden) continue;
      v.set(isl.x, isl.y + (isl.child ? 0.2 : 0.3), isl.z).project(camera);
      if (v.z > 1) continue;
      const px = (v.x * 0.5 + 0.5) * rect.width + rect.left, py = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = (px - sx) ** 2 + (py - sy) ** 2;
      if (d < bd) {
        bd = d;
        best = isl;
      }
    }
    return best;
  }

  /** Current activity text for the info panel. */
  activity(isl: Islander): string {
    const t = isl.task;
    if (t?.kind === 'heal') {
      if (t.phase !== 1) return t.stage < 2 ? 'Going home to rest' : isl.hidden ? 'Resting at home' : 'Resting by the fire';
      if (t.stage < 2) return 'Going to the Healing Centre';
      if (t.stage === 4) return 'Leaving the Healing Centre';
      if (t.stage === 2) return 'Going in to the Healing Centre';
      return isl.hidden ? 'Being cared for in the Healing Centre' : 'Lying in bed at the Healing Centre';
    }
    if (isl.sleeping) return 'Sleeping';
    if (!t) return 'Thinking';
    const b = t.target >= 0 ? this.bld.byId(t.target) : undefined;
    switch (t.kind) {
      case 'chop': return t.stage < 2 ? 'Walking to a tree' : 'Chopping wood';
      case 'mine': return t.stage < 2 ? 'Walking to a rock' : 'Cutting stone';
      case 'gather': return t.stage < 2 ? 'Looking for fruit' : 'Picking fruit';
      case 'deliver': return `Carrying ${isl.carry?.n ?? 0} ${isl.carry?.res ?? ''} to the ${b?.label ?? 'store'}`;
      case 'firefight': return (t.water ? 'Carrying water to the fire' : 'Fetching firefighting water from the well');
      case 'build': return `Building the ${b?.label ?? 'site'}`;
      case 'farm': return b && (b.growth >= 1 || b.stock > 0) ? `Harvesting ${(FARM_TYPES[b.key]?.label ?? 'crops').toLowerCase()}` : b?.key === 'chinampa' ? 'Tending the chinampa beds' : 'Tending the fields';
      case 'market': return 'Collecting surplus goods for the Market Square';
      case 'mason': return 'Carving stone at the Stonemason’s Workshop';
      case 'firework': return 'Packing gunpowder into fireworks';
      case 'smoke': return 'Smoking fish and meat';
      case 'pray': return 'Praying at the temple';
      case 'observe': return t.phase === 1 ? 'Watching the night sky from the Observatory' : 'Keeping the count of days at the Observatory';
      case 'eat': return 'Eating';
      case 'family': return 'Gathering with family near home';
      case 'bonfire': return 'Gathering and dancing around the village fire';
      case 'flee': return isl.hidden ? 'Sheltering indoors' : 'Running for shelter';
      case 'hall':
        if (isl.task!.phase === 1) return isl.task!.stage === 3 ? 'Sheltering in the Great Hall' : 'Running to the Great Hall for shelter';
        return isl.task!.stage === 3 ? 'Resting in the Great Hall' : isl.task!.stage === 4 ? 'Leaving the Great Hall' : 'Going to rest in the Great Hall';
      case 'sleep': return 'Going to bed';
      case 'wander': return 'Strolling';
      case 'spearfish': return (t.stage ?? 0) < 2 ? 'Heading to the shore to fish' : 'Spear fishing';
      case 'patrol': return 'Patrolling';
      case 'butcher': return (t.phase??0)<2?'Collecting a penned animal':t.phase===2?'Taking an animal to the slaughterhouse':'Preparing meat at the slaughterhouse';
      case 'fish': return t.stage >= 3 ? 'Out fishing' : 'Heading to the jetty';
      case 'capture': return (t.phase ?? 0) === 0 ? 'Hunting an animal' : isl.carry?.kind === 'chicken' ? 'Carrying a chicken to the pen' : 'Leading an animal to the pen';
      case 'train': return t.stage >= 2 ? 'Training at the War Room' : 'Going to train';
      case 'follow': return 'Following a parent';
      default: return 'Busy';
    }
  }
}
