import * as THREE from 'three';
import { View } from '../render/View';
import { JETTY } from '../config';
import { SEA_SURFACE, type Water } from '../water/Water';
import type { Boat } from './Boats';
import { fishGeometry } from './fishModels';

export const LAND_SECONDS = 1.65;
export const UNLOAD_SECONDS = 2.2;
const HAUL_SECONDS = 2.8;
const COLS = 24, ROWS = 7, STRIDE = COLS + 1, LEAD = 9;
const { lerp, smoothstep } = THREE.MathUtils;
const angles = Array.from({ length: COLS }, (_, i) => {
  const a = 2 * Math.PI * i / COLS;
  return { x: Math.cos(a), z: Math.sin(a), a };
});

/** Shared across the fleet. Each boat owns only its moving buffers and instances. */
export function netGear() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.beginPath();
  for (let i = -128; i <= 256; i += 16) {
    g.moveTo(i, 0); g.lineTo(i + 128, 128);
    g.moveTo(i, 0); g.lineTo(i - 128, 128);
  }
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(77,47,25,0.55)';
  g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = '#ffe3ac';
  g.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  const twine = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  twine.forceSinglePass = true;
  return {
    twine, rope: new THREE.LineBasicMaterial({ color: 0xffdb99 }),
    cork: new THREE.IcosahedronGeometry(1, 0), corkMat: new THREE.MeshLambertMaterial({ color: 0xf49c38 }),
    fish: fishGeometry('silver', 'lo'),
  };
}

function positions(count: number) {
  return new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
}

/** One continuous net from the fisher's hands to the water and back onto the pier.
 * Radial rows become the sides of the bag as its drawstring closes. */
export class FishingNet extends THREE.Group {
  side = 1;
  private readonly cloth = positions(STRIDE * (ROWS + 1));
  private readonly cord = positions(STRIDE + LEAD);
  private readonly sheet = new THREE.BufferGeometry();
  private readonly line = new THREE.BufferGeometry();
  private readonly floats: THREE.InstancedMesh;
  private readonly fish: THREE.InstancedMesh;
  private readonly instancePose = new THREE.Matrix4();
  private readonly grip = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly targetRotation = new THREE.Matrix4();
  private towing = false;

  constructor(gear: ReturnType<typeof netGear>, fishMat: THREE.Material) {
    super();
    this.visible = false;
    const uv: number[] = [], index: number[] = [];
    for (let r = 0; r <= ROWS; r++) {
      for (let i = 0; i <= COLS; i++) {
        uv.push(2 * i / COLS, r / ROWS);
        const j = r * STRIDE + i;
        if (r && i) index.push(j - STRIDE - 1, j - STRIDE, j, j - STRIDE - 1, j, j - 1);
      }
    }
    this.sheet.setIndex(index);
    this.sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.sheet.setAttribute('position', this.cloth);
    this.line.setAttribute('position', this.cord);
    const net = new THREE.Mesh(this.sheet, gear.twine);
    net.renderOrder = 15;
    this.floats = new THREE.InstancedMesh(gear.cork, gear.corkMat, COLS / 3);
    this.fish = new THREE.InstancedMesh(gear.fish, fishMat, 9);
    this.add(net, new THREE.Line(this.line, gear.rope), this.floats, this.fish);
    // All vertices move within a few units of the group's origin.
    for (const part of [this.floats, this.fish, this.sheet, this.line]) part.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  }

  update(b: Boat, dt: number, time: number, water: Pick<Water, 'waveHeight'>, haulCount: number, finalCast: boolean): void {
    const casting = b.state === 'netting', unloading = b.state === 'unloading';
    this.visible = casting || (b.catch > 0 && (b.state === 'return' || unloading));
    if (!this.visible) { this.towing = false; return; }

    const sin = Math.sin(b.heading), cos = Math.cos(b.heading);
    const size = b.sail ? 1.14 : 1;
    const elapsed = JETTY.netSeconds - b.timer;
    const flight = casting ? THREE.MathUtils.clamp((elapsed - 0.32) / (LAND_SECONDS - 0.32), 0, 1) : 1;
    const arc = 4 * flight * (1 - flight);
    const haul = casting ? 1 - smoothstep(b.timer, 0, HAUL_SECONDS) : 1;
    const close = casting ? smoothstep(haul, 0, 0.78) : 1;
    const lift = unloading ? 1 - smoothstep(b.timer, 0.25, UNLOAD_SECONDS) : 0;
    const pull = Math.sin(haul * Math.PI * 4) * haul * (1 - haul);
    // The rower pivots about the bench. Follow that pivot, including the roll of the hull.
    const grip = this.grip.set(0, 0.185, 0.15).applyQuaternion(b.rower.quaternion)
      .addScaledVector(b.rower.position, b.mesh.scale.x).applyQuaternion(b.mesh.quaternion);
    const gripX = grip.x * cos - grip.z * sin, gripZ = grip.x * sin + grip.z * cos;
    const across = casting ? lerp(gripX, this.side * size * (1.34 - 0.88 * haul + 0.1 * pull), flight) : 0;
    const along = casting ? lerp(gripZ, -0.08 - 0.16 * haul, flight) : b.mooring || unloading ? lerp(-0.69 * size, -1.31, lift) : -1.52 * size;
    const gather = casting ? 1 - smoothstep(b.timer, 0, 0.68) : 0;
    // Gather a repeat cast into the hands. On the final haul feed the full bag
    // aft along the outside of the gunwale, clear of the seated crew.
    const tow = casting && finalCast && b.catch + haulCount > 0;
    const lateral = lerp(across, tow ? this.side * 0.43 * size : gripX, gather);
    const forward = lerp(along, tow ? -0.98 * size : gripZ, gather);
    const x = b.x + cos * lateral + sin * forward, z = b.z - sin * lateral + cos * forward;
    const sea = SEA_SURFACE + 0.071 + 0.035 * Math.tanh(6 * water.waveHeight(x, z, time));
    const y = casting ? lerp(b.ride.y + grip.y, sea, flight) + 0.73 * arc + (tow ? 0.08 : 0.22) * haul ** 3
      : unloading ? lerp(b.ride.y + 0.44, 0.52, lift) + 0.25 * Math.sin(lift * Math.PI)
      : b.mooring ? b.ride.y + 0.44 : sea + 0.08 + 0.024 * Math.sin(4 * time);
    this.target.set(x, y, z);
    // Lag in world space so the load trails round corners instead of swinging like a rigid boom.
    if (b.state === 'return' && this.towing) this.position.lerp(this.target, 1 - Math.exp(-dt * (b.mooring ? 6 : 4)));
    else this.position.copy(this.target);
    this.towing = true;
    this.rotation.y = b.heading;

    if (!View.sees(x, y, z, 3)) { this.visible = false; return; }
    const spread = smoothstep(flight, 0.04, 0.95);
    const load = 0.19 + 0.1 * Math.min(1, (b.catch + haulCount) / JETTY.catchPerTrip);
    const bag = size * (casting ? lerp(0.19, tow ? load : 0.075, gather) : load);
    const radius = size * lerp(0.07, 0.95, spread);
    const settle = smoothstep(lift, 0.72, 1);
    for (let i = 0; i <= COLS; i++) {
      const dir = angles[i % COLS];
      const wave = Math.sin(dir.a * 3 + time * 2.5);
      const fold = 0.05 * wave - (i % 3 ? 0.018 : 0);
      for (let r = 0; r <= ROWS; r++) {
        const t = r / ROWS;
        const width = lerp(radius * t, bag * Math.sin(t * 2.8) * (1 + 0.22 * settle), close);
        const radial = width * (1 + fold + arc * 0.17 * dir.x * this.side);
        const depth = (0.045 + 0.018 * Math.sin(2.6 * time + t * 4)) * (1 - t * t);
        const drop = lerp(-depth * spread + arc * (0.1 - t * 0.24), bag * 1.62 * (t - 0.5) * (1 - 0.38 * settle), close);
        const ripple = t * (0.026 * wave + (i % 3 ? -0.014 : 0) + arc * this.side * dir.x * 0.17);
        this.cloth.setXYZ(r * STRIDE + i, radial * dir.x, drop + ripple, radial * dir.z);
      }
      const k = ROWS * STRIDE + i;
      if (i < COLS && i % 3 === 0) {
        const s = lerp(0.045, 0.026, close);
        this.instancePose.makeScale(s, s * 0.72, s).setPosition(this.cloth.getX(k), this.cloth.getY(k), this.cloth.getZ(k));
        this.floats.setMatrixAt(i / 3, this.instancePose);
      }
    }
    this.cloth.needsUpdate = this.floats.instanceMatrix.needsUpdate = true;
    // Lead rope leaves the near edge and sags under its own weight.
    const dx = b.x - this.position.x, dz = b.z - this.position.z;
    const inHand = casting || unloading || b.mooring;
    const handX = dx * cos - dz * sin + (inHand ? gripX : 0);
    const handY = b.ride.y + (inHand ? grip.y : 0.18) - this.position.y;
    const handZ = dx * sin + dz * cos + (inHand ? gripZ : -0.68 * size);
    const near = casting ? (this.side > 0 ? COLS / 2 : 0) : COLS / 4;
    // Start the closed rim at the attachment point, then continue out along the lead.
    for (let i = 0; i <= COLS; i++) this.cord.copyAt(i, this.cloth, ROWS * STRIDE + (i + near) % COLS);
    for (let i = 1; i <= LEAD; i++) {
      const t = i / LEAD;
      this.cord.setXYZ(COLS + i, lerp(this.cord.getX(0), handX, t),
        lerp(this.cord.getY(0), handY, t) - 0.33 * t * (1 - t), lerp(this.cord.getZ(0), handZ, t));
    }
    this.cord.needsUpdate = true;
    this.fish.count = casting && !tow ? haulCount : Math.min(9, b.catch + haulCount);
    this.fish.visible = (tow || gather < 0.6) && (!View.ready || View.dist2(x, y, z) < 32 * 32) && close > 0.15 && this.fish.count > 0;
    if (!this.fish.visible) return;
    for (let i = 0; i < this.fish.count; i++) {
      const a = i * 2.4, flick = Math.sin(time * 11 + i * 13.1);
      this.instancePose.makeRotationY(a).multiply(this.targetRotation.makeRotationX(flick * 0.35));
      this.instancePose.setPosition(Math.sin(a) * bag * 0.4, bag * ((i % 3 - 1) * 0.22 + flick * 0.07) - (1 - close) * 0.14, Math.cos(a) * bag * 0.4);
      this.fish.setMatrixAt(i, this.instancePose);
    }
    this.fish.instanceMatrix.needsUpdate = true;
  }

  override dispose(): void {
    this.sheet.dispose();
    this.line.dispose();
    this.floats.dispose();
    this.fish.dispose();
  }
}
