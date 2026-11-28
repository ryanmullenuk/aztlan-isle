import * as THREE from 'three';
import { Particles } from './Particles';
import type { MiracleId, Swarm } from '../economy/Miracles';
import { POWERS } from '../config';

/** Ground height at (x, z). */
type Ground = (x: number, z: number) => number;

const GRID = 24;

/** A soft disc of light laid over the ground (it follows the terrain), fading in and out. */
class GroundGlow {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private uv: Float32Array;
  readonly mat: THREE.ShaderMaterial;
  constructor(color: number, ring = false) {
    const n = (GRID + 1) * (GRID + 1);
    this.pos = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
      const k = j * (GRID + 1) + i;
      this.uv[k * 2] = (i / GRID) * 2 - 1;
      this.uv[k * 2 + 1] = (j / GRID) * 2 - 1;
      if (i < GRID && j < GRID) idx.push(k, k + GRID + 1, k + 1, k + 1, k + GRID + 1, k + GRID + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aUv', new THREE.BufferAttribute(this.uv, 2));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uAmt: { value: 0 }, uFront: { value: 1 } },
      vertexShader: `attribute vec2 aUv; varying vec2 vUv; void main(){ vUv = aUv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: ring
        // A bright band at the wave front (uFront, 0..1 of the radius), a faint wash behind it.
        ? `uniform vec3 uColor; uniform float uAmt; uniform float uFront; varying vec2 vUv;
           void main(){ float d = length(vUv); if (d > 1.0) discard;
             float band = exp(-pow((d - uFront) * 9.0, 2.0)); float wash = step(d, uFront) * 0.25;
             float a = (band + wash) * uAmt * smoothstep(1.0, 0.85, d); if (a < 0.01) discard; gl_FragColor = vec4(uColor * a, a); }`
        : `uniform vec3 uColor; uniform float uAmt; varying vec2 vUv;
           void main(){ float d = length(vUv); if (d > 1.0) discard;
             float a = pow(smoothstep(1.0, 0.0, d), 1.4) * uAmt; if (a < 0.01) discard; gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 13;
  }
  /** Lay it over the ground round (x, z). */
  place(x: number, z: number, r: number, ground: Ground): void {
    for (let k = 0; k < this.uv.length / 2; k++) {
      const px = x + this.uv[k * 2] * r, pz = z + this.uv[k * 2 + 1] * r;
      this.pos[k * 3] = px; this.pos[k * 3 + 1] = Math.max(-0.2, ground(px, pz)) + 0.12; this.pos[k * 3 + 2] = pz;
    }
    const a = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    a.needsUpdate = true;
  }
  set(amt: number): void {
    this.mat.uniforms.uAmt.value = amt;
    this.mesh.visible = amt > 0.005;
  }
}

/**
 * One locust, nose along +z, about a thumb's length on the island's scale: a slim olive body,
 * a darker head, long folded hind legs, and two pairs of amber wings that beat (`aWing`: 0 for
 * the body, ±1 for the left and right wings, ±0.6 for the hind wings).
 */
function locustGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], wing: number[] = [];
  const tri = (a: number[], b: number[], c: number[], rgb: number[], w = 0) => {
    pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) { col.push(...rgb); wing.push(w); }
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], rgb: number[], w = 0) => { tri(a, b, c, rgb, w); tri(a, c, d, rgb, w); };
  // (Linear colours: this material skips the renderer's colour conversion.) Olive-brown, darker head and legs.
  const body = [0.13, 0.14, 0.035], belly = [0.26, 0.24, 0.07], head = [0.05, 0.05, 0.015], leg = [0.09, 0.065, 0.02];
  // Body: a tapered diamond section from tail (z -0.07) to neck (z 0.03).
  const L = -0.07, N = 0.03, H = 0.022, W = 0.016;
  const ring = (z: number, s: number) => [[0, H * s, z], [W * s, 0, z], [0, -H * s * 0.7, z], [-W * s, 0, z]];
  const tail = ring(L, 0.35), mid = ring(-0.015, 1), neck = ring(N, 0.8);
  for (const [a, b] of [[tail, mid], [mid, neck]]) for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    quad(a[k], a[k2], b[k2], b[k], k === 2 ? belly : body);
  }
  // Head: a blunt wedge in front of the neck.
  const tip = [0, -0.004, 0.06];
  for (let k = 0; k < 4; k++) tri(neck[k], neck[(k + 1) % 4], tip, head);
  // Hind legs: long, folded, angled back from the middle (a thin wedge each side).
  for (const sx of [-1, 1]) {
    tri([sx * 0.012, 0, -0.005], [sx * 0.032, 0.026, -0.03], [sx * 0.014, -0.004, -0.02], leg);
    tri([sx * 0.032, 0.026, -0.03], [sx * 0.03, -0.01, -0.075], [sx * 0.026, 0.022, -0.035], leg);
  }
  // Wings: long amber forewings and broader hind wings, hinged along the back.
  for (const sx of [-1, 1]) {
    tri([0, H, 0.018], [sx * 0.05, H, -0.03], [0, H, -0.065], [0.2, 0.13, 0.04], sx);
    tri([0, H * 0.9, 0.0], [sx * 0.042, H * 0.9, -0.055], [0, H * 0.9, -0.07], [0.3, 0.2, 0.07], sx * 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * A swarm of locusts: a few hundred small insects (not specks) flying in loose, shifting streams
 * round a drifting centre, visiting each field in turn, a share of them settled on the crops below,
 * wings folded, hopping now and then. Their wings beat in the shader.
 */
class LocustCloud {
  readonly points: THREE.InstancedMesh;
  private seed: Float32Array;
  private mat: THREE.ShaderMaterial;
  private cx = 0;
  private cz = 0;
  private cy = 0;
  private t = 0;
  /** 0 gone … 1 settled on the fields; it rises away when the swarm leaves. */
  private amt = 0;
  private swarm: Swarm | null = null;
  private lastSpots: number[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3();
  constructor(private n: number) {
    this.seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) this.seed[i * 4 + k] = Math.random();
    const g = locustGeometry();
    // Each locust's own wingbeat phase (settled ones fold their wings: the shader reads the flag).
    const phase = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { phase[i * 2] = this.seed[i * 4 + 3] * 6.283; phase[i * 2 + 1] = 0; }
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 } },
      vertexColors: true,
      vertexShader: `attribute float aWing; attribute vec2 aPhase; uniform float uTime; varying vec3 vCol; varying float vShade;
        void main(){
          vec3 p = position;
          // Wings beat fast in flight (a blur of amber); settled, they lie folded along the back.
          float flap = aPhase.y > 0.5 ? -0.15 : sin(uTime * 38.0 + aPhase.x) * 1.0 + 0.2;
          if (aWing != 0.0) { float a = flap * sign(aWing); float c = cos(a), s = sin(a); p.xy = vec2(p.x * c - (p.y - 0.022) * s, p.x * s + (p.y - 0.022) * c + 0.022); }
          vec3 n = normalize(mat3(instanceMatrix) * normal);
          vShade = 0.55 + 0.45 * max(0.0, dot(n, normalize(vec3(0.4, 1.0, 0.3))));
          vCol = color;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uAmt; varying vec3 vCol; varying float vShade;
        void main(){ gl_FragColor = vec4(vCol * vShade, uAmt); }`,
      transparent: true, depthWrite: true, side: THREE.DoubleSide,
    });
    this.points = new THREE.InstancedMesh(g, this.mat, n);
    this.points.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.points.frustumCulled = false;
    this.points.renderOrder = 15;
    this.points.count = 0;
    this.one.set(1, 1, 1);
  }
  get active(): boolean { return this.amt > 0.01 || !!this.swarm; }
  update(dt: number, swarm: Swarm | null, ground: Ground, _scale: number): void {
    if (swarm && swarm !== this.swarm) {
      // A new swarm comes down out of the sky over its middle.
      if (!this.swarm) { this.cx = swarm.x; this.cz = swarm.z; this.cy = 14; this.amt = 0; }
      this.lastSpots = swarm.spots.slice();
    }
    this.swarm = swarm;
    const want = swarm ? 1 : 0;
    this.amt += (want - this.amt) * Math.min(1, dt * (swarm ? 1.2 : 0.6));
    if (!this.active) { this.points.count = 0; return; }
    this.t += dt;
    const t = this.t, spots = this.lastSpots, nSpots = spots.length / 2;
    // Field to field every few seconds, wandering on the way.
    if (nSpots) {
      const k = Math.floor(t / 3.5) % nSpots;
      const tx = spots[k * 2] + Math.sin(t * 0.7) * 2.5, tz = spots[k * 2 + 1] + Math.cos(t * 0.53) * 2.5;
      const e = Math.min(1, dt * 0.8);
      this.cx += (tx - this.cx) * e;
      this.cz += (tz - this.cz) * e;
    }
    const gy = ground(this.cx, this.cz);
    // Low over the crops; rising away as it goes.
    const fly = swarm ? gy + 1.3 : this.cy + dt * 4;
    this.cy += (fly - this.cy) * Math.min(1, dt * (swarm ? 0.9 : 3));
    const s = this.seed, phase = this.points.geometry.getAttribute('aPhase') as THREE.InstancedBufferAttribute;
    // Grown a little when the camera is far, so a swarm still reads as insects and not dust.
    const size = 0.95;
    for (let i = 0; i < this.n; i++) {
      const s0 = s[i * 4], s1 = s[i * 4 + 1], s2 = s[i * 4 + 2], s3 = s[i * 4 + 3];
      // A third have landed on the crops (wings folded, now and then a hop); the rest fly in
      // streams: each band circles at its own height and speed, swelling and thinning.
      const landed = !!swarm && i % 3 === 0;
      const band = Math.floor(s1 * 4), dir = band % 2 ? 1 : -1, speed = 0.35 + band * 0.12;
      const a = s0 * 6.283 + t * speed * dir;
      const r = (1.2 + band * 0.9 + s2 * 1.2) * (1 + 0.25 * Math.sin(t * 0.8 + band * 2 + s0 * 3));
      let x: number, y: number, z: number, heading: number, pitch = 0, bank = 0;
      if (landed) {
        const la = s0 * 6.283 + s3, lr = 4.5 * Math.sqrt(s2);
        x = this.cx + Math.cos(la) * lr; z = this.cz + Math.sin(la) * lr;
        const hop = Math.max(0, Math.sin(t * 1.3 + s3 * 30) - 0.93) * 6;
        y = ground(x, z) + 0.3 + hop * 0.25;
        heading = s3 * 6.283;
      } else {
        x = this.cx + Math.cos(a) * r + Math.sin(t * 1.9 + s3 * 11) * 0.25;
        z = this.cz + Math.sin(a) * r + Math.cos(t * 1.6 + s0 * 13) * 0.25;
        y = this.cy + (band - 1.5) * 0.45 + (s2 - 0.5) * 0.6 + Math.sin(t * 2.4 + s0 * 17) * 0.18;
        // Nose along the way it's flying round the band, banked into the turn.
        heading = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
        bank = dir * 0.35;
        pitch = Math.cos(t * 2.4 + s0 * 17) * 0.25;
      }
      this.e.set(pitch, heading, bank, 'YXZ');
      this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(x, y, z), this.q, this.one.setScalar(size * (0.85 + s2 * 0.3)));
      this.points.setMatrixAt(i, this.m);
      phase.setY(i, landed ? 1 : 0);
    }
    this.points.count = this.n;
    this.points.instanceMatrix.needsUpdate = true;
    phase.needsUpdate = true;
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uAmt.value = Math.min(1, this.amt * 1.3);
  }
  /** Where the swarm is now (for its sound to follow). */
  get centre(): { x: number; z: number } { return { x: this.cx, z: this.cz }; }
}

/**
 * How miracles look: Healing Rain's golden shower, the green-gold wave of a Bountiful Harvest,
 * the dust thrown up by an Earthquake and the locusts on the fields. (The rainbow, and the
 * volcano, have their own.) Everything is pooled; nothing is allocated per frame. Real time.
 */
export class MiracleFX {
  readonly group = new THREE.Group();
  private gold = new Particles(1400, 0xffd36a);
  private green = new Particles(900, 0xcff27a);
  private dust = new Particles(700, 0x8a7356, 1);
  private healGlow = new GroundGlow(0xffc85a);
  private harvestGlow = new GroundGlow(0xb8f06a, true);
  private locusts = new LocustCloud(320);
  private heal = { x: 0, z: 0, r: 0, t: 0, len: 1 };
  private harvest = { x: 0, z: 0, r: 0, t: 0, len: 2.2 };
  private quake = { x: 0, z: 0, r: 0, t: 0, len: 1 };
  private shower = { x: 0, z: 0, r: 0, t: 0 };
  private acc = { heal: 0, dust: 0, shower: 0 };

  constructor(private ground: Ground, private rnd: () => number = Math.random) {
    for (const p of [this.gold, this.green]) (p.points.material as THREE.ShaderMaterial).blending = THREE.AdditiveBlending;
    this.group.add(this.gold.points, this.green.points, this.dust.points, this.healGlow.mesh, this.harvestGlow.mesh, this.locusts.points);
    this.group.name = 'miracles';
  }

  /** The locusts are on the fields now: where (for their drone to follow), or null. */
  get swarmAt(): { x: number; z: number } | null {
    return this.locusts.active ? this.locusts.centre : null;
  }

  /** Earthquake shaking near (x, z), 0..1 (the camera shakes with it). */
  get shaking(): number {
    const q = this.quake;
    if (q.t <= 0) return 0;
    const u = 1 - q.t / q.len;
    // A quick build, a long hard middle and a dying tremble.
    return 0.9 * Math.min(1, u / 0.08) * (u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35);
  }
  get quakeAt(): { x: number; z: number } { return this.quake; }

  start(id: MiracleId, x: number, z: number, r: number): void {
    const C = POWERS.miracles;
    if (id === 'healrain') {
      Object.assign(this.heal, { x, z, r, t: C.healrain.seconds, len: C.healrain.seconds });
      this.healGlow.place(x, z, r, this.ground);
    } else if (id === 'harvest') {
      Object.assign(this.harvest, { x, z, r, t: this.harvest.len });
      this.harvestGlow.place(x, z, r, this.ground);
    } else if (id === 'quake') {
      Object.assign(this.quake, { x, z, r, t: C.quake.seconds, len: C.quake.seconds });
      // A first great heave of dust all over the circle.
      for (let k = 0; k < 70; k++) this.puff(x, z, r, 1.4);
    } else if (id === 'rainbow') {
      Object.assign(this.shower, { x, z, r: Math.max(20, r), t: 5 });
    }
  }

  private puff(x: number, z: number, r: number, big = 1): void {
    const a = this.rnd() * Math.PI * 2, d = Math.sqrt(this.rnd()) * r;
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, y = this.ground(px, pz);
    if (y < -0.1) return;
    this.dust.spawn(px, y + 0.1, pz, (this.rnd() - 0.5) * 0.8, 0.5 + this.rnd() * 1.2 * big, (this.rnd() - 0.5) * 0.8, 1.8 + this.rnd() * 1.4, 1.3 * big, 1.6 * big);
  }

  update(realDt: number, swarm: Swarm | null, camera: THREE.PerspectiveCamera, pixelHeight: number): void {
    const dt = Math.min(0.1, realDt);
    const scale = pixelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    for (const p of [this.gold, this.green, this.dust]) (p.points.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
    // Healing Rain: golden drops falling through a column of light, sparkles rising off the ground.
    const h = this.heal;
    if (h.t > 0) {
      h.t -= dt;
      const life = Math.min(1, (h.len - h.t) / 0.8) * Math.min(1, h.t / 1.5);
      this.healGlow.set(0.85 * life);
      this.acc.heal += dt * 520 * life;
      while (this.acc.heal >= 1) {
        this.acc.heal -= 1;
        const a = this.rnd() * Math.PI * 2, d = Math.sqrt(this.rnd()) * h.r;
        const px = h.x + Math.cos(a) * d, pz = h.z + Math.sin(a) * d, gy = Math.max(0, this.ground(px, pz));
        if (this.rnd() < 0.8) this.gold.spawn(px, gy + 8 + this.rnd() * 4, pz, 0, -11 - this.rnd() * 3, 0, 0.75 + this.rnd() * 0.25, 0.16);
        else this.gold.spawn(px, gy + 0.2, pz, (this.rnd() - 0.5) * 0.3, 0.7 + this.rnd() * 0.9, (this.rnd() - 0.5) * 0.3, 1.2 + this.rnd(), 0.32, -0.1);
      }
    } else this.healGlow.set(0);
    // Bountiful Harvest: a green-gold wave rolling out across the fields, sparkles springing up behind it.
    const v = this.harvest;
    if (v.t > 0) {
      v.t -= dt;
      const u = 1 - Math.max(0, v.t) / v.len;
      this.harvestGlow.mat.uniforms.uFront.value = Math.min(1, u * 1.25);
      this.harvestGlow.set(0.8 * Math.min(1, (1 - u) * 3));
      const front = Math.min(1, u * 1.25) * v.r;
      const n = Math.floor(dt * 260);
      for (let k = 0; k < n; k++) {
        const a = this.rnd() * Math.PI * 2, d = Math.max(0, front - this.rnd() * 1.5);
        const px = v.x + Math.cos(a) * d, pz = v.z + Math.sin(a) * d, gy = this.ground(px, pz);
        if (gy < -0.1) continue;
        this.green.spawn(px, gy + 0.15, pz, (this.rnd() - 0.5) * 0.4, 1.2 + this.rnd() * 1.8, (this.rnd() - 0.5) * 0.4, 1.1 + this.rnd() * 0.8, 0.2, -0.05);
      }
    } else this.harvestGlow.set(0);
    // Earthquake: dust bursting from the ground while it shakes.
    const q = this.quake;
    if (q.t > 0) {
      q.t -= dt;
      this.acc.dust += dt * 45;
      while (this.acc.dust >= 1) { this.acc.dust -= 1; this.puff(q.x, q.z, q.r); }
    }
    // The Rainbow Blessing: a soft fall of golden motes over the village.
    const s = this.shower;
    if (s.t > 0) {
      s.t -= dt;
      this.acc.shower += dt * 160;
      while (this.acc.shower >= 1) {
        this.acc.shower -= 1;
        const a = this.rnd() * Math.PI * 2, d = Math.sqrt(this.rnd()) * s.r;
        const px = s.x + Math.cos(a) * d, pz = s.z + Math.sin(a) * d;
        this.gold.spawn(px, Math.max(0, this.ground(px, pz)) + 6 + this.rnd() * 6, pz, (this.rnd() - 0.5) * 0.3, -1.2 - this.rnd(), (this.rnd() - 0.5) * 0.3, 3 + this.rnd() * 2, 0.22);
      }
    }
    this.gold.update(dt);
    this.green.update(dt, 1.2);
    this.dust.update(dt, -0.15);
    this.locusts.update(dt, swarm, this.ground, scale);
  }
}
