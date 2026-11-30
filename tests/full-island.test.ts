import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Progression, FULL_ISLAND_LOCK, type ProgressState} from '../src/economy/Progression';
import {FullIsland, FULL_ISLAND} from '../src/economy/FullIsland';

function setup(cap = FULL_ISLAND.freeStage) {
 const state: ProgressState = {buildings: [], population: 2, food: 36, carved: 0, sandbox: false, milestones: new Set(), day: 0, cap};
 const p = new Progression(() => state);
 const build = (key: string, tier = 1) => { const b = {key, tier, complete: true} as any; state.buildings.push(b); return b; };
 /** Camp → Hamlet → Village, then everything Healthy village asks for. */
 const toGate = () => {
  build('hut'); p.record('harvest'); p.refresh();
  build('woodstore'); build('grainstore'); state.population = 6; state.day = 1; p.refresh();
  build('maizefarm'); build('home'); state.population = 10; state.day = 2; p.refresh();
 };
 return {state, p, build, toGate};
}

test('the first three stages are free; Healthy village waits for the Full Island', () => {
 const {p, toGate} = setup();
 assert.equal(p.requirement('hut'), '');
 assert.notEqual(p.requirement('stonemason'), FULL_ISLAND_LOCK, 'the stonemason opens at Skilled village, in the free game');
 toGate();
 assert.equal(p.stage, 3);
 assert.equal(p.waitingForUnlock, true);
 assert.equal(p.requirement('stonemason'), '');
 assert.equal(p.requirement('healer'), FULL_ISLAND_LOCK);
 assert.equal(p.requirement('palace'), FULL_ISLAND_LOCK);
 assert.equal(p.requirement('ancestoraltar'), FULL_ISLAND_LOCK);
 assert.match(p.summary, /unlock the Full Island/);
});

test('buying opens the stage the village has already earned', () => {
 const {state, p, toGate} = setup();
 toGate();
 assert.equal(p.stage, 3);
 state.cap = undefined;
 p.refresh();
 assert.equal(p.stage, 4);
 assert.equal(p.waitingForUnlock, false);
 assert.equal(p.requirement('healer'), '');
});

test('a save already past the gate keeps its buildings but builds nothing later until unlocked', () => {
 const {state, p} = setup();
 for (let s = 2; s <= 8; s++) state.milestones.add('progress:stage:' + s);
 assert.equal(p.stage, FULL_ISLAND.freeStage, 'the stage is held at Village');
 assert.equal(p.requirement('temple'), FULL_ISLAND_LOCK);
 state.cap = undefined;
 assert.equal(p.stage, 8, 'its earned stages come back once unlocked');
});

test('sandbox and god-mode islands are still behind the Full Island', () => {
 const {state, p} = setup();
 state.sandbox = true;
 assert.equal(p.requirement('palace'), FULL_ISLAND_LOCK);
 assert.equal(p.requirement('hut'), '');
 assert.equal(p.paywall('greattemple'), FULL_ISLAND_LOCK);
 assert.equal(p.upgradeRequirement({key: 'temple', tier: 1, complete: true} as any), FULL_ISLAND_LOCK);
 state.cap = undefined;
 assert.equal(p.requirement('palace'), '');
});

test('upgrades into later stages wait for the Full Island', () => {
 const {p} = setup();
 assert.equal(p.upgradeRequirement({key: 'stonemason', tier: 1, complete: true} as any), FULL_ISLAND_LOCK);
 assert.notEqual(p.upgradeRequirement({key: 'hut', tier: 1, complete: true} as any), FULL_ISLAND_LOCK, 'a hut becomes a home in the free game');
});

test('the browser edition cannot buy or claim it; testing can open it', () => {
 const fi = new FullIsland();
 assert.equal(fi.canBuy, false);
 assert.equal(fi.unlocked, false);
 assert.equal(fi.cap, FULL_ISLAND.freeStage);
 assert.equal(fi.locks(4), true);
 assert.equal(fi.locks(3), false);
 fi.tester = () => true;
 assert.equal(fi.unlocked, true);
 assert.equal(fi.cap, Infinity);
});

test('the app store’s answer opens and closes it', () => {
 const fi = new FullIsland();
 let changes = 0;
 fi.onChange = () => changes++;
 fi.apply({owned: true, price: '$3.99'});
 assert.equal(fi.unlocked, true);
 assert.equal(fi.price, '$3.99');
 fi.apply({owned: false});
 assert.equal(fi.unlocked, false, 'a refund closes it again');
 assert.ok(changes >= 2);
});

test('the browser edition explains where to buy it', async () => {
 const fi = new FullIsland();
 assert.match(await fi.buy(), /App Store/);
});
