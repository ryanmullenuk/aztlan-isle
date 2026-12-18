import { TRADE_WIND } from './wind';
import * as THREE from 'three';
import { Simplex2, smoothstep } from '../world/noise';
import { RNG } from '../world/rng';

/**
 * Clouds drifting high over the island, seen only when zoomed out: a mix of thick, nearly opaque
 * cumulus and thin, see-through wisps passing between the camera and the ground. Each cloud is a
 * small cluster of billboards, so it keeps its puffy volume from any angle. They wrap around the
 * map as they drift, fade away as the camera zooms in (and when one comes too close to the lens),
 * and dim at night.
 */

export const DRIFT_CLOUDS = {
  count: 16,
  /** Altitude band (world units) — well below the zoomed-out camera, well above the peaks. */
  height: [34, 72] as [number, number],
  /** Half-size of the square area they drift across (wrapping round). */
  span: 175,
  /** Drift speed range, units per second. */
  speed: [1.1, 2.4] as [number, number],
  /** Camera distance where the clouds start to appear and where they are fully in. */
  fadeIn: [95, 165] as [number, number],
  /** Share of thick (nearly opaque) clouds; the rest are thin wisps. */
  thick: 0.45,
};

/** A ragged silhouette and cool shaded underside, baked once per sprite texture. */
function puffTexture(seed: number, wispy: boolean): THREE.Texture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const image = g.createImageData(s, s);
  const noise = new Simplex2(new RNG(seed));
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const u = x / s - 0.5, v = y / s - 0.5;
      const n = noise.fbm(u * 4, v * (wispy ? 10 : 5), 4);
      const radius = Math.hypot(u, v * (wispy ? 1.9 : 1.16));
      const density = (0.46 - radius) * 3 + n * 0.76;
      const sun = smoothstep(-0.45, 0.45, n * 0.65 - v + u * 0.24);
      const i = (y * s + x) * 4;
      image.data[i] = 167 + 88 * sun;
      image.data[i + 1] = 188 + 64 * sun;
      image.data[i + 2] = 215 + 29 * sun;
      image.data[i + 3] = (wispy ? 130 : 224) * smoothstep(0.05, 1.1, density)
        * (1 - smoothstep(0.38, 0.5, radius));
    }
  }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Part {
  sprite: THREE.Sprite;
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
}

interface Cloud {
  x: number;
  z: number;
  y: number;
  speed: number;
  /** Peak opacity: thick cumulus near 0.9, wisps well below half. */
  alpha: number;
  phase: number;
  parts: Part[];
}

export class DriftClouds {
  readonly group = new THREE.Group();
  private clouds: Cloud[] = [];
  // One single-channel, 4 KiB mask shared by the entire ocean.
  private shade = new Uint8Array(64 * 64);
  readonly shadowMap = new THREE.DataTexture(this.shade, 64, 64, THREE.RedFormat);
  private nextShadow = 0;

  private paintShade(): void {
    this.shade.fill(0);
    const scale = 64 / (2 * DRIFT_CLOUDS.span);
    for (const c of this.clouds) {
      const edge = Math.max(Math.abs(c.x), Math.abs(c.z)) / DRIFT_CLOUDS.span;
      const weight = c.alpha * (1 - THREE.MathUtils.smoothstep(edge, .76, .96));
      for (const p of c.parts) {
        const x = 31.5 + (c.x + p.ox) * scale, z = 31.5 + (c.z + p.oz) * scale;
        const r = p.sx * scale * .56;
        for (let j = Math.max(1, Math.ceil(z-r)); j <= Math.min(62, z+r); j++) {
          for (let i = Math.max(1, Math.ceil(x-r)); i <= Math.min(62, x+r); i++) {
            const d = ((i-x)**2 + (j-z)**2 * 1.7) / (r*r);
            const k = j * 64 + i;
            this.shade[k] = Math.max(this.shade[k], weight * 255 * (1 - THREE.MathUtils.smoothstep(d, 0, 1)));
          }
        }
      }
    }
    this.shadowMap.needsUpdate = true;
  }
  private time = 0;
  /** Drift direction (unit XZ), a gentle trade wind. */
  private dir = TRADE_WIND;

  constructor(seed: number) {
    this.shadowMap.magFilter = this.shadowMap.minFilter = THREE.LinearFilter;
    const rng = new RNG(seed * 41 + 13);
    const C = DRIFT_CLOUDS;
    const thickTex = [puffTexture(11, false), puffTexture(12, false), puffTexture(13, false)];
    const wispTex = [puffTexture(21, true), puffTexture(22, true)];
    for (let k = 0; k < C.count; k++) {
      const thick = rng.chance(C.thick);
      const size = thick ? rng.range(26, 44) : rng.range(28, 48);
      const cloud: Cloud = {
        x: rng.range(-C.span, C.span),
        z: rng.range(-C.span, C.span),
        y: rng.range(C.height[0], C.height[1]),
        speed: rng.range(C.speed[0], C.speed[1]),
        alpha: thick ? rng.range(0.9, 1) : rng.range(0.3, 0.5),
        phase: rng.range(0, 10),
        parts: [],
      };
      const n = thick ? rng.int(5, 7) : rng.int(3, 5);
      for (let j = 0; j < n; j++) {
        const tex = thick ? thickTex[(k + j) % 3] : wispTex[(k + j) % 2];
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 });
        const sprite = new THREE.Sprite(mat);
        // Drawn after the water and the peak puffs, from the top down.
        sprite.renderOrder = 20;
        this.group.add(sprite);
        const a = (j / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
        const rr = j === 0 ? 0 : size * rng.range(0.22, 0.42);
        const ps = j === 0 ? 1 : rng.range(0.55, 0.85);
        cloud.parts.push({
          sprite,
          ox: Math.cos(a) * rr * 1.3,
          oy: rng.range(-1.5, 2.5) * (thick ? 1 : 0.4),
          oz: Math.sin(a) * rr,
          sx: size * ps * (thick ? 1.1 : 1.5),
          sy: size * ps * (thick ? 0.95 : 0.85),
        });
      }
      this.clouds.push(cloud);
    }
  }

  /**
   * @param day 0 at night … 1 in daylight
   * @param camDist camera zoom distance
   * @param camPos camera position (clouds fade when they come too close to the lens)
   * @param wind wind strength multiplier
   */
  update(dt: number, day: number, camDist: number, camPos: THREE.Vector3, wind = 1): void {
    const C = DRIFT_CLOUDS;
    // Keep the overview readable instead of laying a white veil over the island.
    const zoom = THREE.MathUtils.smoothstep(camDist, C.fadeIn[0], C.fadeIn[1])
      * (1 - 0.94 * THREE.MathUtils.smoothstep(camDist, 48, 135));
    this.group.visible = zoom > 0.001;
    // The clouds keep casting shadows when their sprites are above the camera.
    this.time += dt;
    const light = 0.3 + 0.7 * day;
    const w = 2 * C.span;
    for (const c of this.clouds) {
      const v = c.speed * (0.6 + 0.4 * wind) * dt;
      c.x += this.dir.x * v;
      c.z += this.dir.y * v;
      // Wrap round, fading at the edge of the band so none pops in or out.
      if (c.x > C.span) c.x -= w;
      if (c.z > C.span) c.z -= w;
      if (!this.group.visible) continue;
      const edge = Math.max(Math.abs(c.x), Math.abs(c.z)) / C.span;
      const edgeFade = 1 - THREE.MathUtils.smoothstep(edge, 0.82, 1);
      const breathe = Math.sin(this.time * 0.12 + c.phase);
      for (const p of c.parts) {
        const px = c.x + p.ox, py = c.y + p.oy + breathe * 0.6, pz = c.z + p.oz;
        p.sprite.position.set(px, py, pz);
        p.sprite.scale.set(p.sx * (1 + breathe * 0.04), p.sy * (1 + breathe * 0.05), 1);
        // Thin out when the camera is inside or right next to it.
        const d = Math.hypot(px - camPos.x, py - camPos.y, pz - camPos.z);
        const lens = THREE.MathUtils.smoothstep(d, p.sx * 0.6, p.sx * 1.6);
        const m = p.sprite.material as THREE.SpriteMaterial;
        // Clouds below the camera can overlap in several layers over the settlement.
        // Thin those layers as the camera climbs, retaining clouds at the horizon.
        const overhead = THREE.MathUtils.smoothstep(camPos.y - py, 0, p.sy * 1.5);
        m.opacity = c.alpha * zoom * edgeFade * lens * (1 - .68 * overhead);
        m.color.setRGB(light, light, light * (1.02 + (1 - day) * 0.08));
      }
    }
    if (this.time >= this.nextShadow) {
      this.nextShadow = this.time + .16;
      this.paintShade();
    }
  }
}
