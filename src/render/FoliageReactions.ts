import * as THREE from 'three';
import type { PresetName } from '../config';

const CAP=6;
export const FOLIAGE_FX={
  uCanopyCount:{value:0},
  uCanopyContacts:{value:Array.from({length:CAP},()=>new THREE.Vector4())},
  uCanopyOffsets:{value:Array.from({length:CAP},()=>new THREE.Vector3())},
};
export interface FoliageContact {owner:number;x:number;y:number;z:number;strength:number;radius?:number}

/** Local, short-lived branch loads. Drawing only, with no simulation RNG or saved state. */
export class FoliageReactions {
  private clock=0;
  private slots=Array.from({length:CAP},()=>({owner:-1,x:0,y:0,z:0,strength:0,radius:0,start:-10}));
  constructor(readonly uniforms=FOLIAGE_FX) {}
  pulse(c:FoliageContact):void {
    let slot=this.slots.find(s=>s.owner===c.owner);
    if(!slot)slot=this.slots.reduce((old,s)=>s.start<old.start?s:old);
    Object.assign(slot,c,{strength:THREE.MathUtils.clamp(c.strength,0,1),radius:c.radius??2.4,start:this.clock});
  }
  update(dt:number,focus:{x:number;z:number},preset:PresetName,enabled=true):void {
    this.clock+=Math.max(0,dt);
    const budget={low:2,medium:4,high:6,ultra:6}[preset];
    let n=0;
    for(const s of this.slots){
      const age=this.clock-s.start;
      if(!enabled || age>1.8 || (s.x-focus.x)**2+(s.z-focus.z)**2>28**2 || n===budget)continue;
      const decay=Math.exp(-age*3.2)*s.strength;
      this.uniforms.uCanopyContacts.value[n].set(s.x,s.y,s.z,s.radius);
      this.uniforms.uCanopyOffsets.value[n].set(Math.sin(age*13+s.owner)*.035*decay,-Math.cos(age*10)*.018*decay,Math.sin(age*11+s.owner*.7)*.028*decay);
      n++;
    }
    this.uniforms.uCanopyCount.value=n;
  }
}
