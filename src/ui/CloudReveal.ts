import { Simplex2, smoothstep } from '../world/noise';
import { RNG } from '../world/rng';

const PART_MS = 2800;
const HOLD_MS = 280;

/** Bake each bank once. Sample its slope towards the upper right for sunlit
 * ridges and blue-grey hollows, without a blur or per-frame canvas work. */
function bank(side: number, layer: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 144, h = canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const pixels = ctx.createImageData(w, h);
  const noise = new Simplex2(new RNG(3721 + layer * 31 + side));
  const field = new Float32Array(w * h);
  const scale = 4.3 - layer * 0.85;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      field[y * w + x] = noise.fbm(x / w * scale, y / h * scale * 1.6, 4);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, u = x / w, v = y / h;
      const n = field[i];
      const above = field[Math.max(0, y - 4) * w + Math.min(w - 1, x + 3)];
      const light = smoothstep(-0.55, 0.65, n * 0.55 + (n - above) * 1.2 + 0.42 - v * 0.62);
      // Feather the inner edge into wisps. The outer edges stay offscreen.
      const depth = (side < 0 ? 1 - u : u) + n * 0.32;
      pixels.data[4 * i] = 164 + 9 * layer + 81 * light;
      pixels.data[4 * i + 1] = 188 + 5 * layer + 60 * light;
      pixels.data[4 * i + 2] = 212 + 27 * light;
      pixels.data[4 * i + 3] = 238 * smoothstep(0.04, 0.52, depth) * smoothstep(0, 0.12, side < 0 ? 1 - u : u);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export function cloudReveal(): void {
  const root = document.createElement('div');
  root.className = 'cloud-reveal';
  root.setAttribute('aria-hidden', 'true');
  const veil = document.createElement('div');
  veil.className = 'cloud-veil';
  root.append(veil);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layers = [];
  if (!reduced) {
    for (let layer = 0; layer < 3; layer++) {
      for (const side of [-1, 1]) {
        const el = bank(side, layer);
        el.style.left = side < 0 ? '-9%' : '27%';
        root.append(el);
        layers.push({ el, side, layer });
      }
    }
  }
  document.body.append(root);
  const done = () => root.remove();
  const fade = veil.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: reduced ? 600 : 1050, delay: HOLD_MS, fill: 'forwards',
  });
  const finished = [fade.finished];
  for (const { el, side, layer } of layers) {
    // Foreground streams past first, leaving a slower distant haze.
    const dx = side * (56 + 17 * layer), dy = (layer - 1) * 9 + side * 3;
    const sweep = el.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 0.96 },
      { opacity: 0.84, offset: 0.36 },
      { transform: `translate(${dx}vw, ${dy}vh) scale(${1.08 + layer * 0.13})`, opacity: 0 },
    ], {
      duration: PART_MS - layer * 320, delay: HOLD_MS + (2 - layer) * 80,
      easing: 'cubic-bezier(.42,0,.28,1)', fill: 'both',
    });
    finished.push(sweep.finished);
  }
  const fallback = window.setTimeout(done, PART_MS + HOLD_MS + 1500);
  void Promise.allSettled(finished).then(() => { window.clearTimeout(fallback); done(); });
}
