import type { World } from '../world/World';

export interface Footprint { x: number; z: number; r: number; top?: number }
type Index = Map<number, Set<Footprint>>;
const scenery = new WeakMap<World, Index>();
const previous = new WeakMap<object, Footprint[]>();

/** Per-owner replacement keeps harvested rocks and re-fitted coral out of the index.
 * Separate from World.blocked so reef scenery never affects construction or navigation for villagers. */
export function replaceObstacles(w: World, owner: object, pieces: Footprint[]): void {
  let index = scenery.get(w);
  if (!index) scenery.set(w, index = new Map());
  function apply(p: Footprint, add: boolean) {
    const [x0,z0] = w.cellOf(p.x-p.r,p.z-p.r), [x1,z1] = w.cellOf(p.x+p.r,p.z+p.r);
    for (let z=z0; z<=z1; z++) for (let x=x0; x<=x1; x++) {
      if (!w.inBounds(x,z)) continue;
      const i = w.idx(x,z);
      let bucket = index!.get(i);
      if (add) {
        if (!bucket) index!.set(i,bucket=new Set());
        bucket.add(p);
      } else if (bucket?.delete(p) && !bucket.size) index!.delete(i);
    }
  }
  for (const p of previous.get(owner) ?? []) apply(p,false);
  for (const p of pieces) apply(p,true);
  previous.set(owner,pieces);
}

/** Swept body corridor. A creature caught by a terrain edit can move out, never further in. */
export function clearWaterMove(w: World, x: number, z: number, nx: number, nz: number, radius: number, bottom = -Infinity): boolean {
  const index = scenery.get(w);
  const [x0,z0] = w.cellOf(Math.min(x,nx)-radius, Math.min(z,nz)-radius);
  const [x1,z1] = w.cellOf(Math.max(x,nx)+radius, Math.max(z,nz)+radius);
  const dx=nx-x, dz=nz-z, len2=dx*dx+dz*dz;
  for (let cz=z0; cz<=z1; cz++) for (let cx=x0; cx<=x1; cx++) {
    if (!w.inBounds(cx,cz)) continue;
    const i=w.idx(cx,cz);
    if (w.blocked(i)) {
      // Segment vs cell expanded by the body width, including diagonal corner crossings.
      const u=x-(cx-(w.half??0)+.5), v=z-(cz-(w.half??0)+.5), r=.5+radius;
      if (Math.abs(u)<r && Math.abs(v)<r) {
        if (u*dx+v*dz<0 || !len2) return false;
      } else {
        const a=dx>0?-r:r, b=dz>0?-r:r;
        if (Math.max(0,dx?(a-u)/dx:-Infinity,dz?(b-v)/dz:-Infinity) <=
            Math.min(1,dx?(-a-u)/dx:Infinity,dz?(-b-v)/dz:Infinity)) return false;
      }
    }
    const bucket=index?.get(i);
    if (!bucket) continue;
    for (const p of bucket) {
      if (p.top !== undefined && bottom>p.top) continue;
      const u=p.x-x,v=p.z-z,r=p.r+radius, dot=u*dx+v*dz;
      if (len2 && dot<=0) continue;
      const t=len2?Math.min(1,dot/len2):0;
      if ((u-t*dx)**2+(v-t*dz)**2 < r*r) return false;
    }
  }
  return true;
}

const sides = new WeakMap<object,number>();
const bends = [.38,.76,1.15,1.55,1.95];
/** Prefer a clear run ahead. Keep the same shoulder against a rock until clear,
 * falling back to shorter steps in a narrow passage. */
export function detour(o: {x:number;z:number}, heading: number, step: number, look: number,
  clear: (x:number,z:number)=>boolean): number | undefined {
  const reach=Math.max(step,look);
  const free=(h:number,d:number)=>clear(o.x+Math.sin(h)*d,o.z+Math.cos(h)*d);
  if (free(heading,reach) && (step===reach || free(heading,step))) {
    sides.delete(o);
    return heading;
  }
  const preferred = sides.get(o);
  const side = preferred ?? 1;
  for (const d of [reach,step]) {
    // On first contact choose the smaller turn. Once committed, follow that
    // side until the straight path opens or the chosen side is blocked.
    for (let i=0; i<bends.length*2; i++) {
      const sign = preferred ? (i<bends.length ? side : -side) : (i%2 ? -1 : 1);
      const bend = preferred ? bends[i%bends.length] : bends[i>>1];
      const h = heading+sign*bend;
      if (free(h,d) && (d===step || free(h,step))) {
        sides.set(o,sign);
        return h;
      }
    }
  }
  // Reverse only when neither side has a way through.
  for (const bend of [2.45,-2.45,Math.PI]) {
    const h=heading+side*bend;
    if (free(h,step)) return h;
  }
  return undefined;
}
