/** Timings use wall time, independent of game speed and simulation pauses. */
export class FramePacing {
  private seconds = 0;
  private late = 0;
  private strain = 0;
  private stable = 0;
  private lastTarget = 0;
  constrained = false;
  sustained = false;

  sample(dt: number, target: number): void {
    if (dt <= 0 || dt > .25) return; // Ignore resumes and debugger stops.
    if (target !== this.lastTarget) {
      this.lastTarget = target;
      this.seconds = this.late = this.strain = this.stable = 0;
      this.constrained = this.sustained = false;
    }
    this.seconds += dt;
    if (dt * target > 1.18) this.late += Math.min(.05, dt);
    if (this.seconds < .65) return;
    const ratio = this.late / this.seconds;
    if (ratio > .24) {
      this.stable = 0;
      this.strain += this.seconds;
      this.constrained = true;
      if (this.strain > 6) this.sustained = true;
    } else if (ratio < .1) {
      this.stable += this.seconds;
      this.strain = Math.max(0, this.strain - this.seconds);
      if (this.stable > 3) this.constrained = false;
      if (this.stable > 12) this.sustained = false;
    }
    this.seconds = this.late = 0;
  }
}

/** Ignore single-frame tremors. Hold the cheaper render size across a sequence of swipes. */
export class MotionWindow {
  private moving = 0;
  active = false;
  update(enabled: boolean, moved: boolean, idle: number, dt: number, stressed: boolean): boolean {
    this.moving = enabled && moved ? this.moving + Math.min(.032, dt) : 0;
    this.active = enabled && (this.moving >= .04 || (this.active && idle < (stressed ? .85 : .48)));
    return this.active;
  }
}

/** Carry fractional refresh intervals forward on 60, 90 and 120 Hz displays.
 * A change of pace or a resume always draws immediately, with no catch-up burst. */
export class PowerCadence {
  private deadline = 0;
  private rate = 0;
  due(now: number, rate: 0 | 30 | 60): boolean {
    if (!rate) { this.rate = 0; return true; }
    const period = 1000 / rate;
    if (rate !== this.rate || now >= this.deadline + period) {
      this.rate = rate;
      this.deadline = now + period;
      return true;
    }
    if (now + 1.5 < this.deadline) return false;
    this.deadline += period;
    return true;
  }
}
