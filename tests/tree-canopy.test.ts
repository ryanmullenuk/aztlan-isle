import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FINE } from '../src/vegetation/detail';
import { treeGeometry } from '../src/vegetation/models';

test('jungle trees keep broad crowns within the original triangle budgets at each distance', () => {
  const previous = FINE.on;
  try {
    // Production seeds and per-model near, middle and far budgets.
    for (const [variant, ...budget] of [
      [0, 2834, 1376, 272], [1, 3662, 1680, 308], [4, 3934, 2016, 396],
      [5, 5226, 2470, 476], [6, 4898, 2272, 396],
    ]) {
      for (const [level, limit] of budget.entries()) {
        FINE.on = level === 0;
        const geometry = treeGeometry(variant, level === 2, 21 + variant);
        const { position, aVeg } = geometry.attributes;
        const label = `tree ${variant}, detail ${level}`;
        assert.ok((geometry.index?.count ?? position.count) <= limit * 3, label);
        let left = Infinity, right = -Infinity, undergrowth = false;
        for (let i = 0; i < position.count; i++) {
          if (aVeg.getY(i) < 0.9) continue;
          if (position.getY(i) < 1) {
            undergrowth = true;
            continue;
          }
          left = Math.min(left, position.getX(i));
          right = Math.max(right, position.getX(i));
        }
        assert.ok(right - left > 2.3, label);
        if (level < 2) assert.ok(undergrowth, label);
        geometry.dispose();
      }
    }
  } finally {
    FINE.on = previous;
  }
});
