import * as THREE from "three";

export type TrainFamily = "av" | "intercity" | "regionale";

export function trainFamily(category: string, operator: string): TrainFamily {
  const value = category.toUpperCase();
  if (operator === "italo" || /^(FR|FA|AV|NTV)/.test(value)) return "av";
  if (/^(IC|EC|FB)/.test(value)) return "intercity";
  return "regionale";
}

const colors = { green: 0x087d69, amber: 0xc88922, red: 0xcb534a, gray: 0x8b9692 };

export function mapModelRotation(bearing: number): number {
  return bearing * Math.PI / 180;
}

/** A category illustration, not a model of a particular trainset. Nose points toward +Y. */
export function createTrainModel(family: TrainFamily, tone: keyof typeof colors): THREE.Group {
  const group = new THREE.Group();
  const long = family === "av" ? 3.4 : family === "intercity" ? 3.2 : 3;
  const half = family === "av" ? 0.34 : family === "intercity" ? 0.39 : 0.42;
  const nose = family === "av" ? 0.42 : family === "intercity" ? 0.25 : 0.16;
  group.userData.length = long;
  const shell = new THREE.MeshStandardMaterial({ color: family === "av" ? 0xf1f5ef : family === "intercity" ? 0xdbe7e2 : 0xe5ede8, metalness: 0.15, roughness: 0.56 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xaabcb5, metalness: 0.21, roughness: 0.58 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17302f, metalness: 0.07, roughness: 0.38 });
  const accent = new THREE.MeshStandardMaterial({ color: colors[tone], metalness: 0.06, roughness: 0.5 });
  const shape = new THREE.Shape();
  shape.moveTo(-half, -long / 2);
  shape.lineTo(half, -long / 2);
  shape.lineTo(half, long / 2 - nose);
  shape.quadraticCurveTo(half * 0.85, long / 2, half * 0.48, long / 2);
  shape.lineTo(-half * 0.48, long / 2);
  shape.quadraticCurveTo(-half * 0.85, long / 2, -half, long / 2 - nose);
  shape.closePath();
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.025, bevelSegments: 2 }),
    shell
  );
  body.position.z = 0.16;
  group.add(body);
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(half * 1.6, long * 0.76, 0.13), dark);
  underframe.position.set(0, -0.05, 0.14);
  group.add(underframe);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(half * 1.64, long * 0.7, 0.055),roofMaterial
  );
  roof.position.set(0, -0.13, 0.62);
  group.add(roof);
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(half * 1.38, 0.2, 0.035), dark);
  windscreen.position.set(0, long / 2 - nose - 0.03, 0.622);
  group.add(windscreen);
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, long * 0.72, 0.075), accent);
    stripe.position.set(side * (half + 0.027), -0.18, 0.34);
    group.add(stripe);
    for (let index = 0; index < 5; index++) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.33, 0.145), dark);
      window.position.set(side * (half + 0.03), -long * 0.34 + index * long * 0.135, 0.49);
      group.add(window);
    }
    if (family === "regionale") {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.28, 0.3), roofMaterial);
      door.position.set(side * (half + 0.036), -long * 0.24, 0.36);
      group.add(door);
    }
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffe7aa }));
    light.position.set(side * half * 0.52, long / 2 - 0.05, 0.34);
    group.add(light);
    for (const axle of [-long * 0.29, long * 0.22]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.035, 12), dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (half * 0.85), axle, 0.11);
      group.add(wheel);
    }
  }
  const roofAccent = new THREE.Mesh(new THREE.BoxGeometry(half * 1.08, 0.1, 0.015), accent);
  roofAccent.position.set(0, long / 2 - nose - 0.3, 0.658);
  group.add(roofAccent);
  // Small pantograph: a V above the roof reads as rail equipment at preview scale.
  const rodMaterial = new THREE.MeshStandardMaterial({ color: 0x334b49, metalness: 0.3, roughness: 0.5 });
  for (const sign of [-1, 1]) {
    const start = new THREE.Vector3(0, -0.3 + sign * 0.18, 0.66);
    const end = new THREE.Vector3(0, -0.3, 0.85);
    const direction = new THREE.Vector3().subVectors(end, start);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, direction.length(), 6), rodMaterial);
    rod.position.copy(start).add(end).multiplyScalar(0.5);
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    group.add(rod);
  }
  return group;
}

export function disposeTrainModel(group: THREE.Group) {
  group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material.dispose();
  });
}
