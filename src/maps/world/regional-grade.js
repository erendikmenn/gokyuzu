// An aligned regional runway carries the surveyed elevation at both
// thresholds. Interpolate along the physical axis, even when the magnetic
// designator is reciprocal. Off the pavement blend the nearest profiles
// without a step in the grass between parallel strips.
const level=(a,d)=>a.start+a.slope*Math.min(a.length,Math.max(0,d));

// Mirror tools/geo/tr/cells.py crossing(). Each intersecting regional
// survey has at most one non-level crossing. The short strip follows
// the longer one at that point, fading back over 450 m on either side.
function crossing(axes){
  const order=axes.map((_,i)=>i).sort((i,j)=>axes[j].length-axes[i].length);
  let bend;
  for(let k=1;k<order.length;k++)for(let j=0;j<k;j++){
    const i=order[k],a=axes[i],b=axes[order[j]];
    const det=a.dx*b.dz-a.dz*b.dx;
    if(Math.abs(det)<.05)continue;
    const u=b.x-a.x,v=b.z-a.z;
    const at=(u*b.dz-v*b.dx)/det,other=(u*a.dz-v*a.dx)/det;
    if(at<=-.03*a.length||at>=1.03*a.length||other<=-.03*b.length||other>=1.03*b.length)continue;
    const step=level(b,other)-level(a,at);
    if(Math.abs(step)>Math.abs(bend?.step??.001))bend={i,at,step};
  }
  return bend;
}

export function regionalGrade(frames,elevation) {
  if(!frames.some(f=>f.ends.some(e=>Number.isFinite(e.elevation)&&e.elevation!==elevation)))return null;
  const axes=frames.map(({ends:[a,b],width,length,dx,dz})=>{
    const start=Number.isFinite(a.elevation)?a.elevation:elevation;
    const end=Number.isFinite(b.elevation)?b.elevation:elevation;
    return {x:a.x,z:a.z,dx,dz,length,half:width/2+24,start,slope:(end-start)/length};
  });
  const bend=crossing(axes);
  function height(x,z){
    let total=0,weights=0;
    for(let i=0;i<axes.length;i++){
      const a=axes[i];
      const u=x-a.x,v=z-a.z;
      const along=u*a.dx+v*a.dz;
      const s=Math.min(a.length,Math.max(0,along));
      let y=a.start+a.slope*s;
      const side=Math.abs(u*a.dz-v*a.dx);
      let w;
      if(bend){
        // Match the baked shoulder where two plates meet. A nearest-axis
        // selection here would make a step across a real taxi path.
        if(i===bend.i){
          const t=Math.max(0,1-Math.abs(along-bend.at)/450);
          y+=bend.step*t*t*(3-2*t);
        }
        const d=Math.hypot(Math.max(0,side-a.half-18),Math.max(0,Math.abs(along-s)-115));
        const q=1+d/11;
        w=1/(q*q*q*q);
      }else{
        const edge=Math.max(0,side-a.half);
        const d2=edge*edge+(along-s)**2;
        if(d2<.001)return y;
        w=1/(d2*d2);
      }
      weights+=w;
      total+=y*w;
    }
    return total/weights;
  }
  return {axes,height,bend};
}

// All regional surveys currently have six strips or fewer. Reuse these
// small uniform arrays across fields and keep coordinates camera-relative.
export function uploadGrade(uniforms,grade,x,z) {
  const n=uniforms.uGradeCount;
  if(!n)return;
  const bases=uniforms.uGradeBase.value, axes=uniforms.uGradeAxis.value;
  const bend=grade?.bend;
  uniforms.uGradeBend.value.set(bend?.i??-1,bend?.at??0,bend?.step??0);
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
  uniform vec3 uGradeBend;
  uniform vec4 uGradeBase[6], uGradeAxis[6];
  float surveyGrade(vec2 at) {
    float total=0., weights=0.;
    for(int i=0;i<uGradeCount;i++){
      vec4 b=uGradeBase[i], a=uGradeAxis[i];
      vec2 d=at-b.xy;
      float along=dot(d,b.zw), s=clamp(along,0.,a.x);
      float h=a.z+a.w*s;
      float side=abs(d.x*b.w-d.y*b.z), w;
      if(uGradeBend.x>=0.){
        if(i==int(uGradeBend.x))h+=uGradeBend.z*(1.-smoothstep(0.,450.,abs(along-uGradeBend.y)));
        float gap=length(max(vec2(0.),vec2(side-a.y-18.,abs(along-s)-115.)));
        float q=1.+gap/11.;
        w=1./(q*q*q*q);
      }else{
        float edge=max(0.,side-a.y);
        float d2=edge*edge+(along-s)*(along-s);
        if(d2<.001)return h;
        w=1./(d2*d2);
      }
      total+=h*w;
      weights+=w;
    }
    return total/weights;
  }
`;
