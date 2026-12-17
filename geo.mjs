import * as T from "three";
import { Octree } from "three/addons/math/Octree.js";
import { MeshBVH } from "three-mesh-bvh";
import R from "@dimforge/rapier3d-compat";
import { init, NavMeshQuery } from "recast-navigation";
import { generateSoloNavMesh } from "recast-navigation/generators";
import fs from "node:fs";
import assert from "node:assert/strict";
await init();
await R.init();
function audit({
  boxes,
  allow = [],
  seams = [],
  tiles = [],
  routes = [],
  grid,
}) {
  const errors = [],
    world = new R.World({ x: 0, y: 0, z: 0 }),
    items = [];
  // Sweep on the east axis before narrow-phase BVH and Rapier checks.
  const sorted = [...boxes].sort((a, b) => a[1] - a[4] / 2 - (b[1] - b[4] / 2));
  for (const [id, x, y, z, w, h, d, base = 0] of sorted) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d));
    mesh.position.set(x, y, z);
    mesh.updateMatrixWorld();
    const box = new T.Box3().setFromObject(mesh),
      tree = new MeshBVH(mesh.geometry);
    const shape = new R.Cuboid(w / 2, h / 2, d / 2),
      q = new R.Quaternion(0, 0, 0, 1);
    const emit = (type, other) =>
      errors.push({ type, id, other, xyz: [x, y, z] });
    if (y - h / 2 > base + 0.03) emit("float");
    for (let n = items.length - 1; n >= 0; n--) {
      const a = items[n];
      if (a.box.max.x <= box.min.x) {
        items.splice(n, 1);
        continue;
      }
      const overlap = a.box.clone().intersect(box).getSize(new T.Vector3());
      if (
        Math.min(...overlap.toArray()) <= 0.001 ||
        allow.some((pair) => pair.includes(id) && pair.includes(a.id))
      )
        continue;
      const hit = tree.intersectsGeometry(
        a.mesh.geometry,
        mesh.matrixWorld.clone().invert().multiply(a.mesh.matrixWorld),
      );
      const physics = shape.intersectsShape(
        mesh.position,
        q,
        a.shape,
        a.mesh.position,
        q,
      );
      emit(
        physics && (hit || box.containsBox(a.box) || a.box.containsBox(box))
          ? "overlap"
          : "disagreement",
        a.id,
      );
    }
    const oct = new Octree();
    oct.bounds.copy(box).expandByScalar(0.01);
    oct.fromGraphNode(mesh);
    if (
      !oct.rayIntersect(
        new T.Ray(new T.Vector3(x, y + h, z), new T.Vector3(0, -1, 0)),
      ) ||
      !oct.sphereIntersect(
        new T.Sphere(new T.Vector3(x, y - h / 2 - 0.02, z), 0.1),
      )
    )
      emit("octree");
    items.push({ id, mesh, box, shape });
  }
  world.free();
  for (const [id, a, b] of seams)
    if (Math.hypot(...a.map((v, i) => v - b[i])) > 0.02)
      errors.push({ type: "seam", id, xyz: a, b });
  if (routes.length) {
    const v = grid?.v || [],
      i = grid?.i || [];
    for (const [x, z, X, Z, y = 0] of tiles) {
      let k = v.length / 3;
      v.push(x, y, z, x, y, Z, X, y, Z, X, y, z);
      i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const { navMesh } = generateSoloNavMesh(
      new Float32Array(v),
      new Uint32Array(i),
      { cs: 0.2, ch: 0.1, walkableRadius: 2 },
    );
    assert(navMesh);
    const query = new NavMeshQuery(navMesh);
    for (const [id, start, end] of routes) {
      const pt = ([x, y, z]) => ({ x, y, z }),
        r = query.computePath(pt(start), pt(end)),
        p = r.path?.at(-1);
      if (
        !r.path?.length ||
        new T.Vector3().copy(r.path[0]).distanceTo(pt(start)) > 0.5 ||
        !r.success ||
        !p ||
        new T.Vector3().copy(p).distanceTo(pt(end)) > 0.5
      )
        errors.push({ type: "route", id, xyz: end, start });
    }
    query.destroy();
    navMesh.destroy();
  }
  return errors;
}
const good = {
  boxes: [
    ["house", 0, 1, 0, 2, 2, 2],
    ["porch", 1, 1, 0, 1, 2, 1],
    ["next", 2, 1, 0, 1, 2, 1],
  ],
  allow: [["house", "porch"]],
  seams: [["bank", [0, 0, 0], [0, 0.01, 0]]],
  tiles: [[0, 0, 20, 10]],
  routes: [["road", [2, 0, 5], [18, 0, 5]]],
};
assert.deepEqual(audit(good), []);
const bad = audit({
  ...good,
  allow: [],
  boxes: [...good.boxes, ["hut", 8, 2, 0, 1, 1, 1]],
  tiles: [
    [0, 0, 8, 10],
    [12, 0, 20, 10],
  ],
  seams: [["bank", [0, 0, 0], [0, 0.3, 0]]],
});
console.log(JSON.stringify({ expectedFaults: bad }));
assert.deepEqual(
  bad.map((x) => x.type),
  ["overlap", "float", "seam", "route"],
);
if (process.argv[2]) {
  const input = JSON.parse(fs.readFileSync(process.argv[2]));
  const errors = audit(input);
  console.log(
    JSON.stringify({ routes: input.routes?.map((r) => r[0]), errors }),
  );
  if (errors.length) process.exitCode = 1;
}
