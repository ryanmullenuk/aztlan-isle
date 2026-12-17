import * as THREE from 'three';
import { FX } from '../render/materials';
import { View } from '../render/View';

/**
 * Keep one instance batch per moving part. Append a second index range that
 * collapses sub-pixel details onto nearby vertices, retaining the original
 * positions, colours and joint matrices. No extra meshes or per-frame uploads.
 */
export class WildlifeDetail {
  private ranges: {geo: THREE.BufferGeometry; full: number; reduced: number}[] = [];
  private distant = false;

  add(geo: THREE.BufferGeometry, spacing: number): void {
    const p = geo.getAttribute('position'), mat = geo.getAttribute('aMat');
    const indices = geo.index ? Array.from(geo.index.array) : Array.from({length:p.count},(_,i)=>i);
    const full = indices.length;
    const cells = new Map<number, number>();
    const remap = new Uint32Array(p.count);
    // These parts are under half a unit across. Leave more resolution in
    // height to retain both faces of the thin flippers and the toes.
    for (let i=0; i<p.count; i++) {
      const x = Math.round(p.getX(i)/spacing), y = Math.round(2*p.getY(i)/spacing);
      const z = Math.round(p.getZ(i)/spacing);
      const key = ((x*512+y)*512+z)*4 + (mat?.getX(i) ?? 0);
      const first = cells.get(key);
      if (first === undefined) cells.set(key,i);
      remap[i] = first ?? i;
    }
    for (let i=0; i<full; i+=3) {
      const a=remap[indices[i]], b=remap[indices[i+1]], c=remap[indices[i+2]];
      if (a!==b && b!==c && a!==c) indices.push(a,b,c);
    }
    const reduced = indices.length-full;
    if (!reduced || reduced >= full*.9) return;
    geo.setIndex(indices);
    geo.setDrawRange(0,full);
    this.ranges.push({geo,full,reduced});
  }

  /** Switch only when every visible animal in the batch is distant. The
   * overlap between thresholds prevents oscillation during a camera pan. */
  update(nearestSquared:number): void {
    const threshold = 18 + FX.uSurfaceDetail.value*13 + (this.distant ? 0 : 4);
    const distant = View.ready && nearestSquared > threshold*threshold;
    if (distant===this.distant) return;
    this.distant=distant;
    for (const {geo,full,reduced} of this.ranges) {
      geo.setDrawRange(distant ? full : 0, distant ? reduced : full);
    }
  }
}
