import { illuminateEquipment } from './ramp-programs.js';
import * as T from 'three';
import { rad } from './ramp-traffic.js';

// Small diffused work lights for the service equipment only. Do not add
// point lights to the airport scene: changing its light count would cause
// every world and aircraft shader to recompile during a turnaround.
export function workLamps(root) {
  const sources=Array.from({length:4},()=>new T.Vector4(0,0,0,0));
  const lamps=new T.InstancedMesh(new T.BoxGeometry(),
    new T.MeshBasicMaterial({color:0xfff2ce,toneMapped:false}),sources.length);
  lamps.name='apron-work-lights';
  lamps.count=0;
  root.add(lamps);
  const mount=new T.Object3D();
  // Subtract the camera origin in double precision, once for each lamp.
  // The same view-space coordinates illuminate both the stand-local
  // attachments and vehicles whose transforms are in map coordinates.
  const view=new T.Matrix4(), previous=new T.Matrix4(), point=new T.Vector3();
  let dirty=true;
  function aim(renderer,scene,camera){
    if(!lamps.count)return;
    view.multiplyMatrices(camera.matrixWorldInverse,root.matrixWorld);
    if(!dirty && view.equals(previous))return;
    previous.copy(view);
    dirty=false;
    for(let i=0;i<lamps.count;i++){
      point.fromArray(lamps.instanceMatrix.array,16*i+12).applyMatrix4(view);
      sources[i].set(point.x,point.y,point.z,sources[i].w);
    }
  }
  return {
    // Only privately constructed equipment. Never visit the cached GLB.
    apply(group) {
      group.traverse(o=>{
        if(!o.material?.isMeshStandardMaterial)return;
        illuminateEquipment(o.material,sources);
        o.material.onBeforeRender=aim;
      });
    },
    begin(){
      lamps.count=0;
      for(const v of sources)v.w=0;
    },
    add(p,heading,power,width=.19){
      if(lamps.count>=sources.length)return;
      sources[lamps.count].w=power;
      mount.position.copy(p);
      mount.rotation.y=-heading*rad;
      mount.scale.set(width,.055,.076);
      mount.updateMatrix();
      lamps.setMatrixAt(lamps.count++,mount.matrix);
    },
    finish(){
      dirty=true;
      lamps.visible=lamps.count!==0;
      lamps.boundingSphere=null;
      lamps.instanceMatrix.needsUpdate=true;
    },
    dispose(){
      lamps.removeFromParent();
      lamps.geometry.dispose();
      lamps.material.dispose();
      lamps.dispose();
    },
  };
}
