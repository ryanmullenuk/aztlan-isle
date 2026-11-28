import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraLayout } from '../src/ui/cameraCorner';

test('ordinary iPhones keep their side margins: the controls stay inside the safe area', () => {
  // Upright: the camera is in the top margin; on its side, equal margins left and right.
  assert.deepEqual(cameraLayout({ t: 59, r: 0, b: 34, l: 0 }, 393, 852), { edgeL: 0, edgeR: 0, corner: null, drop: 0 });
  assert.deepEqual(cameraLayout({ t: 0, r: 59, b: 21, l: 59 }, 852, 393), { edgeL: 59, edgeR: 59, corner: null, drop: 0 });
  // A desktop browser: no margins at all.
  assert.deepEqual(cameraLayout({ t: 0, r: 0, b: 0, l: 0 }, 1440, 900), { edgeL: 0, edgeR: 0, corner: null, drop: 0 });
});

test('the iPhone Duo closed: the camera is in a corner, so only that corner makes room and the rest uses the full width', () => {
  const upright = cameraLayout({ t: 0, r: 96, b: 20, l: 0 }, 466, 678);
  assert.equal(upright.corner, 'tr');
  assert.equal(upright.edgeR, 0, 'the whole right side was pushed in, putting the bottom bar off-centre');
  assert.ok(upright.drop >= 66, `the top-right buttons (dropped ${upright.drop}) would sit on the camera hole (down to ~65pt)`);
  // Turned: the camera moves round the corners.
  assert.equal(cameraLayout({ t: 0, r: 0, b: 20, l: 96 }, 678, 466).corner, 'tl');
  assert.equal(cameraLayout({ t: 0, r: 96, b: 20, l: 0 }, 678, 466).corner, 'br');
  assert.equal(cameraLayout({ t: 0, r: 0, b: 20, l: 96 }, 466, 678).corner, 'bl');
});
