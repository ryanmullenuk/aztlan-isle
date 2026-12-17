import * as THREE from 'three';
import { RNG } from '../world/rng';

let texture: THREE.DataTexture | undefined;

/** A single seamless light field for the sand, water surface and plunge pool.
 * Bake the distance to the nearest cell edge once instead of searching nine
 * neighbours per fragment. Mipmaps soften glints on distant or grazing water. */
export function causticTexture(): THREE.DataTexture {
  if (texture) return texture;
  const size = 256, cells = 9;
  const rng = new RNG(9401);
  const offsets = Array.from({length: cells*cells}, () => [rng.range(.17,.83), rng.range(.17,.83)]);
  const data = new Uint8Array(size*size);
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    // Periodic refraction in the baked tile bends each facet differently.
    const u = (i+.5)/size, v = (j+.5)/size, turn = Math.PI*2;
    const x = u*cells + .09*Math.sin(turn*(4*u+7*v)) + .05*Math.cos(turn*(12*v-3*u));
    const y = v*cells + .11*Math.sin(turn*(6*u-3*v)) + .04*Math.sin(turn*(11*u+7*v));
    let first = 10, second = 10, third = 10;
    for (let b=Math.floor(y)-1; b<=Math.floor(y)+1; b++) {
      for (let a=Math.floor(x)-1; a<=Math.floor(x)+1; a++) {
        const off = offsets[(b+cells)%cells*cells + (a+cells)%cells];
        const dx = x-a-off[0], dy = y-b-off[1], d = dx*dx+dy*dy;
        if (d < first) { third=second; second=first; first=d; }
        else if (d < second) { third=second; second=d; }
        else if (d < third) third=d;
      }
    }
    const gap = Math.sqrt(second)-Math.sqrt(first);
    const knot = 1-THREE.MathUtils.smoothstep(third-first,0,.19);
    const light = .72 + .28*Math.cos(turn*(3*u+4*v) + Math.sin(turn*5*v));
    const ribbon = light * (.69*Math.exp(-gap*32) + .16*Math.exp(-gap*6));
    data[j*size+i] = Math.round(255*Math.min(1,ribbon*(1+knot*.8)));
  }
  texture = new THREE.DataTexture(data,size,size,THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const CAUSTIC_GLSL = /* glsl */ `
  uniform sampler2D uLightNet;
  float caustic(vec2 p, float t) {
    // Cross currents bend the lines without sliding the whole pattern over the sand.
    vec2 q = p + .18 * sin(p.yx * 1.7 + vec2(.67,-.54)*t);
    q += .064 * sin(q.yx * 4.4 - vec2(.83,.72)*t);
    return texture2D(uLightNet, q * .19).r;
  }
`;
