import * as T from 'three';
import { rampGeometry } from './ramp-fleet.js';
import { station, rad, ease } from './ramp-traffic.js';

const vest=0xe2f337, tape=0xe9f1e8, skin=0xaf7052, navy=0x293d54;
const dark=0x1b222b, orange=0xff5518, gold=0xffb71d, sides=[-1,1];
const leg=.412;

// Body, head, limbs and wands share one indexed mesh and a single bind pose.
function uniform(){
  const {shape,box,finish}=rampGeometry();
  const round=new T.SphereGeometry(.5,8,5);
  const cloth=new T.CylinderGeometry(.448,.5,1,8,1,true);
  const cuff=new T.CylinderGeometry(.5,.5,1,8);
  const ball=(...p)=>shape(round,...p);
  const band=(...p)=>shape(cloth,...p);
  ball(navy,0,.927,0,.367,.236,.253);
  band(vest,0,1.186,0,.407,.479,.267,Math.PI);
  ball(vest,0,1.408,0,.426,.152,.262);
  band(dark,0,.97,0,.383,.062,.258);
  for(const y of [1.052,1.161])band(tape,0,y,0,.397,.049,.267);
  box(dark,0,1.203,-.131,.018,.443,.013);
  box(navy,0,1.422,-.114,.099,.078,.022);
  for(const s of sides){
    box(tape,.098*s,1.311,-.105,.047,.264,.032,0,-s*.38);
    box(tape,.098*s,1.311,.106,.047,.264,.032,0,s*.38);
    box(dark,.179*s,.972,.026,.071,.145,.102);
  }
  // Chest radio with a short aerial and push-to-talk key.
  box(dark,-.111,1.307,-.136,.078,.134,.049);
  box(0x7e9195,-.111,1.322,-.164,.056,.034,.01);
  box(dark,-.13,1.409,-.136,.014,.093,.014);
  box(orange,-.153,1.32,-.136,.013,.035,.025);
  const neck=band(skin,0,1.49,-.009,.123,.144,.119);
  ball(skin,0,1.615,-.024,.186,.241,.216);
  ball(skin,0,1.567,-.058,.16,.165,.155);
  box(skin,0,1.6,-.129,.037,.054,.042,-.28);
  box(0x6d4036,0,1.557,-.137,.055,.011,.012);
  for(const s of sides){
    box(0x263744,.043*s,1.635,-.12,.09,.046,.024,0,-.27*s);
    box(dark,.084*s,1.635,-.054,.016,.021,.116);
    ball(dark,.102*s,1.605,-.017,.067,.139,.114);
    ball(orange,.124*s,1.605,-.017,.052,.112,.09);
    box(dark,.116*s,1.677,-.019,.023,.092,.036,0,0,.18*s);
  }
  box(dark,-.109,1.569,-.087,.015,.015,.139,.27,.22);
  box(dark,-.071,1.551,-.155,.066,.023,.021);
  ball(gold,0,1.726,-.022,.266,.204,.284);
  shape(cuff,gold,0,1.693,-.049,.306,.027,.368);
  band(tape,0,1.734,-.022,.272,.026,.292);
  box(gold,0,1.824,-.028,.063,.027,.14);

  // Piece origins are the joints. Local -Y points to the next joint.
  const starts=[];
  for(const s of sides){
    starts.push(band(navy,0,-.197,0,.176,.438,.199,Math.PI));
    box(navy,s*.067,-.183,0,.055,.148,.148);
    box(0x516174,s*.077,-.134,0,.041,.032,.152);
    ball(navy,0,-leg,0,.156,.155,.164);
    starts.push(band(navy,0,-.208,0,.141,.409,.164));
    band(tape,0,-.263,0,.151,.055,.171);
    band(vest,0,-.302,0,.146,.022,.169);
    starts.push(box(dark,0,.003,.02,.134,.156,.163));
    ball(0x303a42,0,-.031,-.063,.156,.126,.252);
    box(0x161b22,0,-.087,-.034,.15,.046,.254);
    shape(cuff,0x161b22,0,-.087,-.156,.149,.046,.087);
    box(gold,0,-.058,.099,.094,.016,.012);
    starts.push(ball(navy,0,0,0,.143,.156,.166));
    band(navy,0,-.149,0,.125,.298,.142,Math.PI);
    band(vest,0,-.128,0,.142,.084,.155);
    ball(navy,0,-.305,0,.123,.124,.129);
    starts.push(band(navy,0,-.136,0,.114,.304,.125,Math.PI));
    band(tape,0,-.172,0,.114,.046,.126);
    band(dark,0,-.258,0,.109,.049,.116);
    ball(tape,0,-.316,0,.108,.145,.105);
    box(tape,-s*.045,-.313,-.03,.042,.079,.056);
    starts.push(shape(cuff,dark,0,-.038,0,.043,.214,.043));
    shape(cuff,gold,0,-.107,0,.067,.028,.067);
    shape(cuff,orange,0,-.274,0,.057,.316,.057);
    shape(cuff,tape,0,-.403,0,.06,.026,.06);
  }
  round.dispose();cloth.dispose();cuff.dispose();
  const geometry=finish();
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,1.13,0),1.52);
  const {position,normal}=geometry.attributes;
  starts.push(position.count);
  const points=position.clone(),normals=normal.clone();
  const v=new T.Vector3(),rot=new T.Euler(),q=new T.Quaternion();
  position.setUsage(T.DynamicDrawUsage);normal.setUsage(T.DynamicDrawUsage);
  let index;
  function transform(first,stop,start,rotation){
    for(let i=first;i<stop;i++){
      v.fromBufferAttribute(points,i).applyQuaternion(rotation).add(start);
      position.setXYZ(i,v.x,v.y,v.z);
      v.fromBufferAttribute(normals,i).applyQuaternion(rotation);
      normal.setXYZ(i,v.x,v.y,v.z);
    }
  }
  const dir=new T.Vector3();
  function piece(start,dx,dy,dz,length=0){
    dir.set(dx,dy,dz).normalize();
    q.setFromEuler(rot.set(Math.atan2(-dz,-dy),0,Math.asin(dir.x)));
    transform(starts[index],starts[index+1],start,q);
    index++;
    if(length)return dir.clone().multiplyScalar(length).add(start);
  }

  const hip=new T.Vector3(),reach=new T.Vector3(),thigh=new T.Vector3();
  const trunk=new T.Quaternion(),head=new T.Quaternion(),lean=new T.Euler(0,0,0,'YXZ');
  const pelvis=new T.Vector3(0,.929,0),collar=new T.Vector3(0,1.48,-.009);
  const waist=new T.Vector3(),chin=new T.Vector3(),shoulder=new T.Vector3();
  function pose(signal,bob,feet,stance,watch,bearing){
    index=0;
    const stop=signal==='stop',rest=signal==='rest';
    const stride=(1-stance)*(feet[1].z-feet[0].z);
    const weight=stance*.068+(feet[1].lift-feet[0].lift)*.26;
    // Counter-rotate the shoulders on each stride. In the waiting
    // stance, shift weight to one leg and look down towards the hitch.
    // Keep taxi signals upright with the gaze raised to the flight deck.
    if(rest)trunk.setFromEuler(lean.set(-.069,.19*stride+.52*bearing*watch,weight));
    else trunk.identity();
    waist.copy(pelvis).applyQuaternion(trunk).negate().add(pelvis);
    transform(0,neck,waist,trunk);
    head.setFromEuler(lean.set(rest?-.068+stance*.094-watch*.214:.13,rest?bearing*watch:0,rest?weight*.34:0));
    chin.copy(collar).applyQuaternion(trunk).add(waist).sub(v.copy(collar).applyQuaternion(head));
    transform(neck,starts[0],chin,head);
    for(const [i,s] of sides.entries()){
      const {ankle,tilt}=feet[i];
      ankle.y-=bob;
      // Both leg segments have the same length. Solve in the forward
      // plane of the leg, allowing the boot to tilt sideways on a slope.
      hip.set(.133*s,.929,0);
      reach.subVectors(ankle,hip);
      thigh.set(0,0,-1).projectOnPlane(reach).setLength(Math.sqrt(Math.max(0,leg**2-reach.lengthSq()*.25)));
      thigh.addScaledVector(reach,.5);
      const knee=piece(hip,thigh.x,thigh.y,thigh.z,leg);
      piece(knee,ankle.x-knee.x,ankle.y-knee.y,ankle.z-knee.z);
      transform(starts[index],starts[index+1],ankle,tilt);
      index++;
      shoulder.set(.203*s,1.399,0).applyQuaternion(trunk).add(waist);
      // One elbow rests nearer the belt, the other hand hangs lower.
      // Both batons point down and out, clear of the signalling poses.
      const bend=s>0?stance:0,swing=s*.48*stride;
      const elbow=rest ? piece(shoulder,s*.14,-1,.085+.094*bend-swing,.305)
        : piece(shoulder,s*(stop?.77:1),stop?1:.18,-.08,.305);
      const palm=rest ? piece(elbow,s*(.13+.27*bend),-1+.5*bend,-.29-.59*bend-swing,.316)
        : piece(elbow,s*(stop?-.85:.34),1,-.38,.316);
      if(rest)piece(palm,s*(.22+.21*bend),-1,-.26-.32*bend-.58*swing);
      else piece(palm,stop?-.85*s:.23*s,1,-.23+.11*s);
    }
    for(const attr of [position,normal]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,3*attr.count);
      attr.needsUpdate=true;
    }
  }
  return {geometry,pose};
}

export function marshaller(root,ground,pavement,aircraft,shadow){
  const {geometry,pose}=uniform();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.81});
  const person=new T.Mesh(geometry,material),lod=new T.LOD();
  person.name='ramp-marshal';
  person.castShadow=person.receiveShadow=true;
  lod.addLevel(person,0);
  lod.addLevel(new T.Group(),135,.12);
  root.add(lod);
  lod.visible=false;

  // Stay on the port side throughout the hook. Monitor the axle on the
  // widebody and the rear of the tug beside the lower narrow-body nose.
  const wide=aircraft==='a350', steps=wide?14:12;
  const forward=wide?-7.2:5.72, across=wide?-1.16:1.94;
  const stride=Math.hypot(forward,across)/(steps-1);
  const direction=Math.atan2(across,forward)/rad;
  const watch=wide?74:163;
  // From the final stance, look at the bar on the A350 and the
  // tractor's rear hitch on the narrow bodies, beyond the low nose.
  const bearing=watch*rad-Math.atan2(4.5-across,(wide?1.25:8.52)-(8.1+forward));
  const feet=sides.map(()=>({ankle:new T.Vector3(),tilt:new T.Quaternion(),align:new T.Quaternion(),grade:{right:0,aft:0}}));
  const normal=new T.Vector3(),up=new T.Vector3(0,1,0);
  let last,previous,slab;
  // A planted heel can be on the next terrain facet while the torso
  // is still above the previous one. Fit each rigid sole separately.
  // Cache in stand coordinates so only the swinging foot needs probes.
  function footprint(foot,p,refresh){
    const {base,grade,align}=foot;
    if(!refresh && base && Math.abs(p.h-base.h)<.0001 && Math.hypot(p.x-base.x,p.z-base.z)<.00001)return;
    const half=.074,front=.187,back=.093;
    const level=(d,x)=>ground(station(p,d,x),pavement).y;
    const fl=level(front,-half),fr=level(front,half),rl=level(-back,-half),rr=level(-back,half);
    grade.right=(fr-fl+rr-rl)/(4*half);
    grade.aft=(rl+rr-fl-fr)/(2*(front+back));
    const twist=Math.abs(fl-fr-rl+rr)*.25;
    p.y=(fl+fr+rl+rr)*.25+(front-back)*.5*grade.aft+twist;
    normal.set(-grade.right,1,-grade.aft).normalize();
    align.setFromUnitVectors(up,normal);
    foot.base=p;
  }
  // Step around the planted boot while turning in place. On a large
  // turn, take a half step on either side of the trailing foot's turn.
  // Offsets are relative to the body, which still follows the stand path.
  function pivot(foot,s,from,to,t,facing,leaving){
    const arc=to-from,lead=s===Math.sign(arc),large=Math.abs(arc)>85,edge=.28;
    let u,raise,wideStep=0;
    if(large && lead){
      const a=ease(t/edge),b=ease((t-1+edge)/edge);
      u=(a+b)*.5;
      raise=4*(a*(1-a)+b*(1-b));
      wideStep=a-b;
    }else{
      u=ease(large?(t-edge)/(1-2*edge):2*t-(lead?0:1));
      raise=4*u*(1-u);
    }
    const planted=leaving?1-u:u;
    // Leave room for the other toe to pass the supporting heel.
    const x=s*(.133+.025*planted+.017*raise+.09*wideStep),z=s*.068*planted+.065*wideStep;
    const delta=(from+arc*u-facing)*rad;
    foot.x=x*Math.cos(delta)-z*Math.sin(delta);
    foot.z=x*Math.sin(delta)+z*Math.cos(delta);
    foot.yaw=delta+s*.113*planted;
    foot.lift=.062*raise;
  }
  function draw(stop,signal,k=0,returning=false){
    const phase=T.MathUtils.clamp((k-.08)/.68,0,1)*steps;
    const step=Math.min(steps-1,Math.floor(phase)),u=phase-step;
    // Each planted boot stays in place while the other passes it.
    const centre=step===0 ? u*u*.5 : step===steps-1 ?
      steps-1-(1-u)**2*.5 : phase-.5;
    const fraction=centre/(steps-1);
    const walk=direction+(wide ? (returning?180:360) : (returning?180:0));
    const leave=ease(k/.08),arrive=ease((k-.76)/.08);
    const turn=151+(walk-151)*leave;
    const facing=turn+(watch-turn)*arrive;
    const p=station(stop,8.1+forward*fraction,-4.5+across*fraction,facing);
    const floor=ground(p,pavement);
    // Keep the torso upright. Tilt just the soles about the ground
    // plane and project their shadows onto the same patch of pavement.
    const moved=!slab || slab.x!==p.x || slab.z!==p.z || slab.h!==p.h || slab.y!==floor.y;
    const refresh=slab && slab.x===p.x && slab.z===p.z && slab.y!==floor.y;
    if(moved)slab={...p,y:floor.y};
    const before=Math.max(0,step-1),after=Math.min(steps-1,step+1);
    for(let i=0;i<2;i++){
      const foot=feet[i],s=sides[i];
      if(phase===0)pivot(foot,s,151,walk,k/.08,facing,true);
      else if(phase===steps)pivot(foot,s,walk,watch,(k-.76)/.08,facing,false);
      else{
        const swing=step%2===i;
        const at=swing?before+(after-before)*ease(u):step;
        foot.x=.133*s;foot.yaw=0;
        foot.z=(centre-at)*stride*(returning?-1:1);
        foot.lift=swing?.112*Math.sin(Math.PI*u)**2:0;
      }
      const {x,lift,z,ankle,tilt,grade,yaw}=foot;
      footprint(foot,station(p,-z,x,yaw/rad),refresh);
      const {base}=foot;
      tilt.setFromAxisAngle(up,-yaw).multiply(foot.align);
      ankle.copy(up).applyQuaternion(tilt).multiplyScalar(.11);
      ankle.x+=x;ankle.y+=base.y-floor.y+lift;ankle.z+=z;
      const boot=station(base,.045);
      boot.y=base.y-.045*grade.aft;
      shadow(boot,base.h,.132,.23,.81-4*lift,grade);
    }
    // Keep the knees flexed during the stride. Allow for the slope
    // before the downhill foot lands so the pelvis needn't drop in
    // the last two frames to bring an extended leg into reach.
    const walking=ease(Math.min(phase,steps-phase)/.72);
    const [a,b]=feet;
    const drop=.30*stride*Math.abs(a.grade.aft+b.grade.aft)+.067*Math.abs(a.grade.right+b.grade.right);
    let bob=-(.032+drop)*walking-.032*((a.z-b.z)/stride)**2;
    // Lower the hips enough to reach the downhill ankle without
    // stretching the shin or detaching the heel on a long stride.
    for(const [i,{ankle}] of feet.entries()){
      const lateral=ankle.x-.133*sides[i];
      bob=Math.min(bob,ankle.y-.929+Math.sqrt(Math.max(0,(2*leg-.001)**2-lateral**2-ankle.z**2)));
    }
    if(moved || last!==signal || previous!==phase)
      pose(signal,bob,feet,1-leave+arrive,arrive,bearing);
    previous=phase;last=signal;
    lod.position.copy(floor);lod.position.y+=bob;
    lod.rotation.y=-p.h*rad;
    lod.visible=true;
    shadow(floor,feet[0].base.h,.45,.397,.31,feet[0].grade);
  }
  return {
    draw,
    begin(){lod.visible=false;},
    dispose(){lod.removeFromParent();geometry.dispose();material.dispose();},
  };
}
