import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _s = new THREE.Sphere();

/**
 * What the camera can see this frame, shared by every system that animates many entities: a
 * frustum test (with a margin so shadows and limbs don't pop at the screen edge) and distance.
 * Off-screen entities keep simulating but skip posing and drawing their parts.
 */
export const View = {
  frustum: new THREE.Frustum(),
  cam: new THREE.Vector3(),
  frame: 0,
  seconds: 0,
  ready: false,

  update(camera: THREE.Camera, dt = 1 / 60): void {
    this.seconds += Math.max(0, dt);
    camera.updateMatrixWorld();
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(_m);
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    this.frame++;
    this.ready = true;
  },

  /** Is a sphere at (x, y, z) of radius r (plus a small margin) on screen? */
  sees(x: number, y: number, z: number, r = 0.5): boolean {
    if (!this.ready) return true;
    _s.center.set(x, y, z);
    _s.radius = r + 1.2;
    return this.frustum.intersectsSphere(_s);
  },

  /** Only small scenery actors opt in. Test the full width above their head
   * at a low viewing angle, leaving the normal overhead camera on the cheap path. */
  blocker: null as null | ((x: number, z: number) => number),
  obscured(x: number, top: number, z: number, radius: number): boolean {
    if (!this.ready || !this.blocker) return false;
    const dx = this.cam.x - x, dz = this.cam.z - z, dy = this.cam.y - top;
    const d2 = dx * dx + dz * dz;
    if (d2 < 64 || dy * dy > .36 * d2) return false;
    const d = Math.sqrt(d2), sx = dx / d, sz = dz / d;
    for (let step = 1.5; step < Math.min(d - 1, 22); step += step < 6 ? 1 : 3) {
      const px = x + sx * step, pz = z + sz * step;
      const y = top + dy * step / d + .16;
      if (this.blocker(px, pz) > y &&
          this.blocker(px - sz * radius, pz + sx * radius) > y &&
          this.blocker(px + sz * radius, pz - sx * radius) > y) return true;
    }
    return false;
  },

  /** Squared distance from the camera. */
  dist2(x: number, y: number, z: number): number {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    return dx * dx + dy * dy + dz * dz;
  },
};
