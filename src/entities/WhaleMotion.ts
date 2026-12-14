import * as THREE from 'three';
import { MARINE } from '../config';
import type { WhaleRig } from './WhaleModel';

// ---------------- Coming up for air ----------------
// One continuous move from cruising to cruising, in whale lengths (L) and degrees:
//   y: body-centre height, h: travel along the heading, pitch: head tilt from straight up
//   (90 = level, above 90 nose-down), roll: lean to one side (the fraction of a small lean),
//   fin: 0 flippers swept back along the flanks .. 1 held out wide, arch: back bend (positive
//   hollows the back, negative humps it), stroke: strength of the fluke strokes.
// The whale angles up from cruising depth and its head bursts through the surface, pushing up a
// mound of water that pours off it, until the head and the front of its back are clear (never
// more than about forty per cent of it, and never the whole whale). It blows, then the head
// sinks back as the back rolls up through the surface, and it arches over into a dive: the tail
// stock humps up and the flukes lift clear, streaming water, before it slips under and levels out
// back at cruising depth.

/** Beats of the rise (seconds from its start): the head breaking out, the blow, the flukes up, the end. */
export const RISE_T = { breakout: 3.1, blow: 3.75, flukes: 8.6, end: 14.2 };

interface RiseKey {
  t: number;
  y: number;
  h: number;
  pitch: number;
  roll: number;
  fin: number;
  arch: number;
  stroke: number;
}
export type RisePose = Omit<RiseKey, 't'>;

const KEYS: RiseKey[] = [
  // Cruising, then angling up toward the light, gathering speed.
  { t: 0, y: -0.327, h: 0, pitch: 90, roll: 0, fin: 0, arch: 0, stroke: 1 },
  { t: 1.3, y: -0.34, h: 0.38, pitch: 83, roll: 0, fin: 0.05, arch: 0.05, stroke: 1.5 },
  { t: 2.5, y: -0.24, h: 0.8, pitch: 72, roll: 0.3, fin: 0.1, arch: 0.1, stroke: 1.8 },
  // The head bursts through, pushing up a mound of water that pours off it.
  { t: 3.2, y: -0.1, h: 1.03, pitch: 66, roll: 0.7, fin: 0.18, arch: 0.08, stroke: 1.1 },
  // Head and blowholes clear: the blow, and it lingers with its head up a moment.
  { t: RISE_T.blow, y: -0.04, h: 1.16, pitch: 67, roll: 1, fin: 0.22, arch: 0.02, stroke: 0.6 },
  { t: 4.7, y: -0.04, h: 1.36, pitch: 72, roll: 0.8, fin: 0.18, arch: -0.05, stroke: 0.5 },
  // The head sinks back as the back rolls up through the surface, water sheeting off it, and the
  // hump of the back and the dorsal fin roll over.
  { t: 5.8, y: -0.07, h: 1.6, pitch: 86, roll: 0.35, fin: 0.1, arch: -0.3, stroke: 0.5 },
  { t: 6.8, y: -0.13, h: 1.83, pitch: 100, roll: 0.1, fin: 0.05, arch: -0.55, stroke: 0.4 },
  // Rolling forward into the dive: the tail stock humps up and the flukes lift clear.
  { t: 7.7, y: -0.2, h: 2.02, pitch: 116, roll: 0, fin: 0.02, arch: -0.45, stroke: 0.25 },
  { t: RISE_T.flukes, y: -0.2, h: 2.17, pitch: 130, roll: 0, fin: 0, arch: -0.25, stroke: 0.2 },
  { t: 9.4, y: -0.3, h: 2.3, pitch: 130, roll: 0, fin: 0, arch: -0.1, stroke: 0.4 },
  // Slipping under and levelling out at cruising depth and speed.
  { t: 10.4, y: -0.42, h: 2.48, pitch: 112, roll: 0, fin: 0, arch: 0, stroke: 1.2 },
  { t: 11.8, y: -0.43, h: 2.84, pitch: 94, roll: 0, fin: 0, arch: 0, stroke: 1.2 },
  { t: 13.2, y: -0.327, h: 3.22, pitch: 88, roll: 0, fin: 0, arch: 0, stroke: 1 },
  { t: RISE_T.end, y: -0.327, h: 3.49, pitch: 90, roll: 0, fin: 0, arch: 0, stroke: 1 },
];

/** How far the rise carries the whale along its heading (whale lengths). */
// Keep the travel speed of the original animation when the model size changes.
const RISE_TRAVEL_SCALE = 5.2 / MARINE.whaleLength;
export const RISE_REACH = KEYS[KEYS.length - 1].h * RISE_TRAVEL_SCALE;
/** Body half-thickness allowance (whale lengths) when keeping it off the seabed. */
export const WHALE_GIRTH = 0.14;

/** The rise pose at time t. `lean` is the roll (degrees, signed) it leans to as its head comes out. */
export function sampleRise(t: number, lean = 12): RisePose {
  const K = KEYS;
  const tt = Math.min(Math.max(t, 0), RISE_T.end);
  let i = 0;
  while (i < K.length - 2 && tt > K[i + 1].t) i++;
  const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)];
  const f = (tt - b.t) / (c.t - b.t);
  const get = (k: RiseKey, key: keyof RisePose) => (key === 'roll' ? k.roll * lean : k[key]);
  // Time-aware Hermite tangents keep velocity continuous across unequal key intervals.
  const value = (key: keyof RisePose) => {
    const m0 = ((get(c, key) - get(a, key)) / (c.t - a.t || 1)) * (c.t - b.t);
    const m1 = ((get(d, key) - get(b, key)) / (d.t - b.t || 1)) * (c.t - b.t);
    return (2 * f * f * f - 3 * f * f + 1) * get(b, key) + (f * f * f - 2 * f * f + f) * m0 + (-2 * f * f * f + 3 * f * f) * get(c, key) + (f * f * f - f * f) * m1;
  };
  // A larger body needs a shallower dive arc above the fixed ocean floor. The smooth
  // lift is zero at both ends, preserving cruise depth and the flukes-up silhouette.
  const dive = THREE.MathUtils.clamp((tt - 7.7) / (13.2 - 7.7), 0, 1);
  const lift = Math.max(0, 1 - RISE_TRAVEL_SCALE) * 0.52 * Math.sin(dive * Math.PI) ** 2;
  // Preserve world-space cruise depth and vertical travel as the body grows.
  // Reduce the dive angle to keep the longer tail above the fixed seabed.
  const sizeScale = 7.8 / MARINE.whaleLength;
  const angle = value('pitch') - 90;
  // Nose-down dives flatten more than nose-up rises. Blend the two scales across level rather
  // than switching at it: a hard switch changed the pitch speed in one frame as the whale tipped
  // back under, a visible hitch.
  const down = THREE.MathUtils.smoothstep(angle, -12, 12);
  const pitchScale = Math.sqrt(sizeScale) + (sizeScale ** 1.25 - Math.sqrt(sizeScale)) * down;
  return { y: (value('y') + lift) * sizeScale, h: value('h') * RISE_TRAVEL_SCALE, pitch: 90 + angle * pitchScale, roll: value('roll'), fin: value('fin'), arch: value('arch'), stroke: value('stroke') };
}

/** The shoulder meets the surface as the body passes through level. */
export const BREACH_IMPACT = 5;

export function sampleBreach(t: number, lean: number, length: number): RisePose {
  const k = sampleRise(t, lean);
  const smooth = THREE.MathUtils.smoothstep;
  // Keep the surveyed track. Rejoin after the normal rise's separate fluke display.
  const mix = smooth(t, 1.2, 2.45) * (1 - smooth(t, 10.8, 13.2));
  if (!mix) return k;

  // Lift and pitch together so the flukes stay submerged and clear of the bed.
  // The head starts tipping before the torso drops. Carry that rotation through
  // contact to lift the tail while the shoulders sink into the foam.
  const lift = smooth(t, 2.45, 4);
  const tip = smooth(t, 4, 5.48);
  const settle = smooth(t, 4.25, 5.77);
  const recover = smooth(t, 5.49, 7.24);
  const roll = smooth(t, 3.68, 5.14) * (1 - smooth(t, 6, 7.72));
  const spread = smooth(t, 3.16, 4.14) * (1 - smooth(t, 4.86, 5.66));
  const drive = smooth(t, 1.64, 2.6) * (1 - smooth(t, 2.9, 3.72));
  const blend = THREE.MathUtils.lerp;
  const height = blend(-2.25 / length, 0.265, lift) - 0.33 * settle - 0.185 * recover;
  k.y = blend(k.y, height, mix);
  k.pitch = blend(k.pitch, 90 - 76 * lift + 103 * tip - 27 * recover, mix);
  k.roll = blend(k.roll, Math.sign(lean) * 86 * roll, mix);
  k.fin = blend(k.fin, 0.08 + 0.9 * spread, mix);
  k.arch = blend(k.arch, 0.22 * drive + 0.55 * spread - 0.48 * (tip - recover), mix);
  k.stroke = blend(k.stroke, 1 + drive - 0.9 * (lift - recover), mix);
  return k;
}

/** Lowest point of a straight whale body (in whale lengths, relative to its centre) at a pitch. */
export function whaleDrop(pitch: number): number {
  return 0.5 * Math.abs(Math.cos(THREE.MathUtils.degToRad(pitch))) + WHALE_GIRTH;
}

/** Share of the body's length above the water (centre height y and pitch as in a rise pose). */
export function clearOfWater(y: number, pitch: number): number {
  const up = Math.abs(Math.cos(THREE.MathUtils.degToRad(pitch)));
  if (up < 1e-4) return y > 0 ? 1 : 0;
  return THREE.MathUtils.clamp(0.5 + y / up, 0, 1);
}

/**
 * Is there room to come up here, heading along `yaw`? The seabed must lie below `maxBed` under
 * the whole run (from behind the tail to beyond where it dives, a body width either side), and
 * nothing shallower than the deep sea (land, the reef shelf, coral) within `clear` of it.
 */
export function riseSiteOk(bed: (x: number, z: number) => number, x: number, z: number, yaw: number, L: number, maxBed: number, clear: number): boolean {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const reach = RISE_REACH * L;
  for (let s = -0.6 * L; s <= reach + 0.8 * L; s += 1.5) {
    for (const o of [-0.7 * L, 0, 0.7 * L]) {
      if (bed(x + fx * s + fz * o, z + fz * s - fx * o) > maxBed) return false;
    }
  }
  // A ring search round the middle of the run for any shallows.
  const mx = x + fx * reach * 0.5, mz = z + fz * reach * 0.5;
  const R = reach * 0.5 + L + clear;
  for (let r = 4; r <= R; r += 4) {
    const n = Math.max(12, Math.ceil((r * Math.PI * 2) / 4));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      if (bed(mx + Math.cos(a) * r, mz + Math.sin(a) * r) > -2.2) return false;
    }
  }
  return true;
}

/** How the whale is moving, for posing its body, flippers and flukes. */
export interface WhaleDrive {
  /** Fluke-stroke phase (radians) and strength (0 still .. about 3 sprinting). */
  phase: number;
  stroke: number;
  /** Turn rate (radians a second, + = toward its left): the head leads into it, and `turnLag` (the same, lagging) bends the tail after it. */
  turn: number;
  turnLag: number;
  /** Positive hollows the back, negative humps it (rolling into a dive). */
  arch: number;
  /** Flippers: 0 held back along the flanks .. 1 flung out wide; how hard they beat, and the beat's phase. */
  fin: number;
  flap: number;
  flapPhase: number;
  /** Roll rate (degrees a second): twisting in the air, one flipper swings up as the other goes down. */
  twist: number;
  /** Seconds into an adult breach. Absent while swimming or breathing. */
  breachTime?: number;
  /** Which flank lands first, retained even when the roll has stopped. */
  rollSide?: number;
}

/** Amplitude (radians at stroke 1), phase lag and share of arch / turn bend of each tail joint, front to back. */
const TAIL_AMP = [0.03, 0.036, 0.043, 0.05, 0.058, 0.069, 0.084, 0.099, 0.11];
const TAIL_LAG = [0.1, 0.32, 0.55, 0.8, 1.08, 1.39, 1.71, 2.04, 2.36];
const TAIL_ARCH = [0.04, 0.04, 0.045, 0.05, 0.065, 0.07, 0.06, 0.05, 0.04];
const TAIL_YAW = [0.08, 0.09, 0.1, 0.12, 0.17, 0.2, 0.2, 0.19, 0.16];
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

// A final push, extension at the crest, then recoil as the shoulder hits.
// Sample progressively later down the spine, independent of frame rate.
function breachBend(t: number): number {
  const smooth = THREE.MathUtils.smoothstep;
  return -smooth(t, 2.36, 2.94) + 1.8 * smooth(t, 2.94, 3.65)
    - 1.55 * smooth(t, 3.84, 4.68) + 1.35 * smooth(t, 4.68, 5.24)
    - 0.6 * smooth(t, 5.24, 6.18);
}

/**
 * Pose the whole skeleton. The body wave runs back along the spine, growing toward the flukes,
 * which pitch ahead of the heave (a driving stroke) with their lobes flexing behind; the head
 * nods a little against it. Turns bend the body into a curve, head first, and bank the flippers.
 */
export function poseWhale(r: WhaleRig, d: WhaleDrive): void {
  // Compress the drive and let the flukes linger through recovery.
  const S = d.stroke, ph = d.phase + 0.23 * Math.sin(d.phase - 3.35);
  const turn = THREE.MathUtils.clamp(d.turn, -0.7, 0.7), lag = THREE.MathUtils.clamp(d.turnLag, -0.7, 0.7);
  const t = d.breachTime;
  const twist = THREE.MathUtils.clamp(d.twist / 100, -1, 1);
  const bend = t === undefined ? 0 : breachBend(t);
  // Once rolled over, local sideways bends move the tail vertically. Let it
  // hang in the water as the shoulders tip, then whip up after contact.
  const side = d.rollSide ?? 1;
  const smooth = THREE.MathUtils.smoothstep;
  const catchWater = t === undefined ? 0 : side * (smooth(t, 4.05, 4.85) - smooth(t, 4.85, 5.48));
  r.neck.rotation.set(-0.026 * S * Math.sin(ph + 0.5) - 0.13 * d.arch - 0.155 * bend, 0.24 * turn - 0.15 * catchWater, 0.11 * twist);
  r.head.rotation.set(-0.01 * S * Math.sin(ph + 0.3) - 0.07 * d.arch - 0.05 * bend, 0.16 * turn - 0.065 * catchWater, 0);
  for (let i = 0; i < r.tail.length; i++) {
    const u = i / (r.tail.length - 1);
    const wave = t === undefined ? 0 : breachBend(t - 0.56 * u);
    const local = t === undefined ? 0 : t - 0.38 * u;
    const sweep = side * (0.43 * smooth(local, 3.9, 4.54) - 0.77 * smooth(local, 4.54, 5.14)
      + 0.34 * smooth(local, 5.14, 6.12));
    // The tail resists the torso roll, then catches up as rotation eases.
    r.tail[i].rotation.set(
      TAIL_AMP[i] * S * Math.sin(ph - TAIL_LAG[i]) + TAIL_ARCH[i] * (d.arch + 1.86 * wave),
      TAIL_YAW[i] * (sweep - THREE.MathUtils.lerp(turn, lag, u)),
      0.012 * S * u * Math.sin(ph * 0.5 - TAIL_LAG[i]) - 0.084 * u * twist,
    );
  }
  const fp = ph - 3.35;
  const follow = t === undefined ? 0 : breachBend(t - 0.72);
  r.fluke.rotation.set(0.3 * S * Math.sin(fp) + 0.47 * follow, -0.06 * lag, 0);
  const flex = 0.12 * S * Math.sin(fp - 0.9) - 0.24 * follow, chord = 0.05 * S * Math.sin(fp - 1.6);
  r.lobeL.rotation.set(chord, 0, -flex);
  r.lobeR.rotation.set(chord, 0, flex);
  poseFlipper(r.finL, r.finRestL, 1, d, turn);
  poseFlipper(r.finR, r.finRestR, -1, d, turn);
}

/**
 * One flipper, in its own frame (x along it, z toward the leading edge): sweep forward / back,
 * raise / lower, twist; the elbow and wrist bend after the shoulder so a beat ripples out along it.
 * The right flipper's frame is mirrored, so its twist and raise are negated.
 */
function poseFlipper(bones: THREE.Bone[], rest: THREE.Quaternion[], side: 1 | -1, d: WhaleDrive, turn: number): void {
  const f = THREE.MathUtils.clamp(d.fin, 0, 1);
  const phase = d.flapPhase + (side > 0 ? 0 : 0.48);
  const steer = turn * side;
  const twist = THREE.MathUtils.clamp(d.twist / 100, -1, 1) * side;
  // Scull slowly under way. During a breach the water drags the tips back
  // on launch and pushes them up on re-entry, after the shoulder has moved.
  for (let j = 0; j < bones.length; j++) {
    const p = phase - 0.68 * j;
    const beat = d.flap * Math.sin(p);
    const idle = (1 - f) * 0.075 * Math.sin(d.phase * 0.5 - 0.54 * j + (side > 0 ? 0 : 1.3));
    let drag = 0;
    if (d.breachTime !== undefined) {
      const t = d.breachTime - j * 0.13;
      const smooth = THREE.MathUtils.smoothstep;
      drag = -smooth(t, 2.58, 3.3) + smooth(t, 3.3, 4.17)
        + smooth(t, BREACH_IMPACT - 0.22, BREACH_IMPACT + 0.16) - smooth(t, 5.16, 5.94);
    }
    const sweep = j === 0
      ? -0.72 * f + 0.1 * steer + 0.26 * d.flap * Math.sin(p + 1.2)
      : 0.12 * d.flap * Math.sin(p + 1.2) - 0.12 * drag;
    const raise = j === 0
      ? 0.48 * f + 0.55 * beat + idle - 0.22 * steer - 0.31 * twist * f + 0.19 * drag
      : 0.1 - j * 0.02 + 0.44 * beat + idle * 0.75 - 0.18 * twist * f + 0.31 * drag;
    const feather = j === 0
      ? 0.4 * f + 0.22 * d.flap * Math.sin(p - 0.6) + 0.1 * steer
      : 0.12 * beat + 0.14 * drag + 0.09 * twist * f;
    _e.set(side * feather, sweep, side * raise, 'YZX');
    bones[j].quaternion.copy(rest[j]).multiply(_q.setFromEuler(_e));
  }
}
