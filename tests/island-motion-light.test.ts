import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Scene, Vector3 } from 'three';
import { IslanderRig } from '../src/entities/IslanderRig';
import { BI, BONES } from '../src/entities/glbPeople';
import { Lighting } from '../src/render/Lighting';
import { FireLights } from '../src/buildings/FireLights';

test('walk cycle raises a planted ankle on a slope without stretching the leg or tipping the sole', () => {
  const rig = Object.create(IslanderRig.prototype);
  const bones = BONES.map(() => new Matrix4());
  rig.W = bones;
  rig.groundAt = (x: number) => -.5 * x;
  bones[BI.thighL].makeTranslation(-.1, .9, 0);
  bones[BI.shinL].makeTranslation(-.1, .5, .1);
  bones[BI.footL].makeTranslation(-.1, .1, 0);
  bones[BI.footR].makeTranslation(.1, .35, 0);
  const at = (i: number) => new Vector3().setFromMatrixPosition(bones[i]);
  const leg = () => at(BI.thighL).distanceTo(at(BI.shinL)) + at(BI.shinL).distanceTo(at(BI.footL));
  const length = leg();
  rig.plantClip({ x: 0, y: 0, z: 0, floorY: null }, { ankle: .1 }, 1, 0);
  assert.ok(Math.abs(at(BI.footL).y - .15) < 1e-6);
  assert.ok(Math.abs(leg() - length) < 1e-6);
  assert.ok(Math.abs(bones[BI.footL].elements[5] - 1) < 1e-6);
  assert.equal(at(BI.footR).y, .35);
});

test('golden shadows soften and a wall torch projects its pool away from the building', () => {
  const light = new Lighting(new Scene(), 1024), origin = new Vector3();
  light.update(.4, origin, 40);
  const noon = light.sun.shadow.radius;
  light.update(.78, origin, 40);
  assert.ok(light.sun.shadow.radius > noon);
  const fires = new FireLights() as any;
  fires.layGlows([{ big: false, pos: new Vector3(1, 1, 0), ground: 0, outward: Math.PI / 2 }]);
  const pool = new Matrix4();
  fires.glow.getMatrixAt(0, pool);
  assert.ok(pool.elements[12] > 1 && Math.abs(pool.elements[14]) < 1e-6);
});
