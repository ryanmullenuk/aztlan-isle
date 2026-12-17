import { buildingOperational } from '../buildings/BuildingCondition';
import * as THREE from 'three';
import { BOATS, JETTY, PEARLS, BOAT_WORKSHOP } from '../config';
import { Building, BuildingSystem } from '../buildings/Buildings';
import { catchFactor, jettyBoats } from '../buildings/foodUpgrades';
import { Colony } from '../ai/Colony';
import { Economy } from '../economy/Economy';
import { GeoBuilder, M, P, doubleSide, lumpy } from '../render/GeoBuilder';
import { patchStylised } from '../render/materials';
import { Vegetation } from '../vegetation/Vegetation';
import { SEA_SURFACE, Water } from '../water/Water';
import { WakeTrails } from './Wake';
import { Particles } from '../render/Particles';
export { Particles };
import { World } from '../world/World';
import { Islander } from './Islander';
import { FishingNet, netGear, LAND_SECONDS, UNLOAD_SECONDS } from './FishingNet';
import { CanoePassenger } from './CanoePassenger';
import { School, Wildlife } from './Wildlife';
import { hullShadow } from '../render/SoftShadows';
import { warmWith } from '../render/WarmUp';
import { giveWay, Hull, hullGap, pickSchool, stationOffset } from './fleet';

/** Eased swell pose of a hull (so it settles gently rather than twitching). */
export interface Ride {
  y: number;
  pitch: number;
  roll: number;
  init: boolean;
}

/** What the shared sailing, mooring, swell and wake helpers need of any boat. */
export interface Vessel {
  x: number;
  z: number;
  heading: number;
  speed: number;
  ride: Ride;
  /** Distance sailed since the last wake puff. */
  wakeAcc: number;
  /** Seconds spent barely moving while under way (a new pier or bridge in the way: find another route). */
  stuck?: number;
}

export const newRide = (): Ride => ({ y: SEA_SURFACE, pitch: 0, roll: 0, init: false });

const holdCapacity = (sail: boolean) => Math.floor(JETTY.catchPerTrip * (sail ? 1.5 : 1));

/** The last pull can only take the stock above the school's breeding reserve. */
function castYield(b: Boat): number {
  const available = Math.floor(b.school?.stock ?? 0) - 2;
  return Math.max(0, Math.min(JETTY.catchPerCast * (b.sail ? 1.5 : 1), holdCapacity(b.sail) - b.catch, available));
}

export interface Boat extends Vessel {
  id: number;
  jetty: number;
  state: 'docked' | 'out' | 'netting' | 'return' | 'unloading';
  /** Home and backing onto the berth. */
  mooring: boolean;
  crew: Islander | null;
  path: { x: number; z: number }[] | null;
  idx: number;
  timer: number;
  catch: number;
  school: School | null;
  mesh: THREE.Group;
  net: FishingNet;
  /** Rower pivot (rocks with the paddle stroke), holding a seated male and female: the crew's shows. */
  rower: THREE.Group;
  seats: Record<'m' | 'f', CanoePassenger>;
  paddlePhase: number;
  sail: boolean;
  /** Seconds to the next ripple ring while lying still with the net out. */
  rippleT: number;
  /** Seconds of fishing left on this trip (counts down once the boat reaches the fishing grounds). */
  fishTime: number;
  onTrip: boolean;
}

/** Boats were oversized next to islanders. */
export const BOAT_SCALE = 0.65;
/** Half length and half beam of a fishing boat's hull (world units at BOAT_SCALE). */
export const HULL_HALF = 1.16 * BOAT_SCALE;
export const HULL_BEAM = 0.37 * BOAT_SCALE;

/** Hull and sail colours. */
export interface BoatLook {
  hull: number;
  keel: number;
  inner: number;
  deck: number;
  rim: number;
  sail: number;
  stripe: number;
  /** Optional band along the foot of the sail. */
  band?: number;
}

/** The village's own boats: red-ochre hulls, cream sails with gold stripes. */
export const HOME_LOOK: BoatLook = { hull: 0xb8452f, keel: 0x8b5a34, inner: 0x5e3a22, deck: 0x7a4e2e, rim: 0xd8b04a, sail: 0xf4ecd8, stripe: 0xd4a017 };

// All heights are the finished seat surface, in local hull units.
const CANOE_SEAT = { y: 0.215, z: -0.32 };
const BOW_SEAT = { y: 0.215, z: 0.34 };
const SAIL_SEAT = { y: 0.263, z: -0.18 };
export const VOYAGE_SEAT = { y: 0.218, z: -0.16 };

function bench(b: GeoBuilder, seat: { y: number; z: number }, width: number, floor: number): void {
  const { y, z } = seat;
  const leg = y - floor - 0.035;
  for (const side of [-1, 1]) {
    const x = side * width * 0.35;
    b.add(P.box(0.044, leg, 0.14), { color: 0x674126 }, M.t(x, floor + leg / 2, z));
    b.add(P.box(width, 0.035, 0.091), { color: side > 0 ? 0xbb8249 : 0xa96c38 }, M.t(0, y - 0.0175, z + side * 0.048));
    for (const dz of [-0.052, 0.052]) b.add(P.cyl(0.012, 0.012, 0.006, 5), { color: 0x553723 }, M.t(x, y, z + dz));
  }
}

/** Canoe hull proportions (local units, before BOAT_SCALE): half length, half beam, depth and gunwale height. */
const CANOE = { len: 1.16, beam: 0.37, depth: 0.265, top: 0.235 };
/** Half width, depth and gunwale height of the hull at t (-1 stern … 1 bow): pointed ends, upswept sheer. */
const canoeW = (t: number) => CANOE.beam * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.4), 0.6);
const canoeD = (t: number) => CANOE.depth * (0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - t * t)));
const canoeTop = (t: number) => CANOE.top + 0.075 * Math.abs(t) ** 4;
/** Deterministic roughness, so every canoe is hand-hewn the same way (and nothing flickers). */
const rough = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h) - 0.5;
};

/**
 * One skin of the dugout hull as loose triangles (so it shades in flat, hand-adzed facets): the
 * outside, or the inside a plank's thickness in. Rings run bow to stern, each a U across the beam.
 */
function canoeSkin(inner: boolean): THREE.BufferGeometry {
  const R = 22, M = 8, thick = 0.032, pts: THREE.Vector3[][] = [];
  for (let i = 0; i <= R; i++) {
    const t = (i / R) * 2 - 1, ring: THREE.Vector3[] = [];
    const end = Math.abs(t) > 0.97;
    for (let j = 0; j <= M; j++) {
      const th = (j / M - 0.5) * Math.PI;
      const w = Math.max(0, canoeW(t) - (inner ? thick : 0)), d = Math.max(0.02, canoeD(t) - (inner ? thick : 0));
      const jit = end ? 0 : 0.011;
      ring.push(new THREE.Vector3(
        w * Math.sin(th) + rough(i, j) * jit,
        canoeTop(t) - d * Math.pow(Math.cos(th), 0.7) + rough(j, i) * jit * 0.8 + (inner ? 0 : 0),
        t * CANOE.len * (inner ? 0.97 : 1),
      ));
    }
    pts.push(ring);
  }
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    if (inner) pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let i = 0; i < R; i++) for (let j = 0; j < M; j++) {
    const a = pts[i][j], b = pts[i + 1][j], c = pts[i + 1][j + 1], d = pts[i][j + 1];
    tri(a, c, b);
    tri(a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** A rough log rail laid along one gunwale (side -1 port, 1 starboard). */
function gunwaleRail(side: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const N = 12;
  for (let k = 0; k < N; k++) {
    const t0 = (k / N) * 1.9 - 0.95, t1 = ((k + 1) / N) * 1.9 - 0.95;
    const a = new THREE.Vector3(side * canoeW(t0), canoeTop(t0) + 0.012, t0 * CANOE.len);
    const b = new THREE.Vector3(side * canoeW(t1), canoeTop(t1) + 0.012, t1 * CANOE.len);
    const len = a.distanceTo(b);
    const seg = new THREE.BoxGeometry(0.042 + rough(k, side) * 0.01, 0.038, len * 1.04).toNonIndexed();
    const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0));
    m.setPosition(a.clone().add(b).multiplyScalar(0.5));
    seg.applyMatrix4(m);
    parts.push(seg);
  }
  const pos: number[] = [];
  for (const g of parts) pos.push(...(g.getAttribute('position').array as Float32Array));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * A hand-built wooden canoe: a dugout hull hewn in flat facets, plank strakes with butt joints and
 * a painted top strake, rough log gunwales, two seat planks for the crew, a slatted floor, and
 * upswept prow and stern posts bound with cord. Optionally a mast and striped sail.
 */
export function boatGeometry(sail: boolean, look: BoatLook = HOME_LOOK, cargo = false): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const wood = [0x7a5233, 0x8a5e3a, 0x6c4729, 0x946a42, 0x75502f];
  const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);
  // Outside: a painted band along the top strake, weathered plank strakes below, a dark keel.
  b.add(canoeSkin(false), {
    color: (p) => {
      const t = Math.max(-1, Math.min(1, p.z / CANOE.len));
      const s = (canoeTop(t) - p.y) / canoeD(t);
      const grain = 0.9 + rough(Math.round(p.z * 9), Math.round(p.y * 40)) * 0.16;
      if (s > 0.86) return shade(look.keel, grain * 0.85);
      if (s < 0.2) return shade(look.hull, grain);
      const strake = Math.floor(s * 5);
      const joint = Math.floor((p.z + 3) / 0.62 + strake * 0.45);
      return shade(wood[(strake * 3 + joint) % wood.length], grain * (0.92 + rough(strake, joint) * 0.14));
    },
  });
  // Inside: darker, oiled timber with the same plank lines.
  b.add(canoeSkin(true), {
    color: (p) => {
      const strake = Math.floor((CANOE.top - p.y) / 0.045);
      return shade(look.inner, 0.85 + rough(strake, Math.floor((p.z + 3) / 0.7)) * 0.3);
    },
  });
  // Rough log gunwales over the joint between the skins.
  for (const side of [-1, 1]) b.add(gunwaleRail(side), { color: (p) => shade(look.hull, 1.1 + rough(Math.round(p.z * 12), side) * 0.25) });
  // Slatted floor and two seat planks (the crew sit on these).
  for (let k = -2; k <= 2; k++) {
    b.add(P.box(0.07, 0.014, 1.5), { color: shade(look.deck, 0.88 + rough(k, 3) * 0.24) }, M.t(k * 0.075, 0.052, -0.02));
  }
  bench(b, BOW_SEAT, 0.61, 0.059);
  bench(b, CANOE_SEAT, 0.61, 0.059);
  // Upswept prow and stern posts, lashed with cord; a painted knob on the prow.
  for (const end of [1, -1]) {
    const z = end * CANOE.len * 0.97, y = canoeTop(1) + 0.02;
    b.add(P.box(0.05, 0.17, 0.07), { color: shade(look.keel, 1.05) }, M.t(0, y, z, end * 0.35, 0, 0));
    for (const dy of [-0.05, 0.0]) b.add(new THREE.TorusGeometry(0.034, 0.009, 3, 8).rotateX(Math.PI / 2), { color: 0xd8c79a }, M.t(0, y + dy, z - end * 0.012));
  }
  b.add(P.sphere(0.04, 1), { color: look.rim }, M.t(0, canoeTop(1) + 0.12, CANOE.len * 1.0));
  // Lashings straddle the plank ends. Small woven end decks follow the taper.
  for (const seat of [CANOE_SEAT, BOW_SEAT]) for (const side of [-1, 1]) {
    for (const dz of [-0.023, 0.023]) {
      const z = seat.z + dz;
      b.add(P.box(0.065, 0.053, 0.02), { color: 0xd6ae6e }, M.t(side * canoeW(z / CANOE.len), canoeTop(z / CANOE.len) + 0.01, z));
    }
  }
  for (const end of [-1, 1]) for (let i = 0; i < 5; i++) {
    const z = end * (0.78 + i * 0.065);
    b.add(P.box(canoeW(z / CANOE.len) * 1.74, 0.026, 0.062),
      { color: i % 2 ? look.deck : 0x9f693b }, M.t(0, 0.209 + i * 0.007, z, -end * 0.11));
  }
  if (!cargo) {
    // Coiled reed line tucked under the stern post.
    for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.056 + i * 0.024, 0.014, 4, 12).rotateX(Math.PI / 2),
      { color: i % 2 ? 0xc79755 : 0xe0b979 }, M.t(0, 0.247, -0.894, 0.11));
  }
  if (sail) {
    b.add(P.cyl(0.015, 0.024, 1.22, 6), { color: 0x6e4428 }, M.t(0, 0.706, 0.35));
    // A panelled lateen sail with a convex belly, teal foot and ochre seams.
    const panels = 7;
    for (let i = 0; i < panels; i++) {
      const strip = new THREE.PlaneGeometry(1, 1, 5, 1);
      const pos = strip.getAttribute('position');
      for (let k = 0; k < pos.count; k++) {
        const u = pos.getX(k) + 0.5, v = (i + pos.getY(k) + 0.5) / panels;
        pos.setXYZ(k, 0.13 * Math.sin(Math.PI * u) * (1 - v),
          0.325 + 0.86 * v + 0.06 * u * (1 - v), 0.37 + 0.65 * u * (1 - v));
      }
      strip.computeVertexNormals();
      b.add(doubleSide(strip), { color: !i ? look.band ?? look.hull : i === 1 || i === 5 ? look.stripe : look.sail, sway: 0.12 });
    }
  }
  return b.build();
}

// ---------------- Plank-built sailing boats ----------------

/** A plank hull's shape: half length, half beam, depth and gunwale height (local units, before scaling). */
interface HullShape { len: number; beam: number; depth: number; top: number; fullness: number }

/** Half beam of a plank hull at t (-1 stern … 1 bow). */
function hullHalfBeam(h: HullShape, t: number): number {
  return h.beam * Math.pow(Math.max(0, 1 - Math.abs(t) ** h.fullness), 0.42);
}

/** Deck planks across the beam, each cut to where the hull narrows. */
function deckPlanks(b: GeoBuilder, h: HullShape, n: number, y: number, cols: number[]): void {
  const pw = (h.beam * 1.7) / (2 * n + 1);
  for (let k = -n; k <= n; k++) {
    const x = Math.abs(k * pw) + pw / 2;
    // Where the half beam (less the planking) equals x.
    const f = Math.min(1, x / (h.beam - 0.03));
    const t = Math.pow(Math.max(0, 1 - Math.pow(f, 1 / 0.42)), 1 / h.fullness);
    const len = 2 * h.len * t * 0.94;
    if (len > 0.05) b.add(P.box(pw - 0.006, 0.014, len), { color: cols[(k + n) % cols.length] }, M.t(k * pw, y, 0));
  }
}

/** Little painted shapes along both sides of the hull's band (t from -0.8 to 0.8). */
function hullMotifs(b: GeoBuilder, h: HullShape, bandFrom: number, bandTo: number, step: number, draw: (m: THREE.Matrix4, i: number) => void): void {
  let i = 0;
  for (let t = -0.8; t <= 0.8001; t += step, i++) {
    const w = hullHalfBeam(h, t), dw = (hullHalfBeam(h, t + 0.01) - hullHalfBeam(h, t - 0.01)) / (0.02 * h.len);
    const D = h.depth * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - t * t)));
    const y = h.top + 0.06 * Math.abs(t) ** 3 - D * (bandFrom + bandTo) / 2;
    // Turned to follow the hull's waterline (its local z along the side, x out of the planking).
    for (const side of [-1, 1]) draw(M.t(side * (w + 0.004), y, t * h.len, 0, Math.atan(side * dw), 0), i);
  }
}

/** One skin of a plank hull (outside, or inside a plank in): fuller than the dugout, with blunt ends. */
function plankSkin(h: HullShape, inner: boolean): THREE.BufferGeometry {
  const W = (t: number) => hullHalfBeam(h, t);
  const D = (t: number) => h.depth * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - t * t)));
  const T = (t: number) => h.top + 0.06 * Math.abs(t) ** 3;
  // Rows down each side at the paint lines (fraction of the depth from the gunwale), so painted
  // bands stay crisp: gold rim, the coloured band, plank strakes and the dark keel.
  const S = [0, 0.05, 0.07, 0.2, 0.34, 0.38, 0.42, 0.6, 0.78, 0.88, 0.92, 1];
  const rows = [...S.map((v) => [-1, v]), ...S.slice(0, -1).reverse().map((v) => [1, v])];
  const R = 20, Mr = rows.length - 1, thick = 0.03, pts: THREE.Vector3[][] = [];
  for (let i = 0; i <= R; i++) {
    const t = (i / R) * 2 - 1, ring: THREE.Vector3[] = [];
    for (const [side, v] of rows) {
      const th = Math.acos(Math.min(1, Math.pow(v, 1 / 0.55)));
      const w = Math.max(0.02, W(t) - (inner ? thick : 0)), d = Math.max(0.02, D(t) - (inner ? thick : 0));
      ring.push(new THREE.Vector3(side * w * Math.sin(th), T(t) - d * v, t * h.len * (inner ? 0.97 : 1)));
    }
    pts.push(ring);
  }
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    if (inner) pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let i = 0; i < R; i++) for (let j = 0; j < Mr; j++) {
    const a = pts[i][j], b = pts[i + 1][j], c = pts[i + 1][j + 1], d = pts[i][j + 1];
    tri(a, c, b);
    tri(a, d, c);
  }
  // Transoms close the blunt ends.
  for (const i of [0, R]) {
    const ring = pts[i], centre = new THREE.Vector3(0, ring[0].y, ring[0].z);
    for (let j = 0; j < Mr; j++) {
      if (i === 0) tri(centre, ring[j], ring[j + 1]);
      else tri(centre, ring[j + 1], ring[j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * A square sail hung from a yard (across the beam), its face toward +z, with an emblem on both
 * faces: the red sun of the trade ships or the blue fish of the fishing boats, and a stepped fret
 * along its foot.
 */
function squareSail(hull: GeoBuilder, y0: number, z: number, w: number, h: number, emblem: 'sun' | 'fish', ink: number): void {
  const b = new GeoBuilder();
  const sail = new THREE.PlaneGeometry(w, h, 8, 6);
  b.add(doubleSide(sail), { color: 0xf1e6cc }, M.t(0, y0 + h / 2, z));
  const inkCol = new THREE.Color(ink);
  for (const side of [1, -1]) {
    const face = (x: number, y: number) => M.t(x, y0 + h / 2 + y, z + side * 0.01, 0, side > 0 ? 0 : Math.PI, 0);
    if (emblem === 'sun') {
      b.add(P.cyl(h * 0.16, h * 0.16, 0.004, 14), { color: inkCol }, face(0, h * 0.08).multiply(M.t(0, 0, 0, Math.PI / 2, 0, 0)));
      b.add(P.cyl(h * 0.08, h * 0.08, 0.006, 12), { color: 0xf1e6cc }, face(0, h * 0.08).multiply(M.t(0, 0, 0.002, Math.PI / 2, 0, 0)));
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        b.add(P.cone(h * 0.045, h * 0.1, 3), { color: inkCol }, face(Math.cos(a) * h * 0.22, h * 0.08 + Math.sin(a) * h * 0.22).multiply(M.t(0, 0, 0, 0, 0, a - Math.PI / 2, 1, 1, 0.1)));
      }
    } else {
      b.add(P.uvSphere(h * 0.18, 8, 5), { color: inkCol }, face(-h * 0.04, h * 0.06).multiply(M.t(0, 0, 0, 0, 0, 0.12, 1.4, 0.55, 0.06)));
      b.add(P.cone(h * 0.13, h * 0.18, 3), { color: inkCol }, face(h * 0.26, h * 0.1).multiply(M.t(0, 0, 0, 0, 0, Math.PI / 2 + 0.12, 1, 1, 0.06)));
      b.add(P.cyl(h * 0.025, h * 0.025, 0.006, 6), { color: 0xf1e6cc }, face(-h * 0.2, h * 0.08).multiply(M.t(0, 0, 0.003, Math.PI / 2, 0, 0)));
    }
    // A fret band along the foot.
    const band = face(0, -h / 2 + h * 0.1);
    b.add(new THREE.BoxGeometry(w * 0.92, h * 0.11, 0.004, 8), { color: inkCol }, band);
    for (let k = 0; k < 6; k++) b.add(P.box(w * 0.05, h * 0.05, 0.006), { color: 0xf1e6cc }, band.clone().multiply(M.t(-w * 0.38 + k * w * 0.152, 0, 0.001)));
  }
  // Bend the emblems with the canvas so they stay on it viewed edge-on.
  const cloth = b.build(), pos = cloth.getAttribute('position'), veg = cloth.getAttribute('aVeg');
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2 / w, v = (pos.getY(i) - y0) / h;
    const billow = Math.sin(Math.PI * v) * (1 - u * u);
    pos.setZ(i, pos.getZ(i) + 0.09 * billow);
    veg.setX(i, 0.08 * billow);
  }
  cloth.computeVertexNormals();
  hull.addBuilt(cloth, undefined, false);
  // Yard and boom.
  hull.add(P.cyl(0.016, 0.016, w + 0.052, 5), { color: 0x6e4428 }, M.t(0, y0 + h + 0.02, z, 0, 0, Math.PI / 2));
  hull.add(P.cyl(0.012, 0.012, w + 0.04, 5), { color: 0x6e4428 }, M.t(0, y0 - 0.01, z, 0, 0, Math.PI / 2));
}

/** A hanging glass-and-reed lantern. */
function lantern(b: GeoBuilder, x: number, y: number, z: number, col: number): void {
  b.add(P.cyl(0.005, 0.005, 0.06, 3), { color: 0x3a2a1c }, M.t(x, y + 0.03, z));
  b.add(P.cyl(0.032, 0.032, 0.07, 6), { color: col }, M.t(x, y - 0.03, z));
  for (const dy of [-0.07, 0.01]) b.add(P.cyl(0.036, 0.036, 0.012, 6), { color: 0x6e4428 }, M.t(x, y + dy, z));
}

/**
 * The trade ship (the voyage ship, and smaller, the Trade Dock's boats): a plank hull painted red
 * with a cream stepped fret, a gold rim and gold end blocks; a square cream sail with a red sun and
 * a fret along its foot; a red and cream striped awning over the after deck; crates, baskets of
 * fruit and painted jars stowed amidships; lanterns hung over the sides; a red pennant at the mast.
 */
export function tradeShipGeometry(voyage = false): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const H: HullShape = { len: 1.16, beam: 0.375, depth: 0.299, top: 0.26, fullness: 3.2 };
  const red = 0xb2412f, gold = 0xd7a53e, cream = 0xf0dfc0;
  b.add(plankSkin(H, false), {
    color: (p) => {
      const s = (H.top + 0.06 * Math.abs(p.z / H.len) ** 3 - p.y) / H.depth;
      if (s < 0.06) return new THREE.Color(gold);
      if (s < 0.4) return new THREE.Color(red);
      if (s > 0.9) return new THREE.Color(0x4a2e1c);
      return new THREE.Color(s < 0.7 ? 0x8a5e3a : 0x7a5233);
    },
  });
  b.add(plankSkin(H, true), { color: 0x5e3a22 });
  // Deck planks and gold end blocks with red fret faces.
  deckPlanks(b, H, 3, 0.13, [0x8a5e3a, 0x7a5233]);
  if (voyage) bench(b, VOYAGE_SEAT, 0.65, 0.14);
  // Cream stepped frets painted along the red band.
  hullMotifs(b, H, 0.08, 0.36, 0.13, (m) => {
    b.add(P.box(0.006, 0.04, 0.05), { color: cream }, m.clone().multiply(M.t(0, -0.008, 0)));
    b.add(P.box(0.007, 0.014, 0.014), { color: cream }, m.clone().multiply(M.t(0, 0.022, 0.018)));
  });
  for (const end of [1, -1]) {
    const z = end * H.len * 0.97;
    b.add(P.box(0.24, 0.12, 0.1), { color: red }, M.t(0, H.top + 0.08, z));
    b.add(P.box(0.27, 0.06, 0.12), { color: gold }, M.t(0, H.top + 0.17, z));
    b.add(P.box(0.08, 0.06, 0.005), { color: cream }, M.t(0, H.top + 0.08, z + end * 0.052));
  }
  // Mast, stays and the sun sail.
  b.add(P.cyl(0.02, 0.026, 1.3, 6), { color: 0x6e4428 }, M.t(0, 0.78, 0.12));
  for (const [z1, len] of [[1.05, 1.35], [-1.05, 1.5]] as const) {
    const dz = z1 - 0.12, dy = 0.24 - 1.38, a = Math.atan2(-dz, -dy);
    b.add(P.cyl(0.004, 0.004, Math.hypot(dz, dy), 3), { color: 0xc9a86a }, M.t(0, 1.38 + dy / 2, 0.12 + dz / 2, a, 0, 0));
    void len;
  }
  squareSail(b, 0.49, 0.18, 0.94, 0.82, 'sun', red);
  b.add(P.box(0.02, 0.06, 0.32), { color: red, sway: 0.6 }, M.t(0, 1.4, -0.02));
  b.add(P.box(0.02, 0.05, 0.22), { color: cream, sway: 0.6 }, M.t(0, 1.34, -0.03));
  // Striped awning over the after deck, on four posts.
  for (const [x, z] of [[-0.24, -0.38], [0.24, -0.38], [-0.24, -0.82], [0.24, -0.82]] as const) b.add(P.cyl(0.012, 0.014, 0.38, 4), { color: 0x6e4428 }, M.t(x, 0.32, z));
  for (let k = 0; k < 6; k++) b.add(P.box(0.56 / 6 + 0.002, 0.014, 0.54), { color: k % 2 ? cream : red }, M.t(-0.28 + (k + 0.5) * (0.56 / 6), 0.52, -0.6, 0.08, 0, 0));
  // Cargo: crates, baskets of fruit, jars, a bale.
  for (const [x, z, w, h, col] of [[-0.14, 0.62, 0.18, 0.14, 0xa87a4a], [0.12, 0.66, 0.16, 0.12, 0x94663c], [0.02, 0.8, 0.14, 0.1, 0xa87a4a], [-0.12, -0.55, 0.16, 0.12, 0x94663c]] as const) b.add(P.box(w, h, w), { color: col }, M.t(x, 0.14 + h / 2, z, 0, x * 3, 0));
  for (const [x, z, f] of [[0.15, 0.45, 0xd8572a], [-0.17, 0.38, 0x6aa83a], [0.14, -0.5, 0xe8c23a]] as const) {
    b.add(P.cyl(0.07, 0.055, 0.07, 8), { color: 0xc9a86a }, M.t(x, 0.175, z));
    for (let k = 0; k < 3; k++) b.add(P.sphere(0.026, 0), { color: f }, M.t(x + (k - 1) * 0.025, 0.22, z + (k % 2) * 0.02));
  }
  for (const [x, z] of [[0.1, -0.72], [-0.1, -0.74], [0.17, 0.82]] as const) {
    b.add(P.uvSphere(0.055, 7, 5), { color: 0xb5653a }, M.t(x, 0.2, z, 0, 0, 0, 1, 1.25, 1));
    b.add(P.cyl(0.028, 0.034, 0.04, 6), { color: 0x9a5230 }, M.t(x, 0.27, z));
  }
  b.add(P.box(0.2, 0.08, 0.14), { color: red }, M.t(0.0, 0.18, -0.38, 0, 0.2, 0));
  // Lanterns over the sides.
  for (const [x, z, col] of [[0.43, 0.55, 0xc9c24a], [-0.43, 0.55, 0xc9c24a], [0.42, -0.65, 0xe3d6a8], [-0.42, -0.65, 0xe3d6a8]] as const) {
    b.add(P.box(Math.abs(x) - 0.33, 0.012, 0.012), { color: 0x6e4428 }, M.t(Math.sign(x) * 0.38, H.top + 0.04, z));
    lantern(b, x, H.top - 0.02, z, col);
  }
  return b.build();
}

/**
 * The fishing boat (the larger, sailing kind): a smaller plank hull trimmed in teal with a cream
 * zigzag, a square cream sail with a blue fish and a blue fret along its foot, a blue pennant, and
 * its gear: a crate of the catch, wicker fish traps, a barrel and a net hung over the side. The
 * middle of the boat is kept clear for the fisher.
 */
export function fishingBoatGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const H: HullShape = { len: 1.16, beam: 0.37, depth: 0.29, top: 0.255, fullness: 2.6 };
  const teal = 0x237a74, blue = 0x2f5f9a, cream = 0xf0dfc0;
  b.add(plankSkin(H, false), {
    color: (p) => {
      const s = (H.top + 0.06 * Math.abs(p.z / H.len) ** 3 - p.y) / H.depth;
      if (s < 0.06) return new THREE.Color(0xd8b04a);
      if (s < 0.4) return new THREE.Color(teal);
      if (s > 0.9) return new THREE.Color(0x3e2a1c);
      return new THREE.Color(s < 0.7 ? 0x8a5e3a : 0x7a5233);
    },
  });
  b.add(plankSkin(H, true), { color: 0x5e3a22 });
  deckPlanks(b, H, 2, 0.12, [0x8a5e3a, 0x7a5233]);
  bench(b, SAIL_SEAT, 0.6, 0.13);
  // A cream zigzag painted along the teal band.
  hullMotifs(b, H, 0.08, 0.36, 0.1, (m, i) => b.add(P.box(0.006, 0.012, 0.075), { color: cream }, m.clone().multiply(M.t(0, 0, 0, (i % 2 ? 1 : -1) * 0.55, 0, 0))));
  for (const end of [1, -1]) b.add(P.box(0.16, 0.08, 0.08), { color: teal }, M.t(0, H.top + 0.06, end * H.len * 0.97));
  // Mast forward of the fisher, and the fish sail.
  b.add(P.cyl(0.017, 0.022, 1.12, 6), { color: 0x6e4428 }, M.t(0, 0.68, 0.42));
  squareSail(b, 0.47, 0.47, 0.74, 0.66, 'fish', blue);
  b.add(P.box(0.02, 0.05, 0.26), { color: blue, sway: 0.6 }, M.t(0, 1.21, 0.3));
  // Bound shrouds either side of the mast.
  for (const side of [-1, 1]) {
    b.add(P.cyl(0.006, 0.006, 0.968, 4), { color: 0xd8bc85 }, M.t(side * 0.158, 0.722, 0.42, 0, 0, side * 0.333));
  }
  // The catch, traps, a barrel and the net over the side.
  b.add(P.box(0.24, 0.08, 0.2), { color: 0xa87a4a }, M.t(0, 0.17, 0.78));
  for (let k = 0; k < 4; k++) b.add(P.uvSphere(0.03, 6, 4), { color: k % 2 ? 0x7f97a8 : 0x6a8496 }, M.t(-0.08 + k * 0.055, 0.22, 0.78, 0, 0.3, 0, 2.2, 0.6, 1));
  for (const [x, z] of [[-0.11, -0.62], [0.1, -0.7]] as const) {
    b.add(P.cyl(0.07, 0.07, 0.15, 8, true), { color: (q) => new THREE.Color((q.y * 50) % 1 < 0.5 ? 0xb08a50 : 0x8a6a3a) }, M.t(x, 0.21, z, 0, 0, Math.PI / 2));
    b.add(P.cone(0.07, 0.06, 8), { color: 0x9c7a44 }, M.t(x + 0.1, 0.21, z, 0, 0, -Math.PI / 2));
  }
  b.add(P.cyl(0.05, 0.045, 0.12, 8), { color: 0x8a5e3a }, M.t(0.13, 0.19, 0.5));
  b.add(lumpy(P.sphere(0.12, 1), 0.3, 12, 0.5), { color: 0xd9c9a0 }, M.t(0.3, 0.2, -0.3, 0, 0, -0.5, 1, 0.6, 1.3));
  b.add(P.box(0.012, 0.16, 0.3), { color: 0xd9c9a0, sway: 0.2 }, M.t(0.39, 0.14, -0.3, 0, 0, 0.2));
  lantern(b, -0.38, H.top - 0.02, -0.45, 0xe3d6a8);
  b.add(P.box(0.06, 0.012, 0.012), { color: 0x6e4428 }, M.t(-0.35, H.top + 0.04, -0.45));
  return b.build();
}

/** The rower's paddle (the rower is a seated character model). */
function paddleGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  b.add(P.cyl(0.012, 0.014, 0.82, 6), { color: 0xab7544 }, M.t(0.23, -0.09, 0, 0, 0, 0.65));
  b.add(P.sphere(0.1, 1), { color: 0x87512d }, M.t(0.51, -0.46, 0, 0, 0, 0.65, 0.16, 1.55, 0.64));
  return b.build();
}

const _m = new THREE.Matrix4();

/** Pool of flat rings that spread and fade on the sea surface (ripples round boats lying still). */
class Ripples {
  readonly mesh: THREE.InstancedMesh;
  private age: Float32Array;
  private life: Float32Array;
  private r0: Float32Array;
  private r1: Float32Array;
  private str: Float32Array;
  private px: Float32Array;
  private pz: Float32Array;
  private fade: THREE.InstancedBufferAttribute;
  private next = 0;

  constructor(private n: number) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    geo.setAttribute('aFade', this.fade);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xf5fbff) } },
      vertexShader: `attribute float aFade; varying float vF; varying vec2 vP;
        void main(){ vF = aFade; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      // A faint, thin band near the rim of the quad (a ripple, not a hoop).
      fragmentShader: `uniform vec3 uColor; varying float vF; varying vec2 vP;
        void main(){ float r = length(vP); float a = exp(-pow((r - 0.8) / 0.045, 2.0)) * vF * 0.45; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    this.r0 = new Float32Array(n);
    this.r1 = new Float32Array(n);
    this.str = new Float32Array(n);
    this.px = new Float32Array(n);
    this.pz = new Float32Array(n);
    _m.makeScale(0, 1, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, _m);
  }

  spawn(x: number, z: number, r0: number, r1: number, life: number, strength: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.px[i] = x;
    this.pz[i] = z;
    this.r0[i] = r0;
    this.r1[i] = r1;
    this.age[i] = 0;
    this.life[i] = life;
    this.str[i] = strength;
  }

  update(dt: number): void {
    const f = this.fade.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (f[i] !== 0) {
          f[i] = 0;
          _m.makeScale(0, 1, 0);
          this.mesh.setMatrixAt(i, _m);
        }
        continue;
      }
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.life[i] = 0;
        continue;
      }
      // Spreads quickly then slows; fades in briefly and out slowly.
      const r = this.r0[i] + (this.r1[i] - this.r0[i]) * (1 - (1 - t) * (1 - t));
      f[i] = this.str[i] * (1 - t) * Math.min(1, t * 8);
      _m.makeScale(r, 1, r).setPosition(this.px[i], SEA_SURFACE + 0.02, this.pz[i]);
      this.mesh.setMatrixAt(i, _m);
    }
    this.fade.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Animated foam wakes, spray, splashes and ripple rings on the sea surface, shared by every boat. */
export class SeaFx {
  readonly group = new THREE.Group();
  readonly splash = new Particles(240, 0xe8fbff);
  /** Fine white spray thrown off the bow (falls back under gravity). */
  private spray = new Particles(500, 0xffffff, 0.9);
  readonly trails = new WakeTrails();
  private rings = new Ripples(64);

  constructor() {
    this.group.add(this.trails.mesh, this.spray.points, this.splash.points, this.rings.mesh);
  }

  /**
   * The wake behind a boat under way: two arms of broken foam peeling off the bow in a V and a
   * churned trail behind the stern, stronger and wider the faster it goes, with spray flicked off
   * the bow when it's moving well. A boat drifting slowly barely leaves any.
   * @param top the boat's cruising speed (sets how strong the wake is at a given speed)
   */
  wake(v: Vessel, dt: number, half: number, beam: number, top: number): void {
    const s = Math.min(1.2, Math.max(0, v.speed) / top);
    const size = half / HULL_HALF;
    this.trails.record(v, half, beam, size, s);
    if (s < 0.06) {
      v.wakeAcc = 0;
      return;
    }
    v.wakeAcc += v.speed * dt;
    const y = SEA_SURFACE + 0.06;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading), px = Math.cos(v.heading), pz = -Math.sin(v.heading);
    while (v.wakeAcc > BOATS.wakeSpacing) {
      v.wakeAcc -= BOATS.wakeSpacing;
      if (s < 0.35) continue;
      // Spray flicked up off each side of the bow, and the odd droplet from the stern.
      for (const side of [-1, 1]) {
        if (Math.random() > 0.35 + 0.5 * s) continue;
        const bx = v.x + fx * half * 0.7 + px * beam * 0.7 * side, bz = v.z + fz * half * 0.7 + pz * beam * 0.7 * side;
        const out = (0.25 + Math.random() * 0.45) * size * s;
        this.spray.spawn(bx, y, bz, px * out * side + fx * 0.15, (0.55 + Math.random() * 0.6) * Math.sqrt(size) * s, pz * out * side + fz * 0.15, 0.45 + Math.random() * 0.35, (0.035 + Math.random() * 0.03) * size, -0.02);
      }
      if (Math.random() < 0.25 * s) {
        const sx = v.x - fx * half * 0.85 + (Math.random() - 0.5) * beam, sz = v.z - fz * half * 0.85 + (Math.random() - 0.5) * beam;
        this.spray.spawn(sx, y, sz, (Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3, 0.4, 0.04 * size, -0.02);
      }
    }
  }

  /** A ripple ring spreading from (x, z). */
  ring(x: number, z: number, r0: number, r1: number, life: number, strength: number): void {
    this.rings.spawn(x, z, r0, r1, life, strength);
  }

  update(dt: number): void {
    this.trails.update(dt);
    this.spray.update(dt, 3.2);
    this.splash.update(dt, 3);
    this.rings.update(dt);
  }
}

/** Minimal binary min-heap of cell indices for the sea A*. */
class Heap {
  private k = new Int32Array(1024);
  private p = new Float32Array(1024);
  size = 0;

  push(key: number, pri: number): void {
    if (this.size >= this.k.length) {
      const k = new Int32Array(this.k.length * 2), p = new Float32Array(this.p.length * 2);
      k.set(this.k);
      p.set(this.p);
      this.k = k;
      this.p = p;
    }
    let i = this.size++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.p[up] <= pri) break;
      this.k[i] = this.k[up];
      this.p[i] = this.p[up];
      i = up;
    }
    this.k[i] = key;
    this.p[i] = pri;
  }

  pop(): number {
    const top = this.k[0];
    const key = this.k[--this.size], pri = this.p[this.size];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.p[c + 1] < this.p[c]) c++;
      if (this.p[c] >= pri) break;
      this.k[i] = this.k[c];
      this.p[i] = this.p[c];
      i = c;
    }
    this.k[i] = key;
    this.p[i] = pri;
    return top;
  }
}

const wrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/** A canoe bringing new settlers across the sea to the island. */
interface Arrival extends Vessel {
  mesh: THREE.Group;
  rowers: CanoePassenger[];
  path: { x: number; z: number }[];
  idx: number;
  genders: ('m' | 'f')[];
  land: { x: number; z: number };
  state: 'sail' | 'beached';
  timer: number;
  phase: number;
  onLand?: (people: Islander[]) => void;
  /** Raiders from a rival island: nobody steps ashore to join the village; they leave again. */
  raid?: boolean;
  /** Closest it has come to the landing, and how long since it last got closer (to unstick it). */
  best?: number;
  stall?: number;
  /** Gliding straight in to the beach after getting stuck. */
  glide?: boolean;
  /** Its own copy of the hull materials, made when it fades away. */
  fading?: THREE.Material[];
}

/** Seconds an empty canoe rests on the beach, and how long it takes to fade away. */
const BEACHED_SECONDS = 75, FADE_SECONDS = 3;

/** Canoes and fishing boats: built at jetties, crewed by fishers, sail to fish schools, net and return. */
export class Boats {
  readonly group = new THREE.Group();
  list: Boat[] = [];
  private nextId = 1;
  /** Wakes, splashes and ripples (trade boats use them too). */
  readonly fx = new SeaFx();
  /** Paddled canoes, and the larger sailing fishing boats. */
  private geos = [boatGeometry(false), fishingBoatGeometry()];
  private paddleGeo = paddleGeometry();
  /** A paddler too (their textured body shows only once a canoe of settlers or raiders comes). */
  private lentPaddler = warmWith(new CanoePassenger('m', BOAT_SCALE, this.paddleGeo));
  private gear = netGear();
  private nets = new THREE.Group();
  /** Boats' own double-sided material (never modify the shared stylised one). */
  private hullMat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }));
  /** Rival raiders' canoes: the same hull stained dark red. */
  private raidHullMat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8a3a2c, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }));
  /** The canoes made only later (settlers, raiders), lent to the shader warm-up. */
  private lent = [this.hullMat, this.raidHullMat, Object.assign(this.hullMat.clone(), { transparent: true })]
    .map((m) => warmWith(new THREE.Mesh(this.geos[0], m)));
  /** Rocks and reefs (fixed). */
  private blocked: Uint8Array;
  /** Sea route grid, redone about once a second: 0 no way through, 1 open water, 2 open but beside an obstacle. */
  private nav: Uint8Array;
  private navAt = -Infinity;
  private clock = 0;
  // A* scratch, reused between searches (stamped instead of cleared).
  private g: Float32Array;
  private from: Int32Array;
  private seen: Uint32Array;
  private shut: Uint32Array;
  private stamp = 0;
  private heap = new Heap();
  /** Other boats on the water (trade boats, visitors) for keeping clear. */
  readonly fleets: (() => Iterable<Hull>)[] = [];
  /** A pearl came in with a fishing catch. */
  onPearl: ((fisher: Islander | null, x: number, z: number) => void) | null = null;
  /** Number of boats ever launched (milestone). */
  launched = 0;
  /** A storm is raging: no canoe puts out, and any at sea head home. */
  storm = false;
  onLaunch: () => void = () => {};
  sfx: (n: string, x: number, z: number) => void = () => {};

  constructor(private world: World, private water: Water, private bld: BuildingSystem, private colony: Colony, private eco: Economy, private wildlife: Wildlife, veg: Vegetation) {
    this.group.add(this.fx.group, this.nets);
    // Keep a reflected second lattice and duplicate foam out of the water pass.
    this.water.reflection?.exclude(this.nets);
    this.water.reflection?.exclude(this.fx.group);
    const NN = world.N * world.N;
    // Rocks and reefs are obstacles for boats.
    this.blocked = new Uint8Array(NN);
    for (const p of veg.plants) {
      if (p.kind === 'searock' || p.kind === 'reef') {
        const i = world.cellIndexAt(p.x, p.z);
        if (i >= 0) this.blocked[i] = 1;
      }
    }
    this.nav = new Uint8Array(NN);
    this.g = new Float32Array(NN);
    this.from = new Int32Array(NN);
    this.seen = new Uint32Array(NN);
    this.shut = new Uint32Array(NN);
  }

  /** Extra obstacle cells (coral reefs) that boats steer around. */
  blockCells(cells: number[]): void {
    for (const i of cells) this.blocked[i] = 1;
    this.navAt = -Infinity;
  }

  /** Start building a boat at a jetty (pays the cost). */
  order(j: Building, sail = false): boolean {
    if(j.key!=='jetty' || this.bld.boatRequirement(sail?2:1))return false;
    if (!buildingOperational(j) || j.boatBuild > 0 || j.boats.length >= jettyBoats(j)) return false;
    if (!this.eco.spend(sail?BOAT_WORKSHOP.largeCost:JETTY.boatCost)) return false;
    j.boatSail = sail;
    j.boatBuild = 0.001;
    return true;
  }

  private spawn(j: Building, sail: boolean): Boat {
    const mesh = new THREE.Group();
    const hullMat = this.hullMat;
    const hull = new THREE.Mesh(this.geos[sail ? 1 : 0], hullMat);
    const rower = new THREE.Group();
    const scale = BOAT_SCALE * (sail ? 1.18 : 1);
    const seat = sail ? SAIL_SEAT : CANOE_SEAT;
    rower.position.set(0, seat.y, seat.z);
    const seats = { m: new CanoePassenger('m', scale, this.paddleGeo), f: new CanoePassenger('f', scale, this.paddleGeo) };
    rower.add(seats.m, seats.f);
    rower.visible = false;
    const net = new FishingNet(this.gear, this.hullMat);
    mesh.add(hull, hullShadow(hull.geometry), rower);
    mesh.scale.setScalar(scale);
    this.group.add(mesh);
    this.nets.add(net);
    const slot = j.boats.length;
    j.boats.push(0);
    const at = this.berth(j, slot);
    const b: Boat = {
      id: this.nextId++, jetty: j.id, x: at.x, z: at.z, heading: at.out, speed: 0, ride: newRide(), wakeAcc: 0,
      state: 'docked', mooring: false, crew: null, path: null, idx: 0, timer: 0, catch: 0, school: null, mesh, net, rower, seats, paddlePhase: Math.random() * 6, sail, rippleT: 0, fishTime: 0, onTrip: false,
    };
    j.boats[slot] = b.id;
    this.list.push(b);
    this.launched++;
    this.onLaunch();
    return b;
  }

  /**
   * Where boat `slot` moors at a jetty or Trade Dock: side by side off the end of the pier, bows
   * out to sea. `approach` is where it turns round before backing in (staggered per slot).
   */
  berth(j: Building, slot: number, spacing = 0.9, centre = 1, out = JETTY.berthOut): { x: number; z: number; out: number; approach: { x: number; z: number } } {
    const [dx, dz] = j.dir;
    // A longer pier's fourth boat: all four close up, centred on the pier head.
    const n = j.key === 'jetty' ? jettyBoats(j) : 0;
    if (n > JETTY.maxBoats) { centre = (n - 1) / 2; spacing = 0.72; }
    const lat = (slot - centre) * spacing;
    const x = j.dockX + dx * out + dz * lat, z = j.dockZ + dz * out - dx * lat;
    let a = BOATS.approach + slot * BOATS.approachStagger;
    // Turn round in open water (closer in if the pier reaches into a narrow bay).
    while (a > 1.2 && !this.open(x + dx * a, z + dz * a)) a -= 0.4;
    return { x, z, out: Math.atan2(dx, dz), approach: { x: x + dx * a, z: z + dz * a } };
  }

  private slot(b: Boat, j: Building): number {
    return Math.max(0, j.boats.indexOf(b.id));
  }

  /** A fisher arrives at the jetty: crew a free docked boat. */
  board(isl: Islander, j: Building): boolean {
    if (this.storm) return false;
    const b = this.list.find((x) => x.jetty === j.id && x.state === 'docked' && !x.crew);
    if (!b) return false;
    const school = this.chooseSchool(b);
    if (!school) return false;
    b.school = school;
    const st = this.station(b);
    const { approach } = this.berth(j, this.slot(b, j));
    const path = this.waterPath(approach.x, approach.z, st.x, st.z);
    if (!path) {
      b.school = null;
      return false;
    }
    b.crew = isl;
    b.seats[isl.gender].setAppearance(isl);
    // Straight out from the berth first, then away to the grounds.
    b.path = [approach, ...path];
    b.idx = 0;
    b.state = 'out';
    b.rower.visible = true;
    b.seats.m.visible = isl.gender === 'm';
    b.seats.f.visible = isl.gender === 'f';
    this.sfx('splash', b.x, b.z);
    return true;
  }

  /** The school this boat should work: near, but preferring one no other boat is on. */
  private chooseSchool(b: Boat): School | null {
    const S = this.wildlife.schools;
    const working = S.map((s) => this.list.filter((o) => o !== b && o.school === s).length);
    const k = pickSchool(b.x, b.z, S, working);
    return k >= 0 ? S[k] : null;
  }

  /** This boat's station on its school: boats sharing a school spread evenly round it. */
  private station(b: Boat): { x: number; z: number } {
    const s = b.school;
    if (!s) return { x: b.x, z: b.z };
    const crew = this.list.filter((o) => o.school === s).sort((p, q) => p.id - q.id);
    // The first station faces the island (the side the boats come from).
    const off = stationOffset(crew.indexOf(b), crew.length, Math.atan2(-s.x, -s.z));
    // Keep to open water: come in closer to the school if the station falls on a reef or shallows.
    for (const f of [1, 0.7, 0.45]) {
      const x = s.x + off.x * f, z = s.z + off.z * f;
      if (this.open(x, z)) return { x, z };
    }
    return { x: s.x, z: s.z };
  }

  // ---------------- Sea routes ----------------

  /** Rebuild the sea route grid (piers, bridges and buildings come and go). */
  private refreshNav(force = false): void {
    if (!force && this.clock - this.navAt < 1) return;
    this.navAt = this.clock;
    const w = this.world, N = w.N, nav = this.nav;
    for (let i = 0; i < N * N; i++) {
      nav[i] = w.layer[i] <= 0 && !this.blocked[i] && !w.bridge[i] && !w.occ[i] && !w.blocked(i) ? 1 : 0;
    }
    // Pier decks and their T-ends reach out over the water.
    for (const b of this.bld.list) if (b.key === 'jetty' || b.key === 'tradedock') this.markPier(b, nav);
    // Open water right beside an obstacle costs a little more, so routes keep a boat's width off.
    for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
      const i = cz * N + cx;
      if (!nav[i]) continue;
      near: for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, nz = cz + dz;
        if ((dx || dz) && w.inBounds(nx, nz) && !nav[nz * N + nx]) {
          nav[i] = 2;
          break near;
        }
      }
    }
  }

  /** Clear the cells under a pier's deck and T-end (model-local rectangles, as in models.ts). */
  private markPier(b: Building, nav: Uint8Array): void {
    const L = JETTY.length, z1 = 1.2 + L;
    const rects = b.key === 'jetty'
      ? [[0.02, 0.98, 1.2, z1], [-0.6, 1.6, z1 - 0.15, z1 + 0.75]]
      : [[-0.05, 1.05, 1.2, z1], [-1.2, 2.2, z1 - 0.15, z1 + 0.95]];
    for (const [x0, x1, z0, z2] of rects) {
      for (let lz = z0 + 0.05; lz <= z2 - 0.05 + 1e-6; lz += 0.2) for (let lx = x0 + 0.05; lx <= x1 - 0.05 + 1e-6; lx += 0.2) {
        const [wx, wz] = b.local(lx, lz);
        const i = this.world.cellIndexAt(wx, wz);
        if (i >= 0) nav[i] = 0;
      }
    }
  }

  /** Is (x, z) open water a boat may sail in? */
  open(x: number, z: number): boolean {
    this.refreshNav();
    const i = this.world.cellIndexAt(x, z);
    return i >= 0 && this.nav[i] > 0;
  }

  /** Room for a hull here: centre (and bow) in open water. */
  private roomFor(x: number, z: number, heading: number, half: number, bow: boolean): boolean {
    if (!this.open(x, z)) return false;
    return !bow || this.open(x + Math.sin(heading) * half * 0.9, z + Math.cos(heading) * half * 0.9);
  }

  /** A straight run from a to b with a hull's width of open water either side (cells okA / okB always pass). */
  private lineClear(ax: number, az: number, bx: number, bz: number, okA: number, okB: number): boolean {
    const w = this.world;
    const dx = bx - ax, dz = bz - az;
    const d = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(d / 0.25));
    const px = d > 0 ? (-dz / d) * 0.42 : 0, pz = d > 0 ? (dx / d) * 0.42 : 0;
    for (let k = 0; k <= n; k++) {
      const x = ax + (dx * k) / n, z = az + (dz * k) / n;
      for (const s of [0, 1, -1]) {
        const i = w.cellIndexAt(x + px * s, z + pz * s);
        if (i < 0) return false;
        if (!this.nav[i] && i !== okA && i !== okB) return false;
      }
    }
    return true;
  }

  /**
   * A* over sea cells, around rocks, reefs, piers, rope bridges and anything built in the water,
   * hugging deeper water and keeping off obstacles; the route is then pulled straight where the
   * water allows. The target cell itself may be an obstacle (the route ends beside it).
   * @param partial if the target can't be reached, return a route to the nearest reachable water
   */
  waterPath(sx: number, sz: number, tx: number, tz: number, partial = false): { x: number; z: number }[] | null {
    this.refreshNav();
    const w = this.world;
    const N = w.N, nav = this.nav, g = this.g, from = this.from, seen = this.seen, shut = this.shut;
    const cl = (c: number) => Math.max(0, Math.min(N - 1, c));
    const [a, b] = w.cellOf(sx, sz);
    const [c, d] = w.cellOf(tx, tz);
    const scx = cl(a), scz = cl(b), tcx = cl(c), tcz = cl(d);
    const start = scz * N + scx, goal = tcz * N + tcx;
    const stamp = ++this.stamp;
    const heap = this.heap;
    heap.size = 0;
    const h = (i: number) => Math.hypot((i % N) - tcx, ((i / N) | 0) - tcz);
    g[start] = 0;
    from[start] = -1;
    seen[start] = stamp;
    heap.push(start, h(start));
    let best = start, bestH = h(start), found = -1;
    let it = 0;
    while (heap.size && it++ < N * N) {
      const cur = heap.pop();
      if (shut[cur] === stamp) continue;
      shut[cur] = stamp;
      const hc = h(cur);
      if (hc < bestH) {
        bestH = hc;
        best = cur;
      }
      if (cur === goal || (hc < 2 && this.lineClear(w.centerX(cur % N), w.centerZ((cur / N) | 0), tx, tz, start, goal))) {
        found = cur;
        break;
      }
      const cx = cur % N, cz = (cur / N) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx, nz = cz + dz;
          if (!w.inBounds(nx, nz)) continue;
          const ni = nz * N + nx;
          if (shut[ni] === stamp) continue;
          if (!nav[ni] && ni !== goal) continue;
          // No squeezing diagonally between two obstacles.
          if (dx && dz && (!nav[cz * N + nx] || !nav[nz * N + cx])) continue;
          const shallow = w.layer[ni] >= 0 ? 1.5 : 0;
          const edge = nav[ni] === 2 ? BOATS.edgeCost : 0;
          const ng = g[cur] + (dx && dz ? 1.414 : 1) + shallow + edge;
          if (seen[ni] !== stamp || ng < g[ni]) {
            seen[ni] = stamp;
            g[ni] = ng;
            from[ni] = cur;
            heap.push(ni, ng + h(ni));
          }
        }
      }
    }
    const reached = found >= 0;
    if (!reached) {
      if (!partial || best === start) return null;
      found = best;
    }
    const cells: number[] = [];
    for (let k = found; k >= 0; k = from[k]) cells.push(k);
    cells.reverse();
    const pts = [{ x: sx, z: sz }, ...cells.slice(1).map((k) => ({ x: w.centerX(k % N), z: w.centerZ((k / N) | 0) }))];
    if (reached) pts.push({ x: tx, z: tz });
    // Pull the route straight: from each point, on to the furthest one in clear sight.
    const out: { x: number; z: number }[] = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      for (let k = Math.min(pts.length - 1, i + 14); k > i + 1; k--) {
        if (this.lineClear(pts[i].x, pts[i].z, pts[k].x, pts[k].z, start, goal)) {
          j = k;
          break;
        }
      }
      out.push(pts[j]);
      i = j;
    }
    return out.length ? out : [{ x: tx, z: tz }];
  }

  /**
   * A point of open deep water out towards the edge of the map, roughly along `heading` from
   * (x, z): where trade boats vanish over the horizon and visitors appear from.
   */
  openSea(x: number, z: number, heading: number, dist = 80): { x: number; z: number } {
    const lim = this.world.half - 4;
    for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6]) {
      for (const f of [1, 0.75, 0.5]) {
        const tx = Math.max(-lim, Math.min(lim, x + Math.sin(heading + da) * dist * f)), tz = Math.max(-lim, Math.min(lim, z + Math.cos(heading + da) * dist * f));
        if (this.open(tx, tz) && this.world.heightAt(tx, tz) < -1.5) return { x: tx, z: tz };
      }
    }
    return { x: Math.max(-lim, Math.min(lim, x + Math.sin(heading) * dist)), z: Math.max(-lim, Math.min(lim, z + Math.cos(heading) * dist)) };
  }

  // ---------------- Sailing and keeping clear ----------------

  /** Every hull on the water this frame: fishing boats, settlers' canoes, trade boats and visitors. */
  traffic(): Hull[] {
    const out: Hull[] = [];
    for (const b of this.list) out.push({ x: b.x, z: b.z, heading: b.heading, half: HULL_HALF*(b.sail?1.18:1), beam: HULL_BEAM*(b.sail?1.18:1), speed: b.speed, pri: 10 + b.id, moored: b.state === 'docked' || b.state === 'unloading' || (b.state === 'netting' && b.speed < 0.3), ref: b });
    for (const a of this.arrivals) out.push({ x: a.x, z: a.z, heading: a.heading, half: HULL_HALF * 1.1, beam: HULL_BEAM * 1.1, speed: a.speed, pri: 0, moored: a.state === 'beached', ref: a });
    for (const f of this.fleets) for (const h of f()) out.push(h);
    return out;
  }

  /**
   * Sail towards (tx, tz), turning away from and slowing for hulls across the course (see
   * giveWay), easing off when facing away from the target so boats don't circle it, and never
   * moving into rocks, reefs, piers, bridges or land. `me` is this boat's entry in `traffic`.
   */
  steerTo(v: Vessel, me: Hull, tx: number, tz: number, top: number, dt: number, traffic: Hull[], turnRate = 2.5, bow = true): void {
    const want = Math.atan2(tx - v.x, tz - v.z);
    const look = BOATS.lookAhead * Math.max(v.speed, 0.8) + 0.5;
    const gw = giveWay(me, want, traffic, BOATS.clearance, look);
    const dh = wrap(want + gw.turn * 0.8 - v.heading);
    v.heading = wrap(v.heading + Math.max(-BOATS.avoidTurn * dt * 2, Math.min(BOATS.avoidTurn * dt * 2, dh * Math.min(1, dt * turnRate))));
    const target = top * gw.slow * Math.max(0.25, Math.cos(dh));
    v.speed += (target - v.speed) * Math.min(1, dt * 1.5);
    this.move(v, me, dt, traffic, bow);
  }

  /** Move a boat along its heading (sliding along obstacles), then part it from any hull it touches. */
  move(v: Vessel, me: Hull, dt: number, traffic: Hull[], bow = true): void {
    const nx = v.x + Math.sin(v.heading) * v.speed * dt, nz = v.z + Math.cos(v.heading) * v.speed * dt;
    // A boat somehow already in a blocked cell may always move (to get out).
    const stuck = !this.open(v.x, v.z);
    if (stuck || this.roomFor(nx, nz, v.heading, me.half, bow)) {
      v.x = nx;
      v.z = nz;
    } else if (this.roomFor(nx, v.z, v.heading, me.half, bow)) v.x = nx;
    else if (this.roomFor(v.x, nz, v.heading, me.half, bow)) v.z = nz;
    else v.speed *= 0.5;
    me.x = v.x;
    me.z = v.z;
    me.heading = v.heading;
    me.speed = v.speed;
    this.separate(v, me, traffic);
  }

  /** Hulls never overlap: push this boat clear of any it touches (all the way if the other is moored or has the right of way). */
  separate(v: Vessel, me: Hull, traffic: Hull[]): void {
    for (const o of traffic) {
      if (o.ref === me.ref) continue;
      const r = me.half + o.half + 0.5;
      if (Math.abs(o.x - me.x) > r || Math.abs(o.z - me.z) > r) continue;
      const gp = hullGap(me, o);
      if (gp.gap >= BOATS.minGap) continue;
      const share = o.moored ? 1 : o.pri < me.pri ? 0.75 : 0.25;
      const push = Math.min(0.25, (BOATS.minGap - gp.gap) * share);
      const nx = v.x + gp.nx * push, nz = v.z + gp.nz * push;
      if (!this.open(v.x, v.z) || this.open(nx, nz)) {
        v.x = me.x = nx;
        v.z = me.z = nz;
      }
    }
  }

  /**
   * Follow a route, easing in to its last point. Returns the index of the waypoint being sailed
   * for (path.length once arrived).
   */
  sailPath(v: Vessel, me: Hull, path: { x: number; z: number }[], idx: number, top: number, dt: number, traffic: Hull[], bow = true): number {
    while (idx < path.length && Math.hypot(path[idx].x - v.x, path[idx].z - v.z) < (idx === path.length - 1 ? 0.3 : 0.6)) idx++;
    if (idx >= path.length) return idx;
    v.stuck = v.speed < 0.15 ? (v.stuck ?? 0) + dt : 0;
    if (v.stuck > 5) {
      v.stuck = 0;
      const end = path[path.length - 1];
      const again = this.waterPath(v.x, v.z, end.x, end.z, true);
      if (again) path.splice(idx, path.length - idx, ...again);
    }
    const wp = path[idx];
    const d = Math.hypot(wp.x - v.x, wp.z - v.z);
    const sp = idx === path.length - 1 ? Math.min(top, 0.5 + d * 0.8) : top;
    this.steerTo(v, me, wp.x, wp.z, sp, dt, traffic, 2.5, bow);
    return idx;
  }

  /**
   * Moor stern first: turn round at the approach point to face out to sea (waiting while a boat
   * with the right of way swings nearby), then back gently straight onto the berth. True once moored.
   */
  berthStep(v: Vessel, me: Hull, berth: { x: number; z: number; out: number; approach: { x: number; z: number } }, dt: number, traffic: Hull[]): boolean {
    const dh = wrap(berth.out - v.heading);
    v.speed *= Math.max(0, 1 - dt * 3);
    if (Math.abs(dh) > 0.05) {
      const busy = traffic.some((o) => o.ref !== me.ref && !o.moored && o.pri < me.pri && Math.hypot(o.x - v.x, o.z - v.z) < me.half + o.half + 0.3);
      if (!busy) v.heading = wrap(v.heading + Math.sign(dh) * Math.min(Math.abs(dh), BOATS.pivotSpeed * dt));
      const e = Math.min(1, dt * 0.8);
      v.x += (berth.approach.x - v.x) * e;
      v.z += (berth.approach.z - v.z) * e;
    } else {
      v.heading = berth.out;
      const dx = berth.x - v.x, dz = berth.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.03) {
        v.x = berth.x;
        v.z = berth.z;
        v.speed = 0;
        return true;
      }
      const step = Math.min(d, Math.min(BOATS.backSpeed, 0.1 + d * 0.5) * dt);
      v.x += (dx / d) * step;
      v.z += (dz / d) * step;
    }
    me.x = v.x;
    me.z = v.z;
    me.heading = v.heading;
    return false;
  }

  /**
   * Ride the swell: rise and fall with Water.waveHeight at the hull and pitch and roll with the
   * slope of the water bow to stern and side to side, eased so the motion stays gentle.
   * @param calm share of the motion (moored boats lie in the lee of the pier)
   */
  ride(mesh: THREE.Object3D, v: Vessel, time: number, dt: number, half: number, beam: number, calm = 1): void {
    const W = this.water;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading), px = Math.cos(v.heading), pz = -Math.sin(v.heading);
    const L = half * 0.85, B = Math.max(beam * 1.4, 0.3);
    const hb = W.waveHeight(v.x + fx * L, v.z + fz * L, time), hs = W.waveHeight(v.x - fx * L, v.z - fz * L, time);
    const hp = W.waveHeight(v.x + px * B, v.z + pz * B, time), hn = W.waveHeight(v.x - px * B, v.z - pz * B, time);
    const m = BOATS.maxTilt;
    let ty = SEA_SURFACE + 0.03 + ((hb + hs + hp + hn) / 4) * BOATS.bob * calm;
    let tp = Math.max(-m, Math.min(m, ((hs - hb) / (2 * L)) * BOATS.pitch * calm));
    // Over shallows and running up a beach the hull rides on the sand under it, bow lifting with
    // the slope, never sinking through it.
    const w = this.world;
    const gb = w.heightAt(v.x + fx * L, v.z + fz * L), gs = w.heightAt(v.x - fx * L, v.z - fz * L), gm = w.heightAt(v.x, v.z);
    const ground = Math.max(gm, (gb + gs) / 2) + 0.025;
    if (ground > ty) {
      ty = ground;
      tp = Math.atan2(gs - gb, 2 * L);
    }
    const tr = Math.max(-m, Math.min(m, ((hp - hn) / (2 * B)) * BOATS.roll * calm));
    const r = v.ride;
    const e = r.init ? Math.min(1, dt * 4) : 1;
    r.init = true;
    r.y += (ty - r.y) * e;
    r.pitch += (tp - r.pitch) * e;
    r.roll += (tr - r.roll) * e;
    mesh.position.set(v.x, r.y, v.z);
    mesh.rotation.set(r.pitch, v.heading, r.roll, 'YXZ');
  }

  // ---------------- Settlers ----------------

  private arrivals: Arrival[] = [];

  /** Position of the first canoe still at sea (for the camera during the opening). */
  get arrivalPos(): { x: number; z: number } | null {
    const a = this.arrivals.find((x) => x.state === 'sail' && !x.raid);
    return a ? { x: a.x, z: a.z } : null;
  }

  /** Settlers still on their way (not yet landed). */
  get arriving(): number {
    return this.arrivals.filter((a) => a.state === 'sail' && !a.raid).reduce((s, a) => s + a.genders.length, 0);
  }

  /**
   * Send a canoe of settlers in from the open sea to the main island's shore nearest `to`.
   * Returns the landing point (for the camera), or null if no shore was found.
   */
  sendSettlers(genders: ('m' | 'f')[], to: { x: number; z: number }, onLand?: (people: Islander[]) => void, raid = false): { x: number; z: number } | null {
    const w = this.world;
    const N = w.N;
    this.refreshNav();
    // Landing: the water cell next to a main-island beach closest to the destination (on the sea,
    // never an inland lake the canoe can't reach).
    let best = -1, bestLand = -1, bd = Infinity;
    for (let i = 0; i < N * N; i++) {
      if (!this.nav[i] || !w.isSea(i)) continue;
      const cx = i % N, cz = (i / N) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!w.inBounds(cx + dx, cz + dz)) continue;
        const j = w.idx(cx + dx, cz + dz);
        if (w.layer[j] !== 1 || w.isle[j] !== 1 || w.occ[j] || w.blocked(j)) continue;
        const d = Math.hypot(w.centerX(cx) - to.x, w.centerZ(cz) - to.z) - w.sandy[j] * 4;
        if (d < bd) {
          bd = d;
          best = i;
          bestLand = j;
        }
      }
    }
    if (best < 0) return null;
    const lx = w.centerX(best % N), lz = w.centerZ((best / N) | 0);
    const land = { x: w.centerX(bestLand % N), z: w.centerZ((bestLand / N) | 0) };
    // Start far out at sea, beyond the reef, on the side facing the landing: deep open water with
    // a way through to the beach (never on another island, or the canoe would cross the land).
    const head = Math.atan2(lx - to.x, lz - to.z), lim = w.half - 4;
    let sx = lx + Math.sin(head) * 3, sz = lz + Math.cos(head) * 3, route: { x: number; z: number }[] | null = null;
    seek: for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
      for (const f of [45, 32, 20]) {
        const tx = Math.max(-lim, Math.min(lim, lx + Math.sin(head + da) * f)), tz = Math.max(-lim, Math.min(lim, lz + Math.cos(head + da) * f));
        const ti = w.cellIndexAt(tx, tz);
        if (ti < 0 || !this.nav[ti] || !w.isSea(ti) || w.heightAt(tx, tz) > -1) continue;
        route = this.waterPath(tx, tz, lx, lz, false);
        if (route) { sx = tx; sz = tz; break seek; }
      }
    }
    const path = this.stopAtEdge(route ?? [{ x: lx, z: lz }], land);
    const mesh = new THREE.Group();
    const hull = new THREE.Mesh(this.geos[0], raid ? this.raidHullMat : this.hullMat);
    mesh.add(hull, hullShadow(hull.geometry));
    const rowers: CanoePassenger[] = [];
    genders.forEach((gender, k) => {
      const r = new CanoePassenger(gender, BOAT_SCALE * 1.1, this.paddleGeo);
      const seat = k === 0 ? BOW_SEAT : CANOE_SEAT;
      r.position.set(0, seat.y, seat.z);
      if (k % 2) r.scale.x = -1;
      mesh.add(r);
      rowers.push(r);
    });
    mesh.scale.setScalar(BOAT_SCALE * 1.1);
    mesh.position.set(sx, 0.03, sz);
    this.group.add(mesh);
    this.arrivals.push({ mesh, rowers, path, idx: 0, x: sx, z: sz, heading: Math.atan2(lx - sx, lz - sz), speed: 0, ride: newRide(), wakeAcc: 0, genders, land, state: 'sail', timer: 0, phase: 0, onLand, raid });
    return { x: lx, z: lz };
  }

  /**
   * End a landing course where the water is still deep enough to float the canoe, its bow just
   * touching the shore, rather than at the last water cell (whose middle may already be sand).
   */
  private stopAtEdge(path: { x: number; z: number }[], land: { x: number; z: number }): { x: number; z: number }[] {
    const w = this.world, afloat = (x: number, z: number) => w.heightAt(x, z) < SEA_SURFACE - 0.08;
    const line = [...path, land];
    // Back from the shore along the course: the first point the hull would float is the water's edge,
    // and the canoe's middle stops a bow's length short of it.
    let need = HULL_HALF * 1.1 * 0.8, found = false;
    for (let k = line.length - 1; k > 0; k--) {
      const a = line[k - 1], b = line[k], len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = len; s >= 0; s -= 0.05) {
        const t = len > 0 ? s / len : 0, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (!found) { found = afloat(x, z); continue; }
        if ((need -= 0.05) > 0) continue;
        return [...path.slice(0, k), { x, z }];
      }
    }
    return path;
  }

  private stepArrivals(dt: number, time: number, traffic: Hull[]): void {
    const half = HULL_HALF * 1.1, beam = HULL_BEAM * 1.1;
    for (const a of this.arrivals.slice()) {
      if (a.state === 'sail') {
        const me = traffic.find((h) => h.ref === a)!;
        const end = a.path[a.path.length - 1];
        const left = Math.hypot(end.x - a.x, end.z - a.z);
        // Not getting any closer for a while (caught on something): glide straight in to the beach.
        if (left < (a.best ?? Infinity) - 0.25) { a.best = left; a.stall = 0; }
        else a.stall = (a.stall ?? 0) + dt;
        if ((a.stall ?? 0) > 5) a.glide = true;
        if (a.glide) {
          const want = Math.atan2(end.x - a.x, end.z - a.z);
          let turn = want - a.heading;
          while (turn > Math.PI) turn -= Math.PI * 2;
          while (turn < -Math.PI) turn += Math.PI * 2;
          a.heading += turn * Math.min(1, dt * 2.5);
          a.speed = Math.min(1.4, a.speed + dt * 1.5);
          const step = Math.min(left, a.speed * dt);
          a.x += Math.sin(want) * step;
          a.z += Math.cos(want) * step;
          if (left < 0.15) a.idx = a.path.length;
        } else {
          // No bow check: the canoe runs up onto the beach at the end.
          a.idx = this.sailPath(a, me, a.path, a.idx, 2.6, dt, traffic, false);
        }
        if (a.idx >= a.path.length) {
          // Landed: the canoe rests at the water's edge, bow to the shore, and the settlers step ashore.
          a.state = 'beached';
          a.heading = Math.atan2(a.land.x - a.x, a.land.z - a.z);
          a.timer = BEACHED_SECONDS;
          a.speed = 0;
          this.sfx('splash', a.x, a.z);
          // Raiders stay with their canoe (they grab what they can and are gone).
          if (a.raid) { a.onLand?.([]); continue; }
          for (const r of a.rowers) r.dispose();
          a.rowers.length = 0;
          const people = a.genders.map((g, k) => this.colony.spawn(g, a.land.x + (k - (a.genders.length - 1) / 2) * 0.5, a.land.z));
          a.onLand?.(people);
        } else {
          a.phase += dt * 3.2 * Math.min(1, a.speed / 1.5 + 0.2);
          this.fx.wake(a, dt, half, beam, 2.6);
        }
      } else {
        a.timer -= dt;
        if (a.timer <= 0) {
          for (const r of a.rowers) r.dispose();
          this.group.remove(a.mesh);
          for (const m of a.fading ?? []) m.dispose();
          this.arrivals = this.arrivals.filter((x) => x !== a);
          continue;
        }
        // Its work done, the canoe fades away.
        if (a.timer < FADE_SECONDS) {
          if (!a.fading) {
            a.fading = [];
            a.mesh.traverse((o) => {
              const m = o as THREE.Mesh;
              if (!m.isMesh || m.name === 'softShadow') return;
              const mat = (m.material as THREE.Material).clone();
              mat.transparent = true;
              m.material = mat;
              a.fading!.push(mat);
            });
          }
          for (const m of a.fading) m.opacity = Math.max(0, a.timer / FADE_SECONDS);
        }
      }
      // Afloat at the water's edge once landed, rocking gently.
      this.ride(a.mesh, a, time, dt, half, beam, a.state === 'sail' ? 1 : 0.4);
      a.rowers.forEach((r, k) => r.stroke(a.phase + k * 0.7, false, 0));
    }
  }

  // ---------------- Fishing fleet ----------------

  update(dt: number, time: number): void {
    this.clock += dt;
    const traffic = this.traffic();
    this.stepArrivals(dt, time, traffic);
    // Boat construction at jetties.
    for (const j of this.bld.of('jetty')) {
      if (j.boatBuild > 0) {
        j.boatBuild += dt;
        if (j.boatBuild >= JETTY.boatBuildSeconds) {
          j.boatBuild = 0;
          this.spawn(j, j.boatSail);
          this.sfx('complete', j.dockX, j.dockZ);
        }
      }
    }
    // Remove boats of demolished jetties.
    for (const b of this.list.slice()) {
      if (!this.bld.byId(b.jetty) || this.bld.byId(b.jetty)?.ruined) {
        if (b.crew) this.colony.disembark(b.crew, 0, b.x, b.z);
        this.group.remove(b.mesh);
        this.nets.remove(b.net);
        b.net.dispose();
        b.seats.m.dispose();
        b.seats.f.dispose();
        this.list = this.list.filter((x) => x !== b);
      }
    }
    for (const b of this.list) {
      const me = traffic.find((h) => h.ref === b);
      if (me) this.step(b, me, dt, time, traffic);
    }
    this.wildlife.boats = this.list.filter((b) => b.state !== 'docked').map((b) => ({ x: b.x, z: b.z }));
    this.fx.update(dt);
  }

  private cast(b: Boat): void {
    b.state = 'netting';
    b.timer = JETTY.netSeconds;
    b.rippleT = BOATS.rippleEvery * 0.5;
    // Commit to a throwing arm even if the school crosses the bow mid-cast.
    const s = b.school;
    b.net.side = s && Math.cos(b.heading) * (s.x - b.x) - Math.sin(b.heading) * (s.z - b.z) < 0 ? -1 : 1;
  }

  private netSplash(b: Boat): void {
    const { x, z } = b.net.position;
    const radius = b.sail ? 1.08 : 0.95;
    this.sfx('splash', x, z);
    this.water.disturb(x, z, 0.13);
    for (let k = 0; k < 20; k++) {
      const a = k * Math.PI / 10 + Math.random() * 0.15;
      const dx = Math.cos(a), dz = Math.sin(a);
      this.fx.splash.spawn(x + dx * radius, SEA_SURFACE, z + dz * radius, dx * 0.46, 0.7 + Math.random(), dz * 0.46, 0.55, 0.14);
    }
  }

  /** Trip over: head for the jetty with the catch. */
  private goHome(b: Boat, j: Building): void {
    b.onTrip = false;
    b.fishTime = 0;
    b.school = null;
    const { approach } = this.berth(j, this.slot(b, j));
    b.path = this.waterPath(b.x, b.z, approach.x, approach.z, true) ?? [approach];
    b.idx = 0;
    b.state = 'return';
    b.mooring = false;
  }

  /** Release the berth and catch together, once the net is on the pier. */
  private landCatch(b: Boat, j: Building): void {
    const crew = b.crew, fish = b.catch;
    b.state = 'docked';
    b.mooring = false;
    b.rower.visible = false;
    b.crew = null;
    b.catch = 0;
    if (!crew) return;
    if (fish > 0) this.bld.recordProgress?.('harvest');
    const amount = Math.round(fish * catchFactor(j, this.bld.byId(crew.home)));
    this.colony.disembark(crew, amount, j.door.x, j.door.z);
    if (fish > 0 && Math.random() < PEARLS.fishChance) this.onPearl?.(crew, j.door.x, j.door.z);
  }

  private step(b: Boat, me: Hull, dt: number, time: number, traffic: Hull[]): void {
    const j = this.bld.byId(b.jetty)!;
    if (b.onTrip) b.fishTime -= dt;
    if (this.storm && (b.state === 'out' || b.state === 'netting')) this.goHome(b, j);
    let moving = false, landed = false;
    if (b.state === 'out' || b.state === 'return') {
      if (b.state === 'return' && b.mooring) {
        if (this.berthStep(b, me, this.berth(j, this.slot(b, j)), dt, traffic)) {
          b.state = 'unloading';
          b.timer = b.catch > 0 ? UNLOAD_SECONDS : 0;
          b.path = null;
        }
      } else if (!b.path || b.idx >= b.path.length) {
        if (b.state === 'out') {
          // On the grounds: the five minutes start with the first cast.
          if (!b.onTrip) {
            b.onTrip = true;
            b.fishTime = JETTY.fishingSeconds;
          }
          this.cast(b);
        } else b.mooring = true;
      } else {
        b.idx = this.sailPath(b, me, b.path, b.idx, JETTY.boatSpeed, dt, traffic);
        moving = true;
      }
    } else if (b.state === 'netting') {
      // Keep station on the school, paddling gently with the net out.
      const st = this.station(b);
      const d = Math.hypot(st.x - b.x, st.z - b.z);
      if (d > 0.6) this.steerTo(b, me, st.x, st.z, JETTY.followSpeed * Math.min(1, d / 2), dt, traffic, 1.2);
      else {
        b.speed *= Math.max(0, 1 - dt * 2);
        this.move(b, me, dt, traffic);
      }
      moving = b.speed > 0.15;
      const contact = JETTY.netSeconds - LAND_SECONDS;
      landed = b.timer > contact && b.timer - dt <= contact;
      b.timer -= dt;
      // Ripples spread round the hull and the net while the boat lies still.
      b.rippleT -= dt;
      if (b.rippleT <= 0 && b.speed < 0.5) {
        b.rippleT = BOATS.rippleEvery * (0.8 + Math.random() * 0.4);
        this.fx.ring(b.x, b.z, HULL_HALF * 0.8, HULL_HALF * 1.45, 1.9, 0.055);
        if (b.timer < contact && b.timer > 2.8 && Math.random() < 0.6) {
          const n = b.net.position;
          this.fx.ring(n.x + (Math.random() - 0.5), n.z + (Math.random() - 0.5), 0.15, 0.9, 1.6, 0.25);
        }
      }
      if (b.timer <= 0) {
        // Haul in: the catch comes aboard (up to what the hold takes).
        const s = b.school;
        const n = castYield(b);
        if (s) s.stock -= n;
        b.catch += n;
        this.sfx('splash', b.x, b.z);
        if (b.fishTime <= 0 || b.catch >= holdCapacity(b.sail)) this.goHome(b, j);
        else {
          // Fished out: move on to another school if there is one (else keep casting here).
          if (!s || s.stock < 4) b.school = this.chooseSchool(b) ?? s;
          const st2 = this.station(b);
          const hop = Math.hypot(st2.x - b.x, st2.z - b.z) > JETTY.rehop ? this.waterPath(b.x, b.z, st2.x, st2.z) : null;
          if (hop) {
            b.path = hop;
            b.idx = 0;
            b.state = 'out';
          } else this.cast(b);
        }
      }
    } else {
      if (b.state === 'unloading') {
        b.timer -= dt;
        if (b.timer <= 0) this.landCatch(b, j);
      }
      // Docked (follows the berth if the jetty is moved).
      const at = this.berth(j, this.slot(b, j));
      b.speed = 0;
      b.x = at.x;
      b.z = at.z;
      b.heading = at.out;
    }
    if (moving) this.fx.wake(b, dt, HULL_HALF*(b.sail?1.18:1), HULL_BEAM*(b.sail?1.18:1), JETTY.boatSpeed);
    else b.wakeAcc = 0;
    this.ride(b.mesh, b, time, dt, HULL_HALF*(b.sail?1.18:1), HULL_BEAM*(b.sail?1.18:1), b.state === 'docked' || b.mooring ? BOATS.mooredSway : 1);
    b.paddlePhase += dt * (b.state === 'docked' || b.mooring ? 0 : b.state === 'netting' ? Math.min(3, b.speed * 3) : 3);
    if (b.crew) {
      const casting = b.state === 'netting';
      const docking = b.catch > 0 && (b.mooring || b.state === 'unloading');
      const elapsed = JETTY.netSeconds - b.timer;
      const reach = casting
        ? elapsed < LAND_SECONDS ? Math.sin(Math.PI * elapsed / LAND_SECONDS)
          : b.timer < 2.8 ? 0.48 - 0.43 * Math.cos(2 * Math.PI * b.timer) : 0.26
        : 0.5 + 0.45 * Math.sin(time * 4);
      const turn = docking ? Math.PI : casting ? 1.04 + 0.21 * reach : 0;
      b.rower.rotation.y = THREE.MathUtils.damp(b.rower.rotation.y, b.net.side * turn, 6, dt);
      b.seats[b.crew.gender].stroke(b.paddlePhase, casting || docking, reach);
    } else b.rower.rotation.y = 0;
    const haul = b.state === 'netting' ? castYield(b) : 0;
    const finalCast = b.fishTime <= b.timer || b.catch + haul >= holdCapacity(b.sail);
    b.net.update(b, dt, time, this.water, haul, finalCast);
    if (landed && b.state === 'netting' && b.timer < JETTY.netSeconds) this.netSplash(b);
  }

  /** Canoes out netting fish (stirred-up fish draw pelicans). */
  fishing(): { x: number; z: number }[] {
    return this.list.filter((b) => b.state === 'netting').map((b) => ({ x: b.x, z: b.z }));
  }

  positions(): { x: number; z: number }[] {
    return this.list.map((b) => ({ x: b.x, z: b.z }));
  }

  /** Restore boats for a jetty from a save. */
  restore(j: Building, count: number, sails?: boolean[]): void {
    for (let k = 0; k < count; k++) this.spawn(j, sails?.[k] ?? (k % 2 === 1));
  }
}
