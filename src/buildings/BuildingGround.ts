import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {COLORS,isDecor} from '../config';
import {GeoBuilder,M,P,lumpy} from '../render/GeoBuilder';
import {RNG} from '../world/rng';
import type {World} from '../world/World';
import type {Building} from './Buildings';

/** Use the same worn cell that islanders leave at their destination.
 * Separate thresholds keep a slowly fading track from repeatedly toggling. */
export function busyEntrance(b: Building, w: World): boolean {
  const i = w.cellIndexAt(b.door.x, b.door.z);
  return i >= 0 && w.wear[i] >= (b.tracked ? .06 : .18);
}

/** Pure scenery: adds no occupancy, soil, navigation, harvestable plants or draw calls. */
export function withBuildingGround(model:THREE.BufferGeometry,b:Building,w:World):THREE.BufferGeometry {
  if(!w||typeof b.local!=='function')return model;
  if(['jetty','tradedock','chinampa','torch','campfire','bonfire','firepit','fishhut','ceremony'].includes(b.key)||isDecor(b.key))return model;
  b.tracked = busyEntrance(b, w);
  // Follow the low courses instead of the plot or roof overhang. Measure the
  // unsplit model once. Hut props and washing can extend well beyond its floor.
  const whole = model.userData.whole as THREE.BufferGeometry | undefined;
  const pos = (whole ?? model).getAttribute('position');
  const [plotW, plotD] = b.def.size;
  let hw = 0, hd = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0.17 || pos.getY(i) < -0.1) continue;
    hw = Math.max(hw, Math.abs(pos.getX(i)));
    hd = Math.max(hd, Math.abs(pos.getZ(i)));
  }
  hw = b.key === 'hut' ? 0.59 : Math.min(plotW / 2, hw || plotW / 2);
  hd = b.key === 'hut' ? 0.54 : Math.min(plotD / 2, hd || plotD / 2);
  const sw = 2 * hw, sd = 2 * hd;
  const rng=new RNG(w.seed+b.cx*7919+b.cz*104729+sw*97+sd*31),phase=rng.range(0,6.28);
  const valid=(x:number,z:number,pad=.18)=>{
    // Test the whole small clump, not just its anchor, so leaves never spill onto a path.
    for(const dx of [-pad,0,pad])for(const dz of [-pad,0,pad]){
      const [wx,wz]=b.local(x+dx,z+dz),i=w.cellIndexAt(wx,wz);
      if(i<0||!w.isLandCell(i)||w.path[i]||w.bridge[i]||Number.isFinite(w.riverY[i])||Number.isFinite(w.swampWaterY(wx,wz))||w.blockFixed[i]||(w.occ[i]&&w.occ[i]!==b.id+1)||Math.abs(w.groundY(wx,wz)-b.y)>=.45)return false;
    }return true;
  };
  const height=(x:number,z:number)=>{const [wx,wz]=b.local(x,z);return w.groundY(wx,wz)-b.y+.018;};
  const geometry = new GeoBuilder(), grass = new THREE.Color(COLORS.grassOlive);
  const soil = new THREE.Color(0x956942), dust = new THREE.Color(0xba905e);
  // Sample evenly along each wall. A worn, raised inner bank breaks into
  // patches of dry earth, then fades into the surrounding grass.
  const nx = Math.max(4, Math.ceil(sw / .32)), nz = Math.max(4, Math.ceil(sd / .32));
  const count = (nx + nz) * 2;
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const clear: boolean[] = [];
  for (let k = 0; k < count; k++) {
    const a = k / count * Math.PI * 2;
    const u = k % (nx + nz), sign = k < nx + nz ? 1 : -1;
    const dx = sign * (u < nx ? 2 * u / nx - 1 : 1);
    const dz = sign * (u < nx ? -1 : 2 * (u - nx) / nz - 1);
    const patch = Math.sin(3 * a + phase) * .5 + Math.cos(7 * a - phase) * .3 + rng.range(-.2, .2);
    const corner = Math.abs(dx * dz) ** 5;
    // Foot traffic wears a wider, flatter strip of pale earth at the front.
    const approach = dz === 1 ? 1 - THREE.MathUtils.smoothstep(Math.abs(dx * hw), .14, .72) : 0;
    const width = .4 + .23 * patch + (b.tracked ? .51 : .26) * approach;
    for (const band of [0, 1, 2]) {
      const margin = band === 0 ? -Math.min(.19, hw * .4, hd * .4) : width * (band === 1 ? .45 : 1);
      const round = 1 - .075 * corner;
      const x = dx * (hw + margin) * round, z = dz * (hd + margin) * round;
      const open = valid(x, z, .03);
      clear.push(open);
      positions.push(x, open ? height(x, z) + (band === 1 ? (.012 + .01 * patch) * (1 - approach) : 0) : 0, z);
      const c = band === 0 ? soil.clone().multiplyScalar(.64) :
        band === 1 ? soil.clone().lerp(dust, .5 + .4 * patch) : dust.clone().lerp(grass, .68 + .17 * patch);
      c.lerp(dust, approach * (band === 2 ? (b.tracked ? .82 : .42) : .68));
      colours.push(c.r, c.g, c.b);
    }
  }
  for (let k = 0; k < count; k++) {
    for (let band = 0; band < 2; band++) {
      const i = k * 3 + band, j = ((k + 1) % count) * 3 + band;
      if (clear[i] && clear[i+1] && clear[j] && clear[j+1]) indices.push(i,j,i+1, i+1,j,j+1);
    }
  }
  // Only emit referenced vertices, including on tightly built streets.
  const earthMesh = new THREE.BufferGeometry();
  const used = [...new Set(indices)], remap = new Map(used.map((v, i) => [v, i]));
  for (const [name, values] of [['position', positions], ['color', colours]] as const) {
    earthMesh.setAttribute(name, new THREE.Float32BufferAttribute(used.flatMap(i => values.slice(i*3, i*3+3)), 3));
  }
  earthMesh.setIndex(indices.map(i => remap.get(i)!));
  earthMesh.computeVertexNormals();
  earthMesh.setAttribute('aVeg', new THREE.Float32BufferAttribute(new Float32Array(used.length * 2), 2));
  earthMesh.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(used.length), 1));
  // Along the foot of the walls: trodden earth heaped against the base, pebbles and grass tufts, so
  // no building stands on a ruler-straight edge. The front approach is left clear for the door.
  const edge=(out:number):[number,number]|null=>{
    const per=2*(sw+sd),t=rng.range(0,per);
    let x:number,z:number;
    if(t<sw){x=t-hw;z=hd+out;}else if(t<sw+sd){x=hw+out;z=t-sw-hd;}else if(t<2*sw+sd){x=t-sw-sd-hw;z=-hd-out;}else{x=-hw-out;z=t-2*sw-sd-hd;}
    if(z>hd-.18&&Math.abs(x)<Math.min(.75,hw*.68))return null;
    return valid(x,z)?[x,z]:null;
  };
  const per=2*(sw+sd),earth=[0x7e6446,0x8f7250,0x9a7d58],stones=[0x8d8478,0xa59c8e,0x766c60,0xb5a890],blades=[COLORS.grassOlive,0x6f9440,0x88a64a];
  for(let k=0;k<Math.round(per*.85);k++){
    const at=edge(rng.range(-.04,.08));if(!at)continue;
    const [x,z]=at,r=rng.range(.09,.15);
    if(!valid(x,z,r*2))continue;
    geometry.add(lumpy(P.sphere(r,0),.22,k+1,.44),{color:earth[k%3]},M.t(x,height(x,z)-.01,z,0,rng.range(0,6.28),0,rng.range(1.18,1.6),1,1));
  }
  // Broken volcanic stone in pockets, with one bedded rock and smaller
  // fragments scattered downhill. Keep the doorway and path cells clear.
  for (let k = 0; k < Math.ceil(per * .78); k++) {
    const at = edge(rng.range(.02, .21));
    if (!at) continue;
    const [x, z] = at, size = rng.range(.095, .18), chips = rng.int(1, 3);
    for (let j = 0; j <= chips; j++) {
      const angle = rng.range(0, Math.PI * 2);
      const offset = j ? size * rng.range(1.1, 1.85) : 0;
      const px = x + Math.cos(angle) * offset, pz = z + Math.sin(angle) * offset;
      const r = j ? size * rng.range(.22, .52) : size;
      if (pz > hd - .18 && Math.abs(px) < Math.min(.65, hw * .6) + r) continue;
      if (!valid(px, pz, r * 1.5)) continue;
      const rock = lumpy(P.sphere(r, 0), .23, rng.int(1, 100000), rng.range(.48, .78));
      const colour = new THREE.Color(rng.pick(stones));
      geometry.add(rock, {facet:true, color:(_, n) => colour.clone().multiplyScalar(.76 + .35 * n.y)},
        M.t(px, height(px,pz) - .014, pz, 0, angle, 0, 1.16, 1, .86));
    }
  }
  for(let k=0;k<Math.round(per*1.3);k++){
    const at=edge(rng.range(-.02,.3));if(!at)continue;
    const [x,z]=at,y=height(x,z),n=rng.int(3,5);
    for(let j=0;j<n;j++)geometry.add(P.cone(.022,rng.range(.08,.2),3),{color:blades[(k+j)%3],leaf:1},M.t(x+rng.range(-.05,.05),y+.05,z+rng.range(-.05,.05),rng.range(-.25,.25),j*1.3,rng.range(-.25,.25)));
  }
  // Sparse edge clumps, leaving the front approach and adjacent paths open.
  for(let k=0;k<7;k++){
    const a=rng.range(.55,Math.PI*2-.55),ca=Math.cos(a),sa=Math.sin(a);
    const x=Math.sign(ca)*Math.pow(Math.abs(ca),.22)*(hw+rng.range(.08,.3)),z=Math.sign(sa)*Math.pow(Math.abs(sa),.22)*(hd+rng.range(.08,.3));
    if(!valid(x,z)||(z>hd-.4&&Math.abs(x)<.7))continue;
    const y=height(x,z);
    for(let j=0;j<3;j++)geometry.add(P.cone(.025,rng.range(.09,.17),3),{color:grass,leaf:1,sway:.15},M.t(x+(j-1)*.035,y+.05,z,0,j*2,0));
    if(k===2||k===5){
      geometry.add(P.sphere(.10,0),{color:0x627b3c,leaf:1,sway:.08},M.t(x,y+.08,z,0,a,0,1.2,.8,1));
      if(rng.chance(.5))geometry.add(P.sphere(.024,0),{color:rng.chance(.5)?0xd9b259:0xc78474},M.t(x+.045,y+.17,z));
    }
  }
  // Alternating toe and heel scuffs, confined to the close model.
  if (b.tracked) {
    for (let step = 0; step < 4; step++) {
      const side = step % 2 ? -1 : 1;
      const x = side * .087 + .04 * Math.sin(phase + step), z = hd + .11 + step * .19;
      if (!valid(x, z, .10)) continue;
      for (const heel of [false, true]) {
        const px = x + (heel ? 0 : .012 * side), pz = z + (heel ? .038 : -.024);
        geometry.add(P.sphere(heel ? .026 : .038, 0), { color: heel ? 0x88603f : 0x906747 },
          M.t(px, height(px,pz) + .009, pz, 0, -side * .18, 0, 1, .14, 1.34));
      }
    }
  }
  const apron=geometry.build();
  const merged=mergeGeometries([model,earthMesh,apron]);apron.dispose();
  // Retain just the low-cost dirt strip at distance. No extra draw calls.
  if (merged && whole && indices.length) {
    const distant = mergeGeometries([whole, earthMesh]);
    if (distant) {
      distant.userData = { ...whole.userData };
      merged.userData.whole = distant;
      whole.dispose();
    }
  }
  earthMesh.dispose();
  if(!merged)return model;
  // Decoration must not discard the monument’s staged construction metadata.
  merged.userData = { ...model.userData, ...merged.userData, hasApron: true };
  const phases = merged.userData.constructionPhases as number[] | undefined;
  if (phases) merged.userData.constructionPhases = [...phases.slice(0,-1), merged.index!.count];
  model.dispose();return merged;
}
