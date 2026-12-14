import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { modelLo, cropLo } from '../src/buildings/Buildings';
import { homeModel, cropModel } from '../src/buildings/models';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD } from '../src/config';
import { Vegetation } from '../src/vegetation/Vegetation';

const ctx2d = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: '' };
(globalThis as any).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

test('far buildings: same vertices without the tiny details, far crops a few lumps', () => {
  const home = homeModel(1).finished;
  const lo = modelLo(home);
  assert.ok(tris(lo) < tris(home) * 0.7, `${tris(lo)} of ${tris(home)}`);
  assert.equal(lo.getAttribute('position'), home.getAttribute('position'), 'the far model should share the vertices');
  assert.equal(modelLo(home), lo, 'built once');
  const crops = cropModel(4, 4, true, 'veg');
  const far = cropLo(crops);
  assert.ok(tris(far) * 5 < tris(crops), `${tris(far)} of ${tris(crops)}`);
  // The lumps cover the same field.
  crops.computeBoundingBox(); far.computeBoundingBox();
  assert.ok(far.boundingBox!.max.x > crops.boundingBox!.max.x - 0.5 && far.boundingBox!.min.z < crops.boundingBox!.min.z + 0.5);
});

test('trees change detail one by one with their own distance, not a whole chunk at once', () => {
  const w = new World();
  generateIsland(w, WORLD.islandSeed);
  growIslets(w);
  const veg = new Vegetation(w, 'low') as any;
  veg.build();
  const cam = new THREE.Vector3(w.meadow.x, w.heightAt(w.meadow.x, w.meadow.z) + 6, w.meadow.z), target = new THREE.Vector3(w.meadow.x, 0, w.meadow.z);
  for (let i = 0; i < 3; i++) veg.update(0.3, cam, target, 48, 1, 0, 32);
  // Within one chunk some trees are near and some far.
  let mixed = 0;
  for (const cm of veg.chunks.values()) if (cm.far && cm.mesh.count > 0 && cm.far.count > 0) mixed++;
  assert.ok(mixed > 0, 'no chunk holds both near and far trees');
  for (const cm of veg.chunks.values()) if (cm.far) {
    assert.equal(cm.far.geometry, cm.def.lo);
    assert.notEqual(cm.mesh.geometry, cm.def.lo);
    assert.equal(cm.far.boundingSphere, cm.mesh.boundingSphere, 'both halves share the whole chunk bounds');
  }
  // A tree right on the switching distance does not flip back and forth.
  const before = new Set(veg.farIds);
  cam.x += 0.5;
  for (let i = 0; i < 3; i++) veg.update(0.3, cam, target, 48, 1, 0, 32);
  let flipped = 0;
  for (const id of veg.farIds) if (!before.has(id)) flipped++;
  assert.ok(flipped < 20, `${flipped} trees changed detail for a half-step of the camera`);
});

test('tree transitions have complementary copies for one real-time sweep, including when paused', () => {
  const w = new World();
  generateIsland(w, WORLD.islandSeed);
  const veg = new Vegetation(w, 'low') as any;
  veg.build();
  const tree = veg.plants.find((p: any) => p.kind === 'broadleaf');
  const focus = new THREE.Vector3(tree.x, tree.y, tree.z);
  const cam = focus.clone();
  const tick = (dt: number) => veg.update(0, cam, focus, 48, 1, 0, 32, dt);
  const levels = () => {
    const key = veg.mainKey(tree);
    const cm = veg.chunks.get(key + '|' + tree.chunk);
    return [veg.fine.get(key).mesh, cm.mesh, cm.far].map(mesh => {
      const m = new THREE.Matrix4(), c = new THREE.Color();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        if (Math.hypot(m.elements[12] - tree.x, m.elements[14] - tree.z) > .001) continue;
        mesh.getColorAt(i, c);
        return Math.floor(c.r / 2);
      }
      return -1;
    });
  };
  cam.y = tree.y + 15;
  tick(.26);
  assert.deepEqual(levels(), [0, -1, -1]);
  cam.y = tree.y + 20;
  tick(.26);
  assert.deepEqual(levels(), [1, 2, -1]);
  tick(.125);
  assert.equal(veg.blend.progress.value, .5);
  tick(.125);
  assert.deepEqual(levels(), [-1, 0, -1]);
  cam.y = tree.y + 35;
  tick(.26);
  assert.deepEqual(levels(), [-1, 1, 2]);
  tick(.26);
  assert.deepEqual(levels(), [-1, -1, 0]);
  cam.y = tree.y + 250;
  tick(.26); tick(.26);
  assert.ok(veg.overview.size > 0);
  for (const [def, batch] of veg.overview) {
    let count = 0;
    for (const cm of veg.chunks.values()) if (cm.def === def) {
      count += cm.far.count;
      assert.equal(cm.far.visible, false);
    }
    assert.equal(batch.count, count);
  }
  cam.y = tree.y + 35;
  tick(.26);
  for (const batch of veg.overview.values()) assert.equal(batch.visible, false);
});
