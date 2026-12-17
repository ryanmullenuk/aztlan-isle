import type { CameraRig, FlyoverPose } from './CameraRig';
import type { CinematicSubject } from './Cinematics';
import type { WildlifeSubject } from './WildlifeView';

export const IDLE_SECONDS = 90;
type Point = { x: number; z: number; y?: number };
type Stop = { point: () => Point | null; distance: number; pitch: number; hold: number };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A tour drives the rendered pose only. The player's goal remains available to autosave. */
export class Flyover {
  private idle = 0;
  private step = 0;
  private elapsed = 0;
  private travel = 0;
  private stopAt?: Stop;
  private from!: FlyoverPose;
  private target!: Required<Point>;
  private previousAnimal = '';

  constructor(private rig: CameraRig, private scenery: (index: number) => Point,
    private animals: () => WildlifeSubject[], private sky: () => boolean,
    private onChange: (active: boolean) => void) {}

  get active(): boolean { return !!this.stopAt; }

  updateIdle(dt: number, available: boolean, unobstructed: () => boolean): void {
    if (this.active || !available) { this.idle = 0; return; }
    this.idle += dt;
    // Avoid checking menu DOM every frame of normal play.
    if (this.idle >= IDLE_SECONDS) {
      this.idle = 0;
      if (unobstructed()) this.start();
    }
  }

  start(): void {
    if (this.active) return;
    this.idle = this.step = 0;
    this.rig.flyoverPose = { ...this.rig.cur, height: this.rig.target.y, pitch: this.rig.pitchDegrees };
    this.next();
    this.onChange(true);
  }

  interrupt(): void {
    this.idle = 0;
    if (!this.active) return;
    this.stopAt = undefined;
    this.rig.endFlyover();
    this.onChange(false);
  }

  event(subject: CinematicSubject): void {
    if (!this.active) return;
    const point = typeof subject === 'function' ? subject : () => subject;
    const at = point();
    if (at) this.visit({ point, distance: Math.max(24, (at.radius ?? 3) * 5), pitch: 33, hold: 8 }, at);
  }

  private next(): void {
    const index = this.step++;
    if (index % 2) {
      const subjects = this.animals();
      // Prefer nearby creatures to avoid long crossings at close range.
      const pose = this.rig.flyoverPose!;
      let best = Infinity, picked: WildlifeSubject | undefined, at: Point | null = null;
      for (const animal of subjects) {
        if (animal.id === this.previousAnimal) continue;
        const p = animal.position();
        if (!p) continue;
        const d = Math.hypot(p.x - pose.x, p.z - pose.z);
        if (d < best) { best = d; picked = animal; at = p; }
      }
      if (picked && at) {
        this.previousAnimal = picked.id;
        // Look down through the canopy for land animals, skim lower over the reef.
        const pitch = this.rig.surfaceAt(at.x, at.z) > 0 ? 46 : 31;
        this.visit({ point: picked.position, distance: Math.max(12, picked.distance * 1.25), pitch, hold: 9 }, at);
        return;
      }
    }
    const view = this.scenery(Math.floor(index / 2));
    const sky = index % 4 === 0 && this.sky();
    const at = sky ? { ...view, y: (view.y ?? 0) + 10 } : view;
    this.visit({ point: () => at, distance: sky ? 82 : 63, pitch: sky ? 2 : 34, hold: sky ? 11 : 6 }, at);
  }

  private visit(stop: Stop, at: Point): void {
    this.from = { ...this.rig.flyoverPose! };
    this.stopAt = stop;
    this.elapsed = 0;
    this.target = { x: at.x, z: at.z, y: at.y ?? this.rig.surfaceAt(at.x, at.z) };
    const crossing = Math.hypot(at.x - this.from.x, at.z - this.from.z);
    const zoom = Math.abs(Math.log(this.from.dist / stop.distance));
    this.travel = Math.min(21, 5 + crossing / 10 + zoom * 2);
  }

  update(dt: number): void {
    const stop = this.stopAt, pose = this.rig.flyoverPose;
    if (!stop || !pose) return;
    this.elapsed += dt;
    const at = stop.point();
    if (!at || this.elapsed >= this.travel + stop.hold) { this.next(); return; }
    const u = Math.min(1, this.elapsed / this.travel);
    const k = u * u * (3 - 2 * u);
    const a = this.from, b = this.target;
    const follow = 1 - Math.exp(-3 * dt);
    b.x = mix(b.x, at.x, follow);
    b.z = mix(b.z, at.z, follow);
    b.y = mix(b.y, at.y ?? this.rig.surfaceAt(at.x, at.z), follow);
    pose.x = mix(a.x, b.x, k);
    pose.z = mix(a.z, b.z, k);
    pose.height = mix(a.height, b.y, k);
    pose.pitch = mix(a.pitch, stop.pitch, k);
    // Rise above the canopy between subjects, then ease down to follow them.
    const lift = Math.min(38, Math.hypot(a.x - b.x, a.z - b.z) * .48);
    pose.dist = Math.exp(mix(Math.log(a.dist), Math.log(stop.distance), k)) + lift * Math.sin(Math.PI * u) ** 2;
    pose.yaw += dt * .036;
  }
}
