import { RNG } from '../world/rng';

export interface LavaFlight {
  launch: number;
  duration: number;
  dx: number;
  dz: number;
  radius: number;
  /** Only one rock can arrive hot enough, and only in a minority of eruptions. */
  ignitionRoll: number | null;
}

// A quick expansion followed by a longer release. Use eruption time so
// the fountain and long throws still agree after a save or a pause.
export function ventPulse(seconds: number): number {
  if (seconds < 3) return 0;
  const beat = Math.floor((seconds - 3) / 5.5);
  const t = seconds - ventStart(beat);
  if (t <= 0 || t >= 1.75) return 0;
  return Math.min(1, t / .18) * Math.exp(-2.6 * Math.max(0, t - .36));
}

function ventStart(beat: number): number {
  return 3.42 + beat * 5.5 + .36 * Math.sin(beat * 2.39);
}

/** Five isolated throws. Choose bearings independently of the village, camera,
 * animation quality and the simulation RNG. No building is ever targeted. */
export function lavaFlights(seed: number, cycle: number): LavaFlight[] {
  const rng = new RNG(seed ^ Math.imul(cycle + 1, 0x58b71ac3));
  const hot = rng.chance(.2) ? rng.int(0, 4) : -1;
  const bearing = rng.range(0, Math.PI * 2);
  return Array.from({length: 5}, (_, i) => {
    const angle = bearing + i * 2.4 + rng.range(-.42, .42);
    const range = rng.range(24, 55);
    return {
      launch: ventStart(i * 2) + .23,
      duration: rng.range(3.35, 4.15),
      dx: range * Math.cos(angle), dz: range * Math.sin(angle),
      radius: rng.range(.44, .69),
      ignitionRoll: i === hot ? rng.next() : null,
    };
  });
}

/** Constant gravity in world units, with the initial velocity solved for
 * the difference in height between the vent and the landing spot. */
export function flightHeight(start: number, end: number, duration: number, elapsed: number): number {
  return start + (end - start) * elapsed / duration + 6.4 * elapsed * (duration - elapsed);
}
