import * as T from "../vendor/three.module.min.js";

// All sections are closed solids in model space. Each moving joint shares one
// indexed mesh per surface finish, with its individual paint baked into vertices.
const TAU = Math.PI * 2;
const sides = [-1, 1];
const colorCache = new Map();
const gold = 0xd69648, gilt = 0xffdc8a, bronze = 0x84503c, iron = 0x434454,
  enamel = 0x368b91, gem = 0x8de0d6, ink = 0x302337, ivory = 0xffedcc;
const metal = new Set([gold, gilt, bronze, iron, enamel]);
const finishes = [
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 }),
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.37 }),
];
const sphere = new T.SphereGeometry(1, 16, 12),
  cube = new T.BoxGeometry(1, 1, 1),
  crystal = new T.OctahedronGeometry(1),
  vec = (p) => new T.Vector3(...p);

class Sculpture {
  constructor(node) {
    this.node = node;
    this.batches = new Map();
  }
  paint(geometry, color, matrix) {
    const finish = metal.has(color) ? 1 : 0;
    if (!this.batches.has(finish))
      this.batches.set(finish, { positions: [], normals: [], colors: [], indices: [] });
    const part = this.batches.get(finish), offset = part.positions.length / 3;
    if (!colorCache.has(color)) colorCache.set(color, new T.Color(color));
    const c = colorCache.get(color), p = new T.Vector3(), n = new T.Vector3(),
      normalMatrix = matrix && new T.Matrix3().getNormalMatrix(matrix),
      position = geometry.attributes.position, normal = geometry.attributes.normal;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i);
      if (matrix) { p.applyMatrix4(matrix); n.applyNormalMatrix(normalMatrix); }
      part.positions.push(p.x, p.y, p.z);
      part.normals.push(n.x, n.y, n.z);
      part.colors.push(c.r, c.g, c.b);
    }
    if (geometry.index) for (const i of geometry.index.array) part.indices.push(offset + i);
    else for (let i = 0; i < position.count; i++) part.indices.push(offset + i);
  }
  solid(shape, color, at, scale, rotation = [0, 0, 0]) {
    const m = new T.Matrix4().compose(vec(at),
      new T.Quaternion().setFromEuler(new T.Euler(...rotation)), vec(scale));
    this.paint(shape, color, m);
  }
  oval(c, p, size, rot) { this.solid(sphere, c, p, size, rot); }
  box(c, p, size, rot) { this.solid(cube, c, p, size, rot); }
  jewel(c, p, size, rot) { this.solid(crystal, c, p, size, rot); }
  finish() {
    for (const [finish, data] of this.batches) {
      const geometry = new T.BufferGeometry();
      for (const [name, values] of [["position", data.positions], ["normal", data.normals], ["color", data.colors]])
        geometry.setAttribute(name, new T.Float32BufferAttribute(values, 3));
      geometry.setIndex(data.indices);
      geometry.computeBoundingSphere();
      this.node.add(new T.Mesh(geometry, finishes[finish]));
    }
    this.batches.clear();
  }
}
function joint(parent, name, p = [0, 0, 0]) {
  const node = new T.Group();
  node.name = name; node.position.fromArray(p); parent.add(node);
  return new Sculpture(node);
}
function surface(positions, indices, flat = false) {
  let geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  if (flat) geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  return geo;
}
function connectRings(count, rings) {
  const indices = [];
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < count; j++) {
    const a = i * count + j, b = i * count + (j + 1) % count;
    indices.push(a, a + count, b, b, a + count, b + count);
  }
  for (let j = 1; j < count - 1; j++) {
    const last = (rings - 1) * count;
    indices.push(0, j, j + 1, last, last + j + 1, last + j);
  }
  return indices;
}
// A horizontal section is [height, half width, half depth, center x, center z].
// Warp moves the entire perimeter in 3D (a folded hem or curled brim).
function lathe(b, c, sections, { count = 20, warp, flat = false } = {}) {
  const positions = [];
  sections.forEach(([y, rx, rz, x = 0, z = 0], i) => {
    for (let j = 0; j < count; j++) {
      const a = j * TAU / count;
      const [r, lift] = warp ? warp(a, i, sections.length) : [1, 0];
      positions.push(x + rx * r * Math.cos(a), y + lift, z + rz * r * Math.sin(a));
    }
  });
  b.paint(surface(positions, connectRings(count, sections.length), flat), c);
}
// A hand-shaped sweep along a spline. Width and depth vary independently at
// each knot, so a lock, sleeve, wing quill and horn each have their own profile.
function sweep(b, c, knots, { axis = [1, 0, 0], count = 9, smooth = 2, flat = false } = {}) {
  const points = knots.map(k => vec(k.slice(0, 3))), path = new T.CatmullRomCurve3(points),
    positions = [], length = (knots.length - 1) * smooth, preferred = vec(axis);
  let lastU = null;
  for (let i = 0; i <= length; i++) {
    const t = i / length, p = path.getPoint(t), tangent = path.getTangent(t).normalize(),
      j = Math.min(knots.length - 2, Math.floor(i / smooth)), f = i / smooth - j,
      r = T.MathUtils.lerp(knots[j][3], knots[j + 1][3], f),
      d = T.MathUtils.lerp(knots[j][4] ?? knots[j][3], knots[j + 1][4] ?? knots[j + 1][3], f);
    let u = preferred.clone().addScaledVector(tangent, -preferred.dot(tangent));
    if (u.lengthSq() < 0.015) {
      const fallback = lastU || (Math.abs(tangent.y) < 0.8 ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1));
      u = fallback.clone().addScaledVector(tangent, -fallback.dot(tangent));
    }
    u.normalize();
    if (lastU && u.dot(lastU) < 0) u.negate();
    lastU = u;
    const v = new T.Vector3().crossVectors(u, tangent).normalize();
    for (let k = 0; k < count; k++) {
      const a = TAU * k / count, q = p.clone().addScaledVector(u, r * Math.cos(a)).addScaledVector(v, d * Math.sin(a));
      positions.push(q.x, q.y, q.z);
    }
  }
  b.paint(surface(positions, connectRings(count, length + 1), flat), c);
}
function cord(b, c, points, radius, count = 7) {
  sweep(b, c, points.map(p => [...p, radius]), { count, axis: [0, 0, 1] });
}
function hoop(b, c, p, radius, tube, scale = [1, 1, 1], rot = [0, 0, 0]) {
  b.solid(new T.TorusGeometry(radius, tube, 7, 36), c, p, scale, rot);
}
const fold = (a, i, n) => {
  const amount = 1 - i / (n - 1);
  return [1 + (0.025 + amount * 0.071) * Math.cos(9 * a + i * 0.15), amount * (0.04 * Math.cos(5 * a) + 0.025 * Math.sin(2 * a))];
};
function skirt(b, c, sections) { lathe(b, c, sections, { count: 54, warp: fold }); }
function eye(b, x, y, z, size, iris, outward = 0) {
  const k = Math.sign(x), rot = [0, k * outward, -k * 0.07];
  const layer = (col, dx, dy, dz, w, h, d) => {
    b.oval(col, [x + dx * size, y + dy * size, z + dz * size], [w * size, h * size, d * size], rot);
  };
  layer(ink, 0, 0.018, 0, 1.05, 1, 0.41);
  layer(0xfff0da, 0, -0.05, 0.15, 0.93, 0.80, 0.36);
  layer(iris, -k * 0.045, -0.04, 0.38, 0.63, 0.77, 0.28);
  layer(0x392e44, -k * 0.04, 0.06, 0.51, 0.36, 0.53, 0.18);
  layer(0xfff6de, -0.22, 0.28, 0.66, 0.19, 0.18, 0.09);
}
function bell(b, p, s, body = gold) {
  const [x, y, z] = p;
  // The mouth curls back inward to form a visible hollow, with a separate clapper.
  const rings = [[-0.25,0.06],[-0.22,0.26],[-0.48,0.43],[-0.53,0.51],[-0.48,0.56],[-0.40,0.55],[-0.34,0.48],[-0.03,0.39],[0.20,0.34],[0.32,0.27],[0.39,0.12],[0.40,0.045]];
  lathe(b, body, rings.map(([h,r]) => [y + s*h, r*s, r*s, x,z]), { count: 24 });
  function band(h, radius, thickness, color) {
    hoop(b, color, [x,y+h*s,z], radius*s, thickness*s,[1,1,1],[Math.PI/2,0,0]);
  }
  band(-0.42,0.53,0.027,gilt); band(-0.30,0.46,0.015,bronze); band(0.19,0.34,0.032,gilt);
  b.oval(bronze,[x,y-0.45*s,z],[0.055*s,0.24*s,0.055*s]);
  b.oval(gilt,[x,y-0.62*s,z],[0.15*s,0.14*s,0.15*s]);
  hoop(b,bronze,[x,y+0.49*s,z],0.12*s,0.040*s);
}
function shoe(b, x, z, col, sole) {
  b.oval(sole,[x,0.079,z+0.068],[0.144,0.055,0.212]);
  b.oval(col,[x,0.126,z+0.062],[0.142,0.096,0.203]);
}
function boot(b, x, z, col, sole, height = 0.55, withShoe = true) {
  lathe(b,col,[[0.075,0.105,0.12,x,z],[0.16,0.132,0.146,x,z],[0.26,0.104,0.112,x,z-0.02],[height-0.055,0.129,0.125,x,z-0.025],[height,0.147,0.14,x,z-0.024]], {count:14});
  if (withShoe) shoe(b,x,z,col,sole);
  lathe(b,sole,[[height-0.064,0.132,0.139,x,z-0.025],[height-0.046,0.14,0.143,x,z-0.025],[height-0.022,0.146,0.143,x,z-0.025]],{count:14});
}
const mageExpressions = ["travel", "idle", "cast", "hurt", "cheer"];
function face(b) {
  const skin = 0xf6b995;
  lathe(b,skin,[[1.74,0.07,0.09,0,0.09],[1.78,0.165,0.185,0,0.062],[1.85,0.25,0.257,0,0.037],[1.96,0.326,0.291,0,0.009],[2.075,0.356,0.31,0,-0.006],[2.20,0.345,0.316,0,-0.027],[2.33,0.24,0.24,0,-0.04],[2.39,0.055,0.05,0,-0.04]],{count:32});
  for (const k of sides) {
    b.oval(skin,[k*0.33,1.999,-0.002],[0.066,0.097,0.06],[0,0,-k*0.19]);
    b.oval(0xd48a77,[k*0.36,1.994,0.018],[0.027,0.05,0.036]);
    b.oval(0xedaa92,[k*0.226,1.956,0.233],[0.042,0.018,0.012],[0,k*0.56,0]);
  }
  sweep(b,skin,[[0,2.052,0.287,0.035,0.026],[0,1.984,0.312,0.041,0.036],[0,1.958,0.329,0.042,0.029],[0,1.947,0.304,0.022,0.014]]);
  for (const expression of mageExpressions) {
    const features = joint(b.node, "face-" + expression);
    features.node.visible = expression === "travel";
    sculptExpression(features, expression);
    features.finish();
  }
}
function sculptExpression(b, expression) {
  const resting = expression === "idle", hurt = expression === "hurt", casting = expression === "cast",
    cheering = expression === "cheer";
  for (const k of sides) {
    if (resting || hurt || cheering) {
      // Curved relaxed lids for meditation, angular compressed lids for pain.
      const mid = cheering ? 2.10 : hurt ? 2.075 : 2.027;
      sweep(b,ink,[[k*.045,2.048,.318,.005],[k*.118,mid,.325,.015],
        [k*.176,mid-.004,.303,.013],[k*.236,2.062,.247,.005]],{axis:[0,1,0]});
    } else {
      sweep(b,0xffecdc,[[k*0.047,2.037,0.312,0.011,0.013],[k*0.094,2.039,0.31,0.044,0.017],[k*0.149,2.041,0.29,0.057,0.025],[k*0.198,2.054,0.263,0.043,0.022],[k*0.235,2.069,0.231,0.006,0.01]],{axis:[0,1,0],count:12});
      const pupil=[0,k*0.44,-k*0.05];
      b.oval(0x815043,[k*0.14,2.043,0.304],[0.055,0.061,0.019],pupil);
      b.oval(0xbe7e48,[k*0.139,2.033,0.319],[0.042,0.044,0.012],pupil);
      b.oval(0x3c3043,[k*0.139,2.050,0.324],[0.027,0.041,0.013],pupil);
      b.oval(0xfff2d6,[k*0.14-0.016,2.073,0.337],[0.013,0.012,0.006],pupil);
      b.oval(0xffca7e,[k*0.14+0.021,2.012,0.322],[0.009,0.007,0.004],pupil);
      sweep(b,ink,[[k*0.044,2.041,0.316,0.004],[k*0.089,2.084,0.318,0.009],[k*0.143,2.103,0.305,0.014],[k*0.199,2.092,0.272,0.016],[k*0.248,2.084,0.232,0.004]],{axis:[0,1,0]});
    }
    const inner = hurt ? 2.19 : casting ? 2.11 : 2.153;
    const outer = casting ? 2.194 : hurt ? 2.13 : 2.157;
    sweep(b,0x835653,[[k*.06,inner,.302,.009],[k*.15,(inner+outer)/2+.015,.288,.017],
      [k*.218,outer,.25,.005]],{axis:[0,1,0]});
  }
  if (cheering) {
    b.oval(0x743e4e,[0,1.88,.284],[.091,.048,.018]);
    b.oval(0xf29a93,[0,1.861,.299],[.062,.019,.007]);
  } else if (casting || hurt) {
    const width = hurt ? .074 : .049;
    b.oval(0x743e4e,[0,1.875,.283],[width, hurt ? .031 : .055,.016]);
    b.oval(hurt ? 0xffe0c8 : 0xd78180,[0,hurt ? 1.886 : 1.85,.296],[width*.78,.012,.007]);
  } else if (resting) {
    sweep(b,0xaa5c61,[[-.070,1.895,.273,.005],[-.036,1.879,.286,.008],
      [0,1.875,.294,.01],[.036,1.879,.286,.008],[.070,1.895,.273,.005]],{axis:[0,1,0]});
  } else {
    sweep(b,0xae6867,[[-0.050,1.883,0.277,0.005],[0,1.878,0.289,0.009],[0.047,1.886,0.277,0.004]],{axis:[0,1,0]});
  }
}
function grimoire(b, p) {
  const [x,y,z] = p;
  for (const k of sides) {
    const r=[-0.24,k*0.32,k*0.045], center=[x+k*0.111,y,z+0.038];
    b.box(0x503044,center,[0.244,0.32,0.083],r);
    b.box(0xffdda3,[center[0],y+0.004,center[2]+0.035],[0.222,0.288,0.060],r);
    if(k===-1) for(const dy of [-0.067,-0.012,0.045,0.083])
      b.box(0xb48361,[center[0],y+dy,z+0.105-dy*0.22],[0.132,0.009,0.006],r);
  }
  hoop(b,0xaf7957,[x+0.107,y+0.013,z+0.109],0.055,0.0045,[1,1,1],[-0.24,0.32,0]);
  b.jewel(0xbc8b63,[x+0.107,y+0.013,z+0.113],[0.012,0.04,0.006]);
  b.jewel(0xbc8b63,[x+0.107,y+0.013,z+0.113],[0.042,0.009,0.006]);
  b.box(0xb44343,[x+0.066,y-0.156,z+0.057],[0.025,0.078,0.014],[-0.24,0.32,0]);
  cord(b,gold,[[x,y-0.148,z+0.049],[x,y,z+0.028],[x,y+0.149,z-0.007]],0.018);
}
function hinged(parent, name, pivot, draw) {
  const b = joint(parent, name, pivot);
  draw(b); b.finish();
  for (const child of b.node.children) child.position.sub(vec(pivot));
  return b.node;
}
function pivotAround(root, name, at, objects) {
  const pivot = new T.Group(); pivot.name=name; pivot.position.fromArray(at);
  root.add(pivot);
  for (const object of objects) { pivot.add(object); object.position.sub(pivot.position); }
  return pivot;
}
function makeMage(root) {
  const torsoShell=new T.Group(), headShell=new T.Group(), skirtShell=new T.Group();
  root.add(torsoShell,headShell,skirtShell);
  let b = new Sculpture(skirtShell);
  const navy = 0x302e52, irisBlue = 0x52527f,
    violet = 0x413b66, lining = 0x955963, white = 0xf9e5d0,
    hair = 0xe4d7df, shade = 0xb0a2bd, light = 0xffece5,
    scarlet = 0xbd3f43, red = 0xea6354;
  for (const k of sides) hinged(root,"leg"+k,[k*0.152,0.89,0], a => {
    sweep(a,0x463549,[[k*0.146,0.92,-0.014,0.131],[k*0.15,0.70,0.004,0.13],[k*0.16,0.535,0.004,0.105],[k*0.164,0.492,0,0.087]]);
    hinged(a.node,"knee"+k,[k*0.161,0.536,0],l=>{
      l.oval(0x463549,[k*0.162,0.508,0],[0.101,0.103,0.101]);
      boot(l,k*0.164,k*0.035,0x673f48,0x382b3c,0.505,false);
      l.box(gold,[k*0.166,0.364,k*0.035+0.102],[0.092,0.045,0.024]);
      hinged(l.node,"ankle"+k,[k*0.164,0.147,k*0.035],f=>shoe(f,k*0.164,k*0.035,0x673f48,0x382b3c));
    });
  });
  skirt(b,white,[[0.57,0.396,0.325],[0.60,0.436,0.33],[0.70,0.418,0.31],[1.08,0.23,0.195]]);
  skirt(b,irisBlue,[[0.633,0.448,0.349],[0.663,0.466,0.36],[0.78,0.412,0.315],[0.97,0.31,0.248],[1.15,0.24,0.196]]);
  lathe(b,gold,[[0.676,0.464,0.360],[0.693,0.458,0.354]],{count:54,warp:(a,i)=>fold(a,1.11+0.14*i,5)});
  b.finish(); b=new Sculpture(torsoShell);
  lathe(b,violet,[[1.08,0.244,0.205],[1.18,0.223,0.19],[1.31,0.249,0.207],[1.42,0.305,0.225],[1.52,0.306,0.196],[1.58,0.20,0.152]],{count:22});
  b.oval(0xf2b197,[0,1.667,0.008],[0.105,0.151,0.104]);
  for (const k of sides) {
    sweep(b,navy,[[k*0.19,1.55,-0.04,0.189,0.156],[k*0.284,1.42,-0.11,0.20,0.147],[k*0.298,1.14,-0.144,0.154,0.17],[k*0.365,0.84,-0.205,0.187,0.176],[k*0.399,0.67,-0.27,0.175,0.15],[k*0.46,0.59,-0.325,0.025,0.015]]);
    sweep(b,navy,[[k*0.24,1.48,0.114,0.115,0.080],[k*0.204,1.21,0.147,0.106,0.076],[k*0.235,0.969,0.208,0.109,0.066],[k*0.32,0.695,0.233,0.115,0.036],[k*0.353,0.64,0.25,0.012,0.012]]);
    cord(b,gold,[[k*0.147,1.42,0.216],[k*0.115,1.19,0.212],[k*0.173,0.934,0.275],[k*0.267,0.705,0.277]],0.012);
  }
  lathe(b,0x573b42,[[1.072,0.247,0.214],[1.084,0.255,0.221],[1.17,0.242,0.21],[1.179,0.235,0.204]],{count:24});
  b.box(gold,[0.047,1.124,0.221],[0.131,0.09,0.036]);
  b.box(0x654348,[0.047,1.123,0.242],[0.073,0.048,0.013]);
  for(const dy of [1.246,1.316,1.386]) b.oval(gilt,[0,dy,0.213],[0.023,0.024,0.014]);
  const costume=b; b=new Sculpture(headShell);
  // The back hair sits under the brim. Individual pointed locks turn over the shoulders.
  lathe(b,shade,[[1.84,0.18,0.14,0,-0.136],[1.91,0.323,0.233,0,-0.122],[2.11,0.374,0.331,0,-0.055],[2.30,0.31,0.299,0,-0.037],[2.39,0.161,0.168,0,-0.04]],{count:24});
  for(let j=0;j<11;j++) {
    const a=0.075+(Math.PI-0.15)*j/10, x=Math.cos(a), z=-Math.sin(a), k=j%2?1:-1;
    const from=[0.30*x,2.27,0.294*z-0.047,0.112,0.09];
    sweep(b,j%3===1?shade:hair,[from,[0.364*x,2.08,0.331*z-0.07,0.11,0.092],[0.372*x-0.032,1.89,0.33*z-0.11,0.101,0.073],[0.39*x-0.073,1.765+0.025*k,0.31*z-0.13,0.072,0.057],[0.44*x-0.145,1.67+0.055*k,0.34*z-0.17,0.003,0.004]]);
  }
  face(b);
  for(const k of sides) {
    sweep(b,hair,[[k*0.235,2.30,0.099,0.132,0.096],[k*0.305,2.16,0.163,0.117,0.085],[k*0.326,1.985,0.172,0.083,0.072],[k*0.32,1.849,0.177,0.077,0.065],[k*0.357,1.762,0.16,0.046,0.045],[k*0.407,1.748,0.092,0.004,0.004]]);
    sweep(b,light,[[k*0.282,2.189,0.221,0.026,0.012],[k*0.334,2.001,0.232,0.029,0.014],[k*0.338,1.875,0.229,0.017,0.008],[k*0.355,1.801,0.197,0.002,0.002]]);
    b.oval(gilt,[k*0.361,1.909,0.047],[0.032,0.045,0.028]);
  }
  const bangs=[[-0.265,-0.312,2.012],[-0.165,-0.248,2.086],[-0.038,-0.172,2.142],[0.091,-0.034,2.076],[0.19,0.086,2.141],[0.267,0.205,2.161]];
  for(const [x,tip,y] of bangs) {
    const z=0.318-0.80*x*x;
    sweep(b,x>0.10||x<-0.2?hair:0xdacfdc,[[x+0.048,2.347,z-0.166,0.096,0.067],[x+0.023,2.264,z-0.022,0.096,0.056],[x,2.186,z+0.018,0.080,0.045],[tip,y,z+0.012,0.004,0.005]]);
  }
  // Brim has an underside, a gold welt and an off-centre rolled lip.
  const brim=(a,i,n)=>[1+0.047*Math.cos(3*a-0.5),0.064*Math.cos(a-0.35)+0.044*Math.sin(2*a-0.7)+0.027*Math.cos(3*a+0.5)];
  lathe(b,lining,[[2.286,0.37,0.328,0,-0.013],[2.316,0.553,0.471,-0.022,-0.018],[2.332,0.731,0.593,-0.056,-0.02],[2.353,0.751,0.61,-0.06,-0.02]],{count:48,warp:brim});
  lathe(b,gold,[[2.35,0.751,0.61,-0.06,-0.02],[2.364,0.754,0.61,-0.06,-0.02]],{count:48,warp:brim});
  lathe(b,navy,[[2.364,0.751,0.609,-0.06,-0.02],[2.391,0.652,0.534,-0.047,-0.023],[2.393,0.502,0.433,-0.024,-0.031],[2.404,0.358,0.331,-0.01,-0.029]],{count:48,warp:brim});
  sweep(b,violet,[[0,2.33,-0.026,0.421,0.374],[-0.018,2.466,-0.043,0.379,0.333],[-0.068,2.623,-0.055,0.293,0.267],[-0.13,2.755,-0.087,0.21,0.202],[-0.257,2.867,-0.127,0.15,0.142],[-0.419,2.883,-0.157,0.10,0.10],[-0.541,2.802,-0.191,0.06,0.054],[-0.614,2.689,-0.193,0.005,0.004]],{count:20});
  lathe(b,0x694650,[[2.394,0.415,0.363,-0.009,-0.038],[2.407,0.416,0.363,-0.009,-0.038],[2.494,0.379,0.336,-0.026,-0.046],[2.502,0.372,0.328,-0.029,-0.046]],{count:32,warp:(a)=>[1,0.027*Math.cos(a)]});
  for(const [x,y,z,r] of [[0.215,2.49,0.212,0.101],[-0.075,2.43,0.307,0.033]]) {
    hoop(b,gold,[x,y,z],r,0.012,[1,1,1],[0,0.42,0]);
    b.jewel(gilt,[x,y,z+0.013],[r*0.35,r*0.91,0.019],[0,0.42,-0.3]);
  }
  cord(b,gold,[[-0.35,2.404,0.132],[-0.27,2.393,0.215],[-0.19,2.408,0.264],[-0.103,2.457,0.296]],0.009);
  for(const [x,y,z,sz] of [[-0.134,2.61,0.186,0.033],[-0.206,2.73,0.10,0.024],[-0.241,2.66,0.148,0.017],[-0.337,2.82,-0.021,0.018]]){
    b.jewel(gilt,[x,y,z],[sz*0.42,sz,0.008]);
    b.jewel(gold,[x,y,z],[sz,sz*0.28,0.008]);
  }
  b.finish(); b=costume;
  for(const k of sides) sweep(b,scarlet,[[k*0.10,1.638,0.047,0.116,0.1],[k*0.259,1.569,0.008,0.128,0.128],[k*0.341,1.518,-0.038,0.098,0.125],[k*0.36,1.468,-0.09,0.044,0.059]]);
  sweep(b,red,[[-0.249,1.601,0.018,0.088],[-0.143,1.602,0.143,0.098],[0.065,1.584,0.16,0.092],[0.248,1.61,0.035,0.083]],{axis:[0,1,0]});
  sweep(b,scarlet,[[-0.234,1.59,0.058,0.045,0.02],[-0.143,1.566,0.208,0.042,0.024],[0.021,1.569,0.237,0.035,0.026],[0.158,1.602,0.176,0.013,0.014]],{axis:[0,1,0]});
  b.jewel(gilt,[0.074,1.537,0.228],[0.066,0.075,0.035]);
  hinged(root,"scarf",[-0.22,1.59,-0.115],a=>{
    sweep(a,scarlet,[[-0.2,1.615,-0.085,0.082,0.094],[-0.37,1.558,-0.232,0.149,0.051],[-0.54,1.445,-0.34,0.121,0.054],[-0.70,1.462,-0.41,0.107,0.043],[-0.86,1.534,-0.43,0.044,0.025],[-0.94,1.502,-0.44,0.004,0.004]],{axis:[0,1,0]});
    sweep(a,red,[[-0.23,1.60,-0.11,0.077,0.072],[-0.37,1.466,-0.31,0.084,0.039],[-0.385,1.36,-0.45,0.091,0.038],[-0.53,1.305,-0.527,0.077,0.031],[-0.645,1.339,-0.54,0.003,0.003]],{axis:[0,1,0]});
  });
  for(const k of sides) hinged(root,k===1?"casting-arm":"book-arm",[k*0.275,1.476,-0.01],a=>{
    const hand=k===1?[0.502,1.308,0.26]:[-0.397,1.194,0.292];
    const [hx,hy,hz]=hand, elbow=[k*0.377,1.24,0.005];
    sweep(a,irisBlue,[[k*0.25,1.485,-0.019,0.146,0.126],[k*0.325,1.429,-0.012,0.149,0.13],[k*0.367,1.286,0.004,0.119,0.114],[...elbow,0.103,0.104]]);
    hinged(a.node,k===1?"wand-elbow":"book-elbow",elbow,e=>{
      sweep(e,irisBlue,[[k*0.366,1.271,-0.002,0.094,0.096],[...elbow,0.115,0.112],[k*0.41,hy-0.064,hz*0.49,0.113,0.096],[hx,hy-0.043,hz-0.066,0.103,0.089]]);
    e.oval(white,[hx,hy-0.039,hz-0.051],[0.109,0.113,0.073],[-0.29,0,k*0.1]);
    e.oval(0xf6b995,hand,[0.079,0.092,0.069],[0,0,k*-0.12]);
    if(k===-1) grimoire(e,[-0.425,1.263,0.337]);
    else {
      hinged(e.node,"staff",[0.522,1.309,0.276],s=>{
      sweep(s,0x79504d,[[0.569,0.35,0.199,0.024],[0.522,1.3,0.27,0.038],[0.538,1.79,0.266,0.036],[0.615,2.125,0.246,0.052],[0.643,2.248,0.251,0.042]]);
      for (const dy of [1.24,1.37,2.09]) s.oval(gold,[dy>2?0.604:0.521,dy,0.268],[0.045,0.027,0.046]);
      for(const sign of sides) sweep(s,gold,[[0.616,2.112,0.248,0.031],[0.628+sign*0.11,2.232,0.247,0.039],[0.649+sign*0.098,2.352,0.249,0.025],[0.652+sign*0.041,2.412,0.256,0.006]],{axis:[0,0,1]});
      s.jewel(gem,[0.65,2.292,0.256],[0.080,0.136,0.077],[0,0.6,-0.07]);
      const origin=new T.Object3D();origin.name="spell-origin";origin.position.set(0.65,2.292,0.256);s.node.add(origin);
      });
      for (let j=0;j<3;j++) e.oval(0xf6b995,[0.522,1.276+j*0.029,0.301],[0.053,0.023,0.037]);
    }
    });
  });
  b.finish();
  pivotAround(root,"skirt",[0,1.113,0],[skirtShell]);
  const head=pivotAround(root,"head",[0,1.65,0],[headShell]);
  pivotAround(root,"spine",[0,1.113,0],[torsoShell,head,...["scarf","casting-arm","book-arm"].map(name=>root.getObjectByName(name))]);
  pivotAround(root,"pelvis",[0,0.89,0],root.children.slice());
}
function makePaperwing(root) {
  const b=new Sculpture(root), plum=0x746487, rose=0xcc99bb, lilac=0xd3b9d4,
    paper=0xffeddb, edge=0xebcfb6, inkPurple=0x4e4767;
  // A pinched paper quill has a raised central fold and different planes on each side.
  const quill=(a,c,knots)=>sweep(a,c,knots,{axis:[0,0,1],count:4,smooth:1,flat:true});
  sweep(b,plum,[[0,0.83,-0.54,0.048,0.10],[0,0.94,-0.26,0.256,0.232],[0,0.94,0.04,0.298,0.292],[0,0.96,0.245,0.217,0.233],[0,1.029,0.294,0.10,0.082]],{axis:[1,0,0],count:12});
  b.oval(lilac,[0,0.906,0.089],[0.263,0.272,0.269]);
  for (let i=-1;i<=1;i++) quill(b,i===0?rose:lilac,[[i*0.07,0.947,-0.25,0.06,0.055],[i*0.149,0.94,-0.46,0.087,0.066],[i*0.178,1.014,-0.67,0.073,0.041],[i*0.24,1.09+Math.abs(i)*0.047,-0.85+Math.abs(i)*0.12,0.007,0.004]]);
  for(const k of sides) {
    hinged(root,"wing"+k,[k*0.21,0.97,-0.035],a=>{
      quill(a,lilac,[[k*0.17,0.93,-0.035,0.156,0.12],[k*0.353,1.056,-0.054,0.232,0.155],[k*0.52,1.19,-0.026,0.228,0.109],[k*0.72,1.29,-0.03,0.131,0.056],[k*0.81,1.34,-0.055,0.012,0.014]]);
      const feathers=[[-0.16,0.75,1.21,-0.51,rose],[-0.09,0.90,1.354,-0.422,edge],[-0.015,1.035,1.48,-0.315,paper],[0.074,1.119,1.60,-0.19,lilac]];
      for (const [z,endX,endY,endZ,c] of feathers) quill(a,c,[[k*0.35,1.048,z,0.074,0.081],[k*0.56,1.157,z-0.015,0.122,0.094],[k*(endX-0.20),endY-0.105,endZ+0.048,0.107,0.054],[k*endX,endY,endZ,0.004,0.003]]);
      quill(a,ivory,[[k*0.212,1.017,0.099,0.07,0.052],[k*0.417,1.178,0.119,0.099,0.072],[k*0.594,1.30,0.095,0.062,0.042],[k*0.746,1.39,0.059,0.003,0.002]]);
    });
    sweep(b,gold,[[k*0.102,0.769,0.027,0.033],[k*0.121,0.679,0.028,0.029],[k*0.118,0.662,0.115,0.022],[k*0.123,0.68,0.15,0.005]],{count:6});
  }
  lathe(b,plum,[[0.994,0.139,0.134,0,0.10],[1.057,0.266,0.222,0,0.105],[1.21,0.298,0.256,0,0.102],[1.348,0.225,0.223,0,0.084],[1.395,0.118,0.15,0,0.052]],{count:16});
  for(const k of sides) {
    b.oval(paper,[k*0.123,1.168,0.279],[0.149,0.138,0.105],[0,k*0.28,k*-0.187]);
    eye(b,k*0.127,1.184,0.366,0.070,0xa86246,0.3);
    quill(b,paper,[[k*0.058,1.276,0.328,0.062,0.052],[k*0.165,1.317,0.262,0.082,0.072],[k*0.247,1.377,0.201,0.057,0.048],[k*0.319,1.454,0.165,0.003,0.002]]);
    quill(b,rose,[[k*0.208,1.329,0.096,0.049,0.043],[k*0.285,1.414,0.04,0.052,0.044],[k*0.324,1.49,-0.016,0.004,0.003]]);
    quill(b,ivory,[[k*0.044,1.016,0.288,0.053,0.035],[k*0.090,0.93,0.332,0.067,0.045],[k*0.131,0.844,0.292,0.003,0.003]]);
  }
  sweep(b,gold,[[0,1.169,0.339,0.078,0.058],[0,1.142,0.412,0.065,0.056],[0,1.105,0.474,0.028,0.031],[0,1.06,0.478,0.003,0.002]],{count:4,flat:true});
  b.jewel(inkPurple,[0,1.282,0.332],[0.039,0.046,0.02]); b.finish();
}
function makeLantern(root) {
  const b=new Sculpture(root), rust=0x9b433b, orange=0xec773a,
    amber=0xffaf44, lemon=0xffe390, charcoal=0x593642;
  for(const k of sides) {
    hinged(root,"leg"+k,[k*0.182,0.56,-0.018],l=>{
    sweep(l,charcoal,[[k*0.182,0.58,-0.018,0.111],[k*0.194,0.355,0.022,0.113],[k*0.239,0.198,-0.016,0.089]]);
    l.oval(rust,[k*0.23,0.133,0.039],[0.153,0.109,0.17]);
    for(let j=0;j<2;j++) l.jewel(amber,[k*(0.19+0.073*j),0.096,0.155],[0.05,0.053,0.075]);
    });
  }
  lathe(b,rust,[[0.393,0.173,0.166],[0.45,0.274,0.255],[0.66,0.321,0.296],[0.878,0.29,0.233],[0.96,0.198,0.179]],{count:16});
  b.oval(orange,[0,0.662,0.125],[0.273,0.294,0.197]);
  b.oval(amber,[0,0.681,0.272],[0.154,0.161,0.079]);
  lathe(b,iron,[[0.440,0.243,0.241],[0.466,0.307,0.279],[0.512,0.311,0.288],[0.54,0.298,0.283]],{count:16});
  sweep(b,rust,[[0,0.473,-0.175,0.116],[0.124,0.442,-0.369,0.098],[0.199,0.488,-0.521,0.071],[0.20,0.598,-0.593,0.045],[0.137,0.682,-0.574,0.019]],{count:10});
  sweep(b,amber,[[0.152,0.58,-0.59,0.025],[0.165,0.672,-0.575,0.072],[0.12,0.756,-0.56,0.047],[0.151,0.855,-0.56,0.003]]);
  for(const k of sides) {
    const up=k===1?0.075:0;
    sweep(b,rust,[[k*0.249,0.847,-0.009,0.132],[k*0.369,0.77,0.001,0.13],[k*0.427,0.65+up,0.037,0.104],[k*0.451,0.61+up,0.141,0.105],[k*0.46,0.584+up,0.202,0.078]],{count:10});
    b.oval(iron,[k*0.446,0.652+up,0.097],[0.11,0.101,0.087]);
    for(let j=0;j<3;j++) b.oval(orange,[k*(0.416+0.043*j),0.568+up,0.209-Math.abs(1-j)*0.014],[0.032,0.06,0.041]);
  }
  // The cheeks form the lantern globe, with a solid cast crown and bent ribs on its back.
  lathe(b,orange,[[0.842,0.158,0.16,0,0.018],[0.90,0.283,0.251,0,0.025],[1.012,0.366,0.302,0,0.028],[1.165,0.37,0.306,0,0.015],[1.281,0.311,0.261],[1.343,0.218,0.196]],{count:24});
  lathe(b,iron,[[0.852,0.184,0.187],[0.872,0.245,0.221],[0.905,0.278,0.249],[0.925,0.273,0.247]],{count:16});
  for (const a of [0,0.52,1.04,1.57,2.10,2.62,3.14]) {
    const co=Math.cos(a),si=-Math.sin(a);
    cord(b,bronze,[[0.225*co,0.9,0.21*si],[0.365*co,1.05,0.306*si],[0.363*co,1.16,0.3*si],[0.289*co,1.29,0.249*si]],0.022);
  }
  for(const k of sides) {
    eye(b,k*0.142,1.124,0.284,0.079,0xbd4938,0.38);
    sweep(b,charcoal,[[k*0.045,1.149,0.332,0.026],[k*0.132,1.201,0.321,0.048],[k*0.224,1.224,0.274,0.04],[k*0.308,1.244,0.191,0.008]],{axis:[0,1,0]});
    sweep(b,gilt,[[k*0.105,0.991,0.314,0.029],[k*0.113,1.026,0.329,0.023],[k*0.119,1.056,0.323,0.002]],{count:7});
    sweep(b,lemon,[[k*0.249,1.248,0.025,0.091],[k*0.332,1.326,-0.004,0.079],[k*0.367,1.437,-0.022,0.042],[k*0.354,1.502,-0.031,0.003]],{count:9});
  }
  b.oval(charcoal,[0,1.013,0.313],[0.105,0.041,0.025]);
  b.oval(amber,[0,1.08,0.321],[0.054,0.047,0.046]);
  lathe(b,iron,[[1.272,0.294,0.259],[1.285,0.323,0.278],[1.332,0.299,0.264],[1.359,0.24,0.203]],{count:16});
  lathe(b,gold,[[1.294,0.325,0.281],[1.316,0.316,0.277]],{count:16});
  hinged(root,"flame",[0,1.325,0],a=>{
    sweep(a,orange,[[0,1.319,0,0.197,0.181],[-0.037,1.416,-0.004,0.215,0.188],[-0.033,1.541,-0.021,0.159,0.131],[0.02,1.674,-0.038,0.129,0.098],[0.109,1.797,-0.057,0.072,0.047],[0.102,1.922,-0.059,0.004,0.004]]);
    sweep(a,amber,[[-0.14,1.341,0.012,0.103,0.101],[-0.196,1.455,0.006,0.123,0.093],[-0.222,1.557,-0.004,0.078,0.062],[-0.202,1.677,0.019,0.005,0.004]]);
    sweep(a,lemon,[[0.012,1.351,0.137,0.128,0.068],[-0.013,1.426,0.146,0.117,0.066],[0.008,1.505,0.126,0.073,0.048],[0.049,1.605,0.069,0.045,0.039],[0.053,1.694,0.031,0.003,0.003]]);
  });
  b.finish();
}
function makeStoneShell(root) {
  const b=new Sculpture(root), stone=0x536f74, teal=0x789b92, sage=0x9bae9c,
    groove=0x465e66, sand=0xc4b58c;
  b.oval(sand,[0,0.493,-0.018],[0.571,0.294,0.638]);
  b.oval(groove,[0,0.711,-0.071],[0.708,0.55,0.742]);
  function scute(normal, width, length, paint, rotation=0) {
    const n=vec(normal).normalize(), u=new T.Vector3(1,0,0).addScaledVector(n,-n.x).normalize(),
      v=new T.Vector3().crossVectors(n,u), positions=[],indices=[], count=6;
    for(const [spread,raised] of [[1,-0.007],[0.95,0.037],[0.69,0.083],[0.10,0.108]]) {
      for(let j=0;j<count;j++) {
        const a=rotation+TAU*j/count,
          q=n.clone().addScaledVector(u,Math.tan(width)*spread*Math.cos(a)).addScaledVector(v,Math.tan(length)*spread*Math.sin(a)).normalize();
        positions.push(q.x*(0.714+raised),0.702+q.y*(0.565+raised),-0.069+q.z*(0.747+raised));
      }
    }
    for(let l=0;l<3;l++)for(let j=0;j<count;j++){
      const a=l*count+j, next=l*count+(j+1)%count;
      indices.push(a,next,a+count,next,next+count,a+count);
    }
    for(let i=1;i<5;i++)indices.push(18,18+i,19+i);
    b.paint(surface(positions,indices,true),paint);
  }
  const paints=[0x789992,0x98b09b,0x88a49c,0x708d8c];
  scute([0,1,0],0.38,0.425,sage,0.02);
  for(let i=0;i<6;i++){
    const a=TAU*i/6;
    scute([Math.sin(a)*0.61,0.816,Math.cos(a)*0.61],0.335,0.355,paints[i%4],0.16);
  }
  for(let i=0;i<12;i++){
    const a=TAU*(i+0.42)/12;
    scute([Math.sin(a)*0.949,0.325,Math.cos(a)*0.949],0.36,0.318,paints[(i+2)%4],0.28);
  }
  hoop(b,stone,[0,0.623,-0.069],0.686,0.050,[1,1.08,0.75],[Math.PI/2,0,0]);
  sweep(b,stone,[[0,0.46,-0.557,0.166,0.15],[0.04,0.40,-0.74,0.159,0.127],[0.084,0.352,-0.919,0.106,0.079],[0.127,0.372,-1.035,0.015,0.018]],{count:10});
  for(const k of sides)for(const front of [-1,1]) {
    const z=front>0?0.36:-0.424;
    hinged(root,"paw"+k+","+front,[k*0.406,0.535,z],l=>{
    sweep(l,stone,[[k*0.406,0.535,z,0.173,0.17],[k*0.536,0.432,z+0.016,0.173,0.18],[k*0.608,0.276,z-0.013,0.16,0.15],[k*0.648,0.126,z+0.031,0.148,0.159]],{count:10});
    l.oval(teal,[k*0.602,0.304,z-0.014],[0.19,0.106,0.177],[0,0,k*-0.22]);
    l.oval(groove,[k*0.649,0.124,z+0.059],[0.177,0.10,0.19]);
    for(let j=-1;j<=1;j++) sweep(l,sand,[[k*0.649+j*0.081,0.135,z+0.168,0.049,0.050],[k*0.655+j*0.085,0.103,z+0.223,0.044,0.034],[k*0.662+j*0.09,0.088,z+0.262,0.007,0.008]],{count:7});
    });
  }
  sweep(b,stone,[[0,0.64,0.352,0.247,0.197],[0,0.61,0.576,0.229,0.17],[0,0.655,0.717,0.225,0.173]],{count:12});
  b.oval(sand,[0,0.586,0.793],[0.233,0.12,0.218]);
  b.oval(teal,[0,0.70,0.769],[0.278,0.225,0.246]);
  for(const k of sides) {
    eye(b,k*0.179,0.708,0.925,0.054,0xb8843e,0.52);
    sweep(b,sage,[[k*0.058,0.795,0.951,0.042],[k*0.151,0.828,0.905,0.077],[k*0.235,0.823,0.824,0.075],[k*0.251,0.781,0.743,0.038]],{axis:[0,1,0],count:6,flat:true});
    sweep(b,sand,[[k*0.17,0.836,0.746,0.071],[k*0.207,0.917,0.688,0.045],[k*0.206,0.974,0.644,0.006]],{count:7});
  }
  sweep(b,0x829187,[[0,0.75,0.904,0.114,0.079],[0,0.702,0.993,0.112,0.079],[0,0.641,1.052,0.058,0.045],[0,0.608,1.044,0.012,0.012]],{count:8});
  for(const k of sides)b.oval(groove,[k*0.05,0.727,0.997],[0.014,0.009,0.011]);
  b.finish();
}
function makeBellRinger(root) {
  const b=new Sculpture(root), violet=0x766186, purple=0x4f4466,
    muted=0xab93ad, lining=0xb46f7e, fur=0xf3cca6, charcoal=0x574152;
  for(const k of sides){
    hinged(root,"leg"+k,[k*0.145,0.65,-0.014],l=>{
    sweep(l,charcoal,[[k*0.145,0.67,-0.014,0.111],[k*0.159,0.40,0.032*k,0.096],[k*0.174,0.24,0.039*k,0.081]]);
    boot(l,k*0.18,k*0.045,0x68505a,0x423745,0.31);
    });
  }
  skirt(b,lining,[[0.396,0.334,0.279],[0.427,0.364,0.305],[0.57,0.315,0.266],[0.92,0.233,0.2]]);
  skirt(b,purple,[[0.473,0.381,0.297],[0.53,0.396,0.318],[0.74,0.327,0.283],[0.98,0.246,0.189],[1.15,0.209,0.155]]);
  lathe(b,bronze,[[0.785,0.318,0.281],[0.802,0.324,0.282],[0.859,0.308,0.267]],{count:20});
  b.jewel(gilt,[0.025,0.828,0.286],[0.06,0.055,0.034]);
  b.oval(violet,[0,1.066,-0.031],[0.308,0.241,0.228]);
  sweep(b,muted,[[0,0.678,-0.206,0.084],[0.153,0.655,-0.341,0.081],[0.248,0.707,-0.483,0.089],[0.273,0.842,-0.531,0.073],[0.218,0.91,-0.511,0.031],[0.18,0.912,-0.486,0.008]]);
  // Hood cups the skull from the back, with a turned edge framing the muzzle.
  lathe(b,violet,[[1.082,0.166,0.132,0,-0.032],[1.151,0.314,0.265,0,-0.03],[1.34,0.376,0.325,0,-0.041],[1.51,0.35,0.313,0,-0.048],[1.617,0.25,0.213,0,-0.064],[1.66,0.139,0.152,0,-0.079]],{count:24});
  b.oval(lining,[0,1.359,0.177],[0.327,0.273,0.142]);
  b.oval(fur,[0,1.369,0.206],[0.289,0.249,0.161]);
  for(const k of sides){
    sweep(b,violet,[[k*0.18,1.509,-0.019,0.149,0.131],[k*0.253,1.602,-0.049,0.145,0.116],[k*0.298,1.734,-0.067,0.088,0.064],[k*0.326,1.835,-0.082,0.009,0.010]],{count:9});
    sweep(b,lining,[[k*0.217,1.583,0.056,0.077,0.036],[k*0.26,1.662,0.036,0.066,0.036],[k*0.301,1.751,-0.009,0.013,0.01]],{count:8});
    sweep(b,muted,[[k*0.092,1.577,0.227,0.069,0.057],[k*0.208,1.546,0.212,0.063,0.058],[k*0.29,1.455,0.179,0.05,0.051],[k*0.304,1.317,0.15,0.048,0.047],[k*0.237,1.198,0.173,0.045,0.039]]);
    eye(b,k*0.116,1.397,0.345,0.066,0x789f96,0.28);
    b.oval(0xffdec0,[k*0.054,1.303,0.352],[0.073,0.052,0.051]);
    sweep(b,gold,[[k*0.21,1.176,0.048,0.044],[k*0.245,1.08,0.135,0.029],[k*0.224,0.993,0.187,0.011]],{count:7});
  }
  b.oval(charcoal,[0,1.333,0.397],[0.036,0.024,0.028]);
  sweep(b,muted,[[0,1.637,-0.106,0.115,0.107],[-0.037,1.636,-0.247,0.096,0.076],[-0.085,1.553,-0.347,0.066,0.057],[-0.102,1.436,-0.354,0.018,0.02]]);
  bell(b,[-0.104,1.374,-0.357],0.139);
  for(const k of sides){
    const raised=k===1, tip=raised?[0.448,1.264,0.229]:[-0.364,0.891,0.17];
    hinged(root,raised?"bell-arm":"free-arm",[k*0.262,1.088,0],a=>{
      sweep(a,violet,[[k*0.216,1.092,-0.024,0.128],[k*0.319,1.026,0.009,0.139],[k*0.365,raised?1.061:0.931,0.074,0.119],[tip[0],tip[1]-0.031,tip[2]-0.04,0.102]]);
      a.oval(muted,[tip[0],tip[1]-0.037,tip[2]-0.036],[0.105,0.098,0.084]);
      a.oval(fur,tip,[0.079,0.077,0.067]);
      if(raised){
        cord(a,bronze,[[0.458,1.181,0.263],[0.486,1.314,0.272],[0.524,1.364,0.273],[0.605,1.34,0.269],[0.64,1.24,0.264]],0.026);
        bell(a,[0.638,1.092,0.265],0.366);
      } else bell(a,[-0.367,0.732,0.189],0.208);
    });
  }
  b.finish();
}
function makeWarden(root) {
  const b=new Sculpture(root), patina=0x648e88, teal=0x446b70,
    pale=0x9eb3a0, leather=0x5d4750;
  for(const k of sides) {
    hinged(root,"leg"+k,[k*0.293,0.62,-0.018],l=>{
    l.oval(iron,[k*0.293,0.507,-0.018],[0.201,0.352,0.205]);
    lathe(l,patina,[[0.098,0.244,0.263,k*0.315,0.023],[0.15,0.257,0.272,k*0.315,0.02],[0.28,0.220,0.204,k*0.302,-0.004],[0.472,0.182,0.166,k*0.294,-0.014],[0.50,0.207,0.18,k*0.294,-0.014]],{count:12});
    l.oval(bronze,[k*0.317,0.108,0.084],[0.271,0.096,0.328]);
    l.oval(teal,[k*0.317,0.183,0.126],[0.248,0.137,0.308]);
    l.jewel(pale,[k*0.301,0.472,0.157],[0.177,0.152,0.09]);
    });
  }
  lathe(b,teal,[[0.464,0.387,0.315],[0.498,0.494,0.361],[0.638,0.531,0.378],[0.831,0.439,0.317],[1.016,0.413,0.314]],{count:14});
  lathe(b,bronze,[[0.83,0.451,0.339],[0.884,0.483,0.362],[0.963,0.466,0.351],[0.99,0.439,0.337]],{count:18});
  lathe(b,patina,[[0.969,0.422,0.326],[1.051,0.493,0.374],[1.264,0.575,0.427],[1.427,0.607,0.404],[1.55,0.489,0.323],[1.624,0.314,0.255]],{count:18});
  for(const k of sides) {
    sweep(b,teal,[[k*0.37,1.526,0.114,0.154,0.135],[k*0.32,1.381,0.264,0.149,0.12],[k*0.22,1.225,0.362,0.111,0.07],[k*0.122,1.112,0.348,0.026,0.032]],{count:7,flat:true});
    cord(b,gold,[[k*0.427,1.515,0.234],[k*0.364,1.383,0.36],[k*0.251,1.23,0.418],[k*0.128,1.127,0.398]],0.023);
    b.oval(gilt,[k*0.428,1.386,0.274],[0.045,0.046,0.033]);
    sweep(b,leather,[[k*0.14,0.93,0.283,0.118,0.069],[k*0.183,0.781,0.337,0.118,0.07],[k*0.232,0.551,0.361,0.118,0.068],[k*0.256,0.42,0.352,0.056,0.036]],{count:7});
  }
  hoop(b,gold,[0,1.308,0.427],0.134,0.027);
  b.jewel(gem,[0,1.31,0.438],[0.077,0.104,0.052]);
  // An organ of upright copper pipes is bolted to the warden's back.
  b.oval(teal,[0,1.40,-0.30],[0.427,0.336,0.239]);
  for(let i=-2;i<=2;i++) {
    const x=i*0.132,z=-0.427+0.035*Math.abs(i), top=2.134-0.10*Math.abs(i);
    lathe(b,bronze,[[1.24,0.064,0.064,x,z],[1.304,0.072,0.072,x,z],[top-0.077,0.067,0.067,x,z],[top-0.036,0.084,0.084,x,z],[top,0.079,0.079,x,z],[top+0.002,0.049,0.049,x,z],[top-0.054,0.046,0.046,x,z]],{count:12});
    b.oval(iron,[x,top-0.051,z],[0.051,0.01,0.051]);
  }
  lathe(b,iron,[[1.51,0.244,0.209],[1.572,0.29,0.254],[1.718,0.269,0.24]],{count:16});
  lathe(b,bronze,[[1.601,0.181,0.162,0,0.025],[1.663,0.282,0.27,0,0.031],[1.853,0.353,0.327,0,0.025],[2.063,0.367,0.335],[2.178,0.328,0.301],[2.225,0.216,0.204]],{count:20});
  b.oval(iron,[0,1.948,0.269],[0.291,0.172,0.112]);
  for(const k of sides){
    b.oval(gilt,[k*0.115,1.973,0.372],[0.082,0.038,0.032],[0,k*0.18,k*0.13]);
    sweep(b,patina,[[k*0.015,2.037,0.36,0.038],[k*0.139,2.076,0.336,0.069],[k*0.263,2.076,0.241,0.071],[k*0.333,2.032,0.12,0.041]],{axis:[0,1,0],count:8});
    b.oval(enamel,[k*0.325,1.896,0.058],[0.078,0.157,0.142]);
    b.oval(gold,[k*0.395,1.904,0.053],[0.023,0.095,0.093]);
  }
  lathe(b,patina,[[1.617,0.152,0.134,0,0.108],[1.654,0.236,0.16,0,0.139],[1.745,0.276,0.164,0,0.146],[1.85,0.259,0.153,0,0.177],[1.90,0.213,0.138,0,0.196]],{count:12});
  for(let j=-2;j<=2;j++)b.box(iron,[j*0.066,1.796,0.315-0.4*(j*0.066)**2],[0.024,0.082,0.024],[0,j*0.11,0]);
  lathe(b,gold,[[2.073,0.362,0.337],[2.10,0.416,0.378],[2.152,0.405,0.365],[2.179,0.344,0.311],[2.31,0.248,0.241],[2.388,0.118,0.129],[2.404,0.073,0.081]],{count:18});
  b.jewel(enamel,[0,2.417,0],[0.101,0.134,0.097]);
  for(const k of sides) {
    hinged(root,"bell"+k,[k*0.474,1.436,-0.011],a=>{
      sweep(a,iron,[[k*0.451,1.434,-0.012,0.162],[k*0.608,1.399,-0.002,0.177],[k*0.752,1.288,0.038,0.151],[k*0.857,1.241,0.095,0.131]],{count:12});
      a.oval(teal,[k*0.651,1.455,-0.014],[0.262,0.198,0.252],[0,0,-k*0.20]);
      a.oval(patina,[k*0.622,1.536,-0.017],[0.243,0.168,0.223],[0,0,-k*0.18]);
      a.jewel(gilt,[k*0.637,1.678,-0.014],[0.101,0.122,0.109]);
      a.oval(bronze,[k*0.824,1.275,0.089],[0.167,0.146,0.159]);
      cord(a,iron,[[k*0.81,1.30,0.076],[k*0.90,1.401,0.102],[k*1.015,1.403,0.121],[k*1.092,1.303,0.127]],0.061);
      bell(a,[k*1.074,1.013,0.118],0.781);
      for(const j of [-1,0,1]) a.jewel(enamel,[k*1.074+j*0.115,1.001,0.425-0.034*Math.abs(j)],[0.031,0.061,0.025]);
    });
  }
  b.finish(); root.scale.setScalar(1.45);
}
function makePriest(root) {
  const b=new Sculpture(root), night=0x342d4b, amethyst=0x59436b,
    mulberry=0x813f62, pale=0xe8d4ca, orchid=0xaf829b;
  for(const k of sides) {
    b.oval(ink,[k*0.195,0.099,0.136],[0.124,0.082,0.213]);
    b.jewel(gold,[k*0.195,0.10,0.291],[0.081,0.060,0.100]);
  }
  skirt(b,mulberry,[[0.085,0.508,0.443,0,-0.1],[0.136,0.535,0.457,0,-0.092],[0.405,0.40,0.335,0,-0.056],[0.823,0.261,0.236],[1.03,0.219,0.205]]);
  skirt(b,night,[[0.149,0.548,0.465,0,-0.141],[0.225,0.546,0.48,0,-0.131],[0.481,0.444,0.374,0,-0.095],[0.823,0.291,0.252,0,-0.055],[1.077,0.225,0.202],[1.274,0.256,0.217]]);
  for(const k of sides){
    sweep(b,amethyst,[[k*0.207,1.40,-0.062,0.147,0.13],[k*0.259,1.13,-0.047,0.132,0.145],[k*0.306,0.825,-0.094,0.135,0.144],[k*0.408,0.504,-0.172,0.188,0.16],[k*0.558,0.243,-0.242,0.199,0.17],[k*0.652,0.111,-0.377,0.035,0.03]]);
    sweep(b,mulberry,[[k*0.18,1.425,0.118,0.11,0.058],[k*0.154,1.207,0.171,0.095,0.057],[k*0.138,0.992,0.205,0.084,0.048],[k*0.186,0.698,0.257,0.091,0.046],[k*0.263,0.37,0.314,0.118,0.043],[k*0.304,0.194,0.316,0.065,0.025],[k*0.31,0.151,0.312,0.005,0.006]]);
    cord(b,gold,[[k*0.107,1.388,0.175],[k*0.068,1.215,0.216],[k*0.087,0.989,0.248],[k*0.133,0.696,0.299],[k*0.176,0.384,0.354],[k*0.284,0.207,0.345]],0.011);
  }
  lathe(b,night,[[1.084,0.209,0.175],[1.212,0.245,0.212],[1.335,0.301,0.227],[1.427,0.291,0.185],[1.484,0.179,0.135]],{count:20});
  for(const k of sides) {
    sweep(b,amethyst,[[k*0.066,1.383,0.186,0.069,0.062],[k*0.234,1.422,0.095,0.096,0.077],[k*0.327,1.503,-0.029,0.074,0.064],[k*0.378,1.655,-0.146,0.011,0.01]],{count:8});
    cord(b,gold,[[0,1.29,0.225],[k*0.127,1.333,0.216],[k*0.265,1.42,0.146],[k*0.345,1.523,0.034]],0.014);
  }
  b.jewel(gem,[0,1.319,0.246],[0.052,0.078,0.034]);
  lathe(b,amethyst,[[1.445,0.12,0.139,0,-0.029],[1.535,0.213,0.193,0,-0.04],[1.70,0.259,0.237,0,-0.055],[1.87,0.222,0.217,0,-0.058],[1.955,0.121,0.161,0,-0.062]],{count:22});
  // A convex porcelain mask narrows to a pointed chin. Its inlaid eyes follow the cheek planes.
  lathe(b,pale,[[1.494,0.022,0.04,0,0.09],[1.528,0.104,0.082,0,0.092],[1.621,0.177,0.136,0,0.073],[1.737,0.209,0.15,0,0.067],[1.834,0.191,0.137,0,0.054],[1.914,0.105,0.089,0,0.038]],{count:24});
  for(const k of sides) {
    sweep(b,0x4d3457,[[k*0.037,1.693,0.219,0.012],[k*0.082,1.709,0.207,0.028],[k*0.135,1.728,0.187,0.025],[k*0.175,1.762,0.15,0.005]],{axis:[0,1,0]});
    b.oval(gilt,[k*0.088,1.71,0.233],[0.027,0.011,0.008],[0,k*0.32,k*0.21]);
    sweep(b,orchid,[[k*0.145,1.694,0.175,0.012],[k*0.13,1.647,0.178,0.011],[k*0.107,1.62,0.176,0.003]]);
    sweep(b,0xb7a2bd,[[k*0.162,1.885,0.033,0.085,0.079],[k*0.209,1.721,0.041,0.077,0.068],[k*0.218,1.533,0.014,0.061,0.058],[k*0.267,1.401,-0.034,0.038,0.038],[k*0.291,1.348,-0.084,0.004,0.004]]);
  }
  sweep(b,pale,[[0,1.763,0.202,0.025,0.024],[0,1.676,0.218,0.031,0.031],[0,1.655,0.226,0.031,0.03],[0,1.643,0.205,0.016,0.012]]);
  cord(b,0xb48383,[[-0.028,1.586,0.185],[0,1.58,0.191],[0.028,1.587,0.184]],0.005);
  lathe(b,night,[[1.834,0.196,0.173,0,-0.008],[1.881,0.239,0.208,0,-0.031],[1.958,0.21,0.166,0,-0.034],[2.014,0.131,0.114,0,-0.048]],{count:16});
  for(const k of sides){
    sweep(b,mulberry,[[k*0.104,1.875,-0.022,0.121,0.096],[k*0.158,2.015,-0.052,0.114,0.092],[k*0.202,2.152,-0.082,0.087,0.073],[k*0.197,2.267,-0.088,0.036,0.036],[k*0.164,2.329,-0.073,0.003,0.004]],{count:10});
    cord(b,gold,[[k*0.075,1.898,0.122],[k*0.121,2.01,0.049],[k*0.179,2.152,-0.006],[k*0.187,2.253,-0.051]],0.011);
  }
  b.jewel(gilt,[0,1.887,0.164],[0.051,0.087,0.022]);
  // Crown, rear brace and rays put the eclipse in a different plane from the head.
  hoop(b,bronze,[0,1.832,-0.286],0.493,0.042);
  hoop(b,gilt,[0,1.832,-0.28],0.535,0.018);
  for(let j=0;j<12;j++){
    const a=j*TAU/12, x=Math.sin(a), y=Math.cos(a);
    b.jewel(j%3===0?gilt:gold,[x*0.544,1.832+y*0.544,-0.282],[0.023,0.050+(j%3===0?0.032:0),0.022],[0,0,-a]);
  }
  for(const k of sides)cord(b,bronze,[[k*0.15,1.31,-0.147],[k*0.255,1.409,-0.247],[k*0.317,1.471,-0.282]],0.031);
  for(const k of sides) hinged(root,"sleeve"+k,[k*0.241,1.376,-0.008],a=>{
    const h=k>0?0.10:0;
    sweep(a,amethyst,[[k*0.221,1.366,-0.01,0.144,0.116],[k*0.333,1.297,-0.007,0.129,0.124],[k*0.42,1.209+h,0.034,0.124,0.137],[k*0.495,1.294+h,0.115,0.17,0.147],[k*0.557,1.38+h,0.157,0.166,0.135]],{count:13});
    a.oval(mulberry,[k*0.561,1.39+h,0.161],[0.146,0.066,0.143],[0,0,-k*0.50]);
    sweep(a,pale,[[k*0.545,1.371+h,0.146,0.061],[k*0.574,1.456+h,0.187,0.058],[k*0.594,1.504+h,0.219,0.061]],{count:9});
    for(let j=0;j<4;j++){
      const x=k*(0.547+j*0.028), y=1.498+h, z=0.217+Math.sin(j*Math.PI/3)*0.012;
      sweep(a,pale,[[x,y,z,0.018],[x+k*(0.012+j*0.003),y+0.049,z+0.009,0.016],[x+k*0.027,y+0.079-Math.abs(j-1)*0.01,z-0.01,0.008]],{count:6});
    }
    sweep(a,pale,[[k*0.59,1.487+h,0.208,0.024],[k*0.64,1.50+h,0.191,0.02],[k*0.65,1.526+h,0.181,0.009]],{count:7});
    if(k===1){
      a.oval(night,[0.617,1.818,0.178],[0.126,0.126,0.126]);
      hoop(a,gilt,[0.617,1.818,0.178],0.154,0.013,[1,1,1],[0.43,0.19,0.18]);
      a.jewel(gem,[0.614,1.831,0.298],[0.022,0.029,0.014]);
    }
  });
  b.finish(); root.scale.setScalar(1.55);
}
const makers={mage:makeMage,P:makePaperwing,F:makeLantern,S:makeStoneShell,B:makeBellRinger,M:makeWarden,Z:makePriest};
const templates=new Map();
function figurine(type){
  if(!templates.has(type)){
    const root=new T.Group();
    makers[type](root);
    if(type!=="mage")pivotAround(root,"body",[0,0,0],root.children.slice());
    templates.set(type,root);
  }
  const root=templates.get(type).clone(), joints={};
  root.traverse(node=>{if(node.isGroup&&node.name)joints[node.name]=node;});
  root.userData={type,joints,legs:[joints['leg-1'],joints.leg1].filter(Boolean),scarf:joints.scarf,wings:[joints['wing-1'],joints.wing1].filter(Boolean)};
  return root;
}
export const mage=()=>figurine('mage');
export function poseResultMage(model, outcome) {
  const {joints} = model.userData;
  const won = outcome === "won", lost = outcome === "lost";
  animateFigure(model, {calm:true, hurt:lost ? 1 : 0});
  if (won) {
    joints["face-idle"].visible = false;
    joints["face-cheer"].visible = true;
  }
  joints.spine.rotation.set(lost ? .48 : won ? -.09 : 0, 0, lost ? .05 : 0);
  joints.head.rotation.set(lost ? .52 : won ? -.19 : .05, 0, 0);
  // Open the elbows outwards so both hands clear the face and the hat brim.
  joints["casting-arm"].rotation.set(won ? -.16 : .14, won ? -.27 : 0, won ? 1.83 : .08);
  joints["book-arm"].rotation.set(won ? -.16 : .14, won ? .27 : 0, won ? -1.83 : -.08);
  joints["wand-elbow"].rotation.set(won ? .55 : lost ? .32 : 0, won ? .54 : 0, won ? -1.50 : 0);
  joints["book-elbow"].rotation.set(won ? 1.19 : lost ? .32 : 0, won ? -.89 : 0, won ? 2.01 : 0);
  joints.staff.rotation.set(won ? .74 : 0, won ? -.32 : 0, won ? -.72 : lost ? -.34 : 0);
}
export const monster=(type)=>figurine(type);
export function animateFigure(model,{time=0,movement=0,warning=0,cast=0,hurt=0,calm=false,phase=0}={}){
  const {joints,type,legs,wings}=model.userData, t=time*0.001+phase*0.73,
    move=Array.isArray(movement)?Math.min(1,Math.hypot(...movement)):movement,
    wave=calm?0:Math.sin(t*3.1), slow=calm?0:Math.sin(t*2.15);
  if (joints.body) {
    const flight=type==='P', glide=type==='Z';
    joints.body.position.y=flight?.06*wave:glide?.027*(1+slow):0;
    joints.body.rotation.x=(flight?.045*wave:0)-hurt*.085+cast*.072;
    joints.body.rotation.z=glide?.025*slow:0;
    if(legs.length) {
      const pace=type==='M'?4.5:type==='B'?7.8:7, stride=move*Math.sin(t*pace)*(calm?.45:1);
      legs.forEach((leg,i)=>leg.rotation.x=(i?-1:1)*stride*(type==='M'?.20:.31));
    }
  }
  if(type==='mage'){
    const expression = hurt > .06 ? "hurt" : cast > .06 ? "cast" : move ? "travel" : "idle";
    for (const face of mageExpressions)
      joints["face-" + face].visible = face === expression;
    joints.head.rotation.x = hurt * -.22 + cast * -.12 + (move ? 0 : .055);
    joints.head.rotation.z = hurt * .16;
    const step=move*Math.sin(t*12.6);
    legs.forEach((leg,i)=>leg.rotation.x=(i?-1:1)*step*0.55);
    joints.scarf.rotation.x=0.06+wave*0.075+move*0.21;
    joints.scarf.rotation.z=slow*0.034+move*0.055;
    joints['casting-arm'].rotation.x=-cast*0.53-move*step*0.08;
    joints['casting-arm'].rotation.z=cast*0.15;
    joints['book-arm'].rotation.x=step*0.08-hurt*0.13;
  } else if(type==='P') wings.forEach((wing,i)=>{
    wing.rotation.z=(i?1:-1)*((calm?0:Math.sin(t*9.8)*0.22)+warning*0.31);
    wing.rotation.x=slow*0.045;
  });
  else if(type==='S') {
    const tread=move*Math.sin(t*5.6)*(calm?.35:1);
    for(const side of sides)for(const front of sides)joints['paw'+side+','+front].rotation.x=side*front*tread*.24;
    joints.body.rotation.x+=warning*.055;
  } else if(type==='F'){
    joints.flame.rotation.z=wave*0.061-warning*0.13;
    joints.flame.scale.y=1+0.024*wave+0.065*warning;
  } else if(type==='B'){
    joints['bell-arm'].rotation.z=slow*0.052+warning*0.47;
    joints['free-arm'].rotation.x=slow*0.059;
  } else if(type==='M') sides.forEach(k=>{
    joints['bell'+k].rotation.z=k*(0.041*slow+warning*(0.20+0.13*k*Math.sin(t*6)));
    joints['bell'+k].rotation.x=-warning*0.24;
  });
  else if(type==='Z')sides.forEach(k=>joints['sleeve'+k].rotation.z=k*(slow*0.04+warning*0.21));
}
