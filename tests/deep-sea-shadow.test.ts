import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD } from '../src/config';
import { DeepSeaShadow } from '../src/water/DeepSeaShadow';

for (const seed of [WORLD.islandSeed, 42, 781]) test(`deep shadow stays offshore throughout a circuit on island ${seed}`, () => {
  const w = new World();
  generateIsland(w, seed);
  growIslets(w);
  const shadow = new DeepSeaShadow(w);
  let landRadius = 0;
  for (let z = 0; z < w.N; z++) for (let x = 0; x < w.N; x++) {
    if (w.layer[w.idx(x,z)] > 0) landRadius = Math.max(landRadius,Math.hypot(w.centerX(x),w.centerZ(z)));
  }
  let visible = 0, hidden = 0;
  const before = shadow.pose.value.clone();
  for (let i = 0; i < 18000; i++) {
    shadow.update(.1);
    const p = shadow.pose.value;
    assert.ok(Math.hypot(p.x,p.y) - 32 > landRadius, 'tentacles enter land or islets');
    assert.ok(Math.hypot(p.x-before.x,p.y-before.y) < .15, 'movement jumps');
    assert.ok(Math.abs(p.w-before.w) < .02, 'visibility pops');
    assert.ok(p.w >= 0 && p.w <= 1);
    p.w > .9 ? visible++ : p.w === 0 ? hidden++ : undefined;
    before.copy(p);
  }
  assert.ok(visible > 1000 && hidden > visible, 'long gaps between passing silhouettes');
});

test('the shadow respects reduced motion and uses a cheaper silhouette on low and medium', () => {
  const w = new World();
  const shadow = new DeepSeaShadow(w);
  shadow.update(30);
  assert.equal(shadow.pose.value.w,1);
  const before = shadow.pose.value.clone(), phase = shadow.shape.value.y;
  shadow.update(0);
  assert.deepEqual(shadow.pose.value,before);
  shadow.enabled = false;
  shadow.update(10);
  assert.equal(shadow.pose.value.w,0);
  assert.equal(shadow.shape.value.y,phase);
  shadow.enabled = true;
  for (const [preset,arms] of [['low',4],['medium',6],['high',8],['ultra',8]] as const) {
    shadow.setPreset(preset);
    shadow.update(0);
    assert.equal(shadow.shape.value.z,arms);
    assert.equal(shadow.pose.value.w,1);
  }
});
