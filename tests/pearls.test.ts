import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Economy} from '../src/economy/Economy';
import {POWERS} from '../src/config';
import {PearlShop, PEARL_PACKS, PEARL_BONUS} from '../src/economy/PearlShop';

test('powers and miracles take Belief, or pearls when Belief runs short or pearls are chosen', () => {
 const eco = new Economy();
 eco.res.belief = 100; eco.goods.pearls = 10;
 assert.deepEqual(eco.priceOf(POWERS.bless.cost, POWERS.bless.pearls), {kind: 'belief', n: 30});
 eco.preferPearls = true;
 assert.deepEqual(eco.payPower(POWERS.bless.cost, POWERS.bless.pearls), {kind: 'pearls', n: 4});
 assert.equal(eco.goods.pearls, 6);
 assert.equal(eco.res.belief, 100);
 eco.preferPearls = false; eco.res.belief = 10;
 assert.deepEqual(eco.payPower(POWERS.rain.cost, POWERS.rain.pearls), {kind: 'pearls', n: 5}, 'too little Belief: pearls instead');
 assert.equal(eco.payPower(POWERS.calm.cost, POWERS.calm.pearls), null, 'neither is enough');
 assert.equal(eco.goods.pearls, 1);
});

test('every power and miracle has a pearl price of about one pearl to eight Belief', () => {
 const prices = [POWERS.bless, POWERS.rain, POWERS.calm, ...Object.values(POWERS.miracles).filter((m): m is {cost: number; pearls: number} => typeof m === 'object' && 'pearls' in m)];
 assert.equal(prices.length, 9);
 for (const p of prices) assert.ok(p.cost / p.pearls >= 7 && p.cost / p.pearls <= 9.5, `${p.cost} Belief vs ${p.pearls} pearls`);
});

test('every pack really holds its 25% bonus', () => {
 for (const p of PEARL_PACKS) assert.equal(p.pearls, Math.round(p.base * (1 + PEARL_BONUS)));
});

test('a bought pack is added once, then finished; it waits until the island is ready', async () => {
 const shop = new PearlShop();
 let pearls = 0;
 shop.credit = (n) => { pearls += n; return true; };
 const sent: unknown[] = [];
 (globalThis as any).window = {webkit: {messageHandlers: {store: {postMessage: async (m: any) => { sent.push(m); return {}; }}}}};
 const store = new Map<string, string>();
 (globalThis as any).localStorage = {getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }};
 try {
  const medium = PEARL_PACKS[1];
  shop.receive({grants: [{tx: 'a1', product: medium.id}]});
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(pearls, 0, 'not before the island is loaded');
  shop.start();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(pearls, medium.pearls);
  assert.ok(sent.some((m: any) => m.cmd === 'finish' && m.tx === 'a1'));
  shop.receive({grants: [{tx: 'a1', product: medium.id}]});
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(pearls, medium.pearls, 'never credited twice');
 } finally {
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
 }
});
