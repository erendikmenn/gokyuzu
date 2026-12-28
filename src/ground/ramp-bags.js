import * as T from 'three';
import { rampGeometry } from './ramp-fleet.js';

// One shell per construction, one shared hardware pass. Keeping the fittings
// separate lets a case change colour without tinting its tyres or paper tag.
const black=0x212633, webbing=0x323749, steel=0xaab4be, half=Math.PI/2;
const capacity=16, height=.312;
const styles=[
  [0x338bd0,1,1,1], [0xef5523,.93,.96,1], [0x19b6a5,.98,1,.97],
  [0xeaae33,1,.95,.94], [0xb04f88,.92,1.04,1], [0x58834e,.95,.98,.94],
  [0x465775,.93,1.02,.96], [0xc4b6a0,1,1,1],
];

function shell(soft) {
  const {rounded,box,finish}=rampGeometry();
  // Origin on the broad face resting on the rollers. Z runs lengthwise.
  rounded(0xd8dade,0,.077,0,.468,.154,.636,.056);
  rounded(0xffffff,0,soft ? .212 : .23,0,.468,soft ? .107 : .142,.636,soft ? .052 : .046);
  if (soft) {
    rounded(0xe7e9ef,0,.277,.005,.391,.064,.496,.031);
    for (const z of [-.112,.143]) {
      box(0x9b9da7,0,.309,z,.35,.004,.018);
      box(0xffffff,0,.311,z-.012,.35,.002,.007);
    }
  } else {
    // Shallow ribs catch the low sun without increasing the stack height.
    for (let i=-2;i<=2;i++) {
      const x=i*.072;
      box(0xf1f7ff,x,.304,0,.022,.01,.485);
      box(0xbac2c8,x+.014,.302,0,.006,.004,.473);
    }
  }
  return finish();
}

function hardware() {
  const {rounded,box,shape,finish}=rampGeometry();
  const tyre=new T.CylinderGeometry(.031,.031,.034,8).rotateZ(half);
  const hub=new T.CylinderGeometry(.015,.015,.038,8).rotateZ(half);
  // Zipper and recessed pulls, a webbing strap, clasp and a folded side grip.
  rounded(black,0,.156,0,.47,.018,.634,.008);
  for(const s of [-1,1]) {
    const x=s*.234;
    box(webbing,x,.154,.115,.009,.246,.045);
    box(steel,x,.142,-.114,.013,.026,.066);
    box(black,x,.158,-.06,.022,.035,.04);
    box(black,.247,.158,s*.069,.037,.036,.036);
    // The tow handle is stowed between its aluminium sliders.
    box(black,s*.057,.123,.316,.036,.074,.027);
    box(steel,s*.057,.123,.333,.016,.021,.036);
    for (const y of [.061,.229]) {
      box(black,s*.165,y,-.312,.074,.061,.044);
      shape(tyre,black,s*.165,y,-.346,1,1,1);
      shape(hub,steel,s*.165,y,-.346,1,1,1);
    }
  }
  tyre.dispose();hub.dispose();
  box(black,.262,.158,0,.024,.031,.145);
  box(black,0,.123,.352,.165,.034,.028);
  // Recess the clasp and label under the stacking plane. A second
  // case rests on the fabric and ribs without swallowing the buckle.
  box(webbing,0,.306,.115,.383,.008,.045);
  for(const s of [-1,1])
    box(webbing,s*.211,.282,.115,.074,.011,.045,0,0,-s*.74);
  box(black,.087,.308,.115,.058,.006,.052);
  box(steel,.087,.3114,.115,.042,.001,.036);
  box(0xfff4df,-.09,.308,-.145,.081,.005,.173);
  box(0xe86a25,-.09,.311,-.214,.081,.0015,.03);
  for(let i=0;i<5;i++)box(black,-.09,.311,-.146+i*.012,.066,.0015,i%2 ? .008 : .004);
  return finish();
}

export function baggage(root) {
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.08});
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
  const parts=[shell(false),shell(true),hardware()].map((g,i)=>{
    const mesh=new T.InstancedMesh(g,i===1?fabric:material,capacity);
    mesh.name=['baggage-shell','baggage-fabric','baggage-fittings'][i];
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.visible=false; mesh.count=0;
    // setColorAt lazily changes the shader variant. Prepare that attribute
    // on the two dyed shells before prewarm, never on the uncoloured trim.
    if (i<2) mesh.setColorAt(0,new T.Color());
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  });
  const pose=new T.Object3D(), tint=new T.Color();
  const style=id=>styles[(id*3+Math.floor(id/8))%styles.length];
  // Beyond the service area even the widest label is about one pixel.
  // Keep the coloured shells and their shadows, cull the entire hardware
  // pass. The nested group keeps the stand-local instance matrices intact.
  const detail=new T.Group(), lod=new T.LOD();
  detail.add(parts[2]);
  lod.addLevel(detail,0);
  lod.addLevel(new T.Group(),105,.15);
  root.add(lod);
  return {
    capacity,
    locate(cart){
      lod.position.copy(cart);
      detail.position.copy(cart).negate();
    },
    stackHeight(id) { return style(id)[2]*height; },
    place(id,p,yaw,pitch=0) {
      const [colour,w,h,d]=style(id);
      pose.position.copy(p);
      pose.rotation.set(pitch,yaw,0,'YXZ');
      pose.scale.set(w,h,d*.88);
      pose.updateMatrix();
      const solid=parts[id%3===1?1:0];
      solid.setColorAt(solid.count,tint.setHex(colour));
      solid.setMatrixAt(solid.count++,pose.matrix);
      parts[2].setMatrixAt(parts[2].count++,pose.matrix);
    },
    begin() { for(const m of parts)m.count=0; },
    finish() {
      for(const m of parts) {
        m.visible=!!m.count;
        if(!m.visible)continue;
        m.boundingSphere=null;
        m.instanceMatrix.needsUpdate=true;
        if(m.instanceColor)m.instanceColor.needsUpdate=true;
      }
    },
    dispose() {
      lod.removeFromParent();
      for(const m of parts){m.removeFromParent();m.dispose();m.geometry.dispose();}
      material.dispose();fabric.dispose();
    },
  };
}
