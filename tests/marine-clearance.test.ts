import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/World';
import { marinePathClear } from '../src/entities/MarineClearance';
import { SEA_SURFACE } from '../src/water/Water';
import { Marine } from '../src/entities/Marine';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD, MARINE } from '../src/config';
import { placeSeaStacks, stackCells } from '../src/water/SeaStacks';

const ctx = new Proxy({}, { get: (_, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {} });
(globalThis as any).document = { createElement: () => ({ getContext: () => ctx }) };

test('dolphin sweep rejects rocks between endpoints and beside the body', () => {
  const w = new World(); w.layer.fill(-8); w.smooth.fill(-8);
  w.blockFixed[w.cellIndexAt(0, 0)] = 1;
  assert.equal(marinePathClear(w, -5, 0, 5, 0), false);
  assert.equal(marinePathClear(w, -5, 1, 5, 1), false);
  assert.equal(marinePathClear(w, -5, 4, 5, 4), true);
});

test('marine population has opposite adults and a calf; dolphin routes clear coastal rocks and occasionally splash twice per leap', () => {
  const w = new World(); generateIsland(w, WORLD.islandSeed); growIslets(w);
  for (const i of stackCells(w, placeSeaStacks(w, w.seed))) w.blockFixed[i] = 1;
  const disturbances: number[] = [];
  const m = new Marine(w, { shared: { uDay: { value: 1 } }, disturb(_x: number, _z: number, strength: number) { disturbances.push(strength); } } as any) as any;
  assert.equal(m.whales.length, 3);
  const [first, mother, calf] = m.whales;
  assert.ok(first.x * mother.x + first.z * mother.z < 0);
  assert.equal(calf.mother, mother);
  assert.ok(first.length >= MARINE.whaleLength * 0.9 && first.length <= MARINE.whaleLength * 1.1);
  assert.ok(mother.length >= MARINE.whaleLength * 0.9 && mother.length <= MARINE.whaleLength * 1.1);
  assert.ok(Math.abs(calf.length - MARINE.whaleLength * 0.48) < 1e-8);
  assert.ok(calf.length < mother.length * 0.6);
  assert.ok(m.dolphins.length > 0);
  let splashes = 0;
  m.dolphinSplash = () => { splashes++; };
  for (let t = 0; t < 3600; t++) {
    m.updateDolphins(1 / 30);
    for (const d of m.dolphins) assert.ok(marinePathClear(w, d.x, d.z, d.x, d.z), 'dolphin intersects a rock');
  }
  assert.ok(splashes >= m.dolphins.length * 2);
  assert.ok(disturbances.includes(0.38), 'take-off displaces the water');
  assert.ok(disturbances.includes(0.65), 'landing displaces the water');
  assert.ok(m.rings.some((r: any) => r.life >= 3), 'landing ripples linger');
  assert.ok(m.rings.some((r: any) => r.life >= 3 && r.mesh.position.y > SEA_SURFACE), 'rings clear the depth-writing ocean');
  m.dolphinChurn(0, 0, 1, 0, true);
  m.churn.update(1);
  const foam = m.churn.points.geometry;
  const position = foam.getAttribute('position'), alpha = foam.getAttribute('aAlpha');
  assert.ok(Array.from(alpha.array as Float32Array).some((a, i) => a > 0.05 && position.getY(i) > SEA_SURFACE), 'foam remains on the surface after one second');
  let furthest = 0;
  for (let t = 0; t < 1200; t++) {
    m.update(0.1, new THREE.Vector3());
    furthest = Math.max(furthest, Math.hypot(calf.x - mother.x, calf.z - mother.z));
    for (const whale of m.whales) assert.ok(Number.isFinite(whale.x + whale.z + whale.pose.y));
  }
  assert.ok(furthest < 25, `calf left its mother: ${furthest}`);
});

test('only adults breach, displacing water twice on landing without a foam ring', () => {
  const world = new World();
  generateIsland(world, WORLD.islandSeed);
  const events: number[] = [];
  const m = new Marine(world, { shared: { uDay: { value: 1 } },
    disturb(_x: number, _z: number, k: number) { events.push(k); } } as any) as any;
  const [adult, , calf] = m.whales;
  // Open ocean, beyond the generated shelf.
  adult.x = world.half * 1.6;
  adult.pose.yaw = 0;
  m.rise(adult);
  assert.ok(adult.breach);
  const fans: boolean[] = [];
  const launch: number[] = [];
  let highJets = 0;
  const spray = m.white.spawn.bind(m.white);
  m.white.spawn = (...args: number[]) => {
    if (!fans.length && args[4] > 4 && args[1] < 0.2) launch.push(adult.t);
    if (!fans.length && args[4] >= 6 && args[1] < 0.2 && args[7] >= 1) highJets++;
    spray(...args);
  };
  const impact = m.impactFan.bind(m);
  m.impactFan = (...args: any[]) => { fans.push(args[3]); impact(...args); };
  for (let i = 0; i < 150; i++) m.updateWhale(adult, 0.1, new THREE.Vector3());
  assert.equal(adult.state, 'swim');
  assert.ok(adult.flags.has('flukeup') && adult.flags.has('flukedown'));
  assert.deepEqual(events, [], 'no radial shader waves during the breach');
  assert.ok(highJets >= 44, 'broad jets lift clear of the water before landing');
  assert.ok(launch.length >= 44 && launch[0] < 3.4, 'spray at breakout');
  assert.ok(launch[launch.length - 1] - launch[0] > 0.35, 'upwash follows the shoulders');
  assert.deepEqual(fans, [false, true], 'impact followed by wash');
  assert.ok(m.rings.every((r: { t: number; life: number }) => r.t >= r.life));
  m.rise(adult);
  assert.equal(adult.breach, false);
  calf.x = world.half * 1.6;
  m.rise(calf);
  assert.equal(calf.state, 'rise');
  assert.equal(calf.breach, false);
});

test('taps hit submerged whales from an angle and always request a breach', () => {
  const world = new World(); generateIsland(world, WORLD.islandSeed); growIslets(world);
  const marine = new Marine(world, { shared: { uDay: { value: 1 } }, disturb() {} } as any);
  for (const [i, whale] of marine.whales.entries()) {
    whale.x = 165 + 30 * i;
    whale.z = 0;
    whale.root.position.set(whale.x, -3, 0);
    whale.breach = true;
    const origin = new THREE.Vector3(whale.x, 4, -20);
    const ray = new THREE.Ray(origin, whale.root.position.clone().sub(origin).normalize());
    assert.ok(marine.tapWhale(ray));
    assert.equal(whale.state, 'rise');
    assert.equal(whale.breach, true);
    whale.t = 3;
    marine.tapWhale(ray);
    assert.equal(whale.t, 3);
  }
  assert.equal(marine.tapWhale(new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))), false);
});
