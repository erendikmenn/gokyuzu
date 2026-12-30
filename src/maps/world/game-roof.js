import * as T from 'three';
import { prepareCityGeometry } from '../../world-sf/city_material.js';
import { cells } from './city-styles.js';

// One unit shape shared by all nearby tiles. Its local matrices remain in
// the same projected metre frame as the parent facade on a long flight.
function equipment(device) {
  // One louvred curb and a crowned metal frame. The same three panels
  // serve as rooflights on the shallow industrial modules. No underside:
  // the casing always sits a few centimetres inside its own roof.
  const xyz=[],uv=[],tint=[],layer=[],index=[];
  const wall=cells.find(c=>c.name==='hvac'),metal=cells.find(c=>c.name==='roof_metal');
  const casing=[191,195,198],frame=[244,244,239],inset=[89,113,132];
  function quad(a,b,c,d,cell,paint) {
    const n=xyz.length/3;
    xyz.push(...a,...b,...c,...d);
    uv.push(0,0,1,0,1,1,0,1);
    for(let i=0;i<4;i++){layer.push(cell.index,0);tint.push(...paint,255);}
    index.push(n,n+1,n+2,n,n+2,n+3);
  }
  const ring=(u,v,h)=>[[-u,h,-v],[u,h,-v],[u,h,v],[-u,h,v]];
  const bottom=ring(.5,.5,-.5),rim=ring(.5,.5,.38),cap=ring(.45,.39,.5);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    quad(bottom[j],bottom[i],rim[i],rim[j],wall,casing);
    quad(rim[j],rim[i],cap[i],cap[j],metal,frame);
  }
  const cuts=[-.45,-.17,-.13,.13,.17,.45];
  for(let i=1;i<cuts.length;i++) {
    const a=cuts[i-1],b=cuts[i];
    quad([a,.5,-.39],[a,.5,.39],[b,.5,.39],[b,.5,-.39],metal,i%2?inset:frame);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('uv2',new T.Uint16BufferAttribute(layer,2));
  g.setIndex(index);
  g.computeVertexNormals();
  const colors=new T.Uint8BufferAttribute(tint,4,true);
  g.setAttribute('color',colors);prepareCityGeometry(g,device);g.setAttribute('color',colors);
  return g;
}

export function gameRoofs(device) {
  let shape;
  const m=new T.Matrix4();
  function update(entry,n,mask,agl,scale,clock) {
    const data=entry.source.roofs;
    if(!data)return 0;
    let roof=entry.roof;
    if(!entry.near||!entry.mesh.visible) {
      if(roof)roof.visible=false;
      return 0;
    }
    if(!roof) {
      shape??=equipment(device);
      roof=entry.roof=new T.InstancedMesh(shape,entry.mesh.material,data.length/8);
      roof.name='world-rooftop-equipment';
      roof.frustumCulled=false;
      roof.instanceMatrix.setUsage(T.DynamicDrawUsage);
      entry.mesh.add(roof);
    }
    roof.material=entry.mesh.material;
    roof.receiveShadow=true;roof.castShadow=entry.mesh.castShadow;
    if(roof.visible&&clock<entry.nextRoof&&entry.groundVersion===entry.roofVersion&&entry.roofN===n)
      return roof.count;
    let count=0;
    for(let i=0;i<data.length;i+=8) {
      const j=data[i];if(j>=n)break;
      if(mask?.[j]||entry.hidden.has(j))continue;
      const x=data[i+1],z=data[i+2],y=data[i+3],a=data[i+4];
      const dx=entry.cameraX-x,dz=entry.cameraZ-z;
      const dist=Math.sqrt(dx*dx+dz*dz+(agl-y)**2)/scale;
      if(dist>=1200)continue;
      const size=1-T.MathUtils.smoothstep(dist,840,1200);
      const w=data[i+5],d=data[i+6],h=data[i+7]*size;
      const c=Math.cos(a),s=Math.sin(a);
      m.set(c*w,0,-s*d,x,0,h,0,entry.levels[j]+y+.5*h-.04,s*w,0,c*d,z,0,0,0,1);
      roof.setMatrixAt(count++,m);
    }
    entry.nextRoof=clock+.085;entry.roofN=n;entry.roofVersion=entry.groundVersion;
    roof.visible=count>0;roof.count=count;
    if(count) {
      roof.instanceMatrix.clearUpdateRanges();
      roof.instanceMatrix.addUpdateRange(0,count*16);roof.instanceMatrix.needsUpdate=true;
    }
    return count;
  }
  function remove(entry) {
    entry.roof?.removeFromParent();
    entry.roof?.dispose();
  }
  return {update,remove,dispose(){shape?.dispose();}};
}
