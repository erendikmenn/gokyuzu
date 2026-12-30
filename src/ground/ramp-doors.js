import * as T from 'three';
import { ease, rad, serviceLayout } from './ramp-traffic.js';

// Width and height as painted in a320neo/layout.py and b737/shape.py.
// Both exports have an untransformed fuselage and a contact_nose marker.
// The A350 already owns real door nodes and its own swing-arm animation.
function openings(id,contact) {
  const {door,hold}=serviceLayout(id), airbus=id==='a320neo';
  function aperture(name,[d,x,sill],width,height) {
    const z=contact.z-d, y=contact.y+sill+height/2, side=Math.sign(x);
    const w=width/2, h=height/2;
    // Inward normals to the sill, jambs and clipped corners. All cuts
    // run across X so each panel retains the actual curvature of the skin.
    const planes=[p=>w+p.z-z,p=>w+z-p.z,p=>h+p.y-y,p=>h+y-p.y];
    for(const a of [-1,1])for(const b of [-1,1])
      planes.push(p=>w+h-.068+a*(p.y-y)+b*(p.z-z));
    return {name,x,y,z,side,w,h,planes,indices:[]};
  }
  return [aperture('1L',door,airbus?.81:.86,airbus?1.86:1.83),
    aperture('AFT',hold,airbus?1.82:1.22,airbus?1.2:1.22)];
}

// Partition only the triangles in the two small aperture boxes. The
// original GLB and all other aircraft sharing its buffers remain intact.
// Keep UVs, normals, tangents and normalized paint colours at every seam.
function cut(source,doors) {
  const {position}=source.attributes, count=position.count;
  const extra=[], skin=[], index=source.index.array;
  const vertex=i=>i<count ? new T.Vector3().fromBufferAttribute(position,i) : extra[i-count].point;
  function intersection(a,b,t){
    const point=vertex(a).clone().lerp(vertex(b),t);
    extra.push({point,a,b,t});
    return count+extra.length-1;
  }
  function fan(face,dest) {
    for(let i=2;i<face.length;i++)dest.push(face[0],face[i-1],face[i]);
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i], b=index[i+1], c=index[i+2];
    const za=position.getZ(a), zb=position.getZ(b), zc=position.getZ(c);
    const door=doors.length===1 || Math.max(za,zb,zc)<doors[1].z-doors[1].w ? doors[0] : doors[1];
    const {side,y,z,w,h}=door;
    if(Math.max(za,zb,zc)<z-w || Math.min(za,zb,zc)>z+w ||
        side*(position.getX(a)+position.getX(b)+position.getX(c))<=0 ||
        Math.max(position.getY(a),position.getY(b),position.getY(c))<y-h ||
        Math.min(position.getY(a),position.getY(b),position.getY(c))>y+h) {
      skin.push(a,b,c);
      continue;
    }
    let polygon=[a,b,c];
    for(const distance of door.planes){
      const keep=[], outside=[];
      let prev=polygon.at(-1), u=distance(vertex(prev));
      for(const next of polygon){
        const v=distance(vertex(next));
        if((u<0)!==(v<0)){
          const hit=intersection(prev,next,u/(u-v));
          keep.push(hit);outside.push(hit);
        }
        (v<0?outside:keep).push(next);
        prev=next;u=v;
      }
      fan(outside,skin);
      polygon=keep;
      if(polygon.length<3)break;
    }
    fan(polygon,door.indices);
  }
  if(doors.some(d=>!d.indices.length))return;
  const geometry=new T.BufferGeometry();
  geometry.setIndex(skin);
  for(const [name,src] of Object.entries(source.attributes)){
    const size=src.itemSize, values=new src.array.constructor((count+extra.length)*size);
    values.set(src.array);
    for(const [i,{a,b,t}] of extra.entries())for(let j=0;j<size;j++){
      const x=values[a*size+j];
      values[(count+i)*size+j]=x+t*(values[b*size+j]-x);
    }
    geometry.setAttribute(name,new T.BufferAttribute(values,size,src.normalized));
  }
  return geometry;
}

// Close the cut edges with a dark jamb, a recessed bulkhead and the
// inside face of the plug. Use the same seam vertices as the exterior.
function lining(geometry,door,moving,flange=false) {
  const {position}=geometry.attributes, {side,planes,indices}=door;
  const vertices=[],colors=[], paint=new T.Color();
  function face(tint,a,b,c){
    vertices.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
    paint.setHex(tint);
    for(let i=0;i<3;i++)colors.push(paint.r,paint.g,paint.b);
  }
  const rim=i=>new T.Vector3().fromBufferAttribute(position,i);
  const inner=p=>p.clone().setX(flange?p.x-side*.27:moving?p.x-side*.065:side*.16);
  // The cargo lining is a light scuff panel behind the conveyor.
  // Keep the deeper passenger doorway in shadow.
  const backing=door.name==='AFT'?0x637484:0x101923;
  for(let i=0;i<indices.length;i+=3){
    const points=[rim(indices[i]),rim(indices[i+1]),rim(indices[i+2])];
    const [a,b,c]=points;
    if(!flange)face(moving?0x8995a1:backing,inner(a),inner(c),inner(b));
    for(let j=0;j<3;j++){
      const p=points[j],q=points[(j+1)%3];
      if(!planes.some(f=>Math.abs(f(p))<.00001 && Math.abs(f(q))<.00001))continue;
      const tint=moving?0x343f4a:0x495461;
      face(tint,p,q,inner(q));
      face(tint,inner(q),inner(p),p);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

function skinMesh(body){
  const skin=body?.isMesh?body:body?.children.find(o=>o.isMesh), g=skin?.geometry;
  if(g?.index && !g.groups.length && !Object.values(g.attributes).some(a=>a.isInterleavedBufferAttribute))return skin;
}

function install(root,id){
  const skin=skinMesh(root.getObjectByName('fuselage')), marker=root.getObjectByName('contact_nose');
  if(!marker || !skin)return;
  const source=skin.geometry;
  const doors=openings(id,marker.position);
  const exterior=cut(source,doors);
  if(!exterior)return;
  const trim=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.79});
  const group=new T.Group();
  group.name='apron-doors';
  const mesh=(node,geometry,material)=>{
    const part=new T.Mesh(geometry,material);
    part.castShadow=part.receiveShadow=true;
    node.add(part);
    return part;
  };
  function panelGeometry(exterior,door){
    // Only upload the vertices of the cut-out, not another fuselage.
    const patch=new T.BufferGeometry(), unique=Array.from(new Set(door.indices));
    const ids=new Map(unique.map((index,i)=>[index,i]));
    patch.setIndex(door.indices.map(i=>ids.get(i)));
    for(const [name,a] of Object.entries(exterior.attributes)){
      const n=a.itemSize, data=new a.array.constructor(unique.length*n);
      unique.forEach((k,i)=>data.set(a.array.subarray(k*n,k*n+n),i*n));
      patch.setAttribute(name,new T.BufferAttribute(data,n,a.normalized));
    }
    return patch;
  }
  for(const door of doors) {
    const patch=panelGeometry(exterior,door);
    const node=new T.Group();
    node.name='service-door-'+door.name;
    group.add(node);
    const panel=mesh(node,patch,skin.material);
    const pad=mesh(node,lining(exterior,door,true),trim);
    mesh(group,lining(exterior,door,false),trim);
    if(door.name==='1L'){
      // Offset the crank inboard so the arm can wrap past the forward jamb.
      const path=[[0,-.036],[.25,.144],[.25,.36],[.04,.689],[-.047,.689],
        [-.047,.604],[.16,.33],[.16,.188],[-.047,.03],[-.047,-.036]];
      const shape=new T.Shape(path.map(([x,z])=>new T.Vector2(x,z)));
      const arm=new T.ExtrudeGeometry(shape,{depth:.17,bevelEnabled:false}).rotateX(Math.PI/2);
      arm.setAttribute('color',new T.Float32BufferAttribute(
        new Float32Array(arm.attributes.position.count*3).fill(.51),3));
      door.crank=mesh(group,arm,trim);
      door.crank.position.set(door.x+.088,door.y+.085,door.z-.65);
    }
    const {position}=patch.attributes;
    let nearest=Infinity;
    for(let i=0;i<position.count;i++){
      const cost=Math.hypot(position.getY(i)-door.y-door.h,position.getZ(i)-door.z);
      if(cost<nearest){nearest=cost;door.hinge=position.getX(i);}
    }
    node.position.set(door.hinge,door.y+door.h,door.z);
    pad.position.copy(panel.position.copy(node.position).negate());
    Object.assign(door,{node,panel,rest:node.position.clone(),amount:0});
  }
  // The A320 wing-root fairing overlaps the forward part of the hatch.
  // Carry its original paint and curvature on the same hinge as the plug.
  const fairing=id==='a320neo' && skinMesh(root.getObjectByName('belly_fairing'));
  const cover=fairing?.geometry, hatch=doors[1];
  const lip={...hatch,indices:[]};
  const shell=cover && cut(cover,[lip]);
  let overlay;
  if(shell){
    fairing.geometry=shell;
    overlay=mesh(hatch.node,panelGeometry(shell,lip),fairing.material);
    overlay.position.copy(hatch.panel.position);
    mesh(group,lining(shell,lip,false,true),trim);
  }
  skin.geometry=exterior;
  skin.add(group);
  return {
    root,
    move(request,dt){
      let active=false;
      if(overlay)overlay.material=fairing.material;
      for(const door of doors){
        const {node,rest,name,panel}=door;
        panel.material=skin.material;
        const amount=door.amount=T.MathUtils.clamp(door.amount+(request?.[name]?1:-1)*dt/3,0,1);
        if(amount)active=true;
        const k=ease(amount);
        if(name==='AFT'){
          // The 737 lower hold plug opens inward, the Airbus lifts outside.
          node.rotation.z=(id==='b737'?-68:136)*rad*k;
        }else{
          const angle=k*136*rad;
          door.crank.rotation.y=-angle;
          door.crank.visible=amount>0;
          node.position.set(rest.x-.65*Math.sin(angle),rest.y+.066*ease(k/.14),
            rest.z+.65*(Math.cos(angle)-1));
        }
      }
      return active;
    },
    dispose(){
      if(shell){
        if(fairing.geometry===shell)fairing.geometry=cover;
        shell.dispose();
      }
      if(skin.geometry===exterior)skin.geometry=source;
      group.removeFromParent();
      group.traverse(o=>o.geometry?.dispose());
      exterior.dispose();
      trim.dispose();
    },
  };
}

export function rampDoors(id){
  let service;
  function reset(){service?.dispose();service=null;}
  return {
    reset,
    update(root,request,dt){
      if(service && service.root!==root)reset();
      if(!root || (id!=='a320neo' && id!=='b737'))return;
      if(!service && (request?.AFT || request?.['1L']))service=install(root,id);
      if(service && !service.move(request,dt) && !request?.AFT && !request?.['1L'])reset();
    },
  };
}
