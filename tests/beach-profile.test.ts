import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beachHeight } from '../src/terrain/BeachProfile';

test('beach contours wander along either axis and taper without inverting the shore slope', () => {
  for (const axis of [true, false]) {
    const heights = [];
    for (let i = -20; i <= 20; i++) {
      const sample = (h: number) => beachHeight(axis ? i : 0, axis ? 0 : i, h);
      heights.push(sample(0));
      for (const h of [-1, -0.27, 0.27, 1]) assert.equal(sample(h), h);
      for (let j = -27; j < 27; j++) assert.ok(sample(j / 100) < sample((j + 1) / 100));
    }
    assert.ok(Math.max(...heights) - Math.min(...heights) > 0.12);
  }
});
