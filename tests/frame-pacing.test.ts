import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FramePacing, MotionWindow, PowerCadence } from '../src/render/FramePacing';
import { Water } from '../src/water/Water';
import { World } from '../src/world/World';

test('single hitches do not trigger pressure, prolonged misses do, recovery takes longer', () => {
  const p = new FramePacing();
  const frames = (count: number, dt: number) => {
    for (let i = 0; i < count; i++) p.sample(dt, 50);
  };
  frames(1, .08);
  frames(60, 1 / 60);
  assert.equal(p.constrained, false);
  frames(50, 1 / 30);
  assert.equal(p.constrained, true);
  assert.equal(p.sustained, false);
  frames(190, 1 / 30);
  assert.equal(p.sustained, true);
  frames(300, 1 / 60);
  assert.equal(p.constrained, false);
  assert.equal(p.sustained, true);
  frames(600, 1 / 60);
  assert.equal(p.sustained, false);
});

test('minor camera tremors and gaps between swipes avoid repeated buffer changes', () => {
  const w = new MotionWindow();
  assert.equal(w.update(true, true, 0, .1, false), false);
  assert.equal(w.update(true, false, .05, .05, false), false);
  for (let i = 0; i < 4; i++) w.update(true, true, 0, .016, false);
  assert.equal(w.active, true);
  assert.equal(w.update(true, false, .35, .016, false), true);
  assert.equal(w.update(true, false, .6, .016, true), true);
  assert.equal(w.update(true, false, .9, .016, true), false);
  assert.equal(w.update(false, true, 0, .1, true), false);
});

test('power saver observes 30 idle and 60 active, with immediate input and resume', () => {
  for (const hz of [60, 90, 120]) {
    const c = new PowerCadence();
    for (const rate of [30, 60, 0] as const) {
      let count = 0;
      for (let i = 0; i < hz; i++) if (c.due(i * 1000 / hz, rate)) count++;
      assert.equal(count, rate || hz);
    }
    assert.ok(c.due(0, 30));
    assert.ok(c.due(8, 60));
    assert.ok(c.due(5000, 60));
    assert.equal(c.due(5008, 60), false);
  }
});

test('pressure reduces mirror redraws of a still view without changing the selected preset', () => {
  const w = new Water(new World());
  for (const preset of ['high', 'ultra']) {
    w.setReflections(preset);
    const normal = w.reflection.every;
    w.paceReflections(true, false);
    assert.equal(w.reflection.every, normal);
    w.paceReflections(true, true);
    assert.equal(w.reflection.every, normal + 1);
    w.paceReflections(false, false);
    assert.equal(w.reflection.every, normal);
  }
  w.setReflections('low');
  w.paceReflections(true, true);
  assert.equal(w.reflectionMode(), 'off');
});
