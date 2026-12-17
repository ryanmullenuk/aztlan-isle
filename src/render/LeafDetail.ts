import * as THREE from 'three';
import { RNG } from '../world/rng';

/** Seamless folded leaf sprays for the broad, otherwise flat faces between real leaves.
 * One 64 KiB channel, filtered down to the average tone in distant crowns. */
let tile: THREE.DataTexture | undefined;
export function leafDetail(): THREE.DataTexture {
  if (tile) return tile;
  const n = 256, data = new Uint8Array(n * n).fill(74);
  const rng = new RNG(703);
  for (let i = 0; i < 78; i++) {
    const x = rng.next() * n, y = rng.next() * n, angle = rng.next() * 6.28;
    const shade = rng.range(94, 144);
    for (let j = 0; j < 6; j++) {
      const a = angle + j * 1.047 + rng.range(-0.32, 0.32);
      const c = Math.cos(a), s = Math.sin(a), len = rng.range(16, 30);
      for (let v = -30; v <= 30; v++) for (let u = -30; u <= 30; u++) {
        const t = (u * c + v * s) / len;
        if (t <= 0 || t >= 1) continue;
        const across = (v * c - u * s) / len + 0.09 * t * t;
        const width = t * (1 - t) * (1.02 - .31 * t);
        if (Math.abs(across) > width + .07) continue;
        const k = ((Math.floor(y + v) + n) % n) * n + (Math.floor(x + u) + n) % n;
        // Overlapping shadows, a pale midrib and a curled light edge.
        if (Math.abs(across) > width) {
          data[k] = Math.max(36, data[k] * .74);
          continue;
        }
        const rib = Math.abs(across) < .022 ? 32 : 0;
        const rim = across > width - .036 ? 15 : 0;
        data[k] = Math.min(255, shade + 48 * t + (across > 0 ? 24 : -22) + rib + rim);
      }
    }
  }
  tile = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  return tile;
}
