import * as T from "../vendor/three.module.min.js";
import { mage, poseResultMage } from "./figures.js";
import { danceFigure } from "./dance.js";
import { addSkyline } from "./tower.js";

const surfaces = new Map();
function mesh(group, geom, color, x=0, y=0, z=0) {
  if (!surfaces.has(color)) surfaces.set(color, new T.MeshStandardMaterial({color,roughness:.56,metalness:.16,side:T.DoubleSide}));
  const m=new T.Mesh(geom,surfaces.get(color)); group.add(m); m.position.set(x,y,z); return m;
}
const bronze=0xa77943, brass=0xe7bf77;
function ring(group,r,tube,col,y) {
  const m=mesh(group,new T.TorusGeometry(r,tube,6,64),col,0,y,0);
  m.rotation.x=Math.PI/2; return m;
}
function dais(group,r) {
  mesh(group,new T.CylinderGeometry(r,r*1.05,.22,64),0x525674,0,-.14);
  mesh(group,new T.CylinderGeometry(r*1.05,r,.110,64),bronze,0,-.305);
  ring(group,r*.95,.017,brass,-.010);
  ring(group,r*.84,.011,bronze,-.010);
}
function writingDesk(group) {
  const book=new T.Group();
  group.add(book);
  const box=new T.BoxGeometry(1,1,1);
  for(const sign of [-1,1]) {
    const page=new T.Group();
    page.rotation.z=sign*.09;
    book.add(page);
    function binding(x,y,z,w,h,d,c) {
      const m=mesh(page,box,c,x,y,z);m.scale.set(w,h,d);return m;
    }
    binding(sign*.67,-.08,0,1.35,.12,1.77,0x512e45);
    for(const z of [-.78,.78]) binding(sign*.69,-.002,z,1.27,.025,.035,brass);
    const pos=[],idx=[];
    for(let layer=0;layer<5;layer++) {
      const g=new T.BufferGeometry(); pos.length=0;idx.length=0;
      for(let j=0;j<=14;j++) {
        const u=j/14, lift=.05+.16*Math.sin(u*Math.PI)+layer*.027+u*.025;
        for(const edge of [-1,1]) pos.push(sign*(.018+u*(1.22-layer*.012)),lift,edge*(.80-layer*.004));
        if(j){const k=j*2;idx.push(k-2,k-1,k,k,k-1,k+1);}
      }
      g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setIndex([...idx]);g.computeVertexNormals();
      mesh(page,g,layer===4?0xffe7ad:layer%2?0xc39a60:0xe0c08b);
    }
    for(let j=0;j<6;j++){
      const length=.44+.18*Math.cos(j*2.4);
      binding(sign*.64,.334, -.47+j*.17, length,.008,.023,j===0?bronze:0x716055);
    }
  }
  const ribbon=mesh(book,box,0x34868b,.13,.16,.81); ribbon.scale.set(.11,.035,.44);
  book.rotation.set(.24,-.43,-.09);
  const armillary=new T.Group();armillary.position.set(.92,.55,-.3);group.add(armillary);
  for(let i=0;i<3;i++) {
    const h=mesh(armillary,new T.TorusGeometry(.39+i*.025,.014,6,48),i===1?brass:bronze);
    h.rotation.set(.48+i*.78,.57*i,.37+i);
  }
  mesh(armillary,new T.OctahedronGeometry(.13,1),0x5cc7b9);
  const quill = new T.Group();
  quill.position.set(-.91,.25,-.42);quill.rotation.set(-.16,.07,-.46);group.add(quill);
  mesh(quill,new T.ConeGeometry(.025,.20,8),brass,0,.10).rotation.z=Math.PI;
  mesh(quill,new T.CylinderGeometry(.021,.013,.82,8),brass,0,.59);
  // Paired tapered barbs give the feather a raised spine and a cut silhouette.
  for(let i=0;i<10;i++) {
    const u=i/10,len=.12+.15*Math.sin(Math.PI*u);
    for(const side of [-1,1]){
      const barb=mesh(quill,new T.SphereGeometry(1,10,6),i%2?0xcac4b6:0xf2e3c4,side*len*.31,.40+u*.58,.012);
      barb.scale.set(.046,len*.56,.023);barb.rotation.z=-side*.69;
    }
  }
  return {book,armillary};
}
export function createMenuStage() {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-2,2,2,-2,.1,140);
  const dance=new T.Group(), desk=new T.Group(); scene.add(dance,desk);
  const sky=new T.Group(); addSkyline(sky); dance.add(sky);
  scene.fog=new T.FogExp2(0x48415e,.032);
  const hero=mage(); dance.add(hero);
  const portrait=mage(); scene.add(portrait);
  dais(dance,1.48);
  const shadow=mesh(dance,new T.CircleGeometry(.46,32),0x363047,0,-.009,.05);
  shadow.rotation.x=-Math.PI/2;shadow.scale.y=.65;
  sky.scale.setScalar(.16);
  sky.position.set(-1.15,.46,-1.65);
  const prop=writingDesk(desk);
  scene.add(new T.HemisphereLight(0xffefdf,0xa3a7ce,1.75));
  const main=new T.DirectionalLight(0xffe0ad,2.15); main.position.set(-3,5,5);scene.add(main);
  const rim=new T.DirectionalLight(0xa4cfff,1.9);rim.position.set(2,3,-3);scene.add(rim);
  let host=null,mode=null,frame=0,last=0,seconds=0,calm=false,low=false;
  let width=0,height=0,density=0, frozen=false;
  function stop() {cancelAnimationFrame(frame);frame=0;last=0;}
  function draw(now) {
    frame=0;
    if(!host?.isConnected || document.hidden) return;
    const dt=last && !frozen?Math.max(0,(now-last)/1000):0;
    const minFrame=low?1/24:1/30;
    if(!frozen && last && dt<minFrame-.002) { frame=requestAnimationFrame(draw);return; }
    last=now;seconds+=dt;
    const w=host.clientWidth,h=host.clientHeight,dpr=Math.min(devicePixelRatio||1,low?1:1.6);
    if(!w || !h) return;
    if(w!==width||h!==height||dpr!==density) {
      width=w;height=h;density=dpr;
      renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);
    }
    const dancing=mode==="home",aspect=w/h;
    const result=mode==="result";
    const half=result ? Math.max(1.69,1.31/aspect) : dancing ? Math.max(1.95,1.82/aspect) : Math.max(.98,1.55/aspect);
    camera.left=-half*aspect;camera.right=-camera.left;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
    if(result) {
      camera.position.set(2.4,2.25,8.4);camera.lookAt(0,1.45,0);
    } else if(dancing) {
      camera.position.set(1.85,2.02,8.4);camera.lookAt(0,1.45,0);
      danceFigure(hero,seconds,calm);
    } else {
      camera.position.set(.75,3.6,4.15);camera.lookAt(0,.24,0);
      const drift=calm?0:Math.sin(seconds*.83);
      prop.book.position.y=.13+.038*drift;
      prop.armillary.rotation.y=calm?.45:seconds*.32;
    }
    renderer.render(scene,camera);
    if (!result && !frozen && (dancing || !calm)) frame=requestAnimationFrame(draw);
  }
  function mount(target,next,settings,outcome) {
    stop(); host=target;mode=next;low=Boolean(settings.low);
    calm=Boolean(settings.calm)||matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(!host) {renderer.domElement.remove();return;}
    dance.visible=next==="home";desk.visible=next==="edit";
    portrait.visible=next==="result";
    if (portrait.visible) poseResultMage(portrait,outcome);
    host.append(renderer.domElement);draw(performance.now());
  }
  document.addEventListener("visibilitychange",()=>{ stop();if(!document.hidden && host) draw(performance.now()); });
  addEventListener("resize",()=>{if(host?.isConnected && !frame) draw(performance.now());});
  function freeze(value) {
    if (frozen === value) return;
    frozen = value;
    stop();
    if (host?.isConnected) draw(performance.now());
  }
  function snapshot() {
    if(mode!=="result" || !host?.isConnected || !width || !height) return null;
    // Copy immediately after rendering: no persistent GPU drawing buffer is needed.
    renderer.render(scene,camera);
    const shot=document.createElement("canvas");
    shot.width=renderer.domElement.width;
    shot.height=renderer.domElement.height;
    const ctx=shot.getContext("2d");
    if(!ctx) return null;
    ctx.drawImage(renderer.domElement,0,0);
    return shot;
  }
  return {mount, freeze, snapshot};
}
