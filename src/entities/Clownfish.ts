import * as THREE from 'three';
import { fishMaterial } from '../render/materials';
import { View } from '../render/View';
import { RNG } from '../world/rng';
import { World } from '../world/World';
import { SEA_SURFACE } from '../water/Water';
import { fishGeometry } from './fishModels';
import { swapToFish } from './creatureAssets';
import { habitatFit } from './Habitat';

/** A big anemone that a pair of clownfish lives in: where it stands and its scale. */
export interface AnemoneHost {
  x: number;
  z: number;
  s: number;
}

/** How far an anemone's tentacles reach from its middle, and a clownfish's length, at scale 1. */
const REACH = 0.2, LENGTH = 0.07;
/** Beyond this distance (squared) the fish are too small to see: neither moved nor drawn. */
const FAR2 = 42 * 42;

const _past = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();

/**
 * Clownfish: two orange-and-white fish to each host anemone. They never leave it: each weaves
 * round and through the tentacles on its own wandering loop (the pair circling opposite ways),
 * rising and sinking among the tips. If the sea floor is reshaped so the anemone shrinks or goes,
 * its fish shrink or go with it.
 */
export class Clownfish {
  readonly mesh: THREE.InstancedMesh;
  /** How much of its full size each host has room for (0 = not there). */
  readonly fits: number[] = [];
  private base: number[] = [];
  private phase: number[] = [];
  private modelLen: number;
  private time = 0;

  constructor(private world: World, readonly hosts: AnemoneHost[], private top: number) {
    const geo = fishGeometry('clown', 'hi');
    geo.computeBoundingBox();
    this.modelLen = Math.max(0.01, geo.boundingBox!.max.z - geo.boundingBox!.min.z);
    const rng = new RNG(world.seed * 71 + 29);
    for (let i = 0; i < hosts.length * 2; i++) this.phase.push(rng.next());
    const mat = fishMaterial(9, {}, SEA_SURFACE);
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, hosts.length * 2));
    this.mesh.name = 'clownfish';
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    swapToFish('clownfish', this.modelLen, [this.mesh]);
    this.refresh();
  }

  /** The sea floor changed: work out again which anemones are there, and how big. */
  refresh(): void {
    this.hosts.forEach((h, i) => {
      this.fits[i] = habitatFit(this.world, h.x, h.z, this.top * h.s, 0.25 * h.s);
      this.base[i] = this.world.heightAt(h.x, h.z) - 0.02;
    });
  }

  /** Where fish `j` (0 or 1) of host `i` is at time `t`. */
  place(i: number, j: number, t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const h = this.hosts[i], k = h.s * this.fits[i], ph = this.phase[i * 2 + j];
    // Ease into short forays, then hover and dip back into the tentacles.
    // A positive angular speed keeps the nose from flipping at a pause.
    const beat = t * (1.12 + 0.28 * ph) + ph * 19;
    const dart = 0.5 + 0.5 * Math.cos(beat);
    const travel = beat + 0.78 * Math.sin(beat);
    const ang = ph * Math.PI * 2 + (j ? -1 : 1) * travel * 0.68;
    const spread = 0.32 + 0.12 * Math.sin(t * 0.52 + ph * 23);
    const rad = REACH * k * (spread + 0.24 * dart);
    // When the loops cross, one partner passes among the stems while
    // the other skims the tips. Both rise and fall with the same swell.
    const swell = 0.05 * Math.sin(t * 1.2 + h.x + h.z);
    const y = this.base[i] + this.top * k * (0.51 + 0.25 * j + 0.12 * dart + swell);
    return out.set(h.x + Math.cos(ang) * rad, Math.min(y, SEA_SURFACE - 0.095), h.z + Math.sin(ang) * rad);
  }

  update(dt: number): void {
    this.time += dt;
    let n = 0;
    for (let i = 0; i < this.hosts.length; i++) {
      const h = this.hosts[i];
      if (this.fits[i] <= 0 || View.dist2(h.x, this.base[i], h.z) > FAR2) continue;
      const scale = (LENGTH * h.s * this.fits[i]) / this.modelLen;
      for (let j = 0; j < 2; j++) {
        this.place(i, j, this.time, _p);
        this.place(i, j, this.time + 0.1, _n);
        // Nose along the way it is going (the model faces +z), tipped a little as it climbs or dives.
        const dx = _n.x - _p.x, dz = _n.z - _p.z;
        const speed = Math.hypot(dx, dz);
        this.place(i, j, this.time - 0.1, _past);
        const px = _p.x - _past.x, pz = _p.z - _past.z;
        const turn = Math.atan2(pz * dx - px * dz, px * dx + pz * dz);
        const bank = -THREE.MathUtils.clamp(turn, -0.32, 0.32) * Math.min(1, speed / (scale * this.modelLen * 0.12));
        const pitch = Math.atan2(_n.y - _p.y, speed + 0.002 * h.s * this.fits[i]);
        _e.set(-0.5 * pitch, Math.atan2(dx + px, dz + pz), bank, 'YXZ');
        this.mesh.setMatrixAt(n++, _m.compose(_p, _q.setFromEuler(_e), _s.setScalar(scale)));
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
