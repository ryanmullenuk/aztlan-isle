import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWhale } from '../src/entities/WhaleModel';
import { poseWhale, type WhaleDrive } from '../src/entities/WhaleMotion';

const drive = (o: Partial<WhaleDrive> = {}): WhaleDrive => ({ phase: 0, stroke: 0, turn: 0, turnLag: 0, arch: 0, fin: 0, flap: 0, flapPhase: 0, twist: 0, ...o });
const world = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
};

test('whale mesh: finite, closed skin weights on real bones, fins and flukes all present', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  const g = r.mesh.geometry;
  const pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const bones = r.mesh.skeleton.bones.length;
  assert.equal(bones, 21);
  assert.equal(r.tail.length, 9);
  const box = new THREE.Box3();
  for (let i = 0; i < pos.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(pos, i);
    assert.ok(Number.isFinite(p.x + p.y + p.z), `vertex ${i}`);
    box.expandByPoint(p);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      sum += sw.getComponent(i, k);
      assert.ok(si.getComponent(i, k) < bones);
    }
    assert.ok(Math.abs(sum - 1) < 1e-4, `weights at ${i} sum to ${sum}`);
  }
  // Snout to fluke tips about a length; flippers and flukes reach well out to the sides.
  assert.ok(box.max.z > 0.49 && box.min.z < -0.54, `length ${box.min.z}..${box.max.z}`);
  assert.ok(box.max.x > 0.25 && box.min.x < -0.25, `span ${box.min.x}..${box.max.x}`);
});

test('pose: flippers fling out wide, the body curves into a turn, flukes stroke and flex', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  poseWhale(r, drive());
  const tuckL = world(r.finTipL), tuckR = world(r.finTipR);
  poseWhale(r, drive({ fin: 1 }));
  const wideL = world(r.finTipL), wideR = world(r.finTipR);
  // Swung forward and out (mirror images of each other).
  assert.ok(wideL.z > tuckL.z + 0.05 && wideL.x > tuckL.x, `left ${tuckL.toArray()} -> ${wideL.toArray()}`);
  assert.ok(wideR.z > tuckR.z + 0.05 && wideR.x < tuckR.x, `right ${tuckR.toArray()} -> ${wideR.toArray()}`);
  // (Mirror images, give or take the skin's own unevenness where they're rooted.)
  assert.ok(Math.abs(wideL.x + wideR.x) < 0.005 && Math.abs(wideL.y - wideR.y) < 0.005 && Math.abs(wideL.z - wideR.z) < 0.005);
  // Turning to its left (+x): head and tail both swing toward +x (a C-shaped curve).
  poseWhale(r, drive({ turn: 0.5, turnLag: 0.5 }));
  assert.ok(world(r.fluke).x > 0.03, `tail ${world(r.fluke).x}`);
  r.head.updateWorldMatrix(true, false);
  const facing = new THREE.Vector3(0, 0, 1).transformDirection(r.head.matrixWorld);
  assert.ok(facing.x > 0.1, `head facing ${facing.toArray()}`);
  // A stroke heaves the flukes up and down, and the lobes flex against it.
  const ys = [0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((phase) => {
    poseWhale(r, drive({ stroke: 1.5, phase }));
    return world(r.lobeTipL).y;
  });
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.04, `fluke heave ${ys}`);
  // Both lobes cup the same way (seen from the fluke joint; the tail stock itself twists a little).
  poseWhale(r, drive({ stroke: 1.5, phase: 5.8 }));
  const l = r.fluke.worldToLocal(world(r.lobeTipL)), rr = r.fluke.worldToLocal(world(r.lobeTipR));
  assert.ok(Math.abs(l.y - rr.y) < 1e-6 && Math.abs(l.y) > 0.002, `lobes ${l.y} ${rr.y}`);
});

test('swimming sends a stroke down the spine and flexes both wrists behind the shoulders', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  poseWhale(r, drive({ phase: 1.5, stroke: 1, flap: 0.22, flapPhase: 0.6 }));
  assert.ok(r.tail[0].rotation.x > 0 && r.tail[8].rotation.x < 0);
  const left = r.finL.map((b) => b.quaternion.clone());
  const right = r.finR.map((b) => b.quaternion.clone());
  poseWhale(r, drive({ phase: 3.4, stroke: 1, flap: 0.22, flapPhase: 2.8 }));
  assert.ok(r.tail[8].rotation.x > 0);
  for (const j of [0, 1, 2]) {
    assert.ok(left[j].angleTo(r.finL[j].quaternion) > 0.02);
    assert.ok(right[j].angleTo(r.finR[j].quaternion) > 0.02);
  }
});

test('breach flex travels to the flukes even between strokes and the fins counter the roll', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  poseWhale(r, drive({ breachTime: 3.55 }));
  assert.ok(r.tail[0].rotation.x > 0 && r.tail[8].rotation.x < 0);
  assert.ok(r.fluke.rotation.x < -0.2);
  poseWhale(r, drive({ breachTime: 4.4, fin: 1, twist: 90 }));
  assert.ok(r.fluke.rotation.x > 0.2);
  assert.ok(world(r.finTipL).y < world(r.finTipR).y - 0.05);
  poseWhale(r, drive({ breachTime: 4.4, fin: 1, twist: -90 }));
  assert.ok(world(r.finTipR).y < world(r.finTipL).y - 0.05);
});

test('on either flank the tail hangs back before the shoulder lands and recoils afterwards', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  for (const rollSide of [-1, 1]) {
    poseWhale(r, drive({ breachTime: 4.8, rollSide }));
    assert.ok(world(r.fluke).x * rollSide < -0.07);
    poseWhale(r, drive({ breachTime: 5.5, rollSide }));
    assert.ok(world(r.fluke).x * rollSide > 0.05);
    poseWhale(r, drive({ breachTime: 7, rollSide }));
    assert.ok(Math.abs(world(r.fluke).x) < 1e-6);
  }
});

test('straight swimming drives the tail vertically without a lateral stroke', () => {
  const r = createWhale(new THREE.MeshBasicMaterial());
  const heights: number[] = [];
  for (let i = 0; i < 32; i++) {
    poseWhale(r, drive({ phase: i * Math.PI / 16, stroke: 1 }));
    const tail = world(r.fluke);
    assert.ok(Math.abs(tail.x) < 1e-6);
    assert.ok(Math.abs(world(r.lobeTipL).y - world(r.lobeTipR).y) < 1e-6);
    heights.push(tail.y);
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) > 0.08);
});
