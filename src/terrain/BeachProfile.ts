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
