import * as T from "three";
import { build } from "./scenery.mjs";
const d = window.DATA,
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(64, innerWidth / innerHeight, 0.08, 1500);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
document.body.append(renderer.domElement);
const $ = (id) => document.getElementById(id);
document.querySelector("h1").textContent = d.name;
const world = build(d, true);
scene.add(world, new T.HemisphereLight(0xfffbeb, 0x8ba392, 1.64));
const sun = new T.DirectionalLight(0xffebbf, 2.25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -50,
  right: 50,
  top: 50,
  bottom: -50,
  near: 1,
  far: 180,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.background = new T.Color(0xbddde7);
const [a, c, b, e] = d.bounds,
  span = Math.max(b - a, e - c);
let x,
  z,
  yaw,
  pitch,
  overview = false,
  active = [],
  keys = new Set(),
  last = performance.now();
const blocked = new Set(d.blocked.map((p) => p.join(",")));
function reset() {
  x = d.path[0][0];
  z = d.path[0][2];
  yaw = Math.atan2(d.path[1][0] - x, z - d.path[1][2]);
  pitch = -0.115;
  overview = false;
  keys.clear();
}
reset();
const ground = (x, z) => {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j;
  const h = (dx, dz) => d.ground[j - c + dz][i - a + dx];
  return u < v
    ? h(0, 0) * (1 - v) + h(0, 1) * (v - u) + h(1, 1) * u
    : h(0, 0) * (1 - u) + h(1, 0) * (u - v) + h(1, 1) * v;
};
function can(u, v) {
  if (u <= a + 0.4 || u >= b - 0.4 || v <= c + 0.4 || v >= e - 0.4)
    return false;
  for (const dx of [-0.32, 0.32])
    for (const dz of [-0.32, 0.32])
      if (blocked.has(Math.floor(u + dx) + "," + Math.floor(v + dz)))
        return false;
  return Math.abs(ground(u, v) - ground(x, z)) <= 0.25;
}
function move(dx, dz) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.13));
  for (let k = 0; k < steps; k++) {
    if (can(x + dx / steps, z)) x += dx / steps;
    if (can(x, z + dz / steps)) z += dz / steps;
  }
}
function toggle() {
  overview = !overview;
  keys.clear();
}
$("switch").onclick = toggle;
onkeydown = (ev) => {
  keys.add(ev.code);
  if (!ev.repeat && ev.code === "KeyM") toggle();
  if (ev.code === "KeyR") reset();
};
onkeyup = (ev) => keys.delete(ev.code);
onblur = () => keys.clear();
renderer.domElement.onpointermove = (ev) => {
  if (ev.buttons === 1) {
    yaw += ev.movementX * 0.004;
    pitch = T.MathUtils.clamp(pitch - ev.movementY * 0.004, -1.2, 1);
  }
};
onresize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
};
onresize();
const ctx = $("map").getContext("2d");
function drawMap() {
  ctx.clearRect(0, 0, 166, 166);
  ctx.save();
  ctx.translate(83, 83);
  ctx.scale(126 / span, 126 / span);
  ctx.translate(-(a + b) / 2, -(c + e) / 2);
  ctx.fillStyle = "#577665";
  ctx.fillRect(a, c, b - a, e - c);
  ctx.strokeStyle = "#f6d294";
  ctx.lineWidth = 2;
  ctx.beginPath();
  d.path.forEach(([u, , v]) => ctx.lineTo(u, v));
  ctx.stroke();
  ctx.fillStyle = "#ffeed3";
  for (const [, u, , v, w, , l] of d.houses)
    ctx.fillRect(u - w / 2, v - l / 2, w, l);
  ctx.translate(x, z);
  ctx.rotate(yaw);
  ctx.scale(span / 120, span / 120);
  ctx.fillStyle = "#69f1fa";
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(4, 4);
  ctx.lineTo(0, 2);
  ctx.lineTo(-4, 4);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "white";
  ctx.fillText("N", 80, 14);
}
function render() {
  const h = ground(x, z);
  if (overview) {
    camera.position.set(
      (a + b) / 2,
      h + span * 1.05,
      (c + e) / 2 + span * 0.45,
    );
    camera.lookAt((a + b) / 2, h, (c + e) / 2);
    scene.fog = null;
  } else {
    camera.position.set(x, h + 1.67, z);
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    scene.fog = new T.Fog(0xbddde7, 31, 78);
  }
  sun.target.position.set(x, h, z);
  sun.position.set(x + 38, h + 62, z + 29);
  active = [];
  for (const chunk of world.children) {
    const [u, v] = chunk.userData.center,
      dist = Math.hypot(x - u, z - v);
    chunk.visible = overview || dist < 78 + d.cell * 0.72;
    if (!chunk.visible) continue;
    active.push(chunk.name);
    for (const m of chunk.children)
      if (m.userData.detail) m.visible = dist < 30 + d.cell * 0.72 || overview;
  }
  $("switch").textContent = overview ? "M　漫遊" : "M　俯瞰";
  $("status").textContent =
    "E " +
    x.toFixed(1) +
    "　H " +
    h.toFixed(1) +
    "　S " +
    z.toFixed(1) +
    "　·　" +
    active.length +
    "/" +
    d.chunks.length +
    " 格";
  drawMap();
  renderer.render(scene, camera);
}
function loop(now) {
  const dt = Math.min(0.08, (now - last) / 1000);
  last = now;
  const f = +keys.has("KeyW") - keys.has("KeyS"),
    s = +keys.has("KeyD") - keys.has("KeyA");
  const step =
    ((keys.has("ShiftLeft") ? 8 : 3.6) * dt) / Math.max(1, Math.hypot(f, s));
  if (!overview && (f || s))
    move(
      step * (Math.sin(yaw) * f + Math.cos(yaw) * s),
      step * (-Math.cos(yaw) * f + Math.sin(yaw) * s),
    );
  render();
  requestAnimationFrame(loop);
}
window.kit = {
  pose: () => [x, ground(x, z), z],
  stats: () => ({ active, overview, calls: renderer.info.render.calls }),
  replay() {
    reset();
    const checkpoints = [];
    for (const p of [...d.path, ...d.path.slice(0, -1).reverse()]) {
      move(p[0] - x, p[2] - z);
      checkpoints.push({
        target: p,
        actual: [x, ground(x, z), z],
        error: Math.hypot(x - p[0], z - p[2], ground(x, z) - p[1]),
      });
    }
    reset();
    return checkpoints;
  },
};
requestAnimationFrame(loop);
