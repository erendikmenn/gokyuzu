// Geometry is in decreasing order of projected size. A tile knows the
// maximum prefix that can reach the aircraft, but individual footprints
// cross their draw distances independently. This avoids a grid of clearings
// moving from one neighbourhood to the next on approach.
const keep=160,inner=1450,power=2.75;
const bins=16384,cut=new Float32Array(bins+1);
for(let j=1;j<=bins;j++)cut[j]=inner*inner*Math.pow(bins/j,2/power);
cut[0]=Infinity;
export function cityPrefix(total,range) {
  if(range<=inner)return total;
  return Math.min(total,Math.max(keep,Math.ceil(total*Math.pow(inner/range,power))));
}

// Leave the source immutable when the prefix grows or becomes smaller.
// A collapsed index run participates in neither rendering nor shadow maps.
export function radialCoverage(entry,count,agl,scale) {
  if(count<=keep)return 0;
  const {cameraX:x,cameraZ:z,mesh,anchors,ends,source}=entry;
  const g=mesh.geometry,attr=g.index,dst=attr.array;
  const old=g.userData.visibility;
  if(old&&old.n===count&&old.scale===scale&&Math.abs(old.agl-agl)<8&&Math.abs(old.x-x)<12&&Math.abs(old.z-z)<12)
    return old.rejected;
  const mask=old?.mask||new Uint8Array(entry.capacity),step=bins/ends.length;
  const h2=agl*agl,s2=scale*scale;
  let first=Infinity,last=0,rejected=0;
  for(let j=keep;j<count;j++) {
    const dx=anchors[j*3]-x,dz=anchors[j*3+1]-z;
    const off=dx*dx+dz*dz+h2>cut[(j*step)|0]*s2?1:0;
    rejected+=off;
    if(mask[j]===off)continue;
    mask[j]=off;
    const a=ends[j-1],b=ends[j];
    if(off)dst.fill(0,a,b);
    else dst.set(source.faces.subarray(a,b),a);
    first=Math.min(first,a);last=b;
  }
  g.userData.visibility={mask,n:count,x,z,agl,scale,rejected};
  if(last) {
    const r=attr.updateRanges[0];
    first=Math.min(first,r?.start??Infinity);
    last=Math.max(last,r?r.start+r.count:0);
    attr.clearUpdateRanges();attr.addUpdateRange(first,last-first);attr.needsUpdate=true;
  }
  return rejected;
}
