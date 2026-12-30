// The old bake used a 14 m centre-line exclusion around generated
// floodlights. An A350 wing sweeps further than that, in particular at
// the A7 return turn and on the 34R connector. Apply the same surveyed
// apron offsets as airports_build.py to older regional packs. Move the
// shaft, spill and both lights together, or leave the entire pack alone.
import positions from '../../data/world/apron-masts.json' with {type:'json'};

export function alignApronMasts(meta,arrays) {
  const rule=positions[meta.icao];
  if(!rule || !rule.origin.every((v,i)=>meta.origin?.[i]===v))return meta;
  const {from:[x,z],to:[east,south]}=rule;
  const pole=meta.props?.find(p=>p.t==='floodlight'&&p.x===x&&p.z===z);
  const pool=meta.floods?.find(([u,v])=>u===x&&v===z);
  if(!pole||!pool)return meta;
  const points=arrays['lights.pos'],type=arrays['lights.type'];
  if(!points||points.length!==3*type?.length)return meta;
  const pair=[];
  for(let i=0;i<type.length;i++){
    const k=i*3;
    if(type[i]!==16&&type[i]!==14)continue;
    // Baked positions are unrounded local metres. Metadata uses cm.
    if(Math.abs(points[k]-x)>.006||Math.abs(points[k+1]-z)>.006)continue;
    if(Math.abs(points[k+2]-(type[i]===16?25:26.4))<.002)pair.push(k);
  }
  if(pair.length!==2||type[pair[0]/3]===type[pair[1]/3])return meta;
  const moved=points.slice();
  for(const k of pair){moved[k]=east;moved[k+1]=south;}
  arrays['lights.pos']=moved;
  return {...meta,
    props:meta.props.map(p=>p===pole?{...p,x:east,z:south}:p),
    floods:meta.floods.map(p=>p===pool?[east,south,...p.slice(2)]:p),
  };
}
