import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { animalForm } from '../src/entities/animalForm';
import { pigBodyHalves, goatBodyHalves, tapirBodyHalves, chickenBody, chickenFoldedWings, chickenNeck, chickenHead, pigHead, goatHead, tapirHead } from '../src/entities/animalModels';
import { dogBodyParts, jaguarBodyHalves, dogHead, jaguarHead } from '../src/entities/quadRig';
import { pelicanBody, pelicanHead, pelicanJaw } from '../src/entities/waterBirdModels';
import { WaterBirds, WaterBirdHooks } from '../src/entities/WaterBirds';
import { World } from '../src/world/World';
import { SpatialHash } from '../src/world/SpatialHash';
import { SEA_SURFACE } from '../src/water/Water';

test('continuous animal forms have outward faces, closed ends and flat normals', () => {
  const g=animalForm([[-1,0,0.6,0.8,0.5],[0,0,1,1,1],[1,0,0.5,0.6,0.4]]);
  const p=g.getAttribute('position'),n=g.getAttribute('normal');
  let volume=0;
  for(let i=0;i<p.count;i+=3) {
    const a=new THREE.Vector3().fromBufferAttribute(p,i), b=new THREE.Vector3().fromBufferAttribute(p,i+1), c=new THREE.Vector3().fromBufferAttribute(p,i+2);
    volume+=a.dot(b.clone().cross(c))/6;
    const normal=new THREE.Vector3().fromBufferAttribute(n,i);
    assert.ok(normal.dot(a.clone().add(b).add(c))>0,'inward face');
    for(let k=1;k<3;k++) assert.ok(normal.distanceTo(new THREE.Vector3().fromBufferAttribute(n,i+k))<1e-6);
  }
  assert.ok(volume>1);
  g.dispose();
});

test('redesigned rig parts retain finite geometry, coat attributes and practical polygon budgets', () => {
  const parts=[...pigBodyHalves(false,.17),...pigBodyHalves(true,.17),...goatBodyHalves(true,.26),...tapirBodyHalves(.36),
    ...Object.values(dogBodyParts()),...jaguarBodyHalves(),chickenBody('hen'),chickenBody('rooster'),chickenFoldedWings(false),chickenFoldedWings(true),chickenNeck(),chickenHead(true),
    pigHead(),goatHead(false),tapirHead(),dogHead(),jaguarHead(),pelicanBody(),pelicanHead(),pelicanJaw()];
  for(const g of parts) {
    g.computeBoundingBox();
    assert.ok(!g.boundingBox!.isEmpty());
    const count=g.getAttribute('position').count;
    assert.ok(count>0 && count<40000,`unexpected geometry size ${count}`);
    for(const name of ['position','normal','color','aMat']) {
      const a=g.getAttribute(name); assert.equal(a.count,count);
      for(const v of a.array) assert.ok(Number.isFinite(v),`${name} has invalid data`);
    }
    g.dispose();
  }
});

/** Share of triangles whose corners carry different normals (interpolated, rather than flat, shading). */
function curvedShare(g: THREE.BufferGeometry): number {
  const n = g.getAttribute('normal'), p = g.getAttribute('position');
  const tri = g.index ? g.index.count / 3 : p.count / 3;
  const at = (t: number, k: number) => g.index ? g.index.getX(t * 3 + k) : t * 3 + k;
  let curved = 0;
  for (let t = 0; t < tri; t++) {
    const a = new THREE.Vector3().fromBufferAttribute(n, at(t, 0)), b = new THREE.Vector3().fromBufferAttribute(n, at(t, 1));
    if (a.angleTo(b) > 1e-3) curved++;
  }
  return curved / tri;
}

test('tapirs are soft-shaded; pigs and goats are soft low-poly with flat facets, as in the reference art', () => {
  for (const g of [tapirHead(), tapirBodyHalves(.36)[0]]) assert.ok(curvedShare(g) > 0.5, 'tapirs carry interpolated normals');
  for (const g of [pigHead(), goatHead(true), goatHead(false), pigBodyHalves(true, .2)[0], goatBodyHalves(true, .26)[0]]) {
    assert.ok(curvedShare(g) < 0.01, 'pig and goat parts are drawn as flat facets');
  }
});

test('the folded chicken wings lie along the flanks, from the shoulder back toward the tail', () => {
  const g = chickenFoldedWings(false);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  assert.ok(b.max.x > 0.05 && b.min.x < -0.05, 'one wing on each side');
  assert.ok(b.max.z > 0.04 && b.min.z < -0.04, 'running from the shoulder toward the tail');
});

function birds() {
  const w=new World(); w.layer.fill(-3); w.smooth.fill(-3);
  const birds=new WaterBirds(w,[{x:0,z:0}]);
  let flaps=0;
  birds.hooks={people:new SpatialHash(4),dogs:()=>[],schools:()=>[],fishNear:()=>null,takeFish:()=>false,
    scatterDeep(){},reefNear:()=>null,reefSchools:()=>[],reefFish:()=>[],takeReef(){},scatterReef(){},canoes:()=>[],
    buildings:()=>[],splash(){},sfx(){flaps++;},seaLevel:SEA_SURFACE} as WaterBirdHooks;
  const b=birds.list.find(b=>b.kind==='pelican')!;
  assert.ok(b);
  birds.list=[b]; Object.assign(b,{x:0,z:0,y:0,state:'rest',timer:20,react:0,hunger:1});
  return {birds,b,flaps:()=>flaps};
}

test('pointer makes a resting pelican take off away and does not restart its flight', () => {
  const {birds:group,b,flaps}=birds();
  group.update(1/30,12,null); assert.equal(b.state,'rest');
  b.react=0;
  const pointer={x:1,z:0};
  group.update(1/30,12,pointer);
  assert.equal(b.state,'takeoff'); assert.ok(b.tx<0,'destination is away from pointer');
  for(let i=0;i<60;i++) group.update(1/30,12,pointer);
  assert.equal(flaps(),1,'takeoff is not continually restarted');
  assert.equal(b.state,'fly'); assert.ok(b.y>1);
});

test('pelican escapes even when no quiet landing spot is available', () => {
  const {birds:group,b}=birds();
  (group as any).restSpots=[]; (group as any).seaSpots=[];
  group.update(1/30,12,{x:1,z:0});
  assert.equal(b.state,'takeoff'); assert.ok(b.tx< -10);
});

test('a pelican displaces water once on sea contact and never on a dry perch', () => {
  const { birds: group, b } = birds();
  const contacts: boolean[] = [];
  group.hooks!.waterContact = (_x, _z, diving) => contacts.push(diving);
  for (const water of [true, false]) {
    Object.assign(b, { state: 'land', next: water ? 'swim' : 'rest', timer: 0.01,
      spot: { x: 0, z: 0, water, feed: false }, react: 3 });
    group.update(1 / 30, 12, null);
    group.update(1 / 30, 12, null);
  }
  assert.deepEqual(contacts, [false]);
});
