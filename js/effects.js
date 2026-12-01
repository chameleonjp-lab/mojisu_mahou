import * as T from "../vendor/three.module.min.js";

const TAU = Math.PI * 2;
const clamp = (n) => Math.max(0, Math.min(1, n));
const smooth = (n) => n * n * (3 - 2 * n);
const plane = new T.PlaneGeometry(2, 2);
const crystal = new T.OctahedronGeometry(1);
// Paint each facet once. Unlit effects then keep their volume under every roof light.
const faces = crystal.getAttribute("normal");
const glints = [];
for (let i = 0; i < faces.count; i += 3) {
  const value =
    0.64 +
    0.32 * (faces.getY(i) * 0.58 + faces.getZ(i) * 0.44 - faces.getX(i) * 0.3);
  for (let j = 0; j < 3; j++)
    glints.push(value, value, Math.min(1, value + 0.055));
}
crystal.setAttribute("color", new T.Float32BufferAttribute(glints, 3));
const bell = new T.LatheGeometry(
  [
    [0.28, 0.7],
    [0.58, 0.5],
    [0.61, -0.2],
    [0.8, -0.53],
    [0.88, -0.55],
    [0.88, -0.68],
    [0.7, -0.68],
  ].map(([x, y]) => new T.Vector2(x, y)),
  12,
);
const hoop = new T.TorusGeometry(1, 0.045, 5, 44);
const pillar = new T.CylinderGeometry(0.14, 1, 1, 6, 1, true);
// A pointed, camera-facing glint around the leading crystal, also visible end-on.
function glintMap() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(((x + 0.5) / size) * 2 - 1),
        dy = Math.abs(((y + 0.5) / size) * 2 - 1);
      const haze = 0.32 * Math.pow(Math.max(0, 1 - Math.hypot(dx, dy)), 2.6);
      const rays = Math.max(0, 1 - dx - dy * 13, 1 - dy - dx * 13);
      const start = (y * size + x) * 4;
      pixels.set([255, 255, 255, 255 * Math.min(1, haze + rays)], start);
    }
  const tex = new T.DataTexture(pixels, size, size);
  tex.magFilter = tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
const glint = glintMap();
const yAxis = new T.Vector3(0, 1, 0);
const transform = new T.Object3D();
const direction = new T.Vector3();
const tip = new T.Vector3();
const previous = new T.Vector3();

const spells = [
  { light: 0xcfffff, color: 0x44dbee, ink: 0x137099, flight: 0.23, tail: 0.61 },
  { light: 0xfff2b7, color: 0x56f0ce, ink: 0x187c87, flight: 0.31, tail: 0.73 },
  { light: 0xf0edff, color: 0x94bdff, ink: 0x5048ae, flight: 0.34, tail: 0.87 },
  { light: 0xfff2c7, color: 0xb9c0ff, ink: 0x6255b7, flight: 0.43, tail: 1.02 },
];

const hostile = {
  P: { color: 0xff8358, light: 0xffdb91 },
  F: { color: 0xff7c4b, light: 0xffdf82 },
  S: { color: 0xf2a571, light: 0xffd58c },
  B: { color: 0xf48b98, light: 0xffdcaa },
  M: { color: 0xffa859, light: 0xffd182 },
  Z: { color: 0xf58b91, light: 0xffca86 },
};
const shapes = { circle: 0, line: 1, fan: 2, ring: 3 };

// The same local +Z axis, origin, radius and half-width/angle as the battle's hit tests.
// Drawing the band on the inside leaves the safe hole of a ring completely transparent.
const floorVertex = `
  varying vec2 vLocal, vRoof;
  uniform vec3 bounds;
  void main() {
    vRoof = (modelMatrix * vec4(position, 1.)).xz;
    vLocal = vec2(position.x * bounds.x, -position.y * bounds.y + bounds.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const floorFragment = `
  varying vec2 vLocal, vRoof;
  uniform vec4 dims;
  uniform int shape, mode;
  uniform float progress, opacity, rings;
  uniform vec3 ink, color, light;
  float stroke(float x, float w) { return 1. - smoothstep(w, w + .026, abs(x)); }
  void main() {
    if (dot(vRoof, vRoof) > 81.) discard; // The floor ends at the nine-metre parapet.
    vec2 p = vLocal;
    float r = dims.x, radial = length(p);
    float angle = atan(p.x, p.y + .00001);
    float edge = radial - r;
    float travel = radial / r;
    if (shape == 1) {
      edge = max(abs(p.x) - dims.w, abs(p.y - r*.5) - r*.5);
      travel = p.y / r;
    } else if (shape == 2) {
      float margin = abs(angle) - dims.z;
      edge = max(edge, sin(clamp(margin, -1.57, 1.57)) * radial);
    } else if (shape == 3) {
      edge = max(edge, dims.y - radial);
      travel = (radial - dims.y) / max(.01, r - dims.y);
    }
    if (edge > .001) discard;
    float rim = 1. - smoothstep(.076, .116, -edge);
    float rimInk = 1. - smoothstep(.135, .192, -edge);
    float inset = stroke(edge + .255, .021);
    vec3 paint;
    float alpha;
    if (mode == 2) {
      float t = radial/r;
      float ripple = stroke(radial - r * (.16 + .84 * progress), .043);
      float inner = 0.;
      if (rings > 1.5) inner = stroke(radial - r*.70, .021);
      if (rings > 2.5) inner = max(inner, stroke(radial - r*.44, .019));
      // Etched compass points and minute marks; their tips stay inside the cast radius.
      float clock = abs(sin(angle*12.));
      float ticks = (1.-smoothstep(.08,.21,clock)) * smoothstep(.83,.87,t);
      float diamond = abs(p.x) + abs(p.y);
      float compass = stroke(diamond - r*.43, .017) * step(1.5, rings);
      float lines = max(rim, max(inner, max(compass, ticks)));
      paint = mix(ink, color, max(.16, max(ripple, lines)));
      paint = mix(paint, light, max(rim*.84, ripple*.76));
      alpha = .16 + .49*ripple + .75*max(rimInk, max(inner, max(compass,ticks)));
    } else {
      float stripes = shape == 1 || shape == 2
        ? p.y - abs(p.x)*.68
        : p.x + p.y*.72;
      float hatch = (1. - smoothstep(.025,.065,abs(fract(stripes*.82+.5)-.5)));
      float front = stroke((travel - progress) * r, mode == 0 ? .06 : .13);
      float crest = max(inset*.78, max(front, rim));
      paint = mix(ink, color, .25 + .64*crest + .10*hatch);
      paint = mix(paint, light, max(rim*.96, front*.74));
      alpha = .30 + .14*progress + .12*hatch + .47*max(rimInk, max(front, inset*.65));
      if (mode == 1) alpha = .31 + .59*max(rim, max(front, inset*.7));
    }
    gl_FragColor = vec4(paint, clamp(alpha * opacity * smoothstep(-.001,.026,-edge), 0.,1.));
    #include <colorspace_fragment>
  }
`;
// Hold a small number of compiled materials between attacks. The renderer can
// reuse their programs even after the last visible warning has disappeared.
const shaderPools = new WeakMap();
const floorMaterials = [],
  trailMaterials = [];
function effectShader(pool, options) {
  const reused = pool.pop();
  if (reused) {
    for (const [key, uniform] of Object.entries(options.uniforms))
      reused.uniforms[key].value = uniform.value;
    return reused;
  }
  const material = new T.ShaderMaterial(options);
  shaderPools.set(material, pool);
  return material;
}
function floorMark(w, mode, palette, rings = 1) {
  const r = w.r;
  const half = w.half ?? Math.PI / 4,
    width = w.width ?? 0.7;
  let across = r,
    halfDepth = r,
    center = 0;
  if (w.shape === "line") {
    across = width;
    halfDepth = center = r / 2;
  } else if (w.shape === "fan" && half <= Math.PI / 2) {
    across = r * Math.sin(half);
    halfDepth = center = r / 2;
  }
  const uniforms = {
    bounds: { value: new T.Vector3(across, halfDepth, center) },
    dims: { value: new T.Vector4(r, w.inner ?? 0, half, width) },
    shape: { value: shapes[w.shape] },
    mode: { value: mode },
    rings: { value: rings },
    ink: { value: new T.Color(palette.ink ?? 0x782437) },
    color: { value: new T.Color(palette.color) },
    light: { value: new T.Color(palette.light) },
    progress: { value: 0 },
    opacity: { value: 1 },
  };
  const mat = effectShader(floorMaterials, {
    vertexShader: floorVertex,
    fragmentShader: floorFragment,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.Mesh(plane, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(across, halfDepth, 1);
  mesh.position.set(0, mode === 2 ? 0.052 : 0.07, center);
  mesh.renderOrder = mode === 2 ? 1 : 3;
  return mesh;
}

function rootAt(scene, e) {
  const root = new T.Group();
  root.position.set(e.x, 0, e.z);
  root.rotation.y = e.angle || 0;
  scene.add(root);
  return root;
}
function piece(parent, geometry, color, alpha = 1) {
  const mat = new T.MeshBasicMaterial({
    color,
    vertexColors: geometry === crystal,
    transparent: true,
    opacity: alpha,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(geometry, mat);
  parent.add(mesh);
  return mesh;
}
function destroy(root) {
  root.removeFromParent();
  root.traverse((o) => {
    const spares = shaderPools.get(o.material);
    if (spares && spares.length < 12) spares.push(o.material);
    else o.material?.dispose();
    if (o.userData.ownsGeometry) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}

function buildWarning(scene, w, type) {
  const root = rootAt(scene, w);
  const palette = hostile[type] || hostile.P;
  const mark = floorMark(w, 0, palette);
  root.add(mark);
  let stone;
  if (w.style === "fall") {
    const bellDrop = w.pattern === "falling-bells";
    stone = piece(root, bellDrop ? bell : crystal, palette.color);
    const band = piece(stone, hoop, palette.light);
    band.rotation.set(bellDrop ? Math.PI / 2 : 1.02, 0.3, 0.1);
    band.position.y = bellDrop ? -0.55 : 0;
    band.scale.setScalar(bellDrop ? 0.9 : 1.2);
    if (bellDrop) {
      const clapper = piece(stone, crystal, palette.light);
      clapper.scale.set(0.22, 0.32, 0.22);
      clapper.position.y = -0.77;
    }
  }
  return {
    root,
    draw(progress, calm) {
      mark.material.uniforms.progress.value = progress;
      if (stone) {
        const size = Math.min(0.58, w.r * 0.32);
        const height = w.pattern === "slow-moon" ? 4.4 : 3.3;
        stone.position.y = 0.22 + height * (1 - progress * progress);
        stone.scale.set(size, size * 1.32, size);
        stone.rotation.set(0.18, calm ? 0.32 : progress * 2.7, -0.22);
      }
    },
  };
}

// One batch for the whole crest. Placing the shards from the footprint keeps even
// staggered multi-zone strikes legible on small screens.
function facets(root, palette, count) {
  const mat = new T.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const mesh = new T.InstancedMesh(crystal, mat, count);
  const colors = [new T.Color(palette.color), new T.Color(palette.light)];
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  for (let i = 0; i < count; i++)
    mesh.setColorAt(i, colors[i % 3 === 0 ? 1 : 0]);
  root.add(mesh);
  return mesh;
}
function putFacet(mesh, i, x, y, z, sx, sy, sz, rx, ry, rz) {
  transform.position.set(x, y, z);
  transform.scale.set(sx, sy, sz);
  transform.rotation.set(rx, ry, rz);
  transform.updateMatrix();
  mesh.setMatrixAt(i, transform.matrix);
}

// A raised edge travels across the same area as the decal. Vertex alpha keeps
// the bottom of the wave transparent so that a second warning stays readable.
function waveCrest(root, halfAngle, color) {
  const positions = [],
    colors = [],
    indices = [];
  const slices = Math.ceil(halfAngle * 16);
  for (let i = 0; i <= slices; i++) {
    const f = i / slices,
      angle = (f * 2 - 1) * halfAngle;
    const peak = 0.48 + 0.52 * Math.pow(Math.cos(f * halfAngle * 9), 4);
    for (const [y, brightness, alpha] of [
      [0, 0.33, 0.08],
      [0.7, 0.66, 0.28],
      [0.84, 1, 0.9],
      [1, 0.92, 0.16],
    ]) {
      positions.push(Math.sin(angle), y * peak, Math.cos(angle));
      colors.push(brightness, brightness, brightness, alpha);
    }
    if (i)
      for (let j = 0; j < 3; j++) {
        const k = i * 4 + j;
        indices.push(k - 4, k - 3, k, k, k - 3, k + 1);
      }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const wave = piece(root, geometry, color);
  wave.userData.ownsGeometry = true;
  wave.material.vertexColors = true;
  return wave;
}

function buildStrike(scene, w, low) {
  const root = rootAt(scene, w);
  const palette = hostile[w.type] || hostile.P;
  const mark = floorMark(w, 1, palette);
  root.add(mark);
  const swift = w.style === "quick";
  const duration = swift
    ? 0.42
    : w.style === "fall" || w.style === "eclipse"
      ? 0.78
      : 0.61;
  const n = low ? 5 : w.shape === "ring" ? 16 : 10;
  const flecks = facets(root, palette, n);
  const isLine = w.shape === "line";
  const crest = isLine
    ? piece(root, crystal, palette.light)
    : waveCrest(root, w.shape === "fan" ? w.half : Math.PI, palette.light);
  if (isLine) crest.rotation.x = Math.PI / 2;
  return {
    root,
    duration,
    draw(age, calm) {
      const t = clamp(age / duration),
        s = smooth(t);
      const attack = Math.min(1, t * 5);
      mark.material.uniforms.progress.value = s;
      mark.material.uniforms.opacity.value =
        1 - smooth(clamp((t - 0.48) / 0.52));
      flecks.material.opacity = 1 - s;
      crest.material.opacity = (calm ? 0.66 : 0.9) * (1 - s);
      if (isLine) {
        const reach = w.r * (0.17 + 0.83 * smooth(clamp(t * 2.4)));
        const waist = (w.width ?? 0.7) * (swift ? 0.31 : 0.53);
        crest.position.set(0, swift ? 0.42 : 0.54, reach / 2);
        crest.scale.set(waist * (1 - 0.65 * t), reach / 2, waist);
      } else {
        const inner = w.shape === "ring" ? w.inner : w.r * 0.09;
        const reach =
          inner + (w.r - inner) * (0.12 + 0.875 * smooth(clamp(t * 1.9)));
        const height =
          (calm ? 0.52 : 0.84) * (0.62 + 0.38 * Math.sin(Math.PI * t));
        crest.scale.set(reach, height, reach);
        crest.position.y = 0.08;
      }
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n,
          a = f * TAU;
        let x, z, y, width, len, rx, ry, rz;
        if (w.shape === "line") {
          const rail = i % 2 ? 1 : -1;
          x = rail * (w.width ?? 0.7) * 0.56;
          z = w.r * (0.1 + 0.75 * t + 0.14 * f);
          y = 0.2 + 0.22 * Math.sin(f * Math.PI);
          width = 0.08 + 0.08 * attack;
          len = Math.min(w.r * 0.13, 0.86);
          rx = Math.PI * 0.48;
          ry = 0;
          rz = 0;
        } else if (w.shape === "fan") {
          const angle = (2 * f - 1) * w.half;
          const reach = w.r * (0.16 + 0.72 * s);
          x = Math.sin(angle) * reach;
          z = Math.cos(angle) * reach;
          y = 0.23 + 0.18 * Math.sin(f * Math.PI);
          width = 0.09 + 0.045 * attack;
          len = Math.min(w.r * 0.13, 0.8);
          rx = Math.PI * 0.39;
          ry = angle;
          rz = 0;
        } else {
          const ring = w.shape === "ring";
          const inner = ring ? w.inner : w.r * 0.14;
          const radius =
            inner + (w.r - inner) * (swift ? 0.78 - 0.5 * s : 0.18 + 0.64 * s);
          x = Math.sin(a) * radius;
          z = Math.cos(a) * radius;
          y = 0.3 + (calm ? 0.16 : 0.52) * Math.sin(t * Math.PI);
          width = Math.min(0.18, w.r * 0.1);
          len = swift ? 0.48 : Math.min(0.75, 0.33 + w.r * 0.1);
          rx = 0.56 * Math.cos(a);
          ry = 0;
          rz = -0.56 * Math.sin(a);
        }
        putFacet(flecks, i, x, y, z, width, len, width, rx, ry, rz);
      }
      flecks.instanceMatrix.needsUpdate = true;
    },
  };
}

const trailVertex = `
  attribute float pathStep;
  attribute float across;
  varying float vStep, vAcross;
  void main() {
    vStep = pathStep; vAcross = across;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;
const trailFragment = `
  varying float vStep, vAcross;
  uniform vec3 color, light;
  uniform float head, tail, opacity;
  void main() {
    if (vStep > head || vStep < tail) discard;
    float strength = smoothstep(tail - .001, tail + .20, vStep);
    float taper = .23 + .77*strength;
    float across = abs(vAcross)/taper;
    float alpha = (1.-smoothstep(.70,1.,across))*strength*opacity;
    vec3 c = mix(color, light, (1.-smoothstep(.06,.54,across))*.95);
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }
`;
function makeTrail(root, points, width, palette) {
  const vertices = [],
    indices = [],
    steps = [],
    sides = [];
  const forward = new T.Vector3().subVectors(points.at(-1), points[0]);
  const distance = Math.hypot(forward.x, forward.z);
  const sideX = distance > 0.01 ? forward.z / distance : 1;
  const sideZ = distance > 0.01 ? -forward.x / distance : 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      step = i / (points.length - 1);
    for (const side of [-1, 1]) {
      vertices.push(
        p.x + sideX * width * side,
        p.y,
        p.z + sideZ * width * side,
      );
      steps.push(step);
      sides.push(side);
    }
    if (i) {
      const k = i * 2;
      indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("pathStep", new T.Float32BufferAttribute(steps, 1));
  geometry.setAttribute("across", new T.Float32BufferAttribute(sides, 1));
  geometry.setIndex(indices);
  const uniforms = {
    color: { value: new T.Color(palette.color) },
    light: { value: new T.Color(palette.light) },
    head: { value: 0 },
    tail: { value: -0.22 },
    opacity: { value: 1 },
  };
  const mat = effectShader(trailMaterials, {
    vertexShader: trailVertex,
    fragmentShader: trailFragment,
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
  });
  const mesh = new T.Mesh(geometry, mat);
  mesh.userData.ownsGeometry = true;
  root.add(mesh);
  return mesh;
}

// Local coordinates end at the target. The four silhouettes are a dart, woven
// ribbons, forked lightning and a high comet that descends through a halo.
function spellPath(startX, startY, startZ, tier, strand) {
  const distance = Math.hypot(startX, startZ) || 1;
  const sideX = startZ / distance,
    sideZ = -startX / distance;
  const pts = [];
  const count = tier === 2 ? 12 : 36;
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      arch = Math.sin(t * Math.PI);
    let lift = 0.4 * arch,
      side = 0;
    if (tier === 1) {
      const turn = t * TAU + strand * Math.PI;
      side = Math.sin(turn) * 0.44 * arch;
      lift = (0.7 + 0.34 * Math.cos(turn)) * arch;
    } else if (tier === 2) {
      const jag = Math.sin(i * 8.72 + strand * 1.7);
      side = (0.44 * jag + strand * 0.38) * arch;
      lift = (0.9 + 0.55 * Math.cos(i * 5.12 + strand)) * arch;
    } else if (tier === 3) {
      side = Math.sin(t * TAU + (strand * TAU) / 3) * 0.54 * arch;
      lift = (2.92 + 0.38 * Math.cos(t * TAU + (strand * TAU) / 3)) * arch;
    }
    pts.push(
      new T.Vector3(
        startX * (1 - t) + sideX * side,
        startY * (1 - t) + 0.36 * t + lift,
        startZ * (1 - t) + sideZ * side,
      ),
    );
  }
  return pts;
}
function pointOn(points, t, out) {
  const f = clamp(t) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(f));
  return out.lerpVectors(points[i], points[i + 1], f - i);
}

function buildSpell(scene, event, length, low, origin) {
  const tier = length <= 12 ? 0 : length <= 24 ? 1 : length <= 40 ? 2 : 3;
  const palette = spells[tier],
    flight = palette.flight,
    tail = palette.tail;
  const root = rootAt(scene, event);
  const seal = floorMark(
    { ...event, shape: "circle" },
    2,
    palette,
    Math.ceil(length / 20),
  );
  root.add(seal);
  const count = [1, 2, 2, 3][tier],
    trails = [];
  for (let i = 0; i < count; i++) {
    const pts = spellPath(
      origin.x - event.x,
      origin.y ?? 2.18,
      origin.z - event.z,
      tier,
      i,
    );
    const width = [0.12, 0.12, 0.17, 0.19][tier] * (i ? 0.73 : 1);
    const ribbon = makeTrail(root, pts, width, palette);
    const star = piece(root, crystal, i ? palette.color : palette.light);
    star.scale.set(width * 1.8, width * (tier === 3 ? 3.8 : 2.75), width * 1.8);
    trails.push({ pts, ribbon, star });
  }
  const flare = new T.Sprite(
    new T.SpriteMaterial({
      map: glint,
      color: palette.light,
      transparent: true,
      depthWrite: false,
    }),
  );
  flare.renderOrder = 4;
  root.add(flare);
  const n = (low ? 4 : 7) + tier * (low ? 2 : 4);
  const sparks = facets(root, palette, n);
  let shaft, crown;
  if (tier === 3) {
    shaft = piece(root, pillar, palette.light);
    crown = piece(root, hoop, palette.color);
    crown.rotation.x = Math.PI / 2;
  }
  return {
    root,
    duration: flight + tail,
    draw(age, calm) {
      const head = clamp(age / flight);
      const hit = clamp((age - flight) / tail);
      for (let i = 0; i < trails.length; i++) {
        const { pts, ribbon, star } = trails[i];
        const u = ribbon.material.uniforms;
        u.head.value = head;
        u.tail.value = Math.min(
          1,
          head - (tier === 2 ? 1.05 : 0.74) + hit * 1.85,
        );
        ribbon.visible = u.tail.value < head;
        u.opacity.value = (i ? 0.76 : 1) * (1 - hit);
        star.visible = age < flight;
        if (star.visible) {
          pointOn(pts, head, star.position);
          pointOn(pts, head + 0.012, tip);
          pointOn(pts, head - 0.012, previous);
          direction.subVectors(tip, previous).normalize();
          star.quaternion.setFromUnitVectors(yAxis, direction);
        }
      }
      if (age < flight) {
        flare.position.copy(trails[0].star.position);
        flare.scale.setScalar(0.95 + 0.24 * tier);
        flare.material.opacity = calm ? 0.6 : 0.86;
      } else {
        flare.position.set(0, 0.48 + 0.2 * tier + hit * 0.3, 0);
        const span = Math.min(event.r * 1.55, 2.2 + tier * 0.55);
        flare.scale.setScalar(span * (0.65 + 0.35 * smooth(clamp(hit * 4))));
        flare.material.opacity = (calm ? 0.52 : 0.85) * (1 - hit);
      }
      seal.material.uniforms.progress.value = smooth(clamp(hit * 2.8));
      seal.material.uniforms.opacity.value =
        age < flight ? 0.72 : 1 - smooth(clamp((hit - 0.35) / 0.65));
      sparks.visible = age >= flight;
      if (!sparks.visible) {
        if (shaft) shaft.visible = crown.visible = false;
        return;
      }
      const spread = smooth(clamp(hit * 2.1));
      sparks.material.opacity = 1 - smooth(clamp((hit - 0.18) / 0.82));
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n,
          a = TAU * f + 0.17 * tier;
        const rad = event.r * (0.09 + spread * (0.48 + (0.26 * (i % 3)) / 2));
        const y =
          0.16 +
          (calm ? 0.4 : 0.68 + tier * 0.2) *
            Math.sin(Math.PI * hit) *
            (0.5 + (i % 3) * 0.25);
        const w = (0.075 + 0.018 * tier) * (1 - 0.4 * hit);
        const len = w * (2.2 + (i % 3) * 0.55);
        putFacet(
          sparks,
          i,
          Math.sin(a) * rad,
          y,
          Math.cos(a) * rad,
          w,
          len,
          w,
          0.53 * Math.cos(a),
          a,
          -0.53 * Math.sin(a),
        );
      }
      sparks.instanceMatrix.needsUpdate = true;
      if (shaft) {
        shaft.visible = crown.visible = true;
        const height =
          (calm ? 2.75 : 4.45) *
          (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, hit * 1.5)));
        shaft.position.y = height * 0.5;
        shaft.scale.set(
          0.65 * (1 - hit) + 0.08,
          height,
          0.65 * (1 - hit) + 0.08,
        );
        shaft.material.opacity = (calm ? 0.32 : 0.52) * (1 - hit);
        crown.position.y = 0.15 + 1.45 * spread;
        crown.scale.setScalar(event.r * (0.18 + 0.44 * spread));
        crown.material.opacity = 0.83 * (1 - hit);
      }
    },
  };
}

function buildContact(scene, e) {
  const root = rootAt(scene, e);
  const arc = piece(root, hoop, 0xffb298),
    motes = facets(root, hostile.P, 5);
  arc.rotation.x = Math.PI / 2;
  return {
    root,
    duration: 0.46,
    draw(age, calm) {
      const t = clamp(age / 0.46),
        s = smooth(t);
      arc.position.y = 0.45 + s * (calm ? 0.2 : 0.68);
      arc.scale.setScalar(0.36 + s * 0.45);
      arc.material.opacity = 0.85 * (1 - s);
      motes.material.opacity = 1 - s;
      for (let i = 0; i < motes.count; i++) {
        const a = (i / motes.count) * TAU + 0.28,
          r = 0.29 + 0.4 * s;
        putFacet(
          motes,
          i,
          Math.sin(a) * r,
          1.05 + 0.42 * s,
          Math.cos(a) * r,
          0.085,
          0.24,
          0.085,
          0.72 * Math.cos(a),
          0,
          -0.72 * Math.sin(a),
        );
      }
      motes.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createEffects(scene) {
  const marks = new Map(),
    transient = [];
  function reset() {
    for (const mark of marks.values()) destroy(mark.root);
    for (const fx of transient) destroy(fx.root);
    marks.clear();
    transient.length = 0;
  }
  function update(game, dt, low = false, calm = false, castOrigin) {
    const seen = new Set();
    for (const e of game.enemies || []) {
      for (const w of e.warnings || []) {
        const key = e.id + "/" + w.key;
        let mark = marks.get(key);
        if (!mark) {
          mark = buildWarning(scene, w, e.type);
          marks.set(key, mark);
        }
        seen.add(key);
        mark.draw(clamp(1 - (w.hit - game.time) / w.duration), calm);
      }
    }
    for (const [key, mark] of marks)
      if (!seen.has(key)) {
        destroy(mark.root);
        marks.delete(key);
      }
    // New events get a full first frame even when the frame that delivered them was long.
    for (let i = transient.length - 1; i >= 0; i--) {
      const fx = transient[i];
      fx.age += dt;
      if (fx.age >= fx.duration) {
        destroy(fx.root);
        transient.splice(i, 1);
      } else fx.draw(fx.age, calm);
    }
    for (const e of game.events || []) {
      let fx;
      if (e.kind === "cast")
        fx = buildSpell(scene, e, game.book.length, low, castOrigin ?? e.from);
      if (e.kind === "strike") fx = buildStrike(scene, e, low);
      if (e.kind === "hurt") fx = buildContact(scene, { ...game.player, ...e });
      if (fx) {
        fx.age = 0;
        fx.draw(0, calm);
        transient.push(fx);
      }
    }
  }
  return {
    update,
    reset,
    get active() {
      return transient.length > 0;
    },
  };
}
