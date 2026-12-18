import type { BufferGeometry } from 'three';

// Clay, sun-bleached lime, honey thatch and cool volcanic stone. Keep saturated
// paints recognisable and leave leaves, lights and water alone.
const finishes = [[1.10,.89,.79], [1.08,1.09,1.07], [1.08,.99,.77], [.82,.92,1.04]];

export function finishWalls(geo: BufferGeometry, seed: number, stage: number): void {
  const { color, position, aVeg } = geo.attributes;
  const [red, green, blue] = finishes[(Math.imul(seed ^ (seed >>> 8), 2654435761) >>> 30)];
  const age = stage / 6;
  for (let i = 0; i < position.count; i++) {
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    if (aVeg.getY(i) > .5 || g > r * 1.1 || b > r * 1.15 || r > 1 || r > g * 3) continue;
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const patch = .5 + .25 * Math.sin(3*x + seed + y) + .25 * Math.cos(4*z - 2*y);
    const dirt = (.23 + age * .77) * Math.max(0, 1 - y * 1.6) * (.16 + .28 * patch);
    const bleach = (.24 + .76 * age) * patch * Math.min(1, Math.max(0, y - .45)) * .15;
    color.setXYZ(i, r * red * (1 - dirt) + bleach * .58,
      g * green * (1 - dirt * .84) + bleach * .49, b * blue * (1 - dirt * 1.1) + bleach * .39);
  }
}
