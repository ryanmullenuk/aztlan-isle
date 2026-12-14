import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler } from 'three';
import { FishPose } from '../src/entities/FishPose';

test('fish bank across the heading seam and reset cleanly on reappearing', () => {
  const pose = new FishPose(), out = new Euler();
  const f = { heading: Math.PI - 0.01, phase: 1, y: -1 };
  pose.apply(out, f, 3600, 1);
  f.heading = -Math.PI + 0.01;
  f.y += 0.01;
  pose.apply(out, f, 3600.05, 1);
  assert.ok(out.z < 0 && out.z > -0.03);
  assert.ok(out.x < 0);
  const yaw = out.y;
  pose.apply(out, f, 3600.05, 3);
  assert.equal(out.y, yaw);
  f.y = -3;
  pose.apply(out, f, 3610, 1);
  assert.equal(out.x, 0);
  assert.equal(out.z, 0);
});
