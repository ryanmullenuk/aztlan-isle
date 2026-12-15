import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {FoliageReactions} from '../src/render/FoliageReactions';

const uniforms=()=>({uCanopyCount:{value:0},uCanopyContacts:{value:Array.from({length:6},()=>new THREE.Vector4())},uCanopyOffsets:{value:Array.from({length:6},()=>new THREE.Vector3())}});
test('local foliage reactions expire, respect motion settings and stay within each preset budget',()=>{
  const u=uniforms(),fx=new FoliageReactions(u);
  for(let i=0;i<20;i++)fx.pulse({owner:i,x:i%3,y:3,z:0,strength:1});
  for(const [preset,budget] of [['low',2],['medium',4],['high',6],['ultra',6]] as const){
    fx.update(0,{x:0,z:0},preset);
    assert.equal(u.uCanopyCount.value,budget);
    assert.ok(u.uCanopyOffsets.value.every(v=>v.length()<.06));
  }
  fx.update(0,{x:100,z:100},'high');assert.equal(u.uCanopyCount.value,0);
  fx.update(0,{x:0,z:0},'high',false);assert.equal(u.uCanopyCount.value,0);
  fx.update(2,{x:0,z:0},'high');assert.equal(u.uCanopyCount.value,0);
});
