import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World} from '../src/world/World';
import {generateIsland, ISLAND_TYPES, LATEST_GEN, type IslandType} from '../src/world/generator';
import {growIslets} from '../src/world/islets';
import {shapeWaterfall} from '../src/world/waterfallSite';
import {cutRiver, riverCourse} from '../src/world/riverCourse';
import {Rainbow} from '../src/render/Rainbow';
import {bubbleRate} from '../src/economy/BeliefBubbles';
import {Colony} from '../src/ai/Colony';
import {Building} from '../src/buildings/Buildings';
import {Economy} from '../src/economy/Economy';
import {makeIslander} from '../src/entities/Islander';
import {HEALTH, WORLD} from '../src/config';

test('the river runs unbroken from the pool to the sea, and its channel only lowers the ground beside it', () => {
 for (const type of Object.keys(ISLAND_TYPES) as IslandType[]) {
  const w = new World(); generateIsland(w, WORLD.islandSeed, type, LATEST_GEN); growIslets(w); shapeWaterfall(w);
  const f = w.waterfall!, l0 = f.poolR + 1.2, at = (i: number) => [w.centerX(i % w.N), w.centerZ((i / w.N) | 0)] as const;
  const before = Array.from({length: w.N * w.N}, (_, i) => w.heightAt(...at(i)));
  cutRiver(w);
  const course = riverCourse(w.rivers[0].points, f);
  const below = course.filter(p => (p.x - f.x) * f.dx + (p.z - f.z) * f.dz > l0 * 0.5 && Math.hypot(p.x - f.x - f.dx * l0, p.z - f.z - f.dz * l0) > f.poolR + 0.6);
  assert.ok(below.length > 10);
  for (const p of below) assert.ok(w.heightAt(p.x, p.z) < p.y - 0.05, `${type}: ground above the water at ${p.x},${p.z}`);
  assert.ok(Math.abs(below[0].y - f.poolY) < 0.15, `${type}: the river leaves the pool at its level`);
  for (const p of below) assert.ok(p.y - w.heightAt(p.x, p.z) < 1.3, `${type}: water hanging over the ground at ${p.x},${p.z}: ${p.y - w.heightAt(p.x, p.z)}`);
  before.forEach((h, i) => { const [x, z] = at(i), now = w.heightAt(x, z);
   assert.ok(now <= h + 1e-6); if (now < h - 1e-3) assert.ok(Math.min(...course.map(p => Math.hypot(p.x - x, p.z - z))) < 1.8); });
 }
});

test('the Rainbow Blessing shines at night and through cloud; a rainbow after rain still needs the sun', () => {
 const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 20, 30); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
 const night = {sunSky: new THREE.Vector3(0.3, -0.8, 0.2), night: 1} as any, r = new Rainbow();
 const run = (s: number) => { for (let t = 0; t < s; t += 0.1) r.update(0.1, cam, new THREE.Vector3(), night, 1); return r.mesh.visible; };
 r.show(70); assert.equal(run(10), false);
 r.show(120, 2.2); assert.equal(run(10), true);
 assert.equal(run(200), false, 'and it fades away afterwards');
});

test('homes keep the temples\' share of Belief while away; temples are not counted twice', () => {
 const w = {half: 50, layerY: () => 0} as any, home = new Building(1, 'home', 50, 50, 0, 1, w), temple = new Building(2, 'temple', 60, 60, 0, 1, w);
 home.complete = temple.complete = true; home.residents = [1, 2] as any;
 assert.ok(bubbleRate(home, () => 1) > 0);
 assert.ok(Math.abs(bubbleRate(home, () => 1, 1.5) / bubbleRate(home, () => 1) - 1.5) < 1e-9);
 assert.equal(bubbleRate(temple, () => 1, 1.5), bubbleRate(temple, () => 1));
});

test('on the free island the unwell mend slowly at home; elsewhere they still need care', () => {
 const setup = (locked: boolean) => {
  const world = {half: 100, layerY: () => 0, groundY: () => 0} as any, home = new Building(5, 'home', 100, 100, 0, 0, world); home.complete = true;
  const list = [home], bld = {list, byId: (id: number) => list.find(b => b.id === id), of: (k: string) => list.filter(b => b.key === k), paywall: () => locked ? 'locked' : ''} as any;
  const c = new Colony(world, {} as any, new Economy(), bld, {} as any, {} as any, () => 0.5) as any, notes: string[] = [];
  c.hooks = {notify: (t: string) => notes.push(t)};
  const isl = makeIslander(1, 'Itzel', 'f', 0, 0, () => 0.5); isl.home = 5; c.list = [isl]; c.afflict(isl, 'mauled');
  isl.task = {kind: 'heal', phase: 0, stage: 3, target: 5, x: 0, z: 0, timer: 20} as any; isl.hidden = true;
  return {c, isl, notes};
 };
 const free = setup(true);
 free.c.ail(free.isl, HEALTH.homeMendSeconds - 5); free.c.ail(free.isl, 1); assert.equal(free.isl.condition, 'mauled', 'not at once');
 free.c.ail(free.isl, 10); free.c.ail(free.isl, 1);
 assert.equal(free.isl.condition, 'well'); assert.match(free.notes.join(), /well again/); assert.doesNotMatch(free.notes.join(), /will die/);
 const homeless = setup(true); homeless.isl.home = -1; homeless.c.ail(homeless.isl, HEALTH.homeMendSeconds + 5); homeless.c.ail(homeless.isl, 1);
 assert.equal(homeless.isl.condition, 'mauled');
 const full = setup(false); full.c.ail(full.isl, HEALTH.homeMendSeconds + 5); full.c.ail(full.isl, 1);
 assert.equal(full.isl.condition, 'mauled');
});
