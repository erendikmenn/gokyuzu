import { stage } from './city-parts.js';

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

// Keep all three indices of each visible triangle adjacent in draw order.
// Rebuild only from the first changed building. The prefix never references
// unsampled terrain, and shadows see the same compact list as the camera.
// `part` is one run of the tile's buildings with its own index. `budget`
// holds the index bytes left in this frame: once it is spent, a part keeps
// its last complete list, which stays valid, and returns to the queue.
// `part.upto` is the end of the list really drawn. The far silhouette must
// continue from there, not from the building the tile would like to reach.
export function radialCoverage(entry,count,agl,scale,part=entry,budget=null) {
  const {cameraX:x,cameraZ:z,anchors,ends}=entry;
  const g=part.mesh.geometry,attr=g.index,dst=attr.array;
  const from=part.from||0,to=Math.min(count,part.to??ends.length);
  const faces=part.faces||entry.source.faces,offset=from?ends[from-1]:0;
  // An exclusion can be inside the normally permanent 160-building
  // prefix. Once compacted, keep tracking its original indices even if
  // all exclusions disappear as the camera leaves a survey.
  const old=g.userData.visibility,ranks=entry.skylineRanks;
  const revision=entry.exclusionRevision||0;
  const filter=revision>0||old?.filter;
  if(to<=from) {
    g.setDrawRange(0,0);part.shown=0;part.upto=from;
    return 0;
  }
  part.upto=to;
  if(to<=keep&&!filter) {
    g.setDrawRange(0,ends[to-1]-offset);part.shown=to-from;
    return 0;
  }
  if(old&&old.revision===revision&&old.ranks===ranks&&old.n===to&&old.scale===scale&&Math.abs(old.agl-agl)<8&&Math.abs(old.x-x)<12&&Math.abs(old.z-z)<12) {
    g.setDrawRange(0,old.size);part.shown=old.n-from-old.rejected;
    return old.rejected;
  }
  // A changed exclusion is on a runway or a survey: never make it wait.
  // Neither does a list whose prefix was invalidated (n back at `from`), nor
  // one that has yet to take over the towers of a new silhouette.
  if(budget&&budget.left<=0&&old&&old.revision===revision&&old.ranks===ranks&&old.n>from) {
    g.setDrawRange(0,old.size);part.shown=old.n-from-old.rejected;part.upto=old.n;
    budget.waiting++;
    return old.rejected;
  }
  const mask=old?.mask||part.mask||new Uint8Array(entry.capacity),step=bins/ends.length;
  const h2=agl*agl,s2=scale*scale,stable=old?.n??to;
  const begin=filter?from:Math.max(keep,from);
  let first=Infinity,write=(begin?ends[begin-1]:0)-offset,rejected=0,run=-1;
  for(let j=begin;j<to;j++) {
    const dx=anchors[j*3]-x,dz=anchors[j*3+1]-z;
    const tower=ranks&&j<4096&&(ranks[j>>>3]&(1<<(j&7)));
    const distant=j>=keep&&!tower&&dx*dx+dz*dz+h2>cut[(j*step)|0]*s2;
    const off=(distant||(filter&&entry.hidden.has(j)))?1:0;
    if(j>=stable||mask[j-from]!==off) {
      if(first===Infinity)first=write;
      mask[j-from]=off;
    }
    const start=(j?ends[j-1]:0)-offset;
    if(off) {
      if(run>=0) {
        dst.set(faces.subarray(run,start),write);
        write+=start-run;run=-1;
      }
      rejected++;continue;
    }
    if(first===Infinity)write+=ends[j]-offset-start;
    else if(run<0)run=start;
  }
  if(run>=0) {
    const end=ends[to-1]-offset;
    dst.set(faces.subarray(run,end),write);
    write+=end-run;
  }
  g.userData.visibility={mask,ranks,n:to,x,z,agl,scale,rejected,size:write,revision,filter,at:budget?.clock||0};
  g.setDrawRange(0,write);part.shown=to-from-rejected;
  if(first<write) {
    stage(attr,first,write);
    if(budget)budget.left-=(write-first)*dst.BYTES_PER_ELEMENT;
  }
  return rejected;
}

// Buildings [0, held) of a tile are drawn without a gap. If the list of one
// part is still short, hide the parts behind it: their buildings belong to
// the far silhouette until this list has caught up.
export function heldPrefix(parts,n) {
  let held=n,open=true;
  for(const part of parts) {
    if(!open) {
      part.mesh.geometry.setDrawRange(0,0);part.shown=0;
      continue;
    }
    if(part.from>=n)continue;
    if(part.upto<Math.min(n,part.to)){held=part.upto;open=false;}
    else held=Math.max(held,part.upto);
  }
  return held;
}
