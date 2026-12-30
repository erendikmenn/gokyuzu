import { cartEye } from './baggage-hitch.js';
import * as T from 'three';
import { column, shelves, PITCH, RACK, LANE, DECK } from './baggage-transfer.js';
import { driveGear } from './baggage-drive.js';

// Stand equipment is built once, in metres (+x right, -z forward). Bake
// paint and steelwork into a single indexed body. Glazing shares the contact
// shadow's transparent draw. Wheels share an instance buffer per vehicle.
const body=0xe4e9e7, steel=0x87959c, bright=0xc3cfd1, rubber=0x1b1e24, tyre=0x25282c;
const seam=0x4a555c, stripe=0xc93122, amber=0xff920d, gold=0xf1af21;
const sides=[-1,1], pi=Math.PI, half=pi/2;
// At the inboard A320 stand the long tank sweeps through the intake
// during the reversing arc. Shorten only the straight chassis/tank run.
// Cab, wheels, tank heads, ladder and delivery cabinet keep their sizes.
export const tankerTrim = aircraft => aircraft === 'a320neo' ? 1.65 : 0;
export const towPin = 3.19;

export function rampGeometry(){
  const positions=[],normals=[],colors=[],indices=[];
  const v=new T.Vector3(),n=new T.Vector3(),rot=new T.Euler(),rgb=new T.Color();
  const block=new T.BoxGeometry(), drum=new T.CylinderGeometry(.5,.5,1,24);
  const pipe=new T.CylinderGeometry(.5,.5,1,12);
  let fillet,grid,originZ=0;
  function shape(g,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const {position:p,normal:a}=g.attributes, offset=positions.length/3;
    rot.set(rx,ry,rz);rgb.setHex(color);
    const q=new T.Quaternion().setFromEuler(rot);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).set(v.x*w,v.y*h,v.z*d).applyQuaternion(q);
      n.fromBufferAttribute(a,i).set(n.x/w,n.y/h,n.z/d).normalize().applyQuaternion(q);
      positions.push(x+v.x,y+v.y,z+originZ+v.z);
      normals.push(n.x,n.y,n.z);
      colors.push(rgb.r,rgb.g,rgb.b);
    }
    if(g.index)for(const i of g.index.array)indices.push(offset+i);
    else for(let i=0;i<p.count;i++)indices.push(offset+i);
    return offset;
  }
  function rounded(c,x,y,z,w,h,d,r){
    // Keep the 4 × 4 grid per face indexed. The two middle stations mark
    // the straight span and the outer pair describe the rounded corners.
    if(!fillet){
      fillet=new T.BoxGeometry(1,1,1,3,3,3);
      const {normal}=fillet.attributes;
      grid=fillet.attributes.position.clone();
      for(let i=0;i<grid.count;i++){
        v.fromBufferAttribute(grid,i);
        n.set(Math.round(2*v.x),Math.round(2*v.y),Math.round(2*v.z)).normalize();
        normal.setXYZ(i,n.x,n.y,n.z);
      }
    }
    const {position,normal}=fillet.attributes;
    const radius=Math.min(r,w*.5,h*.5,d*.5);
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(grid,i);
      n.fromBufferAttribute(normal,i);
      position.setXYZ(i,Math.sign(v.x)*(w*.5-radius)+n.x*radius,
        Math.sign(v.y)*(h*.5-radius)+n.y*radius,Math.sign(v.z)*(d*.5-radius)+n.z*radius);
    }
    shape(fillet,c,x,y,z,1,1,1);
  }
  function finish(){
    const g=new T.BufferGeometry();
    for(const [k,data] of [['position',positions],['color',colors],['normal',normals]])
      g.setAttribute(k,new T.Float32BufferAttribute(data,3));
    g.setIndex(indices);
    block.dispose();drum.dispose();pipe.dispose();fillet?.dispose();
    return g;
  }
  function tube(c,x,y,z,w,h,d,...angles){
    shape(w<.35?pipe:drum,c,x,y,z,w,h,d,...angles);
  }
  return {box:(...args)=>shape(block,...args),tube,shape,rounded,finish,
    count:()=>positions.length/3,setOriginZ(z){originZ=z;}};
}

function wheel(r,w) {
  const {shape,box,finish}=rampGeometry();
  // The detailed face is on -X. Turn the right hand instances around,
  // instead of duplicating the rim and studs against the suspension.
  function band(color,points){
    const g=new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x*r,y*w)),24);
    shape(g,color,0,0,0,1,1,1,0,0,half);
    g.dispose();
  }
  const cap=new T.CircleGeometry(1,24);
  const face=(c,x,radius)=>shape(cap,c,-x*w,0,0,r*radius,r*radius,1,0,-Math.sign(x)*half);
  face(0x343b41,-.476,.61);
  band(rubber,[[.61,-.476],[.954,-.475]]);
  band(tyre,[[.954,-.475],[1,-.403],[1,-.045]]);
  band(0x11161b,[[1,-.045],[.985,0],[1,.045]]);
  band(tyre,[[1,.045],[1,.403],[.954,.475]]);
  band(rubber,[[.954,.475],[.806,.534],[.622,.49]]);
  band(bright,[[.622,.49],[.559,.548],[.507,.453]]);
  band(steel,[[.507,.453],[.245,.453]]);
  band(seam,[[.245,.453],[.204,.578]]);
  band(bright,[[.204,.578],[.167,.597]]);
  face(0x778790,.597,.167);
  cap.dispose();
  // Recessed vents between the studs, and a turned centre dust cap.
  for(let i=0;i<8;i++){
    const t=i*pi/4, a=t+pi/8;
    box(0x262e36,-w*.455,r*.429*Math.cos(a),r*.429*Math.sin(a),w*.014,.096*r,.145*r,a);
    box(bright,-w*.502,r*.323*Math.cos(t),r*.323*Math.sin(t),w*.108,.081*r,.081*r,t);
  }
  return finish();
}

const pitch=-.834,rimRadius=.162,gripAngle=.45;

// Sweep four knuckles around the rim. The fingertips curl under its
// front face and the heel of the palm thickens towards the wrist.
function fingers(s){
  const points=[],indices=[];
  const knuckles=[.014,.79,.68,.95,.81,1,.79,.92,.014];
  const section=[[-2.45,.014],[-2.04,.029],[-1.32,.032],[-.56,.036],
    [.13,.041],[.84,.048],[1.43,.047],[2.05,.033],[2.42,.014]];
  const n=section.length;
  for(const [i,k] of knuckles.entries()){
    const angle=gripAngle+(i-4)*.071;
    for(const [j,[theta,size]] of section.entries()){
      const heel=j>=4 && j<=6 ? .016*(1-i/8) : 0;
      const r=.014+k*(size+heel-.014),radius=rimRadius+r*Math.cos(theta);
      points.push(s*radius*Math.cos(angle),radius*Math.sin(angle),r*Math.sin(theta));
      if(!i || !j)continue;
      const a=i*n+j,b=a-n,c=b-1,d=a-1;
      if(s>0)indices.push(c,d,a,c,a,b);
      else indices.push(c,a,d,c,b,a);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Keep wheel, fingers and thumbs rigidly together. Solve shoulder to
// wrist in cab space so the sleeves stay the same length at either lock.
// Only the tractor needs moving controls in the close towing view.
function controls({box,shape,count},hub,skin,uniform,tape){
  const upper=.258,lower=.233;
  const rim=new T.TorusGeometry(rimRadius,.016,6,20);
  shape(rim,rubber,hub.x,hub.y,hub.z,1,1,1,pitch);
  rim.dispose();
  const start=box(seam,0,0,0,.321,.035,.029);
  box(rubber,0,0,0,.105,.082,.058);
  const thumb=new T.SphereGeometry(.5,6,4);
  for(const s of sides){
    const hand=fingers(s);
    shape(hand,skin,0,0,0,1,1,1);
    hand.dispose();
    const a=gripAngle+.14;
    shape(thumb,skin,s*.139*Math.cos(a),.139*Math.sin(a),.021,.034,.033,.068,-.63,s*.39,s*a);
  }
  thumb.dispose();
  const wheelEnd=count();
  const sleeve=points=>new T.LatheGeometry(points.map(([y,r])=>new T.Vector2(r,y)),8);
  const jacket=sleeve([[-upper-.045,0],[-upper-.033,.033],[-upper,.048],
    [-.115,.054],[-.015,.062],[.026,.051],[.05,0]]);
  const forearm=sleeve([[-lower-.011,0],[-lower-.009,.027],[-lower+.004,.035],[-.038,.047],[.008,.043]]);
  const cuff=new T.CylinderGeometry(.5,.5,1,8,1,true);
  const arms=sides.map(s=>{
    const shoulder=hub.clone().add(new T.Vector3(s*.193,.058,.385));
    const a=gripAngle-.19;
    const hand=new T.Vector3(s*.193*Math.cos(a),.193*Math.sin(a),.05);
    const from=shape(jacket,uniform,0,0,0,1,1,1);
    const joint=shape(forearm,uniform,0,0,0,1,1,1);
    shape(cuff,tape,0,-lower+.032,0,.077,.022,.077);
    return {s,shoulder,hand,from,joint,end:count()};
  });
  jacket.dispose();forearm.dispose();cuff.dispose();
  const end=count();
  return geometry=>{
    const {position,normal}=geometry.attributes;
    const points=position.array.slice(3*start,3*end),normals=normal.array.slice(3*start,3*end);
    const v=new T.Vector3(),wrist=new T.Vector3(),axis=new T.Vector3(),elbow=new T.Vector3();
    const down=new T.Vector3(0,-1,0),dir=new T.Vector3(),q=new T.Quaternion();
    const wheel=new T.Quaternion(),angles=new T.Euler();
    function place(first,last,p,rotation){
      for(let i=first;i<last;i++){
        const j=3*(i-start);
        v.fromArray(points,j).applyQuaternion(rotation).add(p);
        position.setXYZ(i,v.x,v.y,v.z);
        v.fromArray(normals,j).applyQuaternion(rotation);
        normal.setXYZ(i,v.x,v.y,v.z);
      }
    }
    let previous;
    function steer(angle){
      if(angle===previous)return;
      wheel.setFromEuler(angles.set(pitch,0,angle));
      place(start,wheelEnd,hub,wheel);
      for(const {s,shoulder,hand,from,joint,end} of arms){
        wrist.copy(hand).applyQuaternion(wheel).add(hub);
        const reach=axis.subVectors(wrist,shoulder).length();
        axis.divideScalar(reach);
        const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
        elbow.set(.33*s,-1,0).projectOnPlane(axis).setLength(Math.sqrt(Math.max(0,upper*upper-along*along)));
        elbow.addScaledVector(axis,along).add(shoulder);
        place(from,joint,shoulder,q.setFromUnitVectors(down,dir.subVectors(elbow,shoulder).normalize()));
        place(joint,end,elbow,q.setFromUnitVectors(down,dir.subVectors(wrist,elbow).normalize()));
      }
      if(previous!==undefined)for(const attr of [position,normal]){
        attr.clearUpdateRanges();
        attr.addUpdateRange(3*start,3*(end-start));
        attr.needsUpdate=true;
      }
      previous=angle;
    }
    steer(0);
    return steer;
  };
}

function operator(tools,name,x,seat,back,wy,wz){
  const {box,shape}=tools;
  const [skin,uniform,ear]={
    tug:[0xbd805b,0x23334d,0xe15e16],
    fuel_truck:[0x975b39,0x2b4353,0xf2ad15],
    stairs_truck:[0xe0ac84,0x32384c,0xd74924],
    baggage_tractor:[0xc58962,0x204742,0xff9a21],
  }[name];
  const vest=0xe5f23b,tape=0xf3f5e2;
  const ball=new T.SphereGeometry(.5,8,5);
  const sleeve=new T.CylinderGeometry(.47,.5,1,8,1,true);
  // Seated shoulder height, eye and cap crown are measured from the
  // cushion, not from the (higher) window sill on a low-profile tractor.
  const hip=back-.18,shoulder=seat+.54,face=shoulder+.178,head=hip-.067;
  function arm(c,from,to,size){
    const [a,b,k]=from,dx=to[0]-a,dy=to[1]-b,dz=to[2]-k;
    const span=Math.hypot(dx,dy,dz);
    shape(sleeve,c,a+dx*.5,b+dy*.5,k+dz*.5,size,span+.022,size,
      Math.atan2(dz,dy),0,-Math.asin(dx/span));
  }
  shape(sleeve,vest,x,seat+.273,hip-.021,.38,.538,.253,-.094);
  shape(ball,vest,x,shoulder-.012,hip-.045,.411,.144,.236);
  for(const y of [.193,.287])shape(sleeve,tape,x,seat+y,hip-.023,.387,.041,.259,-.094);
  box(0x30363d,x,seat+.343,hip-.153,.046,.482,.019,-.094,0,.574);
  shape(sleeve,skin,x,shoulder+.071,head,.102,.143,.097);
  shape(ball,skin,x,face,head,.185,.231,.213);
  shape(ball,skin,x,face-.044,head-.032,.15,.137,.159);
  shape(ball,uniform,x,face+.079,head+.005,.205,.115,.224);
  box(uniform,x,face+.057,head-.123,.177,.015,.116,.068);
  box(0x374f5b,x,face+.012,head-.091,.164,.041,.03);
  box(skin,x,face-.012,head-.101,.034,.045,.031,-.28);
  box(0x71463c,x,face-.052,head-.109,.049,.008,.012);
  const band=new T.TorusGeometry(.114,.011,4,10,pi);
  shape(band,rubber,x,face+.006,head+.012,1,1.18,1);
  // The boom is fixed to the outboard ear cup.
  arm(rubber,[x-.12,face-.022,head],[x-.074,face-.064,head-.128],.014);
  box(rubber,x-.068,face-.064,head-.128,.037,.022,.024);
  for(const s of sides){
    box(tape,x+s*.092,seat+.418,hip-.141,.048,.246,.017,-.094);
    box(uniform,x+s*.095,seat+.018,hip-.108,.16,.128,.369);
    if(name!=='tug')box(uniform,x+s*.095,seat-.069,hip-.258,.131,.219,.122,.21);
    box(rubber,x+s*.078,face+.012,head-.033,.013,.018,.099);
    shape(ball,rubber,x+s*.098,face-.004,head+.012,.067,.148,.115);
    shape(ball,ear,x+s*.118,face-.004,head+.012,.057,.119,.092);
  }
  ball.dispose();sleeve.dispose();band.dispose();
  return controls(tools,new T.Vector3(x,wy,wz),skin,uniform,tape);
}

// The tractor carries the telescopic bar in a captive eye. Bore the two
// clevis plates and the eye on the same axis. Only the pin itself moves.
function clevis({shape,box}){
  function bore(profile,thickness){
    const hole=new T.Path();
    hole.absarc(0,0,.054,0,2*pi,false);
    profile.holes.push(hole);
    return new T.ExtrudeGeometry(profile,{depth:thickness,bevelEnabled:false,curveSegments:10});
  }
  const plate=bore(new T.Shape([[-.255,.212],[.255,.212],[.255,-.05],
    [.177,-.118],[-.177,-.118],[-.255,-.05]].map(([x,z])=>new T.Vector2(x,z))),.067);
  for(const y of [.45,.744])shape(plate,steel,0,y+.0335,-towPin,1,1,1,half);
  plate.dispose();
  const lug=new T.Shape();
  lug.absarc(0,0,.101,0,2*pi,true);
  const eye=bore(lug,.108);
  shape(eye,bright,0,.654,-towPin,1,1,1,half);
  eye.dispose();
  box(steel,0,.6,-towPin-.122,.142,.108,.104);
}

function model(name,[width,r,w,stations],panes,trim,meter,aircraft){
  const tools=rampGeometry();
  let driver,drive;
  const {box,tube,shape,rounded,finish}=tools;
  const tug=name==='tug',fuel=name==='fuel_truck',cart=name==='baggage_cart';
  // Keep the same wheelbase and draw pin. The short nose and low
  // radome of the 737 and A320 require the cab behind the front axle.
  const narrow=aircraft==='b737'||aircraft==='a320neo';
  const cabZ=narrow?.075:-1.045;
  const paint=tug?gold:body;
  const z0=tug?-3:fuel?-4.65:cart?-1.48:name==='stairs_truck'?-2.78:-1.43;
  const z1=tug?3:fuel?4.48-trim:cart?1.48:name==='stairs_truck'?3.07:1.4;
  const top=2*r+.14;
  const mid=(z0+z1)/2;
  const length=z1-z0;
  box(rubber,0,r+.055,mid,width-2*w-.22,r*.82,length-.18);
  for(const d of stations){
    tube(0x464d54,0,r,-d,r*.49,width-w,r*.49,0,0,half);
    for(const s of sides) {
      const x=s*(width-w)/2;
      box(0x393e43,x,top-.065,-d,w+.11,.08,r*2.45);
      const mount=s*(width*.5-w-.12);
      box(seam,mount,r*1.27,-d,.12,r*.42,r*1.84);
      for(const f of sides){
        box(rubber,x,r*1.34,-d+f*r*1.22,w+.06,.98*r,.055,-f*.10);
        box(steel,mount,r*1.59,-d+f*r*.73,.085,r*.9,.09,-f*.26);
        box(paint,x,top-.11,-d+f*r*1.071,w+.1,.066,.52*r,f*.49);
      }
    }
  }
  // Leave the folding landing and first tread of the stairs above the deck.
  if(tug){
    const front=cabZ-.73,rear=cabZ+.73;
    box(gold,0,top+.045,(z0+front)/2,width,.13,front-z0);
    box(gold,0,top+.045,(z1+rear)/2,width,.13,z1-rear);
    for(const s of sides)box(gold,s*1.263,top+.045,cabZ,.374,.13,1.46);
  }else rounded(paint,0,name==='stairs_truck'?.913:top+.045,mid,width,.13,length,.044);
  for(const side of sides){
    const z=side===-1?z0:z1;
    const y=cart?.44:tug?.7:top*.66;
    box(0x39434a,0,y,z,width*.97,r*.48,.14);
    for(const s of sides){
      box(rubber,width*.39*s,y,z+.078*side,width*.151,r*.406,.042);
      box(bright,width*.39*s,y,z+.10*side,width*.136,r*.333,.022);
      box(side===-1?0xf4edda:stripe,width*.377*s,y,z+.116*side,width*.093,r*.27,.018);
      box(amber,width*.438*s,y,z+.116*side,width*.026,r*.27,.018);
    }
  }
  function chevrons(z,y,size,count=10){
    box(gold,0,y,z,size,.24,.03);
    for(let i=0;i<count;i++){
      const s=i<count/2?-1:1;
      box(0x22252b,(i+.5-count/2)*size/count,y,z+Math.sign(z)*.018,size/count*.47,.255,.012,0,0,s*.46);
    }
  }
  function cab(z,level,breadth,h,d,cx=0){
    const at=fn=>(c,x,...args)=>fn(c,x+cx,...args);
    const box=at(tools.box),tube=at(tools.tube),rounded=at(tools.rounded);
    const x=breadth*.5,y=level+h*.5,front=z-d*.5,rear=z+d*.5;
    const low=level+.109,high=level+h-.04,seatX=x>.82?x*.49:0;
    const seatTop=level+h-1.028,back=z+Math.min(.375,d*.243);
    const floor=tug?1.058:fuel?1.832:cx?1.322:.884;
    const inset=.09*(high-low),pillar=.068;
    // Open seat well: the old solid plinth passed through the driver.
    for(const s of sides){
      box(paint,0,level,z+s*(d*.5-.014),breadth+.05,.23,.086);
      box(paint,s*(x-.021),level,z,.092,.23,d);
    }
    rounded(paint,0,level+h,z+.006,breadth+.106,.105,d+.114,.035);
    box(rubber,0,high,z,breadth,.042,d);
    box(seam,0,floor-.018,z,breadth-.056,.036,d-.02);
    // Windshield and backlight. Counter-clockwise from outside, lower edge first.
    const l=cx-x+.024,u=cx+x-.024;
    panes.push([[u,low,front],[l,low,front],[l,high,front+inset],[u,high,front+inset]],
               [[l,low,rear],[u,low,rear],[u,high,rear],[l,high,rear]]);
    box(rubber,0,y,front+inset*.5,.042,h,.047,.09);
    box(0x364147,0,level+.212,front+.17,breadth-.103,.19,.255,-.17);
    box(rubber,0,level+.315,front+.17,breadth-.096,.044,.279,-.17);
    for(const s of sides){
      const a=s<0?front:rear,b=s<0?rear:front;
      const X=cx+s*(x-.024);
      panes.push([[X,low,a],[X,low,b],[X,high,b+(s>0?inset:0)],[X,high,a+(s<0?inset:0)]]);
      box(paint,s*(x-.026),y+.029,front+inset*.5,pillar,h-.047,.086,.09);
      box(paint,s*(x-.026),y,rear-.02,pillar,h,.09);
      box(rubber,s*(x-.026),y,z+d*.235,.052,h,.045);
      box(paint,s*(x-.026),level+.132,z,.068,.053,d);
      box(seam,s*(x+.029),level+.009,z+.166*d,.026,.069,.203);
      box(bright,s*(x+.052),level+.014,z+.166*d,.032,.034,.161);
      box(rubber,s*x*.48,level+h*.314,front-.031,x*.73,.024,.021,0,0,s*.18);
      box(rubber,s*x*.37,level+h*.23,front-.037,x*.444,.018,.018,0,0,s*.63);
      if(!cx || s<0){
        box(rubber,s*(x+.086),y+.32*h,front+.03,.228,.035,.038);
        box(rubber,s*(x+.182),y+.19*h,front+.03,.128,.262,.093);
        box(bright,s*(x+.182),y+.19*h,front+.081,.109,.228,.017);
        box(seam,s*(x+.182),y+.14*h,front+.093,.116,.016,.011);
      }
      box(amber,s*x*.81,level+h,front-.059,.106,.049,.02);
      if(s>0 && !seatX)continue;
      const seat=s*seatX;
      box(0x202930,seat,(floor+seatTop)/2,back-.188,.414,seatTop-floor,.415);
      box(0x303f4b,seat,seatTop+.231,back,.431,.51,.124,.121);
      box(0x596975,seat,seatTop+.246,back-.065,.31,.421,.047,.121);
      box(steel,seat,seatTop+.525,back+.036,.17,.157,.025);
      box(0x29353e,seat,seatTop+.618,back+.04,.289,.155,.129,.121);
    }
    // Pitched steering column and a slim rim.
    const wz=back-.611,wy=seatTop+.462;
    const drop=wy-level-.192,reach=wz-front-.225;
    tube(seam,-seatX,wy-drop*.5,wz-reach*.5,.046,Math.hypot(drop,reach),.046,Math.atan2(reach,drop));
    driver=operator(tools,name,cx-seatX,seatTop,back,wy,wz);
    const beacon=z+(tug?.398:0);
    tube(rubber,-x*.54,level+h+.08,beacon,.17,.061,.17);
    tube(amber,-x*.54,level+h+.171,beacon,.132,.129,.132);
    tube(0xffce56,-x*.54,level+h+.234,beacon,.108,.022,.108);
  }
  if(tug){
    // Counterweight decks with recessed wheel arches and a tow-pin pocket.
    clevis(tools);
    for(const s of sides){
      const z=s*2.78;
      rounded(gold,0,.842,z,2.9,.79,.414,.07);
      chevrons(s*3.009,.996,2.26);
      box(rubber,0,.6,s*3.014,.63,.32,.126);
      if(s>0){
        for(const h of [.45,.744])box(steel,0,h,3.105,.51,.067,.22);
        tube(bright,0,.61,3.12,.077,.4,.077);
      }
      rounded(gold,1.16*s,.836,0,.568,.888,2.59,.05);
      box(0x373e41,1.453*s,.72,-.61,.04,.54,.67);
      for(const y of [.48,.697,.915])box(steel,1.48*s,y,-.61,.12,.052,.67);
      box(0xa86b15,s*1.45,.682,.644,.022,.405,1.122);
      for(let i=0;i<10;i++)box(rubber,s*1.461,.683,.148+i*.109,.023,.315,.059);
      for(const a of [-1.132,-.135,1.22])box(seam,s*1.45,.84,a,.018,.785,.016);
      box(bright,s*1.457,1.136,-.627,.032,.046,.232);
      box(seam,1.218*s,.933,s*3.014,.402,.245,.059);
      box(seam,-1.218*s,.933,s*3.014,.402,.245,.059);
      box(gold,s*1.334,1.383,1.714,.115,.182,2.33);
      for(const z of [.78,2.54])tube(steel,1.3*s,1.59,z,.05,.51,.05);
      tube(steel,1.3*s,1.845,1.66,.05,1.81,.05,half);
    }
    cab(cabZ,1.306,2.14,.954,1.46);
    const start=cabZ+.813, end=2.785, grille=narrow?10:14;
    const centre=(start+end)*.5;
    rounded(0xd79214,0,1.412,centre,2.42,.255,end-start,.075);
    for(let i=0;i<grille;i++)box(0x373d43,0,1.55,centre+(i-(grille-1)*.5)*.144,1.96,.054,.086);
    for(const x of [-.78,.78])box(bright,x,1.578,centre,.036,.043,grille*.144+.058);
  }else if(fuel){
    rounded(body,0,1.31,-3.574,2.43,1.04,2.17,.126);
    cab(-3.558,1.855,2.381,1.18,2.04);
    rounded(0x242e35,0,1.251,-4.66,1.74,.82,.115,.057);
    for(let i=-4;i<=4;i++)box(seam,i*.177,1.251,-4.722,.018,.674,.019);
    for(let i=0;i<6;i++)box(steel,0,.96+.116*i,-4.72,1.58,.032,.04);
    box(bright,0,1.597,-4.728,1.678,.04,.021);
    box(seam,0,1.29,-4.746,.25,.278,.025);
    box(bright,0,1.29,-4.765,.137,.137,.022,0,0,pi*.25);
    box(seam,0,1.769,-4.662,2.201,.018,.017);
    box(body,0,.756,-4.68,1.18,.124,.136);
    for(const s of sides){
      box(stripe,s*1.218,1.534,-3.56,.021,.19,1.96);
      for(const z of [-4.448,-3.076,-2.643])box(seam,s*1.22,1.529,z,.024,.501,.012);
      box(seam,s*1.221,1.284,-3.55,.019,.018,1.783);
      box(seam,s*1.223,1.477,-4.349,.031,.163,.035);
      box(amber,s*1.244,1.42,-4.482,.03,.078,.116);
      for(const y of [.56,.8,1.04])box(steel,s*1.126,y,-2.69,.246,.04,.39);
      box(seam,s*.933,1.048,-4.663,.341,.343,.035);
      for(const y of [.986,1.11])box(0xf8ecd3,s*.994,y,-4.694,.193,.079,.04);
      box(steel,s*.932,.875,-.252-trim/2,.466,.7,3.67-trim);
      for(const y of [.626,.937])box(bright,s*1.197,y,-.32-trim/2,.055,.145,3.56-trim);
      const panels=trim?2:4;
      for(let i=0;i<=panels;i++){
        const z=-1.88+i*(3.38-trim)/panels;
        box(seam,s*1.167,.83,z,.02,.623,.022);
        box(rubber,s*1.172,1.109,z-.119,.034,.051,.124);
      }
      for(const z of [-.62-trim*.32,2.62-trim*.68])box(steel,s*.72,1.373,z,.54,.267,.235);
      for(let j=0;j<5;j++)box(amber,1.254*s,1.23,-1.992+j*(5.88-trim)/4,.037,.074,.163);
    }
    const tank=0xe7e8e2, centre=1-trim/2;
    tube(tank,0,2.088,centre,2.404,5.994-trim,1.74,half);
    const dome=new T.SphereGeometry(1,24,10);
    for(const s of sides)shape(dome,tank,0,2.088,centre+s*(2.99-trim/2),1.198,.865,.39);
    dome.dispose();
    for(const z of [-1.752,-.62-trim*.32,2.62-trim*.68,3.77-trim])
      tube(steel,0,2.088,z,2.419,.084,1.758,half);
    for(const s of sides){
      box(stripe,s*1.191,2.06,centre,.046,.186,6.02-trim);
      box(stripe,s*1.137,1.825,centre,.042,.067,6.02-trim,0,0,-s*.39);
      for(const z of [centre-.84,centre+.84])box(steel,s*1.128,2.404,z,.187,.119,.047);
      box(tank,s*1.211,2.408,centre,.026,.374,2.01);
    }
    tools.setOriginZ(-trim);
    for(const s of sides){
      box(steel,s*1.166,2.385,3.17,.171,.069,.223);
      box(amber,s*1.255,2.385,3.17,.042,.44,.44,pi*.25);
      box(seam,s*1.28,2.385,3.17,.014,.37,.37,pi*.25);
      box(amber,s*1.289,2.385,3.17,.014,.343,.343,pi*.25);
      box(rubber,s*1.299,2.294,3.17,.012,.018,.169);
      box(rubber,s*1.299,2.375,3.17,.012,.096,.094,pi*.25);
      box(rubber,s*1.299,2.436,3.171,.012,.13,.038,-.25);
      for(const f of sides)box(rubber,s*1.299,2.394,3.17+f*.046,.012,.081,.028,f*.383);
      tube(0xa93523,s*1.141,1.373,2.046,.275,.73,.275);
      tube(steel,s*1.141,1.688,2.046,.29,.044,.29);
      box(rubber,s*1.132,1.774,2.089,.067,.093,.228);
      box(bright,s*1.281,1.47,2.046,.017,.18,.143);
      for(const y of [1.337,2.759])box(steel,s*.304,y,4.231,.043,.049,.327);
    }
    // Pump cabinet, metering dials and hose coupling on the wing side.
    box(seam,-1.172,1.441,3.525,.211,.438,1.132);
    box(steel,-1.283,1.435,3.235,.039,.357,.477);
    for(const z of [3.127,3.334]){
      tube(rubber,-1.311,1.486,z,.166,.031,.166,0,0,half);
      tube(body,-1.328,1.486,z,.137,.012,.137,0,0,half);
      box(seam,-1.337,1.5,z,.011,.089,.012,z>3.2?.77:-.54);
      tube(z>3.2?stripe:0x318153,-1.311,1.325,z,.06,.037,.06,0,0,half);
    }
    tube(bright,-1.292,1.308,3.65,.247,.084,.247,0,0,half);
    tube(rubber,-1.336,1.308,3.65,.176,.045,.176,0,0,half);
    box(amber,-1.301,1.566,3.72,.039,.049,.424);
    for(const x of [-.304,.304])tube(steel,x,2.124,4.39,.044,1.94,.044);
    for(let i=0;i<8;i++)tube(bright,0,1.323+.24*i,4.39,.043,.627,.043,0,0,half);
    box(stripe,-.729,1.935,4.296,.39,.39,.042,0,0,pi/4);
    // Rear delivery manifold, clear of the service ladder. The side
    // metering cabinet stays plumbed to this fixed horizontal spigot.
    rounded(seam,.806,1.487,4.376,.846,.819,.362,.063);
    box(rubber,.806,1.498,4.562,.741,.704,.036);
    box(steel,.806,1.72,4.59,.665,.207,.024);
    for(const s of sides){
      const x=.806+s*.217;
      tube(rubber,x,1.721,4.613,.18,.042,.18,half);
      tube(body,x,1.721,4.639,.142,.017,.142,half);
      box(rubber,x,1.74,4.651,.012,.098,.009,0,0,s*.58);
      tube(s<0?stripe:0x5cb26c,x,1.344,4.608,.09,.062,.09,half);
      box(gold,x,1.202,4.6,.158,.043,.028);
    }
    for(const [color,z,d,l] of [[bright,4.604,.363,.07],[rubber,4.659,.261,.06],
        [gold,4.692,.267,.042],[steel,4.723,.195,.052]])
      tube(color,.806,1.38,z,d,l,d,half);
    // Mechanical gauges below, delivered quantity across the top. Bake
    // the display into the cabinet so it needs no separate glass pass.
    box(0x182630,.806,1.88,4.562,.758,.114,.074);
    const cell=new T.PlaneGeometry(.046,.054);
    for(let i=0;i<12;i++)meter.push(shape(cell,0x37434a,.806+(i-5.5)*.059,1.868,4.602,1,1,1));
    cell.dispose();
    box(body,.806,1.963,4.539,.873,.055,.143);
  }else if(cart){
    // Half-width end gates retain all five tiers. The inboard half stays
    // open for through traffic, even with a full rack alongside it.
    const navy=0x284052, rubberEdge=0x29363f, caution=0xffbd38;
    // Two dollies share the stand's triangle allowance. Use the exposed
    // faces of the reflectors and fasteners, not boxes behind the paint
    // or full wheel-size cylinders through the ends of the sockets.
    const plate=new T.PlaneGeometry(), nut=new T.CircleGeometry(.5,6);
    const sleeve=new T.CylinderGeometry(.5,.5,1,8,1,true);
    const stud=new T.CylinderGeometry(.5,.5,1,6);
    // Square tubing captured at both ends by the deck and upper rail.
    // The sockets close the ends, so only sweep the four exposed faces.
    function post(x,z,low,high,w,d){
      const y=(low+high)*.5;
      for(const s of sides){
        shape(plate,steel,x+s*w*.5,y,z,d,high-low,1,0,s*half);
        shape(plate,steel,x,y,z+s*d*.5,w,high-low,1,0,s<0?pi:0);
      }
    }
    for(const s of sides){
      const z=s*1.405;
      const end=(c,x,y,d,w,h,tilt=0)=>shape(plate,c,x,y,s*d,w,h,1,0,s<0?pi:0,tilt);
      box(navy,.374,.856,z,.773,.298,.073);
      end(steel,.374,.986,1.442,.67,.018);
      // Tubular top rails, corner sockets and striped latch plates. The
      // aircraft-facing bay is kept clear of the moving belt and handles.
      for(const x of [.018,.738]){
        post(x,z,.685,2.038,.048,.048);
        box(rubberEdge,x,.895,z,.094,.252,.092);
        box(caution,x,1.025,z,.085,.046,.093);
        box(caution,x,2.042,z,.063,.047,.063);
        for(const y of [.824,.95])shape(nut,bright,x,y,z+s*.047,.028,.028,1,0,s<0?pi:0);
      }
      for(const y of [1.22,1.62,2.018])box(bright,.375,y,z,.762,.033,.033);
      for(const x of [.142,.609]){
        box(rubberEdge,x,.853,s*1.445,.226,.093,.026);
        end(amber,x,.853,1.459,.196,.059);
        end(bright,x,.874,1.46,.184,.009);
      }
      box(steel,0,.463,s*1.53,.189,.12,.277);
      box(navy,.374,.86,s*1.449,.245,.17,.022);
      end(caution,.374,.86,1.461,.235,.106);
      for(const x of [.304,.377,.45])end(rubber,x,.86,1.462,.035,.11,.5);
      for(const d of [-1.08,-.68,.68,1.08]){
        shape(plate,amber,s*.801,.645,d,.283,.047,1,0,s*half);
        shape(plate,bright,s*.802,.652,d,.118,.026,1,0,s*half);
      }
      box(navy,-.751,.819,s*1.041,.056,.254,.652);
      shape(plate,caution,-.78,.918,s*1.041,.631,.033,1,0,-half);
      box(steel,-.783,.87,s*1.045,.021,.048,.204);
      // Pinned, captive side gates fold short of the transfer station.
      for(const d of [.816,1.23]){
        shape(sleeve,rubberEdge,-.777,.716,s*d,.048,.138,.048,half);
        for(const t of sides)shape(nut,steel,-.777,.716,s*d+t*.069,.048,.048,1,0,t<0?pi:0);
      }
    }
    // The moving drawbar in ramp-equipment ends at (0,.45,-2.03).
    // Run each brace from the crossmember towards that single pivot.
    for(const s of sides){
      box(steel,s*.28,.45,-1.725,.071,.085,Math.hypot(.56,.53),0,s*Math.atan2(.56,.53));
      box(seam,s*.56,.45,-1.486,.104,.144,.112);
    }
    const eye=new T.TorusGeometry(.066,.026,4,10);
    shape(eye,bright,0,.45,-cartEye,1,1,1,half);
    eye.dispose();
    shape(sleeve,seam,0,.45,-cartEye,.077,.142,.077);
    shape(stud,gold,0,.528,-cartEye,.101,.024,.101);
    box(seam,0,.697,0,1.433,.014,2.718);
    // Folded V-section runners. Keep the full flat bearing face and
    // the slot for both lifting fingers, even on the bottom shelf.
    for(let i=0;i<6;i++)for(const s of sides){
      const z=-column(i)+s*.14;
      for(const y of shelves){
        shape(plate,steel,RACK+.028,y,z,.694,.031,1,-half);
        for(const t of sides)
          shape(plate,seam,RACK+.028,y-.013,z+t*.00775,.694,Math.hypot(.026,.0155),1,
            Math.atan2(.0155,t*.026));
      }
    }
    // Tie neighbouring tips together *between* the slots. The thin
    // separators sit in the 12 mm gap between two folded side grips.
    for(let i=-3;i<=3;i++){
      const edge=Math.abs(i)===3, z=i*PITCH, width=edge?.133:.19;
      if(!edge)post(.019,z,.704,shelves.at(-1),.028,.008);
      for(const y of shelves){
        const tip=z-(edge?Math.sign(i)*.029:0);
        shape(plate,navy,.019,y,tip,.032,width,1,-half);
        shape(plate,y===shelves.at(-1)?caution:steel,.035,y-.013,tip,width,.026,1,0,half);
      }
    }
    // Individual chain housings leave two through-slots in each bay.
    // The fork can descend below the rollers anywhere along its stroke.
    // Match the eight facets of the drive sleeves at rest. The housed
    // half of the fixed drum is hidden, the crown remains at DECK.
    const roller=new T.CylinderGeometry(.5,.5,1,4,1,true,0,pi);
    const cap=new T.CircleGeometry(.5,4,0,pi);
    for(let j=0;j<18;j++){
      const z=(j-8.5)*PITCH/3;
      for(const s of sides)shape(plate,rubber,LANE,.743,z+s*.052,.661,.078,1,0,s<0?pi:0);
      shape(plate,rubber,LANE+.3305,.743,z,.104,.078,1,0,half);
      shape(cap,seam,LANE+.3305,DECK-.052,z,.104,.104,1,0,half);
      shape(roller,bright,LANE-.071,DECK-.052,z,.104,.519,.104,0,0,half);
    }
    for(const s of sides){
      box(rubber,LANE,.755,s*1.354,.684,.104,.062);
      shape(roller,steel,LANE,DECK-.026,s*1.36,.052,.661,.052,0,0,half);
    }
    roller.dispose();cap.dispose();
    box(caution,-.716,.792,0,.033,.051,2.807);
    // The outer ladder frame anchors the runners. Its uprights sit on
    // bay boundaries so the coloured cases remain legible from the apron.
    box(navy,.7435,.75,0,.035,.128,2.733);
    for(let i=-2;i<=2;i++){
      post(.746,i*PITCH,.807,2.018,.03,.027);
      shape(plate,rubberEdge,.7615,1.4,i*PITCH,.018,1.21,1,0,half);
    }
    // A 15 mm square lip seats the runner ends. Its inner wall clears
    // the extended tips by 4.5 mm without masking the case below.
    for(const y of shelves.slice(1)){
      box(navy,.732,y-.0075,0,.015,.015,2.801);
      shape(plate,bright,.74,y-.0035,0,2.774,.006,1,0,half);
    }
    shape(sleeve,bright,.743,2.018,0,.037,2.81,.037,half);
    drive=driveGear(tools);
    for(const g of [plate,nut,sleeve,stud])g.dispose();
  }else if(name==='stairs_truck'){
    // Offset operator's cab clears the stringer at x=-.63, so the entry and
    // telescopic flight can move independently at all supported sill heights.
    rounded(body,-1.078,1.139,1.967,.739,.394,1.36,.067);
    cab(1.967,1.329,.688,1.072,1.292,-1.078);
    box(stripe,-1.446,1.156,1.961,.033,.085,1.23);
    for(const y of [.577,.82,1.042])box(steel,-1.251,y,1.716,.375,.045,.616);
    box(steel,-1.271,.804,1.462,.087,.511,.075);
    for(const s of sides){
      box(body,s*.926,.789,0,.352,.498,3.127);
      box(stripe,s*1.111,.864,0,.031,.123,3.127);
      for(const z of [-1.25,-.41,.43,1.27])box(seam,s*1.109,.793,z,.041,.422,.018);
      for(const z of [-.83,.01,.85])box(seam,s*1.11,.726,z,.04,.048,.174);
      for(const z of [-1.39,1.39]){
        tube(seam,.968*s,.715,z,.156,.642,.156);
        tube(gold,.968*s,.426,z,.173,.053,.173);
      }
      if(s>0){
        tube(rubber,s*1.02,1.004,2.336,.145,.085,.145);
        tube(amber,s*1.02,1.112,2.336,.107,.14,.107);
      }
    }
    chevrons(3.131,.94,1.768);
  }else{
    rounded(body,0,.741,-.913,1.361,.427,.959,.061);
    cab(.184,.94,1.217,1.016,1.383);
    rounded(gold,0,.925,1.133,1.365,.342,.479,.051);
    box(rubber,0,.749,-1.398,.812,.297,.034);
    for(let i=0;i<5;i++)box(steel,0,.632+i*.057,-1.418,.746,.024,.022);
    for(const s of sides){
      box(steel,.7*s,.374,0,.12,.114,.922);
      box(seam,.613*s,.607,0,.149,.331,.955);
      box(bright,.704*s,.591,0,.168,.051,.902);
      box(stripe,.702*s,.842,-.943,.025,.052,.824);
      box(seam,.523*s,.759,-1.393,.192,.199,.043);
      box(0xffefc1,.523*s,.759,-1.421,.148,.127,.027);
      box(stripe,.523*s,.918,1.377,.153,.082,.029);
    }
    box(rubber,0,.49,1.429,.203,.152,.291);
  }
  const geometry=finish(),steer=driver?.(geometry);
  if(cart)geometry.userData.drive=drive;
  if(tug)for(const key of ['position','normal'])geometry.attributes[key].setUsage(T.DynamicDrawUsage);
  return {geometry,steer:tug?steer:null};
}

function lettering(name,group,trim){
  if(typeof document==='undefined'||!['fuel_truck','tug'].includes(name))return;
  const fuel=name==='fuel_truck';
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=fuel?'#fafaf3':'#282c2f';ctx.fillRect(0,0,512,96);
  ctx.font='bold 71px sans-serif';ctx.fillStyle=fuel?'#283848':'#edd281';ctx.textAlign='center';
  ctx.fillText(fuel?'JET A-1':'TUG  07',256,73);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshStandardMaterial({map,roughness:.61});
  // Both placards are fixed to one shell. Share one draw and let the
  // opaque body immediately behind them cast their shadow.
  const geo=new T.BufferGeometry(),points=[],uv=[],index=[];
  const x=fuel?1.227:1.471,y=fuel?2.408:.99,z=fuel?1-trim/2:.626;
  const w=fuel?2.01:.92,h=fuel?.375:.171;
  for(const s of sides){
    const k=points.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      points.push(s*x,y+(v-.5)*h,z+s*(.5-u)*w);
      uv.push(u,v);
    }
    index.push(k,k+1,k+2,k,k+2,k+3);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const plate=new T.Mesh(geo,mat);
  plate.name='service-placards';
  plate.receiveShadow=true;
  group.add(plate);
  return ()=>{mat.dispose();map.dispose();geo.dispose();};
}

// Local soft contact shadows stay with each axle on low settings too.
// A shared pass per chassis fades to transparent at its footprint edge.
function contact([width,r,w,stations],panes,train){
  const p=[],colors=[],indices=[];
  const level=.014;
  function oval(x,z,sx,sz,alpha,chassis=false){
    const start=p.length/3;
    // Retain the broad chassis silhouette. At tread scale only the soft
    // falloff needs tessellating. Keep all four extrema on every ring.
    const n=chassis?20:12;
    const curve=v=>chassis?Math.sign(v)*Math.sqrt(Math.abs(v)):v;
    for(const [rad,a] of [[.32,alpha],[.67,alpha*(chassis?.71:.49)],[1,0]]){
      for(let i=0;i<n;i++){
        const angle=i*2*pi/n;
        p.push(x+curve(Math.sin(angle))*rad*sx,level,z+curve(Math.cos(angle))*rad*sz);
        colors.push(.002,.004,.009,a);
      }
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      if(i && j)indices.push(start,start+i,start+j);
      for(let k=0;k<2;k++){
        const q=start+n*k;
        indices.push(q+i,q+n+i,q+j,q+j,q+n+i,q+n+j);
      }
    }
  }
  const base=stations[0]-stations.at(-1);
  oval(0,-(stations[0]+stations.at(-1))*.5,width*.747,base*.5+2.31*r,train?.59:.53,true);
  // Centre the dark core on the actual tread, not on the axle tube.
  const first=p.length/3;
  for(const d of stations)for(const s of sides)
    oval(((width-w)*.5+.012)*s,-d,w*(train?1.84:1.59),r*(train?1.64:1.43),.94);
  const end=p.length/3;
  // Only outward-facing glass is visible. A light sky reflection at the
  // roof edge and a darker sill leave the cabin readable without depth writes.
  for(const corners of panes){
    const start=p.length/3;
    for(const corner of corners)p.push(...corner);
    for(let i=0;i<2;i++)colors.push(.019,.046,.064,.21);
    for(let i=0;i<2;i++)colors.push(.212,.351,.437,.32);
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  g.setIndex(indices);
  const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const shadow=new T.Mesh(g,m);
  shadow.name='tyre-contact';
  let last=0;
  function flex(twist){
    if(Math.abs(twist-last)<.00025)return;
    last=twist;
    const a=g.attributes.position;
    for(let i=first;i<end;i++)a.setY(i,level+(a.getX(i)*a.getZ(i)>0?twist:-twist));
    a.clearUpdateRanges();
    a.addUpdateRange(first*3,(end-first)*3);
    a.needsUpdate=true;
  }
  return {shadow,flex};
}

export function nearFleet(name,axles,trim=0,aircraft){
  if(trim)axles=[...axles.slice(0,3),axles[3].map(d=>d<0?d+trim:d)];
  const group=new T.Group(), [,r,w,stations]=axles;
  group.name=name+'-close';
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.115});
  const panes=[],meter=[];
  const {geometry,steer}=model(name,axles,panes,trim,meter,aircraft);
  const shell=new T.Mesh(geometry,paint);
  const wheels=new T.InstancedMesh(wheel(r,w),paint,stations.length*2);
  for(const obj of [shell,wheels]){
    obj.castShadow=obj.receiveShadow=true;
    group.add(obj);
  }
  const {shadow,flex}=contact(axles,panes,name.startsWith('baggage_'));
  group.add(shadow);
  const freePlate=lettering(name,group,trim);
  let reading=0;
  function delivered(fraction){
    const count=Math.floor(T.MathUtils.clamp(fraction,0,1)*meter.length);
    if(count===reading)return;
    reading=count;
    const color=shell.geometry.attributes.color, tint=new T.Color();
    for(let i=0;i<meter.length;i++){
      tint.setHex(i<count?0x4eeaa4:0x37434a);
      for(let j=0;j<4;j++)color.setXYZ(meter[i]+j,tint.r,tint.g,tint.b);
    }
    // Two simulation ticks may precede one upload. Always cover the
    // entire 48-vertex row, never resend the rest of the tanker body.
    color.clearUpdateRanges();
    color.addUpdateRange(meter[0]*3,meter.length*12);
    color.needsUpdate=true;
  }
  const wheelPose=new T.Matrix4(),angles=new T.Euler(0,0,0,'YXZ');
  const reverse=new T.Quaternion(0,1,0,0),outward=new T.Quaternion();
  // Store the physical rotation before turning the right-hand rim out.
  // The low-detail GLB has its own left and right wheels already.
  const hubs=stations.flatMap(d=>sides.map(side=>({
    d,x:side*((axles[0]-w)*.5+.012),angle:0,steer:0,lift:0,rotation:new T.Quaternion(),
  })));
  function poseWheels(twist=0){
    flex(twist);
    steer?.((hubs[0].steer+hubs[1].steer)*.5);
    let i=0;
    for(const hub of hubs){
      hub.lift=hub.x*hub.d<0?twist:-twist;
      hub.rotation.setFromEuler(angles.set(hub.angle,hub.steer,0));
      const rotation=hub.x>0?outward.multiplyQuaternions(hub.rotation,reverse):hub.rotation;
      wheelPose.makeRotationFromQuaternion(rotation).setPosition(hub.x,r+hub.lift,-hub.d);
      wheels.setMatrixAt(i++,wheelPose);
    }
    wheels.instanceMatrix.needsUpdate=true;
    wheels.boundingSphere=null;
  }
  function roll(angle,steer){
    for(const hub of hubs){
      hub.angle=angle;
      hub.steer=hub.d===stations[0]?steer:0;
    }
    poseWheels();
  }
  roll(0,0);
  return {group,hubs,poseWheels,roll,delivered,dispose(){
    shadow.geometry.dispose();shadow.material.dispose();
    freePlate?.();shell.geometry.dispose();wheels.geometry.dispose();wheels.dispose();paint.dispose();
  }};
}
