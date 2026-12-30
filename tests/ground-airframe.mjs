// Decode the actual exterior triangles in nose-contact coordinates. No
// textures, renderer or network. Keep the hierarchy, including wing flex.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as T from 'three';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';

const read=name=>readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/'+name)));
const create=runInNewContext(read('draco_wasm_wrapper.js')+';DracoDecoderModule',{TextDecoder});
const draco=await create({wasmBinary:read('draco_decoder.wasm')});

export function airframe(file) {
  const bytes=readFileSync(file), json=glbJson(bytes);
  const {contact_nose:nose,engine_2:engine}=nodePositions(json,/^(contact_nose|engine_2)$/);
  const decoder=new draco.Decoder(), tris=[];
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
  const nodes=json.nodes.map(n=>{
    const o=new T.Group();
    o.name=n.name;
    o.userData=n.extras??{};
    if(n.matrix)o.applyMatrix4(new T.Matrix4().fromArray(n.matrix));
    if(n.translation)o.position.fromArray(n.translation);
    if(n.rotation)o.quaternion.fromArray(n.rotation);
    if(n.scale)o.scale.fromArray(n.scale);
    return o;
  });
  const root=new T.Group();
  root.position.fromArray(nose).negate();
  for(const i of json.scenes[json.scene].nodes)root.add(nodes[i]);
  json.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])));
  for(const [i,n] of json.nodes.entries()) {
    if(n.mesh==null)continue;
    for(const p of json.meshes[n.mesh].primitives) {
      const ext=p.extensions.KHR_draco_mesh_compression;
      const view=json.bufferViews[ext.bufferView], start=28+bytes.readUInt32LE(12)+(view.byteOffset||0);
      const mesh=new draco.Mesh(), points=new draco.DracoFloat32Array(), face=new draco.DracoInt32Array();
      assert.ok(decoder.DecodeArrayToMesh(bytes.subarray(start,start+view.byteLength),view.byteLength,mesh).ok());
      const pos=decoder.GetAttributeByUniqueId(mesh,ext.attributes.POSITION);
      assert.ok(decoder.GetAttributeFloatForAllPoints(mesh,pos,points));
      const g=new T.BufferGeometry(), index=new Uint32Array(mesh.num_faces()*3);
      g.setAttribute('position',new T.BufferAttribute(Float32Array.from({length:points.size()},(_,i)=>points.GetValue(i)),3));
      // Door patches must follow the same livery and lighting as the skin.
      if(n.name==='fuselage'||n.name==='belly_fairing')for(const [key,name] of [['NORMAL','normal'],['TEXCOORD_0','uv'],['COLOR_0','color']]){
        if(ext.attributes[key]==null)continue;
        const attr=decoder.GetAttributeByUniqueId(mesh,ext.attributes[key]);
        assert.ok(decoder.GetAttributeFloatForAllPoints(mesh,attr,points));
        const data=Float32Array.from({length:points.size()},(_,i)=>points.GetValue(i));
        g.setAttribute(name,new T.BufferAttribute(data,attr.num_components()));
      }
      for(let j=0;j<mesh.num_faces();j++){
        decoder.GetFaceFromMesh(mesh,j,face);
        for(let k=0;k<3;k++)index[3*j+k]=face.GetValue(k);
      }
      g.setIndex(new T.BufferAttribute(index,1));
      const part=new T.Mesh(g,mat);
      nodes[i].add(part);
      tris.push(part);
      for(const obj of [points,face,mesh])draco.destroy(obj);
    }
  }
  draco.destroy(decoder);
  root.updateMatrixWorld();
  return {root,tris,engine:engine[0],dispose(){for(const m of tris)m.geometry.dispose();mat.dispose();}};
}
