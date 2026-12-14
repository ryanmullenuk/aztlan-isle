import { MathUtils, type Euler } from 'three';

/** Render history stays with the fish when visibility or detail changes its instance slot. */
export class FishPose {
  private last = -Infinity;
  private heading = 0;
  private height = 0;
  private bank = 0;
  private pitch = 0;

  apply(out: Euler, f: { heading: number; y: number; phase: number }, time: number, speed: number): void {
    const dt = time - this.last;
    if (dt > 0.3) {
      this.bank = this.pitch = 0;
    } else if (dt > 0) {
      const turn = MathUtils.euclideanModulo(f.heading - this.heading + Math.PI, 2 * Math.PI) - Math.PI;
      const lean = MathUtils.clamp(-0.14 * turn / dt, -0.36, 0.36);
      const climb = MathUtils.clamp((this.height - f.y) / (dt * Math.max(0.35, speed)), -0.32, 0.32);
      const ease = 1 - Math.exp(-7 * dt);
      this.bank += (lean - this.bank) * ease;
      this.pitch += (climb - this.pitch) * ease;
    }
    this.heading = f.heading;
    this.height = f.y;
    this.last = time;
    const search = Math.sin(time * 2.7 + f.phase + 0.5 * Math.sin(time + f.phase));
    out.set(this.pitch, f.heading + search * 0.038, this.bank, 'YXZ');
  }
}
