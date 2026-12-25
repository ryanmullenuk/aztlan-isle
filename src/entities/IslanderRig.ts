import * as THREE from 'three';
import { characterModelKey, facialHair, isElder, type CharacterModelKey } from './CharacterVariants';
import { View } from '../render/View';
import { SoftShadows } from '../render/SoftShadows';
import { warmLoads } from '../render/WarmUp';
import { ISLANDER } from '../config';
import { peopleMaterial, peopleSkinnedMaterial } from '../render/materials';
import { Islander } from './Islander';
import { PartKey, SKELETON, Skeleton, buildPeopleParts } from './PeopleModels';
import { BI, BONE_COUNT, GlbModel, type ClipName } from './glbPeople';
import { loadIslanderModels } from './islanderModels';
import { CarryPose } from './CarryPose';
import type { Animal } from './Animals';
import { swing, applyGesture, applyLook, applySlump, blankPlan, blankState, bodyScale, easeActing, planActing, tradeCloth, LOOK_REACH, type ActPlan, type ActState } from './IslanderActing';

/** World units per metre: islanders are modelled at ~1.8 m and stand ~0.62 units tall. */
export const ISLANDER_UNITS_PER_METRE = 0.62 / 1.8;
const S0 = ISLANDER_UNITS_PER_METRE;
function modelScale(isl: Islander): number {
  return S0 * bodyScale(isl) * (isl.gender === 'f' ? .98 : 1);
}

/**
 * Joint angles for one frame of animation (radians; metres for offsets). Conventions:
 * negative thigh / upper-arm X swings forward (upper arm -π is straight up), positive shin X
 * bends the knee, negative forearm X bends the elbow, positive wrist X cocks the hand back,
 * positive foot offset points the toes down (0 keeps the foot flat on the ground), positive
 * lean / hipPitch bend forward, negative headX looks up. "L" is the -x side, "R" the +x side
 * (which holds the tool).
 */
interface Pose {
  drop: number;
  bob: number;
  lean: number;
  twist: number;
  headX: number;
  headY: number;
  headZ: number;
  thL: number;
  thR: number;
  shL: number;
  shR: number;
  uaLx: number;
  uaLz: number;
  uaRx: number;
  uaRz: number;
  faL: number;
  faR: number;
  /** Hip rotation (yaw) and side-to-side sway (roll); the shoulders counter-rotate. */
  hipYaw: number;
  roll: number;
  /** Pelvis tilt forward (a hinge at the hips), extra bend in the lower back and upper chest. */
  hipPitch: number;
  spineX: number;
  chestX: number;
  wrLx: number;
  wrLz: number;
  wrRx: number;
  wrRz: number;
  ftL: number;
  ftR: number;
  /** Legs apart (each thigh out to the side). */
  spread: number;
  /** Shoulder lift (clavicle) per side. */
  shrugL: number;
  shrugR: number;
  /** How firmly each foot is planted (1 = flat on the ground; 0 = swinging, hanging from the shin). */
  plantL: number;
  plantR: number;
  lying: boolean;
  flatBed: boolean;
}

const smooth01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const tri = (s: number) => (s < 0.7 ? s / 0.7 : 1 - (s - 0.7) / 0.3);
const ease = (x: number) => x * x * (3 - 2 * x);
const pos = (x: number) => Math.max(0, x);

function blankPose(): Pose {
  return {
    drop: 0, bob: 0, lean: 0, twist: 0, headX: 0, headY: 0, headZ: 0, thL: 0, thR: 0, shL: 0.05, shR: 0.05,
    uaLx: 0, uaLz: 0.16, uaRx: 0, uaRz: 0.16, faL: -0.14, faR: -0.14, hipYaw: 0, roll: 0, hipPitch: 0, spineX: 0, chestX: 0,
    wrLx: 0.08, wrLz: 0, wrRx: 0.08, wrRz: 0, ftL: 0, ftR: 0, spread: 0, shrugL: 0, shrugR: 0, plantL: 1, plantR: 1, lying: false, flatBed: false,
  };
}

/** A walking stride: legs, knees, ankles, hips and the arm swing that goes with them. */
function stride(p: Pose, ph: number, amp: number, knee: number, stance: number, armK: number): void {
  const s = Math.sin(ph), c = Math.cos(ph);
  // Thigh swings (L = -x side leads when s < 0).
  p.thL = s * amp;
  p.thR = -s * amp;
  // Knee: folds most as the leg passes forward (mid-swing), with a small give at heel strike.
  p.shL = stance + Math.pow(pos(-c), 1.4) * knee + pos(-s) * pos(c) * stance * 1.5;
  p.shR = stance + Math.pow(pos(c), 1.4) * knee + pos(s) * pos(-c) * stance * 1.5;
  // A foot is planted while its leg sweeps back under the body (c > 0 for L) and swings through
  // the air otherwise: planted, it lies flat on the ground; swinging, it hangs from the shin, so
  // the boot follows the leg instead of jutting out level behind it.
  p.plantL = smooth01((c + 0.3) / 0.35);
  p.plantR = smooth01((-c + 0.3) / 0.35);
  // Ankles: toe up reaching forward for the heel strike, rolling onto the toe (toe down) behind.
  p.ftL = 0.42 * pos(s - 0.25) * p.plantL - 0.2 * pos(-s) * (1 - p.plantL * 0.6) + 0.12 * (1 - p.plantL);
  p.ftR = 0.42 * pos(-s - 0.25) * p.plantR - 0.2 * pos(s) * (1 - p.plantR * 0.6) + 0.12 * (1 - p.plantR);
  // Hips swing with the leading leg and drop on the swing side; shoulders counter-rotate.
  p.hipYaw = -s * 0.17 * (amp / 0.5);
  p.roll = c * 0.06;
  p.hipPitch = 0.05;
  // Arms swing against the legs, the elbow bending more on the forward swing.
  p.uaLx = -p.thL * armK;
  p.uaRx = -p.thR * armK;
  p.faL = -0.3 - pos(-p.uaLx) * 0.75;
  p.faR = -0.3 - pos(-p.uaRx) * 0.75;
  p.wrLx = p.wrRx = -0.1;
  p.uaLz = p.uaRz = 0.18;
  // The head stays steady against the body's bounce.
  p.headX = -0.04 - Math.sin(ph * 2) * 0.03;
}

/**
 * The pose an islander is shown in: warriors standing about are on guard, and with a foe in
 * reach they fight; children at a loose end crouch to play now and then. (Their task's own anim
 * is unchanged; this is only how they look.)
 */
export function shownAnim(isl: Islander): Islander['anim'] {
  if (isl.warrior && !isl.hidden && !isl.child) {
    if (isl.foe && (isl.anim === 'idle' || isl.anim === 'walk' || isl.anim === 'run')) return 'attack';
    if (isl.anim === 'idle') return 'guard';
  }
  if (isl.child && isl.anim === 'idle' && Math.sin(isl.animT * 0.12 + isl.id * 1.7) > 0.25) return 'play';
  return isl.anim;
}

/** The dances at the fires, taken in turn (the woman's sway; the man dances the long one instead). */
const DANCES: ClipName[] = ['twerk', 'dance_long', 'arms_dance', 'dance_sway', 'spin'];

/**
 * Which of the model's own animation clips an islander plays now (null: the procedural pose).
 * Standing about: the idle, with now and then a look round, a few words with the hands or a long
 * chat; downcast when they have needs and nothing to do. Dancing at the fires, each in their own
 * dance (several in turn); now and then a twirl or a dance when very happy, and often while
 * fireworks light the sky. The sick and the hurt limp along in the injured run, and the badly
 * mauled crawl; anyone fleeing or answering the alarm bell runs looking back over their shoulder,
 * grown-ups otherwise run flat out (children jog), and anyone with empty hands walks in their own
 * walk. Warriors drill with their fists between watches; children tumble in forward rolls at play.
 */
export function clipFor(isl: Islander, celebrating = false): ClipName | null {
  if (isl.hidden || isl.sleeping || isl.floorY !== null) return null;
  // In the god's hand or the air: kicking and flailing; in the sea: a crawl stroke; dazed: slumped.
  if (isl.flung?.mode === 'bathe') return isl.flung.stroke ? 'zombie_crawl' : isl.flung.wade ? 'walk' : 'idle';
  if (isl.flung) return isl.flung.mode === 'swim' ? 'zombie_crawl' : isl.flung.mode === 'dazed' || isl.flung.mode === 'dead' ? 'sad_idle' : 'run_look_back';
  const a = isl.anim, moving = a === 'walk' || a === 'run';
  if (isl.condition === 'mauled' && isl.injured > 0 && moving && !isl.carry) return 'zombie_crawl';
  if ((isl.condition !== 'well' || isl.injured > 0) && moving && !isl.carry) return 'injured_run';
  if (a === 'run' && !isl.carry && (isl.task?.kind === 'flee' || isl.task?.kind === 'hall')) return 'run_look_back';
  if (a === 'run' && !isl.carry && !isl.warrior) return isl.child ? 'jog' : 'run';
  if (a === 'walk' && !isl.carry && !isl.warrior && isl.tool === 'none') return 'walk';
  const now = isl.animT * 0.06 + isl.id * 2.3;
  if (a === 'dance') return DANCES[Math.floor(isl.animT / 14 + isl.id * 0.37) % DANCES.length];
  const shown = shownAnim(isl);
  // A warrior on guard with no foe near drills with his fists now and then.
  if (shown === 'guard' && !isl.foe && Math.sin(now * 0.7) > 0.75) return 'punch';
  if (shown === 'play' && Math.sin(now * 2.1) > 0.8) return 'roll';
  if (shown !== 'idle' || isl.warrior || isl.carry) return null;
  if (celebrating && isl.id % 3 !== 0 && Math.sin(now) > -0.4) return isl.id % 2 ? 'arms_dance' : 'twerk';
  if (isl.happy > 0.8 && Math.sin(now) > 0.82) return isl.id % 2 ? 'spin' : 'twerk';
  if (!isl.task && (isl.happy < 0.35 || isl.hunger < 0.2 || isl.rest < 0.15)) return 'sad_idle';
  if (!isl.task) {
    // Standing about: a slow cycle of looking round and talking (each islander on their own phase).
    const u = ((isl.animT * 0.05 + isl.id * 1.31) % 6 + 6) % 6;
    if (u < 0.7) return 'talk';
    if (u > 2.4 && u < 2.75) return 'turn';
    if (u > 4 && u < 5.2) return 'chat';
  }
  return 'idle';
}

/** Procedural animation for every islander activity. */
/** The resting pose, copied into a reused pose rather than building a new one each frame. */
const BLANK: Readonly<Pose> = blankPose();

/** `out`: a pose to fill in place (the rig reuses one, so drawing the village makes no garbage). */
export function poseFor(isl: Islander, female: boolean, skel?: Skeleton, out?: Pose): Pose {
  const t = isl.animT;
  const p = out ? Object.assign(out, BLANK) : blankPose();
  const sk = skel ?? SKELETON[female ? 'f' : 'm'];
  // Bed care is authoritative even if a previous walking animation is still set.
  if (isl.task?.kind === 'heal' && isl.task.phase === 1 && isl.task.stage === 3 && (isl.task.slot ?? -1) >= 0 && isl.condition !== 'well') {
    p.lying = true; p.flatBed = true;
    p.thL = p.thR = p.shL = p.shR = 0;
    p.uaLz = p.uaRz = 0.06; p.faL = p.faR = -0.08;
    p.bob = Math.sin(t * 1.2) * 0.002;
    return p;
  }
  switch (shownAnim(isl)) {
    case 'idle': {
      // Breathing, a slow weight shift onto one hip, relaxed arms, looking around.
      const br = Math.sin(t * 1.7);
      const shift = Math.sin(t * 0.43);
      p.chestX = -br * 0.025;
      p.shrugL = p.shrugR = br * 0.02;
      p.bob = br * 0.004;
      p.roll = shift * 0.045;
      p.hipYaw = shift * 0.05;
      p.thL = -0.04 + shift * 0.04;
      p.thR = 0.05 - shift * 0.04;
      p.shL = 0.06 + pos(shift) * 0.2;
      p.shR = 0.06 + pos(-shift) * 0.2;
      p.spread = 0.03;
      p.uaLx = Math.sin(t * 1.1) * 0.06;
      p.uaRx = -Math.sin(t * 1.1) * 0.06;
      p.faL = -0.18 + Math.sin(t * 0.9) * 0.05;
      p.faR = -0.2 - Math.sin(t * 0.8) * 0.05;
      p.headY = Math.sin(t * 0.37) * 0.5;
      p.headX = Math.sin(t * 0.23) * 0.08;
      p.twist = Math.sin(t * 0.37) * 0.1;
      break;
    }
    case 'walk': {
      // The healer walks at half the villagers' pace, so its stride cadence follows that pace.
      stride(p, t * 7.5 * (isl.npc === 'healer' ? isl.speed / ISLANDER.walkSpeed : 1), 0.36, 0.72, 0.08, 0.9);
      p.lean = 0.06;
      if (isElder(isl) && !isl.carry && isl.tool === 'none') {
        // Elders: a shorter, stooped step, leaning on a staff planted ahead with each stride.
        stride(p, t * 6.2, 0.28, 0.6, 0.12, 0.5);
        p.lean = 0.16; p.hipPitch = 0.1; p.headX = -0.12;
        p.uaRx = -0.45 + Math.sin(t * 6.2) * 0.12; p.uaRz = 0.2; p.faR = -0.55; p.wrRx = 0.1;
      }
      break;
    }
    case 'carry': {
      // Base gait; drawSkinned solves the final hand contacts against each load's mesh.
      const kind = isl.carry?.kind;
      const heavy = kind === 'log' || kind === 'stone';
      const step = t * (heavy ? 7.35 : kind === 'chicken' ? 6.55 : 6.8);
      stride(p, step, heavy ? .31 : .34, heavy ? .55 : .66, heavy ? .17 : .12, .8);
      p.lean = 0.02;
      p.roll *= heavy ? 1.2 : kind === 'chicken' ? 1 : .68;
      p.bob *= heavy ? .55 : .8;
      if (kind === 'chicken') p.roll -= .045;
      if (kind === 'stone') p.lean = .075;
      if (kind === 'log') {
        // Log across the shoulders: both hands up beside the head holding it, elbows out.
        p.uaLx = p.uaRx = -2.35;
        p.uaLz = p.uaRz = 0.62;
        p.faL = p.faR = -1.75;
        p.wrLx = p.wrRx = 0.35;
        p.lean = 0.12;
        p.headX = 0.12;
      } else if (kind === 'chicken') {
        // Bird tucked under the right arm; the left arm swings.
        p.uaRx = -0.15;
        p.uaRz = 0.4;
        p.faR = -1.45;
        p.wrRx = -0.3;
      } else {
        // Load balanced on the head: both arms up steadying it, elbows bent, hands flat.
        p.uaLx = p.uaRx = -2.7 + Math.sin(step) * 0.05;
        p.uaLz = p.uaRz = 0.32;
        p.faL = p.faR = -0.7;
        p.wrLx = p.wrRx = 0.55;
        p.headX = 0.02;
      }
      break;
    }
    case 'run': {
      const ph = t * 11;
      stride(p, ph, 0.72, 1.45, 0.16, 1.0);
      p.faL = p.faR = -1.35;
      p.faL -= pos(-p.uaLx) * 0.3;
      p.faR -= pos(-p.uaRx) * 0.3;
      p.wrLx = p.wrRx = -0.2;
      p.lean = 0.22;
      p.hipPitch = 0.1;
      p.hipYaw *= 1.2;
      p.roll = Math.cos(ph) * 0.05;
      // Both feet off the ground for a moment each stride.
      p.bob = pos(Math.sin(ph * 2)) * 0.05;
      break;
    }
    case 'chop':
    case 'mine': {
      const mine = isl.anim === 'mine';
      const s = (t * (mine ? 1.05 : 1.35)) % 1;
      // Slow wind-up overhead, a fast strike, then the follow-through settles.
      const k = s < 0.6 ? ease(s / 0.6) : s < 0.72 ? 1 - Math.pow((s - 0.6) / 0.12, 2) : 0;
      const hit = s > 0.7 && s < 0.9 ? Math.sin(((s - 0.7) / 0.2) * Math.PI) : 0;
      p.uaLx = p.uaRx = -0.55 - k * 2.4;
      p.uaLz = p.uaRz = -0.26 + k * 0.2;
      p.faL = p.faR = -0.22 - k * 0.7;
      p.wrLx = p.wrRx = k * 0.6 - hit * 0.35;
      // Arch back and turn to the tool side on the wind-up; drive down and forward through the strike.
      p.lean = (mine ? 0.2 : 0.08) + (1 - k) * (mine ? 0.34 : 0.26) - k * 0.14 + hit * 0.06;
      p.hipPitch = 0.06 + (1 - k) * (mine ? 0.16 : 0.1);
      p.twist = (k - 0.4) * 0.4;
      p.hipYaw = (k - 0.4) * 0.12;
      p.spread = 0.07;
      p.thL = -0.3;
      p.thR = 0.2;
      p.shL = 0.3 + (1 - k) * 0.22 + hit * 0.1;
      p.shR = 0.22 + (1 - k) * 0.16 + hit * 0.08;
      p.ftR = 0.12;
      p.headX = -k * 0.35 + (1 - k) * 0.3;
      p.drop = 0.03;
      break;
    }
    case 'farm': {
      // Hoeing: hinged at the hips, knees flexed, arms swinging the hoe down in an arc.
      const ph = t * 3.2;
      const k = Math.sin(ph) * 0.5 + 0.5;
      p.uaLx = p.uaRx = -0.75 - k * 1.55;
      p.uaLz = p.uaRz = -0.2;
      p.faL = p.faR = -0.4 - k * 0.7;
      p.wrLx = p.wrRx = k * 0.35 - (1 - k) * 0.2;
      p.hipPitch = 0.25 + (1 - k) * 0.08;
      p.lean = 0.32 + (1 - k) * 0.22;
      p.twist = (k - 0.5) * 0.18;
      p.headX = 0.25;
      p.spread = 0.06;
      p.thL = -0.5;
      p.shL = 0.7;
      p.thR = 0.1;
      p.shR = 0.45;
      p.drop = 0.1;
      break;
    }
    case 'harvest': {
      const ph = t * 4;
      if (isl.reachHigh) {
        // Up on tiptoe, reaching into the branches with alternating hands.
        p.uaLx = -2.75 + Math.sin(ph) * 0.2;
        p.uaRx = -2.55 + Math.cos(ph) * 0.25;
        p.uaLz = p.uaRz = 0.1;
        p.faL = -0.3 - pos(Math.sin(ph)) * 0.5;
        p.faR = -0.3 - pos(Math.cos(ph)) * 0.5;
        p.wrLx = p.wrRx = -0.3;
        p.headX = -0.45;
        p.chestX = -0.08;
        const tip = pos(Math.sin(ph * 0.5));
        p.ftL = p.ftR = 0.35 + tip * 0.35;
        p.bob = tip * 0.03;
      } else {
        // Squatting low, reaching down and forward to pick, weight rocking side to side.
        const k = Math.sin(ph * 0.6) * 0.5 + 0.5;
        p.thL = p.thR = -1.25 - k * 0.15;
        p.shL = p.shR = 1.9 + k * 0.2;
        p.spread = 0.12;
        p.hipPitch = 0.3;
        p.lean = 0.45 + k * 0.15;
        p.roll = Math.sin(ph * 0.3) * 0.05;
        p.uaLx = -1.05 + Math.sin(ph) * 0.3;
        p.uaRx = -1.05 - Math.sin(ph) * 0.3;
        p.uaLz = p.uaRz = 0.12;
        p.faL = -0.5 - pos(Math.sin(ph)) * 0.4;
        p.faR = -0.5 - pos(-Math.sin(ph)) * 0.4;
        p.wrLx = p.wrRx = -0.35;
        p.headX = 0.25;
        p.drop = 0.12;
      }
      break;
    }
    case 'fish': {
      // Down on one knee at the water's edge, watching, then the spear stabs down two-handed.
      const s = (t * 0.55) % 1;
      const k = s < 0.75 ? ease(s / 0.75) * 0.25 : 0.25 + Math.sin(((s - 0.75) / 0.25) * Math.PI) * 0.75;
      p.thL = -1.35; p.shL = 1.55; p.thR = 0.3; p.shR = 1.95; p.ftR = 1.0;
      p.drop = 0.22; p.hipPitch = 0.2; p.lean = 0.35 + k * 0.25;
      p.uaLx = -1.65 + k * 0.85; p.uaLz = 0.05; p.faL = -0.7 + k * 0.45; p.wrLx = 0.6;
      p.uaRx = -1.35 + k * 0.7; p.uaRz = 0.25; p.faR = -0.9 + k * 0.4; p.wrRx = 0.3;
      p.twist = 0.15; p.headX = 0.45 - k * 0.1;
      break;
    }
    case 'build': {
      // Down on one knee, hammering with the right hand, steadying the work with the left.
      const ph = t * 9;
      const hit = Math.sin(ph);
      p.thL = -1.4;
      p.shL = 1.5;
      p.thR = 0.35;
      p.shR = 1.95;
      p.ftR = 1.0;
      p.hipPitch = 0.15;
      p.lean = 0.35;
      p.uaRx = -1.35 + hit * 0.6;
      p.faR = -0.95 + hit * 0.45;
      p.wrRx = pos(hit) * 0.4 - pos(-hit) * 0.3;
      p.uaLx = -0.95;
      p.uaLz = 0.05;
      p.faL = -0.9;
      p.twist = 0.12;
      p.headX = 0.35;
      p.drop = 0.22;
      break;
    }
    case 'pray': {
      // Kneeling back on the heels, arms raised, bowing slowly to the ground and up again.
      const ph = t * 0.9;
      const bow = Math.sin(ph) * 0.5 + 0.5;
      p.drop = sk.hipY - sk.thigh - 0.07;
      p.thL = p.thR = 0.05 - bow * 0.3;
      p.shL = p.shR = 1.55 + bow * 0.3;
      p.ftL = p.ftR = 1.35;
      p.hipPitch = bow * 0.35;
      p.uaLx = p.uaRx = -2.6 + bow * 0.4;
      p.uaLz = p.uaRz = 0.35;
      p.faL = p.faR = -0.2 - bow * 0.3;
      p.wrLx = p.wrRx = -0.3;
      p.lean = 0.1 + bow * 0.55;
      p.headX = -0.2 + bow * 0.4;
      break;
    }
    case 'wave': {
      // Looking up at the player, leaning back a touch, one arm high and waving from the elbow and wrist.
      const ph = t * 8.5;
      p.headX = -0.62;
      p.lean = -0.08;
      p.chestX = -0.06;
      p.uaRx = -2.75 + Math.sin(ph * 0.5) * 0.08;
      p.uaRz = -0.55;
      p.faR = -0.35 + Math.sin(ph) * 0.5;
      p.wrRz = Math.sin(ph) * 0.3;
      p.shrugR = 0.05;
      p.uaLx = -0.15;
      p.uaLz = 0.14;
      p.faL = -0.3;
      p.roll = -0.04;
      p.shL = 0.18;
      p.bob = pos(Math.sin(ph * 0.5)) * 0.012;
      break;
    }
    case 'sit': {
      // On a bench: thighs level, shins down, hands resting on the knees; breathing, glancing about.
      p.thL = p.thR = -1.5;
      p.shL = p.shR = 1.45;
      p.spread = 0.04;
      p.ftL = p.ftR = 0.05;
      p.uaLx = p.uaRx = -0.32;
      p.uaLz = p.uaRz = 0.1;
      p.faL = p.faR = -1.05;
      p.wrLx = p.wrRx = -0.15;
      p.spineX = 0.04 + Math.sin(t * 0.9) * 0.015;
      p.headY = Math.sin(t * 0.23 + isl.id) * 0.35;
      p.headX = 0.05 + Math.sin(t * 0.31 + isl.id * 2) * 0.06;
      p.bob = Math.sin(t * 1.8) * 0.003;
      break;
    }
    case 'eat': {
      const ph = t * 3;
      const bite = pos(Math.sin(ph));
      p.uaRx = -0.75 + bite * -0.2;
      p.faR = -1.75 - bite * 0.2;
      p.wrRx = -0.4;
      p.uaRz = -0.15;
      p.uaLx = -0.4;
      p.faL = -1.05;
      p.wrLx = -0.2;
      p.headX = 0.12 - bite * 0.1;
      p.chestX = 0.04;
      p.bob = Math.sin(t * 2) * 0.004;
      p.shL = 0.15;
      break;
    }
    case 'dance': {
      const beat = t * 4.4 + isl.id * 0.8;
      p.bob = Math.abs(Math.sin(beat)) * 0.045;
      p.hipYaw = Math.sin(beat * 0.5) * 0.20;
      p.roll = Math.sin(beat) * 0.06;
      p.thL = Math.max(0, Math.sin(beat)) * -0.22;
      p.thR = Math.max(0, -Math.sin(beat)) * -0.22;
      p.shL = Math.max(0, Math.sin(beat)) * 0.30;
      p.shR = Math.max(0, -Math.sin(beat)) * 0.30;
      p.uaLx = -0.6 + Math.sin(beat * 0.5) * 0.25;
      p.uaRx = -0.6 - Math.sin(beat * 0.5) * 0.25;
      p.uaLz = p.uaRz = 0.45;
      p.faL = p.faR = -0.9;
      p.headY = Math.sin(beat * 0.5) * 0.12;
      break;
    }
    case 'guard': {
      // Braced on guard: feet apart, knees soft, weight forward, looking about.
      const br = Math.sin(t * 1.6);
      p.spread = 0.09; p.thL = -0.28; p.thR = 0.18; p.shL = 0.32; p.shR = 0.26; p.ftR = 0.12;
      p.lean = 0.07; p.hipPitch = 0.05; p.drop = 0.03; p.bob = br * 0.004;
      p.headY = Math.sin(t * 0.5) * 0.45;
      if (isl.warrior === 'eagle') {
        // Bow held low across the body in the off hand, the draw hand resting on the string.
        p.uaLx = -0.55; p.uaLz = 0.2; p.faL = -0.55; p.wrLx = 0;
        p.uaRx = -0.6; p.uaRz = -0.1; p.faR = -1.3; p.twist = -0.15;
      } else {
        // Shield raised before the chest, spear upright at the side.
        p.uaLx = -1.05 + br * 0.03; p.uaLz = 0.42; p.faL = -1.45; p.wrLx = 0.1;
        p.uaRx = -0.25; p.uaRz = 0.12; p.faR = -1.25; p.wrRx = -0.2; p.twist = 0.12;
      }
      break;
    }
    case 'attack': {
      p.spread = 0.1; p.ftR = 0.15;
      if (isl.warrior === 'eagle') {
        // Side-on stance: bow arm straight out, the string drawn back to the cheek, then loosed.
        const s = (t * 0.8) % 1, draw = s < 0.65 ? ease(s / 0.65) : 1 - ease((s - 0.65) / 0.35);
        p.twist = -0.55; p.hipYaw = -0.25; p.headY = 0.5; p.lean = 0.04;
        p.thL = -0.3; p.thR = 0.3; p.shL = 0.2; p.shR = 0.18;
        p.uaLx = -1.5; p.uaLz = 0.05; p.faL = -0.05; p.wrLx = 0;
        p.uaRx = -1.45; p.uaRz = -0.15 - draw * 0.55; p.faR = -0.6 - draw * 1.6; p.wrRx = 0.1;
        p.chestX = -draw * 0.04;
      } else {
        // A javelin throw: shield forward, spear drawn back overhead, then hurled with a lunge.
        const s = (t * 0.7) % 1, k = tri(s);
        p.uaRx = -2.75 + k * 1.55; p.uaRz = 0.15; p.faR = -0.35 - (1 - k) * 0.65; p.wrRx = k * 0.35;
        p.uaLx = -1.2; p.uaLz = 0.5; p.faL = -1.35;
        p.lean = 0.05 + k * 0.3; p.twist = (1 - k) * 0.4 - 0.1; p.hipYaw = (1 - k) * 0.15;
        p.thL = 0.25 - k * 0.1; p.thR = -0.45 + k * 0.15; p.shL = 0.15; p.shR = 0.45 + k * 0.1;
        p.drop = 0.04 + k * 0.03; p.headX = 0.05;
      }
      break;
    }
    case 'play': {
      // Crouched low, scattering grain or poking at the ground, bobbing on the heels.
      const ph = t * 3.5;
      p.thL = p.thR = -1.35; p.shL = p.shR = 2.0; p.spread = 0.14; p.hipPitch = 0.25;
      p.lean = 0.4 + Math.sin(ph * 0.5) * 0.06; p.drop = 0.12;
      p.uaLx = -1.1 + Math.sin(ph) * 0.35; p.uaRx = -0.95; p.uaLz = p.uaRz = 0.15;
      p.faL = -0.45 - pos(Math.sin(ph)) * 0.5; p.faR = -0.7; p.wrLx = p.wrRx = -0.3;
      p.headX = 0.3; p.headY = Math.sin(t * 0.7) * 0.3; p.bob = pos(Math.sin(ph)) * 0.01;
      break;
    }
    case 'sleep':
      // Curled on the side a little, knees drawn up, breathing slowly.
      p.lying = true;
      p.uaLz = p.uaRz = 0.18;
      p.uaLx = -0.6;
      p.faL = p.faR = -0.9;
      p.thL = -0.55;
      p.thR = -0.35;
      p.shL = 0.9;
      p.shR = 0.7;
      p.ftL = p.ftR = 0.3;
      p.chestX = Math.sin(t * 1.2) * 0.03;
      p.bob = Math.sin(t * 1.2) * 0.004;
      break;
  }
  return p;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/**
 * About one adult in five wears the elder look. Taken from the islander's id, so it needs no saving
 * and never changes; it is only a look (nobody ages).
 */
export { isElder };
/** Whether the children's models are loaded (else children are drawn as small founding islanders). */
const hasChildModel = (skins: Partial<Record<CharacterModelKey, { model: GlbModel }>> | undefined) => !!skins?.boy && !!skins?.m && skins.boy.model !== skins.m.model;
/** Built-in body parts, no longer drawn (the character models are the bodies). */
const BODY = new Set<string>(['pelvis', 'chest', 'head', 'uarm', 'farm', 'thigh', 'shin'].flatMap((b) => [`${b}_m`, `${b}_f`]));
const TOOLS = ['axe', 'pick', 'hoe', 'spear', 'hammer'] as const;
const LOADS: Record<string, PartKey> = { log: 'log', stone: 'stone', fruit: 'basket', grain: 'sack', herbs: 'basket', fish: 'fish', meat: 'meat', chicken: 'chicken' };
/** Ankle height (metres) the planted foot keeps, and the knee's radius when kneeling. */
const FOOT_H = 0.1;
/** Seconds to blend from one activity's pose into the next, and the pose values that blend. */
const BLEND = 0.22;
const BLEND_KEYS = ['drop', 'bob', 'lean', 'twist', 'headX', 'headY', 'headZ', 'thL', 'thR', 'shL', 'shR', 'uaLx', 'uaLz', 'uaRx', 'uaRz', 'faL', 'faR',
  'hipYaw', 'roll', 'hipPitch', 'spineX', 'chestX', 'wrLx', 'wrLz', 'wrRx', 'wrRz', 'ftL', 'ftR', 'spread', 'shrugL', 'shrugR', 'plantL', 'plantR'] as const;
const KNEE_R = 0.06;

/**
 * Cloth by trade: the red of the tunic (its bands, sash and sleeves) is redrawn in the colour sent
 * for each islander in `iAccent` (black: left as painted), keeping the texture's own shading. Red
 * cloth is told from skin by how little green it has beside its red (under a tenth; skin has a
 * quarter), as measured from the models' textures.
 */
function tradeCloths(mat: THREE.Material): void {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base.call(mat, shader, r);
    const v = shader.vertexShader, f = shader.fragmentShader;
    // Only on the shader this was written against (per-islander colours in, a texture to read).
    if (!v.includes('attribute vec3 iAccent') || !v.includes('#include <begin_vertex>') || !f.includes('#include <map_fragment>')) return;
    shader.vertexShader = v
      .replace('#include <common>', `#include <common>
        varying vec3 vTrade;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrade = iAccent;`);
    shader.fragmentShader = f
      .replace('#include <common>', `#include <common>
        varying vec3 vTrade;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        #ifdef USE_MAP
          if (vTrade.r + vTrade.g + vTrade.b > 0.003) {
            vec3 tc = diffuseColor.rgb;
            float tk = smoothstep(0.08, 0.16, tc.r) * (1.0 - smoothstep(0.08, 0.16, tc.g / max(tc.r, 1e-3)));
            diffuseColor.rgb = mix(tc, vTrade * min(1.25, tc.r / 0.62), tk);
          }
        #endif`);
  };
  mat.customProgramCacheKey = () => 'people-skinned-trades';
}

/** One character model drawn with GPU skinning: every islander of that model in one draw. */
interface SkinSet {
  model: GlbModel;
  mesh: THREE.InstancedMesh;
  accent: THREE.InstancedBufferAttribute;
  /** Per islander: elder hair (0 or 1), its tone, and facial hair style. */
  look: THREE.InstancedBufferAttribute;
  tex: THREE.DataTexture;
  data: Float32Array;
  /** Rows (islanders) the bone texture holds: grown by doubling, so each frame uploads little. */
  rows: number;
  n: number;
}

/**
 * Articulated islanders: the two character models (the main male and female), each a smoothly
 * skinned body on a 19-bone skeleton (hips, spine, chest, neck, head, shoulders, elbows, wrists,
 * knees, ankles) posed every frame, with its feet kept on the ground; all islanders of a model are
 * one instanced draw. Tools, headdresses and carried loads ride on the posed hands, head and chest.
 */
export class IslanderRig {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private accents = new Map<string, THREE.InstancedBufferAttribute>();
  private count = new Map<string, number>();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private tmp = new THREE.Matrix4();
  private tmp2 = new THREE.Matrix4();
  private m = {
    base: new THREE.Matrix4(),
    pelvis: new THREE.Matrix4(),
    chest: new THREE.Matrix4(),
    head: new THREE.Matrix4(),
    ua: new THREE.Matrix4(),
    fa: new THREE.Matrix4(),
    th: new THREE.Matrix4(),
    sh: new THREE.Matrix4(),
    out: new THREE.Matrix4(),
  };
  /** Posed bone frames for the islander being drawn (model space, metres). */
  private W = Array.from({ length: BONE_COUNT }, () => new THREE.Matrix4());
  private skinSets?: SkinSet[];
  private skins: Partial<Record<CharacterModelKey, SkinSet>> = {};
  private carryPose: CarryPose;
  private skin = new THREE.Color();
  private accent = new THREE.Color();
  readonly ring: THREE.Mesh;
  private groupRings: THREE.InstancedMesh;
  /**
   * Beyond this distance from the camera an islander is only a few pixels tall: drawn as a simple
   * figure (body in their cloth colour, head in their skin tone) instead of the jointed model.
   * Set each frame from the screen size (see Game); Infinity draws everyone in full.
   */
  lodDist = Infinity;
  private pawnBody: THREE.InstancedMesh;
  private pawnHead: THREE.InstancedMesh;
  /** Shadow-only stand-ins for the islanders drawn in full (a few dozen triangles each, not thousands). */
  /** A soft shadow under each islander's feet, in place of a sun shadow. */
  private contact = new SoftShadows(ISLANDER.max);

  constructor() {
    // Props (tools, headdresses, carried loads); the bodies are the two character models.
    const parts = buildPeopleParts();
    this.carryPose = new CarryPose(parts);
    for (const [key, geo] of Object.entries(parts) as [PartKey, THREE.BufferGeometry][]) {
      if (BODY.has(key)) geo.dispose();
      else this.addMesh(key, geo, ISLANDER.max);
    }
    const models = loadIslanderModels()
      .then((glb) => {
        // Keys drawn with the same model share one skinned mesh (one draw for all of them).
        const made = new Map<GlbModel, SkinSet>();
        for (const g of Object.keys(glb) as CharacterModelKey[]) {
          if (!made.has(glb[g])) made.set(glb[g], this.makeSkin(glb[g]));
          this.skins[g] = made.get(glb[g]);
        }
        this.skinSets = [...made.values()];
      })
      .catch((err) => console.error('Islander models failed to load.', err));
    // The shader warm-up waits for the characters, so theirs are compiled behind the splash too.
    warmLoads.push(models);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.3, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.ring.visible = false;
    this.ring.renderOrder = 5;
    this.group.add(this.ring);
    this.groupRings = new THREE.InstancedMesh(this.ring.geometry, this.ring.material, ISLANDER.max);
    this.groupRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.groupRings.count = 0;
    this.groupRings.frustumCulled = false;
    this.groupRings.renderOrder = 5;
    this.group.add(this.groupRings);
    // The far figure, in model metres like the character models (1.8 m tall, stocky).
    const pawnMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const pawn = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, pawnMat, ISLANDER.max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.pawnBody = pawn(new THREE.CylinderGeometry(0.3, 0.32, 1.2, 6).translate(0, 0.6, 0));
    this.pawnHead = pawn(new THREE.IcosahedronGeometry(0.3, 0).translate(0, 1.45, 0));
    // Islanders cast no sun shadow: each has a soft round shadow straight below (see SoftShadows).
    this.group.add(this.contact.mesh);
  }

  private addMesh(key: string, geo: THREE.BufferGeometry, cap: number): void {
    const acc = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    acc.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iAccent', acc);
    const mesh = new THREE.InstancedMesh(geo, peopleMaterial(), cap);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.meshes.set(key, mesh);
    this.accents.set(key, acc);
    this.group.add(mesh);
  }

  private makeSkin(model: GlbModel): SkinSet {
    const cap = ISLANDER.max;
    const rows = 32;
    const data = new Float32Array(BONE_COUNT * 16 * rows);
    const tex = new THREE.DataTexture(data, BONE_COUNT * 4, rows, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    const { mat, depth } = peopleSkinnedMaterial(tex, model.map);
    tradeCloths(mat);
    const geo = model.geometry;
    const accent = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    accent.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iAccent', accent);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    look.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iLook', look);
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.customDepthMaterial = depth;
    // No sun shadow: the soft round shadow below stands in (see contact).
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.group.add(mesh);
    return { model, mesh, accent, look, tex, data, rows, n: 0 };
  }

  private rot(out: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, order: THREE.EulerOrder = 'XYZ', s = 1): THREE.Matrix4 {
    this.e.set(rx, ry, rz, order);
    this.q.setFromEuler(this.e);
    this.v.set(x, y, z);
    this.s.set(s, s, s);
    return out.compose(this.v, this.q, this.s);
  }

  /** out = parent × T(x, y, z) × R(rx, ry, rz). */
  private child(out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, order: THREE.EulerOrder = 'XYZ', s = 1): void {
    out.multiplyMatrices(parent, this.rot(this.tmp, x, y, z, rx, ry, rz, order, s));
  }

  /** Write one instance of a part (packed), with skin tone and accent colour. */
  private put(key: string, m: THREE.Matrix4): void {
    const mesh = this.meshes.get(key);
    if (!mesh) return;
    const i = this.count.get(key) ?? 0;
    if (i >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, this.skin);
    this.accents.get(key)?.setXYZ(i, this.accent.r, this.accent.g, this.accent.b);
    this.count.set(key, i + 1);
  }

  /**
   * Pose the full skeleton (model space, metres). The pelvis height comes from the legs: it sits
   * so the lower foot's ankle (or a kneeling knee) rests on the ground, so crouches, lunges and
   * strides stay planted without hand-tuned drops.
   */
  private poseSkeleton(model: GlbModel, p: Pose, headScale: number, groundL = 0, groundR = 0): void {
    const J = model.joint, L = model.len, W = this.W;
    const hips = J.hips;
    if (p.lying) {
      this.rot(W[BI.hips], 0, 0.16 + p.bob, 0.35, -Math.PI / 2, 0, p.flatBed ? 0 : 0.3);
    } else {
      const hipDY = J.thighL.y - hips.y;
      // Each foot stands on the ground under it (groundL / groundR: its height above the body's
      // spot, on slopes and steps). The hips sit where no leg dips below its ground; then a planted
      // foot left hanging above lower ground lets the hips settle a little, the other knee bending
      // to keep its foot on its own ground (two-bone IK in the leg's swing plane).
      // The hip sway (roll) lifts one hip joint and drops the other; the legs splay a little outward.
      const hx = Math.abs(J.thighL.x - hips.x), splay = Math.cos(0.05 + p.spread);
      const legs = [[p.thL, p.shL, groundL, p.plantL, -hx * Math.sin(p.roll)], [p.thR, p.shR, groundR, p.plantR, hx * Math.sin(p.roll)]] as const;
      const ankle = (a: number, k: number) => (-L.thigh * Math.cos(a) - L.shin * Math.cos(a + k)) * splay;
      let need = -Infinity;
      for (const [th, sh, gnd, , lift] of legs) {
        const a = p.hipPitch + th;
        need = Math.max(need, Math.max((model.ankle ?? FOOT_H) + gnd - ankle(a, sh), KNEE_R + gnd + L.thigh * Math.cos(a) * splay) - hipDY - lift);
      }
      let settle = 0;
      for (const [th, sh, gnd, plant, lift] of legs) {
        const gap = need + hipDY + lift + ankle(p.hipPitch + th, sh) - ((model.ankle ?? FOOT_H) + gnd);
        // Only the difference in ground height between the feet (on flat ground the stride's own shape stands).
        if (plant > 0.5 && gap > 0.003) settle = Math.max(settle, Math.min(gap, Math.abs(groundL - groundR), 0.16));
      }
      need -= settle;
      for (const side of [0, 1] as const) {
        const [th, sh, gnd, , lift] = legs[side], a = p.hipPitch + th;
        // How far below the hip joint this foot's ankle must be, and the knee bend that gives it.
        const reach = need + hipDY + lift - ((model.ankle ?? FOOT_H) + gnd);
        if (ankle(a, sh) >= -reach) continue;
        const c = THREE.MathUtils.clamp((reach / splay - L.thigh * Math.cos(a)) / L.shin, -1, 1);
        const k = Math.max(sh, Math.acos(c) - a);
        if (side === 0) p.shL = k; else p.shR = k;
      }
      this.rot(W[BI.hips], 0, need + p.bob, 0, p.hipPitch, p.twist * 0.4 + p.hipYaw, p.roll, 'YXZ');
    }
    // Torso: the bend and counter-twist spread over the lower back and chest.
    const tw = (p.twist - p.hipYaw * 1.9) * 0.5;
    this.child(W[BI.spine], W[BI.hips], J.spine.x - hips.x, J.spine.y - hips.y, J.spine.z - hips.z, p.lean * 0.55 + p.spineX, tw, -p.roll * 0.6, 'YXZ');
    this.child(W[BI.chest], W[BI.spine], J.chest.x - J.spine.x, J.chest.y - J.spine.y, J.chest.z - J.spine.z, p.lean * 0.45 + p.chestX, tw, -p.roll * 0.7, 'YXZ');
    this.child(W[BI.neck], W[BI.chest], J.neck.x - J.chest.x, J.neck.y - J.chest.y, J.neck.z - J.chest.z, p.headX * 0.4, p.headY * 0.35, p.headZ * 0.4, 'YXZ');
    this.child(W[BI.head], W[BI.neck], J.head.x - J.neck.x, J.head.y - J.neck.y, J.head.z - J.neck.z, p.headX * 0.6, p.headY * 0.65, p.headZ * 0.6, 'YXZ', headScale);
    // Arms (L = -x side = the model's .R bones) and legs.
    for (const side of [-1, 1] as const) {
      const L_ = side < 0;
      const b = L_ ? 'R' : 'L';
      const sh = BI[`shoulder${b}`], ua = BI[`upper_arm${b}`], fa = BI[`forearm${b}`], hd = BI[`hand${b}`];
      const jS = J[`shoulder${b}`], jU = J[`upper_arm${b}`];
      const shrug = L_ ? p.shrugL : p.shrugR;
      this.child(W[sh], W[BI.chest], jS.x - J.chest.x, jS.y - J.chest.y, jS.z - J.chest.z, 0, 0, side * shrug);
      this.child(W[ua], W[sh], jU.x - jS.x, jU.y - jS.y, jU.z - jS.z, L_ ? p.uaLx : p.uaRx, 0, side * (L_ ? p.uaLz : p.uaRz));
      this.child(W[fa], W[ua], 0, -L.upper, 0, L_ ? p.faL : p.faR, 0, 0);
      this.child(W[hd], W[fa], 0, -L.fore, 0, L_ ? p.wrLx : p.wrRx, 0, side * (L_ ? p.wrLz : p.wrRz));
      const th = BI[`thigh${b}`], sn = BI[`shin${b}`], ft = BI[`foot${b}`];
      const jT = J[`thigh${b}`];
      const a = L_ ? p.thL : p.thR, k = L_ ? p.shL : p.shR;
      this.child(W[th], W[BI.hips], jT.x - hips.x, jT.y - hips.y, jT.z - hips.z, a, 0, side * (0.05 + p.spread));
      this.child(W[sn], W[th], 0, -L.thigh, 0, k, 0, 0);
      // A planted foot stays flat to the ground unless the pose tips it; a swinging one hangs from the shin.
      const flat = p.lying ? 0 : -(p.hipPitch + a + k) * (L_ ? p.plantL : p.plantR);
      this.child(W[ft], W[sn], 0, -L.shin, 0, flat + (L_ ? p.ftL : p.ftR), 0, 0);
    }
  }

  /** Upload the populated part of each instance buffer, rather than its 200-person capacity. */
  private upload(attribute: THREE.BufferAttribute | THREE.InstancedBufferAttribute, count: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, Math.min(count, attribute.count) * attribute.itemSize);
    attribute.needsUpdate = true;
  }

  /** Ground height under a world point (set by the game; flat ground when absent). */
  groundAt: ((x: number, z: number) => number) | null = null;
  /** Per islander: the last pose drawn, and a short blend from it when the activity changes. */
  private blends = new Map<number, { anim: string; from: Pose; last: Pose; t: number }>();
  floorAt?: (isl: Islander, x: number, z: number) => number;

  private support(isl: Islander, x: number, z: number): number {
    return isl.floorY === null ? this.groundAt?.(x, z) ?? isl.y : this.floorAt?.(isl, x, z) ?? isl.floorY;
  }

  /** Each foot's ground this frame (reused). */
  private feet: [number, number] = [0, 0];
  /** The pose each islander is posed into this frame (reused). */
  private pose = blankPose();
  /** Per islander: the clip playing (null: procedural), its time, and a fade from the last frame shown. */
  private clipStates = new Map<number, { sample?: number; name: ClipName | null; t: number; fade: number; from: Float32Array; last: Float32Array }>();
  /** Fireworks are lighting the sky (islanders standing about dance). */
  celebrate = false;
  /** The village is frightened (an eruption, a darkened sun): people out of doors cower, or run looking back. */
  afraid = false;
  /** Where a funeral is being held now (those gathered there grieve), or null. */
  mournAt: { x: number; z: number } | null = null;
  private frameDt = 0;
  /** Acting (see IslanderActing): each islander's eased state, the plan being filled, and the clock all share. */
  private acts = new Map<number, ActState>();
  private plan = blankPlan();
  private clock = 0;
  /** The islanders near enough to act in full, and when they were last matched with their nearest neighbour. */
  private nearby: Islander[] = [];
  wildlife: readonly Animal[] = [];
  private searchT = 0;
  private searchN = 0;
  private trade = new THREE.Color();

  private actState(id: number): ActState {
    // (Created on first use: a rig made without its constructor, as in tests, still works.)
    this.acts ??= new Map();
    let st = this.acts.get(id);
    if (!st) this.acts.set(id, (st = blankState()));
    return st;
  }

  /**
   * Find each nearby islander's nearest neighbour (several times a second, not every frame): who
   * they turn to talk to, play with, or follow with their eyes. Only those on screen and close
   * enough to the camera to be seen acting take part.
   */
  private matchNeighbours(list: Islander[], act2: number): void {
    const near = (this.nearby ??= []);
    near.length = 0;
    this.searchN = (this.searchN ?? 0) + 1;
    for (const isl of list) {
      if (isl.hidden || isl.sleeping || isl.npc) continue;
      if (View.dist2(isl.x, isl.y, isl.z) > act2 || !View.sees(isl.x, isl.y + 0.35, isl.z, 0.6)) continue;
      near.push(isl);
    }
    const reach2 = LOOK_REACH * LOOK_REACH;
    for (let i = 0; i < near.length; i++) {
      const a = near[i];
      let best: Islander | null = null, bd = reach2;
      for (let j = 0; j < near.length; j++) {
        if (j === i) continue;
        const b = near[j], dx = b.x - a.x, dz = b.z - a.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = b; }
      }
      const st = this.actState(a.id);
      st.near = best;
      st.wildlife = undefined;
      // Scan at the neighbour refresh rate. Only notice animals coming towards us.
      let closest = reach2;
      for (const animal of this.wildlife ?? []) {
        if (!animal.alive || animal.heldBy || animal.speed < .06 || Math.abs(animal.y - a.y) > .75) continue;
        const dx = a.x - animal.x, dz = a.z - animal.z, d = dx * dx + dz * dz;
        if (d >= closest || dx * Math.sin(animal.heading) + dz * Math.cos(animal.heading) <= .1) continue;
        st.wildlife = animal;
        closest = d;
      }
      st.stamp = this.searchN;
    }
  }

  /** Ease from the previous activity's pose into the new one over a fraction of a second. */
  private blend(isl: Islander, p: Pose, dt: number): Pose {
    let b = this.blends.get(isl.id);
    if (!b) {
      b = { anim: isl.anim, from: { ...p }, last: { ...p }, t: BLEND };
      this.blends.set(isl.id, b);
    }
    if (b.anim !== isl.anim) {
      b.anim = isl.anim;
      Object.assign(b.from, b.last);
      b.t = 0;
    }
    if (b.t < BLEND && !p.lying && !b.from.lying) {
      b.t = Math.min(BLEND, b.t + Math.max(0, dt));
      const k = ease(b.t / BLEND);
      const P = p as unknown as Record<string, number>, F = b.from as unknown as Record<string, number>;
      for (const key of BLEND_KEYS) P[key] = F[key] + (P[key] - F[key]) * k;
    }
    Object.assign(b.last, p);
    return p;
  }

  /** How far the ground under each foot sits above (or below) the body's own spot, in model metres. */
  private feetGround(isl: Islander, model: GlbModel, p: Pose, sc: number): [number, number] {
    // (Lazily made: some tests build the rig without its constructor.)
    const out = (this.feet ??= [0, 0]);
    out[0] = out[1] = 0;
    if (!this.groundAt || p.lying) return out;
    const L = model.len;
    const sin = Math.sin(isl.heading), cos = Math.cos(isl.heading);
    for (const side of [0, 1] as const) {
      const a = p.hipPitch + (side ? p.thR : p.thL), k = side ? p.shR : p.shL;
      // The foot's place in the body's frame: out to its side, and forward or back with the stride.
      const fx = (side ? 1 : -1) * Math.abs(model.joint.footL.x), fz = -(L.thigh * Math.sin(a) + L.shin * Math.sin(a + k));
      const wx = isl.x + (fx * cos + fz * sin) * sc, wz = isl.z + (-fx * sin + fz * cos) * sc;
      out[side] = THREE.MathUtils.clamp((this.support(isl, wx, wz) - (isl.floorY ?? isl.y)) / sc, -0.12, 0.12);
    }
    return out;
  }

  /** Standing eye line, independent of head bob or the current working pose.
   * The face paint places the eyes 8–13 cm above the head joint. */
  eyeHeight(isl?: Islander): number {
    if (!isl) return S0 * 1.434;
    const model = (this.skins[characterModelKey(isl)] ?? this.skins[isl.gender])?.model;
    const head = model?.joint.head.y ?? 1.329;
    return (head + .105 * (isl.child && !hasChildModel(this.skins) ? 1.22 : 1)) * modelScale(isl);
  }

  update(list: Islander[], selected: number, _dt: number, group?: ReadonlySet<number>, eye?: THREE.Vector3): void {
    this.frameDt = _dt;
    this.clock = (this.clock ?? 0) + Math.max(0, _dt);
    this.count.clear();
    const M = this.m;
    const skinned = !!this.skins.m && !!this.skins.f;
    if (skinned) for (const set of this.skinSets ?? new Set(Object.values(this.skins))) if (set) set.n = 0;
    let pawns = 0;
    this.contact.begin();
    const contact = (x: number, y: number, z: number, sc: number) => this.contact.add(x, y, z, sc * 1.35);
    const far2 = this.lodDist * this.lodDist;
    // Acting in full (gestures, turning to one another, children at play) only close enough to be seen.
    const act2 = Math.min(far2 * 0.6, 28 * 28);
    this.searchT = (this.searchT ?? 0) - _dt;
    if (skinned && this.searchT <= 0) {
      this.searchT = 0.15;
      this.matchNeighbours(list, act2);
    }
    const world = this.actWorld;
    world.clock = this.clock;
    world.afraid = this.afraid;
    world.mournAt = this.mournAt;
    for (const isl of list) {
      if (isl.hidden) continue;
      // Free roam starts inside the selected head. Cull only bodies touching the lens.
      if (eye && eye.y > isl.y - .1 && eye.y < isl.y + .8 &&
          (eye.x - isl.x) ** 2 + (eye.z - isl.z) ** 2 < .16 ** 2) continue;
      // Off screen: skip posing the jointed body (the villager keeps working as normal).
      if (!View.sees(isl.x, isl.y + 0.35, isl.z, 0.6)) continue;
      const ordinary = skinned && isl.id !== selected && !group?.has(isl.id);
      if (ordinary && !isl.flung && !isl.carry && View.obscured(isl.x, isl.y + .82, isl.z, .36)) continue;
      if (ordinary && View.dist2(isl.x, isl.y, isl.z) > far2) {
        // Far away: the simple figure, bobbing a little as they walk.
        const sc = S0 * bodyScale(isl);
        const bob = isl.speed > 0.05 ? Math.abs(Math.sin(isl.x * 3.1 + isl.z * 2.7)) * 0.02 : 0;
        this.rot(M.base, isl.x, isl.y + bob, isl.z, 0, isl.heading, 0, 'XYZ', sc);
        contact(isl.x, isl.y, isl.z, sc);
        this.pawnBody.setMatrixAt(pawns, M.base);
        this.pawnHead.setMatrixAt(pawns, M.base);
        this.pawnBody.setColorAt(pawns, this.accent.setHex(isl.cloth));
        this.pawnHead.setColorAt(pawns, this.skin.setHex(isl.skin));
        pawns++;
        continue;
      }
      const g = isl.gender;
      const sk = SKELETON[g];
      const p = this.blend(isl, poseFor(isl, g === 'f', sk, this.pose), _dt);
      this.skin.setHex(isl.skin);
      this.accent.setHex(isl.cloth2);
      const sc = modelScale(isl);
      // What they are seen doing on top of their task (see IslanderActing), eased from frame to frame.
      let plan: ActPlan | undefined, st: ActState | undefined, base: ClipName | null = null;
      if (skinned && !p.lying && (isl.id === selected || View.dist2(isl.x, isl.y, isl.z) <= act2)) {
        st = this.actState(isl.id);
        const near = st.stamp === this.searchN ? st.near : null;
        const back = near ? this.acts.get(near.id) : undefined;
        base = clipFor(isl, this.celebrate);
        plan = planActing(this.plan, isl, base, shownAnim(isl), world, near, !!back && back.stamp === this.searchN && back.near === isl);
        const visitor = st.stamp === this.searchN && st.wildlife;
        if (visitor && !plan.look && !plan.chase && plan.gesture === 'none' && !isl.carry &&
            !isl.flung && !this.afraid && (base === 'idle' || base === 'walk')) {
          plan.look = true;
          plan.lookX = visitor.x;
          plan.lookZ = visitor.z;
        }
        easeActing(st, plan, isl, _dt);
      }
      // Drawn where the game has them, but for children chasing round in play, a turn of the body
      // to face a friend, and the spring of a skip or a jump.
      let x = isl.x, y = isl.y, z = isl.z, facing = isl.heading;
      if (st) {
        facing += st.yaw;
        if (Math.abs(st.ox) + Math.abs(st.oz) > 1e-3) {
          x += st.ox; z += st.oz;
          if (this.groundAt && isl.floorY === null) y = this.groundAt(x, z);
        }
      }
      const hop = st && st.hop > 0.01 ? st.hop * Math.abs(Math.sin(this.clock * 8.5 + isl.id * 1.9)) * 0.11 * sc : 0;
      // (Held, thrown or swimming: the body hangs, tumbles or lies along the water as GodHand has it.)
      const fl = isl.flung;
      if (fl) this.rot(M.base, x, y, z, fl.rx, facing, fl.rz, 'YXZ', sc);
      else this.rot(M.base, x, y + hop, z, 0, facing, 0, 'XYZ', sc);
      if (!p.lying && !isl.sleeping && !(fl && fl.mode !== 'dazed')) contact(x, y, z, sc);
      // The children's own models have their big heads built in; only the founding pair's would need enlarging.
      const hs = isl.child && !hasChildModel(this.skins) ? 1.22 : 1;
      // Nothing to draw until the character models have loaded.
      if (skinned) this.drawSkinned(isl, this.skins[characterModelKey(isl)] ?? this.skins[g]!, p, hs, sc, plan, st, base, x, z, facing);
    }
    // Forget the blends of islanders who have gone.
    if (this.blends.size > list.length + 16) {
      const alive = new Set(list.map((l) => l.id));
      for (const id of this.blends.keys()) if (!alive.has(id)) this.blends.delete(id);
      for (const id of this.clipStates?.keys() ?? []) if (!alive.has(id)) this.clipStates.delete(id);
      for (const id of this.acts.keys()) if (!alive.has(id)) this.acts.delete(id);
    }
    for (const m of [this.pawnBody, this.pawnHead]) {
      m.count = pawns;
      m.visible = pawns > 0;
      if (!pawns) continue;
      this.upload(m.instanceMatrix, pawns);
      if (m.instanceColor) this.upload(m.instanceColor, pawns);
    }
    this.contact.end();
    for (const [key, mesh] of this.meshes) {
      const n = this.count.get(key) ?? 0;
      mesh.count = n;
      // Hidden when empty: an empty mesh still costs the renderer its setup each frame.
      mesh.visible = n > 0;
      if (n === 0) continue;
      this.upload(mesh.instanceMatrix, n);
      if (mesh.instanceColor) this.upload(mesh.instanceColor, n);
      const acc = this.accents.get(key);
      if (acc) this.upload(acc, n);
    }
    if (skinned) {
      for (const s of this.skinSets ?? new Set(Object.values(this.skins))) {
        if (!s) continue;
        s.mesh.count = s.n;
        if (!s.n) continue;
        this.upload(s.mesh.instanceMatrix, s.n);
        if (s.mesh.instanceColor) this.upload(s.mesh.instanceColor, s.n);
        this.upload(s.accent, s.n);
        this.upload(s.look, s.n);
        s.tex.needsUpdate = true;
      }
    }
    const sel = list.find((l) => l.id === selected);
    this.ring.visible = !!sel && !sel.hidden && !group?.size;
    let rings = 0;
    if (group?.size) for (const person of list) {
      if (!group.has(person.id) || person.hidden) continue;
      this.tmp.makeTranslation(person.x, person.y + 0.04, person.z);
      this.groupRings.setMatrixAt(rings++, this.tmp);
    }
    this.groupRings.count = rings;
    if (rings) this.upload(this.groupRings.instanceMatrix, rings);
    if (sel) {
      this.ring.position.set(sel.x, sel.y + 0.04, sel.z);
      this.ring.scale.setScalar(sel.child ? 0.7 : 1);
    }
    void ZERO;
    void TOOLS;
  }

  /** What is going on round the islanders, for their acting (reused). */
  private actWorld = { clock: 0, afraid: false, mournAt: null as { x: number; z: number } | null };

  private clipState(id: number) {
    // (Created on first use: a rig made without its constructor, as in tests, still works.)
    this.clipStates ??= new Map();
    let st = this.clipStates.get(id);
    if (!st) {
      st = { name: null, t: 0, fade: 1, from: new Float32Array(BONE_COUNT * 16), last: new Float32Array(BONE_COUNT * 16) };
      this.clipStates.set(id, st);
    }
    return st;
  }

  /**
   * Pose the skeleton from one of the model's clips. Moving clips play at the pace the islander
   * actually covers ground (their own root speed scaled to the islander), so feet don't slide.
   */
  private playClip(isl: Islander, clip: NonNullable<GlbModel['clips']>[ClipName], hs: number, sc: number, speed = isl.speed): void {
    const st = this.clipState(isl.id);
    const rate = clip!.speed > 0.01 ? THREE.MathUtils.clamp(speed / (clip!.speed * sc), 0.5, 2) : 1;
    st.t += (this.frameDt || 0) * rate;
    const c = clip!, f = ((st.t + isl.id * 0.731) % c.duration) * c.fps, i0 = Math.min(c.count - 1, Math.floor(f)), i1 = Math.min(c.count - 1, i0 + 1), k = f - Math.floor(f);
    const W = this.W, D = c.data;
    for (let b = 0; b < BONE_COUNT; b++) {
      const e = W[b].elements, a0 = (i0 * BONE_COUNT + b) * 16, a1 = (i1 * BONE_COUNT + b) * 16;
      for (let j = 0; j < 16; j++) e[j] = D[a0 + j] + (D[a1 + j] - D[a0 + j]) * k;
    }
    if (hs !== 1) W[BI.head].multiply(this.tmp.makeScale(hs, hs, hs));
  }

  // Imported walk cycles already include their own lift. Correct the planted
  // leg in its swing plane, preserving bone lengths and the animated toe angle.
  private plantClip(isl: Islander, model: GlbModel, sc: number, facing: number): void {
    const sin = Math.sin(facing), cos = Math.cos(facing);
    for (let side = 0; side < 2; side++) {
      const thigh = side ? BI.thighR : BI.thighL, shin = side ? BI.shinR : BI.shinL, foot = side ? BI.footR : BI.footL;
      const h = this.W[thigh].elements, k = this.W[shin].elements, f = this.W[foot].elements;
      const planted = 1 - THREE.MathUtils.smoothstep(f[13] - (model.ankle ?? FOOT_H), .025, .16);
      if (!planted) continue;
      const x = isl.x + sc * (cos * f[12] + sin * f[14]);
      const z = isl.z + sc * (cos * f[14] - sin * f[12]);
      const lift = planted * THREE.MathUtils.clamp((this.support(isl, x, z) - (isl.floorY ?? isl.y)) / sc, -.12, .15);
      if (Math.abs(lift) < .003) continue;
      const a = Math.hypot(h[13] - k[13], k[14] - h[14]), b = Math.hypot(k[13] - f[13], f[14] - k[14]);
      if (Math.min(a, b) < .01) continue;
      const down = h[13] - f[13] - lift, forward = f[14] - h[14];
      const bend = Math.acos(THREE.MathUtils.clamp((down * down + forward * forward - a*a - b*b) / (2*a*b), -1, 1));
      const upper = Math.atan2(k[14] - h[14], h[13] - k[13]);
      const lower = Math.atan2(f[14] - k[14], k[13] - f[13]);
      const turn = upper - Math.atan2(forward, down) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
      const flex = bend - (upper - lower);
      swing(this.W, thigh, 1, 0, 0, turn);
      swing(this.W, shin, 1, 0, 0, flex);
      swing(this.W, foot, 1, 0, 0, -turn - flex);
    }
  }

  /** Ease from the last frame shown into a new source (another clip, or the procedural pose) over a quarter second. */
  private crossfade(isl: Islander, name: ClipName | null, clip: unknown): void {
    const st = this.clipState(isl.id), W = this.W;
    const now = clip ? name : null;
    if (st.name !== now) {
      st.from.set(st.last);
      st.fade = st.last[15] ? 0 : 1;
      st.name = now;
    }
    if (st.fade < 1) {
      st.fade = Math.min(1, st.fade + (this.frameDt || 0) / 0.25);
      const k = ease(st.fade);
      for (let b = 0; b < BONE_COUNT; b++) {
        const e = W[b].elements, o = b * 16;
        for (let j = 0; j < 16; j++) e[j] = st.from[o + j] + (e[j] - st.from[o + j]) * k;
      }
    }
    for (let b = 0; b < BONE_COUNT; b++) st.last.set(W[b].elements, b * 16);
  }

  /** Skinned character model: pose the skeleton, write its skin matrices, then attach props. */
  private drawSkinned(isl: Islander, set: SkinSet, p: Pose, hs: number, sc = S0, plan?: ActPlan, act?: ActState, base?: ClipName | null,
    x = isl.x, z = isl.z, facing = isl.heading): void {
    const i = set.n;
    if (i >= set.mesh.instanceMatrix.count) return;
    const M = this.m, W = this.W, J = set.model.joint;
    if (i >= set.rows) {
      // More islanders on screen than the bone texture holds: double it.
      const rows = Math.min(ISLANDER.max, set.rows * 2);
      const data = new Float32Array(BONE_COUNT * 16 * rows);
      data.set(set.data);
      set.data = data;
      set.rows = rows;
      set.tex.dispose();
      set.tex.image = { data, width: BONE_COUNT * 4, height: rows };
      set.tex.needsUpdate = true;
    }
    // The clip their task calls for, unless they are acting something else (cowering, grieving, talking, at play).
    const usual = p.lying ? null : base !== undefined ? base : clipFor(isl, this.celebrate);
    const name = plan && plan.clip !== undefined && !p.lying ? plan.clip : usual;
    // A clip the model doesn't have: its stand-in (the man has no sway dance, the woman no punch).
    const clip = name ? set.model.clips?.[name] ?? (name === 'dance_sway' ? set.model.clips?.dance_long : undefined) : undefined;
    let gripping = false;
    // Only settled, unselected idle poses can be held. Root motion, hands,
    // walking, work clips and the quarter-second blends stay at render rate.
    let held = false;
    if (clip && name === 'idle' && !plan && !isl.carry && !isl.flung) {
      const state = this.clipState(isl.id);
      const hz = View.dist2(x, isl.y, z) > 45 * 45 ? 12 : 24;
      const sample = Math.floor(this.clock * hz + isl.id * .618);
      held = state.name === name && state.fade >= 1 && state.sample === sample;
      state.sample = sample;
      if (held) {
        state.t += this.frameDt;
        for (let b = 0; b < BONE_COUNT; b++) W[b].fromArray(state.last, b * 16);
      }
    }
    if (clip) {
      if (!held) this.playClip(isl, clip, hs, sc, plan && plan.speed >= 0 ? plan.speed : isl.speed);
    }
    else {
      const [gL, gR] = this.feetGround(isl, set.model, p, sc);
      this.poseSkeleton(set.model, p, hs, gL, gR);
      const load = isl.task?.kind === 'firefight' && isl.task.water ? 'water' : isl.carry?.kind ? LOADS[isl.carry.kind] : undefined;
      gripping = !!load && !p.lying && this.carryPose.apply(load, set.model, W, hs);
    }
    if (!held) this.crossfade(isl, clip ? name : null, clip);
    // Acting laid over the body (after the fade, so it is never blended twice): a weary slump, the
    // gesture of the moment, and the head turned to whoever they are looking at. Hands holding a
    // load stay on it.
    if (plan && act && !p.lying) {
      if (!gripping && !isl.carry) {
        applySlump(W, act.slump);
        applyGesture(W, set.model, act.gesture, ease(act.g), this.clock, isl.id);
      }
      // Roll the upper body over the supporting leg without moving either foot.
      const free = !gripping && !isl.carry && !isl.flung && !isl.warrior && isl.tool === 'none';
      const idle = free && isl.anim === 'idle' && act.gesture === 'none' && (name === 'idle' || name === 'talk' || name === 'chat');
      const phase = this.clock + isl.id * 2.37;
      const target = idle ? .064 * Math.tanh(1.7 * Math.sin(phase * .94)) : 0;
      act.balance = (act.balance ?? 0) + (target - (act.balance ?? 0)) * Math.min(1, this.frameDt * 4);
      if (free && (idle || name === 'walk')) {
        swing(W, BI.spine, 0, 0, 1, act.balance);
        swing(W, BI.neck, 0, 0, 1, -act.balance * .7);
        if (name === 'chat' || name === 'talk') {
          const beat = Math.max(0, Math.sin(phase * 4.7)) * (.5 + .5 * Math.cos(phase * 1.8));
          swing(W, BI.chest, 0, 1, 0, .15 * beat);
          swing(W, BI.head, 1, 0, 0, .12 * beat, BI.chest);
        }
        if (name === 'walk') {
          const gait = W[BI.footL].elements[14] - W[BI.footR].elements[14];
          swing(W, BI.spine, 1, 0, 0, isElder(isl) ? .12 : isl.child ? .055 : .015);
          swing(W, BI.chest, 0, 1, 0, gait * (isl.child ? .16 : isElder(isl) ? -.055 : .045));
        }
      }
      if (clip && this.groundAt && !isl.flung && !plan.chase && (name === 'walk' || name === 'run' || name === 'jog' || name === 'idle')) {
        this.plantClip(isl, set.model, sc, facing);
      }
      applyLook(W, act, plan, x, z, facing, this.frameDt || 0);
    }
    const row = i * BONE_COUNT * 16;
    for (let b = 0; b < BONE_COUNT; b++) {
      this.tmp2.multiplyMatrices(W[b], set.model.bindInv[b]);
      set.data.set(this.tmp2.elements, row + b * 16);
    }
    set.mesh.setMatrixAt(i, M.base);
    set.mesh.setColorAt(i, this.skin);
    // The cloth of their trade (the tunic's red bands redrawn in it; black leaves them as painted).
    const cloth = (this.trade ??= new THREE.Color()).setHex(tradeCloth(isl));
    set.accent.setXYZ(i, cloth.r, cloth.g, cloth.b);
    // Elders: grey hair for women, white hair and beard for men (linear tones). Boys: no beard.
    // The elders' own models already have grey and white hair; only greyed when drawn on the founding pair.
    const elder = isElder(isl) && !set.model.ownElders;
    // (A hair tone above 1.5 also flags the healer's white robe for the shader.)
    set.look.setXYZ(i, elder ? 1 : 0, (isl.gender === 'f' ? 0.46 : 0.7) + (isl.npc === 'healer' ? 2 : 0), facialHair(isl));
    set.n = i + 1;
    // Headdress: warriors wear jaguar or eagle helms, priests the grand feather fan.
    const hd = isl.warrior ? isl.warrior : isl.npc === 'healer' ? 'hd_plume' : isl.role === 'priest' && !isl.child ? 'hd_fan' : null;
    if (hd) {
      const fit = set.model.hat;
      M.out.multiplyMatrices(M.base, W[BI.head]).multiply(this.rot(this.tmp, 0, fit.y, fit.z, 0, 0, 0, 'XYZ', fit.s));
      this.put(hd as PartKey, M.out);
    }
    const shown = shownAnim(isl);
    // Kit by trade, as in the character sheets: jaguar warriors carry a round shield on the forearm,
    // eagle warriors a quiver and bow across the back, and fishers wear a red headband with a net
    // bundled on the back.
    if (!isl.child && isl.anim !== 'sleep') {
      if (isl.warrior === 'jaguar') {
        M.out.multiplyMatrices(M.base, W[BI.forearmR]).multiply(this.rot(this.tmp, -0.07, -set.model.len.fore * 0.45, 0.02, 0, 0, 0));
        this.put('shield', M.out);
      } else if (isl.warrior === 'eagle') {
        M.out.multiplyMatrices(M.base, W[BI.chest]);
        this.put('quiver', M.out);
        // The bow: in the off hand on guard or shooting, otherwise slung on the back.
        if (shown === 'guard' || shown === 'attack') {
          M.out.multiplyMatrices(M.base, W[BI.handR]).multiply(this.rot(this.tmp, 0, -set.model.len.hand * 0.3, 0.01, 0, 0, 0));
          this.put('bowhand', M.out);
        } else {
          M.out.multiplyMatrices(M.base, W[BI.chest]);
          this.put('bowback', M.out);
        }
      } else if (isl.role === 'fisher') {
        const fit = set.model.hat;
        M.out.multiplyMatrices(M.base, W[BI.head]).multiply(this.rot(this.tmp, 0, fit.y, fit.z, 0, 0, 0, 'XYZ', fit.s));
        this.put('fishband', M.out);
        if (!isl.carry) {
          M.out.multiplyMatrices(M.base, W[BI.chest]);
          this.put('netpack', M.out);
        }
      }
    }
    // Tool in the right (+x) hand.
    let tool: string = isl.carry || isl.anim === 'sleep' || isl.anim === 'pray' || isl.anim === 'eat' || isl.anim === 'sit' ? 'none' : isl.tool;
    // Eagle warriors fight with the bow; elders out walking lean on a staff.
    if (isl.warrior === 'eagle' && (shown === 'guard' || shown === 'attack')) tool = 'none';
    if (tool === 'none' && shown === 'walk' && !isl.carry && !isl.child && isElder(isl)) tool = 'staff';
    if (tool !== 'none') {
      M.out.multiplyMatrices(M.base, W[BI.handL]);
      // Gripped in the palm, a little past the wrist.
      M.out.multiply(this.rot(this.tmp, 0, -set.model.len.hand * 0.3, 0.01, 0, 0, 0));
      this.put(tool as PartKey, M.out);
    }
    // Carried load: on the head, across the shoulders (log) or under the arm (chicken).
    const c = isl.task?.kind === 'firefight' && isl.task.water ? 'water' : isl.carry?.kind;
    if (c && (c === 'water' || LOADS[c])) {
      M.chest.multiplyMatrices(M.base, W[BI.chest]);
      const up = J.head.y - J.chest.y;
      if (gripping) M.out.multiplyMatrices(M.base, this.carryPose.load);
      else if (c === 'chicken') M.out.multiplyMatrices(M.chest, this.rot(this.tmp, 0.2, up - 0.3, 0.12, 0, 0.3, 0));
      else if (c === 'log') M.out.multiplyMatrices(M.chest, this.rot(this.tmp, 0, J.upper_armL.y - J.chest.y + 0.1, -0.12, 0, 0.25, 0));
      else M.out.multiplyMatrices(M.chest, this.rot(this.tmp, 0, up + 0.36, 0.02, 0, 0, 0));
      this.put(c === 'water' ? 'water' : LOADS[c], M.out);
    }
  }
}
