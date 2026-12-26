import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {plantGeometry, plantTogether} from '../src/vegetation/Wildflowers';
import {seaInView} from '../src/water/Reflection';
import {BuildingSystem, modelLo} from '../src/buildings/Buildings';
import {hutModel} from '../src/buildings/models';
import {SHADOW_LAYER} from '../src/render/ShadowLayer';
import {World} from '../src/world/World';
import {Demolition} from '../src/buildings/Demolition';

(globalThis as any).document ??= {createElement: () => ({width: 0, height: 0, getContext: () => ({createRadialGradient: () => ({addColorStop() {}}), fillRect() {}, fillStyle: ''})})};

test('plants written together match cloning and merging them one by one', () => {
 const plants = (['orchid', 'fern', 'tropical', 'red'] as const).map((k, i) => ({src: plantGeometry(k, i + 3), x: i * 3 - 4, y: i * 0.2, z: 5 - i, rot: i * 1.7, s: 0.7 + i * 0.1}));
 const want = mergeGeometries(plants.map((p) => p.src.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot), new THREE.Vector3().setScalar(p.s)))))!;
 const got = plantTogether(plants);
 assert.deepEqual(Object.keys(got.attributes).sort(), Object.keys(want.attributes).sort());
 for (const [name, a] of Object.entries(want.attributes)) {
  const b = got.getAttribute(name);
  assert.equal(b.array.length, a.array.length, name); assert.equal(b.normalized, a.normalized, name);
  for (let i = 0; i < a.array.length; i++) assert.ok(Math.abs(a.array[i] - b.array[i]) < 1e-5, `${name} ${i}`);
 }
 assert.deepEqual(got.index && [...got.index.array], want.index && [...want.index.array]);
});

test('the sea mirror only rests when no water can be on screen', () => {
 const w = new World(); w.layer.fill(4); w.computeDistWater();
 const cam = new THREE.PerspectiveCamera(40, 1.6, 0.1, 500);
 const look = (x: number, y: number, z: number, tx: number, tz: number) => { cam.position.set(x, y, z); cam.lookAt(tx, 0, tz); cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); return seaInView(w, cam); };
 assert.equal(look(0, 25, 18, 0, 0), false, 'deep inland');
 assert.equal(look(0, 8, 30, 0, -200), true, 'out to the horizon');
 // One small cove, anywhere in the same view.
 for (const [x, z] of [[0, 0], [9, -4], [-7, 3]]) {
  w.layer.fill(4); w.layer[w.cellIndexAt(x, z)] = 0; w.computeDistWater();
  assert.equal(look(0, 25, 18, 0, 0), true, `cove at ${x},${z}`);
 }
});

test('without batching, a settled building casts its shadow from its simple model', () => {
 const sys = Object.create(BuildingSystem.prototype) as any; sys.casters = new WeakMap();
 const geo = hutModel().finished, b: any = {finished: new THREE.Mesh(geo), finishedHi: geo};
 sys.castSimply(b, true); sys.castSimply(b, true);
 const caster = b.finished.children[0] as THREE.Mesh;
 assert.equal(b.finished.children.length, 1); assert.equal(b.finished.castShadow, false);
 assert.equal(caster.geometry, modelLo(geo)); assert.ok(caster.castShadow && caster.visible);
 assert.equal(caster.layers.mask, 1 << SHADOW_LAYER, 'only the shadow pass sees it');
 assert.ok(caster.geometry.index!.count < (geo.index?.count ?? geo.getAttribute('position').count));
 sys.castSimply(b, false);
 assert.equal(b.finished.castShadow, true); assert.equal(caster.visible, false);
});

test('a hut stays light enough to redraw in play', () => {
 const g = hutModel().finished;
 assert.ok((g.index?.count ?? g.getAttribute('position').count) / 3 < 25000);
});

test('demolitions share one rubble material', () => {
 const site = (id: number): any => ({id, x: 0, y: 0, z: 0, w: 2, d: 2, complete: true, group: new THREE.Group()});
 const a = new Demolition(site(1), () => {}) as any, b = new Demolition(site(2), () => {}) as any;
 assert.equal(a.rubble.material, b.rubble.material);
 let freed = false; a.rubble.material.addEventListener('dispose', () => { freed = true; });
 a.update(11); assert.equal(freed, false);
});
