import * as THREE from 'three';
import type { World } from './World';

type P = { x: number; y: number; z: number };

type Fall = { x: number; z: number; dx: number; dz: number; poolR: number; poolY?: number };

/**
 * The smooth line a river follows, its water never rising on the way down. By a waterfall it leaves
 * the pool at the pool's own level and tumbles over the rim to the river below in a short cascade.
 */
export function riverCourse(points: P[], fall?: Fall | null): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)), false, 'centripetal');
  const pts = curve.getSpacedPoints(points.length * 3);
  for (let k = 1; k < pts.length; k++) pts[k].y = Math.min(pts[k].y, pts[k - 1].y);
  if (fall?.poolY !== undefined) {
    const l0 = fall.poolR + 1.2, px = fall.x + fall.dx * l0, pz = fall.z + fall.dz * l0;
    for (const p of pts) {
      if ((p.x - fall.x) * fall.dx + (p.z - fall.z) * fall.dz < 2) continue;
      const k = THREE.MathUtils.smoothstep(Math.hypot(p.x - px, p.z - pz), fall.poolR + 1.1, fall.poolR + 3);
      p.y = Math.max(p.y, fall.poolY + (p.y - fall.poolY) * k);
    }
  }
  return pts;
}

/** How far the bed is cut below the water, and the distances from the course where its banks start and end. */
export const RIVER_CUT = { depth: 0.32, flat: 0.75, bank: 1.4 };

/**
 * The blurred layer field smooths the narrow river bed away where the land beside it is higher, so
 * the ground came up through the water and the river broke into ponds. Below the waterfall's pool
 * the channel is cut into the surface along the course instead (see World.heightAt). Not saved:
 * worked out from the river on every load, once the waterfall is shaped.
 */
export function cutRiver(w: World): void {
  w.riverCut.clear();
  const river = w.rivers[0], f = w.waterfall;
  if (!river || !f || river.points.length < 3) return;
  const l0 = f.poolR + 1.2, px = f.x + f.dx * l0, pz = f.z + f.dz * l0;
  const pts = riverCourse(river.points, f), reach = RIVER_CUT.bank;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const past = (p: P) => (p.x - f.x) * f.dx + (p.z - f.z) * f.dz > l0 * 0.5 && Math.hypot(p.x - px, p.z - pz) > f.poolR + 0.6;
    if (!past(a) || !past(b)) continue;
    const [x0, z0] = w.cellOf(Math.min(a.x, b.x) - reach, Math.min(a.z, b.z) - reach);
    const [x1, z1] = w.cellOf(Math.max(a.x, b.x) + reach, Math.max(a.z, b.z) + reach);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (!w.inBounds(cx, cz)) continue;
      const i = w.idx(cx, cz), list = w.riverCut.get(i);
      const s = [a.x, a.z, a.y, b.x, b.z, b.y];
      if (list) list.push(s); else w.riverCut.set(i, [s]);
    }
  }
}

/** Ground height `h` at a point with the river's channel cut into it (it only ever lowers the ground). */
export function riverBedAt(w: World, x: number, z: number, h: number): number {
  const near = w.riverCut.get(w.cellIndexAt(x, z));
  if (!near) return h;
  let best = Infinity, y = 0;
  for (const [ax, az, ay, bx, bz, by] of near) {
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best) { best = d; y = ay + (by - ay) * t; }
  }
  const bed = y - RIVER_CUT.depth;
  return bed < h ? h + (bed - h) * (1 - THREE.MathUtils.smoothstep(best, RIVER_CUT.flat, RIVER_CUT.bank)) : h;
}
