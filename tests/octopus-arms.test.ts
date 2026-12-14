import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OctopusArm } from '../src/entities/OctopusArms';

function fixture() {
  const body = new THREE.Group();
  body.scale.setScalar(0.16);
  function bone(parent: THREE.Object3D, x: number, y: number, z: number) {
    const child = new THREE.Bone();
    child.position.set(x, y, z);
    parent.add(child);
    return child;
  }
  const hips = bone(body, 0, 0.72, -0.03);
  const root = bone(hips, 0.15, 0.01, 0.36);
  const mid = bone(root, 0.24, -0.32, 0.58);
  const pad = bone(mid, 0.17, -0.05, 0.41);
  const curl = bone(pad, -0.14, 0.24, 0.35);
  const tip = bone(curl, -0.06, -0.02, -0.21);
  const arm = new OctopusArm(root, 1, false);
  function pose(phase: number, swimming = false) {
    arm.restore();
    hips.updateWorldMatrix(true, false);
    arm.pose(hips.matrixWorld.clone().invert(), phase, swimming ? 0 : 1, phase, swimming ? 1 : 0, 0, () => 0);
    return (swimming ? tip : pad).getWorldPosition(new THREE.Vector3());
  }
  return { body, pose };
}

test('an arm holds the seabed during a pull, lifts and plants ahead', () => {
  const { body, pose } = fixture();
  const start = pose(0.02);
  assert.ok(Math.abs(start.y - 0.023) < 1e-5);
  body.position.z += 0.05;
  body.rotation.y = 0.08;
  assert.ok(start.distanceTo(pose(0.5)) < 1e-5);
  assert.ok(pose(0.8).y > start.y + 0.04);
  assert.ok(pose(1.01).z > start.z + 0.03);
});

test('swim stroke moves the arm tip without accumulating rotations', () => {
  const { pose } = fixture();
  const first = pose(0.18, true);
  assert.ok(first.distanceTo(pose(0.65, true)) > 0.02);
  assert.ok(first.distanceTo(pose(1.18, true)) < 1e-5);
});
