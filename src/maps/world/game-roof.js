import * as T from 'three';
import { prepareCityGeometry } from '../../world-sf/city_material.js';
import { cells } from './city-styles.js';

// One unit shape shared by all nearby tiles. Its local matrices remain in
// the same projected metre frame as the parent facade on a long flight.
function equipment(device) {
  const g=new T.BoxGeometry(1,1,1),n=g.attributes.position.count;
  const tint=new Uint8Array(n*4),layer=new Uint16Array(n*2);
  const wall=cells.find(c=>c.name==='hvac'),roof=cells.find(c=>c.name==='roof_metal');
  for(let i=0;i<n;i++) {
    const top=g.attributes.normal.getY(i)>.5;
    tint.set(top?[207,209,211,255]:[177,184,185,255],i*4);
    layer[2*i]=top?roof.index:wall.index;
  }
  g.setAttribute('uv2',new T.BufferAttribute(layer,2));
  const colors=new T.BufferAttribute(tint,4,true);
  g.setAttribute('color',colors);prepareCityGeometry(g,device);g.setAttribute('color',colors);
  g.clearGroups();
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
