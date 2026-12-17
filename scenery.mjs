// AI-assisted shared geometry for preview and GLB.
import * as T from "three";
const cube = new T.BoxGeometry(),
  cone = new T.ConeGeometry(0.5, 1, 8),
  round = new T.DodecahedronGeometry(0.5),
  pole = new T.CylinderGeometry(0.36, 0.5, 1, 7);
function gable() {
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0,
        1, 0.5,
      ],
      3,
    ),
  );
  g.setIndex([
    0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3,
  ]);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}
const roof = gable();
const palette = [0x66854b, 0x9c9a65, 0xdcc198];
export function build(data, preview = false) {
  const group = new T.Group(),
    mats = new Map();
  function material(color) {
    if (!mats.has(color))
      mats.set(
        color,
        new T.MeshStandardMaterial({
          color,
          flatShading: true,
          roughness: 0.88,
        }),
      );
    return mats.get(color);
  }
  for (const chunk of data.chunks) {
    const cell = new T.Group();
    cell.name = chunk.id;
    group.add(cell);
    const [a, c, u, w] = chunk.bounds;
    const inside = (x, z) => x >= a && x < u && z >= c && z < w;
    const ground = new T.BufferGeometry();
    const pos = [],
      rgb = [];
    const col = new T.Color();
    for (let j = 0; j < chunk.i.length; j += 6) {
      const idx = chunk.i[j] * 3,
        x = chunk.v[idx],
        z = chunk.v[idx + 2];
      col
        .setHex(palette[chunk.colors[j / 6]])
        .multiplyScalar(
          0.94 +
            0.06 * Math.sin(13 * x + 7 * z) +
            0.065 * Math.sin(0.4 * x + 0.6 * z),
        );
      for (let k = 0; k < 6; k++) {
        const i = chunk.i[j + k] * 3;
        pos.push(chunk.v[i], chunk.v[i + 1], chunk.v[i + 2]);
        rgb.push(col.r, col.g, col.b);
      }
    }
    ground.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    ground.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    ground.computeVertexNormals();
    const land = new T.Mesh(
      ground,
      new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
    );
    land.receiveShadow = true;
    land.name = "Terrain " + chunk.id;
    cell.add(land);
    const groups = new Map();
    function put(shape, color, x, y, z, sx, sy, sz, angle = 0, detail = false) {
      const key = [shape.id, color, detail].join(":");
      if (!groups.has(key))
        groups.set(key, { shape, color, detail, matrices: [] });
      groups.get(key).matrices.push(
        new T.Matrix4()
          .makeRotationY(angle)
          .scale(new T.Vector3(sx, sy, sz))
          .setPosition(x, y, z),
      );
    }
    for (const [id, x, y, z, W, H, D, [fx, fz], r, style] of data.houses) {
      if (!inside(x, z)) continue;
      const ang = Math.atan2(fx, fz),
        width = fx ? D : W,
        depth = fx ? W : D;
      const wood = 0x553628,
        stone = 0x817668;
      const part = (shape, color, i, j, k, s, t, l, detail = false) =>
        put(
          shape,
          color,
          x + fz * i + fx * k,
          y + j,
          z - fx * i + fz * k,
          s,
          t,
          l,
          ang,
          detail,
        );
      part(
        cube,
        [0xe4cba2, 0xf1deb9, 0xdab58a, 0xf0d9ac][style],
        0,
        H / 2,
        0,
        width,
        H,
        depth,
      );
      part(cube, stone, 0, 0.16, 0, width + 0.1, 0.42, depth + 0.1);
      part(
        roof,
        [0x964831, 0x41656a, 0x853f33, 0x725243][style],
        0,
        H,
        0,
        width + 0.94,
        width * 0.44,
        depth + 0.94,
      );
      part(cube, wood, 0, H - 0.09, 0, width + 0.72, 0.23, depth + 0.8);
      part(
        cube,
        stone,
        width * 0.27,
        H + width * 0.14,
        -depth * 0.23,
        0.57,
        width * 0.41,
        0.58,
        true,
      );
      part(cube, wood, 0, 1, depth / 2 + 0.04, 1.1, 2, 0.14, true);
      part(cube, 0x9f5633, 0, 1, depth / 2 + 0.12, 0.83, 1.86, 0.05, true);
      part(cube, 0x714538, 0, 2.2, depth / 2 + 0.3, 1.65, 0.14, 0.83, true);
      for (const side of [-1, 1]) {
        for (const back of [-1, 1]) {
          part(
            cube,
            wood,
            side * (width / 2 - 0.07),
            H / 2,
            back * (depth / 2 - 0.07),
            0.24,
            H,
            0.24,
            true,
          );
          for (let j = 1.55; j < H - 0.56; j += 2.28) {
            const i = side * width * 0.29,
              k = back * (depth / 2 + 0.04);
            part(cube, wood, i, j, k, 0.85, 1.14, 0.12, true);
            part(cube, 0xffcc7a, i, j, k + back * 0.07, 0.63, 0.9, 0.05, true);
            part(cube, wood, i, j, k + back * 0.1, 0.065, 0.9, 0.05, true);
            part(cube, wood, i, j, k + back * 0.1, 0.63, 0.07, 0.05, true);
            part(
              cube,
              wood,
              side * (width / 2 + 0.03),
              j,
              back * depth * 0.25,
              0.12,
              1.12,
              0.89,
              true,
            );
            part(
              cube,
              0x45626b,
              side * (width / 2 + 0.1),
              j,
              back * depth * 0.25,
              0.08,
              0.93,
              0.65,
              true,
            );
          }
        }
      }
      if (H > 4)
        part(cube, wood, 0, 2.83, 0, width + 0.14, 0.22, depth + 0.14, true);
    }
    for (const [, x, y, z, h, broad] of data.trees) {
      if (!inside(x, z)) continue;
      put(pole, 0x5c4129, x, y + h * 0.25, z, 0.47, h * 0.56, 0.47);
      put(
        broad ? round : cone,
        broad ? 0x507941 : 0x285d4d,
        x,
        y + h * 0.64,
        z,
        h * 0.53,
        h * 0.74,
        h * 0.54,
        x,
      );
      put(
        broad ? round : cone,
        broad ? 0x78a24c : 0x417e5c,
        x + 0.15,
        y + h * 0.84,
        z + 0.12,
        h * 0.38,
        h * 0.48,
        h * 0.39,
        z,
        true,
      );
      for (let j = 1; j <= 3; j++)
        put(
          round,
          0x668d40,
          x + Math.cos(j * x) * 0.63,
          y + 0.12,
          z + Math.sin(j * z) * 0.55,
          0.64,
          0.55,
          0.58,
          j,
          true,
        );
    }
    for (const { shape, color, detail, matrices } of groups.values()) {
      const m = new T.InstancedMesh(shape, material(color), matrices.length);
      matrices.forEach((mat, j) => m.setMatrixAt(j, mat));
      m.name = chunk.id + (detail ? " detail" : " base");
      m.castShadow = m.receiveShadow = true;
      m.userData.detail = detail;
      cell.add(m);
    }
    if (preview) cell.userData.center = [(a + u) / 2, (c + w) / 2];
  }
  return group;
}
