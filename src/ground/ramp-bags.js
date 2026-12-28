import * as T from 'three';
import { BAGS } from './gate-load.js';
import { hardware, shell } from './baggage-geometry.js';

const palette=[
  0x338bd0,0xef5523,0x19b6a5,0xeaae33,0xb04f88,0x58834e,
  0x465775,0xc4b6a0,0x754998,0xe7404f,0x2a779b,0x86ac42,
];
// A permanent signature per manifest ID. Keep the same tint, proportions
// and construction from the shelf to the last roller inside the hold.
const cases=Array.from({length:BAGS},(_,id)=>({
  soft:id%3===1,
  color:palette[(id*5+Math.floor(id/6))%palette.length],
  w:1-(id*7%13)*.006, h:1.032-(id*3%11)*.01, d:1-(id*5%9)*.009,
}));

export function baggage(root) {
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.08});
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
  const parts=[shell(false),shell(true),hardware()].map((g,i)=>{
    const mesh=new T.InstancedMesh(g,i===1?fabric:material,i===2?BAGS:i===1?BAGS/3:BAGS*2/3);
    mesh.name=['baggage-shell','baggage-fabric','baggage-fittings'][i];
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.visible=false; mesh.count=0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  });
  // Cases always leave from the end of the queue. Only matrices and
  // counts change per frame. Prewarm both colour attributes up front.
  const pose=new T.Object3D(), tint=new T.Color();
  const used=[0,0];
  for(const item of cases){
    const i=Number(item.soft);
    parts[i].setColorAt(used[i]++,tint.setHex(item.color));
  }
  // Each manifest ID retains its two instance slots. Most are stationary
  // while the moving end of the queue travels from the rack to the hold.
  const last=cases.map(()=>({position:new T.Vector3()}));
  const changes=parts.map(()=>({start:Infinity,end:0}));
  function write(i,index){
    parts[i].setMatrixAt(index,pose.matrix);
    const range=changes[i];
    range.start=Math.min(range.start,index*16);
    range.end=(index+1)*16;
  }
  const detail=new T.Group(), lod=new T.LOD();
  detail.add(parts[2]);
  lod.addLevel(detail,0);
  lod.addLevel(new T.Group(),105,.15);
  root.add(lod);
  return {
    capacity:BAGS,
    locate(cart){
      lod.position.copy(cart);
      detail.position.copy(cart).negate();
    },
    halfBase(id) { return .251*cases[id].d; },
    halfWidth(id) { return .178*cases[id].w; },
    place(id,p,yaw,pitch=0,roll=0) {
      const {soft,w,h,d}=cases[id];
      const i=Number(soft), solid=parts[i].count++, fittings=parts[2].count++;
      const prev=last[id];
      if(prev.yaw===yaw && prev.pitch===pitch && prev.roll===roll && prev.position.equals(p))return;
      prev.yaw=yaw;prev.pitch=pitch;prev.roll=roll;prev.position.copy(p);
      pose.position.copy(p);
      pose.rotation.set(pitch,yaw,roll,'YXZ');
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      write(i,solid);
      write(2,fittings);
    },
    begin() { for(const m of parts)m.count=0; },
    finish() {
      for(let i=0;i<parts.length;i++){
        const m=parts[i], range=changes[i];
        m.visible=!!m.count;
        if(!m.visible)continue;
        m.boundingSphere=null;
        if(!range.end)continue;
        // A culled batch (in particular the fittings LOD) may still have
        // a pending upload. Keep it even when the visible queue shrinks.
        const attr=m.instanceMatrix, pending=attr.updateRanges[0];
        if(pending){
          range.start=Math.min(range.start,pending.start);
          range.end=Math.max(range.end,pending.start+pending.count);
          attr.clearUpdateRanges();
        }
        attr.addUpdateRange(range.start,range.end-range.start);
        attr.needsUpdate=true;
        range.start=Infinity;range.end=0;
      }
    },
    dispose() {
      lod.removeFromParent();
      for(const m of parts){m.removeFromParent();m.dispose();m.geometry.dispose();}
      material.dispose();fabric.dispose();
    },
  };
}
