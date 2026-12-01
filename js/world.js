import * as T from "../vendor/three.module.min.js";
import { arenaRadius, types } from "./battle.mjs";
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
// Paint the stationary dial once. The two hands pivot independently of the mage.
function makeClockCircle() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  c.translate(128, 128);
  c.lineCap = "round";
  c.fillStyle = "rgba(26,57,91,.50)";
  c.beginPath(); c.arc(0, 0, 119, 0, 2*Math.PI); c.fill();
  c.strokeStyle = "#a6f5ff";
  for (const [radius, width] of [[121,3],[115,1.5],[90,2]]) {
    c.lineWidth = width;
    c.beginPath(); c.arc(0,0,radius,0,2*Math.PI); c.stroke();
  }
  for (let n = 0; n < 60; n++) {
    c.save(); c.rotate(n * Math.PI / 30);
    c.lineWidth = n % 5 ? 1.7 : 4;
    c.beginPath(); c.moveTo(0,-112); c.lineTo(0,n % 5 ? -108 : -100); c.stroke();
    c.restore();
  }
  c.fillStyle = "#fff4c2"; c.textAlign = "center"; c.textBaseline = "middle";
  c.font = "bold 21px Georgia, serif";
  for (const [label,x,y] of [["XII",0,-77],["III",77,0],["VI",0,77],["IX",-77,0]]) c.fillText(label,x,y);
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
  const dial = new T.Mesh(new T.PlaneGeometry(2.85,2.85),
    new T.MeshBasicMaterial({map:texture, transparent:true, depthWrite:false}));
  dial.rotation.x = -Math.PI/2;
  function hand(length, width, color) {
    const shape = new T.Shape();
    shape.moveTo(0,length); shape.lineTo(-width,.16); shape.lineTo(0,-.21);
    shape.lineTo(width,.16); shape.closePath();
    const mesh = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshBasicMaterial({color, side:T.DoubleSide}));
    mesh.position.z = .015; dial.add(mesh);
    return mesh;
  }
  const minute = hand(1.15,.046,0xabffff), hour = hand(.78,.072,0xffdc8b);
  const hub = new T.Mesh(new T.CircleGeometry(.10,12), new T.MeshBasicMaterial({color:0xfff2cc}));
  hub.position.z = .026; dial.add(hub);
  return { dial, minute, hour };
}
// One reusable portal opens in the same plane from which the enemy emerges.
function makeWarpGate() {
  const root = new T.Group();
  const disk = new T.Mesh(new T.CircleGeometry(1, 32),
    new T.MeshBasicMaterial({ color: 0x3a2158, transparent: true, opacity: .8, side: T.DoubleSide }));
  const rim = new T.Mesh(new T.RingGeometry(.87, 1, 40),
    new T.MeshBasicMaterial({ color: 0xcfa4ff, side: T.DoubleSide }));
  rim.position.z = .018;
  const runes = new T.Group();
  const shard = new T.CircleGeometry(.12, 4);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const mark = new T.Mesh(shard, rim.material);
    mark.position.set(Math.cos(a) * .71, Math.sin(a) * .71, .03);
    runes.add(mark);
  }
  root.add(disk, rim, runes);
  root.visible = false;
  return { root, runes };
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
  const clock = makeClockCircle();
  scene.add(clock.dial);
  let clockRise = 1;
  const gate = makeWarpGate();
  scene.add(gate.root);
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
  const ray = new T.Raycaster(), pointer = new T.Vector2(), hit = new T.Vector3();
  const floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function floorAt(clientX, clientY) {
    if (!lastW || !lastH) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    if (!ray.ray.intersectPlane(floor, hit)) return null;
    hit.clampLength(0, arenaRadius);
    return { x: hit.x, z: hit.z };
  }
  let lastW = 0,
    lastH = 0,
    lastRatio = 0;
  const mouseScreen = matchMedia("(hover: hover) and (pointer: fine)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  function render(g, dt, movement, low, calm) {
    calm = calm || reducedMotion.matches;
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
    let halfWidth = Math.max(base*aspect, Math.abs(targetX-cameraX)+.95, Math.abs(g.player.x-cameraX)+.85);
    const zCentre = g.player.z * .74 - 1.35;
    function keepVisible(x, height, z, sideMargin) {
      const vertical = Math.abs((height - .25) * .85 - (z - zCentre) * .53);
      halfWidth = Math.max(halfWidth, (Math.abs(x - cameraX) + .9) / sideMargin,
        (vertical + .75) * aspect / .70);
    }
    gate.root.visible = Boolean(g.gate && g.phase === "fight");
    if (gate.root.visible) {
      const { x, z, opensAt } = g.gate;
      const age = (g.time - opensAt) / 1000;
      gate.root.position.set(x, 1.08, z);
      const scale = calm ? 1 : .65 + .35 * Math.min(1, age * 4);
      gate.root.scale.set(.83 * scale, 1.08 * scale, 1);
      gate.runes.rotation.z = calm ? 0 : age * 2;
      keepVisible(x, 1.08, z, .92);
    }
    for (const e of g.enemies) {
      if (e.type === "M" || e.type === "Z") keepVisible(e.x, 4, e.z, .78);
    }
    // On larger screens show the entire roof in a stationary view, so the
    // ground under the mouse stays in place as the mage approaches it.
    const fullRoof = mouseScreen.matches || (w >= 740 && h >= 600);
    if (fullRoof) halfWidth = Math.max(10.4, 7.5 * aspect);
    const size = halfWidth / aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = size;
    camera.bottom = -size;
    camera.updateProjectionMatrix();
    const x = fullRoof ? 0 : cameraX, z = fullRoof ? 0 : g.player.z * .74;
    camera.position.set(x, 11, z + 16);
    camera.lookAt(x, 0.25, z - 1.35);
    if (gate.root.visible) gate.root.rotation.y = Math.atan2(x - gate.root.position.x, z + 16 - gate.root.position.z);
    player.position.set(g.player.x, 0, g.player.z);
    const moving = g.phase === "fight" && g.chantRate === 1;
    clock.dial.visible = g.phase === "fight" && g.chantRate === 2;
    if (clock.dial.visible) {
      const seconds = g.time * g.chantRate / 1000;
      clockRise = Math.min(1, clockRise + dt * 6);
      clock.dial.position.set(g.player.x, .035 + clockRise*.08 + (calm ? 0 : .018*Math.sin(seconds*3)), g.player.z);
      clock.dial.material.opacity = clockRise * (calm ? .66 : .9);
      clock.minute.rotation.z = -seconds * Math.PI * (calm ? .8 : 1.8) - .4;
      clock.hour.rotation.z = -seconds * Math.PI * .24 + 1.5;
    } else clockRise = 0;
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
    const protection = g.invuln - g.time;
    player.visible = low || calm || g.phase !== "fight" || protection <= 0 || protection % 400 < 300;
    animateFigure(player, { time: g.time, movement: moving ? 1 : 0, cast: playerCast, hurt: playerHurt, calm });
    for (const e of g.enemies) {
      const actor = actors.get(e.id), model = actor.model;
      const warn = e.warnings[0];
      const dx = e.x - g.player.x, dz = e.z - g.player.z;
      const separation = Math.hypot(dx, dz);
      if (separation > .001) model.rotation.y = Math.atan2(-dx, -dz);
      const offset = Math.max(0, types[e.type][6] + .16 - separation);
      model.position.set(e.x - Math.sin(model.rotation.y) * offset, 0,
        e.z - Math.cos(model.rotation.y) * offset);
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
    gate.root.visible = false;
    framingTarget = cameraX = null; linger = 0;
    player.rotation.y = 0;
    playerHurt = playerCast = 0;
    clockRise = 1;
  }
  function bossHead(e) {
    const p = actors.get(e.id).model.position;
    return project(p.x, e.type === "M" ? 3.85 : 3.98, p.z);
  }
  return { render, project, floorAt, bossHead, reset };
}
