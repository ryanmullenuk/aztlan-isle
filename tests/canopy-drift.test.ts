import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { World } from '../src/world/World';
import { CanopyDrift } from '../src/render/CanopyDrift';

test('canopy drift respects preset, distance and light without advancing hidden geometry', () => {
  const world = new World(), target = new Vector3();
  world.forest.fill(1);
  world.heightAt = () => 2;
  const drift = new CanopyDrift(world), mesh = drift.mesh;
  for (const preset of ['high', 'ultra'] as const) {
    drift.update(0.1, preset, target, 8, 1);
    drift.update(0.1, preset, target, 8, 1);
    assert.ok(mesh.visible);
    assert.equal(mesh.count, preset === 'high' ? 20 : 32);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.instanceMatrix.array[13] > 2);
  }
  const version = mesh.instanceMatrix.version;
  for (const preset of ['low', 'medium'] as const) {
    drift.update(0.1, preset, target, 8, 1);
    assert.equal(mesh.visible, false);
  }
  drift.update(0.1, 'high', target, 30, 1);
  assert.equal(mesh.visible, false);
  drift.update(0.1, 'ultra', target, 8, 0);
  assert.equal(mesh.visible, false);
  assert.equal(mesh.instanceMatrix.version, version);
});
