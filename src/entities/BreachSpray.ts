import * as THREE from 'three';

/** Two torn curtains lifted off the shoulders. One small mesh per active
 * breach, with both sides in the same draw. The lower edge stays in the wash. */
export class BreachSpray {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private age = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    const vertices: number[] = [], indices: number[] = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 24; i++) {
        for (let j = 0; j <= 5; j++) {
          const k = vertices.length / 3;
          vertices.push(side, j / 5, i / 12 - 1);
          if (i && j) indices.push(k - 7, k - 1, k, k, k - 6, k - 7);
        }
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
    const mat = new THREE.ShaderMaterial({
      uniforms: { age: { value: 0 }, day: { value: 1 }, impact: { value: 0 } },
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      vertexShader: `
        uniform float age, impact;
        varying vec3 sheet;
        void main() {
          float side = position.x, h = position.y, s = position.z;
          float crest = .76 + .15*sin(11.*s+side) + .09*cos(23.*s-side);
          float strength = (1.0 - s*s) * crest;
          float launch = mix(8.1, 6.6, impact) * (.62 + .38*strength);
          float height = max(0., age*(launch - 4.9*age));
          float spread = (.7 + impact + h*h) * age * (1.4 + strength);
          vec3 p = vec3(side*(.65 + .6*strength + spread), h*height,
                        s*(1.65 + impact*2.1 + age) - age*(1.-impact));
          sheet = vec3(s + side * 4., h, strength * smoothstep(0.,.55,height));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform float age, day;
        varying vec3 sheet;
        void main() {
          float h = sheet.y;
          float run = sheet.x*53. + sin(h*6. + age*5.);
          float lace = sin(run) * cos(run*.43 + h*8. + age*11.);
          float lip = smoothstep(.68, .98, h);
          float wet = smoothstep(-.52, .18, lace + .45 - age*.43 - h*.15);
          float alpha = sheet.z * (.14 + wet*.54 + lip*.21) * (1.-smoothstep(.8,1.52,age));
          vec3 tint = mix(vec3(.18,.56,.67),vec3(.91,.98,1.),.38*wet+.6*lip);
          gl_FragColor = vec4(tint * day, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;
  }

  launch(x: number, y: number, z: number, yaw: number, impact: boolean): void {
    this.age = 0;
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = yaw;
    this.mesh.material.uniforms.impact.value = impact ? 1 : 0;
    this.mesh.material.uniforms.age.value = 0;
    this.mesh.visible = true;
  }

  update(dt: number, light: number): void {
    if (!this.mesh.visible) return;
    this.age += dt;
    this.mesh.material.uniforms.age.value = this.age;
    this.mesh.material.uniforms.day.value = light;
    this.mesh.visible = this.age < 1.52;
  }
}
