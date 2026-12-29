import assert from 'node:assert/strict';
import { Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameLandmarks } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close } from './world-landmark-measure.mjs';

// Rounded z14 anchors in the same local plans as the model. Test the full
// replacement mask while the city can load before, or after, the landmark.
const parts={
  'us-bank-tower':[[0,0],[.2,16.6],[-16,.4],[16.5,.5],[.1,-16],[.4,-20.9],[.2,21.1],
    [16.4,16.7],[-16.1,16.4],[16.7,-15.9],[-16.1,-16],[19.2,-13.8]],
  'wilshire-grand':[[-2.4,-10.6],[-.3,10],[1.3,-1.3],[-56.2,32.2]],
  'crypto-arena':[[0,0]],
};

// A fan that bridges a concave recess can keep the correct signed area.
// Require upward triangles and pair every free edge with the actual wall
// below it, at both resolutions of the service deck and terrace.
function checkDecks(id,{index,attributes:{position:p}}) {
  const heights={'us-bank-tower':[8],'wilshire-grand':[26,245,268],'crypto-arena':[14.91,21.01]};
  const point=i=>p.getX(i)+','+p.getZ(i);
  const edge=(a,b)=>point(a)+'/'+point(b);
  for(const y of heights[id]) {
    const here=i=>Math.abs(p.getY(i)-y)<.001;
    const rim=new Set(),walls=new Set();
    for(let i=0;i<index.count;i+=3) {
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      if(!here(a)&&!here(b))continue;
      const edges=[[a,b],[b,c],[c,a]];
      if(!here(a)||!here(b)||!here(c)) {
        if(Math.max(p.getY(a),p.getY(b),p.getY(c))>y+.001)continue;
        for(const [u,v] of edges)if(here(u)&&here(v))walls.add(edge(v,u));
        continue;
      }
      const area=(p.getX(c)-p.getX(a))*(p.getZ(b)-p.getZ(a))-
        (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
      assert.ok(area>0,id+' inverted deck at '+y);
      for(const [u,v] of edges) {
        assert.ok(!rim.has(edge(u,v)),id+' repeated deck edge at '+y);
        if(!rim.delete(edge(v,u)))rim.add(edge(u,v));
      }
    }
    assert.ok(rim.size>=3,id+' missing deck at '+y);
    for(const e of rim)assert.ok(walls.has(e),id+' unsupported deck at '+y+' along '+e);
  }
}

// A central sample or just the vertices of a long edge can miss a dip.
// Walk the entire street perimeter, including both ends of the arena.
function check(site,detail) {
  const root=new Group(),grid=freeGrid(site);
  const angle=.58,c=Math.cos(angle),s=Math.sin(angle);
  assert.ok(grid.restore({...site,x:0,z:0,angle},{...site,x:0,z:0}));
  let grade=0,samples=0;
  const height=(x,z)=>grade*(.067*x-.04*z+2.6*(1-Math.cos(x/25))+1.8*(Math.cos(z/24)-1));
  const layer=gameLandmarks(root,grid,0,(x,z)=>{
    if(Math.hypot(x,z)<175)samples++;
    return 80+height(x,z);
  });
  const bearing=site.bearing*Math.PI/180-angle;
  function checkMask() {
    for(const [u,v] of parts[site.id])assert.ok(layer.excludes(
      u*Math.cos(bearing)-v*Math.sin(bearing),v*Math.cos(bearing)+u*Math.sin(bearing)),
    site.id+' OSM part '+[u,v]);
  }
  checkMask();
  const tick=()=>layer.update({x:0,z:0,altitudeM:detail?100:5600});
  tick();
  const mesh=root.getObjectByName('world-landmark-'+site.id);
  checkDecks(site.id,mesh.geometry);
  const {index,attributes:{position:p}}=mesh.geometry;
  const original=p.array.slice(),edges=[],walls=[];
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i),b=index.getX(i+1),d=index.getX(i+2);
    if(Math.abs(p.getY(a)+1.8)<.001&&Math.abs(p.getY(b)+1.8)<.001)
      edges.push([a,b,d,index.getX(i+5)]);
    if(p.getY(a)<-12&&p.getY(b)<-12)walls.push([a,b]);
  }
  assert.ok(edges.length>12,site.id+' perimeter');
  const lerp=(a,b,t)=>a+(b-a)*t;
  const at=(a,b,t)=>[lerp(p.getX(a),p.getX(b),t),lerp(p.getZ(a),p.getZ(b),t)];
  const key=i=>p.getX(i)+','+p.getZ(i);
  let longest=0,error=0;
  for(let i=0;i<edges.length;i++) {
    const [a,b,d,e]=edges[i],next=edges[(i+1)%edges.length];
    assert.equal(key(b),key(next[0]),site.id+' continuous outer edge');
    assert.equal(key(d),key(next[3]),site.id+' continuous inner edge');
    const dx=p.getX(b)-p.getX(a),dz=p.getZ(b)-p.getZ(a),length=Math.hypot(dx,dz);
    longest=Math.max(longest,length);
    // At each section the bevel must pass through a real wall. A draped
    // outline in front of a gap does not support the building above it.
    for(const t of [.1,.5,.9]) {
      const [x,z]=at(a,b,t),[u,v]=at(e,d,t);
      const side=i=>(p.getX(i)-x)*(v-z)-(p.getZ(i)-z)*(u-x);
      assert.ok(walls.some(([j,k])=>{
        if(side(j)*side(k)>0)return false;
        // Even a 14% downhill grade at the tip must overlap the rigid wall.
        if(p.getY(j)>-Math.hypot(x,z)*.14)return false;
        const normal=(X,Z)=>(X-p.getX(j))*(p.getZ(k)-p.getZ(j))-(Z-p.getZ(j))*(p.getX(k)-p.getX(j));
        return normal(x,z)*normal(u,v)<0;
      }),site.id+' skirt meets wall at '+[x,z]);
    }
  }
  assert.ok(longest<24,site.id+' longest unsupported span '+longest);
  // Refreshing a constant centre must not re-sample the curb every frame.
  const bindings=mesh.geometry.userData.footings.length;
  for(const slope of [1,-1,0]) {
    grade=slope;
    samples=0;
    for(let i=0;i<60;i++)tick();
    assert.equal(samples,60+bindings,site.id+' terrain refresh');
    for(const [a,b,d,e] of edges)for(const [u,v] of [[a,b],[e,d]]) {
      for(let i=0;i<=10;i++) {
        const t=i/10,[x,z]=at(u,v,t),y=lerp(p.getY(u),p.getY(v),t);
        const clearance=y-height(c*x+s*z,c*z-s*x);
        error=Math.max(error,Math.abs(clearance-original[3*u+1]));
        assert.ok(u===a?clearance< -1.4:clearance>.65,site.id+' grade crossing');
      }
    }
    if(site.id==='crypto-arena') {
      let steps=0,jambs=0;
      for(let i=0;i<p.count;i++) {
        const y=original[3*i+1],x=p.getX(i),z=p.getZ(i);
        const ground=height(c*x+s*z,c*z-s*x);
        if(Math.abs(y-.21)<.001||Math.abs(y-.27)<.001||Math.abs(y+.65)<.001) {
          close(p.getY(i)-ground,y,.031,'entry paving follows grade');
          steps++;
        }
        if(Math.abs(y+1.12)<.001) {
          assert.ok(p.getY(i)<ground,'door jamb reaches below the paving');
          jambs++;
        }
        if(Math.abs(y-5.38)<.001)assert.ok(p.getY(i)>ground+1,'door remains visible');
      }
      assert.ok(steps>=32&&(!detail||jambs>=48),'entry paving and doorways');
    }
    if(!slope)for(let i=1;i<p.array.length;i+=3)close(p.array[i],original[i],.031,'grade reset');
  }
  assert.ok(error<.34,site.id+' interpolated grade error '+error);
  checkMask();
  assert.equal(root.children.filter(m=>m.name===mesh.name).length,1,site.id+' single mesh');
  layer.dispose();
  console.log('PASS',site.id,detail?'near':'far',bindings,'samples, longest span',longest.toFixed(2),
    'm, max grade error',error.toFixed(3),'m');
  return bindings;
}

for(const detail of [false,true]) {
  let samples=0;
  for(const id of Object.keys(parts))
    samples+=check(landmarkSites.find(s=>s.id===id),detail);
  assert.ok(samples<=(detail?238:190),'combined LA terrain sample budget '+samples);
}
