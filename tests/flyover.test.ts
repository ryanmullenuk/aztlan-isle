import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CameraRig } from '../src/render/CameraRig';
import { Flyover, IDLE_SECONDS } from '../src/render/Flyover';
import { Cinematics } from '../src/render/Cinematics';
import { World } from '../src/world/World';

function setup(night = false) {
  const rig = new CameraRig(1.6, new World());
  rig.jumpTo(0, 0, 42, .8);
  const states: boolean[] = [];
  const monkey = new Vector3(6, 4, 2);
  const tour = new Flyover(rig, i => ({ x: i * 10, z: 1 }),
    () => [{ id:'monkey', name:'Spider monkey', distance:10, position: () => monkey }],
    () => night, active => states.push(active));
  const advance = (seconds: number) => {
    for (let frame = 0; frame < seconds * 30; frame++) {
      tour.update(1 / 30);
      rig.update(1 / 30);
    }
  };
  return { rig, states, tour, advance, monkey };
}

test('idle waits for uninterrupted play, respects menus, and restores the exact saved view', () => {
  const { rig, tour, states, advance } = setup();
  const goal = { ...rig.goal }, camera = rig.camera.position.clone();
  tour.updateIdle(IDLE_SECONDS, false, () => true);
  tour.updateIdle(IDLE_SECONDS, true, () => false);
  tour.updateIdle(IDLE_SECONDS - 1, true, () => true);
  tour.interrupt();
  tour.updateIdle(1, true, () => true);
  assert.equal(tour.active, false);
  tour.updateIdle(IDLE_SECONDS - 1, true, () => true);
  advance(7);
  assert.equal(tour.active, true);
  assert.deepEqual(rig.goal, goal);
  assert.ok(rig.camera.position.distanceTo(camera) > 5);
  tour.interrupt();
  assert.deepEqual(rig.cur, goal);
  assert.deepEqual(rig.camera.position, camera);
  assert.deepEqual(states, [true, false]);
});

test('flyover tracks live animals, glides to events and continues if the subject leaves', () => {
  const { rig, tour, advance, monkey } = setup();
  tour.start();
  advance(23);
  assert.ok(rig.target.distanceTo(monkey) < .01);
  monkey.x += 2;
  advance(2);
  assert.ok(rig.target.distanceTo(monkey) < .02);
  let present = true;
  tour.event(() => present ? { x: 18, z: -5, radius: 5 } : null);
  advance(10);
  assert.equal(rig.target.x, 18);
  present = false;
  advance(11);
  assert.ok(tour.active && rig.target.x !== 18);
});

test('aurora flight lowers the horizon without changing standard camera limits', () => {
  const { rig, tour, advance } = setup(true);
  tour.start();
  advance(9);
  assert.ok(rig.pitchDegrees < 5);
  assert.ok(rig.camera.position.y > 10);
  tour.interrupt();
  assert.ok(rig.pitchDegrees > 30);
});

test('event flyovers frame a wider, higher angle and restore the camera afterwards', () => {
  const { rig } = setup();
  const goal = { ...rig.goal };
  const cinema = new Cinematics(rig, { aerial: () => true });
  assert.ok(cinema.play('wedding', { x: 1, z: 2 }));
  cinema.update(6);
  assert.ok(rig.cur.dist > 22 && rig.cur.tilt > 0);
  cinema.update(30);
  assert.deepEqual(rig.cur, goal);
});
