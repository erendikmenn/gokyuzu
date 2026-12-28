import * as T from 'three';
import { rad, station } from './ramp-traffic.js';

// One small, linear coverage mask for all the contact patches at a stand.
// A quad per patch leaves room for the aircraft bogies and a curved hose
// with fewer triangles than the old 20-sided discs. No shadow-map pass.
function falloff() {
  const size=32, pixels=new Uint8Array(size*size*4).fill(255);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.hypot(x-15.5,y-15.5)/15.5;
    pixels[4*(y*size+x)+3]=Math.round(255*(1-T.MathUtils.smoothstep(r,.14,1)));
  }
  const map=new T.DataTexture(pixels,size,size);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function contactShadows(root) {
  const capacity=64, map=falloff();
  const plane=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const tint=new T.InstancedBufferAttribute(new Uint8Array(4*capacity).fill(255),4,true);
  plane.setAttribute('color',tint.setUsage(T.DynamicDrawUsage));
  const shade=new T.InstancedMesh(plane,new T.MeshBasicMaterial({
    color:0x080e17,map,transparent:true,depthWrite:false,vertexColors:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  }),capacity);
  shade.name='apron-contact';
  shade.count=0;
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(shade);
  const contact=new T.Object3D();
  let changed=false;
  function shadow(p,h,x,z,opacity=.68) {
    const i=shade.count++;
    contact.position.set(p.x,p.y+.026,p.z);
    contact.scale.set(x,1,z);
    contact.rotation.y=-h*rad;
    contact.updateMatrix();
    shade.setMatrixAt(i,contact.matrix);
    const alpha=Math.round(opacity*255);
    if(tint.array[4*i+3]!==alpha){
      tint.array[4*i+3]=alpha;
      changed=true;
    }
  }
  return {
    shadow,
    begin(){shade.count=0;},
    finish(){
      shade.visible=shade.count>0;
      shade.boundingSphere=null;
      if(changed)tint.needsUpdate=true;
      changed=false;
      const a=shade.instanceMatrix;
      a.clearUpdateRanges();
      if(shade.count){
        a.addUpdateRange(0,16*shade.count);
        a.needsUpdate=true;
      }
    },
    dispose(){
      shade.removeFromParent();
      shade.dispose();shade.material.dispose();plane.dispose();map.dispose();
    },
  };
}

// The flight model reports one contact per axle. Tyre centres within that
// pair are measured on wheel_main_* in the three exterior GLBs.
const spacing={a350:.87,a320neo:.465,b737:.435};
export function mainGearShadows(spec,ground,pavement,shadow){
  const contacts=spec?.contacts || [];
  const front=contacts.find(c=>c.kind==='nose')?.position;
  const half=spacing[spec?.id];
  if(!front || !half)return;
  const main=contacts.filter(c=>c.kind==='main').map(({position:p})=>({
    d:front.z-p.z, side:p.x-front.x,
  }));
  const wide=spec.id==='a350';
  // Cache terrain under each axle, separate from the steered nose wheel.
  // The fuel truck and the moving cases do not move the aircraft.
  let previous;
  return nose=>{
    const moved=!previous || Math.hypot(nose.x-previous.x,nose.z-previous.z)>.01 ||
      Math.abs(nose.h-previous.h)>.01 || nose.y!==previous.y;
    for(const axle of main){
      if(moved)axle.y=ground(station(nose,axle.d,axle.side),pavement).y;
      const p=station(nose,axle.d,axle.side);
      p.y=axle.y;
      shadow(p,p.h,wide?1.92:1.27,wide?1.45:1.22,.29);
      for(const s of [-1,1]){
        const centre=station(p,0,s*half);
        centre.y=p.y;
        shadow(centre,p.h,wide?.58:.44,wide?.79:.64,.88);
      }
    }
    if(moved)previous={...nose};
  };
}
