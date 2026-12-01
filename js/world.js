import * as T from "../vendor/three.module.min.js";
import { mage, monster, animateFigure } from "./figures.js";
import { tiledRoof, addSkyline } from "./tower.js";
import { createEffects } from "./effects.js";

const shade = new T.DataTexture(
  new Uint8Array([65, 100, 165, 245]),
  4,
  1,
  T.RedFormat,
);
shade.minFilter = shade.magFilter = T.NearestFilter;
shade.needsUpdate = true;
const colors = new Map(),
  geometry = new Map();
function material(color) {
  if (!colors.has(color))
    colors.set(color, new T.MeshToonMaterial({ color, gradientMap: shade }));
  return colors.get(color);
}
function geo(id, make) {
  if (!geometry.has(id)) geometry.set(id, make());
  return geometry.get(id);
}
const cube = new T.BoxGeometry(1, 1, 1);
function part(group, g, col, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new T.Mesh(g, material(col));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  group.add(mesh);
  return mesh;
}
function cone(top, bottom, height, sides = 16) {
  return geo(
    [top, bottom, height, sides].join(":"),
    () => new T.CylinderGeometry(top, bottom, height, sides),
  );
}
export function makeWorld(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-10, 10, 9, -9, 0.1, 160);
  scene.fog = new T.FogExp2(0x665e87, 0.013);
  scene.add(new T.HemisphereLight(0xffedf7, 0x8d92bb, 1.9));
  const sun = new T.DirectionalLight(0xffddb1, 2.3);
  sun.position.set(-8, 12, 7);
  scene.add(sun);
  scene.add(tiledRoof());
  addSkyline(scene);
  part(scene, cone(9, 8.7, 3, 64), 0x475270, 0, -1.52, 0);
  // Keep the parapet low enough to see approaching enemies.
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8,
      x = 9.12 * Math.sin(a),
      z = 9.12 * Math.cos(a);
    part(scene, cone(0.19, 0.31, 0.95, 6), 0x5e697d, x, 0.3, z);
    part(scene, cone(0.25, 0.22, 0.12, 6), 0xe9c595, x, 0.8, z);
    part(
      scene,
      geo("lamp", () => new T.OctahedronGeometry(0.23)),
      0xffdc90,
      x,
      1.02,
      z,
    );
    const b = a + Math.PI / 16,
      rail = part(
        scene,
        cube,
        0x796c85,
        9.13 * Math.sin(b),
        0.26,
        9.13 * Math.cos(b),
        3.45,
        0.1,
        0.11,
      );
    rail.rotation.y = b;
  }
  const shadowGeometry = new T.CircleGeometry(1, 24),
    shadowMaterial = new T.MeshBasicMaterial({
      color: 0x34344f,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
  function shadow(root, size) {
    const m = new T.Mesh(shadowGeometry, shadowMaterial);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(size, size * 0.7, 1);
    m.position.y = 0.02;
    root.add(m);
  }
  const player = mage();
  shadow(player, 0.52);
  player.scale.setScalar(1.18);
  scene.add(player);
  const actors = new Map();
  const effects = createEffects(scene);
  const projected = new T.Vector3(), muzzle = new T.Vector3();
  const gem = player.getObjectByName("spell-origin");
  let playerCast = 0, playerHurt = 0, framingTarget = null, linger = 0, cameraX = null;
  // Project into CSS pixels so labels follow the same camera at every pixel ratio.
  function project(x, y, z) {
    projected.set(x, y, z).project(camera);
    return { x: (projected.x + 1) * lastW / 2, y: (1 - projected.y) * lastH / 2 };
  }
  let lastW = 0,
    lastH = 0,
    lastRatio = 0;
  function render(g, dt, movement, low, calm) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      ratio = Math.min(devicePixelRatio || 1, low ? 1 : 1.7);
    if (!w || !h) return;
    if (w !== lastW || h !== lastH || ratio !== lastRatio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      lastW = w;
      lastH = h;
      lastRatio = ratio;
    }
    let nearest = null, distance = Infinity;
    for (const e of g.enemies) {
      const d = (g.player.x-e.x)**2 + (g.player.z-e.z)**2;
      if (d < distance) { nearest = e; distance = d; }
    }
    const castEvent = g.events.find(ev => ev.kind === "cast");
    if (castEvent) { framingTarget = castEvent; linger = 1.55; }
    else linger = Math.max(0, linger - dt);
    const target = linger > 0 ? framingTarget : nearest;
    const aspect = w / h;
    const base = Math.max(6, Math.min(10, 6 / aspect));
    const center = g.player.x * .8;
    const targetX = target ? target.x : center;
    const gap = Math.max(0, Math.abs(targetX-center) - base*aspect*.67);
    const desired = center + Math.sign(targetX-center)*gap*.62;
    cameraX = cameraX === null ? desired : cameraX + (desired-cameraX)*(1-Math.exp(-dt*6));
    const halfWidth = Math.max(base*aspect, Math.abs(targetX-cameraX)+.95, Math.abs(g.player.x-cameraX)+.85);
    const size = halfWidth / aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = size;
    camera.bottom = -size;
    camera.updateProjectionMatrix();
    const x = cameraX, z = g.player.z * .74;
    camera.position.set(x, 11, z + 16);
    camera.lookAt(x, 0.25, z - 1.35);
    player.position.set(g.player.x, 0, g.player.z);
    const moving = Math.hypot(...movement) > 0.05;
    if (moving) player.rotation.y = Math.atan2(movement[0], movement[1]);
    playerCast = Math.max(0, playerCast - dt * 2.2);
    playerHurt = Math.max(0, playerHurt - dt * 3);
    const alive = new Set();
    for (const e of g.enemies) {
      alive.add(e.id);
      if (!actors.has(e.id)) {
        const model = monster(e.type);
        shadow(model, 0.7);
        scene.add(model);
        actors.set(e.id, { model, hurt: 0, cast: 0 });
      }
    }
    for (const ev of g.events) {
      if (ev.kind === "cast") playerCast = 1;
      if (ev.kind === "hurt") playerHurt = 1;
      const actor = actors.get(ev.id);
      if (actor && ev.kind === "damage") actor.hurt = 1;
      if (actor && ev.kind === "strike") actor.cast = 1;
    }
    animateFigure(player, { time: g.time, movement: moving ? 1 : 0, cast: playerCast, hurt: playerHurt, calm });
    for (const e of g.enemies) {
      const actor = actors.get(e.id), model = actor.model;
      const warn = e.warnings[0];
      model.position.set(e.x, 0, e.z);
      model.rotation.y = Math.atan2(g.player.x - e.x, g.player.z - e.z);
      const warning = warn ? Math.max(0, 1 - (warn.hit - g.time) / warn.duration) : 0;
      animateFigure(model, { time: g.time, movement: e.type === "P" || !warn ? 1 : 0, phase: e.id, warning, cast: actor.cast, hurt: actor.hurt, calm });
      actor.cast = Math.max(0, actor.cast - dt * 2.8);
      actor.hurt = Math.max(0, actor.hurt - dt * 3);
    }
    for (const [id, actor] of actors) {
      if (alive.has(id)) continue;
      scene.remove(actor.model);
      actors.delete(id);
    }
    effects.update(g, dt, low, calm, castEvent && gem ? gem.getWorldPosition(muzzle) : undefined);
    renderer.render(scene, camera);
  }
  function reset() {
    for (const { model } of actors.values()) scene.remove(model);
    actors.clear();
    effects.reset();
    framingTarget = cameraX = null; linger = 0;
    player.rotation.y = 0;
    playerHurt = playerCast = 0;
  }
  return { render, project, reset };
}
