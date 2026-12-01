import * as T from "../vendor/three.module.min.js";

export const DANCE_BEAT_SECONDS = 60 / 77;
export const DANCE_BEATS_PER_FIGURE = 12;
export const DANCE_TITLES = Object.freeze([
  "星拾いの横歩き", "魔導書のワルツ", "杖の八の字", "つま先のポルカ", "半月のターン",
  "羽根の片足立ち", "鈴を打つ足拍子", "流星のキック", "魔導書のお辞儀", "星輪のフィナーレ",
]);
export const DANCE_LOOP_SECONDS = DANCE_BEAT_SECONDS * DANCE_BEATS_PER_FIGURE * DANCE_TITLES.length;
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const smooth = t => { const x = Math.max(0, Math.min(1, t)); return x*x*(3-2*x); };
const interval = (beat, a, b) => smooth((beat-a)/(b-a));
const accent = (beat, a, b) => sin(Math.PI*Math.max(0,Math.min(1,(beat-a)/(b-a))))**2;

// Each foot has its own score. A cue moves an ankle from its last landing place
// to a new one: first beat, last beat, lateral/forward displacement and lift.
// Gaps are actual holds on the floor. The last cue always returns to the mark.
const steps = [
  [ [[0,1.4,-.16,0,.095],[3,4.3,0,.05,.08],[6,7.45,.11,.018,.09],[9,10.6,0,0,.08]],
    [[1.5,2.8,-.12,.045,.09],[4.4,5.8,0,0,.08],[7.5,8.85,.17,0,.105],[10.7,12,0,0,.07]] ],
  [ [[0,1.8,-.045,.19,.105],[3.8,5.9,-.12,.055,.105],[7.8,9.9,0,0,.09]],
    [[1.9,3.8,.09,.14,.095],[5.95,7.8,.075,-.12,.11],[9.9,11.8,0,0,.08]] ],
  [ [[.6,2.5,-.08,.044,.07],[6.4,8.3,-.11,.09,.1],[9.38,10.48,0,0,.08]],
    [[2.6,4.7,.12,.10,.10],[8.35,9.35,.06,-.045,.075],[10.5,11.95,0,0,.075]] ],
  [ [[0,1,-.07,.048,.15],[2,3,-.015,.03,.09],[4,5,-.105,.01,.145],[6,7,-.025,.084,.13],[8,9,-.075,.035,.12],[10,11,0,0,.105]],
    [[1,2,.065,.03,.14],[3,4,.02,-.04,.1],[5,6,.085,.09,.14],[7,8,.01,.015,.095],[9,10,.055,.05,.14],[11,12,0,0,.08]] ],
  [ [], [[.4,2.2,-.08,.055,.15],[2.2,8.7,-.08,.055,.24],[8.7,10.2,.12,.12,.13],[10.2,11.9,0,0,.08]] ],
  [ [[.32,1.82,-.04,.06,.07],[10.65,11.95,0,0,.06]],
    [[1.9,4,.09,-.25,.12],[4,7.5,.09,-.25,.17],[7.5,9.4,.06,-.095,.09],[9.4,10.55,0,0,.065]] ],
  [ [[0,1.35,-.13,.055,.1],[3,3.9,-.13,.055,.15],[6,7.4,-.09,-.06,.085],[9,10,-.09,-.06,.15],[11.05,12,0,0,.08]],
    [[1.5,2.85,.13,-.055,.1],[4.5,5.45,.13,-.055,.15],[7.5,8.9,.09,.055,.085],[10,11,0,0,.11]] ],
  [ [[.5,2.05,-.07,.24,.28],[2.05,3.65,-.035,0,.16],[6.6,8.15,-.065,.26,.30],[8.15,9.72,0,0,.16]],
    [[3.65,5.04,.075,.25,.28],[5.04,6.55,.024,-.025,.16],[9.75,10.85,.08,.18,.21],[10.85,12,0,0,.12]] ],
  [ [[0,2,.06,.10,.09],[8.05,9.9,0,0,.065]],
    [[2.05,3.9,-.11,-.10,.08],[6.5,8,.02,-.035,.07],[10,11.9,0,0,.04]] ],
  [ [[.4,2.6,-.10,.11,.14],[2.6,7.75,-.075,.11,.21],[7.75,9.7,-.105,.055,.115],[9.9,11.98,0,0,.085]], [] ],
];

function footAt(cues, beat, side, amount) {
  let x=0, z=0, lift=0;
  for (const [a,b,nextX,nextZ,height] of cues) {
    if (beat<a) break;
    if (beat>=b) {x=nextX;z=nextZ;continue;}
    const f=(beat-a)/(b-a), blend=smooth(f);
    x+=(nextX-x)*blend; z+=(nextZ-z)*blend;
    lift=height*sin(Math.PI*f)**2;
    break;
  }
  return {x:side*.164+x*amount, z:side*.035+z*amount, lift:lift*amount, pitch:0};
}
function posture(index, b, feet) {
  const a=b*TAU/6, sway=sin(a), cross=sin(a*.5), turn=sin(a*2),
    dip=.5-.5*cos(a*2), open=sin(b*Math.PI/12)**2, rise=accent(b,2,9);
  const p={x:0,z:0,y:0,yaw:0,spin:0,pivot:0, chest:[0,0,0],head:[0,0,0],
    wand:[0,0,0],book:[0,0,0],wrist:[0,0,0],scarf:0};
  switch(index){
    case 0: // Step-touch: weight crosses the floor before the trailing foot closes.
      p.x=-.12*cross;p.y=-.035*dip;p.chest=[.025,.18*sway,.145*cross];p.head=[-.035,-.16*sway,-.11*cross];
      p.wand=[-.29-.17*sway,.16*cross,.23+.23*cross];p.book=[-.22+.17*sway,-.08,-.21-.18*cross];p.wrist=[.12*sway,0,-.31-.25*sway];break;
    case 1: // Two box steps: the book opens out, then returns to the chest.
      p.x=-.055*sway;p.z=.069*sin(a-.35);p.y=-.031*dip;p.yaw=.20*sin(a-.2);
      p.chest=[-.045,.17*cross,.12*sway];p.head=[.16+.09*sway,-.23+.12*sway,-.06*sway];
      p.wand=[-.25,.15*sway,.46+.22*sway];p.book=[-.70-.26*cross,.07,-.24+.20*sway];p.wrist=[.1,0,-.48-.13*sway];break;
    case 2: // A broad figure-eight drawn with the wrist and the opposite shoulder.
      p.x=-.057*sway;p.y=-.03*dip;p.yaw=.14*sway;p.chest=[.08*turn,.23*sway,.11*turn];p.head=[-.035-.14*turn,.19*sway,-.05*turn];
      p.wand=[-.35-.37*turn,.44*sway,.48+.37*sway];p.wrist=[.40*turn,.12*sway,-.65-.48*sway];p.book=[-.43,-.12,-.21+.12*turn];p.scarf=.16*turn;break;
    case 3: // The alternating ankle accents run twice as fast as the torso.
      p.x=-.053*sin(Math.PI*b);p.y=-.045*(.5+.5*cos(TAU*b));p.chest=[-.055,.10*sway,.075*sin(Math.PI*b)];
      p.head=[.075*cos(TAU*b),.11*sway,0];p.wand=[-.32,.08,.42+.17*sin(Math.PI*b)];p.book=[-.41,-.14,-.30+.18*sin(Math.PI*b)];
      p.wrist=[.08*sin(Math.PI*b),0,-.45];feet.forEach(f=>f.pitch=.6*f.lift);break;
    case 4: // One en-dehors turn about the left supporting boot.
      p.pivot=-1;p.spin=TAU*interval(b,2.4,8.5);p.x=-.105*rise;p.y=-.065*(accent(b,.3,2.8)+accent(b,8.4,11.2));
      feet[1].lift+=.19*rise;p.chest=[-.055,.15*sin(a*.5),.09*rise];p.head=[-.09,.37*sin(a),-.06*rise];
      p.wand=[-.50,.19,.24+.56*(1-rise)];p.book=[-.64,-.17,-.24-.46*(1-rise)];p.wrist=[.16,0,-.55+.18*rise];p.scarf=rise*.53;break;
    case 5: // Arabesque: the right leg extends behind a low counterbalanced torso.
      p.x=-.13*rise;p.z=.10*rise;p.y=-.044*rise;feet[1].lift+=.23*rise;
      feet[1].z-=.14*rise;feet[1].pitch=-.30*rise;p.yaw=-.18*rise;p.chest=[.42*rise,-.17*rise,.14*rise];p.head=[-.30*rise,-.24*rise,-.1*rise];
      p.wand=[-.86*rise,.12,.59*rise];p.book=[-.25,-.20,-.67*rise];p.wrist=[.13,0,-.91*rise];break;
    case 6: // Low bell strokes land on each three-beat accent.
      p.x=-.079*sway;p.y=-.115*(.36+.64*dip);p.chest=[.12+.16*dip,.15*sway,.16*sway];p.head=[.12*dip,-.14*sway,0];
      p.wand=[-.12-.50*(1-dip),-.13,.28+.38*(1-dip)];p.book=[-.38,-.06,-.42+.20*sway];p.wrist=[.2*dip,0,-.65+.45*dip];p.scarf=.14*dip;break;
    case 7: // The staff opens diagonally while each lifted foot reaches forward.
      p.x=.105*sin(a);p.y=-.058*dip;p.chest=[-.15,.20*sway,-.10*sway];p.head=[.15,-.17*sway,.06*sway];
      p.wand=[-.55-.20*sway,.13,.71+.18*sway];p.book=[-.31+.23*sway,-.11,-.47+.13*sway];p.wrist=[.2,0,-.93];
      feet.forEach(f=>{f.z+=f.lift*.45;f.pitch=.95*f.lift;});break;
    case 8: { // Curtsy: crossed feet, bent knees, the book held close to the heart.
      const bow=accent(b,1,9.8);p.x=-.039*bow;p.y=-.18*bow;p.z=-.054*bow;p.yaw=-.09*bow;
      p.chest=[.50*bow,-.12*bow,.09*bow];p.head=[.19*bow,-.23*bow,-.1*bow];p.wand=[-.27,.14,.62*bow];
      p.book=[-.33-.75*bow,-.16,.19*bow];p.wrist=[.15,0,-.50*bow];p.scarf=-.2*bow;break;}
    case 9: { // Opposite-foot turn into a high diagonal final reach.
      const salute=accent(b,6.3,11.9);p.pivot=1;p.spin=-TAU*interval(b,2.8,7.15);p.x=.11*rise;p.y=-.045*dip;
      feet[0].lift+=.14*rise;p.chest=[-.10*salute,-.18*sway,-.14*salute];p.head=[-.16*salute,.22*sway,.10*salute];
      p.wand=[-.53-.31*salute,.12,.45+.83*salute];p.wrist=[.15,0,-.43-.49*salute];p.book=[-.46,-.18,-.32-.58*salute];p.scarf=.39*rise;break;}
  }
  return p;
}

const down = new T.Vector3(), line = new T.Vector3(), bend = new T.Vector3(), kneeTarget = new T.Vector3(),
  calfLine = new T.Vector3(), thighLine = new T.Vector3(), legRotation = new T.Quaternion(),
  calfRotation = new T.Quaternion(), shoeRotation = new T.Quaternion(), pelvisRotation = new T.Quaternion(),
  localTarget = new T.Vector3(), footEuler = new T.Euler();
const vertical = new T.Vector3(0,1,0);
// Two links reach the scored ankle position. The inverse rotations keep the
// supporting sole level while the pelvis travels, bends or turns independently.
function placeLeg(joints,side,foot,pelvis,bodyYaw,shoeYaw) {
  const hip=joints['leg'+side],knee=joints['knee'+side],ankle=joints['ankle'+side];
  localTarget.set(foot.x,foot.y,foot.z).sub(pelvis.position).applyAxisAngle(vertical,-bodyYaw);
  line.copy(localTarget).sub(hip.position);
  const a=knee.position.length(), b=ankle.position.length(), d=Math.max(.001,Math.min(a+b-.00001,line.length()));
  line.normalize();const along=(a*a-b*b+d*d)/(2*d), height=Math.sqrt(Math.max(0,a*a-along*along));
  bend.set(side*.075,0,1).addScaledVector(line,-(line.x*side*.075+line.z)).normalize();
  kneeTarget.copy(hip.position).addScaledVector(line,along).addScaledVector(bend,height);
  thighLine.copy(kneeTarget).sub(hip.position).normalize();calfLine.copy(localTarget).sub(kneeTarget).normalize();
  legRotation.setFromUnitVectors(down.copy(knee.position).normalize(),thighLine);
  calfRotation.setFromUnitVectors(down.copy(ankle.position).normalize(),calfLine);
  hip.quaternion.copy(legRotation);knee.quaternion.copy(legRotation).invert().multiply(calfRotation);
  shoeRotation.setFromEuler(footEuler.set(foot.pitch,shoeYaw,0,'YXZ'));
  pelvisRotation.setFromAxisAngle(vertical,-bodyYaw);
  ankle.quaternion.copy(calfRotation).invert().multiply(pelvisRotation).multiply(shoeRotation);
}
function setRotation(joint,pose,weight) {joint.rotation.set(pose[0]*weight,pose[1]*weight,pose[2]*weight);}
export function danceFigure(model,seconds,calm=false) {
  const {joints}=model.userData, beatTotal=((seconds%DANCE_LOOP_SECONDS+DANCE_LOOP_SECONDS)%DANCE_LOOP_SECONDS)/DANCE_BEAT_SECONDS,
    index=Math.min(9,Math.floor(beatTotal/DANCE_BEATS_PER_FIGURE)), beat=beatTotal-index*DANCE_BEATS_PER_FIGURE,
    weight=calm?.38:1, envelope=smooth(Math.min(beat,DANCE_BEATS_PER_FIGURE-beat)/.82), gain=weight*envelope,
    feet=steps[index].map((track,i)=>footAt(track,beat,i?1:-1,1)), pose=posture(index,beat,feet), pelvis=joints.pelvis;
  const spin=calm?.20*sin(TAU*beat/12)*envelope*Math.abs(pose.pivot):pose.spin,
    yaw=spin+pose.yaw*gain, pivotX=pose.pivot*.164,pivotZ=pose.pivot*.035, c=cos(spin),s=sin(spin);
  const rotate=(x,z)=>[pivotX+(x-pivotX)*c+(z-pivotZ)*s,pivotZ-(x-pivotX)*s+(z-pivotZ)*c];
  const [bodyX,bodyZ]=rotate(pose.x*gain,pose.z*gain);
  let bodyY=.85+pose.y*gain-.016*(1-cos(beat*TAU/3))*weight;
  feet.forEach((f,i)=>{
    const side=i?1:-1;
    [f.x,f.z]=rotate(side*.164+(f.x-side*.164)*weight,side*.035+(f.z-side*.035)*weight);
    f.pitch*=gain;f.y=.147+f.lift*weight+Math.max(0,.20*sin(f.pitch),-.105*sin(f.pitch));
    const hipX=bodyX+side*.152*cos(yaw), hipZ=bodyZ-side*.152*sin(yaw), dx=f.x-hipX,dz=f.z-hipZ;
    const reach=joints['knee'+side].position.length()+joints['ankle'+side].position.length()-.003;
    bodyY=Math.min(bodyY,f.y+Math.sqrt(Math.max(.04,reach*reach-dx*dx-dz*dz)));
  });
  pelvis.position.set(bodyX,bodyY,bodyZ);pelvis.rotation.set(0,yaw,0);
  feet.forEach((f,i)=>placeLeg(joints,i?1:-1,f,pelvis,yaw,spin));
  setRotation(joints.spine,pose.chest,gain);setRotation(joints.head,pose.head,gain);
  setRotation(joints['casting-arm'],pose.wand,gain);setRotation(joints['book-arm'],pose.book,gain);
  const arc=sin(beat*TAU/6), high=accent(beat,6.3,11.9), reach=index===9?high:index===5?accent(beat,2,9):0;
  const elbow=-.26-.20*arc-.40*reach;
  joints['wand-elbow'].rotation.set(elbow*gain,.10*arc*gain,(-.11-.13*reach)*gain);
  joints['book-elbow'].rotation.set((-.22+.14*arc+(index===8?-.29*accent(beat,1,9.8):0))*gain,-.10*gain,.075*gain);
  // Let the wrist counter the raised elbow so the jewel sweeps in front of the hat.
  const outward=index===9?.49:index===0?.31:index===6?.22:0;
  joints.staff.rotation.set((pose.wrist[0]-.76*(elbow+pose.wand[0])+.09)*gain,pose.wrist[1]*gain,(pose.wrist[2]-outward)*gain);
  joints.skirt.rotation.set((-.065*pose.chest[0]+.025*arc)*gain,(-.20*pose.scarf+.047*arc)*gain,-pose.chest[2]*.13*gain);
  joints.scarf.rotation.set((.08*sin(beat*TAU/6-.4)+pose.scarf)*gain,.05*sin(beat*TAU/6)*gain,.10*sin(beat*TAU/3-.8)*gain);
  return index;
}
