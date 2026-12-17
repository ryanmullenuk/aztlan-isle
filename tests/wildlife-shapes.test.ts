import { View } from "../src/render/View";
import { FX } from "../src/render/materials";
import type { WildlifeDetail } from "../src/entities/WildlifeDetail";
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dolphinGeometry, dolphinMaterial } from '../src/entities/Marine';
import { hammerheadGeometry } from '../src/entities/Sharks';
import { SeaTurtles } from '../src/entities/SeaTurtles';
import { World } from '../src/world/World';
import { SEA_SURFACE } from '../src/water/Water';

function points(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  for (const name of ['position', 'normal', 'color']) {
    const attr = g.getAttribute(name);
    assert.equal(attr.count, p.count);
    assert.ok(attr.array.every(Number.isFinite), name);
  }
  return Array.from({length:p.count}, (_,i) => new THREE.Vector3().fromBufferAttribute(p,i));
}

test('hammerhead has paired scallops ahead of a central notch and a broad, tapered foil', () => {
  const head = points(hammerheadGeometry()).filter(p => p.z > .4);
  const tip = (x:number) => Math.max(...head.filter(p => Math.abs(p.x-x)<.002).map(p=>p.z));
  for (const s of [-1, 1]) {
    assert.ok(tip(s*.036) > tip(0)+.01);
    assert.ok(tip(s*.125) > tip(s*.091));
    assert.ok(tip(s*.205) > .46);
  }
});

test('bottlenose has a lower jaw, swept dorsal, paired broad horizontal flukes and vertical stroke', () => {
  const body = points(dolphinGeometry());
  assert.ok(body.filter(p=>p.z>.47).every(p=>p.y<0));
  assert.ok(body.some(p=>p.y>.2 && p.z<-.07));
  for (const side of [-1,1]) {
    const fluke=body.filter(p=>side*p.x>.13 && p.z<-.42);
    assert.ok(fluke.length>8 && fluke.every(p=>Math.abs(p.y)<.035));
  }
  const shader = {uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  dolphinMaterial().onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.match(shader.vertexShader,/transformed\.y \+= iBend/);
  assert.doesNotMatch(shader.vertexShader,/smoothstep\(0\.3, -0\.55/);
});

test('turtles share a bounded faceted shell with untinted seams and contrasting growth centres', () => {
  const w=new World(); w.layer.fill(-3); w.computeSmooth();
  const turtles=new SeaTurtles(w,SEA_SURFACE);
  const {meshes} = turtles.meshes as unknown as {meshes:Map<string,{mesh:THREE.InstancedMesh}>};
  const g=meshes.get('shell')!.mesh.geometry;
  const shell=points(g);
  assert.ok(shell.length<9000);
  const colours=g.getAttribute('color'), tag=g.getAttribute('aMat');
  assert.ok(shell.some((p,i)=>p.y>.07 && tag.getX(i)===0));
  assert.ok(shell.some((p,i)=>p.y>.07 && tag.getX(i)===2 && colours.getX(i)>1.5));
  assert.ok(colours.array.every(value=>value>=0));
});

test('distant animals draw fewer triangles without changing joints or swapping at every small camera movement', () => {
  const w = new World(); w.layer.fill(-3); w.computeSmooth();
  const turtles = new SeaTurtles(w, SEA_SURFACE);
  const parts = turtles.meshes.group.children.filter((m): m is THREE.InstancedMesh =>
    m instanceof THREE.InstancedMesh && m.geometry.hasAttribute('iAccent'));
  const detail = (turtles as unknown as {detail:WildlifeDetail}).detail;
  const triangles = () => parts.reduce((sum,m) => sum+m.geometry.drawRange.count/3,0);
  const ready = View.ready, surface = FX.uSurfaceDetail.value;
  try {
    View.ready = true;
    FX.uSurfaceDetail.value = 0;
    const full = triangles();
    assert.ok(full>0 && Number.isFinite(full));
    detail.update(24**2);
    const far = triangles();
    assert.ok(far>0 && far < full*.5);
    detail.update(20**2);
    assert.equal(triangles(), far);
    detail.update(16**2);
    assert.equal(triangles(),full);
    FX.uSurfaceDetail.value = 1;
    detail.update(24**2);
    assert.equal(triangles(),full);
  } finally {
    View.ready = ready;
    FX.uSurfaceDetail.value = surface;
  }
});
