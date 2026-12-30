import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

const up=new Vector3(0,1,0),west=new Vector3(-.91,.34,.23).normalize();
const east=new Vector3(.91,.34,-.23).normalize();
const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
const site=id=>landmarkSites.find(s=>s.id===id);
const layer=(angle,sunDirection,{night=0,cloud=0,shadows=true}={})=>{
  const c=Math.cos(angle),s=Math.sin(angle),group=new Group();
  const utm={fwd(lon,lat) {
    const x=lon*84000,y=lat*111111;
    return [c*x-s*y,s*x+c*y];
  }};
  const model=gameLandmarks(group,utm,night,()=>5,{sunDirection,quality:{cityShadows:shadows},air:{cover:cloud}});
  function move(id) {
    const {lon,lat}=site(id),[x,n]=utm.fwd(lon,lat);
    model.update({x,z:-n,altitudeM:335});
    return group.getObjectByName('world-landmark-'+id);
  }
  return {group,move,dispose:model.dispose};
};

// A grid rotation must not change the baked exposure if the light and scene
// turn together. Surface positions, indices and lamp colours are invariant.
for(const id of ['empire-state','chrysler','us-bank-tower','eiffel','louvre-pyramid']) {
  const a=layer(0,west),b=layer(.62,west.clone().applyAxisAngle(up,.62));
  const m=a.move(id),n=b.move(id);
  assert.ok(m.castShadow&&n.castShadow);
  const colors=mesh=>mesh.geometry.attributes.color.array;
  assert.ok(colors(m).every((v,i)=>Math.abs(v-colors(n)[i])<=1),id+' true bearing');
  a.dispose();b.dispose();
  for(const detail of [false,true]) {
    const A=landmarkGeometry(site(id),0,detail,west),B=landmarkGeometry(site(id),0,detail,east);
    assert.ok(same(A.attributes.position.array,B.attributes.position.array));
    assert.ok(same(A.index.array,B.index.array));
    const l=A.attributes.color.array,r=B.attributes.color.array;
    assert.ok(l.some((v,i)=>v>r[i]+25)&&r.some((v,i)=>v>l[i]+25),id+' opposite lit surfaces');
    const night=landmarkGeometry(site(id),1,detail,west),studio=landmarkGeometry(site(id),1,detail);
    assert.ok(same(night.attributes.color.array,studio.attributes.color.array));
    for(const g of [A,B,night,studio])g.dispose();
  }
}
for(const [options,expected] of [[{},true],[{cloud:1},false],[{shadows:false},false],[{night:1},false]]) {
  const {move,group,dispose}=layer(0,west,options);
  const a=move('empire-state'),b=move('chrysler');
  const batch=group.getObjectByName('world-landmark-manhattan');
  assert.equal(a.castShadow,expected);
  assert.equal(b.castShadow,expected);
  assert.equal(batch.castShadow,expected);
  assert.ok(!a.visible&&!b.visible&&batch.visible);
  dispose();
  assert.equal(group.children.length,0);
}
console.log('PASS landmark daylight, LOD, grid convergence, shared city shadow budget and night lamps');
