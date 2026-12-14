import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraRig } from '../src/render/CameraRig';
import { World } from '../src/world/World';
import { CAMERA } from '../src/config';

test('offshore drags, keyboard and zoom anchors respect twice the former pan radius', () => {
  const w = new World(), rig = new CameraRig(1.6, w);
  const limit = w.half * 1.9;
  rig.panPixels(10000, 10000, 500);
  assert.ok(Math.hypot(rig.cur.x, rig.cur.z) <= limit);
  assert.ok(Math.abs(Math.hypot(rig.goal.x, rig.goal.z) - limit) < 1e-6);
  rig.panKeys(1, 1, 20);
  assert.ok(Math.abs(Math.hypot(rig.goal.x, rig.goal.z) - limit) < 1e-6);
  rig.zoom(0.5, { x: 1000, z: 1000 });
  rig.update(3);
  assert.ok(Math.abs(rig.target.length() - limit) < 1e-5);
});

test('manual zoom and tilt extend past the unchanged overview on phone and desktop', () => {
  for (const aspect of [0.45, 1.8]) {
    const rig = new CameraRig(aspect, new World());
    rig.toggleOverview();
    assert.equal(rig.goal.dist, rig.maxDist * 1.04);
    rig.zoom(10);
    rig.tilt(-30);
    rig.update(3);
    assert.equal(rig.goal.dist, rig.maxDist * 2);
    assert.ok(Math.abs(rig.pitchDegrees - (CAMERA.overviewPitch - 30)) < 1e-5);
    assert.ok(rig.camera.far > rig.cur.dist + rig.boundRadius);
    assert.ok(rig.camera.projectionMatrix.elements.every(Number.isFinite));
  }
});
