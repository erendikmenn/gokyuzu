// Checks of whole models, without a renderer: how bright they are after dark
// and whether every part stands on the ground or on another part.
import assert from 'node:assert/strict';
import { Line3, Ray, Triangle, Vector3 } from 'three';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';

const point=new Vector3(),ray=new Ray();
// After dark a landmark is about as bright from a distance as from nearby.
export function glowing(site,detail) {
  const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail),p=night.attributes.position,index=night.index.array;
  const bright=(g,i)=>{const c=g.attributes.color;return .21*c.getX(i)+.72*c.getY(i)+.07*c.getZ(i);};
  let light=0;
  for(let i=0;i<index.length;i+=3) {
    const v=bright(night,index[i]);
    if(v>.05&&Math.abs(v-bright(day,index[i]))>.001)light+=v*new Triangle(...[0,1,2].map(k=>new Vector3().fromBufferAttribute(p,index[i+k]))).getArea();
  }
  day.dispose();night.dispose();
  return light;
}
// Two triangles which cross or come closer than r.
function touch(a,b,r) {
  const corner=(s,t)=>[s.a,s.b,s.c].some(p=>t.closestPointToPoint(p,point).distanceTo(p)<r);
  const through=(s,t)=>[[s.a,s.b],[s.b,s.c],[s.c,s.a]].some(([p,q])=>{
    const l=p.distanceTo(q);ray.set(p,ray.direction.subVectors(q,p).normalize());
    const hit=ray.intersectTriangle(t.a,t.b,t.c,false,point);return !!hit&&hit.distanceTo(p)<=l;
  });
  const edges=t=>[new Line3(t.a,t.b),new Line3(t.b,t.c),new Line3(t.c,t.a)];
  const side=()=>{ const q=edges(b);return edges(a).some(e=>q.some(f=>e.distanceSqToLine3(f)<r*r)); };
  return corner(a,b)||corner(b,a)||through(a,b)||through(b,a)||side();
}
// Nothing hangs in the air: from the ground every part is reached over parts
// which touch, near and far. And no part ends at the ground: what stands on
// it goes down four metres or lies between parts
// which do, for the ground may fall away.
export function floating(site) {
  const deep=-3.9;
  for(const detail of [false,true]) {
    const label=site.id+(detail?' near':' far'),g=landmarkGeometry(site,0,detail),p=g.attributes.position,index=g.index.array,boxes=[];
    for(let i=0;i<index.length;i+=3) {
      const q=[0,1,2].map(k=>[p.getX(index[i+k]),p.getY(index[i+k]),p.getZ(index[i+k])]);
      const low=q.sort((a,b)=>a[1]-b[1]).filter(v=>v[1]<q[0][1]+.05);
      boxes.push([...[0,1,2].flatMap(a=>[Math.min(...q.map(v=>v[a])),Math.max(...q.map(v=>v[a]))]),...[0,2].map(a=>low.reduce((n,v)=>n+v[a]/low.length,0)),new Triangle(...q.map(v=>new Vector3(...v)))]);
    }
    const near=(a,b,r)=>a[0]<b[1]+r&&b[0]<a[1]+r&&a[2]<b[3]+r&&b[2]<a[3]+r&&a[4]<b[5]+r&&b[4]<a[5]+r;
    const reached=boxes.filter(b=>b[2]<=deep),feet=reached.slice(),open=new Set(boxes.filter(b=>b[2]>deep));
    // Triangles by the squares of 6 metres they stand over.
    const grid=new Map(),squares=function*(b,r=0) { for(let i=Math.floor((b[0]-r)/6);i<=(b[1]+r)/6;i++)for(let j=Math.floor((b[4]-r)/6);j<=(b[5]+r)/6;j++)yield i*1000+j; };
    for(const b of open)for(const k of squares(b))grid.has(k)?grid.get(k).push(b):grid.set(k,[b]);
    for(let i=0;i<reached.length&&open.size;i++) {
      const seen=new Set();
      for(const k of squares(reached[i],.5))for(const b of grid.get(k)||[])if(open.has(b)&&!seen.has(b)) {
        seen.add(b);
        if(near(reached[i],b,.5)&&touch(reached[i][8],b[8],.5)) { open.delete(b);reached.push(b); }
      }
    }
    const rest=[...open];
    assert.equal(rest.length,0,label+' has loose parts, at '+rest.slice(0,2).map(b=>b.slice(0,6).map(v=>v.toFixed(1))).join(' | '));
    for(const b of boxes)if(b[2]>deep&&b[2]<.3&&b[3]>b[2]+.3) {
      const [,,,,,,x,z]=b;
      const between=(p,q,u,v)=>feet.some(f=>f[q]<v+.3&&f[q+1]>v-.3&&f[p]<u+.3)&&feet.some(f=>f[q]<v+.3&&f[q+1]>v-.3&&f[p+1]>u-.3);
      assert.ok(feet.some(f=>x>f[0]-.6&&x<f[1]+.6&&z>f[4]-.6&&z<f[5]+.6)||between(0,4,x,z)&&between(4,0,z,x),label+' ends at the ground at '+b.slice(0,6).map(v=>v.toFixed(1)));
    }
    g.dispose();
  }
}
