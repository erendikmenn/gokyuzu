import * as T from 'three';

// A dense z14 tile can need 8 MB of vertices. Split it into runs of whole
// buildings, in rank order, that are sent once and never sent again when
// the aircraft comes closer. Every part has 16-bit indices of its own.
const firstPart=256,partVertices=36000;
// Upload limits for one frame, in bytes.
export const growthBytes=1<<20,indexBytes=300<<10;

const vertexAt=(source,j)=>j?source.anchors[j*3-1]:0;
export const indexAt=(source,j)=>j?source.ends[j-1]:0;

// The end of the part that starts at building `from`. Sizes double, so a
// far tile stays small and a near one needs only a few draw calls.
export function partEnd(source,from) {
  const n=source.ends.length,base=vertexAt(source,from);
  const most=Math.min(n,Math.max(firstPart,from*2));
  let to=Math.min(most,from+1);
  while(to<most&&vertexAt(source,to+1)-base<=partVertices)to++;
  return to;
}

// 25 bytes for each vertex, before the wider layers some D3D11 cards need.
export const partBytes=(source,from,to)=>25*(vertexAt(source,to)-vertexAt(source,from))+2*(indexAt(source,to)-indexAt(source,from));

export function cityPart(source,from,to,device,geometry,material) {
  const start=indexAt(source,from),end=indexAt(source,to),base=vertexAt(source,from),stop=vertexAt(source,to);
  const Index=stop-base<=65535?Uint16Array:Uint32Array;
  // Far skyline blocks never rebuild their index. The others keep one
  // untouched copy to restore a building that comes back into range.
  const faces=new Index(end-start);
  for(let i=start;i<end;i++)faces[i-start]=source.faces[i]-base;
  const g=geometry(source,device,base,stop,source.ranks?faces:faces.slice());
  const mesh=new T.Mesh(g,material);
  mesh.receiveShadow=true;
  const part={mesh,faces,from,to,base,sent:false,upto:from,shown:0,age:0,bytes:g.userData.attributeBytes};
  // Send a new part in the frame that paid for it. Otherwise all parts
  // behind the camera would be sent together at the next turn.
  mesh.frustumCulled=false;
  const position=g.attributes.position;
  position.onUpload(()=>{part.sent=mesh.frustumCulled=true;});
  // The first upload also holds every change staged before it.
  for(const attr of [position,g.index]) {
    const sent=attr.onUploadCallback;
    attr.onUpload(()=>{sent.call(attr);attr.clearUpdateRanges();});
  }
  return part;
}

// WebGPU never reports an upload. Cull a part anyway after a few frames.
export function drawn(part) {
  if(!part.sent&&++part.age>4)part.sent=part.mesh.frustumCulled=true;
}

// Mark moved vertices, given as a range over the whole tile. Three clears
// the ranges on upload. Merge them in case a part is not drawn for a while.
export function moved(parts,from,to) {
  for(const {mesh,base} of parts) {
    const attr=mesh.geometry.attributes.position;
    const lo=Math.max(from-base,0)*3,hi=Math.min(to-base,attr.count)*3;
    if(lo<hi)stage(attr,lo,hi);
  }
}
export function stage(attr,lo,hi) {
  const old=attr.updateRanges[0];
  if(old){lo=Math.min(lo,old.start);hi=Math.max(hi,old.start+old.count);}
  attr.clearUpdateRanges();attr.addUpdateRange(lo,hi-lo);attr.needsUpdate=true;
}
