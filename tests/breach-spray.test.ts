import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BreachSpray } from '../src/entities/BreachSpray';

test('whale spray reuses both curtains on landing and disappears after the wash', () => {
  const spray = new BreachSpray();
  const mesh = spray.mesh;
  const u = mesh.material.uniforms;
  assert.equal(mesh.visible, false);
  spray.launch(1, 0, 2, Math.PI, false);
  spray.update(.8, .6);
  assert.equal(u.impact.value, 0);
  assert.equal(u.day.value, .6);
  assert.equal(mesh.visible, true);
  spray.launch(3, .05, 7, .4, true);
  assert.equal(spray.mesh, mesh);
  assert.deepEqual(mesh.position.toArray(), [3, .05, 7]);
  assert.equal(mesh.rotation.y, .4);
  assert.equal(u.age.value, 0);
  assert.equal(u.impact.value, 1);
  spray.update(1, 1);
  assert.equal(mesh.visible, true);
  spray.update(.6, 1);
  assert.equal(mesh.visible, false);
});
