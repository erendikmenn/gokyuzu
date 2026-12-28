// Local geometry probes independent of the renderer, map archive and GPU.
import assert from 'node:assert/strict';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

export function close(actual,expected,tolerance=.01,label='measurement') {
  assert.ok(Math.abs(actual-expected)<=tolerance,label+' expected '+expected+' ± '+tolerance+', got '+actual);
}

export function measure(id,detail=true) {
  const site=landmarkSites.find(s=>s.id===id);
  assert.ok(site,id);
  const g=landmarkGeometry({...site,bearing:0},0,detail);
  g.computeBoundingBox();
  const {min,max}=g.boundingBox, pos=g.attributes.position;
  const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i));
  const mesh=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}));
  const ray=new Raycaster();
  function hit(origin,direction) {
    ray.set(new Vector3(...origin),new Vector3(...direction).normalize());
    return ray.intersectObject(mesh,false)[0]?.point;
  }
  const roof=(x,z)=>hit([x,max.y+10,z],[0,-1,0])?.y;
  const count=predicate=>points.filter(predicate).length;
  function dispose(){ g.dispose(); mesh.material.dispose(); }
  return {site,min,max,points,hit,roof,count,dispose};
}
