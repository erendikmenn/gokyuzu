// An aligned regional runway carries the surveyed elevation at both
// thresholds. Interpolate along the physical axis, even when the magnetic
// designator is reciprocal. Off the pavement blend the nearest profiles
// without a step in the grass between parallel strips.
export function regionalGrade(frames,elevation) {
  if(!frames.some(f=>f.ends.some(e=>Number.isFinite(e.elevation)&&e.elevation!==elevation)))return null;
  const axes=frames.map(({ends:[a,b],width,length,dx,dz})=>{
    const start=Number.isFinite(a.elevation)?a.elevation:elevation;
    const end=Number.isFinite(b.elevation)?b.elevation:elevation;
    return {x:a.x,z:a.z,dx,dz,length,half:width/2+24,start,slope:(end-start)/length};
  });
  function height(x,z){
    let total=0,weights=0;
    for(const a of axes){
      const u=x-a.x,v=z-a.z;
      const along=u*a.dx+v*a.dz;
      const s=Math.min(a.length,Math.max(0,along));
      const y=a.start+a.slope*s;
      const edge=Math.max(0,Math.abs(u*a.dz-v*a.dx)-a.half);
      const d2=edge*edge+(along-s)**2;
      if(d2<.001)return y;
      const w=1/(d2*d2);
      weights+=w;
      total+=y*w;
    }
    return total/weights;
  }
  return {axes,height};
}

// All regional surveys currently have six strips or fewer. Reuse these
// small uniform arrays across fields and keep coordinates camera-relative.
export function uploadGrade(uniforms,grade,x,z) {
  const n=uniforms.uGradeCount;
  if(!n)return;
  const bases=uniforms.uGradeBase.value, axes=uniforms.uGradeAxis.value;
  n.value=grade?Math.min(axes.length,grade.axes.length):0;
  for(let i=0;i<n.value;i++){
    const a=grade.axes[i];
    bases[i].set(a.x-x,a.z-z,a.dx,a.dz);
    axes[i].set(a.length,a.half,a.start,a.slope);
  }
}

// Same footprint and weighting as height() above. The early return on
// the pavement preserves both thresholds to float precision.
export const gradeGLSL = `
  uniform int uGradeCount;
  uniform vec4 uGradeBase[6], uGradeAxis[6];
  float surveyGrade(vec2 at) {
    float total=0., weights=0.;
    for(int i=0;i<uGradeCount;i++){
      vec4 b=uGradeBase[i], a=uGradeAxis[i];
      vec2 d=at-b.xy;
      float along=dot(d,b.zw), s=clamp(along,0.,a.x);
      float h=a.z+a.w*s;
      float edge=max(0.,abs(d.x*b.w-d.y*b.z)-a.y);
      float d2=edge*edge+(along-s)*(along-s);
      if(d2<.001)return h;
      float w=1./(d2*d2);
      total+=h*w;
      weights+=w;
    }
    return total/weights;
  }
`;
