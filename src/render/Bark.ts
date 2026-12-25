import * as THREE from 'three';

let tile: THREE.DataTexture | undefined;

/** Tileable bark ridges in red, damp lichen patches in green. Baked once. */
export function barkTexture(): THREE.DataTexture {
  if (tile) return tile;
  const n = 128, bytes = new Uint8Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * Math.PI * 2 / n, y = j * Math.PI * 2 / n;
    const phase = 12 * x + 1.35 * Math.sin(3 * x + y) + .72 * Math.cos(5 * x - 2 * y);
    const ridge = (.5 + .5 * Math.cos(phase)) ** 4;
    const split = Math.sin(2 * phase + 2 * Math.sin(y + 5 * x));
    const fleck = Math.sin(37 * x + 13 * y) * Math.sin(21 * y - 29 * x);
    const k = 2 * (i + j * n);
    bytes[k] = 148 - 94 * ridge + 21 * split + 16 * fleck;
    bytes[k + 1] = 128 + 52 * Math.sin(2 * x + y) + 37 * Math.sin(4 * y - x) + 30 * fleck;
  }
  tile = new THREE.DataTexture(bytes, n, n, THREE.RGFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.generateMipmaps = true;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  return tile;
}
