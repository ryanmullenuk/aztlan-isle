/** Exact critically damped joint response, stable at both 30 and 60 Hz.
 * Arrays are retained by each animal so posing creates no per-frame objects. */
export function springPose(values: Float32Array, velocity: Float32Array, target: Float32Array,
  rates: Float32Array, dt: number, angularStart = 3, angularEnd = values.length): void {
  if (dt <= 0) return;
  for (let i = 0; i < values.length; i++) {
    let goal = target[i];
    if (i >= angularStart && i < angularEnd) goal = values[i] + angleDelta(goal, values[i]);
    const w = rates[i], e = Math.exp(-w * dt), offset = values[i] - goal;
    const travel = (velocity[i] + w * offset) * dt;
    values[i] = goal + (offset + travel) * e;
    velocity[i] = (velocity[i] - w * travel) * e;
  }
}

export function angleDelta(to: number, from: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export const dampFactor = (dt: number, rate: number): number => 1 - Math.exp(-Math.max(0, dt) * rate);

/** Close the lids briefly, with different timing for every individual. */
export function eyeOpen(time: number, id: number): number {
  const period = 3.6 + (id * .61803398875 % 1) * 2.6;
  const phase = ((time + id * 1.37) % period + period) % period;
  const shut = Math.max(0, 1 - Math.abs(phase - .1) / .075);
  return 1 - shut * shut * (3 - 2 * shut) * .96;
}
