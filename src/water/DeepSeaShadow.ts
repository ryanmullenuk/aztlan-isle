import { Vector2, Vector4 } from 'three';
import type { World } from '../world/World';
import { RNG } from '../world/rng';

const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
interface Passage { start: number; duration: number; pulses: number[]; strength: number }

/** Rare jetting passes just below the surface, followed by a long unseen dive. */
export class DeepSeaShadow {
  readonly pose = { value: new Vector4(0, 0, 0, 0) };
  readonly shape = { value: new Vector4(1, 0, 8, 0) };
  /** Surface height and dive depth. Shared by the water vertices, normals and boat samples. */
  readonly pressure = { value: new Vector2(0, 1) };
  enabled = true;
  private time = 0;
  private angle: number;
  private readonly radius: number;
  private readonly direction: number;
  private readonly rng: RNG;
  private nextAt: number;
  private passage: Passage | null = null;
  private stroke = 0;

  constructor(world: World) {
    this.rng = new RNG(world.seed * 79 + 113);
    let coast = 0;
    for (let z = 0; z < world.N; z++) for (let x = 0; x < world.N; x++) {
      if (world.layer[world.idx(x, z)] < 1) continue;
      coast = Math.max(coast, Math.hypot(world.centerX(x), world.centerZ(z)));
    }
    this.radius = Math.max(world.half * 1.08, coast + 36);
    this.angle = Math.atan2(world.meadow.z, world.meadow.x) + this.rng.range(-.3, .3);
    this.direction = this.rng.chance(.5) ? -1 : 1;
    this.nextAt = this.rng.range(95, 165);
    this.update(0);
  }

  setPreset(preset: string): void {
    this.shape.value.z = preset === 'low' ? 4 : preset === 'medium' ? 6 : 8;
  }

  update(dt: number): void {
    if (!this.enabled) {
      this.pose.value.w = this.pressure.value.x = this.shape.value.w = 0;
      return;
    }
    // Bounded steps keep propulsion smooth at 30/60 Hz and after a slow frame.
    let remaining = Math.max(0, dt);
    do {
      const step = Math.min(.1, remaining);
      this.time += step;
      if (!this.passage && this.time >= this.nextAt) {
        this.passage = { start: this.nextAt, duration: this.rng.range(15, 19),
          pulses: [2.6, this.rng.range(5.1, 6.4), this.rng.range(8.3, 9.6)], strength: this.rng.range(.82, 1.12) };
      }
      let jet = 0, visibility = 0, height = 0, dive = 1;
      const pass = this.passage;
      if (pass) {
        const age = this.time - pass.start;
        for (const pulse of pass.pulses) {
          const u = (age - pulse) / (age < pulse ? .28 : .9);
          jet += Math.exp(-u * u * 2);
        }
        const sink = ease((age - 10) / 3.4);
        visibility = ease(age / 2.5) * (1 - sink) * .78;
        // Broad shoulders lift the sea with each contraction. The last bulge
        // drains away after the creature has already vanished beneath it.
        height = pass.strength * ease(age / 1.9) * (1 - ease((age - 10.8) / 4.2)) * (.23 + .87 * jet);
        dive = sink;
        if (age >= pass.duration) {
          this.nextAt = pass.start + pass.duration + this.rng.range(180, 420);
          this.passage = null;
          jet = visibility = height = 0;
        }
      }
      this.angle += this.direction * (.75 + jet * 4.8) * step / this.radius;
      this.stroke += step * (.45 + jet * 2.4);
      const r = this.radius + 3 * Math.sin(this.time * .013);
      const dr = .039 * Math.cos(this.time * .013);
      const da = this.direction * (.75 + jet * 4.8) / this.radius;
      const dx = dr * Math.cos(this.angle) - r * Math.sin(this.angle) * da;
      const dz = dr * Math.sin(this.angle) + r * Math.cos(this.angle) * da;
      this.pose.value.set(Math.cos(this.angle) * r, Math.sin(this.angle) * r, Math.atan2(dx, dz), visibility);
      this.shape.value.y = this.stroke;
      this.shape.value.w = jet;
      this.pressure.value.set(height, dive);
      remaining -= step;
    } while (remaining > 1e-8);
  }

  /** The same broad pressure swell as deepSeaPressure() in the shader. */
  waveHeight(x: number, z: number): number {
    const p = this.pose.value, amplitude = this.pressure.value.x;
    if (!amplitude) return 0;
    const dx = x - p.x, dz = z - p.y, cs = Math.cos(p.z), sn = Math.sin(p.z);
    const qx = dx * cs - dz * sn, qz = dx * sn + dz * cs;
    const r2 = qx * qx + qz * qz;
    if (r2 >= 46 * 46) return 0;
    const a = Math.exp(-qx * qx / 20 - (qz - 2) ** 2 / 60);
    const b = Math.exp(-qx * qx / 35 - (qz - 10) ** 2 / 8);
    const c = Math.exp(-qx * qx / 28 - (qz + 7) ** 2 / 23);
    const fade = 1 - ease((r2 - 36 * 36) / (46 * 46 - 36 * 36));
    return amplitude * (.65 * a + .45 * b - .18 * c) * fade;
  }
}

/** Soft silhouettes with no separate transparent plane, depth fighting or surface ring. */
export const DEEP_SHADOW_GLSL = /* glsl */ `
  uniform vec4 uDeepShadow;
  uniform vec4 uDeepShadowShape;
  uniform vec2 uDeepPressure;
  // Height and its analytic world-space gradient. The compact support leaves
  // the edge of the temporary surface patch exactly flush with the ocean.
  vec3 deepSeaPressure(vec2 world) {
    vec2 d = world - uDeepShadow.xy;
    float r2 = dot(d, d);
    if (uDeepPressure.x <= .00001 || r2 >= 2116.0) return vec3(0.0);
    float cs = cos(uDeepShadow.z), sn = sin(uDeepShadow.z);
    vec2 q = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    vec2 qa = vec2(q.x, q.y - 2.0), qb = vec2(q.x, q.y - 10.0), qc = vec2(q.x, q.y + 7.0);
    float a = .65 * exp(-qa.x * qa.x / 20.0 - qa.y * qa.y / 60.0);
    float b = .45 * exp(-qb.x * qb.x / 35.0 - qb.y * qb.y / 8.0);
    float c = -.18 * exp(-qc.x * qc.x / 28.0 - qc.y * qc.y / 23.0);
    float h = a + b + c;
    vec2 g = -2.0 * (a * qa / vec2(20.0, 60.0) + b * qb / vec2(35.0, 8.0) + c * qc / vec2(28.0, 23.0));
    float s = clamp((r2 - 1296.0) / 820.0, 0.0, 1.0);
    float fade = 1.0 - s * s * (3.0 - 2.0 * s);
    g = g * fade - h * (6.0 * s * (1.0 - s) / 820.0) * 2.0 * q;
    return vec3(h * fade, g.x * cs + g.y * sn, -g.x * sn + g.y * cs) * uDeepPressure.x;
  }
  vec2 deepSeaShape(vec2 world, float blur) {
    vec2 d = world - uDeepShadow.xy;
    float cs = cos(uDeepShadow.z), sn = sin(uDeepShadow.z);
    vec2 q = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    q.x += sin(q.y * .13 + uDeepShadowShape.y) * .22;
    float edge = max(.75 + uDeepPressure.y * 1.6, blur * .6);
    // Tapered mantle and two broad fins. No eyes or surface body details.
    float mantle = (length(vec2(q.x * (1.0 + uDeepShadowShape.w * .16) / 2.6, (q.y - 3.7) / 7.8)) - 1.0) * 2.6;
    float fins = (length(vec2(q.x / 5.2, (q.y - 7.4) / 2.1)) - 1.0) * 2.1;
    float body = 1.0 - smoothstep(-edge, edge, min(mantle, fins));
    float arms = 0.0;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= uDeepShadowShape.z) break;
      float f = (float(i) + .5) / uDeepShadowShape.z;
      float side = f * 2.0 - 1.0;
      float reach = 15.0 + 5.0 * (1.0 - abs(side));
      float u = clamp((-q.y - 1.0) / reach, 0.0, 1.0);
      float sweep = sin(u * 4.3 - uDeepShadowShape.y + f * 3.4);
      float centre = side * (1.2 + u * 4.6 * (1.0 - uDeepShadowShape.w * .32)) + sweep * u * (1.0 + u);
      float width = mix(.62, .11, u);
      float arm = 1.0 - smoothstep(width, width + edge, abs(q.x - centre));
      float gate = smoothstep(-reach - 3.0, -reach - 1.0, q.y) * (1.0 - smoothstep(-2.0, 0.0, q.y));
      arms = max(arms, arm * gate);
    }
    // Two longer feeding tentacles trail loosely behind the arm crown.
    float u = clamp((-q.y - 1.0) / 29.0, 0.0, 1.0);
    for (int i = 0; i < 2; i++) {
      float side = float(i) * 2.0 - 1.0;
      float centre = side * (1.5 + 3.2 * u) + sin(u * 6.0 - uDeepShadowShape.y * .8 + side) * u * 2.0;
      float club = smoothstep(.75, .9, u) * (1.0 - smoothstep(.94, 1.0, u));
      float width = .17 + club * .42;
      float tentacle = 1.0 - smoothstep(width, width + edge, abs(q.x - centre));
      tentacle *= smoothstep(-31.0, -28.5, q.y) * (1.0 - smoothstep(-2.0, 0.0, q.y));
      arms = max(arms, tentacle * .83);
    }
    float shape = max(body, arms * .86);
    // A faint elongated pressure trail, entirely beneath the surface sheen.
    float wake = exp(-q.x * q.x / 28.0) * smoothstep(-44.0, -32.0, q.y) * (1.0 - smoothstep(-22.0, -13.0, q.y));
    return vec2(shape, wake);
  }
`;
