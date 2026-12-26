import type { World } from '../world/World';

/** Ground smaller than this many cells is a ledge or a pocket, not somewhere to live. */
const POCKET = 60;

/**
 * Which ground joins up on foot: every stretch of land walkers can roam without wading or climbing
 * a cliff, by the path-finder's own rules (one layer a step, no squeezing past rocks at a corner).
 * Buildings are ignored, since they come and go. Worked out once per change of the land.
 */
export class Reach {
  private region = new Int32Array(0);
  private sizes: number[] = [0];
  private seen = '';

  constructor(private world: World) {}

  private refresh(): void {
    const w = this.world, N = w.N, key = `${w.version}:${w.navigationVersion}`;
    if (key === this.seen) return;
    this.seen = key;
    const open = (i: number) => (w.layer[i] >= 1 || w.bridge[i] !== 0) && !w.blocked(i);
    const height = (i: number) => (w.bridge[i] ? Math.max(1, w.layer[i]) : w.layer[i]);
    const region = (this.region = new Int32Array(N * N)), queue = new Int32Array(N * N);
    this.sizes = [0];
    for (let s = 0; s < N * N; s++) {
      if (region[s] || !open(s)) continue;
      const id = this.sizes.length;
      let head = 0, tail = 0;
      region[s] = id;
      queue[tail++] = s;
      while (head < tail) {
        const i = queue[head++], cx = i % N, cz = (i / N) | 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx, z = cz + dz;
          if (x < 0 || z < 0 || x >= N || z >= N) continue;
          const j = z * N + x;
          if (region[j] || !open(j) || Math.abs(height(j) - height(i)) > 1) continue;
          if (dx && dz && (!open(cz * N + x) || !open(z * N + cx))) continue;
          region[j] = id;
          queue[tail++] = j;
        }
      }
      this.sizes.push(tail);
    }
  }

  /** The stretch of ground at a place (0 = water, rock or off the map). */
  at(x: number, z: number): number {
    this.refresh();
    const i = this.world.cellIndexAt(x, z);
    return i < 0 ? 0 : this.region[i];
  }

  /** On a ledge or in a pocket too small to live on. */
  pocket(x: number, z: number): boolean {
    const r = this.at(x, z);
    return r > 0 && this.sizes[r] < POCKET;
  }

  /** The nearest spot (within `max` cells) on the same ground as `home`, clear of buildings. */
  nearestOn(home: { x: number; z: number }, x: number, z: number, max = 15): { x: number; z: number } | null {
    const w = this.world, want = this.at(home.x, home.z), [cx, cz] = w.cellOf(x, z);
    if (!want) return null;
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (let dz = -max; dz <= max; dz++) for (let dx = -max; dx <= max; dx++) {
      const d = dx * dx + dz * dz;
      if (d >= bd || d > max * max || !w.inBounds(cx + dx, cz + dz)) continue;
      const i = w.idx(cx + dx, cz + dz);
      if (this.region[i] !== want || w.occ[i] || w.layer[i] < 1) continue;
      bd = d;
      best = { x: w.centerX(cx + dx), z: w.centerZ(cz + dz) };
    }
    return best;
  }
}
