import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Stand equipment is built once, in metres (+x right, -z forward). Bake
// paint, steelwork and glazing into a single indexed body. Wheels share an
// instance buffer per vehicle, including both faces of the hub.
const body=0xe4e9e7, steel=0x87959c, bright=0xc3cfd1, rubber=0x1b1e24, tyre=0x25282c;
const glass=0x264157, sky=0x496979, stripe=0xc93122, amber=0xff920d, gold=0xf1af21;
const sides=[-1,1], pi=Math.PI, half=pi/2;
function builder(){
  const positions=[],normals=[],colors=[],indices=[];
  const v=new T.Vector3(),n=new T.Vector3(),rot=new T.Euler(),rgb=new T.Color();
  const block=new T.BoxGeometry(), drum=new T.CylinderGeometry(.5,.5,1,24);
  function shape(g,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const {position:p,normal:a}=g.attributes, offset=positions.length/3;
    rot.set(rx,ry,rz);rgb.setHex(color);
    const q=new T.Quaternion().setFromEuler(rot);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).set(v.x*w,v.y*h,v.z*d).applyQuaternion(q);
      n.fromBufferAttribute(a,i).set(n.x/w,n.y/h,n.z/d).normalize().applyQuaternion(q);
      positions.push(x+v.x,y+v.y,z+v.z);
      normals.push(n.x,n.y,n.z);
      colors.push(rgb.r,rgb.g,rgb.b);
    }
    if(g.index)for(const i of g.index.array)indices.push(offset+i);
    else for(let i=0;i<p.count;i++)indices.push(offset+i);
  }
  function rounded(c,x,y,z,w,h,d,r){
    const g=new RoundedBoxGeometry(w,h,d,1,r);
    shape(g,c,x,y,z,1,1,1);g.dispose();
  }
  function finish(){
    const g=new T.BufferGeometry();
    for(const [k,data] of [['position',positions],['color',colors],['normal',normals]])
      g.setAttribute(k,new T.Float32BufferAttribute(data,3));
    g.setIndex(indices);
    block.dispose();drum.dispose();
    return g;
  }
  return {box:(...args)=>shape(block,...args),tube:(...args)=>shape(drum,...args),shape,rounded,finish};
}

function wheel(r,w) {
  const {tube,box,finish}=builder();
  tube(tyre,0,0,0,2*r,w*.85,2*r,0,0,half);
  for(const s of sides) {
    tube(rubber,s*w*.415,0,0,1.91*r,w*.16,1.91*r,0,0,half);
    tube(steel,s*w*.49,0,0,1.23*r,w*.048,1.23*r,0,0,half);
    tube(bright,s*w*.52,0,0,1.09*r,w*.05,1.09*r,0,0,half);
    tube(0x4e5558,s*w*.55,0,0,.92*r,w*.04,.92*r,0,0,half);
    tube(steel,s*w*.58,0,0,.56*r,w*.11,.56*r,0,0,half);
    for(let i=0;i<8;i++){
      const t=i*pi/4;
      box(bright,s*w*.59,r*.355*Math.cos(t),r*.355*Math.sin(t),.03,.085*r,.085*r,t);
    }
  }
  for(let i=0;i<24;i++){
    const a=i*pi/12;
    box(0x282a2e,0,r*.996*Math.cos(a),r*.996*Math.sin(a),w*.84,r*.014,r*.085,a);
  }
  return finish();
}

function model(name,[width,r,w,stations]){
  const {box,tube,shape,rounded,finish}=builder();
  const tug=name==='tug',fuel=name==='fuel_truck',cart=name==='baggage_cart';
  const paint=tug?gold:body;
  const z0=tug?-3:fuel?-4.65:cart?-1.48:name==='stairs_truck'?-2.78:-1.43;
  const z1=tug?3:fuel?4.48:cart?1.48:name==='stairs_truck'?3.07:1.4;
  const top=2*r+.14;
  const mid=(z0+z1)/2;
  const length=z1-z0;
  box(rubber,0,r+.055,mid,width-2*w-.22,r*.82,length-.18);
  for(const d of stations){
    tube(0x464d54,0,r,-d,r*.49,width-w,r*.49,0,0,half);
    for(const s of sides) {
      const x=s*(width-w)/2;
      box(0x393e43,x,top-.065,-d,w+.11,.08,r*2.45);
      for(const f of sides)box(rubber,x,r*1.34,-d+f*r*1.22,w+.06,.98*r,.055,-f*.10);
    }
  }
  rounded(paint,0,top+.045,mid,width,.13,length,.044);
  for(const side of sides){
    const z=side===-1?z0:z1;
    const y=cart?.44:tug?.7:top*.66;
    box(0x39434a,0,y,z,width*.97,r*.48,.14);
    for(const s of sides){
      box(side===-1?0xf4edda:stripe,width*.39*s,y,z+.076*side,width*.125,r*.27,.028);
      box(amber,width*.45*s,y,z+.081*side,.04,r*.29,.024);
    }
  }
  function chevrons(z,y,size,count=10){
    box(gold,0,y,z,size,.24,.03);
    for(let i=0;i<count;i++){
      const s=i<count/2?-1:1;
      box(0x22252b,(i+.5-count/2)*size/count,y,z+Math.sign(z)*.018,size/count*.47,.255,.012,0,0,s*.46);
    }
  }
  function cab(z,level,breadth,h,d){
    const x=breadth*.5,y=level+h*.5, front=z-d*.5;
    rounded(paint,0,level,z,breadth+.05,.23,d+.06,.06);
    rounded(rubber,0,y,z,breadth,h,d,.09);
    // Raked front glazing, seal, rubber wiper arms, rear glazing.
    box(glass,0,y,front-.054,breadth-.13,h*.83,.044,.092);
    box(sky,0,y+h*.285,front-.03,breadth-.15,h*.19,.02,.092);
    box(steel,0,y,front-.084,.039,h*.92,.064,.092);
    box(glass,0,y,z+d*.5,breadth-.2,h*.72,.03);
    rounded(paint,0,level+h,z-.025,breadth+.12,.125,d+.18,.04);
    for(const s of sides){
      box(rubber,s*x*.48,level+h*.244,front-.122,x*.72,.025,.021,0,0,s*.18);
      box(rubber,s*x*.37,level+h*.178,front-.13,x*.44,.018,.018,0,0,s*.63);
      box(glass,s*x,y,z,.03,h*.83,d-.12);
      box(sky,s*(x+.012),y+h*.29,z,.018,h*.2,d-.14);
      for(const a of [-.45,.24,.45])box(paint,s*x,y,z+d*a,.058,h,a===.24?.041:.088);
      box(steel,s*(x+.04),y-.38*h,z+.2*d,.04,.05,.23);
      box(rubber,s*(x+.11),y+.32*h,front+.06,.28,.035,.038);
      rounded(rubber,s*(x+.22),y+.16*h,front+.06,.106,.37,.18,.045);
      box(bright,s*(x+.22),y+.16*h,front+.151,.085,.32,.018);
      box(amber,s*x*.81,level+h,front-.114,.145,.053,.02);
    }
    tube(rubber,-x*.54,level+h+.09,z,.19,.065,.19);
    tube(amber,-x*.54,level+h+.18,z,.153,.15,.153);
  }
  if(tug){
    // Counterweight decks with recessed wheel arches and a tow-pin pocket.
    for(const s of sides){
      const z=s*2.78;
      rounded(gold,0,.842,z,2.9,.79,.414,.07);
      chevrons(s*3.009,.996,2.26);
      box(rubber,0,.6,s*3.027,.63,.32,.146);
      for(const h of [.45,.744])box(steel,0,h,s*3.105,.51,.067,.22);
      tube(bright,0,.61,s*3.12,.077,.4,.077);
      rounded(gold,1.16*s,.836,0,.568,.888,2.59,.05);
      box(0x373e41,1.453*s,.72,-.61,.04,.54,.67);
      for(const y of [.48,.697,.915])box(steel,1.48*s,y,-.61,.12,.052,.67);
      for(let i=0;i<10;i++)box(rubber,s*1.45,.793,.071+i*.104,.03,.33,.052);
      box(gold,s*1.334,1.383,1.714,.115,.182,2.33);
      for(const z of [.78,2.54])tube(steel,1.3*s,1.59,z,.05,.51,.05);
      tube(steel,1.3*s,1.845,1.66,.05,1.81,.05,half);
    }
    cab(-1.285,1.344,2.14,.89,1.46);
    rounded(0xd79214,0,1.412,1.15,2.42,.255,3.27,.075);
    for(let i=0;i<14;i++)box(0x373d43,0,1.55,.362+i*.144,1.96,.054,.086);
    for(const x of [-.78,.78])box(bright,x,1.578,1.284,.036,.043,2.18);
  }else if(fuel){
    rounded(body,0,1.31,-3.574,2.43,1.04,2.17,.126);
    cab(-3.558,1.855,2.381,1.18,2.04);
    rounded(0x242e35,0,1.251,-4.66,1.74,.82,.115,.057);
    for(let i=0;i<6;i++)box(steel,0,.96+.116*i,-4.72,1.58,.032,.04);
    box(body,0,.756,-4.68,1.18,.124,.136);
    for(const s of sides){
      box(stripe,s*1.218,1.534,-3.56,.021,.19,1.96);
      for(const y of [.56,.8,1.04])box(steel,s*1.126,y,-2.69,.246,.04,.39);
      box(steel,s*.932,.875,-.252,.466,.7,3.67);
      for(const y of [.626,.937])box(bright,s*1.197,y,-.32,.055,.145,3.56);
      for(let j=0;j<5;j++)box(amber,1.254*s,1.23,-1.992+j*1.47,.037,.074,.163);
    }
    const tank=0xe7e8e2;
    tube(tank,0,2.088,1,2.404,5.994,1.74,half);
    const dome=new T.SphereGeometry(1,24,10);
    for(const s of sides)shape(dome,tank,0,2.088,1+s*2.99,1.198,.865,.39);
    dome.dispose();
    for(const z of [-1.752,-.62,2.62,3.77])tube(steel,0,2.088,z,2.419,.084,1.758,half);
    for(const s of sides){
      box(stripe,s*1.207,2.06,1,.028,.186,6.02);
      box(stripe,s*1.234,1.825,1,.022,.065,6.02);
      box(amber,s*1.255,2.385,3.17,.042,.44,.44,pi*.25);
      tube(0xa93523,s*1.141,1.373,2.046,.275,.73,.275);
      tube(steel,s*1.141,1.688,2.046,.29,.044,.29);
    }
    for(const x of [-.304,.304])tube(steel,x,2.124,4.39,.044,1.94,.044);
    for(let i=0;i<8;i++)tube(bright,0,1.323+.24*i,4.39,.043,.627,.043,0,0,half);
    box(stripe,.729,1.935,4.296,.39,.39,.042,0,0,pi/4);
  }else if(cart){
    // Open loading bay faces the hold. No wall across the conveyor exit.
    for(const s of sides){
      box(steel,0,1.23,s*1.408,1.526,1.196,.073);
      for(const x of [-.738,.738])box(bright,x,1.237,s*1.41,.088,1.271,.116);
      box(0x263e53,0,1.28,s*1.457,1.37,.784,.045);
      box(steel,-.036,.463,s*1.53,.189,.12,.277);
      box(amber,s*.795,.706,0,.046,.054,2.79);
      tube(0x304962,s*.77,1.827,0,.141,2.818,.14,half);
    }
    for(const s of sides)box(steel,s*.29,.46,-1.728,.07,.085,.77,0,-s*.82);
    rounded(body,0,1.927,0,1.64,.108,2.935,.047);
    // Tie down the far side below the load line and roll up both curtains.
    box(0x3f596e,.741,.8,0,.069,.22,2.733);
    for(const z of [-.93,.89])box(bright,.741,1.309,z,.045,1.134,.044);
  }else if(name==='stairs_truck'){
    // Hydraulic platform. The foot of the stairs must stay unobstructed.
    for(const s of sides){
      box(body,s*.926,.789,0,.352,.498,3.127);
      box(stripe,s*1.111,.864,0,.031,.123,3.127);
      for(const z of [-1.39,1.39])tube(steel,.968*s,.608,z,.145,.856,.145);
      tube(amber,s*1.02,1.182,2.336,.107,.14,.107);
    }
    chevrons(3.131,.94,1.768);
  }else{
    rounded(body,0,.741,-.913,1.361,.427,.959,.061);
    cab(.184,.94,1.217,1.016,1.383);
    rounded(gold,0,.925,1.133,1.365,.342,.479,.051);
    for(let i=0;i<6;i++)box(rubber,0,.694+i*.055,-1.398,.797,.03,.045);
    for(const s of sides)box(steel,.7*s,.374,0,.12,.114,.922);
    box(rubber,0,.49,1.429,.203,.152,.291);
  }
  return finish();
}

function lettering(name,group){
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
  const geo=new T.PlaneGeometry(fuel?2.01:.92,fuel?.375:.171);
  for(const s of sides){
    const plate=new T.Mesh(geo,mat);
    plate.position.set(s*(fuel?1.227:1.471),fuel?2.408:.99,fuel?1:.626);
    plate.rotation.y=s*half;
    group.add(plate);
  }
  return ()=>{mat.dispose();map.dispose();geo.dispose();};
}

// Local soft contact shadows stay with each axle on low settings too.
// A shared pass per chassis fades to transparent at its footprint edge.
function contact([width,r,w,stations]){
  const p=[],colors=[],indices=[];
  function oval(x,z,sx,sz,alpha){
    const start=p.length/3;
    for(const [rad,a] of [[.04,alpha],[.68,alpha*.78],[1,0]]){
      for(let i=0;i<20;i++){
        const angle=i*pi/10;
        p.push(x+Math.sin(angle)*rad*sx,.094,z+Math.cos(angle)*rad*sz);
        colors.push(.005,.008,.017,a);
      }
    }
    for(let i=0;i<20;i++){
      const j=(i+1)%20;
      indices.push(start,start+i,start+j);
      for(let k=0;k<2;k++){
        const q=start+20*k;
        indices.push(q+i,q+20+i,q+j,q+j,q+20+i,q+20+j);
      }
    }
  }
  oval(0,-(stations[0]+stations.at(-1))*.5,width*.811,(stations[0]-stations.at(-1))*.934,.32);
  for(const d of stations)for(const s of sides)oval((width-w)*s*.5,-d,w*1.23,r*1.151,.55);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  g.setIndex(indices);
  const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  const shadow=new T.Mesh(g,m);
  shadow.name='tyre-contact';
  return shadow;
}

export function nearFleet(name,axles){
  const group=new T.Group(), [,r,w,stations]=axles;
  group.name=name+'-close';
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.115});
  const shell=new T.Mesh(model(name,axles),paint);
  const wheels=new T.InstancedMesh(wheel(r,w),paint,stations.length*2);
  for(const obj of [shell,wheels]){
    obj.castShadow=obj.receiveShadow=true;
    group.add(obj);
  }
  const shadow=contact(axles);
  group.add(shadow);
  const freePlate=lettering(name,group);
  const wheelPose=new T.Object3D();
  function roll(angle,steer){
    let i=0;
    for(const d of stations)for(const side of sides){
      wheelPose.position.set(side*((axles[0]-w)*.5+.012),r,-d);
      wheelPose.rotation.set(angle,d===stations[0]?steer:0,0,'YXZ');
      wheelPose.updateMatrix();wheels.setMatrixAt(i++,wheelPose.matrix);
    }
    wheels.instanceMatrix.needsUpdate=true;
    wheels.boundingSphere=null;
  }
  roll(0,0);
  return {group,roll,dispose(){
    shadow.geometry.dispose();shadow.material.dispose();
    freePlate?.();shell.geometry.dispose();wheels.geometry.dispose();wheels.dispose();paint.dispose();
  }};
}
