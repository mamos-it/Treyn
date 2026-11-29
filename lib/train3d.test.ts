import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { mapModelRotation } from "./train3d";

test("the model nose points along the map heading after the Mercator Y flip", () => {
  const model = new THREE.Group();
  model.scale.set(1, -1, 1);
  model.rotation.z = mapModelRotation(90);
  model.updateMatrix();
  const east = new THREE.Vector3(0, 1, 0).applyMatrix4(model.matrix);
  assert.ok(east.x > 0.999 && Math.abs(east.y) < 1e-8);
  model.rotation.z = mapModelRotation(0);
  model.updateMatrix();
  const north = new THREE.Vector3(0, 1, 0).applyMatrix4(model.matrix);
  assert.ok(north.y < -0.999 && Math.abs(north.x) < 1e-8);
});
