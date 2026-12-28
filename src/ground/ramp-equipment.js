import * as THREE from 'three';
import { workLamps } from './ramp-lights.js';
import { marshaller } from './ramp-crew.js';
import { bridgeCanopy } from './ramp-canopy.js';
import { apronSink, contactShadows, mainGearShadows } from './ramp-shadows.js';
import { fuelLine } from './ramp-fuel.js';
import { tankerTrim, towPin } from './ramp-fleet.js';
import { baggage } from './ramp-bags.js';
import { rad, station, ease } from './ramp-traffic.js';

const bright=0xc3cfd1, yellow = 0xf6b430, steel = 0x79838a, dark = 0x303641, white = 0xe5e8e6;

function upload(attribute,count) {
  if(!count)return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true;
}

// One instanced draw per shape and material. No shared resource here belongs
// to the GLB cache. The batch fills only when a service actually moves.
export function batch(root, name, geometry, count, lit = true, cast = lit) {
  const mat = lit ? new THREE.MeshStandardMaterial({ roughness: .68 }) : new THREE.MeshBasicMaterial();
  const mesh = new THREE.InstancedMesh(geometry, mat, count);
  mesh.name = name;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = lit;
  mesh.castShadow = cast;
  root.add(mesh);
  const obj = new THREE.Object3D(), color = new THREE.Color();
  const paint=new Int32Array(count).fill(-1);
  let changed=0;
  function emit(c, w, h, d) {
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    const i=mesh.count++;
    mesh.setMatrixAt(i, obj.matrix);
    if(paint[i]!==c){
      paint[i]=c;
      mesh.setColorAt(i,color.setHex(c));
      changed=i+1;
    }
  }
  return {
    box(c, p, w, h, d, heading = 0) {
      obj.position.copy(p);
      if(heading.isQuaternion)obj.quaternion.copy(heading);
      else obj.rotation.set(0, -heading * rad, 0);
      emit(c, w, h, d);
    },
    beam(c, a, b, w, h, overlap=.012) {
      obj.position.lerpVectors(a, b, .5);
      obj.lookAt(b.x, b.y, b.z);
      emit(c, w, h, a.distanceTo(b) + overlap);
    },
    finish(show = true) {
      mesh.visible = show && mesh.count > 0;
      mesh.boundingSphere = null;
      upload(mesh.instanceMatrix,mesh.count);
      // A moving bar or belt usually keeps the same paint. A culled
      // batch may still have an earlier colour upload waiting to run.
      if(changed){
        const attr=mesh.instanceColor, pending=attr.updateRanges[0]?.count||0;
        upload(attr,Math.max(changed,pending/attr.itemSize));
        changed=0;
      }
    },
    reset() { mesh.count = 0; },
    show(flag) { mesh.visible = flag; },
    dispose() { mesh.removeFromParent(); mesh.dispose(); geometry.dispose(); mat.dispose(); },
  };
}

export function markings(root, stop, bays, stairs, ground) {
  // Paint receives the truck's shadow but has no silhouette of its own.
  const road = batch(root, 'service-bays', new THREE.BoxGeometry(), 112, true, false);
  const line = batch(root, 'nose-stop', new THREE.BoxGeometry(), 13, false);
  const paint = (p, w, d, color = white) => road.box(color, ground(p, .115), w, .015, d, p.h);
  function bay(center, w, l) {
    for (const s of [-1, 1]) paint(station(center, 0, s * w / 2), .16, l);
    paint(station(center, -l / 2), w, .16, yellow);
    for (let i = 0; i < 4; i++) paint(station(center, l / 2, w * (i - 1.5) / 4), w * .14, .16);
  }
  bay(bays.tug, 3.7, 7.4);
  bay(bays.tanker, 3.35, 10.5);
  bay(station(bays.train, -3.8), 2.65, 11.7);
  if (stairs) bay(station(bays.stairs, -.5), 3.3, 8.6);
  // Dashed equipment lane between fuel and baggage staging areas.
  const lane = Math.hypot(bays.tanker.x - stop.x, bays.tanker.z - stop.z);
  const length = Math.hypot(bays.train.x - stop.x, bays.train.z - stop.z) - 7;
  for (let d = 6; d < length; d += 3.2) {
    for (const r of [lane - 1.95, lane + 1.95]) paint(station(stop, -d, r), .16, 1.45);
  }
  road.finish();
  for (let d = 4; d <= 48; d += 4)
    line.box(0x62f5d0, ground(station(stop, -d), .11), .28, .035, 2.1, stop.h);
  line.box(0xffb550, ground(stop, .12), 6.8, .05, .52, stop.h);
  line.finish(false);
  return { taxi: line.show, dispose() { road.dispose(); line.dispose(); } };
}

// Guidance gives a horizontal station. At LTAC the pitch of the A350
// moves its real coupling over 25 cm ahead of that point and changes
// the angle of the 1L pressure seal. Bind once to the nearby player rig,
// leaving the layout as fallback during an LOD swap.
function serviceRig(bay,spec){
  const contact=spec?.contacts?.find(c=>c.kind==='nose')?.position;
  if(!contact)return {};
  const wide=spec.id==='a350', node=wide?'service_tow':'gear_nose_piston';
  const v=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),right=new THREE.Vector3();
  const turn=new THREE.Quaternion();
  let rig,socket;
  function find(nose){
    const scene=bay.parent?.parent;
    if(!scene)return;
    const near=o=>o.isGroup && o.visible &&
      v.copy(contact).applyQuaternion(o.quaternion).add(o.position).sub(bay.position).distanceToSquared(nose)<2.25;
    if(rig?.parent!==scene || !near(rig) || !socket.parent){
      rig=socket=null;
      for(const o of scene.children){
        if(o===bay.parent || !near(o))continue;
        const found=o.getObjectByName(node);
        if(found && (!wide || found.parent?.name==='truck_nose')){
          rig=o;socket=found;break;
        }
      }
    }
    return rig;
  }
  function socketAt(nose,eye){
    if(!find(nose))return;
    // syncRig has set this frame's body pose. The truck itself gets its
    // new steer just after ground operations, so use the live tow angle
    // about the strut instead of last frame's truck yaw.
    const axle=wide?socket.parent:socket;
    axle.getWorldPosition(v);
    bay.worldToLocal(v);
    if(v.distanceToSquared(eye)>2.25)return;
    nose.x=v.x;nose.z=v.z;
    eye.copy(v);
    v.set(0,0,-1).applyQuaternion(rig.quaternion);
    turn.setFromAxisAngle(up,Math.atan2(v.x,-v.z)-nose.h*rad).premultiply(rig.quaternion);
    if(wide)eye.add(v.copy(socket.position).applyQuaternion(turn));
    return right.set(1,0,0).applyQuaternion(turn);
  }
  return {socket:socketAt,aircraftRotation:nose=>find(nose)?.quaternion};
}

export function equipment(root, ground, aircraft, pavement = 0, spec) {
  const lamps=workLamps(root);
  const sink=apronSink(root,pavement);
  let settled=0;
  const bags = baggage(root), hose = fuelLine(root,aircraft,lamps,(i,q,base)=>slab(i,q,base,pavement-settled));
  const parts = batch(root, 'service-equipment', new THREE.BoxGeometry(), 376);
  const tubes = batch(root, 'hoses-and-hitches', new THREE.CylinderGeometry(.5, .5, 1, 14).rotateX(Math.PI / 2), 92);
  const shade=contactShadows(root), {shadow}=shade;
  const mains=mainGearShadows(spec,ground,pavement,shadow);
  const {socket,aircraftRotation}=serviceRig(root,spec);
  const crew=marshaller(root,(q,y)=>ground(q,y-settled),pavement,aircraft,shadow);
  let collar,tractor;
  const { beam, box } = parts;
  const raised = (v, dy) => new THREE.Vector3(v.x, v.y + dy, v.z);
  const lerp = (a, b, k) => new THREE.Vector3().lerpVectors(a, b, k);
  const local = (p, d, r, y) => {
    const q = station(p, d, r);
    return new THREE.Vector3(q.x, p.y + y, q.z);
  };
  // The landing outriggers can be several metres from the chassis datum.
  // A moving belt or fuel meter must not resample stationary feet.
  // Two bridge wheels, six stair contacts, four castors, two jacks
  // and the lift plane followed by optional hose contacts.
  const feet=[];
  function slab(i,q,base,level=pavement){
    if(!ground)return base;
    let last=feet[i];
    if(!last || last.base!==base || last.level!==level || Math.hypot(last.x-q.x,last.z-q.z)>.002)
      last=feet[i]={x:q.x,z:q.z,base,level,y:ground(q,level).y};
    return last.y;
  }

  // The gate stripe is draped separately at +16 cm minus its paint
  // offset. Keep its height and blend only the apron side of the edge.
  function tugSurface(p,leadIn){
    const stripe=leadIn?.(p)??0;
    return pavement+stripe-(settled ? settled*(1-stripe/(.16-.018-pavement)) : 0);
  }
  function noseShadow(p,{axle,towOffset},leadIn){
    const offset=towOffset ? .375 : axle>.34 ? .25 : .19;
    const surface=tugSurface(p,leadIn);
    for(const s of [-1,1]){
      const foot=local(p,0,offset*s,surface);
      shadow(foot,p.h,towOffset?.435:.258,axle*1.36,.91);
    }
  }

  function aircraftContact(p,layout,leadIn,bar) {
    mains?.(p);
    if(!bar)noseShadow(p,layout,leadIn);
  }

  function bridge(cab, nose, door, k) {
    if (!k) return;
    const [d, r, sill] = door, h = nose.h;
    const from = ground(cab, cab.floor ?? 3.8);
    // Keep the end of the solid tunnel behind the entire plug-door arc.
    // The cab between the tunnel and the sill is hollow.
    const to = local(nose, d, r - 2.53, sill);
    const end = lerp(from, to, ease(k));
    const reach = from.distanceTo(end);
    if (reach < .06) return;
    const head = { ...end, h };
    const segment = (color, a, b, y, width, height) =>
      beam(color, raised(a, y), raised(b, y), width, height);
    // Overlapping telescopic sleeves shrink in section towards the aircraft.
    for (let i = 0; i < 3; i++) {
      const a = lerp(from, end, i * .31), b = lerp(from, end, .38 + i * .31);
      const w = 2.94 - .13 * i;
      segment(white, a, b, 1.28, w, 2.6);
      segment(0x38516b, a, b, 1.52, w + .016, .84);
      segment(steel, a, b, -.1, w + .05, .23);
      segment(0xc1c7cd, a, b, 2.65 - .025 * i, w + .07, .18);
      segment(0x24354a,a,b,1.94,w+.023,.086);
      segment(steel,a,b,.998,w+.028,.11);
      segment(0x44535e,a,b,.182,w+.054,.098);
      segment(0x8fa0ad,a,b,2.772,w*.54,.112);
      for (let j = 0; j < 4; j++) {
        const v = lerp(a, b, j / 4);
        box(white, raised(v, 1.52), w + .045, .89, .075, Math.atan2(b.x - a.x, a.z - b.z) / rad);
      }
    }
    // The rubber collar faces the fuselage independently of the bridge azimuth.
    const at = (d,r,y) => local(head,d,r,y);
    box(white, raised(end, 1.28), .68, 2.62, 2.62, h);
    box(0x2a435a, at(0,0,1.52), .69, 1.05, 2.66, h);
    const surround=(color,x,depth,w)=>{
      for(const side of [-1,1])box(color,at(.44+side*1.72,x,1.23),depth,2.54,w,h);
      box(color,at(.44,x,2.5),depth,w,3.45+w,h);
    };
    box(steel, at(.44,1.125,-.127), 2.25, .21, 3.52, h);
    surround(white,.975,1.85,.107);
    surround(0x2a435a,1.154,1.38,.119);
    surround(0x242c33,1.842,.079,.176);
    collar??=bridgeCanopy(root,aircraft,lamps);
    collar.draw(head,k,aircraftRotation?.(nose));
    box(0x181e26,at(0,2.336,-.082),.37,.133,.164,h);
    box(yellow,at(.44,2.147,-.056),.198,.065,3.44,h);
    box(steel, at(0,.04,-.145), 1.04, .19, 2.79, h);
    for (const s of [-1,1]) {
      const panel=(x,y,z)=>at(.44+s*z,x,y);
      box(white,panel(1.142,.527,1.72),1.389,1.062,.14,h);
      box(white,panel(1.142,2.345,1.72),1.389,.385,.14,h);
      box(steel,panel(1.142,1.062,1.72),1.407,.078,.17,h);
      box(white,panel(1.046,1.609,1.72),.069,1.104,.135,h);
      box(0x404d5a,panel(1.142,.178,1.72),1.395,.083,.155,h);
      box(yellow,panel(1.142,.306,1.72),1.392,.066,.146,h);
      box(steel,panel(1.86,1.863,1.81),.102,.141,.075,h);
      box(0xffa521,panel(1.864,1.863,1.853),.081,.092,.038,h);
      box(bright, at(1.329*s,-.232,1.52), .037, 1.06, .052, h);
      box(0x233547, at(1.324*s,0,.525), .047, .39, .368, h);
      box(yellow, at(1.351*s,0,.525), .025, .263, .257, h);
      box(0xcd3119, at(1.38*s,0,.525), .061, .139, .134, h);
      box(0xffb21e, at(1.12*s,0,2.653), .16, .17, .16, h);
      box(steel, at(1.12*s,0,2.582), .24, .067, .233, h);
    }
    const foot = ground(head, pavement);
    const base={...foot,h};
    shadow(foot,h,1.27,2.08,.43);
    for(const s of [-1,1]){
      const a=local(base,.681*s,0,.65),b=local(head,.681*s,0,-.02);
      tubes.beam(0x566775,a,lerp(a,b,.64),.388,.388);
      tubes.beam(bright,lerp(a,b,.62),b,.257,.257);
      tubes.beam(dark,lerp(a,b,.595),lerp(a,b,.647),.432,.432);
      beam(dark,local(base,s*.681,-.226,.78),local(head,s*.681,-.226,-.15),.055,.066);
      for(const k of [.08,.147,.214])tubes.beam(k===.147?dark:yellow,lerp(a,b,k),lerp(a,b,k+.065),.403,.403);
      box(steel,local(head,s*.682,0,-.17),.796,.23,.46,h);
    }
    beam(steel,local(base,.68,0,.97),local(base,-.68,0,1.66),.102,.102);
    beam(steel,local(base,-.68,0,.97),local(base,.68,0,1.66),.102,.102);
    box(steel, raised(foot, .662), .65, .245, 2.2, h);
    box(white, raised(foot,.48), .57,.243,1.12,h);
    for (const r of [-.33,.33]) {
      box(yellow, local(base,0,r,.661),.022,.186,2.11,h);
      for (let i=-4; i<=4; i++) {
        const d=i*.232;
        beam(dark,local(base,d-.05,r*1.046,.574),local(base,d+.05,r*1.046,.748),.022,.083);
      }
    }
    for (const s of [-1, 1]) {
      const axle=station(base,.87*s);
      axle.y=slab(s<0?0:1,axle,foot.y);
      const hub = r => local(axle,0,r,.32);
      shadow(axle,h,.63,.47,.89);
      beam(dark,hub(0),local(base,.87*s,0,.644),.273,.298);
      tubes.beam(0x202229, hub(-.324), hub(.324), .64, .64);
      tubes.beam(bright, hub(-.341), hub(.341), .397,.397);
      tubes.beam(0x526071, hub(-.379), hub(.379), .25,.25);
      tubes.beam(steel,hub(-.393),hub(.393),.143,.143);
      for(const x of [-.378,.378]){
        for(let i=0;i<6;i++){
          const a=i*Math.PI/3;
          box(bright,local(axle,.096*Math.cos(a),x,.32+.096*Math.sin(a)),.036,.023,.023,h);
        }
      }
    }
  }

  function stairs(p, floor, k) {
    const rise = (floor - 1.05) / 20;
    const deploy = ease((k - .85) / .15);
    const settle=ease((k-.916)/.084);
    const foot = 2.94 + deploy * 1.72;
    const left=deploy ? slab(2,station(p,foot,-.63),p.y)-p.y : 0;
    const right=deploy ? slab(3,station(p,foot,.63),p.y)-p.y : 0;
    const groundStep=(left+right)*.5;
    const start = 1.055 - .89 * deploy + groundStep*deploy;
    const step = (d,y,h,depth) => {
      box(steel,local(p,d,0,y-.035),1.25,.07,depth,p.h);
      box(yellow,local(p,d+depth/2,0,y-.023),1.247,.047,.024,p.h);
      box(bright,local(p,d-depth/2,0,y+h/2),1.18,h,.022,p.h);
    };
    box(steel,local(p,2.165,0,1.018),1.26,.071,1.54,p.h);
    if(deploy>.001)for(let i=0;i<6;i++){
      const rise=(1.055-start)/6;
      step(foot-i*.286*deploy,start+i*rise,rise+.001,.284*deploy);
    }
    for (let i=1;i<=20;i++) step(1.525-i*.25,1.05+rise*i,i===20?.01:rise,.25);
    box(steel,local(p,-3.933,0,floor-.076),1.31,.11,.751,p.h);
    // The rubber landing lip moves with the sill, clear of the fuselage.
    box(0x212832,local(p,-4.302,0,floor-.092),1.34,.14,.054,p.h);
    box(yellow,local(p,-3.623,0,floor+.006),1.23,.015,.092,p.h);
    for (const s of [-1,1]) {
      const r=s*.63;
      const at=(d,y)=>local(p,d,r,y);
      // The forward handrail slides down the stringer to leave the
      // door's forward swing clear. The aft rail stays at the landing.
      const slide=(s>0 ? 1.063 : .178)*deploy;
      const end=-4.26+slide, top=Math.max(-3.55,end);
      for(const h of [-.126,.5,1]){
        const w=h<0?.12:.052;
        if(deploy>.001)beam(h>0?yellow:steel,at(foot,start+(h>0?h:-.079)),at(2.94,1.05+h),w,w);
        beam(h>0?yellow:steel,at(2.94,1.05+h),at(1.4,1.05+h),w,w);
        const limit=h>0?top:-3.55;
        beam(h>0?yellow:steel,at(1.4,1.05+h),at(limit,floor+h),w,w);
        if(h<0 || top>end)beam(h>0?yellow:steel,at(limit,floor+h),at(h>0?end:-4.26,floor+h),w,w);
      }
      for(const [d,y] of [[foot,start],[2.94,1.05],[1.4,1.05],[.17,1.05+rise*5],[-1.08,1.05+rise*10],
                          [-2.33,1.05+rise*15],[top,floor],[end+.04,floor]])
        box(bright,at(d,y+.464),.054,1.15,.055,p.h);
      beam(steel,at(-2.6,.917),at(-.63,1+rise*8),.13,.14);
      beam(steel,at(.1,.93),at(-3.46,floor-.12),.146,.132);
      beam(steel,at(-2.5,1.03),at(-3.88,floor-.086),.14,.14);
      // A sliding ram braces each stringer. Its sleeve stays fixed at the
      // chassis end while the piston extends to the moving upper landing.
      const ram = (d,y) => local(p,d,r*.78,y);
      const a=ram(-1.86,1.028), b=ram(-3.541,floor-.216);
      beam(0x4a5762,a,lerp(a,b,1.46/a.distanceTo(b)),.16,.16);
      tubes.beam(bright,a,b,.091,.091);
      box(dark,at(-3.54,floor-.161),.39,.17,.16,p.h);
      beam(white,at(1.4,1.116),at(top,floor+.068),.068,.183);
      beam(0xc93728,at(1.4,1.096),at(top,floor+.048),.073,.042);
      box(white,at(-3.901+slide,floor+.28),.062,.511,.647,p.h);
      box(0xc93728,at(-3.901+slide,floor+.154),.076,.092,.648,p.h);
      box(0x282e34,at(-4.231+slide,floor+.504),.094,1.06,.094,p.h);
      box(yellow,at(-4.231+slide,floor+.799),.103,.081,.103,p.h);
      box(steel,at(2.17,.899),.135,.16,1.58,p.h);
      if(deploy>.001) {
        beam(white,at(foot,start-.077),at(2.94,.98),.134,.115);
        const grade=s<0?left:right;
        const adjust=(grade-groundStep)*settle;
        box(0x252d32,at(foot,start-.13+adjust*.5),.182,Math.max(.02,.069-adjust),.258,p.h);
        if(deploy>.8)shadow(at(foot,grade),p.h,.21,.28,.83*ease((deploy-.8)/.2));
        box(bright,at((foot+2.94)*.5,(start+1.05)*.5+.449),.053,1.13,.053,p.h);
      }
      for(const d of [-1.39,1.39]){
        const offset=.968*s, pad=y=>local(p,d,offset,y);
        const grade=settle ? slab(4+(s>0?2:0)+(d>0?1:0),pad(0),p.y)-p.y : 0;
        const bottom=.218*(1-settle)+grade*settle;
        // The bright piston retreats into its fixed dark sleeve. Only
        // the rubber sole and its steel shoe move down onto the apron.
        tubes.beam(bright,pad(bottom+.078),pad(.51),.095,.095);
        box(0x20252a,pad(bottom+.024),.306,.046,.285,p.h);
        box(steel,pad(bottom+.067),.286,.044,.267,p.h);
        box(yellow,pad(bottom+.111),.142,.056,.142,p.h);
        if(settle>.48)shadow(pad(grade),p.h,.33,.32,.84*ease((settle-.48)/.52));
      }
    }
  }

  // A350 AFT, 2.79 × 1.70 m. The loft narrows at the rear jamb, leaving
  // .77 m between the belt end and the innermost raised liner strip.
  // Keep everything behind the closed door. No extra batches or cylinders.
  function aftBay(nose, hold, unfold) {
    const [d,r,sill]=hold;
    const at=(side,depth,y)=>local(nose,d+side,r-depth,sill+y);
    const panel=(c,x,z,y,w,h,l)=>box(c,at(x,z,y),l,h,w,nose.h);
    // Shadowed recess, two padded returns and a short flush roller bed.
    panel(0x5a6976,0,.746,.82,2.59,1.56,.032);
    panel(0x45545f,0,.484,.051,2.43,.069,.482);
    panel(0x748391,0,.43,1.538,2.52,.075,.63);
    // Padded liner panels with recessed seams. Leave the central roller
    // channel and the rising plug sweep unobstructed.
    for(const y of [.604,1.05,1.412])panel(0x36495a,0,.726,y,2.38,.023,.012);
    for (const side of [-1,1]) {
      panel(0x788999,side*1.246,.44,.819,.087,1.424,.627);
      panel(0xa1afb6,side*1.189,.221,.8,.046,1.39,.048);
      if(side>0){
        panel(0x394d60,.74,.69,.822,.089,1.379,.098);
        panel(0x77848c,.624,.468,.119,.053,.113,.487);
        panel(yellow,.624,.436,.178,.047,.012,.413);
      }else panel(0x394d60,-.74,.69,1.002,.089,1.019,.098);
      panel(0x384354,side*.835,.31,1.31,.614,.128,.116);
      panel(0xf8edd3,side*.835,.246,1.31,.525,.066,.024);
      for(const y of [.324,.432])panel(yellow,side*1.184,.188,y,.054,.054,.033);
      // Two stowed restraint straps hang clear of the centre channel.
      const bottom=side<0?.523:.146, buckle=(bottom+1.43)*.5;
      beam(0xda7929,at(side*1.08,.592,bottom),at(side*.78,.669,1.43),.071,.034);
      panel(bright,side*.93,.618,buckle,.105,.096,.069);
      panel(dark,side*.93,.58,buckle,.062,.044,.016);
    }
    for(let i=0;i<5;i++) {
      const z=.145+i*.117;
      panel(steel,0,z,.094,1.157,.024,.073);
      panel(bright,0,z,.105,1.158,.004,.023);
      // The last bed transfers bags aft, clear of the next arrival.
      const side=-.64-i*.119;
      panel(steel,side,.37,.094,.075,.024,.66);
      panel(bright,side,.37,.105,.023,.004,.66);
    }
    // A sliding retaining skirt closes the open edge of that bed.
    // Stow it below the door sweep while the belt is folded.
    const guard=ease((unfold-.16)/.63);
    if(guard){
      const top=.077+.57*guard;
      panel(0x3b4956,-.891,.012,.077+.285*guard,.61,.57*guard,.022);
      panel(0x3b4956,-1.204,.084,.077+.285*guard,.03,.57*guard,.162);
      panel(yellow,-.891,.012,top,.62,.035,.035);
      for(const side of [-1.145,-.625])
        panel(0xa1afb6,side,.001,.077+.285*guard,.026,.57*guard,.026);
    }
  }

  // Two pairs of castors travel lengthwise under the first dolly. Slide
  // the axles apart before swivelling, then lower the tyres to the slab.
  // The tyres, forks and bearings keep their real size throughout the fold.
  function beltDeck(first,a,b,unfold){
    const slide=ease(unfold/.125), turn=ease((unfold-.115)/.127);
    const lower=ease((unfold-.192)/.094), lift=.104*(1-lower);
    const levels=[];
    const deck=(t,d,y)=>{
      const p=lerp(a,b,t);
      p.y=first.y;
      if(levels.length===4){
        const k=(t-.13)/.5;
        const left=levels[0]+k*(levels[1]-levels[0]);
        const right=levels[2]+k*(levels[3]-levels[2]);
        p.y=left+(right-left)*(.5+d/1.28);
      }
      return local({...p,h:first.h},d,0,y);
    };
    for(const s of [-1,1])for(const t of [.13,.63]){
      const bay=t===.13?.599:.198;
      const centre=lerp(local(first,s*bay,-.671,0),deck(t,s*(bay+(.64-bay)*turn),0),slide);
      const q={...centre,h:first.h+90*s*turn};
      q.y=first.y;
      if(lower)q.y+=(slab(8+levels.length,q,first.y)-first.y)*lower;
      levels.push(q.y);
      const hub=r=>local(q,0,-r,.1775+lift);
      const bearing=local(q,0,.064,.47+.79*lift);
      beam(steel,hub(-.064),bearing,.066,.071);
      beam(steel,local(first,s*bay,-.655,.564),bearing,.083,.084);
      tubes.beam(0x20242c,hub(-.053),hub(.053),.354,.354);
      tubes.beam(steel,hub(.049),hub(.072),.218,.218);
      tubes.beam(dark,hub(.067),hub(.076),.122,.122);
      box(bright,hub(.083),.014,.055,.055,q.h);
      if(lower)shadow(q,q.h,.158,.246,.38+.5*lower);
    }
    if(unfold<=.08)return;
    const h=first.h,level=.469+lift*.79;
    const span=Math.hypot(b.x-a.x,b.z-a.z);
    const pivot=raised(lerp(a,b,.67),-.14);
    shadow(deck(.38,0,0),h,span*.48,.976,.42);
    beam(0x536577,deck(.03,0,level),deck(.71,0,level),1.06,.153);
    for(const s of [-1,1]){
      const jack=deck(.16,.45*s,level+.061),upper=local({...pivot,h},.45*s,0,0);
      beam(white,deck(.05,.544*s,level),deck(.70,.544*s,level),.125,.18);
      beam(yellow,deck(.05,.611*s,level+.014),deck(.70,.611*s,level+.014),.025,.061);
      beam(steel,deck(.68,.45*s,level+.055),local({...a,h},.45*s,0,-.115),.116,.15);
      tubes.beam(0x44505f,jack,lerp(jack,upper,.58),.171,.171);
      tubes.beam(bright,lerp(jack,upper,.55),upper,.098,.098);
      box(0x991e15,deck(.05,.49*s,level),.153,.081,.092,h);
      // Set down two independent shoes once the wheelbase is extended.
      const press=ease((unfold-.84)/.16);
      const base=deck(.373,.588*s,0);
      const floor=press?slab(s<0?12:13,base,first.y):base.y;
      const pad=raised(base,.201*(1-press)+(floor-base.y)*press);
      box(0x282f36,raised(pad,.029),.28,.056,.225,h);
      box(yellow,raised(pad,.079),.25,.044,.205,h);
      tubes.beam(bright,raised(pad,.086),raised(base,level),.087,.087);
      box(dark,raised(base,level-.105),.186,.188,.156,h);
      if(press)shadow({...base,y:floor},h,.276,.204,.38+.48*press);
    }
  }

  // When returning to a partially unloaded aircraft the apron already has
  // cases. Only animate the remainder. The manifest still owns all weights.
  let onArrival=0;
  function train(vehicles, nose, hold, k, t) {
    const [tractor, first, second] = vehicles;
    for (const [lead, cart] of [[tractor, first], [first, second]]) {
      beam(yellow, local(lead, lead === tractor ? -1.16 : -1.46, 0, .5), local(cart, 2.03, 0, .45), .085, .09);
    }
    // Stage the cases when the service train is dispatched. A stand
    // waiting for the call keeps the empty parked trailers.
    const total = k>0 ? Math.min(t?.count || 0, bags.capacity) : 0;
    if(total)bags.locate(first);
    const parked = total ? Math.round(total * (1 - (t.bags ?? t.count) / t.count)) : 0;
    const loading = t?.phase === 'loading', unloading = t?.phase === 'unloading';
    if (!unloading) onArrival = parked;
    const initial = unloading ? Math.min(total,onArrival) : 0;
    const transfers = total - initial;
    // Run the same path backwards to load. Each visible case has its own
    // slot and leaves it only once. Keep a case on the intermediate rollers
    // until it reaches the transverse feed instead of swapping carts in air.
    const slot=i=>(i%4-1.5)*.622;
    const trainStep=Math.hypot(first.x-second.x,first.z-second.z);
    const along=i=>slot(i)-(i<8?0:trainStep);
    // Time is measured in intervals between cases. The near lift has to
    // stow before the following handle reaches the throat of the belt.
    // Keep the carousel and the ramp moving at comparable speeds.
    // Allow an extra half-interval for the taller, longer A350 incline.
    const wide=aircraft==='a350', slideTime=.56, runSpeed=wide?2:1.52;
    const lateral=wide?slideTime:0, beltTime=(wide?5.5:5)+lateral;
    const finish=i=>beltTime+Math.abs(along(i))/runSpeed+slideTime;
    const active=loading || unloading;
    const fraction=loading ? 1-t.progress : t?.progress;
    const cursor=active ? (fraction||0)*(transfers-1+finish(total-1)) : 0;
    const lane=-.375, stack=.354;
    for(let i=0;i<(active?total:parked);i++){
      const cart=i<8 ? first : second;
      const y=.731+(i%8<4?0:bags.stackHeight(i-4));
      const time=cursor-(i-initial);
      if(!active || i<initial || time>=finish(i)) {
        bags.place(i,local(cart,slot(i),stack,y),Math.PI/2-cart.h*rad);
      } else if(time>=beltTime){
        const dist=along(i), run=Math.min(Math.abs(dist),(time-beltTime)*runSpeed);
        const u=1+(time-finish(i))/slideTime;
        const slide=ease((u-.14)/.86), side=lane+slide*(stack-lane);
        const height=.834+Math.max(0,y-.834)*ease(u/.26)
          +Math.min(0,y-.834)*ease((u-.64)/.36)+.06*4*slide*(1-slide);
        const centre=local(first,Math.sign(dist)*run,side,height);
        bags.place(i,centre,Math.PI/2-first.h*rad);
        if(u>0){
          // Withdraw the lifting tray horizontally before lowering it.
          // Otherwise its underside cuts into the case below the stack.
          const reach=slide*(1-ease((slide-.43)/.27));
          const lift=(height-.834)*(1-ease((slide-.69)/.18));
          const pad=local(first,Math.sign(dist)*run,lane+reach*(stack-lane),.819+lift);
          box(steel,pad,.48,.026,.43,first.h);
          beam(yellow,local(first,slot(i)-(i<8?0:trainStep),lane,.758),raised(pad,-.018),.081,.042);
        }
      }
    }
    const aft = aircraft==='a350' || aircraft==='a320neo' || aircraft==='b737';
    const retract = t?.phase==='disconnect' ? 1-(t.progress||0)*15.25/1.85 : 1;
    const unfold = ease(Math.min((k - .78) / .22,retract));
    if (aircraft==='a350' && k>.4) aftBay(nose,hold,unfold);
    else if(aft && k>.75 && t?.phase!=='disconnect'){
      // Follow the lower sill into the narrow-body hold.
      for(let i=0;i<5;i++)
        box(steel,local(nose,hold[0],hold[1]-.13-i*.118,hold[2]+.075),.087,.06,.905,nose.h);
      for(const s of [-1,1]){
        const edge=local(nose,hold[0]+.477*s,hold[1]-.354,hold[2]+.092);
        box(bright,edge,.573,.109,.047,nose.h);
        box(yellow,raised(edge,.061),.548,.015,.046,nose.h);
      }
    }
    const a = local(first,0,-.772-.59*unfold,.748);
    const b = lerp(a, local(nose, ...hold), unfold);
    beltDeck(first,a,b,unfold);
    if (!unfold) return;
    // The level feed passes through the open side of the first cart.
    // Its rollers and the main belt pivot together at the inboard edge.
    const feed = local(first,0,lane,.748);
    const throat = local(first,0,-.756,.748);
    // Rollers bridge the couplers only after both frames have straightened.
    const gap=trainStep-2.78;
    if(unfold>.01){
      const start=local(first,-1.39,lane,.764), tip=local(first,-1.39-gap*unfold,lane,.764);
      beam(dark,start,tip,.689,.081);
      for(let i=0;i<6;i++){
        const q={...lerp(start,tip,(i+.5)/6),h:first.h};
        const diameter=.095*unfold, y=.069-diameter*.5;
        tubes.beam(bright,local(q,0,-.327,y),local(q,0,.327,y),diameter,diameter);
      }
      for(const x of [-.35,.35])box(yellow,local(first,-1.39-gap*unfold/2,lane+x,.793),.038,.048,gap*unfold,nose.h);
    }
    const span = a.distanceTo(b);
    // Lights ride the folding side rails, just outside the case path.
    if(unfold>.36)for(const t of [.075,.77]){
      // The widebody has its own illuminated hold header. Use the same
      // second lamp slot for it, keeping both tanker lamps available.
      if(aircraft==='a350' && t>.5){
        lamps.add(local(nose,hold[0]+.835,hold[1]-.218,hold[2]+1.31),nose.h+90,2.68,.5);
        continue;
      }
      const holder={...lerp(a,b,t),h:nose.h};
      const tip=local(holder,.57,0,.91*unfold);
      beam(steel,local(holder,.54,0,.067),tip,.05,.044);
      box(dark,tip,.362,.106,.144,nose.h+90);
      lamps.add(raised(tip,-.077),nose.h+90,t<.5?2.95:2.31,.306);
    }
    beam(dark,throat,a,1,.133);
    beam(dark, a, b, 1, .17);
    for(const roller of [a,b]) {
      const shaft = {...roller,h:first.h};
      tubes.beam(steel,local(shaft,-.561,0,0),local(shaft,.561,0,0),.187,.187);
    }
    for (const side of [-.52, .52]) {
      const edge = q => local({ ...q, h: nose.h }, side, 0, .06);
      beam(steel, edge(a), edge(b), .07, .19);
      beam(steel,edge(throat),edge(a),.074,.166);
      beam(yellow,raised(edge(a),.105),raised(edge(b),.105),.048,.033);
      box(yellow,edge(a),.221,.22,.097,nose.h);
      box(0xba3021,raised(edge(a),.145),.11,.086,.095,nose.h);
    }
    for(let i=1;i<=5;i++){
      const q={...lerp(throat,a,i/6),h:first.h};
      const diameter=.084*unfold;
      const axis=d=>local(q,d,0,.085-diameter*.5);
      tubes.beam(bright,axis(-.462),axis(.462),diameter,diameter);
    }
    const pivot = raised(lerp(a, b, .67), -.14);
    const mount = local(first,0,-.62,.439);
    beam(steel,mount,raised(a,-.22),.24,.119);
    beam(steel, raised(a, -.22), pivot, .09, .09);
    beam(steel, raised(a, -.22), a, .12, .12);
    // Belt cleats move with the cases. Wrap at the axles, not in the
    // middle of the visible deck. Keep the cleats tangent to the incline.
    const level=feed.distanceTo(a);
    // Park between the projecting side rail and the rear liner before
    // translating. Include the handle and caster envelope at both ends.
    const runLength=level+span+(wide ? .379 : aft ? .33 : 0);
    // The powered rollers take a case clear of the moving transfer tray
    // before the next one turns across it. Match the incline's speed at
    // the hinge and carry that same speed through to the last roller.
    const feedTime=level/1.84, beltSpeed=(runLength-level)/(beltTime-lateral-feedTime);
    const pitch=.27;
    const offset=active ? (beltSpeed*cursor)%pitch : 0;
    for(let d=pitch-offset;d<span && d<7.29;d+=pitch){
      const from=Math.max(0,d-.027),to=Math.min(span,d+.027);
      beam(steel,raised(lerp(a,b,from/span),.09),raised(lerp(a,b,to/span),.09),.906,.031);
    }
    if(transfers && span>.1 && active) {
      // Follow the two contact patches under each case as it rocks over
      // the hinge. Both endpoints include the height of the metal treads.
      const end=level+span;
      const point=d=>{
        if (aft && d>end) return local({...b,h:nose.h},0,end-d,.107);
        const p=d<level ? lerp(feed,a,d/level) : lerp(a,b,(d-level)/span);
        p.y+=.086+.021*ease((d-level+.09)/.18);
        return p;
      };
      for (let i=0;i<transfers;i++) {
        const time=cursor-i;
        if(time<=0 || time>=beltTime)continue;
        const travel=beltTime-Math.max(lateral,time), u=Math.min(1,travel/feedTime);
        const d=beltSpeed*travel+(level-beltSpeed*feedTime)*u*(2-u);
        const lo=point(d-.29), hi=point(d+.29);
        const run=Math.hypot(hi.x-lo.x,hi.z-lo.z);
        const pitch=Math.atan2(hi.y-lo.y,run);
        const centre=lerp(lo,hi,.5);
        // At the convex upper hinge the case balances on the last roller.
        // The chord between its ends otherwise cuts through the belt.
        if (aft && Math.abs(d-end)<.29 && run>0) {
          const u=Math.hypot(lo.x-b.x,lo.z-b.z)/run;
          centre.y+=Math.max(0,b.y+.107-lo.y-u*(hi.y-lo.y));
        }
        // The A350's shallow recess ends at a bulkhead. Turn the motion
        // across the second bed only once the whole case clears the sill.
        const load=time<lateral ? local({...centre,h:nose.h},-.912*ease(1-time/lateral),0,0) : centre;
        bags.place(initial+i,load,Math.PI/2-first.h*rad,pitch);
      }
    }
  }

  function tanker(p, nose, fuel, k) {
    if(settled)p={...p,y:p.y-settled};
    const trim=tankerTrim(aircraft);
    for (const s of [-1, 1]) {
      box(white, local(p, 4.71, .94 * s, .84), .24, .18, .055, p.h);
      box(0xc63824, local(p, -4.42+trim, .95 * s, .87), .24, .19, .07, p.h);
      box(steel, local(p, -.62+trim/2, .44 * s, 2.96), .045, .06, 5.4-trim, p.h);
    }
    for (const d of [-2.4+trim, -.62+trim/2, 1.1]) box(steel, local(p, d, 0, 2.99), .69, .09, .69, p.h);
    if(k>.02)lamps.add(local(p,-4.622+trim,.806,1.963),p.h,1.998,.565);
    hose.draw(p,nose,fuel,k,aircraft==='a350',parts,tubes,shadow);
  }

  function drawbar(p, axis, {axle, towOffset = 0}, k, leadIn) {
    // The chassis carries the clevis. Reuse its full attitude and height
    // but keep translations in the stand's small coordinate frame.
    const mounted=(d,x,y)=>{
      if(!tractor)return local(p,d,x,y);
      const v=new THREE.Vector3(x,y,-d).applyQuaternion(tractor.quaternion);
      return v.set(p.x+v.x,tractor.position.y+v.y,p.z+v.z);
    };
    const attitude=tractor?.quaternion??p.h;
    for (const s of [-1, 1]) {
      box(white, mounted(3.03, 1.23 * s, .93), .27, .18, .08, attitude);
      box(0xb52616, mounted(-3.03, 1.23 * s, .91), .24, .15, .08, attitude);
    }
    const orange=0xe6471b, rubber=0x202529, zinc=0xc8d2d7;
    // The draw pin stays captive in the top plate as the eye unlocks.
    // Its lower end clears the eye before the hydraulic ram extends.
    const pin=(x,y,d=0)=>mounted(towPin+d,x,y);
    const lock=ease((k-.83)/.17), rise=.293*ease(k/.13)*(1-lock);
    tubes.beam(zinc,pin(0,.403+rise),pin(0,.873+rise),.094,.094);
    tubes.beam(orange,pin(0,.784+rise),pin(0,.865+rise),.188,.188);
    // The bail tips out towards the operator, away from the bumper.
    beam(orange,pin(0,.851+rise),pin(-.123,.979+rise,.118),.041,.054);
    beam(rubber,pin(-.123,.979+rise,.108),pin(-.123,.979+rise,.261),.067,.066);
    box(zinc,pin(-.123,.979+rise,.268),.071,.072,.023,attitude);
    if (!k || !axis) return;
    for(const s of [-1,1])lamps.add(mounted(3.081,1.226*s,.936),p.h,1.56,.205);
    // The ram joins the eye's neck, clear of the pin bore. The opposite
    // end follows the steering axle even on the tightest bend.
    const a=pin(0,.6,.145);
    // The eye turns about the nose contact. On a slope its height still
    // belongs to that axle, not the pavement 40 cm ahead of it.
    const nose={...axis,y:ground(axis,0).y};
    const eye=local(nose,towOffset,0,axle);
    const lateral=socket?.(nose,eye);
    if(lateral)nose.y=ground(nose,0).y;
    const length=ease((k-.13)/.7);
    if(length<.41)noseShadow(nose,{axle,towOffset},leadIn);
    if(length<.035)return;
    const b=lerp(a,eye,length), h=axis.h;
    const at=(t,x=0,y=0)=>local({...lerp(a,b,t),h},0,x,y);
    const rod=(c,t,u,d)=>tubes.beam(c,at(t),at(u),d,d);
    // Pitch hinge through the captive eye's neck. The cheeks pivot with
    // the shaft while the transverse bolt stays square to the clevis.
    tubes.beam(zinc,pin(-.136,.6,.145),pin(.136,.6,.145),.082,.082,0);
    for(const s of [-1,1])
      beam(steel,pin(s*.098,.6,.145),at(.104,s*.071),.048,.111);
    // The telescoping ram seats before the lock goes down. Keep the
    // throat narrow enough to reach the axle between the two 737 tyres.
    tubes.beam(yellow,at(.71),b,.105,.105,0);
    rod(zinc,.09,.82,.132);
    rod(orange,.096,.624,.193);
    rod(dark,.055,.17,.207);
    rod(steel,0,.073,.168);
    for(const i of [.173,.284,.551])rod(white,i,i+.046,.199);
    for(const i of [.498,.603])rod(rubber,i,i+.025,.212);
    rod(steel,.622,.68,.188);
    // Put the shear joint on the exposed shoulder of the shaft. Only the
    // slim fork and its cross-pin go between the two aircraft tyres.
    const shoulder=(x,y=0)=>at(.729,x,y);
    const size=a.distanceTo(b),head=Math.min(.18,size*.18);
    const half=size>0?head/(2*size):0;
    beam(0x485967,at(.729-half),at(.729+half),.187,.157,0);
    for(const s of [-1,1]){
      const hub=x=>shoulder(x*s);
      tubes.beam(zinc,hub(.088),hub(.112),.147,.147);
      tubes.beam(orange,hub(.111),hub(.138),.102,.102);
      tubes.beam(dark,hub(.136),hub(.151),.056,.056);
    }
    const latch=.131+.089*(1-lock);
    beam(orange,shoulder(0,.065),shoulder(0,latch),.063,.052);
    beam(yellow,shoulder(0,latch),at(.626,0,latch),.043,.042);
    box(rubber,at(.627,0,latch),.056,.051,head*.54,h);
    // Both arms run from the exposed shear joint to bearing bosses
    // concentric with the actual truck pin, inside the tyre sidewalls.
    const fork=towOffset ? .116 : axle>.34 ? .083 : .049;
    const jaw=x=>lateral ? b.clone().addScaledVector(lateral,x) : at(1,x);
    for(const s of [-1,1]){
      beam(steel,shoulder(s*Math.min(.084,fork)),jaw(s*fork),.048,.089);
      tubes.beam(orange,jaw(s*(fork-.024)),jaw(s*(fork+.024)),.137,.137,0);
    }
    tubes.beam(bright,jaw(-fork-.035),jaw(fork+.035),.09,.09,0);
    if(length<.41)return;
    // As the pin seats, the trailing links fold towards the tractor.
    // Carry the axle under the shaft, with room for a raised stop bar.
    // Sample both treads: a level cross axle buries the uphill tyre.
    const span=.435-.084*lock, bogie=at(span), centre=at(.51);
    const track=(.226+.339)/2;
    const l=at(span,-track),r=at(span,track),deck=pavement-settled;
    const aL=ground(l,0).y,aR=ground(r,0).y;
    const left=aL+tugSurface(l,leadIn),right=aR+tugSurface(r,leadIn);
    const surface=(left+right)/2,camber=(right-left)/(2*track),slope=(aR-aL)/(2*track);
    // Fold clear of the stop bar before moving. A locked carrier must
    // not rise or twist as the painted strip passes underneath it.
    const stripe=Math.max(0,tugSurface({x:0,z:0},leadIn)-deck);
    const cross=THREE.MathUtils.lerp(camber,slope,lock),scale=1/Math.hypot(1,cross);
    const down=surface+.153*Math.hypot(1,camber);
    const carried=Math.max(bogie.y-.24+stripe,deck+(aL+aR)/2+.285*Math.hypot(1,slope));
    const up=Math.min(bogie.y-.15,carried); // leave room for axle and ram
    const wheelAxis={...bogie,h,y:THREE.MathUtils.lerp(down,up,lock)};
    const axleAt=x=>local(wheelAxis,0,x*scale,x*scale*cross);
    centre.y=ground(centre,tugSurface(centre,leadIn)).y;
    // On crossfall the tilted pin also moves sideways. Resolve that
    // component before taking the longitudinal slope of the footprint.
    const dx=centre.x-bogie.x,dz=centre.z-bogie.z, sin=Math.sin(h*rad),cos=Math.cos(h*rad);
    const grade={right:camber,aft:(centre.y-surface-camber*(dx*cos+dz*sin))/Math.max(.01,dz*cos-dx*sin)};
    tubes.beam(steel,axleAt(-.317),axleAt(.317),.073,.073);
    for(const s of [-1,1]){
      const hub=x=>axleAt(x*s);
      beam(orange,at(.546,.091*s),hub(.2),.065,.067);
      beam(steel,at(.309,.096*s),hub(.2),.047,.052);
      tubes.beam(rubber,hub(.226),hub(.339),.304,.304);
      tubes.beam(zinc,hub(.337),hub(.359),.181,.181);
      tubes.beam(dark,hub(.353),hub(.365),.134,.134);
      tubes.beam(orange,hub(.362),hub(.378),.084,.084);
      tubes.beam(zinc,hub(.376),hub(.389),.044,.044);
      const pad=hub(track);
      pad.y=surface+s*track*scale*camber;
      shadow(pad,h,.175+.098*lock,.235+.083*lock,.83-.65*lock,grade);
    }
    noseShadow(nose,{axle,towOffset},leadIn);
    const pump=at(.536,0,-.087), axleEnd=axleAt(0);
    tubes.beam(dark,pump,lerp(pump,axleEnd,.56),.095,.095);
    tubes.beam(zinc,lerp(pump,axleEnd,.55),axleEnd,.058,.058);
    shadow(centre,h,.34,size*.72,.33,grade);
  }

  return {
    lamps:{...lamps,bindTug(o){tractor=o;},sink},
    begin() {
      settled=sink();
      lamps.begin(); hose.begin(); bags.begin(); parts.reset(); tubes.reset(); shade.begin(); crew.begin(); collar?.begin();
    },
    finish() { lamps.finish(); bags.finish(); parts.finish(); tubes.finish(); shade.finish(); },
    dispose() { lamps.dispose(); hose.dispose(); bags.dispose(); parts.dispose(); tubes.dispose(); shade.dispose(); crew.dispose(); collar?.dispose(); },
    aircraftContact, marshal:crew.draw, stairs, bridge, train, tanker, drawbar,
  };
}
