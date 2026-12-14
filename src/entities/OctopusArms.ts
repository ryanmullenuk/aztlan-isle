import * as THREE from 'three';

const TAU = 2 * Math.PI;
const clamp = THREE.MathUtils.clamp;
const axis = new THREE.Vector3(), direction = new THREE.Vector3(), elbow = new THREE.Vector3();
const delta = new THREE.Vector3(), anchor = new THREE.Vector3(), goal = new THREE.Vector3();
const rotation = new THREE.Quaternion(), inverse = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);

/** The underside just behind the curled tip takes the weight. Keep its
 * planted position in world space so a turn does not drag it across the bed. */
export class OctopusArm {
  private joints: THREE.Object3D[];
  private base: THREE.Quaternion[];
  private radial: THREE.Vector3;
  private hinge: THREE.Vector3;
  private plant = new THREE.Vector3();
  private previous = -1;
  private phase: number;
  private upper: number;
  private lower: number;

  constructor(root: THREE.Object3D, index: number, right: boolean) {
    const mid = root.children[0], pad = mid.children[0], curl = pad.children[0];
    this.joints = [root, mid, pad, curl, curl.children[0]];
    this.base = this.joints.map(j => j.quaternion.clone());
    this.radial = mid.position.clone().setY(0).normalize();
    this.hinge = new THREE.Vector3().crossVectors(up, this.radial);
    this.upper = mid.position.length();
    this.lower = pad.position.length();
    this.phase = ((index - 1) * 0.375 + (right ? 0.5 : 0)) % 1;
  }

  release(): void { this.previous = -1; }

  restore(): void {
    for (let i = 0; i < this.joints.length; i++) this.joints[i].quaternion.copy(this.base[i]);
  }

  pose(hipInverse: THREE.Matrix4, gait: number, crawl: number, stroke: number, swim: number, rhythm: number, bed: (x: number, z: number) => number): void {
    const [root, mid, pad, curl, tip] = this.joints;
    for (let i = 0; i < this.joints.length; i++) this.base[i].copy(this.joints[i].quaternion);
    const phase = TAU * this.phase;
    const idle = Math.sin(rhythm + phase) * (1 - swim) * (1 - crawl);
    const beat = TAU * stroke + 0.32 * Math.sin(phase);
    // Fold under the mantle during propulsion, then fan open in the glide.
    // Each successive joint follows the previous one through the stroke.
    const squeeze = swim * (0.46 + 0.24 * Math.sin(beat + 0.4));
    root.rotateOnAxis(this.hinge, squeeze);
    root.rotateX(0.38 * swim);
    mid.rotateOnAxis(this.hinge, swim * (0.21 + 0.28 * Math.sin(beat - 0.55)));
    mid.rotateX(0.24 * swim);
    pad.rotateOnAxis(this.hinge, 0.13 * idle + 0.4 * swim * Math.sin(beat - 1.2));
    curl.rotateOnAxis(this.hinge, 0.24 * idle + 0.48 * swim * Math.sin(beat - 1.95));
    tip.rotateOnAxis(this.hinge, 0.21 * Math.sin(rhythm + phase - 1) * (1 - swim) + 0.32 * swim * Math.sin(beat - 2.6));

    if (crawl < 0.001) { this.release(); return; }
    const u = (gait + this.phase) % 1;
    const swing = clamp((u - 0.61) / 0.39, 0, 1);
    const lift = Math.sin(Math.PI * swing) ** 2;
    const hips = root.parent!;
    // The next foothold is slightly ahead of the shoulder. A half-stride
    // offset between opposite arms keeps several pads planted at all times.
    goal.copy(root.position).addScaledVector(this.radial, 0.63);
    goal.z += 0.23;
    goal.applyMatrix4(hips.matrixWorld);
    if (this.previous < 0 || u < this.previous) this.plant.copy(goal);
    this.previous = u;
    anchor.copy(this.plant).lerp(goal, swing * swing * (3 - 2 * swing));
    anchor.y = bed(anchor.x, anchor.z) + 0.023 + lift * 0.055;
    // Solve shoulder and elbow in pelvis space, limiting reach on steep terrain.
    delta.copy(anchor).applyMatrix4(hipInverse).sub(root.position);
    const reach = clamp(delta.length(), this.upper - this.lower + 0.01, this.upper + this.lower - 0.005);
    direction.copy(delta).normalize();
    const along = (this.upper ** 2 - this.lower ** 2 + reach ** 2) / (2 * reach);
    axis.copy(up).addScaledVector(direction, -direction.y).normalize();
    elbow.copy(direction).multiplyScalar(along).addScaledVector(axis, Math.sqrt(Math.max(0, this.upper ** 2 - along ** 2)));
    rotation.setFromUnitVectors(axis.copy(mid.position).normalize(), elbow.normalize());
    root.quaternion.slerp(rotation, crawl);
    inverse.copy(rotation).invert();
    delta.copy(direction).multiplyScalar(reach).addScaledVector(elbow, -this.upper).applyQuaternion(inverse).normalize();
    rotation.setFromUnitVectors(axis.copy(pad.position).normalize(), delta);
    mid.quaternion.slerp(rotation, crawl);
    // Unroll the outer arm against the ground, then curl it clear on recovery.
    pad.quaternion.slerp(inverse.premultiply(rotation.invert()), crawl);
    pad.rotateOnAxis(this.hinge, crawl * (0.27 - 0.58 * lift));
    curl.rotateOnAxis(this.hinge, -0.52 * lift * crawl);
  }
}
