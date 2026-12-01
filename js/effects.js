import * as T from "../vendor/three.module.min.js";

import { lightningTier, lightningBoltCount } from "./battle.mjs";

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
// A local glow at the lightning impact and the jewel that calls it down.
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
const transform = new T.Object3D();
const lightningTiers = [
  { color: 0x2676fa, light: 0xaddaff, ink: 0x123f9e, seconds: .60 },
  { color: 0x236bfa, light: 0xb5deff, ink: 0x1736a2, seconds: .72 },
  { color: 0x295def, light: 0xbfe4ff, ink: 0x1039aa, seconds: .84 },
  { color: 0x3457ef, light: 0xc9eaff, ink: 0x1637aa, seconds: .98 },
  { color: 0x374be9, light: 0xd3f0ff, ink: 0x162fa8, seconds: 1.12 },
  { color: 0x3651ff, light: 0xe2f8ff, ink: 0x162fa8, seconds: 1.30 },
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
      float ripple = stroke(radial - r * (.16 + .84 * progress), .043);
      float inner = 0.;
      if (rings > 1.5) inner = stroke(radial - r*.70, .021);
      if (rings > 2.5) inner = max(inner, stroke(radial - r*.44, .019));
      float lines = max(rim,max(inner,ripple));
      paint = mix(ink,color,.40 + .60*lines);
      paint = mix(paint,light,.70*max(rim,ripple));
      alpha = .075 + .42*ripple + .70*max(rimInk,inner);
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
  attribute float pathStep, across;
  attribute vec3 tangent;
  uniform float width;
  varying float vStep, vAcross;
  void main() {
    vStep = pathStep; vAcross = across;
    vec4 pos = modelViewMatrix * vec4(position,1.);
    vec2 axis = (mat3(modelViewMatrix) * tangent).xy;
    vec2 side = vec2(-axis.y, axis.x) / max(length(axis), .001);
    pos.xy += width * across * side;
    gl_Position = projectionMatrix * pos;
  }
`;
const trailFragment = `
  varying float vStep, vAcross;
  uniform vec3 color, light;
  uniform float head, tail, opacity, surge;
  void main() {
    if (vStep > head || vStep < tail) discard;
    float strength = smoothstep(tail - .001, tail + .20, vStep);
    float pulse = 1.-smoothstep(.015,.18,abs(vStep-surge));
    float taper = (.23 + .77*strength) * (.82 + .18*pulse);
    taper *= mix(.35,1.,smoothstep(0.,.065,vStep));
    float across = abs(vAcross)/taper;
    float alpha = (1.-smoothstep(.34,1.,across))*strength*opacity;
    vec3 c = mix(color, light, (1.-smoothstep(.04,.34+.18*pulse,across))*.94);
    c = mix(c,light,.28*pulse);
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }
`;
function makeTrail(root, points, width, palette) {
  const vertices = [],
    indices = [],
    steps = [],
    sides = [];
  const tangents = [];
  const tangent = new T.Vector3();
  for (let i = 0; i < points.length; i++) {
    const p = points[i], step = i / (points.length - 1);
    tangent.subVectors(points[Math.min(points.length-1,i+1)], points[Math.max(0,i-1)]).normalize();
    for (const side of [-1, 1]) {
      vertices.push(p.x, p.y, p.z);
      tangents.push(tangent.x, tangent.y, tangent.z);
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
  geometry.setAttribute("tangent", new T.Float32BufferAttribute(tangents, 3));
  geometry.setAttribute("pathStep", new T.Float32BufferAttribute(steps, 1));
  geometry.setAttribute("across", new T.Float32BufferAttribute(sides, 1));
  geometry.setIndex(indices);
  const uniforms = {
    color: { value: new T.Color(palette.color) },
    light: { value: new T.Color(palette.light) },
    width: { value: width },
    surge: { value: 0 },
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

// The centre bolt is visible all the way to the ground on the damage frame.
function jaggedPath(start, end, segments, spread, phase, ground = false) {
  const path = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = new T.Vector3().lerpVectors(start,end,t);
    if (i && i < segments) {
      const envelope = Math.sin(t*Math.PI) * spread;
      point.x += envelope * Math.sin(i*2.39 + phase);
      point.z += envelope * Math.cos(i*3.73 + phase);
      if (ground) point.y += envelope * .28 * Math.abs(Math.sin(i*4.17));
    }
    path.push(point);
  }
  return path;
}

function buildSpell(scene, event, length, low, origin) {
  const tier = lightningTier(length);
  const palette = lightningTiers[tier], duration = palette.seconds;
  const root = rootAt(scene,event);
  const seal = floorMark({...event, shape:"circle"},2,palette,Math.ceil(length/20));
  root.add(seal);
  const filament = .20 + tier*.085 + length*.002, height = 6.1 + length*.060;
  const phase = event.x*1.73 + event.z*.94 + length*.37;
  const strokes = [], target = new T.Vector3(0,.11,0);
  function stroke(points, width, delay, kind) {
    const mesh = makeTrail(root,points,width,palette);
    mesh.name = kind;
    strokes.push({mesh, delay});
    return points;
  }
  function polar(radius, angle, y) {
    return new T.Vector3(radius*Math.cos(angle), y, radius*Math.sin(angle));
  }
  const top = polar(.55 + event.r*.14,phase,height);
  const kink = .28 + .085*tier;
  const spine = stroke(jaggedPath(top,target,8+tier,kink,phase),filament,0,"thunderbolt");
  const satellites = lightningBoltCount(length) - 1;
  // Equal-area spacing fills the interior as well as the rim. The golden angle
  // keeps neighbouring bolts from falling on the same radial line.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < satellites; i++) {
    const angle = phase + i*goldenAngle;
    const radius = event.r*.92*Math.sqrt((i+1)/satellites);
    const landing = polar(radius,angle,.11);
    const sky = polar(radius*1.12,angle+.14,height*(.70+.09*(i%4)));
    stroke(jaggedPath(sky,landing,low ? 6 : 9,kink*.8,phase+i+2),
      filament*.76,.026*(1+i%5),"thunderbolt");
  }
  const forks = tier + 1;
  for (let i = 0; i < forks; i++) {
    const joint = spine[Math.floor(spine.length*(.28+.07*i))];
    const angle = phase + .5 + i*TAU/forks;
    const end = polar(event.r*(.49+.07*i),angle,.19);
    stroke(jaggedPath(joint,end,6,kink*.7,phase-i),filament*.48,.025+.018*i,"lightning-fork");
  }
  const arcCount = (tier + 1) * (low ? 1 : 2);
  for (let i = 0; i < arcCount; i++) {
    const angle = phase + i*TAU/arcCount;
    const end = polar(event.r*.85,angle,.09);
    stroke(jaggedPath(target,end,7,event.r*.10,phase+i,true),filament*.50,.09,"ground-arc");
  }
  function glow(parent, color) {
    const sprite = new T.Sprite(new T.SpriteMaterial({map:glint,color,transparent:true,depthWrite:false}));
    parent.add(sprite);
    return sprite;
  }
  const impact = glow(root,palette.light), wand = glow(root,palette.color);
  impact.position.y = .31;
  wand.position.set(origin.x-event.x,origin.y ?? 2.18,origin.z-event.z);
  const sparks = facets(root,palette,(low ? 3 : 6) + tier*(low ? 1 : 3));
  return {
    root, duration,
    draw(age, calm) {
      const t = clamp(age/duration);
      const fade = 1-smooth(t), brightness = calm ? .66 : 1;
      for (const {mesh,delay} of strokes) {
        mesh.visible = age >= delay;
        if (!mesh.visible) continue;
        const u = mesh.material.uniforms;
        u.head.value = delay ? clamp((age-delay)/.11) : 1;
        u.surge.value = calm ? -1 : (age-delay)/.15;
        u.tail.value = -.22;
        u.opacity.value = brightness*fade;
      }
      seal.material.uniforms.progress.value = smooth(clamp(t*2.2));
      seal.material.uniforms.opacity.value = brightness*fade;
      impact.scale.setScalar(event.r*(.56+.45*t));
      impact.material.opacity = brightness * .83 * fade;
      wand.scale.setScalar(.62+.16*tier);
      wand.material.opacity = brightness * Math.max(0,1-age/.20);
      const spread = smooth(clamp(t*1.9));
      sparks.material.opacity = brightness*fade;
      for (let i=0; i<sparks.count; i++) {
        const a=phase+i*TAU/sparks.count, dist=event.r*(.06+spread*(.38+.12*(i%4)));
        const y=.12+Math.sin(Math.PI*t)*(.28+.10*tier)*(calm ? .45 : 1);
        const w=.036+.008*tier;
        putFacet(sparks,i,Math.cos(a)*dist,y,Math.sin(a)*dist,w,w*(2.5+i%3),w,
          .90*Math.cos(a),a,-.90*Math.sin(a));
      }
      sparks.instanceMatrix.needsUpdate = true;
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
