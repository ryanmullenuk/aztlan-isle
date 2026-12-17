import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOLCANO, Volcano, VolcanoCycle, volcanoRockGeometry, volcanoSurface } from '../src/entities/Volcano';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { growIslets } from '../src/world/islets';
import { WORLD } from '../src/config';

/** A seed whose first stirring ends in lava (most only smoke), stirring after 150 s like the old cycle. */
const LAVA = (() => { for (let s = 1; ; s++) if (new VolcanoCycle(s).erupts) return s; })();
const lavaCycle = (seed = LAVA) => { const v = new VolcanoCycle(seed); v.remaining = 150; return v; };
/** Point a placed volcano's cycle at a stirring that erupts, 150 s away. */
const toLava = (v: Volcano) => { while (!v.state.erupts) v.state.cycle++; v.state.remaining = 150; };

test('smoke precedes eruption and cooling leads to a dormant interval', () => {
  const v = lavaCycle();
  v.update(150); assert.equal(v.phase, 'smoking');
  v.update(299); assert.equal(v.phase, 'smoking');
  v.update(1); assert.equal(v.phase, 'erupting');
  v.update(65); assert.equal(v.phase, 'cooling');
  v.update(25); assert.equal(v.phase, 'dormant');
  assert.ok(v.remaining >= 900 && v.remaining <= 2100);
});
test('Calm charges only active volcanoes and cannot reward repeated clicks', () => {
  const v = lavaCycle(); let spent = 0;
  assert.equal(v.calm(c => { spent += c; return true; }), false);
  v.update(150);
  assert.equal(v.calm(() => false), false); assert.equal(v.phase, 'smoking');
  assert.equal(v.calm(c => { spent += c; return true; }), true);
  assert.equal(spent, 50); assert.equal(v.phase, 'cooling');
  assert.equal(v.calm(c => { spent += c; return true; }), false);
  assert.equal(spent, 50);
});
test('saved eruption resumes, pause does not advance it', () => {
  const v = new VolcanoCycle(42, { x: 0, z: 0, phase: 'erupting', remaining: 22, cycle: 3 });
  v.update(0); assert.equal(v.remaining, 22);
  v.update(22); assert.equal(v.phase, 'cooling');
});
test('volcano is placed on the second island and reserves its footprint', () => {
  const w = new World(); generateIsland(w, WORLD.islandSeed); growIslets(w);
  const v = new Volcano(w);
  assert.equal(v.group.visible, true);
  const i = w.cellIndexAt(v.x, v.z);
  assert.equal(w.isle[i], 2); assert.equal(w.blockFixed[i], 1);
  const saved = v.save()!;
  const again = new Volcano(w, saved);
  assert.equal(again.x, v.x); assert.equal(again.z, v.z);
});

test('crater geometry has finite positions and normals', () => {
  const geometry = volcanoRockGeometry();
  for (const name of ['position', 'normal']) {
    assert.ok(Array.from(geometry.getAttribute(name).array).every(Number.isFinite));
  }
  geometry.dispose();
});
test('cooling retains the mountain and basalt channels but removes lava and smoke', () => {
  const w = new World(); generateIsland(w, WORLD.islandSeed); growIslets(w);
  const v = new Volcano(w); toLava(v);
  const staticCount = v.group.children.length;
  v.update(455);
  assert.equal(v.state.phase, 'erupting');
  assert.equal(v.group.getObjectByName('Active lava')!.visible, true);
  assert.equal(v.state.calm(() => true), true);
  v.update(25);
  assert.equal(v.state.phase, 'dormant');
  assert.equal(v.group.children.length, staticCount);
  assert.equal(v.group.getObjectByName('Active lava')!.visible, false);
  const beds = v.group.children.filter(o => o.name === 'Cooled lava channel');
  assert.equal(beds.length, 3);
  assert.ok(beds.every(o => o.visible));
  assert.ok(v.group.children.filter(o => o.name === 'Volcanic smoke').every(o => !o.visible));
});

test('smoke countdown persists and old saves receive the longer warning', () => {
  const old = new VolcanoCycle(LAVA, { x: 0, z: 0, phase: 'smoking', remaining: 15, cycle: 0 });
  assert.equal(old.remaining, 280);
  const current = new VolcanoCycle(LAVA, { x: 0, z: 0, phase: 'smoking', remaining: 120, cycle: 0, warningVersion: 2 });
  current.update(0); assert.equal(current.remaining, 120);
  current.update(119); assert.equal(current.phase, 'smoking');
  current.update(1); assert.equal(current.phase, 'erupting');
});

test('joined side peak rises above its saddle and breaks radial symmetry', () => {
  const peak = volcanoSurface(0.73, 2.3);
  const saddle = volcanoSurface(0.46, 2.3);
  const opposite = volcanoSurface(0.73, 2.3 + Math.PI);
  assert.ok(peak.y > saddle.y + 1);
  assert.ok(peak.y > opposite.y + 4);
  assert.ok(volcanoSurface(0, 2.3).y > peak.y);
});

test('an eruption brims the lake, spills rounded lobes and fountains, under a dense plume drawn after the sea', () => {
  const w = new World(); generateIsland(w, WORLD.islandSeed); growIslets(w);
  const v = new Volcano(w); toLava(v);
  v.update(150 + 300 + 0.1);
  assert.equal(v.state.phase, 'erupting');
  const smoke = v.group.children.filter(o => o.name === 'Volcanic smoke') as import('three').Sprite[];
  v.update(12);
  const lava = v.group.getObjectByName('Active lava')!;
  // The lake has risen towards the breached lip.
  const lake = lava.children.find(o => o.type === 'Mesh' && (o as import('three').Mesh).geometry.type === 'CircleGeometry')!;
  assert.ok(lake.position.y > 9.3, `lake at ${lake.position.y}`);
  // Rounded lobes and fountain bombs are live, with positive, finite sizes.
  for (const name of ['Downhill molten lobes', 'Lava fountain']) {
    const mesh = lava.getObjectByName(name) as import('three').InstancedMesh;
    const m = mesh.instanceMatrix.array;
    assert.ok(Array.from(m).every(Number.isFinite), name);
    let live = 0;
    for (let i = 0; i < mesh.count; i++) if (Math.abs(m[i * 16]) > 0.01) live++;
    assert.ok(live > 3, `${name}: ${live} live`);
  }
  // The plume is denser while erupting, and drawn after the sea so the horizon cannot cut it.
  assert.ok(smoke.filter(o => o.visible).length > 30);
  assert.ok(smoke.every(o => o.renderOrder > 10));
});

test('uncalmed eruptions charge once, including a large time step; calming avoids the charge', () => {
  const v = lavaCycle();
  let belief = 100, penalties = 0;
  v.onErupt = () => { belief = Math.max(0, belief - 75); penalties++; };
  v.update(451);
  assert.equal(belief, 25); assert.equal(penalties, 1);
  v.update(50);
  assert.equal(penalties, 1);
  const calmed = lavaCycle();
  calmed.onErupt = v.onErupt;
  calmed.update(150);
  calmed.calm(() => true);
  calmed.update(30);
  assert.equal(penalties, 1);
  const skipped = lavaCycle();
  skipped.onErupt = v.onErupt;
  skipped.update(530);
  assert.equal(penalties, 2); assert.equal(belief, 0);
});

test('weathered volcano retains deterministic geometry with broader ash and basalt shading', async () => {
  const THREE=await import('three');const {texturedRock}=await import('../src/entities/Volcano');
  const first=volcanoRockGeometry(),second=volcanoRockGeometry();
  for(const key of ['position','normal','color'])assert.deepEqual(first.getAttribute(key).array,second.getAttribute(key).array);
  const colours=first.getAttribute('color');assert.ok(Array.from(colours.array).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  const material=texturedRock(new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader} as any;
  material.onBeforeCompile(shader,{} as any);
  assert.ok(shader.fragmentShader.includes('float ashPatch'));
  assert.ok(shader.fragmentShader.includes('float fissure'));
  assert.ok(shader.fragmentShader.includes('float rockRelief'));
  assert.ok(shader.fragmentShader.indexOf('float rockRelief')<shader.fragmentShader.indexOf('dFdx(rockRelief)'));
  assert.ok(shader.fragmentShader.includes('float coarseFade'));
  assert.equal(material.map,null);assert.equal(material.normalMap,null);
  first.dispose();second.dispose();material.dispose();
});

test('most stirrings only smoke and settle; none erupt while lava is not allowed; the ground shakes before lava', () => {
  let smokeOnly = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const v = new VolcanoCycle(seed); let lava = 0;
    v.onErupt = () => lava++;
    v.update(VOLCANO.firstStir + 300 + 1);
    if (!lava) { smokeOnly++; assert.equal(v.phase, 'cooling'); assert.equal(v.coolingHot, false); }
  }
  assert.ok(smokeOnly > 30 && smokeOnly < 55, `${smokeOnly} of 60 only smoked`);
  const early = lavaCycle(); let lava = 0;
  early.onErupt = () => lava++;
  early.allowErupt = () => false;
  early.update(150 + 300 + 1);
  assert.equal(lava, 0); assert.equal(early.phase, 'cooling');
  const shaking = lavaCycle();
  shaking.update(150 + 300 - VOLCANO.rumble - 1); assert.equal(shaking.rumbling, false);
  shaking.update(2); assert.equal(shaking.rumbling, true);
  assert.ok(VOLCANO.quiet[0] >= 600, 'it sleeps a day or more between stirrings');
});

test('long throws are isolated, infrequently hot and independent of frame rate and reload', () => {
  let hot = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const v = new VolcanoCycle(seed);
    assert.equal(v.flights.length, 5);
    assert.ok(v.flights.filter(f => f.ignitionRoll !== null).length <= 1);
    for (const [i, f] of v.flights.entries()) {
      const radius = Math.hypot(f.dx, f.dz);
      assert.ok(radius >= 24 && radius <= 55);
      assert.ok(f.launch + f.duration < VOLCANO.eruptSecs);
      if (i > 0) assert.ok(f.launch > v.flights[i-1].launch + v.flights[i-1].duration);
      if (f.ignitionRoll !== null) hot++;
    }
  }
  assert.ok(hot >= 70 && hot <= 130, String(hot));

  const v = lavaCycle(), landed: number[] = [];
  v.onFlightLanded = f => landed.push(f.launch);
  v.update(450 + 8);
  assert.deepEqual(landed, [v.flights[0].launch]);
  const restored = new VolcanoCycle(LAVA, { x: 0, z: 0, phase: v.phase, cycle: v.cycle, remaining: v.remaining });
  restored.onFlightLanded = v.onFlightLanded;
  restored.update(0);
  for (let i = 0; i < 600; i++) restored.update(.1);
  assert.deepEqual(landed, v.flights.map(f => f.launch));

  const skipped = lavaCycle(), hits: number[] = [];
  skipped.onFlightLanded = f => hits.push(f.launch);
  skipped.update(530);
  assert.deepEqual(hits, landed);
});

test('thrown lava follows gravity, returns to terrain and stops on Calm', async () => {
  const { flightHeight, ventPulse } = await import('../src/entities/VolcanicBombs');
  const v = lavaCycle();
  const f = v.flights[0];
  assert.ok(ventPulse(f.launch) > .9);
  assert.equal(flightHeight(20, 2, f.duration, 0), 20);
  assert.ok(flightHeight(20, 2, f.duration, f.duration / 2) > 20);
  assert.ok(Math.abs(flightHeight(20, 2, f.duration, f.duration) - 2) < 1e-6);
  let hits = 0;
  v.onFlightLanded = () => hits++;
  v.update(450 + f.launch + 1);
  assert.equal(v.calm(() => true), true);
  v.update(32);
  assert.equal(hits, 0);
});

test('Calm stops a partial flow in place, including when cooling resumes from a save', () => {
  const w = new World(); generateIsland(w, WORLD.islandSeed); growIslets(w);
  const v = new Volcano(w); toLava(v);
  v.update(458);
  const fronts = (volcano: Volcano) => volcano.group.getObjectByName('Active lava')!.children
    .filter(m => m.type === 'Mesh' && (m as import('three').Mesh).geometry.getAttribute('aLava').getX(0) >= 0)
    .map(m => (m as import('three').Mesh).geometry.drawRange.count);
  const before = fronts(v);
  assert.ok(before[0] > 0 && before[1] === 0 && before[2] === 0);
  assert.ok(v.shaking <= .28);
  v.state.calm(() => true);
  v.update(3);
  assert.equal(v.shaking, 0);
  assert.deepEqual(fronts(v), before);
  const restored = new Volcano(w, v.save());
  assert.deepEqual(fronts(restored), before);
  const fountain = restored.group.getObjectByName('Lava fountain') as import('three').InstancedMesh;
  assert.equal(fountain.count, 0);
});
