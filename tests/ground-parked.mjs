// Exercise the production parking layout and its colliders without a browser
// or a GLTF decoder. The placeholder meshes supply names only. buildProps
// determines every footprint and disposition, just as in a full scene.
import assert from 'node:assert/strict';
import { Group, BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { Colliders, fieldColliders } from '../src/world-sf/colliders.js';
import { buildProps } from '../src/world-sf/airports_props.js';

export async function parkedColliders(site) {
  const meta=site.loaded.reserved;
  const group=new Group();
  for(const name of ['airliner_narrow','airliner_wide','fighter_f16','fighter_f22','heli_uh60']) {
    const m=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
    m.name=name;
    group.add(m);
  }
  const id=site.field.regional, assets='http://localhost/assets/'+id+'/';
  const ctx={terrain:{getHeight:()=>site.airport.elevation},quality:{id:'high',deviceClass:'desktop'},
    assets,map:{id,assets},packs:{},loader:{loadGLTF:async()=>({scene:group.clone()})},
    renderer:{capabilities:{getMaxAnisotropy:()=>8},extensions:{has:()=>false},getContext:()=>({})}};
  const extra=new Colliders();
  const props=await buildProps(meta,ctx,fieldColliders(extra,meta.icao));
  const count=props.items.filter(p=>p.ac).length;
  assert.ok(count>0 && count===meta.stands.filter(p=>p.occ).length,'Every occupied stand must be modelled');
  console.log(meta.icao,count,'parked aircraft');
  return extra;
}
