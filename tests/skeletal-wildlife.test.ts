import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { springPose, angleDelta, eyeOpen } from '../src/entities/SkeletalMotion';
import { Monkeys } from '../src/entities/Monkeys';
import { WaterBirds } from '../src/entities/WaterBirds';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { WORLD } from '../src/config';
import { View } from '../src/render/View';

test('joint damping gives the same response at 30 and 60 Hz and crosses the angle wrap without a spin',()=>{
  const run=(hz:number)=>{
    const p=new Float32Array([0,0,0,3.12]),v=new Float32Array(4);
    const goal=new Float32Array([1,.5,-.4,-3.12]),rates=new Float32Array(4).fill(16);
    for(let i=0;i<hz;i++) springPose(p,v,goal,rates,1/hz);
    assert.ok(Math.abs(p[3]-3.12)<.05);
    const before=p.slice();
    springPose(p,v,goal,rates,0);
    assert.deepEqual(p,before);
    return p;
  };
  const a=run(30),b=run(60);
  a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<.00002));
});

function monkeys(): Monkeys {
  const w=new World();
  const trees=Array.from({length:3},(_,id)=>({id,x:id*2,y:0,z:0,mid:4,top:6,r:3}));
  return new Monkeys(w,trees,()=>true);
}

test('monkey support transfers have continuous torso and limb targets throughout the swing cycle',()=>{
  const group=monkeys() as any,m=group.list[0];
  assert.ok(m);
  m.state='walk';
  const a=new Float32Array(34),b=new Float32Array(34);
  for(const phase of [0,.25,.5,.58,.75,1]){
    m.brach=(phase-.00001+1)%1;
    group.target(m,1,a);
    m.brach=(phase+.00001)%1;
    group.target(m,1,b);
    a.forEach((v:number,i:number)=>{
      const d=i<3?Math.abs(v-b[i]):Math.abs(angleDelta(v,b[i]));
      assert.ok(d<.025,'joint '+i+' jumps at phase '+phase+': '+d);
    });
  }
});

test('monkey articulated spine and hands remain connected through repeated changes in activity',()=>{
  const group=monkeys() as any,m=group.list[0];
  group.list=[m];
  View.ready=false;
  m.last='';
  m.px=m.x; m.py=m.y; m.pz=m.z;
  const end=new THREE.Vector3(),origin=new THREE.Vector3();
  const a=new THREE.Matrix4(),b=new THREE.Matrix4();
  for(let frame=0;frame<600;frame++){
    const states=['sit','walk','climb','hang','jump','land','run','eat'];
    m.state=states[Math.floor(frame/75)];
    m.x+=m.state==='walk'?.002:0;
    m.t=(frame%75)/75;
    m.timer=.35*(1-m.t);
    group.time=frame/60;
    group.render(1/60);
    for(const part of group.partList){
      for(let i=0;i<part.n*16;i++) assert.ok(Number.isFinite(part.mesh.instanceMatrix.array[i]));
    }
    for(let side=0;side<2;side++){
      group.parts.uarm.mesh.getMatrixAt(side,a);
      group.parts.farm.mesh.getMatrixAt(side,b);
      end.set(0,-.088,0).applyMatrix4(a);
      origin.setFromMatrixPosition(b);
      assert.ok(end.distanceTo(origin)<.000001,'elbow separates from shoulder chain');
    }
  }
  assert.ok(group.parts.abdomen.mesh.geometry.getAttribute('position').count>0);
  const count=group.partList.reduce((sum:number,part:any)=>sum+(part.mesh.geometry.index?part.mesh.geometry.index.count:part.mesh.geometry.getAttribute('position').count)/3*part.n,0);
  console.log('Close monkey rendered triangles',count);
  assert.ok(count<20000,'small wildlife has excessive tessellation');
  assert.ok(eyeOpen(.1,0)<.1 && eyeOpen(1,0)>.99);
});

test('pelicans and herons bank into turns, settle their wings and necks, and remain finite',()=>{
  const w=new World(); generateIsland(w,WORLD.islandSeed);
  const birds=new WaterBirds(w,[]) as any;
  birds.hooks={seaLevel:.07};
  View.ready=false;
  assert.ok(birds.list.some((b:any)=>b.kind==='heron'));
  assert.ok(birds.list.some((b:any)=>b.kind==='pelican'));
  for(const b of birds.list){ b.state='fly'; b.y=8; b.heading=0; }
  birds.draw(0);
  for(let frame=0;frame<90;frame++){
    for(const b of birds.list){b.heading+=.9/60;b.phase+=1/60;}
    birds.draw(1/60);
  }
  for(const b of birds.list)assert.ok(b.bank<-.15&&b.bank>-.46);
  for(let frame=0;frame<120;frame++)birds.draw(1/60);
  for(const b of birds.list){
    assert.ok(Math.abs(b.bank)<.001);
    b.state='preen';
    const neck=b.n2;
    birds.draw(1/60);
    assert.ok(Math.abs(b.n2-neck)<.15,'neck snaps into preening pose');
  }
  for(const mesh of birds.meshes.group.children){
    if(!(mesh instanceof THREE.InstancedMesh))continue;
    for(let i=0;i<mesh.count*16;i++)assert.ok(Number.isFinite(mesh.instanceMatrix.array[i]));
  }
});

test('a supporting monkey hand stays on the branch while the torso swings past it',()=>{
  const group=monkeys() as any,m=group.list[0];
  group.list=[m]; m.state='walk'; m.heading=m.dyaw=0;
  View.ready=false;
  const matrix=new THREE.Matrix4(),first=new THREE.Vector3(),now=new THREE.Vector3();
  for(let i=0;i<=30;i++){
    const phase=.1+i*.01;
    m.brach=phase;
    m.x=0; m.y=3; m.z=phase*(.28/.58)*m.scale;
    m.px=m.x;m.py=m.y;m.pz=m.z;m.last='';
    group.render(0);
    group.parts.hand.mesh.getMatrixAt(0,matrix);
    now.setFromMatrixPosition(matrix);
    if(!i)first.copy(now);
    assert.ok(Math.abs(now.z-first.z)<.012,'gripping wrist slides along the branch');
  }
});

test('camera culling preserves the way a monkey grips the branch when hanging',()=>{
  const group=monkeys() as any,m=group.list[0];
  group.list=[m];
  m.state=m.last='hang';m.hangVar=1;m.seen=true;
  const sees=View.sees;
  try {
    View.sees=()=>false;
    group.render(1/60);
    assert.equal(m.last,'hang');
    View.sees=()=>true;
    group.time=45;
    group.render(1/60);
    assert.equal(m.hangVar,1);
    assert.equal(m.seen,true);
    assert.ok(Array.from(m.pose as Float32Array).every(Number.isFinite));
  } finally { View.sees=sees; }
});

test('a loaded pelican foot stays fixed while its body passes over it, and rests on uneven ground',()=>{
  const w=new World();generateIsland(w,WORLD.islandSeed);
  w.heightAt=(x,z)=>.08*x+.03*z;
  const birds=new WaterBirds(w,[]) as any;
  birds.hooks={seaLevel:-10};
  const b=birds.list.find((b:any)=>b.kind==='pelican');birds.list=[b];
  b.x=b.z=0;b.y=0;b.scale=1;b.heading=0;b.state='walk';b.feetOk=false;
  View.ready=false;
  let held:THREE.Vector3|undefined;
  for(let i=0;i<=20;i++){
    b.legPh=.55+i*.015;b.z=i*.001;b.y=w.heightAt(0,b.z);b.phase+=1/60;
    birds.draw(1/60);
    const f=b.feet[0],point=new THREE.Vector3(f.x,f.y,f.z);
    assert.equal(f.p,-1);
    if(!held)held=point;
    assert.ok(point.distanceTo(held)<1e-8,'loaded foot slides');
  }
  b.state='stand';
  for(let i=0;i<120;i++)birds.draw(1/60);
  for(const f of b.feet){
    assert.equal(f.lift,0);
    assert.ok(Math.abs(f.y-w.heightAt(f.x,f.z))<1e-7);
  }
  for(const mesh of birds.meshes.group.children){
    if(!(mesh instanceof THREE.InstancedMesh))continue;
    for(let i=0;i<mesh.count*16;i++)assert.ok(Number.isFinite(mesh.instanceMatrix.array[i]));
  }
});

test('ground-running monkey poses respond to a slope without moving the simulation position',()=>{
  const group=monkeys() as any,m=group.list[0];
  m.state='run';m.x=m.y=m.z=0;m.heading=0;m.gait=.1;
  const level=new Float32Array(34),uphill=new Float32Array(34);
  group.world.groundY=()=>0;group.target(m,1,level);
  group.world.groundY=(_x:number,z:number)=>z*.16;group.target(m,1,uphill);
  assert.ok(uphill[3]<level[3]-.1,'body does not pitch into the slope');
  assert.ok(Math.abs(uphill[12]-level[12])>.01,'arm support ignores ground slope');
  assert.deepEqual([m.x,m.y,m.z],[0,0,0]);
  assert.ok(Array.from(uphill).every(Number.isFinite));
});

test('paired grooming stops on interruption without changing routes, timers or behaviour RNG',()=>{
  const group=monkeys() as any,a=group.list[0],b=group.list[1];
  group.list=[a,b];a.state=b.state='sit';a.raid=b.raid=null;a.chasedBy=b.chasedBy=null;
  a.x=a.y=a.z=0;b.x=.24;b.y=b.z=0;a.heading=Math.PI/2;b.heading=-Math.PI/2;
  const before=JSON.stringify([a.timer,b.timer,a.from,b.from,a.to,b.to,group.rng]);
  group.groomPair(a,b);
  const idle=new Float32Array(34),groom=new Float32Array(34);
  group.socialTime=2;group.target(a,2,groom);
  assert.ok(a.social && b.social);
  const saved=a.social;a.social=undefined;group.target(a,2,idle);a.social=saved;
  assert.ok(Math.abs(groom[12]-idle[12])>.1,'grooming does not reach towards the partner');
  assert.equal(JSON.stringify([a.timer,b.timer,a.from,b.from,a.to,b.to,group.rng]),before);
  b.state='walk';group.target(a,2,groom);assert.equal(a.social,undefined);
});
