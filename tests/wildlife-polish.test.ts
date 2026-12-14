import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fishMaterial } from '../src/render/materials';
import { SEA_SURFACE } from '../src/water/Water';
import { Jaguars } from '../src/entities/Jaguars';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { WORLD } from '../src/config';

test('ocean fish retain scene depth beneath foam and surface reflections', () => {
  const mat = fishMaterial(8, {}, SEA_SURFACE);
  assert.equal(mat.transparent, false);
  assert.ok(mat.depthTest && mat.depthWrite);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0];
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  assert.equal(shader.uniforms.uSeaLevel.value, SEA_SURFACE);
  assert.doesNotMatch(shader.vertexShader, /gl_Position\.z\s*=/);
  assert.notEqual(mat.customProgramCacheKey(), fishMaterial(7).customProgramCacheKey());
});

test('jaguars step through pivots and settle when blocked without changing their path', () => {
  const world = new World();
  generateIsland(world, WORLD.islandSeed);
  const cats = new Jaguars(world);
  const cat = cats.list[0];
  cat.lie = 0;
  cat.speed = 0;
  const { x, z } = cat;
  // With no simulation hooks, only the renderer advances.
  cats.update(1 / 60, false, null);
  const initial = cat.gait;
  cat.heading += 0.07;
  cats.update(1 / 60, false, null);
  assert.notEqual(cat.gait, initial);
  cat.speed = 1;
  for (let i = 0; i < 120; i++) cats.update(1 / 60, false, null);
  const stopped = cat.gait;
  cats.update(1 / 60, false, null);
  assert.ok(Math.abs(cat.gait - stopped) < 1e-6);
  assert.deepEqual([cat.x, cat.z], [x, z]);
  cat.z += 0.01;
  cats.update(1 / 60, false, null);
  assert.ok(Math.abs(cat.gait - stopped) > 0.001);
});
