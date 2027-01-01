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

// The infill makes some towns several times as dense, which costs a weak card
// its 60 frames per second. In such a tile it sees the small buildings from
// less far: as many as a tile of 1600 would show, but never fewer than without
// the infill. A quality that sees less far than this already keeps its range.
const weak=new Set(['integrated','entry']),dense=1600;
export function tileScale(scale,{added,ends},deviceClass) {
  if(!added||!weak.has(deviceClass))return scale;
  const most=Math.max(dense,ends.length-added[0]);
  return Math.min(scale,Math.max(1,scale)*Math.pow(most/ends.length,1/power));
}

// How many buildings of the skyline archive the first n of a tile stand for.
// The two lists differ only in a tile with a palace or an underground station
// (city-footprints.js).
export const archived=({places},n)=>places&&n?places[n-1]:n;

// Keep all three indices of each visible triangle adjacent in draw order.
// Rebuild only from the first changed building. The prefix never references
// unsampled terrain, and shadows see the same compact list as the camera.
export function radialCoverage(entry,count,agl,scale) {
  const {cameraX:x,cameraZ:z,mesh,anchors,ends,source}=entry;
  const g=mesh.geometry,attr=g.index,dst=attr.array;
  // An exclusion can be inside the normally permanent 160-building
  // prefix. Once compacted, keep tracking its original indices even if
  // all exclusions disappear as the camera leaves a survey.
  const old=g.userData.visibility,ranks=entry.skylineRanks;
  const revision=entry.exclusionRevision||0;
  const filter=revision>0||old?.filter;
  if(count<=keep&&!filter) {
    g.setDrawRange(0,ends[count-1]);
    return 0;
  }
  if(old&&old.revision===revision&&old.ranks===ranks&&old.n===count&&old.scale===scale&&Math.abs(old.agl-agl)<8&&Math.abs(old.x-x)<12&&Math.abs(old.z-z)<12) {
    g.setDrawRange(0,old.size);
    return old.rejected;
  }
  const mask=old?.mask||new Uint8Array(entry.capacity),step=bins/ends.length;
  const {faces,places}=source;
  const h2=agl*agl,s2=scale*scale,stable=old?.n??count;
  let first=Infinity,write=filter?0:ends[keep-1],rejected=0,run=-1;
  for(let j=filter?0:keep;j<count;j++) {
    const dx=anchors[j*3]-x,dz=anchors[j*3+1]-z;
    const rank=!places?j:places[j]>(j?places[j-1]:0)?places[j]-1:4096;
    const tower=ranks&&rank<4096&&(ranks[rank>>>3]&(1<<(rank&7)));
    const distant=j>=keep&&!tower&&dx*dx+dz*dz+h2>cut[(j*step)|0]*s2;
    const off=(distant||(filter&&entry.hidden.has(j)))?1:0;
    if(j>=stable||mask[j]!==off) {
      if(first===Infinity)first=write;
      mask[j]=off;
    }
    if(off) {
      if(run>=0) {
        const end=ends[j-1];
        dst.set(faces.subarray(run,end),write);
        write+=end-run;run=-1;
      }
      rejected++;continue;
    }
    if(first===Infinity)write+=ends[j]-(j?ends[j-1]:0);
    else if(run<0)run=j?ends[j-1]:0;
  }
  if(run>=0) {
    const end=ends[count-1];
    dst.set(faces.subarray(run,end),write);
    write+=end-run;
  }
  g.userData.visibility={mask,ranks,n:count,x,z,agl,scale,rejected,size:write,revision,filter};
  g.setDrawRange(0,write);
  if(first<write) {
    const r=attr.updateRanges[0];
    first=Math.min(first,r?.start??Infinity);
    const last=Math.max(write,r?r.start+r.count:0);
    attr.clearUpdateRanges();attr.addUpdateRange(first,last-first);attr.needsUpdate=true;
  }
  return rejected;
}
