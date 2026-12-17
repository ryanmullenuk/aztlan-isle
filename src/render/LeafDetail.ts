import * as THREE from 'three';
import { RNG } from '../world/rng';

/** Seamless folded leaf sprays for the broad, otherwise flat faces between real leaves.
 * One 64 KiB channel, filtered down to the average tone in distant crowns. */
let tile: THREE.DataTexture | undefined;
export function leafDetail(): THREE.DataTexture {
  if (tile) return tile;
  const n = 256, data = new Uint8Array(n * n).fill(88);
  const rng = new RNG(703);
  for (let i = 0; i < 118; i++) {
    const x = rng.next() * n, y = rng.next() * n, angle = rng.next() * 6.28;
    const shade = rng.range(92, 157);
    for (let j = 0; j < 6; j++) {
      const a = angle + j * 1.047 + rng.range(-0.32, 0.32);
      const c = Math.cos(a), s = Math.sin(a), len = rng.range(12, 24);
      for (let v = -24; v <= 24; v++) for (let u = -24; u <= 24; u++) {
        const t = (u * c + v * s) / len;
        if (t <= 0 || t >= 1) continue;
        const across = (v * c - u * s) / len + 0.09 * t * t;
        if (Math.abs(across) > t * (1 - t) * 0.79) continue;
        const k = ((Math.floor(y + v) + n) % n) * n + (Math.floor(x + u) + n) % n;
        data[k] = shade + 40 * t + (across > 0 ? 20 : -19);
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
