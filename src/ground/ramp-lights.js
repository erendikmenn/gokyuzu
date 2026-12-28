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
  function light(shader){
    shader.uniforms.apronLamp={value:sources};
    shader.fragmentShader='uniform vec4 apronLamp[4];\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>',`#include <lights_fragment_end>
      float rampIrradiance = 0.;
      for(int l=0;l<4;l++){
        vec4 lamp=apronLamp[l];
        if(lamp.w<=0.)continue;
        vec3 delta=(viewMatrix*vec4(lamp.xyz,1.)).xyz+vViewPosition;
        float d2=max(dot(delta,delta),.001);
        float cosL=max(0.,dot(delta,normal)*inversesqrt(d2));
        rampIrradiance+=lamp.w*(.24+.76*cosL)/(2.25+d2);
      }
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.958,.87)*min(rampIrradiance,.44);
    `);
  }
  return {
    // Only privately constructed equipment. Never visit the cached GLB.
    apply(group) {
      group.traverse(o=>{
        if(!o.material?.isMeshStandardMaterial)return;
        o.material.onBeforeCompile=light;
        o.material.customProgramCacheKey=()=>'apron-work-lamps';
      });
    },
    begin(){
      lamps.count=0;
      for(const v of sources)v.w=0;
    },
    add(p,heading,power,width=.19){
      if(lamps.count>=sources.length)return;
      sources[lamps.count].set(p.x,p.y,p.z,power);
      mount.position.copy(p);
      mount.rotation.y=-heading*rad;
      mount.scale.set(width,.055,.076);
      mount.updateMatrix();
      lamps.setMatrixAt(lamps.count++,mount.matrix);
    },
    finish(){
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
