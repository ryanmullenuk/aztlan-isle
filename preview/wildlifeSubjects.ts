import * as THREE from 'three';
import { Animals } from '../src/entities/Animals';
import { dolphinGeometry, dolphinMaterial } from '../src/entities/Marine';
import { SeaTurtles } from '../src/entities/SeaTurtles';
import { hammerheadGeometry, sharkMaterial } from '../src/entities/Sharks';
import type { World } from '../src/world/World';

function swimmer(geometry: THREE.BufferGeometry, material: THREE.Material, name: string) {
  const stroke = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  geometry.setAttribute(name, stroke);
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.frustumCulled = false;
  return { mesh, stroke };
}

/** Pose the game's instanced parts on an isolated stage, without advancing island simulation. */
export function wildlifeSubjects(scene: THREE.Scene, world: World) {
  const shark = swimmer(hammerheadGeometry(), sharkMaterial(), 'iSwim');
  const dolphin = swimmer(dolphinGeometry(), dolphinMaterial(), 'iBend');
  const turtles = new SeaTurtles(world, .07), turtle = turtles.list[0];
  const flock = new Animals(world);
  const hens = flock.list.filter(a => a.bodyKey === 'chicken_hen');
  const hen = hens.find(a => a.color.r > .5 && a.color.r < .8) ?? hens[0];
  const cock = flock.list.find(a => a.bodyKey === 'chicken_rooster')!;
  flock.ambient.length = 0;
  turtles.list = [turtle];
  const birds = flock as unknown as { time: number; draw(dt:number):void };
  const reptiles = turtles as unknown as { time: number; draw(dt:number):void };
  scene.add(shark.mesh, dolphin.mesh, turtles.meshes.group, flock.group);

  return function pose(kind:string, action:string, t:number, dt:number) {
    shark.mesh.visible = kind === 'shark';
    dolphin.mesh.visible = kind === 'dolphin';
    turtles.meshes.group.visible = kind === 'turtle';
    flock.group.visible = kind === 'hen' || kind === 'cockerel';
    if (shark.mesh.visible || dolphin.mesh.visible) {
      const fish = shark.mesh.visible ? shark : dolphin;
      const bank = action === 'bank' ? Math.sin(t * 1.6) : 0;
      const arch = action === 'leap' ? Math.max(0, Math.sin(t*2)) : 0;
      fish.mesh.position.y = .43 + .2 * arch;
      fish.mesh.rotation.set(-arch*Math.cos(t*2), .24*bank, -.34*bank);
      if (fish === shark) fish.stroke.setXYZ(0, t*4+.43*Math.sin(t*1.68), .068, -.09*bank);
      else fish.stroke.setXYZ(0, t*9.2, .08*(1-.78*arch), arch*.065);
      fish.stroke.needsUpdate = true;
    } else if (turtles.meshes.group.visible) {
      const swim = action === 'swim';
      Object.assign(turtle, {x:0, y:swim ? .2 : world.groundY(0,0), z:0, state:action, wet:+swim,
        scale:1, stroke:t*.48, pitch:0, heading:0, prevH:0, turnRate:0});
      reptiles.time = t;
      reptiles.draw(dt);
    } else if (flock.group.visible) {
      const bird = kind === 'hen' ? hen : cock;
      const z = action === 'walk' ? .12*Math.sin(t*2) : 0;
      Object.assign(bird, {x:0, y:world.groundY(0,z), z, state:action === 'peck' ? 'feed' : action,
        heading:action === 'walk' && Math.cos(t*2)<0 ? Math.PI : 0, feed:'peck'});
      flock.list = [bird];
      birds.time = t;
      birds.draw(dt);
    } else return false;
    return true;
  };
}
