import * as THREE from 'three';

/** Three vertical strips for folded leaves, palm fingers and fern pinnules.
 * The blank fourth strip makes (0,0) opaque for bark in the same draw. */
let atlas: THREE.DataTexture | undefined;
export function leafMask(): THREE.DataTexture {
  if (atlas) return atlas;
  const size = 128, pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 32; x < size; x++) {
    const strip = x >> 5, t = (y + .5) / size;
    const u = ((x % 32) + .5) / 16 - 1;
    const edge = strip === 1 ? Math.min(t / .42, (1 - t) / .58)
      : strip === 2 ? Math.min(.68 + t, (1 - t) * 1.95) : 1 - t;
    const r = Math.abs(u) / Math.max(edge, .01);
    const phase = (t - Math.abs(u) * .15) * (strip === 2 ? 21 : 12) + (u > 0 ? .39 : 0);
    const slit = Math.pow(Math.max(0, Math.cos(phase * Math.PI * 2)), 6);
    const cut = strip === 2 ? .55 : strip === 3 ? .38 : .29;
    const k = (y * size + x) * 4;
    pixels[k + 3] = Math.abs(u) < .065 || r < .98 - cut * slit ? 255 : 0;
    const tone = Math.abs(u) < .065 ? 255 : 231 + 17 * slit - 20 * Math.min(1, r);
    pixels[k] = pixels[k + 1] = pixels[k + 2] = tone;
  }
  atlas = new THREE.DataTexture(pixels, size, size);
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}

/** Local blade position before the builder rotates it into the crown. */
export function bladeUV(g: THREE.BufferGeometry, strip: number, width: number, length: number): void {
  const p = g.getAttribute('position'), uv = [];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / width, t = p.getZ(i) / length;
    uv.push((strip + .5 + .49 * u) / 4, t);
  }
  g.setAttribute('leafUV', new THREE.Float32BufferAttribute(uv, 2));
}

export function maskedMaterial(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = base.clone();
  material.onBeforeCompile = base.onBeforeCompile;
  material.customProgramCacheKey = () => base.customProgramCacheKey() + '|cut-leaf';
  return material;
}

export function setLeafMask(material: THREE.MeshStandardMaterial, enabled: boolean): void {
  if (!!material.map === enabled) return;
  material.map = enabled ? leafMask() : null;
  material.alphaTest = enabled ? .39 : 0;
  material.needsUpdate = true;
}
