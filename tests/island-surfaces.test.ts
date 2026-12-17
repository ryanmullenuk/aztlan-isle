import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { causticTexture } from '../src/water/Caustics';
import { leafDetail } from '../src/render/LeafDetail';
import { tableCoral } from '../src/entities/coralModels';
import { Water } from '../src/water/Water';
import { World } from '../src/world/World';

test('canopy and caustic maps share a 128 KiB base-level budget and filter at distance', () => {
  for (const make of [causticTexture, leafDetail]) {
    const tile = make();
    assert.equal(tile, make());
    assert.equal(tile.image.data.byteLength, 65536);
    assert.equal(tile.format, THREE.RedFormat);
    assert.equal(tile.wrapS, THREE.RepeatWrapping);
    assert.equal(tile.wrapT, THREE.RepeatWrapping);
    assert.ok(tile.generateMipmaps);
    assert.equal(tile.minFilter, THREE.LinearMipmapLinearFilter);
  }
  const leaves = leafDetail().image.data as Uint8Array;
  const average = leaves.reduce((sum,v) => sum+v,0) / leaves.length / 255;
  assert.ok(Math.abs(average - .444) < .02, 'distant leaf tint should be neutral');
});

test('ocean uses the shared light field with sparse bright highlights', () => {
  const water = new Water(new World());
  const tile = causticTexture();
  assert.equal(water.oceanMat.uniforms.uLightNet.value, tile);
  const pixels = tile.image.data as Uint8Array;
  const peaks = pixels.filter(v => v > 110).length / pixels.length;
  assert.ok(peaks > .01 && peaks < .09);
  assert.ok(pixels.filter(v => v < 20).length > pixels.length * .65);
});

test('both table coral meshes keep bright growth edges and shaded bowls', () => {
  for (const thin of [false,true]) {
    const g = tableCoral(3,thin);
    const colour = g.getAttribute('color');
    assert.equal(colour.count, g.getAttribute('position').count);
    let light = 0, shade = 0;
    for (let i=0; i<colour.count; i++) {
      if (colour.getX(i) > 1) light++;
      if (colour.getX(i) < .55) shade++;
    }
    assert.ok(light > 0 && shade > 0);
    assert.ok(g.index!.count / 3 <= (thin ? 64 : 204));
  }
});
