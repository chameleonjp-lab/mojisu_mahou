import * as T from "../vendor/three.module.min.js";
import { types } from "./battle.mjs";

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
const ball = geo("ball", () => new T.SphereGeometry(1, 14, 10)),
  cube = new T.BoxGeometry(1, 1, 1);
const ink = new T.MeshBasicMaterial({ color: 0x232038, side: T.BackSide });
function part(group, g, col, x, y, z, sx = 1, sy = 1, sz = 1, outline = false) {
  const mesh = new T.Mesh(g, material(col));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  group.add(mesh);
  if (outline) {
    const rim = new T.Mesh(g, ink);
    rim.scale.setScalar(1.045);
    mesh.add(rim);
  }
  return mesh;
}
function cone(top, bottom, height, sides = 16) {
  return geo(
    [top, bottom, height, sides].join(":"),
    () => new T.CylinderGeometry(top, bottom, height, sides),
  );
}
function ring(group, col, x, y, z, rad, tube) {
  const torus = geo(
    "r" + rad + ":" + tube,
    () => new T.TorusGeometry(rad, tube, 5, 36),
  );
  const m = part(group, torus, col, x, y, z);
  return m;
}
function mage() {
  const root = new T.Group(),
    navy = 0x353863,
    blue = 0x565c9a,
    cream = 0xffdfbf,
    silver = 0xd8dbef,
    gold = 0xe6b465;
  const legs = [];
  for (const k of [-1, 1]) {
    const pivot = new T.Group();
    pivot.position.set(k * 0.17, 0.76, 0);
    root.add(pivot);
    legs.push(pivot);
    part(pivot, ball, 0x3a304c, 0, -0.35, 0.03, 0.12, 0.4, 0.12);
    part(pivot, ball, 0x503044, 0, -0.65, 0.08, 0.15, 0.17, 0.21);
  }
  part(root, cone(0.2, 0.53, 0.72), navy, 0, 1.02, 0, 1, 1, 0.85, true);
  part(root, cone(0.48, 0.54, 0.08), gold, 0, 0.68, 0, 1, 1, 0.86);
  part(root, ball, blue, 0, 1.43, -0.06, 0.41, 0.39, 0.33);
  part(root, cone(0.21, 0.49, 0.31), navy, 0, 1.46, 0, 1, 1, 0.87, true);
  part(root, ball, cream, 0, 1.89, 0, 0.43, 0.44, 0.37, true);
  part(root, ball, silver, 0, 2, -0.08, 0.47, 0.42, 0.37);
  for (const k of [-1, 1]) {
    part(root, ball, silver, k * 0.37, 1.83, 0.06, 0.14, 0.31, 0.2).rotation.z =
      k * -0.18;
    part(root, ball, 0x382b47, k * 0.16, 1.89, 0.342, 0.076, 0.105, 0.024);
    part(root, ball, 0xbd7954, k * 0.16, 1.87, 0.364, 0.053, 0.068, 0.015);
    part(
      root,
      ball,
      0xfff6cc,
      k * 0.16 - 0.015,
      1.92,
      0.382,
      0.021,
      0.028,
      0.013,
    );
    part(root, ball, silver, k * 0.19, 2.1, 0.28, 0.17, 0.18, 0.12).rotation.z =
      k * 0.33;
    part(root, ball, blue, k * 0.37, 1.36, 0.02, 0.15, 0.29, 0.15).rotation.z =
      k * 0.48;
    part(root, ball, cream, k * 0.48, 1.17, 0.08, 0.095, 0.11, 0.095);
  }
  part(root, ball, navy, 0, 2.24, 0, 0.74, 0.085, 0.55, true).rotation.z =
    -0.12;
  const hat = part(
    root,
    cone(0.12, 0.47, 0.65),
    blue,
    -0.07,
    2.55,
    -0.02,
    1,
    1,
    1,
    true,
  );
  hat.rotation.z = 0.24;
  part(root, cone(0.012, 0.15, 0.34), blue, -0.23, 2.96, -0.03).rotation.z =
    0.8;
  part(root, cone(0.43, 0.47, 0.09), gold, 0, 2.31, 0).rotation.z = 0.16;
  part(root, ball, 0xbc4c51, 0, 1.54, 0.07, 0.31, 0.13, 0.25);
  const scarf = part(
    root,
    cone(0.13, 0.035, 0.85, 4),
    0xe26966,
    -0.36,
    1.25,
    -0.35,
  );
  scarf.rotation.z = -0.84;
  part(root, cone(0.033, 0.047, 1.75), 0x955d49, 0.55, 1.39, 0.13);
  ring(root, gold, 0.55, 2.32, 0.13, 0.15, 0.032);
  part(
    root,
    geo("gem", () => new T.OctahedronGeometry(0.13)),
    0x9eeef5,
    0.55,
    2.32,
    0.13,
  );
  // Brooch, collar, stitched hem and a field grimoire remain legible in the overhead view.
  part(
    root,
    geo("brooch", () => new T.OctahedronGeometry(0.085)),
    gold,
    0,
    1.47,
    0.28,
  );
  part(root, cube, 0x906751, -0.38, 1.08, 0.19, 0.28, 0.34, 0.12).rotation.z =
    -0.2;
  part(root, cube, 0xf5d5a2, -0.38, 1.09, 0.26, 0.22, 0.26, 0.028).rotation.z =
    -0.2;
  for (const k of [-1, 1]) {
    part(root, ball, 0xf2a7a2, k * 0.27, 1.79, 0.3, 0.07, 0.025, 0.026);
    part(
      root,
      ball,
      0x5b4057,
      k * 0.16,
      2.0,
      0.34,
      0.074,
      0.016,
      0.022,
    ).rotation.z = -k * 0.08;
    part(root, cube, gold, k * 0.23, 0.8, 0.32, 0.035, 0.17, 0.04).rotation.z =
      -k * 0.26;
  }
  root.userData = { legs, scarf };
  return root;
}
function monster(type) {
  const root = new T.Group(),
    gold = 0xe8b97c;
  const colorsByType = {
    P: 0xe6cce4,
    F: 0xff986b,
    S: 0x8fada9,
    B: 0x9881be,
    M: 0x86a8a3,
    Z: 0x5a466e,
  };
  const c = colorsByType[type],
    wings = [];
  if (type === "P") {
    part(root, ball, c, 0, 0.8, 0, 0.3, 0.3, 0.37, true);
    for (const k of [-1, 1]) {
      const wing = part(
        root,
        cone(0, 0.33, 0.85, 3),
        0xeae1fa,
        k * 0.47,
        1,
        0,
        1,
        1,
        0.55,
        true,
      );
      wing.rotation.z = k * -1.05;
      wings.push(wing);
    }
    part(root, cone(0, 0.13, 0.28, 4), gold, 0, 0.8, 0.35).rotation.x =
      Math.PI / 2;
  } else if (type === "M") {
    part(root, cone(0.54, 0.83, 1.15, 8), c, 0, 0.93, 0, 1, 1, 1, true);
    part(root, ball, 0x51566b, 0, 1.95, 0, 0.57, 0.57, 0.51, true);
    part(root, cone(0.08, 0.74, 0.72, 8), gold, 0, 2.46, 0);
    for (const k of [-1, 1]) {
      part(root, cube, c, k * 0.78, 1.56, 0, 0.76, 0.24, 0.31).rotation.z =
        k * -0.25;
      part(
        root,
        cone(0.23, 0.56, 0.85),
        gold,
        k * 1.12,
        1.19,
        0.05,
        1,
        1,
        1,
        true,
      );
      part(root, ball, 0xb68459, k * 1.12, 0.7, 0.05, 0.16, 0.19, 0.16);
    }
    root.scale.setScalar(1.45);
  } else if (type === "S") {
    part(
      root,
      geo("stone", () => new T.IcosahedronGeometry(1, 0)),
      c,
      0,
      0.8,
      0,
      0.95,
      0.83,
      0.87,
      true,
    );
    for (const k of [-1, 1])
      part(root, cube, 0x82969a, k * 0.57, 0.28, 0.04, 0.46, 0.45, 0.53);
  } else if (type === "F") {
    part(root, ball, c, 0, 1, 0, 0.43, 0.54, 0.4, true);
    for (const k of [-1, 1])
      part(
        root,
        cone(0.015, 0.22, 0.7, 7),
        0xffc278,
        k * 0.22,
        1.59,
        0,
      ).rotation.z = -k * 0.32;
  } else {
    part(
      root,
      cone(0.24, type === "Z" ? 0.9 : 0.54, 1.2, 10),
      c,
      0,
      0.76,
      0,
      1,
      1,
      1,
      true,
    );
    part(root, ball, c, 0, 1.62, 0, 0.41, 0.46, 0.4, true);
    if (type === "Z") {
      ring(root, gold, 0, 2.15, -0.15, 0.65, 0.048);
      root.scale.setScalar(1.55);
    } else part(root, cone(0.13, 0.32, 0.48), gold, 0.51, 1.06, 0.15);
  }
  const eyeY = { P: 0.85, F: 1.08, S: 0.92, B: 1.65, M: 2.02, Z: 1.68 }[type];
  const front = { P: 0.34, F: 0.36, S: 0.68, B: 0.36, M: 0.46, Z: 0.37 }[type];
  for (const k of [-1, 1])
    part(
      root,
      ball,
      type === "M" || type === "Z" ? 0xffc96e : 0x362d46,
      k * 0.14,
      eyeY,
      front,
      0.047,
      0.075,
      0.045,
    );
  root.userData.wings = wings;
  return root;
}
function floorMap() {
  const can = document.createElement("canvas");
  can.width = can.height = 768;
  const c = can.getContext("2d"),
    center = 384;
  c.fillStyle = "#535b79";
  c.fillRect(0, 0, 768, 768);
  for (let band = 0; band < 9; band++) {
    const count = 8 + band * 3,
      off = (band % 2) * 0.15;
    for (let j = 0; j < count; j++) {
      const a = off + (j * 2 * Math.PI) / count,
        b = off + ((j + 1) * 2 * Math.PI) / count;
      c.beginPath();
      c.arc(center, center, 40 * (band + 1), a, b);
      c.arc(center, center, 40 * band + 0.1, b, a, true);
      c.closePath();
      c.fillStyle = ["#77839a", "#8790a4", "#74829a", "#9294a5"][
        (j * 7 + band) % 4
      ];
      c.fill();
      c.strokeStyle = "#58677d";
      c.lineWidth = 2;
      c.stroke();
    }
  }
  for (const r of [95, 104, 295, 300, 365, 370]) {
    c.beginPath();
    c.arc(center, center, r, 0, Math.PI * 2);
    c.strokeStyle = "#d6bc91";
    c.lineWidth = 2;
    c.stroke();
  }
  for (let i = 0; i < 48; i++) {
    c.save();
    c.translate(center, center);
    c.rotate((i * Math.PI) / 24);
    c.fillStyle = "#e6c991";
    c.fillRect(-1.4, 302, 2.8, i % 4 ? 5 : 12);
    c.restore();
  }
  const map = new T.CanvasTexture(can);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
function warningGeometry(w) {
  if (w.shape === "circle") return new T.CircleGeometry(w.r, 48);
  const shape = new T.Shape();
  if (w.shape === "line") {
    shape.moveTo(-0.7, 0);
    shape.lineTo(0.7, 0);
    shape.lineTo(0.7, -w.r);
    shape.lineTo(-0.7, -w.r);
  } else {
    shape.moveTo(0, 0);
    for (let i = 0; i <= 32; i++) {
      const a = -w.half + (2 * w.half * i) / 32;
      shape.lineTo(w.r * Math.sin(a), -w.r * Math.cos(a));
    }
  }
  shape.closePath();
  return new T.ShapeGeometry(shape);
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
  const floor = new T.Mesh(
    new T.CircleGeometry(9, 96),
    new T.MeshToonMaterial({ map: floorMap(), gradientMap: shade }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  part(scene, cone(9, 8.7, 3, 64), 0x475270, 0, -1.52, 0);
  // The painted skyline sits behind the 3D parapet, leaving every escape route visible.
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
  const actors = new Map(),
    marks = new Map(),
    fx = [];
  function unmark(key) {
    const m = marks.get(key);
    if (!m) return;
    scene.remove(m);
    m.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    marks.delete(key);
  }
  function mark(key, w, ghost = false) {
    const g = ghost
        ? new T.RingGeometry(w.r * 0.94, w.r, 40, 1, 0.4, Math.PI * 1.65)
        : warningGeometry(w),
      color = ghost ? 0xbda3eb : 0xff5f32;
    const mesh = new T.Mesh(
      g,
      new T.MeshBasicMaterial({
        color,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.31,
        depthWrite: false,
      }),
    );
    mesh.rotation.order = "YXZ";
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.y = w.angle || 0;
    mesh.position.set(w.x, 0.035, w.z);
    const edge = new T.LineSegments(
      new T.EdgesGeometry(g),
      new T.LineBasicMaterial({ color: ghost ? 0xd9bcff : 0xffbb58 }),
    );
    mesh.add(edge);
    scene.add(mesh);
    marks.set(key, mesh);
    return mesh;
  }
  function effect(event, book) {
    const group = new T.Group(),
      cast = event.kind === "cast";
    group.position.set(event.x, 0.1, event.z);
    const color = cast ? 0x99f5ff : 0xffad5b;
    const layers = cast ? Math.ceil(book.length / 20) : 1;
    for (let i = 0; i < layers; i++) {
      const mesh = new T.Mesh(
        new T.RingGeometry(
          event.r * (1 - i * 0.18) * 0.95,
          event.r * (1 - i * 0.18),
          48,
        ),
        new T.MeshBasicMaterial({
          color,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      group.add(mesh);
    }
    if (cast) {
      const vertices = [
        new T.Vector3(event.from.x - event.x, 1.9, event.from.z - event.z),
        new T.Vector3(
          (event.from.x - event.x) * 0.62,
          2.4,
          (event.from.z - event.z) * 0.62,
        ),
        new T.Vector3(
          (event.from.x - event.x) * 0.48,
          1.35,
          (event.from.z - event.z) * 0.48,
        ),
        new T.Vector3(0, 0.5, 0),
      ];
      group.add(
        new T.Line(
          new T.BufferGeometry().setFromPoints(vertices),
          new T.LineBasicMaterial({ color: 0xffffff, transparent: true }),
        ),
      );
      if (layers === 3)
        group.add(
          new T.Mesh(
            new T.CylinderGeometry(0.25, 0.7, 9, 8),
            new T.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.45,
              depthWrite: false,
            }),
          ),
        );
    }
    scene.add(group);
    fx.push({ group, age: 0 });
  }
  function clearFx(f) {
    scene.remove(f.group);
    f.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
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
    const size = Math.max(6, Math.min(10, 6 / (w / h)));
    camera.left = (-size * w) / h;
    camera.right = (size * w) / h;
    camera.top = size;
    camera.bottom = -size;
    camera.updateProjectionMatrix();
    const x = g.player.x * 0.74,
      z = g.player.z * 0.74;
    camera.position.set(x, 11, z + 16);
    camera.lookAt(x, 0.25, z - 1.35);
    player.position.set(g.player.x, 0, g.player.z);
    const moving = Math.hypot(...movement) > 0.05;
    if (moving) player.rotation.y = Math.atan2(movement[0], movement[1]);
    const stride = moving ? Math.sin(g.time * 0.013) : 0;
    player.userData.legs.forEach(
      (leg, i) => (leg.rotation.x = stride * (i ? -0.65 : 0.65)),
    );
    player.userData.scarf.rotation.x = 0.25 + Math.sin(g.time * 0.006) * 0.13;
    player.visible =
      calm || g.time >= g.invuln || Math.floor(g.time / 90) % 2 === 0;
    const alive = new Set(),
      warnings = new Set();
    for (const e of g.enemies) {
      alive.add(e.id);
      let m = actors.get(e.id);
      if (!m) {
        m = monster(e.type);
        shadow(m, 0.7);
        scene.add(m);
        actors.set(e.id, m);
      }
      m.position.set(e.x, Math.sin(g.time * 0.006 + e.id) * 0.05 + 0.06, e.z);
      m.rotation.y =
        e.warn?.angle ?? Math.atan2(g.player.x - e.x, g.player.z - e.z);
      m.userData.wings?.forEach(
        (wing, i) =>
          (wing.rotation.z =
            (i ? 1 : -1) * (1.05 + 0.3 * Math.sin(g.time * 0.012))),
      );
      for (const [key, w, ghost] of [
        [e.id + "w", e.warn, false],
        [
          e.id + "f",
          e.feint && e.feint.until > g.time
            ? { ...e.feint, shape: "circle", r: 1.6 }
            : null,
          true,
        ],
      ]) {
        if (!w) continue;
        warnings.add(key);
        const markMesh = marks.get(key) || mark(key, w, ghost);
        markMesh.material.opacity = ghost
          ? 0.7
          : 0.2 + 0.32 * (1 - Math.max(0, w.hit - g.time) / w.duration);
      }
    }
    for (const [id, m] of actors)
      if (!alive.has(id)) {
        scene.remove(m);
        actors.delete(id);
      }
    for (const key of marks.keys()) if (!warnings.has(key)) unmark(key);
    for (const ev of g.events)
      if (ev.kind === "cast" || (ev.kind === "strike" && ev.shape === "circle"))
        effect(ev, g.book);
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.age += dt;
      if (f.age > 0.42) {
        clearFx(f);
        fx.splice(i, 1);
      } else
        for (const o of f.group.children)
          o.material.opacity =
            Math.max(0, 1 - f.age / 0.42) *
            (o.geometry.type === "CylinderGeometry" ? 0.4 : 1);
    }
    renderer.render(scene, camera);
  }
  function reset() {
    for (const m of actors.values()) scene.remove(m);
    actors.clear();
    for (const k of marks.keys()) unmark(k);
    fx.splice(0).forEach(clearFx);
    player.visible = true;
  }
  return { render, reset };
}
