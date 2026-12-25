import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leafMask } from '../src/vegetation/LeafMask';
import { fernGeometry, palmGeometry, treeGeometry } from '../src/vegetation/models';
import { angularRockGeometry, fractureStone } from '../src/render/rocks';
import { World } from '../src/world/World';
import { FlowMap } from '../src/water/FlowMap';

test('near foliage keeps packed mask coordinates through flat and indexed merges', () => {
  const atlas = leafMask();
  assert.equal(atlas.image.data.byteLength, 65536);
  assert.equal(atlas.image.data[3], 255);
  for (const g of [fernGeometry(false,31,true), palmGeometry(0,false,11,true),treeGeometry(1,false,22,true)]) {
    const { position, uv } = g.attributes;
    assert.equal(uv.count, position.count);
    assert.ok(uv.normalized);
    assert.ok(Array.from(uv.array).some(v => v > 64));
  }
});

test('local stone displacement preserves common edges and only refines on request', () => {
  const source = angularRockGeometry(72);
  const p = source.attributes.position;
  const displaced = fractureStone(source.clone(),72).attributes.position;
  assert.equal(displaced.count, p.count);
  assert.notDeepEqual(displaced.array, p.array);
  const seen = new Map<string, string>();
  for (let i = 0; i < p.count; i++) {
    const before = [p.getX(i),p.getY(i),p.getZ(i)].join();
    const after = [displaced.getX(i),displaced.getY(i),displaced.getZ(i)].join();
    if (seen.has(before)) assert.equal(after,seen.get(before));
    seen.set(before,after);
  }
  assert.equal(fractureStone(source,72,true).attributes.position.count,4*p.count);
});

test('river currents point downstream and persist across shoreline updates', () => {
  const w = new World();
  w.rivers.push({points:[{x:.5,z:.5,y:2},{x:1.5,z:.5,y:1},{x:2.5,z:.5,y:0}]});
  const map = new FlowMap(w);
  const data = map.texture.image.data;
  const i = (w.half*w.N+w.half+1)*4;
  const velocity = data[i+2];
  assert.ok(velocity > 180);
  assert.equal(data[i+3],128);
  const shore = new Uint8Array(16*w.N*w.N).fill(128);
  shore.fill(255);
  map.refresh(shore,new Float32Array(4*w.N*w.N),[0,0,w.N,w.N]);
  assert.equal(data[i+2],velocity);
  assert.ok(data[i]<128 && data[i+1]>128);
});
