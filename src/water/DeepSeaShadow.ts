import { Vector4 } from 'three';
import type { World } from '../world/World';
import { RNG } from '../world/rng';

/** A distant suggestion beneath the sea, rendered in the water colour itself. */
export class DeepSeaShadow {
  readonly pose = { value: new Vector4(0, 0, 0, 0) };
  readonly shape = { value: new Vector4(1, 0, 8, 0) };
  enabled = true;
  private time = 0;
  private readonly angle: number;
  private readonly radius: number;
  private readonly cycle: number;
  private readonly direction: number;

  constructor(world: World) {
    const rng = new RNG(world.seed * 79 + 113);
    // Keep the entire silhouette outside all land and islets, even with a
    // curling tentacle. The shader also clips it out of newly sculpted shoals.
    let coast = 0;
    for (let z = 0; z < world.N; z++) for (let x = 0; x < world.N; x++) {
      if (world.layer[world.idx(x, z)] < 1) continue;
      coast = Math.max(coast, Math.hypot(world.centerX(x), world.centerZ(z)));
    }
    this.radius = Math.max(world.half * 1.08, coast + 36);
    this.angle = Math.atan2(world.meadow.z, world.meadow.x) + rng.range(-.3, .3);
    this.cycle = rng.range(115, 145);
    this.direction = rng.chance(.5) ? -1 : 1;
    this.update(0);
  }

  setPreset(preset: string): void {
    // The long feeding tentacles stay on every preset. Fewer short arms on phones.
    this.shape.value.z = preset === 'low' ? 4 : preset === 'medium' ? 6 : 8;
  }

  update(dt: number): void {
    if (this.enabled) this.time += Math.max(0, dt);
    const t = this.time;
    const a = this.angle + this.direction * t * 1.25 / this.radius;
    const r = this.radius + 3 * Math.sin(t * .013);
    const dr = .039 * Math.cos(t * .013);
    const da = this.direction * 1.25 / this.radius;
    const dx = dr * Math.cos(a) - r * Math.sin(a) * da;
    const dz = dr * Math.sin(a) + r * Math.cos(a) * da;
    const cycle = t % this.cycle;
    const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
    // The first pass appears after 14 seconds. It sinks away for over a minute
    // between glimpses. Long fades prevent a creature suddenly popping into view.
    const glimpse = ease((cycle - 14) / 9) * (1 - ease((cycle - 42) / 13));
    this.pose.value.set(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(dx, dz), this.enabled ? glimpse : 0);
    this.shape.value.y = t * .62;
  }
}

/** Soft silhouettes with no separate transparent plane, depth fighting or surface ring. */
export const DEEP_SHADOW_GLSL = /* glsl */ `
  uniform vec4 uDeepShadow;
  uniform vec4 uDeepShadowShape;
  vec2 deepSeaShape(vec2 world, float blur) {
    vec2 d = world - uDeepShadow.xy;
    float cs = cos(uDeepShadow.z), sn = sin(uDeepShadow.z);
    vec2 q = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    q.x += sin(q.y * .13 + uDeepShadowShape.y) * .22;
    float edge = max(.75, blur * .6);
    // Tapered mantle and two broad fins. No eyes or surface body details.
    float mantle = (length(vec2(q.x / 2.6, (q.y - 3.7) / 7.8)) - 1.0) * 2.6;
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
      float centre = side * (1.2 + u * 4.6) + sweep * u * (1.0 + u);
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
