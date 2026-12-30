// Offline z14 checks. Exercise the compressed archive and actual worker
// transfer, using local survey heights instead of a browser or GPU.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import * as T from 'three';
import { available, archiveTile, relief } from './world-bridge-archive.mjs';
import { bridgePaths } from '../src/maps/world/bridge-paths.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { bridgeLimits, FOOT, SPAN, STATION } from '../src/maps/world/bridge-format.js';

if(!available) {
  console.log('SKIP World bridge archive unavailable');
  process.exit(0);
}

function paths(x,y) {
  const t=archiveTile(x,y);
  return bridgePaths(gunzipSync(t.bytes),t);
}

assert.ok(paths(10757,6903).some(r=>r.kind==='road' && Math.abs(r.length-13)<1));
assert.ok(paths(8169,5450).some(r=>r.kind==='road' && r.width===5 && r.length>1000));
console.log('PASS explicit raceway and guided bus overpasses from the local archive');

const iena=paths(8296,5636);
assert.ok(!iena.some(r=>r.wet && Math.abs(r.length-156)<3),'Pont d’Iéna has its own five arches');
assert.ok(iena.some(r=>r.wet && r.length>180),'neighbouring Seine bridges remain');
for(const y of [9830,9831]) {
  const routes=paths(15073,y);
  const center=routes.filter(r=>r.points.some(p=>Math.hypot(p.x-539,p.z-(y===9830?1027:-1002))<180));
  assert.equal(center.length,0,'Sydney Harbour is already modelled on both sides of the seam');
  assert.ok(routes.length>10);
}
console.log('PASS local archive Pont d’Iéna and Sydney Harbour exclusions');

const seine=[...paths(8298,5636),...paths(8299,5636)];
for(const [name,positions] of [['Pont Louis-Philippe',[32,67]],['Pont Notre-Dame',[23,88]],
  ['Pont de la Tournelle',[5,86]],['Pont Saint-Louis',[]]]) {
  const route=seine.find(r=>r.seine?.name===name);
  assert.ok(route,name);
  assert.equal(route.seine.piers.length,positions.length);
  for(const [i,s] of positions.entries())assert.ok(Math.abs(route.seine.piers[i]-s)<2,name+' cutwater');
}
console.log('PASS opposing Seine pier outlines, including one unobstructed Saint-Louis span');

const ny=paths(4824,6160);
const waterfront=ny.find(r=>r.kind==='road' && r.level===1 && r.length>860 && r.length<880);
assert.ok(waterfront && waterfront.piers.length>=10,'waterfront viaduct supports avoid the parallel streets');
console.log('PASS waterfront viaduct carries the road past the cycleway and parallel streets');
for(const [name,expected,tall] of [['Brooklyn Bridge',486,83],['Manhattan Bridge',446,102]]) {
  const sites=ny.filter(r=>r.suspension?.name===name);
  assert.equal(sites.length,1,'one mapped '+name);
  const {a,b,blocks}=sites[0].suspension;
  assert.ok(Math.abs(b.s-a.s-expected)<3);
  assert.ok(a.height===tall && b.height===tall);
  const main=blocks.filter(k=>!k.wing);
  assert.equal(main.length,2);
  assert.ok(main[0].hi<a.s && main[1].lo>b.s,'the survey places both anchorages outside the water span');
}
assert.equal(ny.filter(r=>r.wet&&r.length>500).length,2,'two crossings, not separate subway and sidewalk decks');
console.log('PASS two named East River spans and four measured tower footprints');

const worker=new Worker(new URL('world-bridge-worker.mjs',import.meta.url));
let serial=0;
async function read(x,y,night=false,cityProfile='high') {
  const t=archiveTile(x,y),id=++serial;
  const city=x===4824 && y===6160 && cityProfile==='high';
  worker.postMessage({...t,id,night,cityProfile,city,size:night?512:768,bridges:true},[t.bytes]);
  const [reply]=await once(worker,'message');
  assert.equal(reply.id,id);
  assert.ok(reply.transferred && !reply.counts.bridgeFailed && reply.bridges);
  return {t,g:reply.bridges,city:reply.city,cityProfile};
}

function scene({t,g,cityProfile},lon,lat) {
  const group=new T.Group(),stats={},point={lon,lat,x:0,z:0,altitudeM:250};
  const utm=freeGrid(point),height=relief(lon,lat,utm);
  const quality=cityProfile==='software'?{deviceClass:'software'}:{id:cityProfile};
  const layer=gameBridges(group,utm,height,stats,{},{quality});
  layer.install({...t,slot:0},g);
  for(let j=0;j<16;j++)layer.update(point,.016);
  group.updateMatrixWorld(true);
  const mesh=group.getObjectByName('world-bridges');
  assert.ok(mesh.visible && stats.bridgeDrawCalls===1);
  const at=i=>new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,i).applyMatrix4(mesh.matrixWorld);
  return {at,layer,height,stats,point,mesh};
}

try {
  const paris=await read(8299,5636);
  const {g}=paris;
  assert.ok(g.spans.length>=6*SPAN);
  for(const name of ['Pont Marie','Pont de la Tournelle','Pont Louis-Philippe']) {
    const r=seine.find(q=>q.seine?.name===name);
    const [a,b]=r.points,u=(b.x-a.x)/r.length,v=(b.z-a.z)/r.length;
    for(const s of r.seine.piers)for(const sign of [-1,1]) {
      let tip,outer=0;
      for(const q of r.outline.ring) {
        const x=q.x-a.x,z=q.z-a.z,d=sign*(z*u-x*v);
        if(Math.abs(x*u+z*v-s)>5.6 || d<=outer)continue;
        outer=d;tip=q;
      }
      assert.ok(tip&&outer>r.width/2+1);
      assert.ok(g.position.some((x,i)=>i%3===0 && g.position[i+1]===FOOT &&
        Math.hypot(x-tip.x,g.position[i+2]-tip.z)<.002),name+' cutwater tip follows its actual surveyed corner');
    }
  }
  console.log('PASS measured opposing cutwater tips on three Seine structures');
  const {at,height,layer}=scene(paris,2.35277,48.85276);
  const dark=(await read(8299,5636,true,'software')).g;
  let matched=0;
  for(let i=0;i<g.spans.length;i+=SPAN) {
    const from=g.spans[i+8]*STATION,end=g.spans[i+9]*STATION;
    const middle=(from+end-STATION)/2;
    if(!Number.isInteger(middle/STATION))continue;
    const j=g.stations[middle-1],p=at(j),q=at(j+1);
    if(Math.hypot((p.x+q.x)/2,(p.z+q.z)/2)>2)continue;
    matched++;
    assert.ok(Math.abs(p.distanceTo(q)-14.2)<.8,'width from the mapped Saint-Louis envelope');
    const y=height(0,0);
    assert.ok(y>24&&y<28 && p.y>y+4 && p.y<y+11);
    assert.ok((end-from)/STATION>=27,'space the steel parapet posts at most three metres apart');
    const n=dark.spans.findIndex((v,j)=>j%SPAN===0&&Math.hypot(v-g.spans[i],dark.spans[j+1]-g.spans[i+1])<.1);
    assert.ok(n>=0);
    const low=dark.spans[n+8]*STATION,high=dark.spans[n+9]*STATION;
    let lit=0;
    for(let k=low;k<high;k+=STATION) {
      const a=k?dark.stations[k-1]:0,b=dark.stations[k+4];
      let lamps=0;
      for(let v=a;v<b;v++)if(dark.color[3*v]===255)lamps++;
      if(lamps) {
        assert.ok(k>low&&k<high-STATION,'no free-standing lights across the quay junction');
        assert.equal(lamps,8,'two small lights along the steel parapets');
        lit++;
      }
    }
    assert.equal(lit,7,'six intervals of light on the 70 m span');
    const a0=at(from?g.stations[from-1]:0);
    const a1=at(g.stations[end-STATION-1]);
    assert.ok(a0.distanceTo(a1)>99&&a0.distanceTo(a1)<104,'the island ramp reaches the verified paved continuation');
    const bank0=g.stations[from+STATION-1],bank1=g.stations[end-2*STATION-1];
    assert.ok(Math.abs(at(bank0).distanceTo(at(bank1))-70.4)<.3,'keep the measured girder length');
    for(const k of [bank0,bank1])assert.ok(at(k+2).y>y+2,'both girder ends sit above the river datum');
    let prev;
    for(let j=from;j<end;j+=STATION) {
      const k=j?g.stations[j-1]:0,point=at(k).lerp(at(k+1),.5);
      if(prev)assert.ok(Math.abs(point.y-prev.y)<point.distanceTo(prev)*.10,'a shallow Saint-Louis deck and landings');
      prev=point;
    }
    for(const k of [from,end-STATION]) {
      const j=k?g.stations[k-1]:0;
      const a=at(j).lerp(at(j+1),.5);
      assert.ok(Math.abs(a.y-height(a.x,a.z))<.6,'both banks meet the relief');
    }
  }
  assert.equal(matched,1,'exactly one deck crosses Pont Saint-Louis');
  const south=await read(8299,5637);
  layer.install({...south.t,slot:1},south.g);
  for(let i=0;i<16;i++)layer.update({x:0,z:0,altitudeM:120},.1);
  function shore(plan,side) {
    const s=plan.stations;
    for(let i=0;i<s.length;i+=STATION) {
      if(Math.abs(s[i]+507)<1 && Math.abs(s[i+1]-804*side)<1)return i?s[i-1]:0;
    }
    assert.fail('Tournelle shore missing');
  }
  const north=shore(g,1),other=bridgeLimits('high').vertices+shore(south.g,-1);
  for(let i=0;i<4;i++)assert.ok(at(north+i).distanceTo(at(other+i))<.003,'a continuous Tournelle joint');
  const shorePoint=at(north).lerp(at(north+1),.5);
  const near=paths(8299,5637).find(r=>r.end.seam && Math.abs(r.points.at(-1).x+507)<1);
  assert.ok(near.start.approach,'the southern road continues another 24 m');
  const s=south.g.stations;
  const row=s.findIndex((x,i)=>i%STATION===0&&Math.hypot(x-near.start.approach.x,s[i+1]-near.start.approach.z)<.2);
  assert.ok(row>=0);
  const v=bridgeLimits('high').vertices+(row?s[row-1]:0);
  const tip=at(v).lerp(at(v+1),.5);
  assert.ok(Math.abs(tip.y-height(tip.x,tip.z))<.5,'the mapped ramp lands at grade');
  assert.ok(shorePoint.distanceTo(tip)>35 && Math.abs(shorePoint.y-tip.y)<1,'no hump on the short shore fragment');
  console.log('PASS Pont de la Tournelle across two z14 surveys');
  layer.dispose();
  for(const profile of ['software','low','medium','high']) {
    const tile=await read(4824,6160,profile==='low',profile);
    const {g}=tile;
    assert.equal(g.footprints?.length,24,'four towers, four anchorage blocks and four flanking walls');
    function fixedEnds(plan) {
      let n=0;
      for(let i=0;i<plan.spans.length;i+=SPAN)if(plan.spans[i+10]>=0||plan.spans[i+11]>=0)n++;
      return n;
    }
    assert.equal(fixedEnds(g),10,'retain the ten land connectors on '+profile);
    if(profile==='software') {
      const night=(await read(4824,6160,true,profile)).g;
      assert.equal(fixedEnds(night),10);
      assert.ok(night.spans.length/SPAN>=ny.length/2,'leave room for at least half of the East River corridors');
    }
    else assert.equal(g.spans.length/SPAN,ny.length,'all admitted East River routes on '+profile);
    const view=scene(tile,-73.99637,40.70569);
    const limit=bridgeLimits(profile);
    assert.equal(view.mesh.geometry.attributes.position.count,25*limit.vertices);
    for(const altitudeM of [80,3100,5200,250]) {
      view.layer.update({...view.point,altitudeM},.05);
      const drawn=view.mesh.geometry.drawRange.count;
      assert.ok(drawn<=limit.triangles*3);
      if(altitudeM===5200) {
        assert.equal(drawn,0);
        continue;
      }
      const visible=new Set(view.mesh.geometry.index.array.subarray(0,drawn));
      for(let i=0;i<g.spans.length;i+=SPAN)if(g.spans[i+3]===3 || g.spans[i+10]>=0 || g.spans[i+11]>=0) {
        for(let k=g.spans[i+4];k<g.spans[i+5];k++)assert.ok(visible.has(g.index[k]),
          'complete two suspension spans and their ramps at '+altitudeM+' m on '+profile);
      }
    }
    const grid=freeGrid(view.point);
    for(const [lon,lat] of [[-73.998335,40.707269],[-73.994355,40.704103],
      [-73.991490,40.708812],[-73.989436,40.705116]]) {
      const [x,n]=grid.fwd(lon,lat);
      assert.ok(view.layer.excludes(x,-n),'supersede the solid city extrusion at the confirmed tower');
      assert.ok(!view.layer.excludes(x+25,-n),'keep neighbouring buildings');
    }
    assert.equal(view.stats.bridgeDrawCalls,1);
    if(profile==='high') {
      const {anchors,pos}=tile.city;
      const lon=(tile.t.x+.5)*360/16384-180,lat=tile.t.lat;
      const [x0,n0]=grid.fwd(lon,lat),[a,b,c,d]=surfaceFrame(grid,lon,lat);
      const replaced=[];
      for(let i=0;i<anchors.length;i+=3) {
        const x=x0+a*anchors[i]+c*anchors[i+1],z=-n0+b*anchors[i]+d*anchors[i+1];
        if(!view.layer.excludes(x,z))continue;
        replaced.push(pos[3*(i?anchors[i-1]:0)+1]);
      }
      assert.deepEqual(replaced.sort((a,b)=>a-b),[12,14,15,20,20,25,32,32,83,83,102,102],
        'replace exactly the bridge structures returned by the real city worker');
      console.log('PASS only confirmed bridge blocks replace city extrusions');
      // Two independent eight-metre buildings lie under the lower road
      // just south of the Manhattan cut. Check actual indexed faces at
      // their centres with the city's real DEM placement.
      const {axis}=ny.find(r=>r.suspension?.upper).suspension;
      let roofs=0;
      for(let j=0;j<anchors.length;j+=3) {
        const u=anchors[j],v=anchors[j+1],s=axis.along(u,v);
        if(s<35||s>90||Math.abs(axis.cross(u,v))>4)continue;
        const x=x0+a*u+c*v,z=-n0+b*u+d*v;
        const roof=view.height(x,z)+pos[(j?anchors[j-1]:0)*3+1];
        assert.ok(!view.layer.excludes(x,z));
        let floor=Infinity;
        const p=g.position;
        for(let i=0;i<g.spans.length;i+=SPAN)if(g.spans[i+3]===3) {
          for(let k=g.spans[i+4];k<g.spans[i+5];k+=3) {
            const l=3*g.index[k],m=3*g.index[k+1],n=3*g.index[k+2];
            const dx=p[m]-p[l],dz=p[m+2]-p[l+2],ex=p[n]-p[l],ez=p[n+2]-p[l+2];
            const det=dx*ez-dz*ex;
            if(Math.abs(det)<1e-4)continue;
            const t=((u-p[l])*ez-(v-p[l+2])*ex)/det,h=((v-p[l+2])*dx-(u-p[l])*dz)/det;
            if(t>=0&&h>=0&&t+h<=1)floor=Math.min(floor,p[l+1]*(1-t-h)+p[m+1]*t+p[n+1]*h);
          }
        }
        assert.ok(floor>roof+.5 && floor<roof+6,'the lower road clears each retained roof');
        roofs++;
      }
      assert.equal(roofs,2);
      const ends=[];
      const west=grid.fwd(-74.000669,40.709121),east=grid.fwd(-73.992048,40.702265);
      assert.ok(view.height(west[0],-west[1])>5 && view.height(east[0],-east[1])>10,
        'both DEM pages around longitude -74 reach the Brooklyn anchorages');
      for(let i=0;i<g.spans.length;i+=SPAN) {
        if(g.spans[i+3]===3)continue;
        for(const k of [g.spans[i+8],g.spans[i+9]-1]) {
          const j=k?g.stations[k*STATION-1]:0;
          const p=view.at(j).lerp(view.at(j+1),.5);
          for(const [end,y] of [[west,31],[east,30]]) {
            if(Math.hypot(p.x-end[0],p.z+end[1])<11)ends.push(Math.abs(p.y-y));
          }
        }
      }
      assert.equal(ends.length,4);
      assert.ok(Math.max(...ends)<.1,'both carriageways meet both Brooklyn anchorages');
      const north=await read(4824,6159);
      view.layer.install({...north.t,slot:1},north.g);
      for(let n=0;n<24;n++)view.layer.update(view.point,.05);
      const fixed=[],guards=[];
      for(let i=0;i<g.spans.length;i+=SPAN)if(g.spans[i+3]===3) {
        for(let j=g.spans[i+4];j<g.spans[i+5];j++)fixed.push(view.at(g.index[j]));
        for(let j=g.spans[i+5];j<g.spans[i+6];j++)guards.push(view.at(g.index[j]));
      }
      const rows=north.g.stations,spans=north.g.spans,base=bridgeLimits('high').vertices;
      let joined=0;
      for(let i=0;i<spans.length;i+=SPAN) {
        if(spans[i+10]<0 && spans[i+11]<0)continue;
        const first=spans[i+8]*STATION,end=spans[i+9]*STATION;
        let prev;
        for(let j=first;j<end;j+=STATION) {
          const k=base+(j?rows[j-1]:0),p=view.at(k).lerp(view.at(k+1),.5);
          if(prev)assert.ok(Math.abs(p.y-prev.y)<p.distanceTo(prev)*.18,'smooth Manhattan approach');
          prev=p;
          if(j===first&&spans[i+10]<0 || j===end-STATION&&spans[i+11]<0) {
            assert.ok(Math.abs(view.at(k).distanceTo(view.at(k+1))-11)<.1,'land at the primary road width');
            assert.ok(Math.abs(p.y-view.height(p.x,p.z))<.5,'land at the measured ground');
          }
          if(Math.abs(rows[j+1])<925.7)continue;
          joined++;
          for(const v of [view.at(k),view.at(k+1)]) {
            assert.ok(fixed.some(p=>p.distanceTo(v)<.65),'the surveyed Manhattan road meets both deck edges');
            if(v.y>34) {
              v.y+=1.1;
              assert.ok(guards.some(p=>p.distanceTo(v)<.65),'both upper rails follow each measured carriageway');
            }
          }
        }
      }
      assert.equal(joined,3);
      const eastRamps=[];
      const landing=grid.fwd(-73.986433,40.699750);
      for(let i=0;i<g.spans.length;i+=SPAN) {
        for(const k of [g.spans[i+8],g.spans[i+9]-1]) {
          const j=k?g.stations[k*STATION-1]:0;
          const p=view.at(j).lerp(view.at(j+1),.5);
          if(p.y>27 && Math.hypot(p.x-landing[0],p.z+landing[1])<14)eastRamps.push(p);
        }
      }
      assert.equal(eastRamps.length,2,'retain both upper ramps beyond the Manhattan lower deck');
      assert.ok(eastRamps[0].distanceTo(eastRamps[1])>19);
      console.log('PASS Manhattan upper and lower roads at the seam and both eastern ramps');
    }
    view.layer.dispose();
    let suspension=0;
    for(let i=0;i<g.spans.length;i+=SPAN) {
      if(g.spans[i+3]!==3)continue;
      suspension++;
      let top=-Infinity;
      let nightLights=0;
      for(let k=g.spans[i+4];k<g.spans[i+5];k++) {
        top=Math.max(top,g.position[3*g.index[k]+1]);
        if(g.color[3*g.index[k]]===255)nightLights++;
      }
      if(profile==='low')assert.ok(nightLights>=24,'night cues survive high flight on compact displays');
      assert.ok([83,102].includes(top),'tower height stays in the high-altitude silhouette');
    }
    assert.equal(suspension,2);
  }
  console.log('PASS both complete East River structures in all four worker profiles');
  {
    const south=await read(14552,6454),north=await read(14552,6453);
    const view=scene(south,139.75708,35.639441);
    view.layer.install({...north.t,slot:1},north.g);
    for(let n=0;n<40;n++)view.layer.update(view.point,.02);
    // In this Tokyo survey both paired roads and paired tracks become
    // separate z14 corridors as they turn north into the next tile.
    for(const [tag,x] of [[13,66],[11,-651]]) {
      function corners({g},slot,depth) {
        const points=[];
        for(let i=0;i<g.seams.length;i++) {
          if(g.seams[i]!==tag)continue;
          const k=(g.spans[(i>>1)*SPAN+8+i%2]-i%2)*STATION;
          if(Math.abs(g.stations[k]-x)>6||Math.abs(g.stations[k+1]-(slot?993:-993))>1)continue;
          const j=(k?g.stations[k-1]:0)+slot*bridgeLimits('high').vertices+depth;
          points.push(view.at(j),view.at(j+1));
        }
        return points.sort((a,b)=>a.x-b.x);
      }
      for(const depth of [0,2]) {
        const a=corners(south,0,depth),b=corners(north,1,depth);
        assert.equal(a.length,2);
        assert.equal(b.length,4);
        assert.ok(a[0].distanceTo(b[0])<.003 && b[1].distanceTo(b[2])<.003 && b[3].distanceTo(a[1])<.003);
      }
    }
    view.layer.dispose();
    console.log('PASS both split road and split rail sections join across the Tokyo survey boundary');
  }
  {
    // A railway crosses into a second London tile at an acute angle.
    // One approach has another station less than two metres inland.
    const a=await read(8188,5448),b=await read(8188,5449);
    const view=scene(a,-.076904,51.495065);
    view.layer.install({...b.t,slot:1},b.g);
    for(let n=0;n<40;n++)view.layer.update(view.point,.02);
    let checked=0;
    const {stations,spans,seams}=a.g;
    for(let i=0;i<spans.length;i+=SPAN) {
      const j=(spans[i+9]-1)*STATION;
      if(seams[2*i/SPAN+1]!==5 || Math.abs(stations[j]-752)>4 || stations[j+1]<760)continue;
      const k=stations[j-1],m=j===STATION?0:stations[j-1-STATION];
      const left=view.at(k),across=view.at(k+1).sub(left);
      for(const v of [m,m+1]) {
        const q=view.at(v).sub(left);
        assert.ok(across.x*q.z-across.z*q.x>0,'an oblique rail joint must not fold over its last turn');
      }
      checked++;
    }
    assert.equal(checked,2);
    view.layer.dispose();
    console.log('PASS no folded edge on a shallow rail crossing near a London tile corner');
  }
  {
    const routes=paths(13388,7150),water=routes.filter(r=>r.wet);
    assert.ok(routes.length>=350 && water.length>=20);
    for(const night of [false,true]) {
      const {g}=await read(13388,7150,night,'software');
      let wet=0,long=0;
      for(let i=0;i<g.spans.length;i+=SPAN) {
        if(g.spans[i+3]===2)wet++;
        if(g.spans[i+3]===1&&g.spans[i+2]>110)long++;
      }
      assert.equal(wet,water.length,'retain every Hong Kong water crossing in the software plan');
      assert.ok(g.spans.length/SPAN>=55 && long>=10);
      assert.ok(g.position.length/3<=bridgeLimits('software').vertices);
    }
    console.log('PASS all 20 Hong Kong water crossings plus long land viaducts within the software plan');
  }
  for(const [x,y] of [[8186,5447],[14553,6453],[10707,7006],[15073,9831],[4824,6160]]) {
    const {g}=await read(x,y,true,'low');
    assert.ok(g.position.length>0 && g.position.length<=3*5632);
    assert.ok(g.position.every(Number.isFinite));
  }
  console.log('PASS local z14 gzip → cover worker → indexed Saint-Louis deck on real DEM, five more cities at night');
} finally { await worker.terminate(); }
