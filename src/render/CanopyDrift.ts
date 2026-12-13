import * as THREE from 'three';
import type { PresetName } from '../config';
import type { World } from '../world/World';
import { RNG } from '../world/rng';

const CAP = 32;

/** One batch of golden pollen and occasional tumbling leaves. Positions stay
 * anchored to the island as the camera pans. Only respawn near the new view. */
export class CanopyDrift {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), CAP,
  );
  private rng = new RNG(0x504f4c4c);
  private pose = new THREE.Object3D();
  private motes = Array.from({ length: CAP }, () => ({ x: 0, y: 0, z: 0, age: 1, span: 1 }));

  constructor(private world: World) {
    this.mesh.name = 'Canopy drift';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < CAP; i++) {
      this.mesh.setColorAt(i, new THREE.Color(i % 5 ? 0xffe58a : 0xa4bb43));
    }
  }

  update(dt: number, preset: PresetName, target: THREE.Vector3, radius: number, light: number): void {
    const mesh = this.mesh;
    mesh.count = preset === 'ultra' ? CAP : preset === 'high' ? 20 : 0;
    const visibility = light * (1 - THREE.MathUtils.smoothstep(radius, 12, 26));
    mesh.visible = mesh.count > 0 && visibility > 0.01;
    if (!mesh.visible) return;

    const rng = this.rng, pose = this.pose;
    for (let i = 0; i < mesh.count; i++) {
      const m = this.motes[i], leaf = i % 5 === 0;
      m.age += Math.min(dt, 0.1);
      if (m.age >= m.span) {
        m.x = target.x + rng.range(-9, 9);
        m.z = target.z + rng.range(-9, 9);
        m.y = this.world.heightAt(m.x, m.z);
        const forest = this.world.forest[this.world.cellIndexAt(m.x, m.z)];
        m.age = 0;
        m.span = rng.range(3, 6);
        // Let unsuitable sites sit out a cycle instead of searching per frame.
        if (m.y < 0.2 || !(forest > (leaf ? 0.45 : 0.1))) m.y = -Infinity;
        else m.y += leaf ? 3.4 : rng.range(0.45, 2.6);
      }
      if (m.y === -Infinity) {
        mesh.setMatrixAt(i, pose.matrix.makeScale(0, 0, 0));
        continue;
      }
      const t = m.age / m.span, phase = i + m.age * 2;
      const size = Math.sin(Math.PI * t) * visibility;
      pose.position.set(m.x + 1.6 * t, m.y + (leaf ? -3 * t : 0.16 * Math.sin(phase)), m.z + 0.38 * Math.cos(phase));
      pose.rotation.set(phase, phase * 0.7, i);
      if (leaf) pose.scale.set(0.105 * size, 0.014 * size, 0.047 * size);
      else pose.scale.setScalar(0.027 * size);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
