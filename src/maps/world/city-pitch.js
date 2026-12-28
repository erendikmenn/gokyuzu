// tools/geo/city_prep.py:roof_shape and city_mesh.py:pitched_roof.
// Keep the four surveyed corners. Rounding a row house to a rectangle
// would put its eaves through the adjacent building or across a street.
export function roofPitch(flat,top,style) {
  if(flat.length!==8)return;
  const length=(i,j)=>Math.hypot(flat[i]-flat[j],flat[i+1]-flat[j+1]);
  let a=0,b=2,c=4,d=6;
  if(length(a,b)<length(b,c))[a,b,c,d]=[b,c,d,a];
  const width=Math.min(length(a,b),length(c,d)),depth=Math.min(length(a,d),length(b,c));
  if(depth<3||width<4||width>55||depth>28)return;
  for(let i=0;i<8;i+=2) {
    const j=(i+2)%8,k=(i+4)%8;
    const u=flat[j]-flat[i],v=flat[j+1]-flat[i+1],s=flat[k]-flat[j],t=flat[k+1]-flat[j+1];
    if(u*t-v*s<=0||Math.abs(u*s+v*t)>length(i,j)*length(j,k)*.27)return;
  }
  const x=(flat[a]+flat[d])*.5,z=(flat[a+1]+flat[d+1])*.5;
  const X=(flat[b]+flat[c])*.5,Z=(flat[b+1]+flat[c+1])*.5;
  const inset=style.gable?0:Math.min(.4,.46*depth/width);
  const rise=Math.min(top-2.4,style.rise||Math.min(top*.35,depth*.36,3.2));
  if(rise<.38)return;
  const eave=top-rise;
  const p=[x+(X-x)*inset,top,z+(Z-z)*inset],q=[X+(x-X)*inset,top,Z+(z-Z)*inset];
  const corner=i=>[flat[i],eave,flat[i+1]];
  const A=corner(a),B=corner(b),C=corner(c),D=corner(d);
  if(style.pyramid) {
    const center=[(x+X)*.5,top,(z+Z)*.5];
    return {eave,planes:[[A,center,B,A,B],[B,center,C,B,C],[C,center,D,C,D],[D,center,A,D,A]]};
  }
  // Each facet has its own eave. Both triangles on a long slope must
  // address identical texels at the shared diagonal, including skewed lots.
  return {eave,planes:[[A,p,q,A,B],[A,q,B,A,B],[B,q,C,B,C,style.gable],
    [C,q,p,C,D],[C,p,D,C,D],[D,p,A,D,A,style.gable]]};
}
