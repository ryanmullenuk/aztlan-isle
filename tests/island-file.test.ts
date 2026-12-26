import { test } from 'node:test';
import assert from 'node:assert/strict';
import { islandFile, parseIslandFile, MAX_ISLAND_FILE_BYTES } from '../src/world/IslandFile';
import { serialize } from '../src/world/Save';
import { makeIslander } from '../src/entities/Islander';
import { WORLD } from '../src/config';

function snapshot() {
  const n = WORLD.size ** 2;
  const world = { seed: WORLD.islandSeed, layer: new Int8Array(n).fill(3),
    sandy: new Float32Array(n), forest: new Float32Array(n), rocky: new Float32Array(n), wear: new Float32Array(n),
    path: new Uint8Array(n), bridge: new Uint8Array(n), canal: new Uint8Array(n) };
  world.layer[12] = 7; world.path[43] = 1;
  const person = makeIslander(1, 'Test', 'f', 3, 5, () => 0.5, false);
  person.warrior = 'eagle';
  person.greatTemplePrayer = 145.5;
  return serialize({ world, veg: { plants: [{ state: 1, marked: true, growth: 0.5, amount: 2, fruit: 1 }], serializePlanted: () => [], serializeLogs: () => [] },
    time: { elapsed: 400, day: 2, t: 0.4, speed: 2 }, rig: { goal: { x: 4, z: 5, dist: 30, yaw: 1 } },
    eco: { res: { wood: 20, stone: 30, grain: 40, fruit: 50, meat: 60, fish: 70, belief: 80 } },
    milestones: new Set(['firstHut']), stats: { sculpted: 2, marked: 1, boats: 0 }, powers: { state: 'rain' },
    buildings: { list: [{ id: 8, key: 'home', cx: 50, cz: 50, rot: 0, complete: true, progress: 1,
      tier: 2, upgrading: false, growth: 0, stock: 0, boats: [], blessTimer: 0 }] },
    colony: { list: [person], savePos: (i: any) => ({ x: i.x, z: i.z }) },
    islandName: 'My island', wildlife: { schools: [{ stock: 4.2 }], animals: { serialize: () => [[1, 4, 5, -1, 0]] } },
    dogs: { serialize: () => [], founded: false },
  } as any);
}

test('current save survives sharing, including buildings, terrain, islanders and resources', async () => {
  const saved = snapshot();
  const file = islandFile(saved);
  const restored = parseIslandFile(await file.text());
  assert.deepEqual(restored, saved);
  restored.buildings[0].tier = 3;
  assert.equal(saved.buildings[0].tier, 2, 'recipient has an independent copy');
  assert.ok(file.name.endsWith('.aztlan.json'));
});

test('village priorities survive island sharing and older files remain valid', async () => {
  for (const priority of ['balanced', 'food', 'materials', 'construction'] as const) {
    const saved = snapshot(); saved.villagePriority = priority;
    assert.equal(parseIslandFile(await islandFile(saved).text()).villagePriority, priority);
  }
  const old = snapshot(); delete old.villagePriority;
  assert.equal(parseIslandFile(await islandFile(old).text()).villagePriority, undefined);
  const invalid = JSON.parse(await islandFile(snapshot()).text()); invalid.save.villagePriority = 'unknown';
  assert.throws(() => parseIslandFile(JSON.stringify(invalid)));
});

test('bad files and unsupported versions are rejected', async () => {
  const original = JSON.parse(await islandFile(snapshot()).text());
  for (const mutate of [
    (d: any) => { d.version = 99; },
    (d: any) => { d.save.seed = 1; },
    (d: any) => { d.save.world.layer = 'broken'; },
    (d: any) => { d.save.buildings[0].key = 'unknown'; },
    (d: any) => { d.save.islanders[0].name = '<img src=x onerror=alert(1)>'; },
    (d: any) => { d.save.buildings.push(d.save.buildings[0]); },
    (d: any) => { d.save.dogs = [[1]]; },
  ]) {
    const d = structuredClone(original); mutate(d);
    assert.throws(() => parseIslandFile(JSON.stringify(d)));
  }
  assert.throws(() => parseIslandFile('{"__proto__":{}}'));
  assert.throws(() => parseIslandFile('x'.repeat(MAX_ISLAND_FILE_BYTES + 1)));
  assert.throws(() => parseIslandFile('not JSON'));
});

test('transient islander state from a file is not assigned into the running simulation', async () => {
  const d = JSON.parse(await islandFile(snapshot()).text());
  d.save.islanders[0].task = { kind: 'invalid' };
  assert.equal(parseIslandFile(JSON.stringify(d)).islanders[0].task, undefined);
});


test('Great Temple and retained prayer progress survive a shared island file', async () => {
  const save = snapshot();
  save.buildings[0].key = 'greattemple'; save.buildings[0].tier = 1;
  const restored = parseIslandFile(await islandFile(save).text());
  assert.equal(restored.buildings[0].key, 'greattemple');
  assert.equal(restored.islanders[0].greatTemplePrayer, 145.5);
  const invalid = JSON.parse(await islandFile(save).text());
  invalid.save.islanders[0].greatTemplePrayer = 300;
  assert.throws(() => parseIslandFile(JSON.stringify(invalid)));
});

test('market deliveries and market keeper assignments survive a shared island file',async()=>{
 const save=snapshot();save.buildings[0].key='market';save.buildings[0].tier=1;save.buildings[0].marketStock={wood:16,grain:8};save.islanders[0].role='merchant';
 const restored=parseIslandFile(await islandFile(save).text());
 assert.deepEqual(restored.buildings[0].marketStock,{wood:16,grain:8});assert.equal(restored.islanders[0].role,'merchant');
 const invalid=JSON.parse(await islandFile(save).text());invalid.save.buildings[0].marketStock.wood=33;
 assert.throws(()=>parseIslandFile(JSON.stringify(invalid)));
});

test('new character appearances survive sharing and unsupported appearance values are rejected',async()=>{
 const save=snapshot();save.islanders[0].appearance='flower';
 const restored=parseIslandFile(await islandFile(save).text());assert.equal(restored.islanders[0].appearance,'flower');
 const bad=JSON.parse(await islandFile(save).text());bad.save.islanders[0].appearance='invalid';assert.throws(()=>parseIslandFile(JSON.stringify(bad)));
});


test('progression mode, achievements and monument phase payments survive sharing', async () => {
  const save=snapshot();save.progression={prayer:145,sandbox:false};
  save.milestones.push('progress:stage:5','progress:mason:2');
  save.buildings[0].key='greattemple';save.buildings[0].monumentPaid=2;
  const restored=parseIslandFile(await islandFile(save).text());
  assert.deepEqual(restored.progression,save.progression);assert.equal(restored.buildings[0].monumentPaid,2);
  assert.ok(restored.milestones.includes('progress:mason:2'));
  for(const invalid of [{prayer:-1,sandbox:false},{prayer:301,sandbox:false},{prayer:0,sandbox:'yes'}]) {
    const bad=JSON.parse(await islandFile(save).text());bad.save.progression=invalid;
    assert.throws(()=>parseIslandFile(JSON.stringify(bad)));
  }
});


test('boat workshop research and the chosen boats survive shared saves',async()=>{
 const save=snapshot();save.buildings[0].key='boatworkshop';save.buildings[0].tier=2;
 const workshop=parseIslandFile(await islandFile(save).text());assert.equal(workshop.buildings[0].tier,2);
 save.buildings[0].key='jetty';save.buildings[0].tier=1;save.buildings[0].boats=2;
 save.buildings[0].boatSails=[false,true];save.buildings[0].boatBuild=12;save.buildings[0].boatSail=true;
 const jetty=parseIslandFile(await islandFile(save).text());assert.deepEqual(jetty.buildings[0].boatSails,[false,true]);
 assert.equal(jetty.buildings[0].boatBuild,12);assert.equal(jetty.buildings[0].boatSail,true);
 const bad=JSON.parse(await islandFile(save).text());bad.save.buildings[0].boatSails=[true];
 assert.throws(()=>parseIslandFile(JSON.stringify(bad)));
});

test('encounter cooldown and notification preference round-trip without changing old saves',async()=>{
 const saved=snapshot();saved.encounters={remaining:240,lastKind:'dolphin',lastBoat:'canoe-1',boatRemaining:830,speciesRemaining:530};saved.wildlifeAlerts=false;
 const restored=parseIslandFile(await islandFile(saved).text());assert.deepEqual(restored.encounters,saved.encounters);assert.equal(restored.wildlifeAlerts,false);
 for(const invalid of [{...saved.encounters,remaining:-1},{...saved.encounters,lastKind:'shark'},{...saved.encounters,boatRemaining:1000}])assert.throws(()=>parseIslandFile(JSON.stringify({format:'aztlan-isle',version:1,save:{...saved,encounters:invalid}})));
 delete saved.encounters;delete saved.wildlifeAlerts;assert.deepEqual(parseIslandFile(await islandFile(saved).text()),saved);
});

test('families, skills and livestock born in pens survive island sharing', async () => {
  const saved = snapshot();
  Object.assign(saved.islanders[0], { spouse: 12, grief: { name: 'Itzel', left: 40 }, skilled: true, teacher: 'Citlali', taught: 2, lifeLeft: 900, lastFamilyGather: 10, lastHallVisit: 20 });
  saved.animals = [[1, 4, 5, -1, 0], [1, -15.3, 17.7, 9, 0, 2]];
  assert.deepEqual(parseIslandFile(await islandFile(saved).text()), saved);
  for (const bad of [{ grief: { name: '<b>', left: 1 } }, { teacher: '<b>' }, { spouse: 'x' }, { lifeLeft: 'x' }]) {
    const copy = JSON.parse(await islandFile(saved).text()); Object.assign(copy.save.islanders[0], bad);
    assert.throws(() => parseIslandFile(JSON.stringify(copy)));
  }
});
