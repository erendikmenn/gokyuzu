import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAG_INTERVAL } from './gate-load.js';
import { markVertices } from './baggage-drive.js';
import { rampGeometry } from './ramp-fleet.js';
import { ease } from './ramp-traffic.js';

// First dolly, aft of the folding castors. Work in metres from the
// footplate, facing the controls (+X). The lane runs along Z, beyond
// the console. The entire station rides with the dolly, even in the yard.
const base=new T.Vector3(-1.445,.36,1.38);
const lever=new T.Vector3(.421,1.123,.193);
const iron=0x364655, grip=0x172430, zinc=0xb8c6c9, safety=0xffb51c;
const navy=0x20344d, fabric=0x324b66, vest=0xd7f12f, tape=0xeff4e8;
const glove=0xc7d8d3, orange=0xf96716, skin=0xb57551;
const half=Math.PI/2, sides=[-1,1];

function station({box,shape,disc}){
  // Chassis brackets pass over the wheel arch. A gated handrail and
  // toe boards separate both boots from the castors and the drawbar.
  box(iron,.079,-.046,0,.89,.072,.858);
  box(grip,.057,-.005,0,.743,.01,.763);
  for(const s of sides){
    box(iron,.574,.26,s*.138-.182,.142,.032,.091);
    box(iron,.53,.104,s*.138-.182,.066,.287,.09);
    box(safety,.079,.037,s*.41,.886,.094,.035);
    for(const x of [-.34,.48])box(iron,x,.529,s*.41,.041,1.058,.041);
    box(safety,.07,1.061,s*.41,.865,.044,.044);
    box(zinc,.07,.54,s*.41,.813,.029,.03);
    box(grip,-.34,.98,s*.41,.057,.078,.052);
  }
  for(const y of [.54,1.061])box(safety,-.34,y,0,.039,.04,.822);
  box(iron,.459,.47,0,.094,.942,.169);
  box(zinc,.459,.291,0,.1,.09,.182);
  box(iron,.429,1.004,0,.224,.125,.646);
  box(safety,.429,.96,0,.229,.029,.653);
  box(grip,.429,1.074,0,.22,.015,.634);
  // Hold-to-run handle on the right. The left hand stays on a fixed
  // bail, with the mushroom stop accessible between the two hands.
  for(const z of [-.295,-.104])box(zinc,.408,1.16,z,.032,.16,.033);
  shape(disc,grip,.408,1.239,-.199,.048,.224,.048,half);
  shape(disc,safety,.419,1.102,-.014,.103,.041,.103);
  shape(disc,0xd4251d,.419,1.143,-.014,.077,.041,.077);
  for(const s of sides)box(s<0?0x53d8aa:0xffae24,.486,1.087,.02+s*.047,.033,.014,.059);
  box(iron,lever.x,1.101,lever.z,.098,.041,.084);
  box(grip,lever.x,lever.y,lever.z,.082,.009,.046);
}

function stance({box,shape,round,ball}){
  // A staggered, weight-bearing stance. Nothing below the belt is part
  // of the animated range. Both sole planes coincide with the tread.
  for(const s of sides){
    const x=-s*.071,z=s*.157;
    box(0x121923,x+.041,.022,z,.287,.044,.135);
    box(grip,x,.097,z,.164,.14,.14);
    shape(ball,0x35404a,x+.096,.073,z,.209,.101,.149);
    box(safety,x-.083,.082,z,.009,.017,.087);
    shape(round,navy,x*.5+.022,.322,z,.171,.422,.142,0,0,(x-.044)*2.4);
    shape(round,tape,x*.68+.014,.252,z,.178,.059,.149,0,0,(x-.044)*2.4);
    shape(ball,fabric,.044,.516,z,.202,.18,.168);
    shape(round,navy,.022,.723,z-.035*s,.205,.414,.175,-.15*s,0,.106);
    box(fabric,.026,.732,s*.212,.155,.172,.045,0,0,.106);
    box(iron,.022,.794,s*.237,.162,.043,.012);
  }
  shape(ball,navy,0,.908,0,.265,.242,.385);
  shape(round,grip,0,.963,0,.277,.068,.423);
  box(iron,-.043,.957,.199,.111,.154,.066);
}

function jacket({box,shape,round,ball,plate}){
  shape(round,vest,0,1.192,0,.276,.443,.407);
  shape(ball,vest,0,1.399,0,.273,.157,.436);
  for(const y of [1.05,1.153])shape(round,tape,0,y,0,.281,.047,.414);
  shape(round,navy,0,1.457,0,.168,.061,.232,0,0,-.137);
  for(const s of sides){
    for(const face of sides){
      shape(plate,tape,face*.114,1.292,s*.092,.048,.236,1,0,face*(half-s*.274));
      shape(plate,tape,face*.08,1.438,s*.092,.09,.047,1,-half,face*.705);
    }
    shape(plate,tape,0,1.467,s*.092,.092,.047,1,-half);
  }
  box(grip,.136,1.21,0,.012,.464,.014);
  box(navy,.12,1.294,.091,.048,.121,.079);
  box(grip,.132,1.402,.104,.011,.11,.012);
  shape(plate,zinc,.145,1.316,.091,.061,.031,1,0,half);
  shape(plate,orange,.145,1.273,.091,.038,.014,1,0,half);
}

function headset({box,shape,round,ball,face,dome,band,brim}){
  shape(round,0xa4684b,0,-.008,0,.119,.163,.109);
  shape(face,skin,.023,.137,0,.221,.25,.186);
  shape(face,skin,.055,.085,0,.157,.149,.159);
  box(skin,.131,.127,0,.036,.052,.032,0,0,.27);
  box(0x733f34,.134,.076,0,.006,.01,.048);
  for(const s of sides){
    box(0x1c303d,.116,.155,.041*s,.032,.047,.086,0,-s*.33);
    box(grip,.062,.158,.081*s,.107,.017,.015);
    shape(ball,grip,.007,.131,s*.103,.107,.137,.066);
    shape(ball,orange,.007,.131,s*.124,.087,.112,.055);
    box(iron,.007,.196,s*.118,.038,.104,.019,-.16*s);
  }
  box(grip,.069,.092,.101,.158,.013,.014,0,.42,-.3);
  box(grip,.144,.071,.051,.028,.021,.058);
  // Open lower edge of the crown meets the reflective band exactly.
  shape(dome,safety,.019,.25,0,.275,.142,.254);
  shape(band,tape,.019,.239,0,.275,.022,.254);
  shape(band,safety,.019,.214,0,.275,.028,.254);
  shape(brim,safety,.046,.204,0,.35,.019,.277,0,0,-.064);
  box(safety,.02,.317,0,.136,.021,.049);
}

// Local -Y points along a limb. The grip and glove are a single rigid
// part so the fingers can't drift off the lever when it reverses.
function limbs(tools,joint,s){
  const {box,shape,round,ball}=tools;
  const upper=joint(()=>{
    shape(ball,navy,0,0,0,.167,.162,.144);
    shape(round,navy,0,-.156,0,.148,.314,.131);
    shape(round,vest,0,-.132,0,.154,.077,.137);
    shape(ball,navy,0,-.309,0,.137,.144,.128);
  });
  const lower=joint(()=>{
    shape(round,fabric,0,-.127,0,.119,.255,.109);
    shape(round,tape,0,-.171,0,.125,.048,.116);
    shape(tools.disc,grip,0,-.243,0,.104,.046,.098);
  });
  const hand=joint(()=>{
    const radius=s>0?.029:.024;
    if(s>0){
      shape(round,zinc,0,-.107,0,.027,.214,.027);
      shape(tools.disc,grip,0,-.018,0,.058,.128,.058);
    }
    // Curve the glove around the actual handle rather than burying a
    // solid palm in it. The two grips run on perpendicular axes.
    const wrap=new T.LatheGeometry([[radius,-.046],[.056,-.034],[.05,-.023],[.061,-.012],
      [.055,-.002],[.064,.011],[.056,.021],[.06,.033],[radius,.046]].map(p=>new T.Vector2(...p)),8);
    shape(wrap,glove,0,0,0,1,1,1,s>0?0:half);
    wrap.dispose();
    box(grip,-.069,0,0,.053,.079,.08);
    if(s>0)shape(ball,glove,-.016,.002,-.05,.078,.046,.032);
    else shape(ball,glove,-.023,.05,.021,.079,.031,.046);
  });
  const shoulder=new T.Vector3(), elbow=new T.Vector3(), palm=new T.Vector3(),wrist=new T.Vector3();
  const delta=new T.Vector3(), dir=new T.Vector3(), down=new T.Vector3(0,-1,0);
  const zAxis=new T.Vector3(0,0,1),q=new T.Quaternion();
  return (offset,body,throwAngle)=>{
    shoulder.set(0,1.399,s*.21).applyQuaternion(body).add(offset);
    q.setFromAxisAngle(zAxis,s>0?-throwAngle:0);
    if(s>0)palm.set(0,.214,0).applyQuaternion(q).add(lever);
    else palm.set(.408,1.239,-.199);
    hand(palm,q);
    wrist.set(-.086,0,0).applyQuaternion(q).add(palm);
    // Two fixed lengths. Bend down and out, clear of both the vest and
    // the guardrail. Only the shoulder inherits the torso's twist.
    delta.subVectors(wrist,shoulder);
    const a=.309,b=.266,d=delta.lengthSq(),k=(d+a*a-b*b)/(2*d);
    elbow.set(-.35,-1,.34*s).projectOnPlane(delta).setLength(Math.sqrt(Math.max(0,a*a-d*k*k)))
      .addScaledVector(delta,k).add(shoulder);
    upper(shoulder,q.setFromUnitVectors(down,dir.subVectors(elbow,shoulder).normalize()));
    lower(elbow,q.setFromUnitVectors(down,dir.subVectors(wrist,elbow).normalize()));
  };
}

export function baggageOperator(mesh){
  const tools=rampGeometry();
  // No UVs on the apron paint. Weld duplicate poles and cap centres
  // once per primitive, before the repeated arms, legs and ear cups.
  function compact(g){
    g.deleteAttribute('uv');
    const indexed=mergeVertices(g);
    g.dispose();
    return indexed;
  }
  tools.ball=compact(new T.SphereGeometry(.5,6,4));
  tools.face=compact(new T.SphereGeometry(.5,8,4));
  tools.dome=compact(new T.SphereGeometry(.5,12,3,0,Math.PI*2,0,half));
  tools.band=compact(new T.CylinderGeometry(.5,.5,1,12,1,true));
  tools.brim=compact(new T.CylinderGeometry(.5,.5,1,12));
  tools.round=new T.CylinderGeometry(.5,.5,1,8,1,true);
  tools.disc=compact(new T.CylinderGeometry(.5,.5,1,8));
  tools.plate=new T.PlaneGeometry();
  station(tools);
  stance(tools);
  const fixed=tools.count(),offset=mesh.geometry.attributes.position.count;
  const v=new T.Vector3();
  function joint(build){
    const first=tools.count();
    build();
    const stop=tools.count();
    return (at,q)=>{
      for(let i=first;i<stop;i++){
        v.fromBufferAttribute(bind.position,i).applyQuaternion(q).add(at).add(base);
        position.setXYZ(offset+i,v.x,v.y,v.z);
        v.fromBufferAttribute(bind.normal,i).applyQuaternion(q);
        normal.setXYZ(offset+i,v.x,v.y,v.z);
      }
    };
  }
  const trunk=joint(()=>jacket(tools)),head=joint(()=>headset(tools));
  const arms=sides.map(s=>limbs(tools,joint,s));
  const kit=tools.finish(),bind=kit.attributes;
  for(const g of [tools.plate,tools.round,tools.disc,tools.ball,tools.face,tools.dome,tools.band,tools.brim])g.dispose();
  // Append once to the private close body. Same painted draw, LOD,
  // work lamps, shadow pass and disposal as the unoccupied cart.
  const body=mesh.geometry;
  mesh.geometry=mergeGeometries([body,kit]);
  mesh.geometry.userData=body.userData;
  body.dispose();kit.dispose();
  const {position,normal}=mesh.geometry.attributes;
  for(let i=0;i<fixed;i++){
    v.fromBufferAttribute(bind.position,i).add(base);
    position.setXYZ(offset+i,v.x,v.y,v.z);
  }
  for(const attr of [position,normal])attr.setUsage(T.DynamicDrawUsage);
  const pelvis=new T.Vector3(0,.94,0),shift=new T.Vector3(),neck=new T.Vector3();
  const bodyTurn=new T.Quaternion(),gaze=new T.Quaternion(),rot=new T.Euler(0,0,0,'YZX');
  let lastAngle,lastLook;
  function pose(run,loading,unfold){
    const clock=run?run.clock-run.first*BAG_INTERVAL:0;
    const left=run?Math.min(clock,run.duration*run.rate-clock)-run.rewind:0;
    const active=run?ease(left/.82)*(1-ease(run.rewind/.72)):0;
    const angle=active*(loading?1:-1)*(.4+.16*Math.sin(clock*half/BAG_INTERVAL));
    const look=.94-.54*unfold+active*(.96*Math.sin(.96*clock)-.11);
    if(angle===lastAngle && look===lastLook)return;
    lastAngle=angle;lastLook=look;
    bodyTurn.setFromEuler(rot.set(0,.21*look,-.067-.083*angle));
    shift.copy(pelvis).sub(v.copy(pelvis).applyQuaternion(bodyTurn));
    trunk(shift,bodyTurn);
    neck.set(0,1.508,0).applyQuaternion(bodyTurn).add(shift);
    gaze.setFromEuler(rot.set(0,look,-.38+.18*look));
    head(neck,gaze);
    for(const arm of arms)arm(shift,bodyTurn,angle);
    for(const attr of [position,normal])markVertices(attr,offset+fixed,offset+bind.position.count);
  }
  pose(null,false,0);
  mesh.geometry.computeBoundingSphere();
  mesh.geometry.boundingSphere.radius+=.12;
  return pose;
}
