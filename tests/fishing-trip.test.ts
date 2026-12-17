import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { Boats } from '../src/entities/Boats';
import { Colony } from '../src/ai/Colony';
import { Economy } from '../src/economy/Economy';
import { JETTY } from '../src/config';
import { catchFactor } from '../src/buildings/foodUpgrades';

function trip(sail = false) {
  const eco = new Economy();
  eco.foodCap = 500;
  const crew = { gender: 'm', hidden: true, home: 4, carry: null };
  const jetty = { id: 3, key: 'jetty', tier: 0, complete: true, boats: [1], door: {x: 3, z: 5} };
  const home = { key: 'fishhut', complete: true, tier: 0 };
  const school = { x: 5, z: 8, stock: 30 };
  const boat = { id: 1, jetty: 3, x: 1, z: 1, speed: 0, heading: 0, sail, crew, school, catch: 0,
    state: 'netting', onTrip: true, timer: .1, fishTime: 0, rippleT: 5, rower: new Group(), seats: { m: { stroke() {} } }, net: Object.assign(new Group(), { update() {} }), paddlePhase: 0 };
  let harvests = 0;
  const fleet = Object.assign(Object.create(Boats.prototype), {
    bld: { byId: (id: number) => id === 3 ? jetty : home, recordProgress: () => harvests++ },
    colony: { disembark: Colony.prototype.disembark, eco, hooks: {}, releaseTask() {} },
    station: () => boat, move() {}, ride() {}, sfx() {}, waterPath: () => [],
    berth: () => ({x: 1,z: 1,out: 0,approach: {x:1,z:1}}), berthStep: () => true,
  });
  const step = (dt: number) => fleet.step(boat, {}, dt, 1, []);
  const land = () => { step(.1); step(.1); assert.equal(boat.state, 'unloading'); };
  return { step, land, boat, crew, jetty, home, eco, school, fleet, harvests: () => harvests };
}

test('a full net turns home early and credits food once at the jetty, with no duplicate carrier', () => {
  for (const sail of [false, true]) {
    const t = trip(sail), before = t.eco.food;
    const capacity = Math.floor(JETTY.catchPerTrip * (sail ? 1.5 : 1));
    t.boat.catch = capacity - 1;
    t.boat.fishTime = 80;
    t.step(.2);
    assert.equal(t.boat.state, 'return');
    assert.equal(t.school.stock, 29);
    t.land();
    t.step(1);
    assert.equal(t.crew.hidden, true);
    assert.equal(t.eco.food, before);
    t.step(1.3);
    t.step(10);
    assert.equal(t.crew.hidden, false);
    assert.equal(t.crew.carry, null);
    assert.equal(t.eco.food, before + capacity);
    assert.equal(t.boat.catch, 0);
    assert.equal(t.harvests(), 1);
  }
});

test('the last partial haul protects the school reserve, applies upgrades and respects storage', () => {
  for (const space of [3, 200]) {
    const t = trip(), before = t.eco.food;
    t.eco.foodCap = before + space;
    t.jetty.tier = t.home.tier = 3;
    t.boat.catch = 19;
    t.school.stock = 3;
    t.step(.2);
    assert.equal(t.school.stock, 2);
    t.land();
    t.step(3);
    assert.equal(t.eco.food, before + Math.min(space, Math.round(20 * catchFactor(t.jetty as any, t.home as any))));
  }
});

test('a storm abandons the open cast and only lands fish already caught', () => {
  for (const fish of [0, 6]) {
    const t = trip(), before = t.eco.food;
    t.boat.catch = fish;
    t.fleet.storm = true;
    t.step(.1);
    t.step(.1);
    t.step(3);
    assert.equal(t.school.stock, 30);
    assert.equal(t.eco.food, before + fish);
    assert.equal(t.harvests(), fish ? 1 : 0);
  }
});

test('the splash waits for water contact and only fires once per throw', () => {
  const t = trip();
  t.boat.fishTime = 90;
  let contacts = 0;
  t.fleet.netSplash = () => contacts++;
  t.fleet.cast(t.boat);
  t.boat.rippleT = 5;
  t.step(1.5);
  assert.equal(contacts, 0);
  t.step(.2);
  t.step(.2);
  assert.equal(contacts, 1);
});
