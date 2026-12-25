import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vegetation, PlantState } from '../src/vegetation/Vegetation';
import { Color, Vector3 } from 'three';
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


test('wild blossom tint excludes garden trees and stumps and survives detail changes', () => {
  const veg = Object.create(Vegetation.prototype);
  veg.baseCount = 1;
  const p = { id: 0, kind: 'broadleaf', variant: 1, rot: 0.1, state: PlantState.Alive, x: 0, y: 0, z: 0 };
  const tint = (key: string) => veg.tint(p, key, new Color()).b;
  assert.ok(tint('broadleaf1') > 1.5);
  assert.ok(tint('stump') < 1.5);
  veg.baseCount = 0;
  assert.ok(tint('broadleaf1') < 1.5);
  veg.baseCount = 1;
  veg.plants = [p];
  veg.fine = new Map([['broadleaf1', { ids: [] }]]);
  veg.world = { N: 64 };
  veg.C = 4;
  veg.chunks = new Map([['broadleaf1|0', {
    def: { key: 'broadleaf1', mid: true }, center: new Vector3(), ids: [0],
  }]]);
  veg.nearIds = new Set();
  const close = (d: number) => {
    veg.pickNear(new Vector3(d, 0, 0), 10);
    return veg.nearIds.has(0);
  };
  assert.deepEqual([9.7, 9, 9.7, 10.1, 9.7].map(close), [false, true, true, false, false]);
  assert.ok(tint('broadleaf1') > 1.5);
});
