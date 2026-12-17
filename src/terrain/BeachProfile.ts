import type { World } from '../world/World';
import { smoothstep } from '../world/noise';

/** Small scallops shared by the visible sand and surf. Leave navigation, foundations,
 * submerged habitats and the playable terrain heights alone. Sample only at mesh rebuild. */
export function beachHeight(x: number, z: number, h: number): number {
  if (Math.abs(h) >= 0.27) return h;
  const envelope = 1 - smoothstep(0.04, 0.27, Math.abs(h));
  const ripple = 0.073 * Math.sin(x * 0.83 + z * 0.63 + Math.sin(z * 1.13))
    + 0.034 * Math.sin(z * 1.87 - x * 1.16) + 0.016 * Math.sin(x * 3.1 + z * 2.4);
  return h + envelope * ripple;
}

/** On steep banks a vertical ripple alone is almost invisible. Sample across the
 * slope too, with the same coordinates in the shadow, ground and sea buffers. */
export function shoreSample(world: World, x: number, z: number, h = world.heightAt(x, z)): number {
  if (Math.abs(h) >= 0.27) return h;
  const dx = 0.38 * Math.sin(z * 0.88 + Math.sin(x * 0.61));
  const dz = 0.38 * Math.sin(x * 1.04 - Math.sin(z * 0.52));
  const shift = Math.max(-0.13, Math.min(0.13, world.heightAt(x + dx, z + dz) - h));
  return beachHeight(x, z, h) + shift * (1 - smoothstep(0.03, 0.27, Math.abs(h)));
}
