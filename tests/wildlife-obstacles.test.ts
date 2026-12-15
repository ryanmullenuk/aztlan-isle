import { WORLD } from '../src/config';
import { generateIsland } from '../src/world/generator';
import { Vegetation } from '../src/vegetation/Vegetation';
import { Coral } from '../src/entities/Coral';
import { Seabed } from '../src/entities/Seabed';
import { ReefFish } from '../src/entities/ReefFish';
import { TubeCoral } from '../src/entities/TubeCoral';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/World';
import { steer } from '../src/entities/steer';
import { clearWaterMove, detour, replaceObstacles } from '../src/entities/WaterObstacles';
import { HabitatInstances } from '../src/entities/Habitat';
import { Animals } from '../src/entities/Animals';

test('solid coral follows the fitted mesh, density and seabed without blocking villagers',()=>{
  const w=new World();
  w.heightAt=()=>-1.5;
  w.isSea=()=>true;
  const habitat=new HabitatInstances(w);
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.4,1,.4).translate(0,.5,0),new THREE.MeshBasicMaterial(),1);
  habitat.add(mesh,[new THREE.Matrix4().makeTranslation(.5,0,.5)],1,.2,{solid:true,ranks:[.5]});
  const pass=(y:number)=>clearWaterMove(w,-1,.5,2,.5,.1,y);
  assert.equal(pass(-.8),false);
  assert.equal(pass(-.4),true);
  assert.equal(w.blocked(w.cellIndexAt(.5,.5)),false);
  habitat.setDensity(.4);
  assert.equal(pass(-.8),true);
  habitat.setDensity(1);
  assert.equal(pass(-.8),false);
  w.heightAt=()=>1;
  habitat.refresh();
  assert.equal(pass(-.8),true);
});

test('a swimmer fits a narrow gap only with sufficient body clearance, including fast steps',()=>{
  const w=new World(),owner={};
  replaceObstacles(w,owner,[{x:0,z:.55,r:.4},{x:0,z:-.55,r:.4}]);
  assert.ok(clearWaterMove(w,-4,0,4,0,.1));
  assert.ok(!clearWaterMove(w,-4,0,4,0,.2));
  assert.ok(clearWaterMove(w,.1,.55,1,.55,.1));
  assert.ok(!clearWaterMove(w,.1,.55,-1,.55,.1));
  replaceObstacles(w,owner,[]);
  assert.ok(clearWaterMove(w,-4,0,4,0,.2));
});

for (const kind of ['jaguar','tapir','fish']) test(kind+' passes a rock cluster without clipping or stalling',()=>{
  const w=new World();
  w.layer.fill(1);
  w.heightAt=()=>1;
  const rocks=[{x:0,z:0,r:.8},{x:.65,z:-.75,r:.55}];
  replaceObstacles(w,rocks,rocks);
  const a={x:-3,z:0,y:1,heading:Math.PI/2,speed:1,sp:'tapir',scale:1,tx:3,tz:0,pen:-1};
  const animals=new Animals(w) as any;
  const radius=kind==='fish'?.12:kind==='tapir'?.36:.26;
  const dt=1/30;
  let reversals=0,sign=0;
  for(let frame=0;frame<360 && a.x<2.8;frame++){
    const x=a.x,z=a.z;
    if(kind==='jaguar') steer(w,a,3,0,1,dt,true);
    else if(kind==='tapir') animals.moveToward(a,1,dt);
    else {
      const h=detour(a,Math.atan2(3-x,-z),dt,.4,(px,pz)=>clearWaterMove(w,x,z,px,pz,radius));
      assert.ok(h!==undefined);
      a.x+=Math.sin(h)*dt; a.z+=Math.cos(h)*dt;
    }
    for(const p of rocks) assert.ok(Math.hypot(a.x-p.x,a.z-p.z)>=radius+p.r-1e-6);
    if(Math.abs(a.z-z)>.005) {
      if(sign && sign!==Math.sign(a.z-z)) reversals++;
      sign=Math.sign(a.z-z);
    }
  }
  assert.ok(a.x>=2.8,'stuck at '+a.x+','+a.z);
  assert.ok(reversals<6,'repeated side changes: '+reversals);
});

test('reef fish clear late tube coral and keep moving across a generated reef',()=>{
  const w=new World();
  generateIsland(w,WORLD.islandSeed);
  const veg=new Vegetation(w,'low');
  const rocks=veg.plants.filter(p=>p.kind==='searock'||p.kind==='reef');
  const coral=new Coral(w,rocks);
  new Seabed(w);
  const reef=new ReefFish(w,coral.patches);
  new TubeCoral(w,rocks.map(p=>({...p,r:.7*p.scale})));
  reef.refreshTerrain(0,0,w.N-1,w.N-1);
  assert.ok(reef.fish.length>0);
  const positions=reef.fish.map(({x,z})=>({x,z}));
  const check=()=> {
    for(const f of reef.fish) assert.ok(clearWaterMove(w,f.x,f.z,f.x,f.z,.12));
  };
  check();
  for(let frame=1;frame<=600;frame++){
    reef.update(1/30,null,[]);
    check(); if(frame%30) continue;
    reef.fish.forEach((f,i)=>{
      const p=positions[i];
      assert.ok(Math.hypot(f.x-p.x,f.z-p.z)>.001,'stationary fish '+i+' at frame '+frame);
      p.x=f.x;
      p.z=f.z;
    });
  }
});
