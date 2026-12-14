import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD } from '../src/config';
import { Coral } from '../src/entities/Coral';
import { SEA_SURFACE } from '../src/water/Water';

test('reef life: bubbles rise from vents on the sea floor inside the reefs, and the water over each reef is clear', () => {
  const w = new World();
  generateIsland(w, WORLD.islandSeed);
  growIslets(w);
  const coral = new Coral(w);
  const vents = coral.bubbles.vents;
  assert.ok(vents.length >= coral.patches.length, `${vents.length} vents for ${coral.patches.length} reefs`);
  for (const v of vents) {
    assert.ok(v.y < SEA_SURFACE - 0.2, `vent at ${v.y} is not under the surface`);
    assert.ok(w.isSea(w.cellIndexAt(v.x, v.z)), 'vent on land');
    assert.ok(coral.patches.some((p) => Math.hypot(p.x - v.x, p.z - v.z) <= p.r + 0.01), 'vent outside every reef');
  }
  for (const p of coral.patches) assert.ok(w.sampleField(w.clearWater, p.x, p.z) > 0.8, 'murky water over a reef');
  // The same island always grows the same reefs and vents.
  const again = new Coral(w);
  assert.deepEqual(again.bubbles.vents, vents);
});

test('clownfish: two to each big anemone, weaving among its tentacles and never leaving it', () => {
  const w = new World();
  generateIsland(w, WORLD.islandSeed);
  growIslets(w);
  const coral = new Coral(w), cf = coral.clownfish;
  assert.ok(cf.hosts.length >= 10, `${cf.hosts.length} host anemones`);
  assert.equal(cf.mesh.instanceMatrix.count, cf.hosts.length * 2, 'two fish to a host');
  let seen = 0;
  cf.hosts.forEach((h, i) => {
    if (cf.fits[i] <= 0) return;
    seen++;
    assert.ok(w.isSea(w.cellIndexAt(h.x, h.z)), 'anemone on land');
    const bed = w.heightAt(h.x, h.z), reach = 0.2 * h.s * cf.fits[i];
    for (let j = 0; j < 2; j++) for (let t = 0; t < 120; t += 1.7) {
      const p = cf.place(i, j, t);
      assert.ok(Math.hypot(p.x - h.x, p.z - h.z) <= reach * 0.7 + 1e-6, 'fish left its anemone');
      assert.ok(p.y > bed && p.y < SEA_SURFACE - 0.05, `fish at ${p.y} (bed ${bed})`);
    }
    // Even when the loops cross the pair stays at separate depths.
    for (let t = 0; t < 60; t += 0.25) {
      assert.ok(cf.place(i, 1, t).y - cf.place(i, 0, t).y > 0.025 * h.s * cf.fits[i]);
    }
  });
  assert.ok(seen >= coral.patches.length * 0.6, `${seen} anemones with room for their fish, of ${coral.patches.length} reefs`);
});

test('reef feet have a raised pale bank tapering into the bed within the original mesh budget', async () => {
  const { coralBaseGeometry } = await import('../src/entities/coralModels');
  const g = coralBaseGeometry();
  const { position, color, normal } = g.attributes;
  let high = 0, low = 0;
  for (let i = 0; i < position.count; i++) {
    if (color.getX(i) <= 1.1) {
      assert.equal(color.getW(i), 1);
      continue;
    }
    if (position.getY(i) < 0) assert.equal(color.getW(i), 0);
    assert.ok(normal.getY(i) > 0);
    if (position.getY(i) > 0.12) high++;
    if (position.getY(i) < 0) low++;
  }
  assert.ok(high >= 9 && low >= 9);
  assert.ok(position.count <= 192);
});

test('a jumping fish produces distinct takeoff and landing contacts, then stops', async () => {
  const { JumpingFish } = await import('../src/entities/NightLife');
  const { Vector3 } = await import('three');
  const w = new World();
  w.layer.fill(-3);
  w.computeSmooth();
  const rings: number[] = [], hits: boolean[] = [];
  const fish = new JumpingFish(w, { disturb(_x: number, _z: number, strength: number) { rings.push(strength); } } as any);
  fish.onSplash = (_x, _z, landing) => hits.push(landing);
  const target = new Vector3();
  for (let i = 0; i < 180; i++) fish.update(1 / 30, target, [], false);
  assert.deepEqual(hits, [false, true]);
  assert.deepEqual(rings, [0.25, 0.3]);
});
