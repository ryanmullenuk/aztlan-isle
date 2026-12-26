import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {towardsSun} from '../src/render/SkyBodies';
import {findStrandSite} from '../src/entities/Stranding';
import {World} from '../src/world/World';
import {generateIsland, LATEST_GEN} from '../src/world/generator';
import {WORLD} from '../src/config';

test('the sunset glow only shows looking towards the sun, never side-on through the camera', () => {
 const cam = new THREE.PerspectiveCamera(), sun = new THREE.Vector3(1, 0.05, 0).normalize();
 const look = (deg: number) => { const a = deg * Math.PI / 180; cam.lookAt(Math.cos(a), -0.4, Math.sin(a)); cam.updateMatrixWorld(true); return towardsSun(cam, sun); };
 assert.equal(look(0), 1); assert.equal(look(90), 0); assert.equal(look(180), 0);
 for (let a = 0; a < 180; a++) assert.ok(Math.abs(look(a) - look(a + 1)) < 0.2, 'no jump as the view turns');
});

test('a whale never strands across a building', () => {
 const w = new World(); generateIsland(w, WORLD.islandSeed, 'classic', LATEST_GEN);
 const s = findStrandSite(w, w.meadow.x, w.meadow.z)!; assert.ok(s);
 // A hut by its tail, off to one side of the line from head to tail.
 const i = w.cellIndexAt(s.x - s.ux * 1.5, s.z - s.uz * 1.5); w.occ[i] = 9;
 const t = findStrandSite(w, w.meadow.x, w.meadow.z);
 assert.ok(!t || Math.hypot(t.x - s.x, t.z - s.z) > 0.5, 'somewhere else, or nowhere');
});
