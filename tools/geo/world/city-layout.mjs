// Optional plain text audit of the actual assembled mesh. Ground-plan
// coordinates and rings stay in the MVT. There is no secondary runtime
// source that could replace a footprint with a hand-sized template.
import { layerName } from '../../../src/maps/world/city-styles.js';

const columns='facade,roof,east_m,south_m,base_m,height_m,seed';
const round=n=>Math.round(n*100)/100||0;
export function layoutCSV({pos,normal,layer,anchors}) {
  const lines=[columns];
  let first=0;
  for(let i=0;i<anchors.length;i+=3) {
    const end=anchors[i+2],roof=layerName(layer[2*first]);
    let wall,base=Infinity,height=-Infinity;
    for(let j=first;j<end;j++) {
      const y=pos[3*j+1];base=Math.min(base,y);height=Math.max(height,y);
      if(!wall&&!normal[3*j+1]) {
        const name=layerName(layer[2*j]);
        if(!name.startsWith('gf_'))wall=name;
      }
    }
    if(!wall||!roof.startsWith('roof_'))throw Error('Missing facade or roof');
    lines.push([wall,roof,round(anchors[i]),round(anchors[i+1]),round(Math.max(0,base)),round(height),layer[2*first+1]].join(','));
    first=end;
  }
  return lines.join('\n')+'\n';
}
