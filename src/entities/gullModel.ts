import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;

/** Style the shared gull in its folded bind pose before cloning the flock.
 * The seven original vertex colours separate plumage, bill, eyes and feet. */
export function styleGull(scene: THREE.Object3D): void {
  const colour = new THREE.Color();
  const white = new THREE.Color(0xfffdf4);
  const shadow = new THREE.Color(0xc4d6e3);
  const mantle = new THREE.Color(0xa4bdd2);
  const slate = new THREE.Color(0x536c89);
  const ink = new THREE.Color(0x192437);
  scene.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    const geometry = node.geometry;
    const { position, color, skinIndex } = geometry.attributes;
    const feathers = node.skeleton.bones.map(b => Number(/WingFeather(\d+)$/.exec(b.name)?.[1] ?? 0));
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const feather = feathers[skinIndex.getX(i)];
      const paint = colour.fromBufferAttribute(color, i).getHex();
      // Positions are normalised Int16. Recess the brow to lengthen the
      // bill while keeping its tip at the representable limit (+1).
      const head = smoothstep(y, 0.31, 0.65);
      const bill = smoothstep(z, 0.78, 1) * head;
      const tail = smoothstep(-z, 0.53, 0.92);
      position.setXYZ(i,
        x * (1 + 0.15 * head + 0.18 * tail - 0.22 * bill),
        y + (y - 0.69) * 0.1 * head - 0.018 * bill * bill + 0.055 * tail,
        z - 0.036 * (head - bill));

      switch (paint) {
        case 0xf0f3f7:
          colour.copy(shadow).lerp(white, smoothstep(y, -0.5, 0.13));
          if (feather) colour.copy(white);
          break;
        case 0x9fa3a8:
          colour.copy(mantle).lerp(slate, 0.75 * smoothstep(-y, -0.26, 0.36));
          if (feather) colour.lerp(ink, smoothstep(feather, 9, 16) * 0.65);
          break;
        case 0xe6e8ea:
          colour.copy(shadow).lerp(white, 0.55);
          break;
        case 0x26262a:
          if (feather) {
            const end = 1 - (16 - feather) * 0.137;
            colour.copy(ink).lerp(white, smoothstep(-z, end - 0.09, end - 0.04));
          } else {
            colour.setHex(z < 0.7 ? 0x101826 : 0x713b27);
          }
          break;
        case 0xc93b22: colour.setHex(0xe68b28); break;
        case 0xedc549:
          colour.setHex(y > 0.71 ? 0xffbf29 : z > 0.91 ? 0xe54c26 : 0xf08a16);
          break;
        case 0xe6a893: colour.setHex(y < -0.85 ? 0xf58032 : 0xffac47); break;
      }
      color.setXYZ(i, colour.r, colour.g, colour.b);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
