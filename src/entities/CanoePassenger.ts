import * as THREE from 'three';
import { bakePose, GlbPeople, type BoneName } from './glbPeople';
import { ISLANDER_UNITS_PER_METRE } from './IslanderRig';
import { loadIslanderModels } from './islanderModels';
import { facialHair, isElder } from './CharacterVariants';
import { passengerMaterial, stylisedMaterial } from '../render/materials';

/** A seated copy of the same character models used by the islanders ashore (a baked pose). */
export class CanoePassenger extends THREE.Group {
  private paddle?: THREE.Mesh;
  private figure?: THREE.Mesh;
  private disposed = false;
  private geometries: THREE.BufferGeometry[] = [];
  private skin = new THREE.Color(0xc47a48);
  private look = new THREE.Vector3();
  private material = passengerMaterial(this.skin, this.look);

  setAppearance(person: { id: number; skin?: number; child?: boolean }): void {
    this.skin.setHex(person.skin ?? 0xc47a48);
    const elder = isElder({ id: person.id, child: !!person.child });
    this.look.set(elder ? 1 : 0, this.gender === 'f' ? 0.46 : 0.7, facialHair({ ...person, gender: this.gender }));
  }

  /** @param prop something held (a paddle), shown from the start; the body appears once the models load */
  constructor(readonly gender: 'm' | 'f', private hullScale: number, prop?: THREE.BufferGeometry) {
    super();
    this.name = `Canoe passenger ${gender}`;
    if (prop) {
      const held = new THREE.Mesh(prop, stylisedMaterial());
      this.paddle = held;
      this.add(held);
    }
    if (typeof document === 'undefined' || !document.baseURI) return; // Headless simulations have no model URL.
    loadIslanderModels().then((models) => {
      if (!this.disposed) this.seat(models);
    }).catch((err) => console.error('Canoe character failed to load.', err));
  }

  private seat(models: GlbPeople): void {
    const g = this.gender;
    const body = new THREE.Group();
    // Position is the top of the actual bench. Preserve the same world scale as on land.
    body.scale.setScalar(ISLANDER_UNITS_PER_METRE / this.hullScale * (g === 'f' ? 0.98 : 1));
    // Hips sit just above the bench; feet rest inside the hull.
    body.position.y = 0.16 * body.scale.y;
    this.add(body);
    // Seated: thighs forward along the bench, shins down, hands resting forward on the knees.
    const seated: Partial<Record<BoneName, [number, number, number]>> = {
      spine: [0.08, 0, 0],
      thighL: [-Math.PI / 2, 0, 0.05], thighR: [-Math.PI / 2, 0, -0.05],
      shinL: [1.27, 0, 0], shinR: [1.27, 0, 0],
      upper_armL: [-0.35, 0, 0.08], upper_armR: [-0.35, 0, -0.08],
      forearmL: [-1.05, 0, 0], forearmR: [-1.05, 0, 0],
    };
    const geo = bakePose(models[g], seated);
    // Keep face coordinates independent of the baked pose and rowing morph.
    geo.setAttribute('aRestPosition', models[g].geometry.getAttribute('position').clone());
    if (this.paddle) {
      // Only the upper body reaches. The pelvis and feet remain planted through a stroke.
      const reach = bakePose(models[g], {
        ...seated, spine: [0.29, 0, 0], neck: [-0.15, 0, 0],
        upper_armL: [-1.37, 0, -0.25], upper_armR: [-1.32, 0, 0.25],
        forearmL: [-0.42, 0, 0], forearmR: [-0.53, 0, 0],
      });
      for (const key of ['position', 'normal'] as const) geo.morphAttributes[key] = [reach.getAttribute(key)];
      geo.computeBoundingSphere();
    }
    this.material.map = models[g].map;
    this.material.needsUpdate = true;
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, this.material);
    this.figure = mesh;
    mesh.receiveShadow = true;
    body.add(mesh);
  }

  stroke(phase: number, handling: boolean, reach: number): void {
    const beat = Math.sin(phase);
    if (this.paddle) {
      this.paddle.visible = !handling;
      this.paddle.rotation.x = beat * 0.44;
      this.paddle.position.set(0, 0.15 + Math.cos(phase) * 0.065, 0.16 + beat * 0.06);
    }
    const weights = this.figure?.morphTargetInfluences;
    if (weights) weights[0] = handling ? reach : 0.38 + beat * 0.28;
  }

  /** Late model loads must not bring passengers back after they have disembarked. */
  override dispose(): void {
    this.disposed = true;
    this.visible = false;
    this.clear();
    for (const geo of this.geometries) geo.dispose();
    this.geometries.length = 0;
    this.material.dispose();
  }
}
