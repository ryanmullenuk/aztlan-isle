import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/world/World';
import { generateIsland } from '../src/world/generator';
import { WORLD } from '../src/config';
import { Breeze } from '../src/render/Breeze';

test('island movement off: no gusts', () => {
  const w = new World();
  generateIsland(w, WORLD.islandSeed);
  const breeze = new Breeze(w, 3) as any;
  const target = new THREE.Vector3(w.meadow.x, 0, w.meadow.z);
  let gusted = false;
  for (let i = 0; i < 600; i++) {
    breeze.update(0.1, target, 30);
    if (breeze.strength > 0) gusted = true;
  }
  assert.ok(gusted, 'the breeze never blew with movement on');
  breeze.still = true;
  for (let i = 0; i < 600; i++) {
    breeze.update(0.1, target, 30);
    assert.equal(breeze.strength, 0);
  }
});

test('low is static even with movement saved on, and explicit ultra restores full visual settings',async()=>{
  const {decorativeMotion}=await import('../src/render/VisualQuality');
  const {chooseGraphics}=await import('../src/ui/SettingsPanel');
  const s={preset:'high',motion:false,shadows:false,dof:false,pixel:true,motionRes:true,batterySaver:true,renderScale:.5,autoQuality:true,weather:false} as any;
  chooseGraphics(s,'low');
  assert.equal(decorativeMotion(s.preset,true),false);
  chooseGraphics(s,'ultra');
  assert.equal(decorativeMotion(s.preset,s.motion),true);
  assert.ok(s.shadows&&s.dof&&!s.pixel&&!s.motionRes&&!s.batterySaver);
  assert.equal(s.renderScale,1);assert.equal(s.autoQuality,false);
  assert.equal(s.weather,false,'graphics selection must not alter weather simulation');
  assert.equal(decorativeMotion('ultra',false),false,'manual motion preference is respected');
});
