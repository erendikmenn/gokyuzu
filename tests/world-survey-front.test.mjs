import assert from 'node:assert/strict';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { surveyFronts,surveyPlan,surveyWall } from '../src/maps/world/city-survey-front.js';
import { named as M } from '../src/maps/world/city-styles.js';

const x=9030,y=9834,extent=4096,records=surveyFronts(x,y,extent);
const span=2027.5476414318698,scale=span/extent;
const wings=[
  [648546847,88,1176.275,[[2933,2474],[2924,2484],[2947,2504],[2956,2494],[2994,2527],[2969,2555],[2864,2463],[2888,2435]]],
  [516718467,92,332.508,[[2933,2474],[2953,2450],[2976,2471],[2947,2504],[2924,2484]]],
].map(([key,height,area,pts])=>{
  const ring=[...pts,pts[0]].map(([x,y])=>({x,y}));
  return {key,height,area,rings:[ring],corners:pts.length,base:0,tags:{render_height:height},zone:'commercial',
    cx:(pts[0][0]-2048)*scale,cz:(pts[0][1]-2048)*scale};
});
assert.equal(surveyFronts(x+1,y,extent),null);
assert.equal(surveyFronts(x,y-1,extent),null);
assert.equal(surveyFronts(x,y,1024),null);
for(const b of wings) {
  for(const change of [{height:b.height+1},{inferred:true},{base:1},{key:b.key+1},{rings:[...b.rings,...b.rings]}])
    assert.equal(surveyPlan(records,{...b,...change},1000),undefined);
  for(const finish of [{painted:true},{material:'glass'}])assert.equal(surveyPlan(records,b,1000,finish),undefined);
  const moved=structuredClone(b);
  moved.rings[0][3].x++;
  assert.equal(surveyPlan(records,moved,1000),undefined);
  for(const spare of [0,1,23,24,25,63,83,84,85,191,211,212,213,223,224,225,1000]){
    const plan=surveyPlan(records,b,spare);
    let cost=0,display=0,veil=0;
    const curtain=new Set();
    for(let i=0;i<b.corners;i++) {
      const e=b.rings[0][i],next=b.rings[0][i+1];
      const length=Math.hypot(next.x-e.x,next.y-e.y)*scale;
      const bounds=[];
      // Rotate this wall only. Check disjoint coverage from the skirt to
      // the parapet, including the two narrow edges beside the screen.
      surveyWall(plan,(a,z,c,Z,nx,nz,bottom,top,u,U,lo,hi,cell,low,high)=>{
        assert.ok(a>=0&&c>a&&c<=length+1e-8&&z===0&&Z===0);
        assert.ok(top>bottom&&bottom>=-10&&top<=b.height);
        assert.ok(U>u&&hi>lo&&low.length===3&&high.length===3);
        for(const [l,r,m,n] of bounds)assert.ok(Math.min(r,c)-Math.max(l,a)<1e-8||Math.min(n,top)<=Math.max(m,bottom));
        bounds.push([a,c,bottom,top]);
        if(cell===M.blank_stucco&&bottom===14&&top===28&&c-a>15) {
          assert.ok(Math.abs(c-a-16)<1e-6);display++;
        }
        if(cell===M.blank_stucco&&bottom===28)veil++;
        if(cell===M.industrial_metal&&bottom===7.5)assert.ok(hi-lo<=3);
        if(cell===M.glass_blue&&length>60&&bottom===7.5&&top>70)curtain.add(u);
      },i,0,0,length,0,0,-127,length,-10,b.height);
      const area=bounds.reduce((sum,[l,r,m,n])=>sum+(r-l)*(n-m),0);
      assert.ok(Math.abs(area-length*(b.height+10))<1e-6);
      cost+=4*(bounds.length-1);
    }
    assert.ok(cost<=spare,'complete wings stay within the shared per-tile budget');
    if(spare===0)assert.equal(cost,0);
    if(spare===1000&&b.height===88){assert.equal(curtain.size,11);assert.equal(veil,1);assert.equal(display,1);}
  }
}
const input={lat:-33.9160131,x,y,size:768,cityProfile:'high'};
for(const profile of ['high','medium','low','software']){
  const mesh=makeCityMesh(wings,{road:()=>0},{...input,cityProfile:profile},span,extent);
  assert.equal(mesh.ends.length,2);
  assert.ok(mesh.faces.length%3===0&&Math.max(...mesh.faces)<mesh.pos.length/3);
  assert.equal(mesh.layer.length,2*mesh.pos.length/3);
  assert.ok(mesh.pos.every(Number.isFinite));
  assert.ok(Math.max(...mesh.pos.filter((_,i)=>i%3===1))===92);
}
