import * as THREE from 'three';
import type { PresetName } from '../config';
import { GeoBuilder, M, P } from '../render/GeoBuilder';
import { stylisedMaterial } from '../render/materials';
import { RNG } from '../world/rng';
import type { World } from '../world/World';
import { SEA_SURFACE, type Water } from './Water';

function fragment(wood: boolean) {
  const b = new GeoBuilder();
  if (wood) {
    b.add(P.cyl(.034,.066,.83,6), {color:0x986441}, M.t(0,0,0,0,0,1.52));
    b.add(P.cyl(.013,.033,.32,5), {color:0xb78c5a}, M.t(.04,.027,.11,1.33,0,-.68));
    b.add(P.cyl(.044,.044,.015,6), {color:0xe1bf86}, M.t(.417,-.02,0,0,0,1.52));
  } else {
    for (let i=0; i<7; i++) {
      const a = 2.4*i, r = .11 + .024*(i%3);
      b.add(P.sphere(1,0), {color:[0x687a30,0x968334,0x58662b][i%3]},
        M.t(Math.sin(a)*r,.008*i-.015,Math.cos(a)*r, .12, a, .2, .068,.027,r*1.32));
    }
  }
  const mesh = new THREE.InstancedMesh(b.build(), stylisedMaterial(), 44);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false; // compacted by distance each frame
  return mesh;
}

const counts = { low: 20, medium: 36, high: 64, ultra: 88 };

/** Loose flotsam in small tidal eddies. Never writes to resource or boat maps. */
export class Flotsam {
  readonly group = new THREE.Group();
  private batches = [fragment(true), fragment(false)];
  private sites: {x:number; z:number; phase:number; size:number}[] = [];
  private pose = new THREE.Object3D();

  constructor(private world: World) {
    this.group.name = 'coastalFlotsam';
    this.group.add(...this.batches);
    const rng = new RNG(world.seed ^ 0x536561);
    for (let k=0; k<3000 && this.sites.length<counts.ultra; k++) {
      const x = rng.range(-world.half,world.half), z = rng.range(-world.half,world.half);
      const y = world.heightAt(x,z);
      if (y > -.55 || y < -2.8 || !world.isSeaAt(x,z)) continue;
      if (this.sites.some(s => (s.x-x)**2+(s.z-z)**2 < 5)) continue;
      this.sites.push({x,z,phase:rng.range(0,6.28),size:rng.range(.65,1.18)});
    }
  }

  update(time:number, eye:THREE.Vector3, water:Water, preset:PresetName):void {
    const range = preset === 'low' ? 32 : preset === 'medium' ? 46 : 70;
    for (const mesh of this.batches) mesh.count = 0;
    const w = this.world, pose = this.pose;
    for (let i=0; i<Math.min(counts[preset],this.sites.length); i++) {
      const s = this.sites[i], d2 = (s.x-eye.x)**2 + (s.z-eye.z)**2 + eye.y**2;
      if (d2 >= range*range) continue;
      const a = s.phase + time*.17;
      const x = s.x + .68*Math.cos(a), z = s.z + .45*Math.sin(a*1.3);
      const cell = w.cellIndexAt(x,z);
      if (cell < 0 || !w.isSea(cell) || w.blocked(cell) || w.occ[cell] || w.bridge[cell]) continue;
      const k = THREE.MathUtils.smoothstep(-w.heightAt(x,z),.2,.55);
      if (!k) continue;
      const wave = water.waveHeight(x,z,time);
      pose.position.set(x,SEA_SURFACE + .008 + .036*Math.tanh(wave*5),z);
      pose.rotation.set(.09*Math.sin(time*1.5+a),s.phase+.55*Math.sin(a),.13*Math.cos(time+a),'YXZ');
      pose.scale.setScalar(s.size*k*(1-THREE.MathUtils.smoothstep(d2,.64*range*range,range*range)));
      pose.updateMatrix();
      const mesh = this.batches[i%2];
      mesh.setMatrixAt(mesh.count++,pose.matrix);
    }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
