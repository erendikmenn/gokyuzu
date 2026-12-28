import * as T from 'three';

// The parked fleet and its preflight stand-ins must link exactly the
// same lamp calculation, including the view-space source array.
export function illuminateEquipment(material,sources) {
  function light(shader){
    shader.uniforms.apronLamp={value:sources};
    shader.fragmentShader='uniform vec4 apronLamp[4];\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>',`#include <lights_fragment_end>
      float rampIrradiance = 0.;
      for(int l=0;l<4;l++){
        vec4 lamp=apronLamp[l];
        if(lamp.w<=0.)continue;
        vec3 delta=lamp.xyz+vViewPosition;
        float d2=max(dot(delta,delta),.001);
        float cosL=max(0.,dot(delta,normal)*inversesqrt(d2));
        rampIrradiance+=lamp.w*(.24+.76*cosL)/(2.25+d2);
      }
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.958,.87)*min(rampIrradiance,.44);
    `);
  }
  material.onBeforeCompile=light;
  material.customProgramCacheKey=()=>'apron-work-lamps';
}

// No vehicle models, movement code or lighting rig in the world loader.
// Use the same empty geometry as the airport shaders. The colour
// attribute is per instance on the attachments, per vertex on the cabs.
export function rampPrograms(geometry) {
  const sources=Array.from({length:4},()=>new T.Vector4(0,0,0,0));
  const attachments=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({roughness:.68}),0);
  attachments.instanceColor=new T.InstancedBufferAttribute(new Float32Array(0),3);
  const cab=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true}));
  // The low-detail GLB keeps its original unmodified material.
  const distant=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true}));
  illuminateEquipment(attachments.material,sources);
  illuminateEquipment(cab.material,sources);
  for(const mesh of [attachments,cab,distant])mesh.castShadow=mesh.receiveShadow=true;
  return [attachments,cab,distant];
}
