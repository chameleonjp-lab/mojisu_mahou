import * as T from "../vendor/three.module.min.js";

const tau = 2 * Math.PI;

// The roof's stone courses and brass inlays are raised geometry. Floor and
// skyline each batch many architectural pieces so a mobile GPU draws few meshes.
export function tiledRoof() {
  const positions = [], colors = [], indices = [];
  function arc(a, b, inner, outer, y, tint) {
    const base = positions.length / 3, c = new T.Color(tint);
    const steps = Math.max(2, Math.round((b-a) * 20));
    for (let j = 0; j <= steps; j++) {
      const angle = a + (b-a)*j/steps;
      for (const radius of [inner, outer]) {
        positions.push(Math.sin(angle)*radius, y, Math.cos(angle)*radius);
        colors.push(c.r, c.g, c.b);
      }
      if (j) {
        const k = base + 2*j;
        indices.push(k-2, k-1, k, k, k-1, k+1);
      }
    }
  }
  const slate = [0x555774, 0x60617a, 0x585e78, 0x646580, 0x52576e];
  for (let band=0; band<9; band++) {
    const count=9+band*3;
    for (let i=0;i<count;i++) {
      const start=(i+(band%2)*.5)*tau/count;
      arc(start+.002, start+tau/count-.002, band+.018, band+1-.018, 0, slate[(7*i+band)%slate.length]);
    }
  }
  for (const r of [2.21,2.38,6.84,7.03,8.53,8.65]) arc(0,tau,r,r+.025,.006,0xb29774);
  for (let i=0;i<48;i++) arc(i*tau/48-.004,i*tau/48+.004,7.06,7.16+(i%4===0?.13:0),.008,0xc0a584);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true, side:T.DoubleSide}));
}

export function addSkyline(scene) {
  const blocks=[], spires=[], lights=[];
  for (let row=0; row<2; row++) {
    for(let i=0;i<16;i++) {
      const x=(i-7.5)*3.8+1.7*row, z=-17-19*row-(i%3)*1.9;
      const radius=.7+(i*11%7)*.19;
      const top=-4.5+row*3.3+(i*7%13)*.53;
      blocks.push([x,top-5,z,radius,10,radius]);
      spires.push([x,top+1.3,z,radius*1.17,2.6,radius*1.17]);
      for(let n=0;n<3;n++) lights.push([x,top-.7-n*1.5,z+radius*.94,.15,.48,.1]);
    }
  }
  const matrix = new T.Matrix4(), rotation = new T.Quaternion(), pos = new T.Vector3(), scale = new T.Vector3();
  function batch(geo, color, parts) {
    const mesh=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color}),parts.length);
    parts.forEach(([x,y,z,sx,sy,sz],i) => {
      matrix.compose(pos.set(x,y,z),rotation,scale.set(sx,sy,sz));
      mesh.setMatrixAt(i,matrix);
    });
    scene.add(mesh);
  }
  batch(new T.CylinderGeometry(.88,1,1,8),0x47465f,blocks);
  batch(new T.ConeGeometry(1,1,8),0x41415c,spires);
  batch(new T.BoxGeometry(1,1,1),0xbca06f,lights);
  const moon=new T.Mesh(new T.SphereGeometry(2.15,32,20),new T.MeshBasicMaterial({color:0xffebc1,fog:false}));
  moon.position.set(7.8,10,-29); scene.add(moon);
  const stars=[];
  for(let i=0;i<165;i++) stars.push(Math.sin(i*74.43)*48,1+(i*79%59)*.45,-40-(i%8));
  const points=new T.BufferGeometry();
  points.setAttribute("position",new T.Float32BufferAttribute(stars,3));
  scene.add(new T.Points(points,new T.PointsMaterial({color:0xf8ddba,size:.085,sizeAttenuation:true})));
}
