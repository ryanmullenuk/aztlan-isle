import { clearWaterMove } from './WaterObstacles';
import * as THREE from 'three';
import { GeoBuilder, M, P } from '../render/GeoBuilder';
import { patchStylised, underwater } from '../render/materials';
import { View } from '../render/View';
import { RNG } from '../world/rng';
import { World } from '../world/World';
import { SEA_SURFACE } from '../water/Water';

/** Model: nose at +z (0.51), tail fin tip at about -0.62; one unit long before scaling. */
const NOSE = 0.42;
const BODY_LEN = 0.95;
const GREY = new THREE.Color(0x536985), BELLY = new THREE.Color(0xe3dccc), DARK = new THREE.Color(0x263851), EYE = new THREE.Color(0x101418);

/** Countershaded: grey above, cream below, the line between them softly ragged. */
function shade(p: THREE.Vector3, n: THREE.Vector3): THREE.Color {
  const ripple = Math.sin(p.z * 87 + Math.abs(p.x) * 38);
  const cream = 1 - THREE.MathUtils.smoothstep(n.y + 0.12 * ripple, -0.55, -0.08);
  const blue = GREY.clone().multiplyScalar(0.76 + Math.max(n.y, 0) * 0.54 + ripple * 0.07);
  return blue.lerp(BELLY, cream);
}

/** A closed, gently rounded fin, retaining a few broad low-poly facets. */
function fin(a: THREE.Vector3, b: THREE.Vector3, tip: THREE.Vector3, t = 0.008): THREE.BufferGeometry {
  const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(tip, a)).normalize();
  tip = tip.clone().lerp(a.clone().add(b).multiplyScalar(0.5), -0.1);
  const corners = [a, b, tip], edge: THREE.Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const p = corners[i], prev = corners[(i + 2) % 3], next = corners[(i + 1) % 3];
    const round = i === 2 ? 0.32 : 0.12;
    const start = p.clone().lerp(prev, round), end = p.clone().lerp(next, round);
    for (let j = 0; j <= 3; j++) {
      const u = j / 3;
      edge.push(start.clone().multiplyScalar((1-u)*(1-u)).addScaledVector(p, 2*u*(1-u)).addScaledVector(end, u*u));
    }
  }
  // Bow the leading edge and scoop the trailing edge into a swept tip.
  const sweep = a.clone().sub(b);
  for (const [i, amount] of [[12, 0.15], [8, 0.11]] as const) {
    const mid = edge[i - 1].clone().lerp(edge[i % edge.length], 0.5).addScaledVector(sweep, amount);
    edge.splice(i, 0, mid);
  }
  const centre = a.clone().add(b).add(tip).multiplyScalar(1/3);
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  for (let i = 0; i < edge.length; i++) {
    const p = edge[i], q = edge[(i+1)%edge.length];
    const pf = p.clone().addScaledVector(normal, t*0.25), qf = q.clone().addScaledVector(normal, t*0.25);
    const pb = p.clone().addScaledVector(normal, -t*0.25), qb = q.clone().addScaledVector(normal, -t*0.25);
    tri(centre.clone().addScaledVector(normal, t), pf, qf);
    tri(centre.clone().addScaledVector(normal, -t), qb, pb);
    tri(pf, pb, qb); tri(pf, qb, qf);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A low-poly scalloped hammerhead: a faceted, tapering body lofted through rounded sections,
 * the flat, broad cephalofoil with an eye at each end, a tall swept dorsal fin, long pectorals,
 * the small second dorsal, pelvic and anal fins, and the long upper lobe of the tail.
 */
export function hammerheadGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  // Body sections: z, half width, half height, centre height.
  const S: [number, number, number, number][] = [
    [0.43, 0.045, 0.035, 0.0], [0.34, 0.075, 0.07, 0.0], [0.2, 0.098, 0.095, 0.004], [0.06, 0.1, 0.1, 0.006],
    [-0.08, 0.085, 0.088, 0.004], [-0.2, 0.062, 0.068, 0.0], [-0.31, 0.038, 0.045, 0.0], [-0.4, 0.022, 0.028, 0.004], [-0.46, 0.014, 0.02, 0.008],
  ];
  const R = 18, pos: number[] = [];
  const ring = (k: number) => {
    const [z, w, h, y0] = S[k];
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < R; i++) {
      const a = (i / R) * Math.PI * 2 + Math.PI / R;
      // Flatter underneath, a ridge along the back.
      const sy = Math.sin(a);
      pts.push(new THREE.Vector3(Math.cos(a) * w, y0 + sy * h * (sy < 0 ? 0.8 : 1.05), z));
    }
    return pts;
  };
  for (let k = 0; k < S.length - 1; k++) {
    const A = ring(k), B = ring(k + 1);
    for (let i = 0; i < R; i++) {
      const i2 = (i + 1) % R;
      for (const [p, q, r] of [[A[i], B[i], B[i2]], [A[i], B[i2], A[i2]]]) pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    }
  }
  // Close the tail end.
  const T = ring(S.length - 1), tc = new THREE.Vector3(0, S[S.length - 1][3], S[S.length - 1][0] - 0.01);
  for (let i = 0; i < R; i++) { const p = T[i], q = T[(i + 1) % R]; pos.push(p.x, p.y, p.z, tc.x, tc.y, tc.z, q.x, q.y, q.z); }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.computeVertexNormals();
  b.add(body, { facet: true, color: shade });
  // Loft the hammer through oval sections. The leading scallops, recessed
  // trailing edge and thicker eye lobes share one continuous skin.
  // Distance from centre, leading z, trailing z, thickness radius.
  const wing = [
    [0, .504, .314, .054], [.036, .52, .329, .046], [.064, .516, .374, .035],
    [.091, .495, .406, .026], [.125, .506, .414, .022], [.159, .485, .409, .024],
    [.184, .49, .401, .031], [.205, .474, .411, .03], [.215, .46, .425, .02],
    [.218, .446, .441, .003],
  ];
  const stations = [...wing.slice(1).reverse().map(([x,f,r,h]) => [-x,f,r,h]), ...wing];
  const skin: number[] = [], index: number[] = [];
  const steps = 12;
  for (const [x, front, rear, h] of stations) {
    for (let j = 0; j < steps; j++) {
      const a = j * 2 * Math.PI / steps;
      skin.push(x, h * Math.sin(a), (front + rear + (front - rear) * Math.cos(a)) * .5);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < steps; j++) {
    const a = i * steps + j, b = i * steps + (j + 1) % steps;
    index.push(a, a + steps, b, b, a + steps, b + steps);
  }
  const end = (stations.length - 1) * steps;
  for (let i = 1; i < steps - 1; i++) index.push(0, i, i+1, end, end+i+1, end+i);
  const hammer = new THREE.BufferGeometry();
  hammer.setAttribute('position', new THREE.Float32BufferAttribute(skin, 3));
  hammer.setIndex(index);
  hammer.computeVertexNormals();
  b.add(hammer, { color: shade });
  for (const side of [-1, 1]) {
    b.add(P.sphere(0.03, 1), { color: shade }, M.t(side * 0.188, 0, 0.447, 0, 0, 0, 1, 1, 1.35));
    b.add(P.sphere(0.017, 1), { color: EYE }, M.t(side * 0.211, 0.003, 0.448));
    b.add(P.sphere(0.004, 0), { color: 0xb2d3dc }, M.t(side * 0.225, 0.01, 0.452));
    b.add(P.sphere(1, 0), { color: DARK }, M.t(side * 0.018, -0.047, 0.45, 0, side * 0.25, 0, 0.024, 0.004, 0.006));
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const finCol = (p: THREE.Vector3) => (p.y > 0.24 || p.y < -0.2 ? DARK : GREY.clone().multiplyScalar(0.92));
  // Tall first dorsal, swept back.
  b.add(fin(v(0, 0.074, 0.14), v(0, 0.066, -0.084), v(0, 0.31, -0.136), 0.01), { facet: true, color: finCol });
  b.add(fin(v(0, 0.05, -0.25), v(0, 0.04, -0.31), v(0, 0.11, -0.34)), { facet: true, color: finCol });
  // Long pectorals, angled down and back.
  for (const s of [-1, 1]) {
    b.add(fin(v(s * 0.07, -0.05, 0.16), v(s * 0.08, -0.05, 0.04), v(s * 0.293, -0.108, -0.102), 0.008), { facet: true, color: (p) => (Math.abs(p.x) > 0.24 ? DARK : GREY) });
    b.add(fin(v(s * 0.035, -0.05, -0.17), v(s * 0.03, -0.045, -0.22), v(s * 0.09, -0.11, -0.25), 0.006), { facet: true, color: GREY });
  }
  b.add(fin(v(0, -0.04, -0.27), v(0, -0.035, -0.32), v(0, -0.1, -0.34), 0.006), { facet: true, color: GREY });
  // Close the notch at the tail stock even at maximum lateral flex.
  b.add(P.sphere(1,1), {color:shade}, M.t(0,.012,-.46,0,0,0,.015,.024,.064));
  // The tail: a long upper lobe and a short lower one.
  b.add(fin(v(0, 0.012, -0.39), v(0, 0.02, -0.51), v(0, 0.27, -0.656), 0.009), { facet: true, color: finCol });
  b.add(fin(v(0, -0.004, -0.4), v(0, 0.018, -0.51), v(0, -0.138, -0.565), 0.008), { facet: true, color: finCol });
  // Follow the taper of the neck so all five slits meet the flank.
  for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
    const z = 0.284 - k * 0.022;
    const width = 0.096 - Math.max(0, z - 0.2) * 0.16;
    b.add(P.sphere(1, 0), { color: DARK }, M.t(side * width, 0, z, -0.23, 0, 0, 0.004, 0.036, 0.0035));
  }
  return b.build();
}

/** Hammerhead material: the body bends in a travelling wave and curves into turns (per shark). */
export function sharkMaterial(): THREE.MeshStandardMaterial {
  const mat = patchStylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, transparent: false, opacity: 1 }), 0.08);
  // Real opaque geometry is rendered before the ocean, exactly like the whales.
  // Retain its own depth so the body occludes its fins and rocks occlude the shark.
  mat.depthWrite = true;
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 iSwim;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // 0 at the head, 1 at the tail: each slice of the body follows the one ahead of it.
          float s = clamp((${NOSE.toFixed(2)} - position.z) / ${BODY_LEN.toFixed(2)}, 0.0, 1.2);
          // Flexible rear body, with the broad hammer leading a small counterstroke.
          float beat = iSwim.x + 0.12 * sin(2.0 * iSwim.x);
          float phase = beat - s * 4.65;
          float wave = sin(phase);
          float drive = iSwim.y * wave + iSwim.z;
          transformed.x += s * s * drive - 0.055 * iSwim.y * sin(beat + 0.8);
          float slope = (2.0 * s * drive - 4.65 * s * s * iSwim.y * cos(phase)) / ${BODY_LEN.toFixed(2)};
          transformed.z += position.x * slope;
          // The outer pectorals trim slightly as the shark banks.
          float wing = smoothstep(0.10, 0.30, abs(position.x)) * (1.0 - smoothstep(0.18, 0.32, position.z));
          transformed.y += wing * (position.x * iSwim.z * 0.5 + 0.007 * wave);
        }`);
  };
  mat.customProgramCacheKey = () => 'hammerhead-v6-sculling';
  return underwater(mat, SEA_SURFACE);
}

interface Shark {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  turn: number;
  phase: number;
  scale: number;
  pod: number;
  slot: number;
  /** Clock for its slow rise and fall through the water. */
  depthT: number;
  pitch: number;
  /** Its way round obstacles (offset from the goal; NaN: boxed in), re-planned a few times a second. */
  plan?: number;
  planT?: number;
}

type PodState = 'cruise' | 'circle' | 'chase' | 'leave';
interface Pod {
  home: { x: number; z: number };
  state: PodState;
  timer: number;
  /** Where the pod is heading (cruise / leave), the circle it rings (centre, radius, way round, angle). */
  tx: number;
  tz: number;
  cx: number;
  cz: number;
  cr: number;
  dir: number;
  ang: number;
  /** The fish school it is after while chasing. */
  prey: { x: number; z: number } | null;
  scareT: number;
}

/** What the sharks need from the reef fish: where the schools are, and a way to scatter them. */
export interface SharkPrey {
  schools: { x: number; z: number }[];
  scatter(x: number, z: number, r: number): void;
}

/**
 * Scalloped hammerheads cruising over the reefs in small groups: patrolling between reefs, now and
 * then circling slowly over one, darting after a school of reef fish (which scatter before them) and
 * swimming off into open water before coming back. Their bodies bend in a wave from the head to the
 * tail and curve into each turn. Off screen they keep swimming but aren't drawn.
 */
export class Sharks {
  onStrike?: (x: number, z: number, heading: number) => void;
  readonly group = new THREE.Group();
  readonly sharks: Shark[] = [];
  readonly pods: Pod[] = [];
  private mesh: THREE.InstancedMesh;
  private swim: THREE.InstancedBufferAttribute;
  private rng: RNG;

  constructor(private world: World, reefs: { x: number; z: number; r: number }[], private prey: SharkPrey) {
    this.rng = new RNG(world.seed * 71 + 5);
    const rng = this.rng;
    // Homes: reefs in water deep enough to swim over, well apart.
    const homes = reefs.filter((r) => this.deep(r.x, r.z, -1.1)).sort(() => rng.next() - 0.5);
    for (const h of homes) {
      if (this.pods.length >= 3) break;
      if (this.pods.some((p) => Math.hypot(p.home.x - h.x, p.home.z - h.z) < 25)) continue;
      this.pods.push({ home: { x: h.x, z: h.z }, state: 'cruise', timer: rng.range(4, 10), tx: h.x, tz: h.z, cx: h.x, cz: h.z, cr: 2.5, dir: 1, ang: 0, prey: null, scareT: 0 });
      const n = rng.int(3, 4);
      for (let k = 0; k < n; k++) {
        const scale = rng.range(1.15, 1.5);
        let x = 0, z = 0, placed = false;
        for (let attempt = 0; attempt < 80; attempt++) {
          const a = rng.range(0, Math.PI * 2), r = rng.range(1.8, 5);
          x = h.x + Math.cos(a) * r; z = h.z + Math.sin(a) * r;
          if (this.clearWater(x, z, scale * 0.72) && this.sharks.every(o => Math.hypot(o.x-x, o.z-z) > (o.scale+scale)*0.72 + 0.15)) { placed = true; break; }
        }
        if (!placed) continue;
        this.sharks.push({ x, y: this.swimY(x, z), z, heading: rng.range(0, Math.PI * 2), speed: 0.8, turn: 0, phase: rng.range(0, 6), scale, pod: this.pods.length - 1, slot: k, pitch: 0, depthT: rng.range(0, 100) });
      }
    }
    const geo = hammerheadGeometry();
    const n = Math.max(1, this.sharks.length);
    this.swim = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.swim.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iSwim', this.swim);
    this.mesh = new THREE.InstancedMesh(geo, sharkMaterial(), n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0;
    // Submerged silhouettes do not need a mismatched, undeformed shadow mesh.
    this.mesh.castShadow = false;
    this.mesh.name = 'hammerheads';
    this.mesh.count = 0;
    this.group.add(this.mesh);
  }

  /** Sea deep enough to swim in (open water, floor below `y`; never an inland lake). */
  private deep(x: number, z: number, y = -1.05): boolean {
    const w = this.world, i = w.cellIndexAt(x, z);
    return i >= 0 && w.isSea(i) && Number.isNaN(w.riverY[i]) && !w.canal[i] && !w.blockFixed[i] && w.heightAt(x, z) < y;
  }

  /** Conservative footprint includes the hammer, tail swing and rounded fins. */
  private clearWater(x: number, z: number, radius: number): boolean {
    if (!this.deep(x, z) || !clearWaterMove(this.world,x,z,x,z,radius)) return false;
    const w = this.world, [cx, cz] = w.cellOf(x, z), reach = Math.ceil(radius + 0.71);
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      const xx = cx + dx, zz = cz + dz;
      if (Math.hypot(w.centerX(xx)-x, w.centerZ(zz)-z) > radius + 0.71) continue;
      if (!w.inBounds(xx, zz)) return false;
      const i = w.idx(xx, zz);
      if (w.blockFixed[i] || !this.deep(w.centerX(xx), w.centerZ(zz))) return false;
    }
    return true;
  }

  private clearPath(s: Shark, x: number, z: number, predict = false): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(x-s.x, z-s.z)/0.3));
    for (let k = 1; k <= steps; k++) {
      const f = k/steps, px = s.x+(x-s.x)*f, pz = s.z+(z-s.z)*f;
      if (!this.clearWater(px, pz, s.scale*0.72)) return false;
      for (const o of this.sharks) {
        if (o === s) continue;
        const time = predict ? f * 0.65 : 0;
        const ox = o.x + Math.sin(o.heading)*o.speed*time, oz = o.z + Math.cos(o.heading)*o.speed*time;
        if (Math.hypot(px-ox, pz-oz) < (s.scale+o.scale)*0.72 + 0.08) return false;
      }
    }
    return true;
  }

  /**
   * Cruising depth: down in the water, each shark rising and sinking slowly on its own rhythm
   * (now and then high enough for the fin to show faintly, mostly well under), never on the floor.
   */
  private swimY(x: number, z: number, wander = 0): number {
    const bed = this.world.heightAt(x, z);
    const want = -1.15 + 0.35 * wander;
    return THREE.MathUtils.clamp(want, bed + 0.32, -0.72);
  }

  /** A point in deep water near (x, z), within r. */
  private spot(x: number, z: number, r0: number, r1: number): { x: number; z: number } | null {
    for (let k = 0; k < 24; k++) {
      const a = this.rng.range(0, Math.PI * 2), d = this.rng.range(r0, r1);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (this.deep(px, pz, -1.1)) return { x: px, z: pz };
    }
    return null;
  }

  private podCentre(k: number): { x: number; z: number } {
    let x = 0, z = 0, n = 0;
    for (const s of this.sharks) if (s.pod === k) { x += s.x; z += s.z; n++; }
    return { x: x / Math.max(1, n), z: z / Math.max(1, n) };
  }

  private think(p: Pod, k: number, dt: number): void {
    p.timer -= dt;
    const c = this.podCentre(k);
    if (p.state === 'chase' && p.prey) {
      // Keep after the school as it scatters.
      const school = this.prey.schools.reduce((best, s) => (Math.hypot(s.x - c.x, s.z - c.z) < Math.hypot(best.x - c.x, best.z - c.z) ? s : best), p.prey);
      p.prey = school;
      p.tx = school.x;
      p.tz = school.z;
      p.scareT -= dt;
      const hunter = this.sharks.find(s => s.pod === k && Math.hypot(school.x - s.x, school.z - s.z) < 5);
      if (p.scareT <= 0 && hunter) {
        this.prey.scatter(hunter.x, hunter.z, 3.2);
        this.onStrike?.(school.x, school.z, hunter.heading);
        p.scareT = 0.4;
      }
    }
    if (p.state === 'circle') p.ang += (p.dir * 0.45 * dt) / Math.max(1.5, p.cr) * 2.2;
    const arrived = Math.hypot(p.tx - c.x, p.tz - c.z) < 2;
    if (p.timer > 0 && !(arrived && (p.state === 'cruise' || p.state === 'leave'))) return;
    // Next thing to do.
    const fromHome = Math.hypot(c.x - p.home.x, c.z - p.home.z);
    const near = this.prey.schools.filter((s) => Math.hypot(s.x - c.x, s.z - c.z) < 16 && this.deep(s.x, s.z, -0.8));
    const r = this.rng.next();
    if (p.state === 'chase') {
      // After the chase they swim off out into open water.
      const away = this.spot(c.x, c.z, 14, 26) ?? this.spot(p.home.x, p.home.z, 6, 14);
      p.state = 'leave';
      if (away) { p.tx = away.x; p.tz = away.z; }
      p.timer = 25;
    } else if (near.length && r < 0.35 && fromHome < 30) {
      p.state = 'chase';
      p.prey = near[Math.floor(this.rng.next() * near.length)];
      p.timer = this.rng.range(5, 8);
      p.scareT = 0;
    } else if (r < 0.7 && this.deep(c.x, c.z, -1.0)) {
      p.state = 'circle';
      p.cx = c.x;
      p.cz = c.z;
      p.cr = this.rng.range(2.2, 3.6);
      p.dir = this.rng.chance(0.5) ? 1 : -1;
      p.ang = this.rng.range(0, Math.PI * 2);
      p.timer = this.rng.range(12, 22);
    } else {
      // Patrol to another spot round home (head back there if they've wandered off).
      const t = this.spot(p.home.x, p.home.z, fromHome > 30 ? 0 : 4, fromHome > 30 ? 6 : 16);
      p.state = 'cruise';
      if (t) { p.tx = t.x; p.tz = t.z; }
      p.timer = this.rng.range(10, 18);
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    const steps = Math.ceil(dt / 0.05);
    for (let k = 0; k < steps; k++) this.step(dt / steps);
    this.draw();
  }

  private step(dt: number): void {
    this.pods.forEach((p, k) => this.think(p, k, dt));
    const counts = this.pods.map((_, k) => this.sharks.filter((s) => s.pod === k).length);
    for (const s of this.sharks) {
      const p = this.pods[s.pod];
      const n = counts[s.pod];
      // Where this one wants to be.
      let tx: number, tz: number, want: number;
      if (p.state === 'circle') {
        const a = p.ang + (s.slot / n) * Math.PI * 2;
        // Aim a little ahead round the ring, so it swims the circle rather than cutting across.
        const ahead = a + p.dir * 0.5;
        tx = p.cx + Math.cos(ahead) * p.cr;
        tz = p.cz + Math.sin(ahead) * p.cr;
        want = 0.85;
      } else {
        // In a loose, staggered file behind the leader.
        const lead = s.slot === 0;
        const side = (s.slot % 2 ? 1 : -1) * Math.ceil(s.slot / 2) * 0.9, back = s.slot * 1.1;
        const h = Math.atan2(p.tx - s.x, p.tz - s.z);
        tx = p.tx + (lead ? 0 : Math.cos(h) * side - Math.sin(h) * back);
        tz = p.tz + (lead ? 0 : -Math.sin(h) * side - Math.cos(h) * back);
        want = p.state === 'chase' ? 2.6 : p.state === 'leave' ? 1.5 : 0.95;
      }
      const goal = Math.atan2(tx-s.x, tz-s.z);
      const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
      const look = Math.max(1.8, s.speed * 1.3);
      // The way round obstacles is planned four times a second, not every step (it's the costly part).
      s.planT = (s.planT ?? 0) - dt;
      if (s.planT <= 0 || s.plan === undefined) {
        // Staggered, so the sharks don't all plan on the same frame.
        s.planT = 0.22 + ((s.slot * 0.37 + s.pod * 0.19) % 1) * 0.06;
        let best = Infinity;
        s.plan = NaN;
        // Search both sides early; a slight right-hand preference prevents head-on indecision.
        for (const offset of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.55, -1.55, 2.2, -2.2, Math.PI]) {
          const h = goal + offset;
          if (!this.clearPath(s, s.x+Math.sin(h)*look, s.z+Math.cos(h)*look, true)) continue;
          const score = Math.abs(offset) + Math.abs(angle(h-s.heading))*0.35 + (offset < 0 ? 0.03 : 0);
          if (score < best) { best = score; s.plan = offset; }
        }
      }
      const heading = Number.isNaN(s.plan) ? s.heading : goal + s.plan;
      let dh = angle(heading-s.heading);
      if (Number.isNaN(s.plan)) { dh = 1.8; want = 0; }
      const maxTurn = p.state === 'chase' ? 1.6 : 1.0;
      const turn = THREE.MathUtils.clamp(dh * 1.4, -maxTurn, maxTurn);
      s.turn += (turn - s.turn) * Math.min(1, dt * 3);
      s.heading += s.turn * dt;
      s.speed += (want * (0.55 + 0.45 * Math.cos(Math.min(Math.abs(dh), Math.PI / 2))) - s.speed) * Math.min(1, dt * 1.5);
      const nx = s.x + Math.sin(s.heading) * s.speed * dt, nz = s.z + Math.cos(s.heading) * s.speed * dt;
      if (this.clearPath(s, nx, nz)) { s.x = nx; s.z = nz; }
      else s.speed *= Math.exp(-dt * 8);
      s.depthT += dt;
      const wander = Math.sin(s.depthT * 0.11 + s.slot * 1.7) * 0.7 + Math.sin(s.depthT * 0.043 + s.pod) * 0.3;
      const dy = this.swimY(s.x, s.z, wander) - s.y;
      s.y += dy * Math.min(1, dt * 0.5);
      const pitch = THREE.MathUtils.clamp(-0.5 * dy / Math.max(0.6, s.speed), -0.14, 0.14);
      s.pitch += (pitch - s.pitch) * Math.min(1, dt * 2.5);
      // Tail beats faster the harder it swims.
      s.phase += dt * (1.85 + s.speed * 2.3 + Math.abs(s.turn) * 0.62);
    }
  }

  private draw(): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), attitude = new THREE.Euler();
    const arr = this.swim.array as Float32Array;
    let n = 0;
    for (const s of this.sharks) {
      if (!View.sees(s.x, s.y, s.z, s.scale)) continue;
      const bank = THREE.MathUtils.clamp(-s.turn * 0.19, -0.38, 0.38);
      q.setFromEuler(attitude.set(s.pitch, s.heading, bank, 'YXZ'));
      this.mesh.setMatrixAt(n, m.compose(p.set(s.x, s.y, s.z), q, sc.setScalar(s.scale)));
      // Let the tail pause between strokes while the hammer stays steady.
      arr[n * 3] = s.phase + 0.43 * Math.sin(s.phase * 0.42);
      const effort = Math.min(1, s.speed * 0.48 + Math.abs(s.turn) * 0.35);
      const glide = THREE.MathUtils.smoothstep(Math.sin(s.depthT * 1.16 + s.slot), 0.2, 0.95);
      arr[n * 3 + 1] = (0.031 + 0.064 * effort) * (1 - glide * (1 - effort) * 0.78);
      // Bend into the turn (the tail swings out the other way).
      arr[n * 3 + 2] = THREE.MathUtils.clamp(-s.turn * 0.09, -0.12, 0.12);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.swim.needsUpdate = true;
  }
}
