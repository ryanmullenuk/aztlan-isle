import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebGLRenderer} from 'three';
import {frameShadows} from '../src/render/ShadowLayer';

test('soft shadow budget preserves a 30 Hz refresh across frame rates and immediately refreshes on navigation',()=>{
  for(const hz of [30,60,120]){
    const r={shadowMap:{needsUpdate:false}} as WebGLRenderer;
    frameShadows(r,0,1/30);assert.equal(r.shadowMap.needsUpdate,true);
    r.shadowMap.needsUpdate=false;
    let updates=0;
    for(let i=0;i<hz;i++){
      frameShadows(r,1/hz,1/30);if(r.shadowMap.needsUpdate)updates++;
      r.shadowMap.needsUpdate=false;
    }
    assert.ok(updates>=29&&updates<=31,`${updates} updates at ${hz} Hz`);
    frameShadows(r,0,1/30,true);assert.equal(r.shadowMap.needsUpdate,true);
    r.shadowMap.needsUpdate=false;
    frameShadows(r,0,0);assert.equal(r.shadowMap.needsUpdate,true);
    frameShadows(r,0,1/30);assert.equal(r.shadowMap.needsUpdate,true,'explicit renderer invalidation is preserved');
  }
});
