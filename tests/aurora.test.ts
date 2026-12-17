import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auroraStrength } from '../src/render/SkyBodies';
import { WORLD } from '../src/config';

test('the northern lights keep the same night across midnight and fade before dawn', () => {
  for (const seed of [WORLD.islandSeed, 42, 123]) {
    let count = 0;
    for (let day = 0; day < 40; day++) {
      const glow = (t: number) => auroraStrength(seed, day, t);
      assert.equal(glow(.4), 0);
      assert.equal(glow(.81), 0);
      assert.equal(glow(.17), 0);
      assert.equal(glow(.9999), auroraStrength(seed, day + 1, 0));
      if (glow(.96)) {
        assert.ok(glow(.89) > 0 && glow(.89) < 1);
        count++;
      }
    }
    assert.equal(count, 10);
  }
});
