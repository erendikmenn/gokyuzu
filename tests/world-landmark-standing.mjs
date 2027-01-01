// Nothing may hang in the air: every face of a model has to lead down to the
// ground over faces that touch or nearly touch each other.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

/** Boxes around the faces of `id` that no chain of neighbours ties to a face
 * below `ground`. gap: how far apart two neighbours may be, in
 * metres along x, y and z: a cornice stands out from its wall, but a mast has to
 * reach its roof. */
export function floating(id,detail,gap=[1.7,.25,1.7],ground=0) {
  const site=landmarkSites.find(s=>s.id===id),g=landmarkGeometry({...site,bearing:0,sinkM:0,skirtM:0},0,detail);
  const p=g.attributes.position,index=g.index,n=index.count/3,box=new Float32Array(n*6),cells=new Map(),size=5;
  const reach=i=>{const out=[];for(let x=Math.floor((box[i*6]-gap[0])/size);x<=(box[i*6+3]+gap[0])/size;x++)for(let y=Math.floor((box[i*6+1]-gap[1])/size);y<=(box[i*6+4]+gap[1])/size;y++)for(let z=Math.floor((box[i*6+2]-gap[2])/size);z<=(box[i*6+5]+gap[2])/size;z++)out.push(x+','+y+','+z);return out;};
  for(let i=0;i<n;i++) {
    for(let k=0;k<3;k++){const v=[0,1,2].map(j=>p.getComponent(index.getX(i*3+j),k));box[i*6+k]=Math.min(...v);box[i*6+3+k]=Math.max(...v);}
    for(const c of reach(i))if(cells.has(c))cells.get(c).push(i);else cells.set(c,[i]);
  }
  const seen=new Uint8Array(n),list=[];
  for(let i=0;i<n;i++)if(box[i*6+1]<=ground){seen[i]=1;list.push(i);}
  while(list.length) {
    const i=list.pop();
    for(const c of reach(i)) {
      const rest=cells.get(c).filter(j=>!seen[j]);
      cells.set(c,rest);
      for(const j of rest) {
        let near=true;
        for(let k=0;k<3;k++)if(box[j*6+k]>box[i*6+3+k]+gap[k]||box[i*6+k]>box[j*6+3+k]+gap[k]){near=false;break;}
        if(near){seen[j]=1;list.push(j);}
      }
    }
  }
  const out=[];
  for(let i=0;i<n;i++)if(!seen[i])out.push([...box.subarray(i*6,i*6+6)].map(v=>+v.toFixed(1)));
  g.dispose();
  return out;
}

export function checkStanding(...ids) {
  for(const id of ids)for(const detail of [false,true]) {
    const loose=floating(id,detail);
    assert.equal(loose.length,0,id+(detail?' near':' far')+' hangs in the air at '+JSON.stringify(loose[0]));
  }
}
