import * as THREE from 'three';
import type { World } from '../world/World';

/** One texel per world cell. RG carries the coastal drift, BA the downstream
 * river velocity. Keep them separate where the river passes over the sea. */
export class FlowMap {
  readonly texture: THREE.DataTexture;
  private readonly data: Uint8Array;
  constructor(private world: World) {
    const n = world.N;
    this.data = new Uint8Array(n * n * 4).fill(128);
    this.texture = new THREE.DataTexture(this.data, n, n);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    const weights = new Float32Array(n * n);
    for (const { points } of world.rivers) {
      for (let i = 0; i < points.length; i++) {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
        const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
        if (!length) continue;
        const x = Math.floor(points[i].x + world.half), z = Math.floor(points[i].z + world.half);
        const speed = Math.min(1, .63 + Math.max(0, a.y - b.y) * .45);
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
          if (!world.inBounds(x + u, z + v)) continue;
          const j = (z + v) * n + x + u, k = 4 * j;
          const weight = 1 / (1 + u * u + v * v);
          const blend = weight / (weights[j] + weight);
          weights[j] += weight;
          const scale = 126 * speed * weight ** .4 / length;
          this.data[k + 2] += Math.round((128 + dx * scale - this.data[k + 2]) * blend);
          this.data[k + 3] += Math.round((128 + dz * scale - this.data[k + 3]) * blend);
        }
      }
    }
  }

  refresh(shore: Uint8Array, height: Float32Array, bounds: number[]): void {
    const n = this.world.N, stride = 2 * n;
    const [x0,z0,x1,z1] = bounds;
    const obstacle = (j: number) => Math.max(-2, Math.min(.2, height[j]));
    for (let z = Math.max(1, z0); z <= Math.min(n - 2, z1); z++) {
      for (let x = Math.max(1, x0); x <= Math.min(n - 2, x1); x++) {
        const i = z * n + x, j = 2 * z * stride + 2 * x;
        // Follow contours and turn across the flanks of shoals and rock stacks.
        const nx = (shore[4*j] - 128) / 127, nz = (shore[4*j+1] - 128) / 127;
        const dx = obstacle(j+2) - obstacle(j-2) + this.world.foam[i+1] - this.world.foam[i-1];
        const dz = obstacle(j+2*stride) - obstacle(j-2*stride) + this.world.foam[i+n] - this.world.foam[i-n];
        const speed = (.25 + .29 * shore[4*j+2] / 255) * (1 - .35 * this.world.clearWater[i]);
        const vx = -nz * speed + .36 * dz, vz = nx * speed - .36 * dx;
        const scale = 126 / Math.max(1, Math.hypot(vx, vz));
        this.data[4*i] = 128 + Math.round(scale * vx);
        this.data[4*i+1] = 128 + Math.round(scale * vz);
      }
    }
    this.texture.needsUpdate = true;
  }
}
