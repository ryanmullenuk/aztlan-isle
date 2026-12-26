import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../src/Game';
import {BuildingSystem as Buildings} from '../src/buildings/Buildings';
import {Economy} from '../src/economy/Economy';
import {PearlShop, PEARL_PACKS} from '../src/economy/PearlShop';
import {BUILDINGS, SAVE, WORLD} from '../src/config';
import {pearlsInSave, readSave, PEARL_CARRY_KEY} from '../src/world/Save';

const settle = () => new Promise((r) => setTimeout(r, 0));
function storage() {
 const store = new Map<string, string>();
 (globalThis as any).localStorage = {getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }};
 return store;
}

test('a bought pack that cannot be saved is not finished, and is added when offered again', async () => {
 storage();
 const g = Object.create(Game.prototype) as any;
 g.eco = {goods: {pearls: 500}};
 let canSave = false, held = 0;
 g.saveHandler = () => canSave;
 const sent: any[] = [];
 (globalThis as any).window = {webkit: {messageHandlers: {store: {postMessage: async (m: any) => { sent.push(m); return {}; }}}}};
 try {
  const shop = new PearlShop(), pack = PEARL_PACKS[2], grant = {grants: [{tx: 't9', product: pack.id}]};
  shop.credit = (n) => g.addSavedPearls(n);
  shop.onHeld = () => { held++; };
  shop.start();
  shop.receive(grant); await settle();
  assert.equal(g.eco.goods.pearls, 500, 'no pearls that would vanish on the next launch');
  assert.equal(held, 1);
  assert.equal(sent.length, 0, 'the App Store must keep the transaction');
  canSave = true;
  shop.receive(grant); await settle();
  assert.equal(g.eco.goods.pearls, 500 + pack.pearls);
  assert.deepEqual(sent, [{cmd: 'finish', tx: 't9'}]);
 } finally { delete (globalThis as any).window; delete (globalThis as any).localStorage; }
});

test('pearls carried to a new island wait until they can be saved', () => {
 const store = storage(); store.set(PEARL_CARRY_KEY, '70');
 const g = Object.create(Game.prototype) as any;
 g.eco = {goods: {pearls: 0}};
 g.saveHandler = () => false; g.carryPearls();
 assert.equal(g.eco.goods.pearls, 0); assert.equal(store.get(PEARL_CARRY_KEY), '70');
 g.saveHandler = () => true; g.carryPearls(); g.carryPearls();
 assert.equal(g.eco.goods.pearls, 70, 'added once'); assert.equal(store.has(PEARL_CARRY_KEY), false);
 delete (globalThis as any).localStorage;
});

test('loading an island never leaves the player with fewer pearls', () => {
 const store = storage();
 for (const [inFile, held, want] of [[450, 950, 950], [950, 450, 950], [undefined, 12, 12]] as const) {
  const g = Object.create(Game.prototype) as any;
  g.eco = {goods: {pearls: held}}; g.reloadIsland = () => {};
  g.importIsland({goods: inFile === undefined ? undefined : {pearls: inFile, herbs: 3}});
  const goods = JSON.parse(store.get(SAVE.key)!).goods;
  assert.equal(goods.pearls, want);
  if (inFile !== undefined) assert.equal(goods.herbs, 3);
 }
 delete (globalThis as any).localStorage;
});

test('a damaged save is reported instead of being replaced, and its pearls can be rescued', () => {
 const store = storage();
 assert.equal(readSave(WORLD.islandSeed), null, 'no save: a new island');
 const raw = JSON.stringify({v: 1, seed: WORLD.islandSeed, goods: {herbs: 2, pearls: 712.4}, tail: 'x'.repeat(50)});
 store.set(SAVE.key, raw);
 assert.equal(readSave(WORLD.islandSeed)?.v, 1);
 store.set(SAVE.key, raw.slice(0, -20));
 assert.throws(() => readSave(WORLD.islandSeed), /damaged/);
 assert.equal(pearlsInSave(raw), 712);
 assert.equal(pearlsInSave(raw.slice(0, -20)), 712);
 assert.equal(pearlsInSave('{"v":1'), 0);
 delete (globalThis as any).localStorage;
});

test('upgrading a hut shows the price it charges and never loses the hut', () => {
 const eco = new Economy(), b: any = {id: 1, key: 'hut', cx: 5, cz: 5, layer: 3, tier: 1, complete: true, def: BUILDINGS.hut, residents: []};
 const v = Object.create(Buildings.prototype) as any;
 v.counts = {n: -1, id: -1, at: 0, by: new Map()}; v.nextId = 9; v.eco = eco; v.earnedWorkshopTier = () => 4;
 v.list = [b, ...Array.from({length: 5}, (_, i) => ({id: i + 2, key: 'home', complete: true}))];
 v.world = {inBounds: () => true, idx: () => 0, occ: [0], layer: [3], riverY: [NaN]};
 let removed = 0, placed = 0;
 v.remove = () => { removed++; }; v.place = () => { placed++; return {}; };
 const base = BUILDINGS.home.cost, price = v.costFor('home');
 assert.ok(price.wood > base.wood, 'the fifth house costs more');
 eco.res.wood = base.wood; eco.res.stone = base.stone; eco.res.belief = base.belief; eco.goods.carvedstone = base.carvedStone ?? 0;
 assert.deepEqual(v.canUpgrade(b).cost, price);
 assert.equal(v.upgrade(b), null); assert.equal(removed, 0, 'the hut stays');
 eco.res.wood = price.wood; eco.res.stone = price.stone; eco.res.belief = price.belief; eco.goods.carvedstone = price.carvedStone ?? 0;
 v.upgrade(b); assert.equal(removed, 1); assert.equal(placed, 1);
});

test('refunded pearl packs are never handed to the game', () => {
 const swift = readFileSync(new URL('../ios/App/App/IslandStore.swift', import.meta.url), 'utf8');
 assert.equal(swift.match(/revocationDate != nil \{ await t(ransaction)?\.finish\(\)/g)?.length, 2);
});
