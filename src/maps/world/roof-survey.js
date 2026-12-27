import * as T from 'three';
import { paris } from './surveys.js';

// Sample the same photograph on the roofs as on the road. No per-building
// texture or duplicate atlas. Keep metres small at distant route endpoints.
export function roofSurvey(utm,uniforms,night) {
  if(!uniforms || night || !utm.fwd)return null;
  const [x,n]=utm.fwd(paris.lon,paris.lat);
  const [a,b]=utm.fwd(paris.lon+.0001,paris.lat);
  const theta=Math.atan2(b-n,a-x);
  const basis=new T.Vector4(x,-n,Math.cos(theta)/paris.span,Math.sin(theta)/paris.span);
  return (s,roof)=>{
    s.uniforms.uSite={value:basis};
    for(const key of ['uLagoon','uLagoonBlend','uLagoonOrigin'])s.uniforms[key]=uniforms[key];
    s.vertexShader='uniform vec4 uSite; varying vec2 vSurvey;\n'+s.vertexShader.replace('#include <project_vertex>',`
      vec2 deltaSite=modelMatrix[3].xz-uSite.xy+(mat3(modelMatrix)*transformed).xz;
      vSurvey=vec2(.5)+mat2(uSite.z,uSite.w,-uSite.w,uSite.z)*deltaSite;
      #include <project_vertex>`);
    s.fragmentShader='uniform sampler2D uLagoon; uniform float uLagoonBlend; uniform vec2 uLagoonOrigin; varying vec2 vSurvey;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      if(uLagoonOrigin.x == -5. && uLagoonBlend>0.) {
        vec2 border=min(vSurvey,1.-vSurvey);
        float alpha=uLagoonBlend*smoothstep(.01,.1,min(border.x,border.y));
        vec3 shot=texture2D(uLagoon,vSurvey).rgb;
        float value=dot(shot,vec3(.22,.68,.10));
        vec3 zinc=vec3(.15,.167,.19)*(.76+clamp(value,.0,.7));
        vec3 actual=mix(zinc,shot, .81);
        vec3 facade=outgoingLight*vec3(.71,.73,.75)*(.80+.38*min(1.,value*3.));
        outgoingLight=mix(outgoingLight,${roof} ? actual : facade,alpha);
      }
      #include <opaque_fragment>`);
  };
}
