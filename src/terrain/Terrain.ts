import { CAUSTIC_GLSL, causticTexture } from '../water/Caustics';
import { shoreSample } from './BeachProfile';
import * as THREE from 'three';
import { COLORS, WORLD } from '../config';
import { Simplex2, clamp, smoothstep } from '../world/noise';
import { RNG } from '../world/rng';
import { World } from '../world/World';
import { SHADOW_LAYER } from '../render/ShadowLayer';
import { FX } from '../render/materials';
import { islandDetailTexture } from './groundDetail';
import { GROUND_FX } from './groundFx';
import { reefField } from '../entities/Seabed';

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

function col(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

const C = {
  sand: col(COLORS.sand),
  sandGold: col(COLORS.sandGold),
  wetSand: col(COLORS.wetSand),
  seabed: col(0xe6d3a2),
  seabedDeep: col(0x9fb7a8),
  seagrass: col(0x2f5d3e),
  reefRock: col(0x455857),
  grass: col(COLORS.grass),
  grassBright: col(COLORS.grassBright),
  olive: col(COLORS.grassOlive),
  jungleFloor: col(0x345d29),
  earth: col(0x9a7a4a),
  rock: col(COLORS.rock),
  rockLight: col(COLORS.rockLight),
  rockLav: col(COLORS.rockShadow),
  moss: col(COLORS.moss),
  ashGrass: col(0x7d8455),
  blackSand: col(0x4a4644),
  basalt: col(0x3d3a38),
};

/**
 * Stepped, rounded-terrace terrain mesh built from the world layer grid.
 * Colours are baked into vertex colours; dynamic path wear and farm soil come from a
 * small data texture sampled in the fragment shader.
 */
/** The ground palette under a name that the constructor's locals don't hide. */
const PALETTE = C;

/** How far round each point the ground is looked at for hollows and ridges (world units). */
const SHAPE_REACH = 0.7;

/** Camera distance beyond which the ground is drawn with one quad per cell. */
export const TERRAIN_COARSE_AT = 85;

export class Terrain {
  /** Group of chunk meshes that share one vertex buffer (each chunk is frustum-culled on its own). */
  readonly mesh = new THREE.Group();
  private chunks: { mesh: THREE.Mesh; i0: number; i1: number; j0: number; j1: number; hi?: THREE.BufferAttribute; lo?: THREE.BufferAttribute }[] = [];
  /** Drawing the ground with one quad per cell (zoomed far out) instead of the full mesh. */
  private coarse = false;
  /** The ground's shadow comes from this coarse copy (one vertex per cell corner), not the full mesh. */
  private shadowGeo!: THREE.BufferGeometry;
  private shadowChunks: { mesh: THREE.Mesh; i0: number; i1: number; j0: number; j1: number }[] = [];
  readonly material: THREE.MeshStandardMaterial;
  readonly wearTex: THREE.DataTexture;
  private geo: THREE.BufferGeometry;
  private M: number;
  private step: number;
  private noise: Simplex2;
  private wearData: Uint8Array;
  readonly uniforms = {
    uUltra: { value: 0 },
    uTime: { value: 0 },
    uWear: { value: null as THREE.Texture | null },
    uWorld: { value: WORLD.size },
    uCoarseMix: { value: 0 },
    uShadowReach: { value: 180 },
    uPathCol: { value: new THREE.Color(COLORS.dirt) },
    uPathCol2: { value: new THREE.Color(COLORS.dirtDark) },
    uSoilCol: { value: new THREE.Color(COLORS.soil) },
    uCaustic: { value: 1 },
    uLightNet: { value: causticTexture() },
    /** The sea's coastline field (offshore direction, exposure, beach) and storm level, shared with
     * the water so each wave's swash carries on up the sand in step with the sea's own. */
    uReefBed: { value: null as THREE.Texture | null },
    uShore: { value: null as THREE.Texture | null },
    uStorm: { value: 0 },
    /** Hand-painted detail (grass, sand, rock, earth in R, G, B, A; see groundDetail). */
    uDetail: { value: null as THREE.Texture | null },
    /** The island's own grass, sand and rock colours, for sharpening the edges between them. */
    uGrassCol: { value: new THREE.Color(COLORS.grass) },
    uSandCol: { value: new THREE.Color(COLORS.sand) },
    uRockCol: { value: new THREE.Color(COLORS.rock) },
    uSunView: FX.uSunView,
    uSunI: FX.uSunI,
    /** How wet the ground is from rain (0..1: soaks in while it rains, dries out after). */
    uWet: { value: 0 },
    /** How hard it is raining right now (raindrop rings in the puddles). */
    uRainNow: { value: 0 },
    /** The season's tint of grass and meadow, and its dryness, fallen leaves and flower specks (see groundFx). */
    uSeasonTint: GROUND_FX.uSeasonTint,
    uSeasonK: GROUND_FX.uSeasonK,
  };

  private sub: number;

  constructor(private world: World, subdiv: number = WORLD.meshSubdiv) {
    this.sub = subdiv;
    this.noise = new Simplex2(new RNG(world.seed * 7 + 3));
    this.M = world.N * subdiv;
    this.step = 1 / subdiv;
    const V = this.M + 1;
    const pos = new Float32Array(V * V * 3);
    const nor = new Float32Array(V * V * 3);
    const colr = new Float32Array(V * V * 3);
    // Surface masks: grass, flat, sand, rock (for shader detail); forest separately.
    const mask = new Float32Array(V * V * 4);
    const forestM = new Float32Array(V * V);
    const idx = new Uint32Array(this.M * this.M * 6);
    let k = 0;
    for (let j = 0; j < this.M; j++) {
      for (let i = 0; i < this.M; i++) {
        const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
        // Alternate the diagonal for a less regular look.
        if ((i + j) & 1) {
          idx[k++] = a; idx[k++] = c; idx[k++] = b;
          idx[k++] = b; idx[k++] = c; idx[k++] = d;
        } else {
          idx[k++] = a; idx[k++] = c; idx[k++] = d;
          idx[k++] = a; idx[k++] = d; idx[k++] = b;
        }
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('aFarHeight', new THREE.BufferAttribute(new Float32Array(V * V), 1));
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    this.geo.setAttribute('aMask', new THREE.BufferAttribute(mask, 4));
    this.geo.setAttribute('aForest', new THREE.BufferAttribute(forestM, 1));
    // How much each point sits in a hollow (x) and on a ridge or edge (y): contact shadows at the
    // foot of cliffs and in crevices, lit lips along terrace and rock edges.
    this.geo.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(V * V * 2), 2));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));

    const N = world.N;
    this.wearData = new Uint8Array(N * N * 4);
    this.wearTex = new THREE.DataTexture(this.wearData, N, N, THREE.RGBAFormat);
    this.wearTex.magFilter = THREE.LinearFilter;
    this.wearTex.minFilter = THREE.LinearFilter;
    this.wearTex.needsUpdate = true;
    this.uniforms.uWear.value = this.wearTex;
    // The grass clumps read the same texture, to thin out towards trodden ground.
    GROUND_FX.uGroundWear.value = this.wearTex;
    GROUND_FX.uGroundSize.value = WORLD.size;

    this.uniforms.uDetail.value = islandDetailTexture();
    // The island type's ground (as in colorAt): black sand and ashy grass, or deep jungle green.
    if (world.islandType === 'volcanic') {
      this.uniforms.uSandCol.value.lerp(PALETTE.blackSand, 0.82);
      this.uniforms.uGrassCol.value.lerp(PALETTE.ashGrass, 0.6);
      this.uniforms.uRockCol.value.lerp(PALETTE.basalt, 0.6);
    } else if (world.islandType === 'jungle') this.uniforms.uGrassCol.value.lerp(PALETTE.jungleFloor, 0.22);
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    this.material.onBeforeCompile = (shader) => this.patchShader(shader);
    // Chunks: same attributes (one GPU buffer), separate index ranges and bounds.
    const C = 6;
    const per = Math.ceil(this.M / C);
    for (let cj = 0; cj < C; cj++) {
      for (let ci = 0; ci < C; ci++) {
        const i0 = ci * per, i1 = Math.min(this.M, (ci + 1) * per);
        const j0 = cj * per, j1 = Math.min(this.M, (cj + 1) * per);
        const ix: number[] = [];
        for (let j = j0; j < j1; j++) {
          for (let i = i0; i < i1; i++) {
            const q = (j * this.M + i) * 6;
            for (let k = 0; k < 6; k++) ix.push(idx[q + k]);
          }
        }
        const g = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'color', 'aMask', 'aForest', 'aShape', 'aFarHeight']) g.setAttribute(name, this.geo.getAttribute(name));
        const hi = new THREE.BufferAttribute(new Uint32Array(ix), 1);
        // The same chunk with one quad per cell, on the same vertices (only cell corners used).
        const lo: number[] = [], st = subdiv;
        // Every cell whose corner lies in this chunk (chunk edges needn't fall on cell edges).
        const up = (v: number) => Math.ceil(v / st) * st;
        for (let j = up(j0); j < j1 && j + st <= this.M; j += st) for (let i = up(i0); i < i1 && i + st <= this.M; i += st) {
          const a = j * V + i, b = a + st, c2 = a + st * V, d = c2 + st;
          if (((i + j) / st) & 1) lo.push(a, c2, b, b, c2, d);
          else lo.push(a, c2, d, a, d, b);
        }
        g.setIndex(hi);
        const m = new THREE.Mesh(g, this.material);
        m.receiveShadow = true;
        m.castShadow = false;
        m.name = 'terrain';
        this.chunks.push({ mesh: m, i0, i1, j0, j1, hi, lo: new THREE.BufferAttribute(new Uint32Array(lo), 1) });
        this.mesh.add(m);
      }
    }
    this.buildShadow(C);
    this.rebuild(0, 0, N - 1, N - 1);
    this.updateWear();
  }

  /**
   * Zoomed far out the ground is only a few pixels per cell: draw one quad per cell (a ninth of
   * the triangles). The whole island switches together, so neighbouring chunks never disagree
   * and open seams. A little hysteresis stops it flickering at the threshold.
   */
  setDetail(cameraDistance: number, lodDist = 120): void {
    this.uniforms.uShadowReach.value = lodDist * 1.4;
    // Settle onto the distant triangles before changing the index buffer.
    this.uniforms.uCoarseMix.value = THREE.MathUtils.smoothstep(cameraDistance, TERRAIN_COARSE_AT * .74, TERRAIN_COARSE_AT * .9);
    const coarse = this.coarse ? cameraDistance > TERRAIN_COARSE_AT * 0.9 : cameraDistance > TERRAIN_COARSE_AT;
    if (coarse === this.coarse) return;
    this.coarse = coarse;
    for (const c of this.chunks) if (c.hi && c.lo) c.mesh.geometry.setIndex(coarse ? c.lo : c.hi);
  }

  /** Below the surface by this much, so the coarse copy never shadows the ground it stands for. */
  private static SHADOW_SINK = 0.12;

  /**
   * A coarse stand-in that casts the ground's shadows (hills and cliffs falling into shadow at low
   * sun): one vertex per cell corner instead of the mesh's 4 to 9, a fraction of the triangles in
   * the shadow pass. It is drawn only by the shadow pass, in chunks culled like the ground's own.
   */
  private buildShadow(C: number): void {
    const N = this.world.N, V = N + 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * V * 3), 3));
    this.shadowGeo = g;
    // The shadow pass draws the side facing away from the sun, as for the ground itself.
    const mat = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    const per = Math.ceil(N / C);
    for (let cj = 0; cj < C; cj++) for (let ci = 0; ci < C; ci++) {
      const i0 = ci * per, i1 = Math.min(N, (ci + 1) * per), j0 = cj * per, j1 = Math.min(N, (cj + 1) * per);
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', g.getAttribute('position'));
      cg.setIndex(new THREE.BufferAttribute(new Uint32Array((i1 - i0) * (j1 - j0) * 6), 1));
      const m = new THREE.Mesh(cg, mat);
      m.castShadow = true;
      m.receiveShadow = false;
      m.layers.set(SHADOW_LAYER);
      m.name = 'terrain shadow';
      this.shadowChunks.push({ mesh: m, i0, i1, j0, j1 });
      this.mesh.add(m);
    }
  }

  /** Refresh the coarse shadow copy over a cell rectangle (inclusive, padded). */
  private rebuildShadow(cx0: number, cz0: number, cx1: number, cz1: number): void {
    const w = this.world, N = w.N, V = N + 1;
    const P = this.shadowGeo.getAttribute('position') as THREE.BufferAttribute;
    const A = P.array as Float32Array;
    const i0 = clamp(cx0 - 3, 0, N), i1 = clamp(cx1 + 4, 0, N), j0 = clamp(cz0 - 3, 0, N), j1 = clamp(cz1 + 4, 0, N);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i - w.half, z = j - w.half, v = j * V + i;
      A[v * 3] = x;
      A[v * 3 + 1] = shoreSample(w, x, z) - Terrain.SHADOW_SINK;
      A[v * 3 + 2] = z;
    }
    P.needsUpdate = true;
    // Each cell split along the diagonal whose ends are closest in height (follows the slope).
    for (const c of this.shadowChunks) {
      if (c.i1 < i0 || c.i0 > i1 || c.j1 < j0 || c.j0 > j1) continue;
      const I = c.mesh.geometry.index!;
      const out = I.array as Uint32Array;
      let k = 0, minY = Infinity, maxY = -Infinity;
      for (let j = c.j0; j < c.j1; j++) for (let i = c.i0; i < c.i1; i++) {
        const a = j * V + i, b = a + 1, cc = a + V, d = cc + 1;
        const ya = A[a * 3 + 1], yb = A[b * 3 + 1], yc = A[cc * 3 + 1], yd = A[d * 3 + 1];
        if (Math.abs(ya - yd) <= Math.abs(yb - yc)) { out[k++] = a; out[k++] = cc; out[k++] = d; out[k++] = a; out[k++] = d; out[k++] = b; }
        else { out[k++] = a; out[k++] = cc; out[k++] = b; out[k++] = b; out[k++] = cc; out[k++] = d; }
        minY = Math.min(minY, ya, yb, yc, yd);
        maxY = Math.max(maxY, ya, yb, yc, yd);
      }
      I.needsUpdate = true;
      const cx = (c.i0 + c.i1) / 2 - w.half, cz = (c.j0 + c.j1) / 2 - w.half;
      const hw = (c.i1 - c.i0) / 2, hd = (c.j1 - c.j0) / 2;
      c.mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (minY + maxY) / 2, cz), Math.hypot(hw, hd, (maxY - minY) / 2 + 0.5));
    }
  }

  /** Recompute vertices covering the cell rectangle (inclusive), padded for smoothing. */
  rebuild(cx0: number, cz0: number, cx1: number, cz1: number): void {
    const w = this.world;
    const s = this.sub;
    const V = this.M + 1;
    const i0 = clamp((cx0 - 4) * s, 0, this.M), i1 = clamp((cx1 + 5) * s, 0, this.M);
    const j0 = clamp((cz0 - 4) * s, 0, this.M), j1 = clamp((cz1 + 5) * s, 0, this.M);
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.geo.getAttribute('normal') as THREE.BufferAttribute;
    const colr = this.geo.getAttribute('color') as THREE.BufferAttribute;
    const mask = this.geo.getAttribute('aMask') as THREE.BufferAttribute;
    const fmask = this.geo.getAttribute('aForest') as THREE.BufferAttribute;
    const shape = this.geo.getAttribute('aShape') as THREE.BufferAttribute;
    const P = pos.array as Float32Array, NR = nor.array as Float32Array, CL = colr.array as Float32Array, MK = mask.array as Float32Array, FM = fmask.array as Float32Array;
    const SH = shape.array as Float32Array;
    const e = 0.2;
    const n = new THREE.Vector3();
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = i * this.step - w.half;
        const z = j * this.step - w.half;
        const y = shoreSample(w, x, z);
        const v = j * V + i;
        P[v * 3] = x;
        P[v * 3 + 1] = y;
        P[v * 3 + 2] = z;
        const hx = shoreSample(w, x + e, z) - shoreSample(w, x - e, z);
        const hz = shoreSample(w, x, z + e) - shoreSample(w, x, z - e);
        n.set(-hx, 2 * e, -hz).normalize();
        NR[v * 3] = n.x;
        NR[v * 3 + 1] = n.y;
        NR[v * 3 + 2] = n.z;
        const m = this.colorAt(x, z, y, n.y, tmpA);
        CL[v * 3] = tmpA.r;
        CL[v * 3 + 1] = tmpA.g;
        CL[v * 3 + 2] = tmpA.b;
        MK[v * 4] = m.grass;
        MK[v * 4 + 1] = m.flat;
        MK[v * 4 + 2] = m.sand;
        MK[v * 4 + 3] = m.rock;
        FM[v] = m.forest;
        // Hollow or ridge: how far the ground a short way off in eight directions rises above, or
        // falls below, this point.
        // (The average difference: on an even slope the rise one way cancels the fall the other.)
        let net = 0;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          net += w.heightAt(x + Math.cos(a) * SHAPE_REACH, z + Math.sin(a) * SHAPE_REACH) - y;
        }
        net /= 8 * SHAPE_REACH;
        SH[v * 2] = Math.min(1, Math.max(0, net) * 4);
        SH[v * 2 + 1] = Math.min(1, Math.max(0, -net) * 4);
      }
    }
    // Same alternating cell diagonals as the low-detail index. Rebuild the
    // adjacent cells too when sculpting changes a shared corner.
    const far = this.geo.getAttribute('aFarHeight') as THREE.BufferAttribute;
    for (let j = Math.max(0, j0 - s); j <= Math.min(this.M, j1 + s); j++) {
      const z = Math.min(this.M - s, j - j % s), v = (j - z) / s;
      for (let i = Math.max(0, i0 - s); i <= Math.min(this.M, i1 + s); i++) {
        const x = Math.min(this.M - s, i - i % s), u = (i - x) / s;
        const k = (z * V + x) * 3 + 1;
        const a = P[k], b = P[k + 3*s], c = P[k + 3*s*V], d = P[k + 3*s*(V+1)];
        const diagonal = ((x + z) / s) & 1 ? Math.max(0, u + v - 1) : Math.min(u, v);
        far.setX(j * V + i, a + u*(b-a) + v*(c-a) + diagonal*(a-b-c+d));
      }
    }
    far.needsUpdate = true;
    shape.needsUpdate = true;
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    colr.needsUpdate = true;
    mask.needsUpdate = true;
    fmask.needsUpdate = true;
    this.retriangulate(P, i0, i1, j0, j1);
    this.rebuildShadow(cx0, cz0, cx1, cz1);
    // Refresh bounds of the chunks we touched.
    for (const c of this.chunks) {
      if (c.i1 < i0 || c.i0 > i1 || c.j1 < j0 || c.j0 > j1) continue;
      let minY = Infinity, maxY = -Infinity;
      for (let j = c.j0; j <= c.j1; j += 2) {
        for (let i = c.i0; i <= c.i1; i += 2) {
          const y = P[(j * V + i) * 3 + 1];
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      const cx = ((c.i0 + c.i1) / 2) * this.step - w.half, cz = ((c.j0 + c.j1) / 2) * this.step - w.half;
      const hw = ((c.i1 - c.i0) / 2) * this.step, hd = ((c.j1 - c.j0) / 2) * this.step, hh = (maxY - minY) / 2 + 0.5;
      const g = c.mesh.geometry;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (minY + maxY) / 2, cz), Math.hypot(hw, hd, hh));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(cx - hw, minY - 0.5, cz - hd), new THREE.Vector3(cx + hw, maxY + 0.5, cz + hd));
    }
  }

  /**
   * Split each grid square along the diagonal whose corners are closest in height, so the
   * triangles follow the slope. A fixed (or checkerboard) split turns a terrace edge or bank that
   * runs across the grid into a sawtooth of light and dark triangles.
   */
  private retriangulate(P: Float32Array, i0: number, i1: number, j0: number, j1: number): void {
    const V = this.M + 1;
    for (const c of this.chunks) {
      const qi0 = Math.max(i0, c.i0), qi1 = Math.min(i1, c.i1), qj0 = Math.max(j0, c.j0), qj1 = Math.min(j1, c.j1);
      if (qi0 >= qi1 || qj0 >= qj1) continue;
      // Sculpting in overview must never overwrite the shorter coarse index.
      const attr = c.hi!;
      const I = attr.array as Uint32Array;
      const w = c.i1 - c.i0;
      for (let j = qj0; j < qj1; j++) {
        for (let i = qi0; i < qi1; i++) {
          const a = j * V + i, b = a + 1, cc = a + V, d = cc + 1;
          const dad = Math.abs(P[a * 3 + 1] - P[d * 3 + 1]), dbc = Math.abs(P[b * 3 + 1] - P[cc * 3 + 1]);
          // Flat ground keeps the alternating split (a less regular look).
          const alongAD = Math.abs(dad - dbc) < 1e-4 ? !((i + j) & 1) : dad < dbc;
          let k = ((j - c.j0) * w + (i - c.i0)) * 6;
          if (alongAD) {
            I[k++] = a; I[k++] = cc; I[k++] = d;
            I[k++] = a; I[k++] = d; I[k++] = b;
          } else {
            I[k++] = a; I[k++] = cc; I[k++] = b;
            I[k++] = b; I[k++] = cc; I[k++] = d;
          }
        }
      }
      attr.needsUpdate = true;
    }
  }

  /** Terrain colour rules: seabed, wet sand, beach, meadow, jungle floor, earthy terrace faces, rock and moss. */
  private colorAt(x: number, z: number, y: number, ny: number, out: THREE.Color): { grass: number; flat: number; sand: number; rock: number; forest: number } {
    const w = this.world;
    const nz1 = this.noise.noise(x * 0.09, z * 0.09);
    const nz2 = this.noise.noise(x * 0.35 + 40, z * 0.35 - 40);
    const flat = smoothstep(0.8, 0.97, ny);
    if (y < -0.04) {
      const depth = -y;
      out.copy(C.seabed).lerp(C.seabedDeep, smoothstep(0.3, 3.5, depth));
      // Seagrass meadows and dark coral-rock patches scattered across the reef shelf.
      const shelfK = smoothstep(0.18, 0.51, depth) * (1 - smoothstep(2.6, 4, depth));
      if (shelfK > 0) {
        const sg = this.noise.noise(x * 0.11 + 17, z * 0.11 - 9) * 0.7 + this.noise.noise(x * 0.37, z * 0.37) * 0.3;
        const rk = this.noise.noise(x * 0.23 - 40, z * 0.23 + 12) * 0.75 + this.noise.noise(x * 0.8 + 3, z * 0.8) * 0.25;
        out.lerp(C.seagrass, smoothstep(0.25, 0.5, sg) * 0.85 * shelfK);
        out.lerp(C.reefRock, smoothstep(0.42, 0.62, rk) * 0.8 * shelfK);
        // Reef rock under the seabed's big reef fields, so each reads as one area.
        out.lerp(C.reefRock, reefField(this.noise, x, z) * 0.45 * shelfK);
      }
      out.multiplyScalar(0.91 + nz2 * 0.09 + nz1 * 0.07);
      return { grass: 0, flat: 0, sand: 0, rock: 0, forest: 0 };
    }
    // Bicubic samples with a slight noise warp: soft, organic boundaries between grass, jungle floor, sand and rock.
    const qx = x + nz2 * 0.45, qz = z + nz1 * 0.45;
    const sandy = w.sampleFieldCubic(w.sandy, qx, qz);
    const forest = w.sampleFieldCubic(w.forest, qx, qz);
    const rocky = w.sampleFieldCubic(w.rocky, qx, qz);
    // Grass: lime to yellow-green in the sun, olive in dips and on terrace faces.
    tmpB.copy(C.grass).lerp(C.grassBright, clamp(0.48 + nz1 * 0.77 + nz2 * 0.29, 0, 1));
    out.copy(tmpB).lerp(C.olive, clamp((1 - flat) * 0.3 + Math.max(0, -nz1) * 0.25, 0, 1));
    // Island types: grass dulled with ash on a volcanic island, deep and lush in the jungle.
    if (w.islandType === 'volcanic') out.lerp(C.ashGrass, 0.6 + Math.max(0, nz1) * 0.25);
    else if (w.islandType === 'jungle') out.lerp(C.jungleFloor, 0.22);
    out.lerp(C.jungleFloor, clamp(forest * 0.74 * (0.6 + flat * 0.4), 0, 1));
    out.lerp(C.earth, (1 - flat) * 0.28);
    // Sand: wet at the waterline, cream to pale gold above.
    let lowSand = 1 - smoothstep(0.35, 0.9, y);
    // The willow glade is meadow to the lake's edge: only a thin wet margin at the waterline.
    const gl = w.glade;
    if (gl) lowSand *= 1 - (1 - smoothstep(gl.r + 12, gl.r + 17, Math.hypot(x - gl.x, z - gl.z))) * smoothstep(0.1, 0.2, y);
    const sandAmt = clamp(Math.max(sandy, lowSand * (1 - rocky)), 0, 1);
    if (sandAmt > 0) {
      tmpB.copy(C.sand).lerp(C.sandGold, clamp(0.5 + nz2 * 0.7, 0, 1));
      // Black volcanic sand.
      if (w.islandType === 'volcanic') tmpB.lerp(C.blackSand, 0.82);
      tmpB.lerp(C.wetSand, (1 - smoothstep(-0.04, 0.16, y)) * (w.islandType === 'volcanic' ? 0.3 : 1));
      out.lerp(tmpB, sandAmt);
    }
    // Rock: warm grey-mauve, lavender on faces, moss on flat tops.
    if (rocky > 0.05) {
      tmpB.copy(C.rock).lerp(C.rockLight, clamp(0.5 + nz2 * 0.8, 0, 1));
      if (w.islandType === 'volcanic') tmpB.lerp(C.basalt, 0.6);
      tmpB.lerp(C.rockLav, (1 - flat) * 0.2);
      tmpB.lerp(C.moss, flat * 0.3 * clamp(0.5 + nz1, 0, 1));
      out.lerp(tmpB, smoothstep(0.1, 0.7, rocky) * (0.65 + (1 - flat) * 0.35));
    }
    const grass = clamp((1 - sandAmt) * (1 - rocky) * (1 - forest * 0.8) * flat, 0, 1);
    return { grass, flat, sand: sandAmt, rock: smoothstep(0.1, 0.7, rocky), forest: clamp(forest * (1 - sandAmt), 0, 1) };
  }

  /** Push wear and soil fields into the GPU texture. */
  updateWear(): void {
    const w = this.world;
    const d = this.wearData;
    const N = w.N;
    // Trodden ground as drawn: dirt paths show as fully trodden.
    const trodden = (i: number) => (w.path[i] === 2 ? 1 : Math.min(1, w.wear[i]));
    for (let i = 0; i < N * N; i++) {
      // Stone paths get their own flagstone channel.
      let t = trodden(i);
      // A faint skirt of scuffed ground round every worn cell (drawn only: the wear itself is
      // untouched), so paths fade into the meadow and the grass thins towards them.
      if (t < 0.5) {
        const cx = i % N, cz = (i - cx) / N;
        if (cx > 0 && cz > 0 && cx < N - 1 && cz < N - 1) {
          const near = (trodden(i - 1) + trodden(i + 1) + trodden(i - N) + trodden(i + N)) * 2
            + trodden(i - N - 1) + trodden(i - N + 1) + trodden(i + N - 1) + trodden(i + N + 1);
          t = Math.max(t, near * (0.5 / 12));
        }
      }
      d[i * 4] = Math.min(255, t * 255);
      d[i * 4 + 1] = Math.min(255, w.soil[i] * 255);
      d[i * 4 + 2] = w.path[i] === 1 ? 255 : 0;
      // Alpha: swampland (wet ground → mud).
      d[i * 4 + 3] = Math.min(255, w.swamp[i] * 255);
    }
    this.wearTex.needsUpdate = true;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }

  private patchShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, this.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aFarHeight;
        uniform float uCoarseMix;
        attribute vec4 aMask;
        attribute float aForest;
        attribute vec2 aShape;
        varying vec3 vWPos;
        varying vec4 vMask;
        varying float vForest;
        varying float vViewDist;
        varying vec2 vShape;
        varying vec3 vWNrm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y = mix(position.y, aFarHeight, uCoarseMix);`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wpT = modelMatrix * vec4(transformed, 1.0);
        vWPos = wpT.xyz;
        vMask = aMask;
        vForest = aForest;
        vShape = aShape;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);
        vViewDist = length(cameraPosition - wpT.xyz);`
      );
    // Fade only the directional shadow near its coverage limits. Torches and
    // the independent soft contact patches continue to ground the village.
    const lightChunk = THREE.ShaderChunk.lights_fragment_begin.replace(
      'directionalLightShadow.shadowIntensity,',
      'directionalLightShadow.shadowIntensity * shadowCoverage(vDirectionalShadowCoord[ i ].xy, vViewDist),');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_begin>', lightChunk)
      .replace('#include <common>', `#include <common>
        uniform float uShadowReach;
        float shadowCoverage(vec2 uv, float dist) {
          vec2 edge = abs(uv - .5);
          return (1.0 - smoothstep(.42, .495, max(edge.x, edge.y))) *
                 (1.0 - smoothstep(.77 * uShadowReach, uShadowReach, dist));
        }`)
      .replace(
        '#include <roughnessmap_fragment>',
        `float swWet = 0.0;
        {
          // Swash: each wave that breaks on a beach runs a little way up the sand as a thin sheet of
          // water with a lacy foam front, then drains away, leaving the sand dark and glossy for a
          // moment. The same timing as the sea's own swash (which can only show below sea level).
          if (vWPos.y > -0.05 && vWPos.y < 0.32 && vMask.z > 0.05) {
            vec4 coast = texture2D(uShore, clamp((vWPos.xz + uWorld * 0.5) / uWorld, 0.0, 1.0));
            float exposure = coast.z, beachK = 1.0 - smoothstep(0.25, 0.75, coast.w);
            if (exposure > 0.01 && beachK > 0.01) {
              vec2 p = vWPos.xz;
              float t = uTime;
              float along = swN(p * 0.055) * 2.8 + swN(p * 0.16 + 4.0) * 0.8;
              float surfP = t * 1.03 + along * 3.14159 + sin(t * 0.17 + along * 2.1) * 0.35;
              float setK = 0.72 + 0.28 * sin(surfP * 0.34 + along * 1.7);
              float fSw = fract(surfP / 6.28318);
              float reach = mix(0.015, 0.07, mix(0.2, 1.0, exposure)) * setK * mix(0.45, 1.0, beachK) * (1.0 + uStorm * exposure * 0.5);
              // On the sand the wave carries on a little above the sea's still level.
              float landReach = reach * 3.0 + 0.03 * exposure;
              float level = -0.03 + (landReach + 0.03) * swPulse(fSw);
              float k = vMask.z * beachK * (1.0 - smoothstep(30.0, 70.0, vViewDist));
              float film = level - vWPos.y;
              if (film > 0.0) {
                // A clear, shallow sheet over the sand, then the white front where it runs out.
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.78, 0.82) + vec3(0.05, 0.12, 0.13), 0.65 * k * smoothstep(0.0, 0.04, film));
                float lace = smoothstep(0.3, 0.72, swN(p * 5.5 + vec2(t * 0.4, -t * 0.3)) * 0.7 + swN(p * 13.0 - t * 0.2) * 0.3);
                float front = 1.0 - smoothstep(0.0, 0.035 + 0.025 * swN(p * 2.7), film);
                float foam = front * mix(0.5, 1.0, lace) * (1.0 - smoothstep(0.35, 0.7, fSw)) + smoothstep(0.01, 0.06, film) * lace * 0.35 * (1.0 - smoothstep(0.12, 0.3, fSw));
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.97, 0.96), clamp(foam, 0.0, 1.0) * k);
                swWet = k;
              } else {
                // Sand the wave reached stays wet as it drains, drying before the next.
                float reached = 1.0 - smoothstep(landReach - 0.02, landReach, vWPos.y);
                swWet = reached * (1.0 - smoothstep(0.25, 0.95, fSw)) * smoothstep(0.08, 0.2, fSw) * k;
                diffuseColor.rgb *= mix(1.0, 0.68, swWet);
              }
            }
          }
        }
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.32, swWet * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.5, tDamp * 0.6);
        roughnessFactor = mix(mix(roughnessFactor, 0.6, tWet * 0.4), 0.62, tPuddle);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // Dry sand glints: tiny grains catching the sun as the view moves over the beach.
          float dry = vMask.z * smoothstep(0.08, 0.3, vWPos.y) * (1.0 - smoothstep(18.0, 45.0, vViewDist));
          if (dry > 0.02 && uSunI > 0.3) {
            vec2 gc = floor(vWPos.xz * 26.0);
            float pick = th21(gc + 3.7);
            if (pick > 0.93) {
              vec2 gf = fract(vWPos.xz * 26.0) - 0.5;
              vec3 facet = normalize(vec3(th21(gc) - 0.5, 1.2, th21(gc + 9.1) - 0.5));
              vec3 nv = normalize((viewMatrix * vec4(facet, 0.0)).xyz);
              vec3 r = reflect(normalize(vViewPosition), nv);
              float glint = pow(max(dot(r, normalize(uSunView)), 0.0), 60.0);
              float dotK = 1.0 - smoothstep(0.05, 0.22, length(gf));
              totalEmissiveRadiance += vec3(1.0, 0.96, 0.85) * glint * dotK * dry * min(uSunI / 3.0, 1.0) * 2.2;
            }
          }
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (tPuddle > 0.05 && uRainNow > 0.05) {
          // Raindrops landing in the puddles: rings spreading out and fading.
          for (int k = 0; k < 2; k++) {
            vec2 q = vWPos.xz * (3.0 + float(k) * 1.7) + float(k) * 7.3;
            vec2 c = floor(q), f = fract(q) - 0.5;
            float ph = fract(uTime * 0.9 + th21(c + float(k)));
            vec2 d = f - (vec2(th21(c + 1.3), th21(c + 5.1)) - 0.5) * 0.5;
            float r = length(d) + 1e-4, x = r - ph * 0.42;
            float ring = sin(x * 55.0) * exp(-x * x / 0.003) * (1.0 - ph) * tPuddle * uRainNow;
            normal = normalize(normal + (viewMatrix * vec4(d.x / r * ring, 0.0, d.y / r * ring, 0.0)).xyz * 0.6);
          }
        }
        {
          // Fine relief on rock and earth faces: chiselled, cracked stone instead of smooth plaster.
          // Ultra carries deeper relief further out.
          float ultraK = step(0.5, uUltra);
          float bk = (vMask.w * 0.9 + (1.0 - vMask.y) * 0.5) * (1.0 - smoothstep(mix(25.0, 40.0, ultraK), mix(60.0, 95.0, ultraK), vViewDist)) * step(0.0, vWPos.y);
          if (bk > 0.01) {
            float e = 0.05;
            float h0 = relief(vWPos);
            vec3 g = vec3(relief(vWPos + vec3(e, 0.0, 0.0)) - h0, relief(vWPos + vec3(0.0, e, 0.0)) - h0, relief(vWPos + vec3(0.0, 0.0, e)) - h0) / e;
            normal = normalize(normal - (viewMatrix * vec4(g * mix(0.05, 0.085, ultraK) * bk, 0.0)).xyz);
          }
        }`
      )
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform sampler2D uWear;
        uniform float uWorld;
        uniform vec3 uPathCol;
        uniform vec3 uPathCol2;
        uniform vec3 uSoilCol;
        uniform float uCaustic;
        uniform float uUltra;
        uniform sampler2D uDetail;
        uniform vec3 uGrassCol;
        uniform vec3 uSandCol;
        uniform vec3 uRockCol;
        uniform vec3 uSunView;
        uniform float uSunI;
        uniform float uWet;
        uniform float uRainNow;
        uniform vec3 uSeasonTint;
        uniform vec4 uSeasonK;
        varying vec3 vWPos;
        varying vec4 vMask;
        varying float vForest;
        varying float vViewDist;
        varying vec2 vShape;
        varying vec3 vWNrm;
        /** The rock pattern projected from three sides, so cliffs are textured without stretching. */
        float rockTri(vec3 p, vec3 n) {
          vec3 w = pow(abs(n), vec3(4.0));
          w /= max(w.x + w.y + w.z, 1e-4);
          return texture2D(uDetail, p.zy * 0.4).b * w.x + texture2D(uDetail, p.xz * 0.4).b * w.y + texture2D(uDetail, p.xy * 0.4).b * w.z;
        }
        float th21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        float vn2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th21(i), th21(i + vec2(1.0, 0.0)), f.x), mix(th21(i + vec2(0.0, 1.0)), th21(i + vec2(1.0, 1.0)), f.x), f.y); }
        ${CAUSTIC_GLSL}
        vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
        /** Irregular flagstones: returns distance to the nearest stone edge (xy) and a per-stone id hash (z). */
        vec3 flags(vec2 q){
          vec2 ip = floor(q), fp = fract(q);
          float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(th21(ip + g), th21(ip + g + 17.3)) * 0.75 + 0.12;
            vec2 r = g + o - fp;
            float d = dot(r, r);
            if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) d2 = d;
          }
          return vec3(sqrt(d2) - sqrt(d1), 0.0, th21(id + 5.0));
        }
        uniform sampler2D uShore;
        uniform sampler2D uReefBed;
        uniform float uStorm;
        // The sea shader's noise and swash pulse, so the surf on the sand matches the water's.
        float swH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float swN(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(swH(i), swH(i + vec2(1.0, 0.0)), u.x), mix(swH(i + vec2(0.0, 1.0)), swH(i + vec2(1.0, 1.0)), u.x), u.y); }
        float swPulse(float phase){ float f = fract(phase); return smoothstep(0.0, 0.18, f) * (1.0 - smoothstep(0.28, 0.94, f)); }
        /** Height of fine surface relief for rock and earth faces (used to bump the normal). */
        float relief(vec3 p){
          return vn2(p.xz * 3.1 + p.y * 1.7) * 0.6 + vn2(vec2(p.x + p.z, p.y) * 6.0) * 0.4;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float tWet = 0.0, tPuddle = 0.0, tDamp = 0.0;
        {
          vec2 wuv = (vWPos.xz + uWorld * 0.5) / uWorld;
          vec4 wr = texture2D(uWear, wuv);
          // Trodden ground is looked up a little off true (a slow wander of up to a quarter of a
          // cell), so a path's edge meanders instead of following the grid it is stored on. Fields
          // and swamp keep the straight lookup.
          vec2 wander = (vec2(vn2(vWPos.xz * 1.1 + 3.0), vn2(vWPos.xz * 1.1 + 31.0)) - 0.5) * 0.55;
          vec4 worn = texture2D(uWear, wuv + wander / uWorld);
          float wv = worn.r;
          vec4 dt = texture2D(uDetail, vWPos.xz * 0.3);
          // Smooth noise (not per-cell hash) so dirt paths have soft, organic edges.
          float grain = vn2(vWPos.xz * 2.3) * 0.65 + vn2(vWPos.xz * 7.0) * 0.35;
          // Farm soil with furrows.
          float soil = smoothstep(0.1, 0.6, wr.g) * vMask.y;
          float furrow = 0.82 + 0.18 * sin(vWPos.x * 7.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSoilCol * furrow, soil);
          // Footpaths, in stages. Grass walked on now and then lies flattened and paler; walked on
          // more it wears through in ragged patches (blades and clumps holding on along the edges)
          // to bare earth; and where it is trodden hardest the earth is packed pale and smooth, with
          // the odd pebble. Left alone the wear fades and the stages run backwards: the path heals.
          float trod = smoothstep(0.03, 0.22, wv) * (1.0 - smoothstep(0.3, 0.6, wv)) * vMask.x * (1.0 - vMask.z);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.08, 1.04, 0.84), trod);
          float packedSoil = smoothstep(0.55, 0.95, wv);
          float rag = ((dt.r - 0.5) * 0.5 + (grain - 0.5) * 0.45) * smoothstep(0.1, 0.4, wv) * (1.0 - packedSoil);
          float wear = smoothstep(0.24, 0.5, wv + rag) * (0.4 + 0.6 * vMask.y);
          vec3 dirt = mix(uPathCol, uPathCol2, grain);
          dirt = mix(dirt, lin(vec3(0.83, 0.72, 0.55)), packedSoil * 0.45) * (1.0 + (dt.a - 0.5) * 0.4 * packedSoil);
          // Across a beach a path is only scuffed, darker sand.
          dirt = mix(dirt, diffuseColor.rgb * 0.84, vMask.z * 0.6);
          vec2 pbc = floor(vWPos.xz * 6.0);
          float pbh = th21(pbc + 51.0);
          if (pbh > 0.86) {
            vec2 pbf = fract(vWPos.xz * 6.0) - 0.5 - (vec2(th21(pbc + 2.9), th21(pbc + 6.1)) - 0.5) * 0.5;
            dirt = mix(dirt, lin(vec3(0.66, 0.6, 0.52)) * (0.85 + 0.3 * fract(pbh * 41.0)), (1.0 - smoothstep(0.07, 0.12, length(pbf))) * smoothstep(0.6, 0.9, wv));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, dirt, wear);
          // Damp, darker soil where the turf is breaking up.
          diffuseColor.rgb *= 1.0 - wear * (1.0 - wear) * 0.45;
          // Swamp: the ground turns dark and wet, then to slick mud toward the pools.
          float swp = wr.a;
          if (swp > 0.004) {
            // Patchy: tussocks of dark wet grass among the mud.
            float mud = smoothstep(0.42, 0.8, swp + (grain - 0.5) * 0.55);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.64, 0.44), smoothstep(0.03, 0.4, swp));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(lin(vec3(0.36, 0.26, 0.15)), lin(vec3(0.28, 0.21, 0.12)), grain), mud);
          }
          // Tiny wildflower specks on sunny meadow grass: thick in spring, almost none in winter.
          vec2 fc = floor(vWPos.xz * 4.0);
          float h = th21(fc);
          if (h > 1.0 - uSeasonK.z && vMask.x > 0.45 && wear < 0.2 && trod < 0.3 && soil < 0.1 && wr.b < 0.3) {
            vec2 fp = fract(vWPos.xz * 4.0) - 0.5 - (vec2(th21(fc + 3.1), th21(fc + 7.7)) - 0.5) * 0.5;
            float m = (1.0 - smoothstep(0.07, 0.13, length(fp))) * (1.0 - smoothstep(35.0, 70.0, vViewDist));
            float pick = fract(h * 97.0);
            vec3 fcol = pick < 0.4 ? vec3(1.0, 0.98, 0.92) : (pick < 0.7 ? vec3(1.0, 0.55, 0.72) : vec3(1.0, 0.86, 0.25));
            diffuseColor.rgb = mix(diffuseColor.rgb, fcol, m * vMask.x);
          }
          // ---- Surface detail (fades out with distance) ----
          float nearK = 1.0 - smoothstep(30.0, 85.0, vViewDist);
          if (vWPos.y > -0.02) {
            vec2 xz = vWPos.xz;
            // ---- Painted texture, natural edges, terrace lips and contact shadows ----
            {
              float texK = 1.0 - smoothstep(40.0, 120.0, vViewDist);
              // Broad, soft variation (smooth noise, not the strokes magnified into bars).
              float broad = vn2(xz * 0.18 + 5.0) - 0.5;
              float rt = rockTri(vWPos * vec3(1.0, 1.6, 1.0), vWNrm);
              float en = vn2(xz * 1.6) - 0.5;
              // Edges: sand fills the low spots first and grass breaks off in ragged clumps; rock
              // shows through where its pattern is high. Only the band between them changes.
              // The break is soft and many-scaled (a slow meander, clumps, single blades), never a
              // drawn line: between sand and turf lies a thin seam of dry, sandy earth and thin grass.
              if (vMask.z > 0.03 && vMask.z < 0.97) {
                float en2 = vn2(xz * 5.3 + 11.0) - 0.5;
                float sandC = smoothstep(0.36, 0.64, vMask.z + (dt.g - 0.5) * 0.45 + en * 0.45 + en2 * 0.2 - (dt.r - 0.5) * 0.3);
                float dS = sandC - vMask.z;
                diffuseColor.rgb = mix(diffuseColor.rgb, dS > 0.0 ? uSandCol : uGrassCol, abs(dS) * 0.8);
                float seam = sandC * (1.0 - sandC) * 4.0 * vMask.y;
                diffuseColor.rgb = mix(diffuseColor.rgb, mix(uSandCol, uGrassCol, 0.45) * vec3(0.92, 0.86, 0.7), seam * 0.4);
              }
              if (vMask.w > 0.03 && vMask.w < 0.97) {
                float rockC = smoothstep(0.36, 0.64, vMask.w + (rt - 0.5) * 0.6 + en * 0.35);
                float dR = rockC - vMask.w;
                diffuseColor.rgb = mix(diffuseColor.rgb, dR > 0.0 ? uRockCol : diffuseColor.rgb * 1.04, abs(dR) * 0.7);
                // Scree: loose stones spilled from the rock onto the ground round it.
                float scree = vMask.w * (1.0 - vMask.w) * 4.0 * vMask.y * texK;
                vec2 kc = floor(xz * 4.5);
                float kh = th21(kc + 71.0);
                if (kh > 1.0 - 0.4 * scree) {
                  vec2 kf = fract(xz * 4.5) - 0.5 - (vec2(th21(kc + 2.3), th21(kc + 5.9)) - 0.5) * 0.55;
                  float kr = 0.07 + 0.09 * fract(kh * 13.0);
                  float km = smoothstep(kr, kr * 0.6, length(kf * vec2(1.0, 1.25)));
                  // Lit on top, dark at the foot.
                  diffuseColor.rgb = mix(diffuseColor.rgb, uRockCol * (0.78 + 0.5 * fract(kh * 37.0)) * (1.0 + kf.y * 1.2), km * 0.9);
                }
              }
              // Hand-painted texture: blades in the grass, grain in the sand, earth on bare slopes.
              float grassK = vMask.x * (1.0 - vMask.z), sandK = vMask.z, earthK = (1.0 - vMask.y) * (1.0 - vMask.w) * (1.0 - vMask.z);
              float g = (dt.r - 0.5) * 0.5 + broad * 0.12;
              // Retain fine meadow colour as the last tuft meshes recede.
              // Use the already filtered clods and grass instead of point noise.
              float meadow = (dt.r - .5) * .76 + (dt.a - .5) * .26 + (grain - .5) * .19;
              float meadowK = smoothstep(25.0, 90.0, vViewDist) * (1.0 - wear) * (1.0 - soil);
              diffuseColor.rgb *= 1.0 + grassK * (g * texK + meadow * meadowK);
              // Sunlit blade tips lean warm, shaded ones cool.
              diffuseColor.rgb *= mix(vec3(1.0), g > 0.0 ? vec3(1.05, 1.03, 0.9) : vec3(0.95, 1.0, 1.02), grassK * abs(g) * 2.0 * texK);
              // Warm mineral streaks follow patches of coarse sand. Keep
              // paths and the near-white dry ridges free of heavy tint.
              float drift = smoothstep(.32, .86, grain + broad * .38 + en * .22);
              vec3 sediment = mix(vec3(1.03, .99, .94), vec3(1.0, .89, .75), drift);
              sediment *= 1.0 + (dt.g - .5) * .47 + broad * .1;
              diffuseColor.rgb *= mix(vec3(1.0), sediment, sandK * texK * (1.0 - wear));
              diffuseColor.rgb *= 1.0 + earthK * (dt.a - 0.5) * 0.3 * texK;
              // Terrace lips: a lighter grassy rim where flat ground drops away; contact shadows in
              // hollows and at the foot of every bank and cliff.
              float ridge = vShape.y, hollow = vShape.x;
              float lip = smoothstep(0.05, 0.35, ridge) * vMask.y * (1.0 - vMask.w * 0.6);
              diffuseColor.rgb *= mix(vec3(1.0), vec3(1.14, 1.12, 0.96), lip * (0.55 + 0.45 * vMask.x));
              diffuseColor.rgb *= 1.0 - smoothstep(0.04, 0.5, hollow) * 0.32;
              // Rock: chiselled facets, worn lighter edges and dark crevices (rock 9).
              float rkT = smoothstep(0.2, 0.7, vMask.w) * (1.0 - vMask.z) * (1.0 - vMask.x * 0.8);
              if (rkT > 0.02) {
                diffuseColor.rgb *= 1.0 + rkT * (rt - 0.5) * 0.75 * texK;
                diffuseColor.rgb *= 1.0 + rkT * smoothstep(0.08, 0.45, ridge) * 0.22;
                diffuseColor.rgb *= 1.0 - rkT * smoothstep(0.06, 0.4, hollow) * 0.28;
              }
            }
            // Grass: broad lush / sun-dried patches and small clover clumps.
            float gp = vn2(xz * 0.3) * 0.6 + vn2(xz * 1.05 + 7.0) * 0.4;
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.86, 0.95, 0.84), vec3(1.08, 1.05, 0.86), gp), vMask.x);
            // The season: fresh green in spring, deep in summer, golden-brown in autumn, pale and
            // dry in winter (the sun-dried patches turn first). Bare paths and tilled soil keep their colour.
            float seasK = (1.0 - vMask.z) * (1.0 - vMask.w) * (1.0 - wear) * (1.0 - soil) * (1.0 - vForest * 0.5);
            if (seasK > 0.01) {
              vec3 sc = diffuseColor.rgb * uSeasonTint;
              float lum = dot(sc, vec3(0.3, 0.6, 0.1));
              sc = mix(sc, lum * vec3(1.3, 1.1, 0.68), clamp(uSeasonK.x * (0.55 + 0.7 * gp), 0.0, 1.0) * 0.8);
              diffuseColor.rgb = mix(diffuseColor.rgb, sc, seasK);
            }
            // (The painted texture gives the grass its small-scale clumps now: the old thresholded
            // clover noise drew square, grid-aligned blotches.)
            // Sand: wind ripples on the dry beach, pebbles and shells.
            float dry = vMask.z * smoothstep(0.08, 0.3, vWPos.y);
            float rip = sin(dot(xz, vec2(0.8, 0.6)) * 8.5 + vn2(xz * 0.7) * 7.0) * 0.5 + 0.5;
            diffuseColor.rgb *= 1.0 - dry * (rip * 0.07) * nearK;
            if (uUltra > 0.5) {
              float footprint = length(fwidth(xz));
              float detailFade = 1.0 - smoothstep(0.02, 0.12, footprint);
              float grains = vn2(xz * 38.0);
              float fineRidges = sin(dot(xz, vec2(0.8, 0.6)) * 22.0 + vn2(xz * 1.2) * 4.0);
              diffuseColor.rgb *= 1.0 + dry * nearK * detailFade
                * ((grains - 0.5) * 0.15 + fineRidges * 0.035);
            }
            // The waterline: sand the sea has just left is damp and darker, up to a ragged high-water
            // mark with a broken line of weed and shells along it.
            float dampTop = 0.062 + vn2(xz * 0.45 + 2.0) * 0.115 + vn2(xz * 2.6) * 0.025;
            float damp = (1.0 - smoothstep(dampTop - 0.065, dampTop + 0.065, vWPos.y)) * (0.3 + 0.7 * vMask.z);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.83, 0.86), damp);
            tDamp = damp;
            float wrack = (1.0 - smoothstep(0.0, 0.024, abs(vWPos.y - dampTop - 0.03))) * smoothstep(0.4, 0.8, vMask.z) * nearK;
            diffuseColor.rgb = mix(diffuseColor.rgb, lin(vec3(0.3, 0.27, 0.16)), wrack * smoothstep(0.58, 0.82, vn2(xz * 3.7 + 9.0)) * 0.22);
            // Shell and grit flecks, seen only close to.
            float fleckK = vMask.z * (1.0 - smoothstep(14.0, 30.0, vViewDist));
            if (fleckK > 0.3) {
              vec2 sc2 = floor(xz * 13.0);
              float sh = th21(sc2 + 5.0);
              if (sh > 0.95) {
                vec2 sf = fract(xz * 13.0) - 0.5 - (vec2(th21(sc2 + 0.7), th21(sc2 + 3.9)) - 0.5) * 0.6;
                float sm = (1.0 - smoothstep(0.08, 0.2, length(sf))) * smoothstep(0.3, 0.7, fleckK);
                diffuseColor.rgb = mix(diffuseColor.rgb, fract(sh * 61.0) < 0.5 ? diffuseColor.rgb * 0.6 : lin(vec3(0.99, 0.96, 0.9)), sm * 0.7);
              }
            }
            // Pebbles and shells, thickest along the high-water mark.
            vec2 pc = floor(xz * 5.0);
            float ph = th21(pc + 31.0);
            if (ph > 0.9 - 0.2 * wrack && vMask.z > 0.4) {
              vec2 pf = fract(xz * 5.0) - 0.5 - (vec2(th21(pc + 1.7), th21(pc + 9.3)) - 0.5) * 0.5;
              float pm = (1.0 - smoothstep(0.04, 0.1 + ph * 0.05, length(pf * vec2(1.0, 1.4)))) * nearK * vMask.z;
              vec3 pcol = fract(ph * 53.0) < 0.55 ? lin(vec3(0.62, 0.6, 0.58)) : (fract(ph * 31.0) < 0.5 ? lin(vec3(0.98, 0.94, 0.9)) : lin(vec3(0.96, 0.78, 0.74)));
              diffuseColor.rgb = mix(diffuseColor.rgb, pcol, pm);
            }
            // Jungle floor: fallen leaves in browns and olive, darker damp patches.
            float fk = vForest * (1.0 - vMask.z);
            if (fk > 0.05) {
              float mulch = smoothstep(.33, .79, vn2(xz * .9 + 3.0)) * fk * (1. - pathK);
              diffuseColor.rgb = mix(diffuseColor.rgb, lin(vec3(.32,.25,.14)), mulch * .36);
              vec2 lc = floor(xz * 7.0);
              float lh = th21(lc + 11.0);
              if (lh > 0.45) {
                vec2 lf = fract(xz * 7.0) - 0.5 - (vec2(th21(lc + 2.2), th21(lc + 4.4)) - 0.5) * 0.45;
                float a = lh * 40.0;
                lf = mat2(cos(a), -sin(a), sin(a), cos(a)) * lf;
                float lm = (1.0 - smoothstep(.13, .26, length(lf * vec2(2.1, 1.0)))) * fk * nearK;
                vec3 lcol = mix(lin(vec3(0.55, 0.36, 0.16)), lin(vec3(0.62, 0.55, 0.2)), fract(lh * 17.0));
                lcol = mix(lcol, lin(vec3(0.3, 0.42, 0.14)), step(0.8, fract(lh * 7.0)));
                diffuseColor.rgb = mix(diffuseColor.rgb, lcol, lm * 0.75);
              }
            }
            // Autumn: leaves down under the trees in gold, orange and russet, thinning out through
            // the winter (the forest mask stands in for where the broadleaf trees are).
            if (uSeasonK.y > 0.01 && vForest > 0.03 && vMask.z < 0.6) {
              vec2 ac = floor(xz * 5.5);
              float ah = th21(ac + 23.0);
              if (ah > 1.0 - 0.6 * uSeasonK.y) {
                vec2 af = fract(xz * 5.5) - 0.5 - (vec2(th21(ac + 1.3), th21(ac + 8.8)) - 0.5) * 0.5;
                float aa = ah * 57.0;
                af = mat2(cos(aa), -sin(aa), sin(aa), cos(aa)) * af;
                float am = (1.0 - smoothstep(0.13, 0.21, length(af * vec2(1.9, 1.0)))) * smoothstep(0.03, 0.35, vForest) * (1.0 - vMask.z) * (1.0 - wear) * nearK;
                float pk = fract(ah * 29.0);
                vec3 acol = pk < 0.4 ? lin(vec3(0.85, 0.55, 0.14)) : (pk < 0.75 ? lin(vec3(0.74, 0.32, 0.1)) : lin(vec3(0.9, 0.74, 0.22)));
                diffuseColor.rgb = mix(diffuseColor.rgb, acol, am * 0.85);
              }
            }
            // Rock and terrace faces: sedimentary layers, cracks, lichen on the tops.
            float face = (1.0 - vMask.y) * (1.0 - vMask.z);
            float rk = max(vMask.w, face * 0.8);
            if (rk > 0.02) {
              float ultraR = step(0.5, uUltra);
              float strata = sin(vWPos.y * 11.0 + vn2(xz * 0.5) * 4.0) * 0.5 + 0.5;
              diffuseColor.rgb *= 1.0 - rk * (1.0 - vMask.y) * strata * mix(0.12, 0.18, ultraR);
              // Short broken cracks (masked by a second noise so they never form continuous contour lines).
              float crack = 1.0 - smoothstep(0.0, 0.02, abs(vn2(vec2(xz.x * 2.6 + vWPos.y * 1.9, xz.y * 2.6 - vWPos.y * 1.1)) - 0.5));
              crack *= smoothstep(0.55, 0.75, vn2(xz * 1.3 + vWPos.y * 0.7 + 21.0));
              diffuseColor.rgb *= 1.0 - crack * rk * 0.22 * nearK;
              float lichen = smoothstep(0.7, 0.85, vn2(xz * 4.0 + 9.0)) * vMask.w * vMask.y * nearK;
              diffuseColor.rgb = mix(diffuseColor.rgb, lin(vec3(0.74, 0.76, 0.5)), lichen * 0.35);
              if (ultraR > 0.5) {
                // Mineral grain and weathering stains, faded out before they could shimmer.
                float fade = 1.0 - smoothstep(0.02, 0.1, length(fwidth(xz)));
                float grain = vn2(xz * 24.0 + vWPos.y * 9.0) - 0.5;
                float stain = smoothstep(0.55, 0.85, vn2(vec2(xz.x * 0.8 + xz.y * 0.3, vWPos.y * 2.2)));
                diffuseColor.rgb *= 1.0 + rk * nearK * (grain * 0.14 * fade - stain * (1.0 - vMask.y) * 0.1);
              }
            }
          }
          // Stone paths: irregular flagstones with dark joints, ragged edges into the grass.
          float pv = mix(wr.b, worn.b, .72) * step(-0.02, vWPos.y) * (1.0 - soil);
          // Packed earth beneath the outer course, with grass growing back between stones.
          float apron = smoothstep(.045, .46, pv) * (1.0 - smoothstep(.48, .96, pv));
          diffuseColor.rgb = mix(diffuseColor.rgb, dirt, apron * .72);
          float pathK = smoothstep(0.42 + (grain - 0.5) * 0.25, 0.6 + (grain - 0.5) * 0.25, pv);
          if (pathK > 0.001) {
            vec3 fl = flags(vWPos.xz * 2.4 + wander * .42);
            float gap = smoothstep(.025, .085 + .035 * (1.0 - pv), fl.x);
            pathK *= smoothstep(.25, .68, pv + .26 * (fl.z - .5));
            vec3 stone = mix(lin(vec3(0.64, 0.54, 0.41)), lin(vec3(0.82, 0.75, 0.61)), fl.z) * (0.9 + 0.12 * vn2(vWPos.xz * 11.0));
            stone *= 0.9 + 0.12 * smoothstep(0.06, 0.35, fl.x);
            vec3 joint = mix(lin(vec3(0.34, 0.29, 0.22)), lin(vec3(0.33, 0.42, 0.2)), smoothstep(0.4, 0.8, vn2(vWPos.xz * 3.0)));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(joint, stone, gap), pathK);
          }
          // Rain: the ground darkens as it soaks, puddles gather in hollows and on trodden earth, and
          // it all dries out once the rain has passed (puddles last longest).
          if (uWet > 0.01 && vWPos.y > 0.04) {
            float soak = uWet * (1.0 - vMask.w * 0.4);
            diffuseColor.rgb *= 1.0 - soak * mix(0.3, 0.18, vMask.z);
            // Rounded pools, likeliest in dips and on trodden earth and tilled soil.
            float pn = vn2(vWPos.xz * 0.7 + 13.0) * 0.75 + vn2(vWPos.xz * 2.1 + 4.0) * 0.25;
            float site = pn + vShape.x * 0.45 + wear * 0.3 + soil * 0.2 + pathK * 0.1;
            float pud = smoothstep(0.79, 0.83, site + uWet * 0.06) * vMask.y * (1.0 - vMask.z) * smoothstep(0.3, 0.6, uWet);
            // Dark, sky-tinted water with a lighter wet rim where it meets the grass.
            float pudIn = smoothstep(0.81, 0.87, site + uWet * 0.06);
            diffuseColor.rgb = mix(diffuseColor.rgb, lin(vec3(0.3, 0.38, 0.44)) * 0.55, pud * mix(0.55, 1.0, pudIn));
            diffuseColor.rgb *= 1.0 + pud * (1.0 - pudIn) * 0.35;
            tWet = soak;
            tPuddle = pud;
          }
          // Caustics dancing on the shallow seabed.
          float resolveLight = 1.0 - smoothstep(0.07, 0.23, length(fwidth(vWPos.xz)));
          if (vWPos.y < 0.02) {
            float depth = -vWPos.y;
            float c = 0.0;
            if (resolveLight * uCaustic > 0.01 && depth < 4.0) {
              // Shallow ripple marks bend around darker reef outcrops.
              float ripple = sin(dot(vWPos.xz, vec2(9., 16.)) + dt.b * 5. + dt.r * 2.);
              diffuseColor.rgb *= 1. + .095 * ripple * resolveLight * smoothstep(.02,.22,depth)
                * (1. - smoothstep(.65,1.8,depth)) * uCaustic;
              c = caustic(vWPos.xz, uTime) * exp(-depth * 0.65) * smoothstep(0.0, 0.25, depth)
                * resolveLight * uCaustic * (1.0 - 0.85 * uStorm) * (1.0 - smoothstep(2.8, 4.0, depth));
            }
            diffuseColor.rgb += vec3(0.85, 1.0, 0.95) * c * 0.8;
            // Light is absorbed with depth: the seabed fades to deep navy-teal, so deep water reads as
            // dark open ocean and seabed terraces vanish below a couple of metres.
            // Red light goes first, so sand turns turquoise in the shallows, then teal, then navy.
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.125, 0.74, 0.84), smoothstep(0.015, 0.37, depth));
            float absorb = 1.0 - exp(-max(depth - 0.1, 0.0) * 0.8);
            vec3 tint = mix(vec3(0.014, 0.35, 0.31), vec3(0.03, 0.15, 0.24), smoothstep(0.85, 3.45, depth));
            diffuseColor.rgb = mix(diffuseColor.rgb, tint, absorb);
            // Let the field beneath a coral colony read as a shaded patch of reef
            // even after individual sponges have faded from the overview.
            float bedShade = 1.0 - texture2D(uReefBed, vWPos.xz / uWorld + 0.5).a;
            diffuseColor.rgb *= 1.0 - bedShade * smoothstep(0.12, 0.65, depth)
              * (1.0 - smoothstep(2.7, 4.0, depth)) * (0.55 + 0.54 * dt.b);
          }
        }`
      );
  }
}
