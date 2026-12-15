import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD } from '../src/config';
import { DeepSeaShadow } from '../src/water/DeepSeaShadow';
import { Water } from '../src/water/Water';

function approach(shadow: DeepSeaShadow): void {
  for (let t = 0; t < 180 && shadow.pose.value.w < .1; t += .1) shadow.update(.1);
  assert.ok(shadow.pose.value.w >= .1);
}

for (const seed of [WORLD.islandSeed, 42, 781]) test(`rare squid passes stay offshore and have variable long gaps on island ${seed}`, () => {
  const w = new World();
  generateIsland(w, seed);
  growIslets(w);
  const shadow = new DeepSeaShadow(w);
  let landRadius = 0;
  for (let z = 0; z < w.N; z++) for (let x = 0; x < w.N; x++) {
    if (w.layer[w.idx(x, z)] > 0) landRadius = Math.max(landRadius, Math.hypot(w.centerX(x), w.centerZ(z)));
  }
  let visible = 0, hidden = 0, wasVisible = false, start = 0;
  const passages: { start: number; end: number }[] = [];
  const before = shadow.pose.value.clone();
  for (let i = 0; i < 18000; i++) {
    shadow.update(.1);
    const p = shadow.pose.value;
    assert.ok(Math.hypot(p.x, p.y) - 32 > landRadius, 'tentacles enter land or islets');
    assert.ok(Math.hypot(p.x - before.x, p.y - before.y) < .62, 'movement jumps');
    assert.ok(Math.abs(p.w - before.w) < .06, 'visibility pops');
    assert.ok(p.w >= 0 && p.w <= 1);
    const seen = p.w > .01;
    if (seen) visible++; else hidden++;
    if (seen && !wasVisible) start = i * .1;
    if (!seen && wasVisible) passages.push({ start, end: i * .1 });
    wasVisible = seen;
    before.copy(p);
  }
  assert.ok(passages.length >= 3);
  assert.ok(hidden > visible * 10, 'sightings occupy too much of the play session');
  const gaps: number[] = [];
  passages.forEach((p, i) => {
    assert.ok(p.end - p.start < 16, 'silhouette lingers');
    if (i) gaps.push(p.start - passages[i - 1].end);
  });
  assert.ok(Math.min(...gaps) > 175);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) > 10, 'intervals should vary');
});

test('mantle contractions propel the squid and lift the water, then the pressure outlasts the diving silhouette', () => {
  const shadow = new DeepSeaShadow(new World());
  approach(shadow);
  let maxSpeed = 0, minSpeed = Infinity, crest = 0, residual = false;
  const p = shadow.pose.value.clone();
  for (let i = 0; i < 220; i++) {
    shadow.update(.1);
    const now = shadow.pose.value, speed = Math.hypot(now.x - p.x, now.y - p.y) / .1;
    maxSpeed = Math.max(maxSpeed, speed);
    minSpeed = Math.min(minSpeed, speed);
    crest = Math.max(crest, shadow.waveHeight(now.x, now.y));
    if (now.w === 0 && shadow.pressure.value.x > .01) residual = true;
    assert.equal(shadow.waveHeight(now.x + 60, now.y), 0, 'patch edges must be completely flat');
    assert.ok(shadow.pressure.value.x <= 1.3);
    p.copy(now);
  }
  assert.ok(maxSpeed > 4 && minSpeed < 1, 'distinct bursts and glides');
  assert.ok(crest > .35 && crest < 1, 'a broad but restrained raised swell');
  assert.ok(residual, 'surface should settle after the dive');
  assert.equal(shadow.pose.value.w, 0);
  assert.equal(shadow.pressure.value.x, 0);
});

test('motion off removes the shadow and pressure, and detail presets retain propulsion', () => {
  const shadow = new DeepSeaShadow(new World());
  approach(shadow);
  const before = shadow.pose.value.clone(), phase = shadow.shape.value.y;
  shadow.update(0);
  assert.deepEqual(shadow.pose.value, before);
  shadow.enabled = false;
  shadow.update(10);
  assert.equal(shadow.pose.value.w, 0);
  assert.equal(shadow.pressure.value.x, 0);
  assert.equal(shadow.shape.value.y, phase);
  shadow.enabled = true;
  for (const [preset, arms] of [['low', 4], ['medium', 6], ['high', 8], ['ultra', 8]] as const) {
    shadow.setPreset(preset);
    shadow.update(0);
    assert.equal(shadow.shape.value.z, arms);
    assert.ok(shadow.pose.value.w > 0);
  }
});

test('surface detail has no overlapping sheets and is only drawn during a pressure pass', () => {
  const w = new World();
  const water = new Water(w);
  const patch = water.group.getObjectByName('deepSeaPressure') as THREE.Mesh;
  assert.ok(patch);
  assert.equal(patch.visible, false);
  const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;
  for (const [preset, maxTris] of [['low', 1152], ['medium', 2592], ['high', 4608]] as const) {
    water.setReflections(preset);
    assert.equal(tris(patch.geometry), maxTris);
    assert.ok(water.reflection);
  }
  approach(water.deepShadow);
  water.update(.1, 1);
  assert.ok(patch.visible);
  const p = water.deepShadow.pose.value;
  assert.equal(patch.position.x, p.x);
  assert.equal(patch.position.z, p.y);
  assert.equal((patch.material as THREE.ShaderMaterial).uniforms.uDeepPressure, water.oceanMat.uniforms.uDeepPressure);
  assert.equal(water.oceanMat.uniforms.uDeepPatchSurface.value, 0);
  assert.equal((patch.material as THREE.ShaderMaterial).uniforms.uDeepPatchSurface.value, 1);
  water.deepShadow.enabled = false;
  water.update(.1, 1);
  assert.equal(patch.visible, false);
});
