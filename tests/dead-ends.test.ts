import {test} from 'node:test';
import assert from 'node:assert/strict';
import {World} from '../src/world/World';
import {generateIsland, LATEST_GEN} from '../src/world/generator';
import {growIslets} from '../src/world/islets';
import {shapeWaterfall} from '../src/world/waterfallSite';
import {finishSwamps} from '../src/world/swamp';
import {BUILDINGS, JAGUARS, JETTY, WORLD} from '../src/config';
import {Bathing} from '../src/ai/Bathing';
import {Pathfinder} from '../src/ai/Pathfinder';
import {Reach} from '../src/ai/Reach';
import {Colony} from '../src/ai/Colony';
import {BuildingSystem} from '../src/buildings/Buildings';
import {Jaguars} from '../src/entities/Jaguars';
import {TradeFleet} from '../src/entities/Trade';
import {Raids} from '../src/economy/Raids';
import {Game} from '../src/Game';

const w = new World();
generateIsland(w, WORLD.islandSeed, 'classic', LATEST_GEN); growIslets(w); shapeWaterfall(w); finishSwamps(w);
const reach = new Reach(w);

test('every swim ends on ground with a way home, and people left on a ledge are brought back', () => {
 const spots = new Bathing({world: w, people: () => [], walkTo: () => {}, fair: () => true, swam: () => {}}).swimSpots();
 assert.ok(spots.length > 5);
 const path = new Pathfinder(w), home = {x: w.meadow.x, z: w.meadow.z};
 assert.ok(!reach.pocket(home.x, home.z));
 for (const s of spots) assert.ok(!reach.pocket(s.ex, s.ez), `${s.ex},${s.ez}`);
 for (const s of spots) if (reach.at(s.ex, s.ez) === reach.at(home.x, home.z)) assert.ok(path.find(s.ex, s.ez, home.x, home.z, {requireGoal: true, goalRadius: 1, maxIterations: 1e6}), `no way home from ${s.ex},${s.ez}`);
 // The bank under the waterfall where swimmers were trapped.
 assert.ok(reach.pocket(-54.5, -14.5));
 const g = Object.create(Game.prototype) as any, stuck = {x: -54.5, z: -14.5, y: 0}, fine = {x: home.x + 2, z: home.z, y: 0};
 g.world = w; g.buildings = {list: [{key: 'campfire', door: home}]}; g.colony = {list: [stuck, fine]};
 g.freeStranded();
 assert.equal(reach.at(stuck.x, stuck.z), reach.at(home.x, home.z)); assert.ok(Math.hypot(stuck.x + 54.5, stuck.z + 14.5) < 15, 'no further than needed');
 assert.deepEqual([fine.x, fine.z], [home.x + 2, home.z]);
});

test('jetties, boat workshops and market landings only count the sea, not the inland lake', () => {
 let lake = 0;
 const b = Object.create(BuildingSystem.prototype) as any; b.world = w;
 for (let z = 4; z < w.N - 4; z += 1) for (let x = 4; x < w.N - 4; x += 1) for (let r = 0; r < 4; r++) {
  if (b.jettyWater(x, z, r) >= JETTY.length - 2) {
   let sea = false;
   for (let dz = -7; dz <= 8; dz++) for (let dx = -7; dx <= 8; dx++) if (w.inBounds(x + dx, z + dz) && w.isSea(w.idx(x + dx, z + dz))) sea = true;
   assert.ok(sea);
  }
 }
 for (let i = 0; i < w.N * w.N; i++) if (w.layer[i] <= 0 && !w.isSea(i)) lake++;
 assert.ok(lake > 20, 'the island has a lake to get wrong');
 const t = Object.create(TradeFleet.prototype) as any; t.world = w; t.boats = {open: (x: number, z: number) => { const i = w.cellIndexAt(x, z); return i >= 0 && w.layer[i] <= 0; }};
 const at = t.marketLanding({x: -10.5, z: 27.5});
 assert.ok(at && w.isSeaAt(at.approach.x, at.approach.z));
});

test('a jaguar gives up on prey it cannot reach, and one cut off from its den gets home', () => {
 const J = new Jaguars(w) as any, prey: any = {id: 1, x: -54.5, z: -14.5, hidden: false, sleeping: false, safe: false};
 J.hooks = {villagers: () => [prey], byId: () => prey, alarm: () => {}, maul: () => {}, godMode: () => false, danger: () => {}, sfx: () => {}, arrived: () => {}, inVillage: () => false};
 const j = J.list[0]; J.list.length = 1;
 Object.assign(j, {x: prey.x + 5, z: prey.z, state: 'charge', target: 1, noticed: true, chargeT: 0});
 // Hold it at the pool's edge, as the cliff does.
 for (let t = 0; t < JAGUARS.chargeTime + 2 && j.state === 'charge'; t += 0.1) { J.update(0.1, false, {x: 0, z: 0}); if (j.state === 'charge') { j.x = prey.x + 5; j.z = prey.z; } }
 assert.equal(j.state, 'retreat');
 for (let t = 0; t < JAGUARS.homeTime * 2 + 2 && j.state === 'retreat'; t += 0.1) { J.update(0.1, false, {x: 0, z: 0}); if (j.state === 'retreat' && Math.hypot(j.x - j.den.x, j.z - j.den.z) > 1) { j.x = prey.x + 5; j.z = prey.z; } }
 assert.notEqual(j.state, 'retreat'); assert.ok(Math.hypot(j.x - j.den.x, j.z - j.den.z) < j.den.r + 2);
});

test('miners go further afield once the nearby rocks are gone, without searching every moment', () => {
 const c = Object.create(Colony.prototype) as any; let looks = 0;
 const rocks = [{id: 1, x: 90, z: 0}, {id: 2, x: 70, z: 10}, {id: 3, x: 400, z: 0}];
 c.clock = 100; c.farRockAt = -1; c.blacklist = new Map(); c.veg = {plants: rocks, isMineable: () => { looks++; return true; }};
 assert.equal(c.farRock({x: 0, z: 0}).id, 2);
 c.veg.plants = [rocks[2]]; assert.equal(c.farRock({x: 0, z: 0}), null);
 looks = 0; c.veg.plants = rocks; assert.equal(c.farRock({x: 0, z: 0}), null); assert.equal(looks, 0);
 c.clock = 131; assert.equal(c.farRock({x: 0, z: 0}).id, 2);
});

test('advice names only what the village can build', () => {
 const locked = new Set(['healer', 'warroom', 'watchtower']), bld = {constructionRequirement: (k: string) => (locked.has(k) ? 'locked' : '')};
 const c = Object.create(Colony.prototype) as any; c.bld = bld; c.healers = () => [];
 const r = Object.create(Raids.prototype) as any; r.game = {buildings: bld};
 assert.match(c.careNote({conditionT: 3600}), /Healing Rain.*60 minutes/);
 assert.doesNotMatch(r.advice(), /watchtower|warrior/i);
 locked.clear();
 assert.match(c.careNote({conditionT: 3600}), /Healing Centre/);
 assert.ok(r.advice().includes(BUILDINGS.warroom.name) && /watchtower/.test(r.advice()));
});

test('an island where everyone has died still gets settlers', () => {
 const g = Object.create(Game.prototype) as any; let sent = 0;
 Object.assign(g, {settlerTimer: 0, rng: {next: () => 0.5}, eco: {food: 0}, ui: {toast() {}}, colony: {list: []},
  buildings: {hasCampfire: true, freeBeds: 0, of: () => [{x: 0, z: 0}]}, boats: {arriving: 0, sendSettlers: () => { sent++; return {x: 0, z: 0}; }}});
 g.updateSettlers(1); assert.equal(sent, 1);
 g.settlerTimer = 0; g.colony.list = [{child: false}]; g.updateSettlers(1); assert.equal(sent, 1, 'a living village still needs beds and food');
});
