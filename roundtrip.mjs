// Verify GPU instances independently of the Khronos check.
import fs from "node:fs";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { build } from "./scenery.mjs";
const dir = process.argv[2],
  buffer = fs.readFileSync(dir + "/zone.glb");
const { scene } = await new GLTFLoader().parseAsync(
  buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  "",
);
const original = build(JSON.parse(fs.readFileSync(dir + "/scene.json")));
function collect(root) {
  const instances = [],
    terrain = [];
  root.updateMatrixWorld();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.isInstancedMesh) {
      terrain.push(o.geometry.attributes.position.count);
      return;
    }
    for (let n = 0; n < o.count; n++) {
      const m = new T.Matrix4();
      o.getMatrixAt(n, m);
      m.premultiply(o.matrixWorld);
      instances.push(m.elements);
    }
  });
  return { instances, terrain };
}
const a = collect(original),
  b = collect(scene);
assert.deepEqual(a.terrain, b.terrain);
assert.equal(a.instances.length, b.instances.length);
let max = 0;
a.instances.forEach((m, i) =>
  m.forEach((v, j) => {
    max = Math.max(max, Math.abs(v - b.instances[i][j]));
  }),
);
console.log(
  JSON.stringify({
    instances: a.instances.length,
    terrain: a.terrain.length,
    max,
  }),
);
assert(max < 0.001);
