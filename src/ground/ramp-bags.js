import * as T from 'three';
import { BAGS } from './gate-load.js';
import { hardware, shell } from './baggage-geometry.js';

const palette=[
  0x3c4856,0x4d6084,0x4b4f58,0x717980,0x736f69,0x475658,
  0x40464c,0x697491,0x635750,0x726176,0x343f52,0x8996a3,
  0x60684d,0x927361,0x515258,0x445571,0xa44540,0x5682b4,
  0xb9c0c5,0xc99751,0x388c89,0x8f5066,0xc56f48,0xafa493,
];
// Draw once per manifest ID. Independent bits keep paint, size and handle
// direction unrelated to the loading sequence or the six columns of a rack.
const cases=Array.from({length:BAGS},(_,id)=>{
  const seed=Math.imul(id+1,0x9e3779b1);
  const bits=Math.imul(seed^(seed>>>16),0x85ebca6b)>>>0;
  // Scale the wheel recess with the length. Flattening a large shell
  // independently lets its spinners touch the inclined deck at the hinge.
  const d=1-((bits>>>20)&31)*.0045;
  // A separate paint seed keeps neighbours distinct in a loaded dolly.
  const paint=(bits^0x2cc4)>>>0;
  return {
    soft:id%3===1, color:palette[paint%palette.length], turned:!!(bits&0x200),
    // Even the cabin cases must span both runners, without enlarging
    // the swept envelope of the full-size bags.
    w:1-((bits>>>10)&31)*.005, h:Math.round(d*(1030-((bits>>>15)&31)*2.5))/1000, d,
  };
});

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
      const {soft,w,h,d,turned}=cases[id];
      const i=Number(soft), solid=parts[i].count++, fittings=parts[2].count++;
      const prev=last[id];
      if(prev.yaw===yaw && prev.pitch===pitch && prev.roll===roll && prev.position.equals(p))return;
      prev.yaw=yaw;prev.pitch=pitch;prev.roll=roll;prev.position.copy(p);
      pose.position.copy(p);
      // Rotate about the bag's own up axis, including at the belt crest
      // and on a tilted hitch. Its underside stays flush with the moving deck.
      if(turned)pose.rotation.set(-pitch,yaw+Math.PI,-roll,'YXZ');
      else pose.rotation.set(pitch,yaw,roll,'YXZ');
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
