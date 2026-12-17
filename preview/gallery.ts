import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Monkeys } from '../src/entities/Monkeys';
import { WaterBirds } from '../src/entities/WaterBirds';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { WORLD, type PresetName } from '../src/config';
import { FoliageReactions } from '../src/render/FoliageReactions';
import { FX,contactTreeMaterial } from '../src/render/materials';
import { View } from '../src/render/View';
import { FrameMeter } from './FrameMeter';
import { wildlifeSubjects } from './wildlifeSubjects';
import './gallery.css';

const host=document.getElementById('stage')!;
host.innerHTML=`<canvas aria-label="Wildlife animation stage"></canvas><aside>
<h1>Wildlife gallery</h1><p>Actual game models and joint animation on an isolated stage.</p>
<label>Animal<select id="animal"><option value="monkey">Spider monkey</option><option value="shark">Hammerhead</option><option value="dolphin">Dolphin</option><option value="turtle">Sea turtle</option><option value="hen">Hen</option><option value="cockerel">Cockerel</option><option value="heron">Heron</option><option value="pelican">Pelican</option></select></label>
<label>Action<select id="action"></select></label><label>Graphics<select id="preset"><option>low</option><option>medium</option><option selected>high</option><option>ultra</option></select></label>
<label>Speed<select id="speed"><option value=".25">Quarter speed</option><option value=".5">Half speed</option><option value="1" selected>Real time</option></select></label>
<label>Light<select id="light"><option value="day">Midday</option><option value="sunset">Sunset</option></select></label>
<label>Ground<select id="ground"><option value="flat">Flat</option><option value="slope">Uneven slope</option></select></label>
<div class="buttons"><button id="pause">Pause</button><button id="step">Step</button><button id="replay">Replay</button></div>
<div class="buttons"><button data-camera="front">Front</button><button data-camera="side">Side</button><button data-camera="three">Three-quarter</button></div>
<label class="check"><input id="contacts" type="checkbox"> Show supports</label><div class="buttons"><button id="photo">Save image</button><button id="measure">Measure 10 s</button></div>
<output id="metrics">Ready to measure</output><button id="export">Save measurements</button>
<p class="note">Frame measurements describe this browser and stage. Thermal behaviour and battery use require a physical iPhone.</p>
<a href="./?benchmark=1">Open full island benchmark</a></aside>`;
const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
const scene=new THREE.Scene();scene.background=new THREE.Color(0x91bac1);
scene.fog=new THREE.Fog(0x91bac1,8,20);
const renderer=new THREE.WebGLRenderer({canvas:host.querySelector('canvas')!,antialias:true,preserveDrawingBuffer:true});
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
const camera=new THREE.PerspectiveCamera(34,1,.015,40);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.6;controls.maxDistance=6;controls.maxPolarAngle=Math.PI*.49;
const sun=new THREE.DirectionalLight(0xffe8bd,3);sun.position.set(2,5,3);scene.add(sun,new THREE.HemisphereLight(0xc7e5ed,0x948579,2.15));
const world=new World();generateIsland(world,WORLD.islandSeed);
const poseWildlife=wildlifeSubjects(scene,world);
const trees=Array.from({length:3},(_,id)=>({id,x:id*2,y:0,z:0,mid:4,top:6,r:3}));
const monkeys=new Monkeys(world,trees,()=>true),birds=new WaterBirds(world,[]);
const monkey=monkeys.list[0],companion=monkeys.list[1];monkeys.list=[monkey];
const heron=birds.list.find(b=>b.kind==='heron')!,pelican=birds.list.find(b=>b.kind==='pelican')!;
birds.hooks={seaLevel:.07} as NonNullable<typeof birds.hooks>;
const mr=monkeys as unknown as {time:number;render(dt:number):void;shadows:{mesh:THREE.Mesh}};
const monkeyShadow=mr.shadows.mesh;
const br=birds as unknown as {draw(dt:number):void};
scene.add(monkeys.group,birds.meshes.group);
let waterStage=false,groundSignature="";
const bed=(x:number,z:number)=>waterStage?-.04:select('ground').value==='slope'?.075*x+.025*Math.sin(z*4):0;
world.heightAt=bed;world.groundY=bed;
const groundGeo=new THREE.PlaneGeometry(8,8,32,32).rotateX(-Math.PI/2);
const ground=new THREE.Mesh(groundGeo,new THREE.MeshStandardMaterial({color:0x9b9b5b,roughness:1,flatShading:true}));scene.add(ground);
const pool=new THREE.Mesh(new THREE.PlaneGeometry(7,7).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0x168e9b,roughness:.3,transparent:true,opacity:.75}));pool.position.y=.07;scene.add(pool);
const branch=new THREE.Group();scene.add(branch);
const foliageReactions=new FoliageReactions();
monkeys.onContact=contact=>foliageReactions.pulse({...contact,radius:.45});
// A few procedural leaves demonstrate the same local branch-load shader used on fine trees.
const leaves=new THREE.IcosahedronGeometry(.10,0);
const count=leaves.getAttribute('position').count;
leaves.setAttribute('color',new THREE.Float32BufferAttribute(Array.from({length:count},()=>[.16,.34,.06]).flat(),3));
leaves.setAttribute('aVeg',new THREE.Float32BufferAttribute(Array.from({length:count},()=>[.7,1]).flat(),2));
const leafMesh=new THREE.InstancedMesh(leaves,contactTreeMaterial(false),6);
const leafMatrix=new THREE.Matrix4();
for(let i=0;i<6;i++)leafMesh.setMatrixAt(i,leafMatrix.makeTranslation(i%2===0?-.10:.10,1.10,Math.floor(i/2)*.26-.26));
leafMesh.instanceMatrix.needsUpdate=true;branch.add(leafMesh);
const wood=new THREE.MeshStandardMaterial({color:0x69432b,roughness:1});
for(const z of [-.45,.45]){const twig=new THREE.Mesh(new THREE.CylinderGeometry(.014,.023,.52,7),wood);twig.rotation.x=Math.PI/2;twig.position.set(0,1.02,z);branch.add(twig);}
const perch=new THREE.Mesh(new THREE.CylinderGeometry(.026,.036,1.08,9),wood);
perch.rotation.z=Math.PI/2;
perch.position.y=.172;
scene.add(perch);
const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.04,.06,1.6,8),wood);trunk.position.set(0,.8,.07);branch.add(trunk);
const supports=new THREE.Group();scene.add(supports);
const dotMaterial=new THREE.MeshBasicMaterial({color:0xf3c95b,depthTest:false});
const dots=Array.from({length:4},()=>{const d=new THREE.Mesh(new THREE.SphereGeometry(.007,7,5),dotMaterial);d.renderOrder=99;supports.add(d);return d;});
const mat=new THREE.Matrix4();
let clock=0,paused=false,last=performance.now(),preset:PresetName='high';
const meter=new FrameMeter();
const actions:Record<string,string[]>={shark:['swim','bank'],dolphin:['swim','leap'],turtle:['swim','crawl','rest'],hen:['idle','walk','peck'],cockerel:['idle','walk','peck'],monkey:['sit','swing','climb','hang','jump','run','eat','groom'],heron:['stand','walk','strike','preen','fly','land','company'],pelican:['stand','walk','preen','swim','fly','land','company']};
function reset(){clock=0;monkey.social=companion.social=undefined;companion.seen=false;companion.velocity.fill(0);monkey.brach=monkey.gait=0;monkey.last='';monkey.seen=false;monkey.velocity.fill(0);monkey.px=monkey.x;monkey.py=monkey.y;monkey.pz=monkey.z;for(const b of [heron,pelican]){b.posed=false;b.feetOk=false;b.fold=1;b.amp=b.flap=0;b.legPh=0;b.phase=b.id*.2;}meter.running=false;}
function changeAnimal(){select('action').replaceChildren(...actions[select('animal').value].map(a=>new Option(a==='company'?'Neighbour landing':a==='groom'?'Pair grooming':a[0].toUpperCase()+a.slice(1),a)));reset();frameCamera('three');}
function perching(){return select('animal').value==='monkey'&&['sit','eat','groom'].includes(select('action').value);}
function frameCamera(view:string) {
  const kind=select('animal').value, action=select('action').value;
  const swimmer=kind==='shark'||kind==='dolphin';
  const high=kind==='monkey'&&['swing','climb','hang','jump'].includes(action);
  const targets: Record<string,number> = {hen:.13,cockerel:.19,turtle:action==='swim' ? .2 : .07};
  const framing: Record<string,number> = {hen:.49,cockerel:.74,turtle:.61};
  const y=swimmer ? .43 : high ? .92 : perching() ? .29 : targets[kind] ?? .2;
  const scale=swimmer ? 1.36 : perching() ? .64 : framing[kind] ?? 1;
  const distance=scale/Math.min(1,camera.aspect);
  controls.target.set(0,y,0);
  camera.position.set((view==='side' ? 1.2 : view==='front' ? 0 : .97)*distance,
    y+(kind==='turtle' ? .69 : .35)*distance,view==='side' ? 0 : 1.1*distance);
  controls.update();
}
function setGround(){const p=groundGeo.getAttribute('position') as THREE.BufferAttribute;for(let i=0;i<p.count;i++)p.setY(i,bed(p.getX(i),p.getZ(i))-.005);p.needsUpdate=true;groundGeo.computeVertexNormals();}
function poseActors(dt:number){
 const kind=select('animal').value,action=select('action').value,t=clock;
 monkeys.group.visible=kind==='monkey';birds.meshes.group.visible=kind==='heron'||kind==='pelican';
 waterStage=kind==='pelican'&&action==='swim';pool.visible=waterStage;ground.visible=!waterStage&&kind!=='shark'&&kind!=='dolphin'&&!(kind==='turtle'&&action==='swim');const signature=waterStage+select("ground").value;if(signature!==groundSignature){groundSignature=signature;setGround();}
 const perched=perching();
 branch.visible=kind==='monkey'&&['swing','climb','hang','jump'].includes(action);
 perch.visible=perched;
 if(perched) ground.visible=false;
 trunk.visible=action==='climb';
 if(poseWildlife(kind,action,t,dt)){supports.visible=false;return;}
 if(kind==='monkey'){
  monkey.x=0;monkey.z=0;monkey.y=0;monkey.heading=0;monkey.state=action==='swing'?'walk':action as typeof monkey.state;monkey.timer=1;monkey.phase=0;
  monkeys.list=action==='groom'?[monkey,companion]:[monkey];
  if(action==='groom'){
   monkey.x=-.12;monkey.state='sit';monkey.heading=Math.PI/2;
   companion.x=.12;companion.z=0;companion.y=bed(.12,0);companion.state='sit';companion.heading=-Math.PI/2;companion.raid=null;
   if(!monkey.social)monkeys.groomPair(monkey,companion);
  }
  if(action==='swing'){monkey.y=1.05;monkey.z=Math.sin(t*.65)*.27;monkey.heading=Math.cos(t*.65)>0?0:Math.PI;}
  else if(action==='climb'){monkey.z=-.01;monkey.y=.5+(.5-.5*Math.cos(t*.8))*.6;monkey.from.set(0,.5,0);monkey.to.set(0,1.1,0);}
  else if(action==='hang'){monkey.y=1.05;monkey.hangVar=0;}
  else if(action==='jump'){
   const u=t%3.5;monkey.z=-.45;monkey.y=1.05;monkey.from.set(0,1.05,-.45);monkey.to.set(0,1.05,.45);
   if(u<.5){monkey.state='crouch';monkey.t=u/.5;}
   else if(u<1.4){monkey.state='jump';monkey.t=(u-.5)/.9;monkey.z=-.45+monkey.t*.9;monkey.y+=Math.sin(monkey.t*Math.PI)*.43;}
   else {monkey.z=.45;monkey.state=u<1.75?'land':'sit';monkey.timer=Math.max(0,1.75-u);}
  }else if(action==='run'){monkey.z=Math.sin(t*.8)*.3;monkey.heading=Math.cos(t*.8)>0?0:Math.PI;}
  if(perched)monkey.y=companion.y=.2;
  if(!branch.visible && !perched)monkey.y=bed(monkey.x,monkey.z);
  mr.time=t;mr.render(dt);monkeyShadow.visible=!perched;
  const parts=(monkeys as any).parts;
  for(let i=0;i<4;i++){const mesh=i<2?parts.hand.mesh:parts.foot.mesh;mesh.getMatrixAt(i%2,mat);dots[i].position.setFromMatrixPosition(mat);}
 }else{
  const b=kind==='heron'?heron:pelican;birds.list=[b];b.x=0;b.z=0;b.y=bed(0,0);b.phase+=dt;b.heading=0;b.timer=1;b.next='rest';
  b.state=action as typeof b.state;
  if(action==='walk'){b.z=Math.sin(t*.65)*.2;b.y=bed(0,b.z);b.heading=Math.cos(t*.65)>0?0:Math.PI;b.legPh+=dt*(kind==='heron'?.7:1.4);}
  if(action==='fly'){b.y=.4;b.heading=Math.sin(t*.55)*.65;}
  if(action==='land'){const u=t%3;b.y=Math.max(0,.5-u*.23);b.timer=3-u;}
  if(action==='strike'){const u=t%3;b.state=u<1.3?'watch':u<1.55?'strike':u<1.9?'recover':'stand';}
  if(action==='swim'){b.y=.07;}
  if(action==='company') {
   const peer=kind==='heron'?pelican:heron;birds.list=[b,peer];b.x=-.22;b.y=bed(b.x,0);b.state='stand';
   const u=t%6;peer.x=.28;peer.z=.03;peer.heading=-.5;peer.y=bed(peer.x,peer.z)+Math.max(0,.55-u*.24);peer.state=u<2.3?'land':'stand';peer.phase+=dt;
  }
  br.draw(dt);
  for(let i=0;i<4;i++){const f=b.feet[i%2];dots[i].position.set(f.x,f.y+f.lift+.004,f.z);}
 }
 foliageReactions.update(dt,{x:0,z:0},preset);
 supports.visible=(document.getElementById('contacts') as HTMLInputElement).checked;
}
select('animal').onchange=changeAnimal;
select('action').onchange=()=>{reset();frameCamera('three');};
select('ground').onchange=reset;
select('preset').onchange=()=>{preset=select('preset').value as PresetName;renderer.setPixelRatio(Math.min(devicePixelRatio,{low:1,medium:1.35,high:1.75,ultra:2}[preset]));resize();reset();};
select('light').onchange=()=>{const warm=select('light').value==='sunset';sun.color.set(warm?0xffa56a:0xffe8bd);sun.position.set(-3,warm?1:5,3);scene.background=new THREE.Color(warm?0xbc91a3:0x91bac1);};
document.getElementById('pause')!.onclick=()=>{paused=!paused;document.getElementById('pause')!.textContent=paused?'Play':'Pause';};
document.getElementById('step')!.onclick=()=>{paused=true;document.getElementById('pause')!.textContent='Play';clock+=1/60;poseActors(1/60);};
document.getElementById('replay')!.onclick=reset;
document.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach(b=>b.onclick=()=>frameCamera(b.dataset.camera!));
document.getElementById('measure')!.onclick=()=>meter.startRun(select('animal').value+' '+select('action').value,preset);
document.getElementById('export')!.onclick=()=>meter.download();
document.getElementById('photo')!.onclick=()=>{renderer.render(scene,camera);const a=document.createElement('a');a.download='aztlan-'+select('animal').value+'-'+select('action').value+'.png';a.href=renderer.domElement.toDataURL('image/png');a.click();};
function resize(){const mobile=innerWidth<=700,w=mobile?innerWidth:innerWidth-292,h=mobile?innerHeight*.63:innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
const subject=new URLSearchParams(location.search).get('animal');
if(subject && Object.hasOwn(actions,subject)) select('animal').value=subject;
addEventListener('resize',resize);resize();select('preset').onchange!(new Event('change'));changeAnimal();
function frame(now:number){const dt=Math.min(.05,(now-last)/1000);last=now;const step=paused?0:dt*Number(select('speed').value);clock+=step;FX.uTime.value=clock;FX.uWind.value=.25;controls.update();View.update(camera);FX.uSunView.value.copy(sun.position).normalize().transformDirection(camera.matrixWorldInverse);poseActors(step);renderer.render(scene,camera);meter.tick(now,renderer);document.getElementById('metrics')!.textContent=meter.text();requestAnimationFrame(frame);}
requestAnimationFrame(frame);
