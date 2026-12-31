// CPU probes of the actual flight geometry, including the two different
// bearings (the street grid and a moving chart's transported north).
import assert from 'node:assert/strict';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { movingChart } from '../src/maps/world/game-chart.js';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, measure } from './world-landmark-measure.mjs';

function placement(site,detail,name,inside,outside,corners) {
  const grid=freeGrid(site),root=new Group(),angle=-1.17;
  const home={...site,x:5312,z:-9123,angle};
  assert.ok(grid.restore(home,home));
  const label=movingChart(grid)(home).labels.find(l=>l.k==='lm'&&Math.hypot(l.x,l.z)<.1);
  assert.equal(label?.t,name);

  let grade=0,datum=NaN;
  const terrain=(x,z)=>datum+grade*(.09*(x-home.x)-.064*(z-home.z));
  const layer=gameLandmarks(root,grid,0,terrain);
  const a=site.bearing*Math.PI/180-angle;
  const world=(x,z)=>[home.x+x*Math.cos(a)-z*Math.sin(a),home.z+x*Math.sin(a)+z*Math.cos(a)];
  for(const p of inside)assert.ok(layer.excludes(...world(...p)),name+' rotated mask '+p);
  for(const p of outside)assert.ok(!layer.excludes(...world(...p)),name+' neighbouring lot '+p);
  const tick=()=>layer.update({x:home.x+(detail?0:6000),z:home.z,altitudeM:120});
  for(let i=0;i<4;i++)tick();
  const mesh=root.getObjectByName('world-landmark-'+site.id),g=mesh.geometry;
  close(mesh.rotation.y,angle,1e-6,'grid convergence');
  assert.equal(mesh.position.y,0,'pending DEM');
  const pos=g.attributes.position,rest=pos.array.slice();
  const curb=new Set(g.userData.footings.flatMap(b=>b.indices||[]));
  const [entryX,entryZ,lintel]=site.id==='empire-state'?[64.1,-2.9,14.7]:[-31.95,.83,13];
  const b=site.bearing*Math.PI/180;
  // Reverse the grade while keeping the centre fixed. Both ends of every
  // foundation wall must stay below grade, and the superstructure rigid.
  datum=64;
  for(const slope of [1,-1,0]) {
    grade=slope;
    for(let i=0;i<=60;i++)tick();
    assert.ok(mesh.geometry===g,'grade cannot rebuild the tower');
    close(mesh.position.y,datum);
    const points=new Set();
    let sills=0,tops=0;
    for(let i=0;i<pos.count;i++) {
      const y=rest[3*i+1],x=pos.getX(i),z=pos.getZ(i);
      if(y>=17||!slope)close(pos.getY(i),y,.031,'level floors');
      const u=x*Math.cos(b)+z*Math.sin(b);
      if(detail&&(u-entryX)*Math.sign(entryX)>.18) {
        if(y===0) {
          close(pos.getY(i),terrain(...world(entryX,entryZ))-datum,.031,'doorstep follows street');
          sills++;
        } else if(Math.abs(y-lintel)<.001) {
          close(pos.getY(i),lintel,.001,'fixed lintel');
          tops++;
        }
      }
      if(!curb.has(3*i+1))continue;
      const X=home.x+x*Math.cos(angle)+z*Math.sin(angle);
      const Z=home.z+z*Math.cos(angle)-x*Math.sin(angle);
      close(pos.getY(i)+datum,terrain(X,Z)+y,.031,'street contact');
      if(y===-2)points.add(x+','+z);
    }
    assert.equal(points.size,corners,'full perimeter on DEM');
    assert.equal(curb.size,4*corners,'both ends of each foundation panel');
    if(detail)assert.ok(sills>=4&&tops>=2,'entrance and lintel in the facade');
  }
  layer.dispose();
  assert.ok(!root.children.length);
}

// Keep the real baked sun direction, then undo the bearing for section rays.
// A bright panel behind solid stone must not count as an occupied room.
function checkOffices(site,day,night) {
  const empire=site.id==='empire-state',rows=empire?42:26;
  const mesh=new Mesh(day,new MeshBasicMaterial({side:DoubleSide})),ray=new Raycaster();
  mesh.rotation.y=site.bearing*Math.PI/180;
  mesh.updateMatrixWorld();
  function read(x,y,z,dx,dz) {
    ray.set(new Vector3(x,y,z),new Vector3(dx,0,dz));
    const hit=ray.intersectObject(mesh,false)[0];
    assert.ok(hit,site.id+' facade at '+[x,y,z]);
    const i=hit.face.a,c=night.attributes.color,d=day.attributes.color;
    return {r:c.getX(i),g:c.getY(i),b:c.getZ(i),day:.2126*d.getX(i)+.7152*d.getY(i)+.0722*d.getZ(i)};
  }
  function facade(bays,probe) {
    const sizes=new Set(),thirds=new Set();
    const section=empire?177:135.5;
    const piers=Array.from({length:bays-1},(_,i)=>probe((i+1)/bays,section).day);
    const glass=probe(.5/bays,section).day;
    assert.ok(Math.min(...piers)>glass&&Math.max(...piers)>1.1*Math.min(...piers),
      site.id+' daylight contrast between glazing, narrow piers and main ribs');
    let warm=0,neutral=0;
    for(let j=0;j<rows;j++) {
      const y=empire?115+(j+.65)*140/42:91.5+(j+.3)*93/26;
      const lit=[];
      for(let k=0;k<bays;k++) {
        const pane=probe((k+.5)/bays,y);
        if(Math.max(pane.r,pane.b)<.25)continue;
        if(lit.length) {
          assert.equal(k,lit.at(-1)+1,'neighbouring windows');
          const pier=probe(k/bays,y);
          assert.ok(pier.r<.12&&pier.day>pane.day,'stone separates the lit windows');
        }
        lit.push(k);
        if(pane.r>pane.g&&pane.g>pane.b)warm++;
        if(pane.b>pane.g&&pane.g>pane.r)neutral++;
      }
      if(!lit.length)continue;
      sizes.add(lit.length);
      thirds.add(Math.floor(j*3/rows));
    }
    assert.deepEqual(sizes,new Set([2,3]),site.id+' pairs and triples');
    assert.equal(thirds.size,3,'offices from lower to upper floors');
    assert.ok(warm&&neutral&&warm+neutral<rows*bays*.2,'mixed lights with mostly dark glass');
  }
  for(const s of [-1,1]) {
    if(empire) {
      facade(14,(u,y)=>read(s*80,y,(u-.5)*41.4-.13,-s,0));
      for(const t of [-1,1])facade(6,(u,y)=>read(t*(9.1+18.75*u)-.43,y,s*80,0,-s));
    } else {
      facade(8,(u,y)=>read(s*80,y,(u-.5)*35.06,-s,0));
      facade(8,(u,y)=>read((u-.5)*28.44,y,s*80,0,-s));
    }
  }
  const lower=empire?read(80,270,18,-1,0):read(0,50.4,80,0,-1);
  const upper=empire?read(80,299,11.5,-1,0):read(0,70.4,80,0,-1);
  assert.ok(upper.day>lower.day*1.1,site.id+' distinct stone courses at the setbacks');
  for(const i of [-1,0,1]) {
    const entry=y=>empire?read(80,y,-2.9+i*3.3,-1,0):read(-80,y,.83+i*2.1,1,0);
    const {r,g,b}=entry(2);
    assert.ok(r>.5&&r>g&&g>b&&entry(8).r<.12,'warm doors beneath dark transoms');
  }
  mesh.material.dispose();
}

function lighting(site,detail) {
  const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail);
  assert.deepEqual(day.index.array,night.index.array);
  assert.deepEqual(day.attributes.position.array,night.attributes.position.array);
  checkOffices(site,day,night);
  const {position:p,color:c}=night.attributes,base=day.attributes.color;
  const vertices=test=>{
    let count=0;
    for(let i=0;i<p.count;i++)
      if(test(p.getY(i),c.getX(i),c.getY(i),c.getZ(i),base.getX(i)))count++;
    return count;
  };
  const tris=day.index.count/3;
  assert.equal(day.groups.length,0);
  assert.ok(tris<(detail?12000:2400));
  assert.ok(vertices((y,r,g,b)=>y>20&&y<185&&r>.38&&r>g&&g>b)>=4,site.id+' occupied offices');
  assert.ok(vertices((y,r,g,b,d)=>y>20&&y<185&&r<.1&&d>.22)>40,site.id+' unlit masonry');
  return {vertices,tris,dispose(){day.dispose();night.dispose();}};
}

function empire(detail) {
  const m=measure('empire-state',detail),{site}=m;
  close(site.lon,-73.9856699,1e-7);
  close(site.lat,40.7484193,1e-7);
  close(site.bearing,29.1,.05);
  close(m.max.y,443.18,.0001,'aerial');
  for(const [x,z,y] of [[62,14,17],[40,0,75],[32,21.5,90],[32,11,115],
    [26.4,18,255],[23,14,290],[22,-8,310],[20,3,320],[15,2,330],[2.3,0,381],[0,0,443.18]])
    close(m.roof(x,z),y,.001,'Empire State setback '+x+','+z);
  assert.equal(m.roof(-64.9,12),undefined,'adjoining west lot');
  const front=(x,y)=>m.hit([x,y,55],[0,0,-1]).z;
  assert.ok(front(0,3)>26.77,'podium glazing continues across the street front');
  const wingZ=detail?2.25:0;
  assert.ok(m.hit([55,94,wingZ],[-1,0,0]).x>33.52,'mid-rise window bays');
  for(const s of [-1,1]) {
    close(front(16*s,44),25,.15,'projecting wing');
    close(front(16*s,180),20.7,.8);
    close(front(16*s,270),18.6,.2);
  }
  close(front(0,180),14.15,.1,'central light court');
  close(front(0,321),13.18,.02,'86th-floor railing');
  close(front(0,322),10.25,.15,'open walk');
  assert.ok(front(0,344)>front(0,366)+1.4,'tapered mooring mast');
  assert.ok(front(0,436)<.6,'thin upper aerial');
  if(detail) {
    assert.ok(front(27,170)>front(16,170)+.52,'deep limestone return');
    for(let i=0;i<42;i++) {
      const h=115+i*140/42;
      assert.ok(front(16,h+.51)>front(16,h+2)+.055,'spandrel '+(31+i));
    }
    assert.ok(m.count(p=>p.y>=320&&p.y<321.2&&Math.abs(p.z-13.18)<.01)>14,'railing posts');
  }
  const l=lighting(site,detail);
  for(const [y,Y] of [[255,290],[290,330],[330,378]])
    assert.ok(l.vertices((h,r,g,b)=>h>=y&&h<Y&&r>.12&&r>g&&g>b)>8,'warm crown '+y);
  assert.ok(l.vertices((y,r,g,b)=>y>442&&r>.7&&g<.06&&b<.06)>=8,'red warning light');
  placement(site,detail,'Empire State Building',[[0,0],[-.4,-2.9],[60,-30]],
    [[-74.53,13],[-83,-17.95],[40,34]],7);
  m.dispose();
  l.dispose();
  return l.tris;
}

// Probe the first surface seen by an approaching pilot. A buried light or
// a single bright spire must not satisfy a crown check. The central dark
// triangles are individual faces, each between two successive white arcs.
function checkFans(site,detail) {
  const g=landmarkGeometry({...site,bearing:0},1,detail);
  const mesh=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}));
  const ray=new Raycaster(),colors=g.attributes.color;
  const tiers=[[235,11.1],[242,10.04],[249,8.62],[256,6.82],[262,4.96],[267,3.86],[272,2.84]];
  for(const [x,z] of [[1,0],[0,-1],[-1,0],[0,1]]) {
    function probe(u,y) {
      ray.set(new Vector3(x*42+z*u,y,z*42-x*u),new Vector3(-x,0,-z));
      const hit=ray.intersectObject(mesh,false)[0];
      assert.ok(hit,'enclosed crown at '+y);
      const {a,b,c}=hit.face;
      return {id:hit.faceIndex,r:colors.getX(a),g:colors.getY(a),b:colors.getZ(a),
        depth:hit.point.x*x+hit.point.z*z,vertices:[a,b,c]};
    }
    const windows=new Set();
    let below=227;
    for(const [h,r] of tiers) {
      const lip=probe(0,h-.4),pane=probe(0,(h+below)/2);
      assert.ok(lip.r>.5&&lip.b>lip.r&&lip.b-lip.r<.12&&lip.g>.5,'white lip at '+h);
      close(lip.depth,r+.3,.2,'receding crown radius');
      assert.ok(pane.vertices.every(i=>colors.getX(i)<.015&&colors.getZ(i)<.015),'dark fan glass');
      const ys=pane.vertices.map(i=>g.attributes.position.getY(i)).sort((a,b)=>a-b);
      close(ys[0],ys[1],.01,'window base');
      assert.ok(ys[2]-ys[1]>2.5,'triangular light opening');
      windows.add(pane.id);
      // Follow the band down both flanks. The far arch uses longer chords.
      for(const s of [-1,1]) {
        let seen=false;
        for(let dy=.16*r;dy<.56*r+.8;dy+=.2) {
          const point=probe(.74*s*r,h-dy);
          if(point.r>.5&&Math.abs(point.depth-r)<1)seen=true;
        }
        assert.ok(seen,'arched edge at '+h);
      }
      below=h;
    }
    assert.equal(windows.size,7,'separate apertures on each of the four faces');
  }
  g.dispose();
  mesh.material.dispose();
}

function chrysler(detail) {
  const m=measure('chrysler',detail),{site}=m;
  close(site.lon,-73.9753327,1e-7);
  close(site.lat,40.7516013,1e-7);
  close(site.bearing,29,.05);
  close(m.max.y,318.9,.0001);
  const bay=-31.95+51.16/(detail?24:8);
  assert.ok(m.hit([bay,32,50],[0,0,-1]).z>32.18,'lower wing window bays');
  assert.ok(m.hit([3.48,190,45],[0,0,-1]).z>17.67,'stone piers beneath the eagles');
  for(const [x,z,h] of [[-23,0,15],[19,1,15],[-30,-22,50],[25,-28,50],[-24,18,70],
    [17,-23,70],[21,-18,80],[6,18.5,90],[-12,15,185],[13,-12,185],[5,17,199],[0,0,318.9]])
    close(m.roof(x,z),h,.001,'Chrysler setback '+x+','+z);
  for(const [x,z] of [[27,16],[26,1],[31,-15]])
    assert.equal(m.roof(x,z),undefined,'clear of east party wall');
  for(const s of [-1,1]) {
    for(const t of [-1,1]) {
      close(m.roof(s*16.22,t>0?22.34:-21.1),90.9,.1,'diagonal radiator cap');
      // Each corner has two distinct projecting heads, one on each face.
      const a=m.hit([s*8.18,198.72,t*40],[0,0,-t]);
      const b=m.hit([s*40,198.72,t*8.18],[-s,0,0]);
      assert.ok(a.z*t>21.48&&b.x*s>18.2,'projecting eagle beaks');
      if(detail) {
        assert.ok(m.hit([s*8.18,199.91,t*40],[0,0,-t]).z*t>21.2,'raised brow');
        assert.ok(m.hit([s*8.18,197,t*40],[0,0,-t]).z*t<19,'tapered neck');
      }
    }
    close(m.hit([s*45,35,0],[-s,0,0]).x*s,14.22,.18,'open side of H');
  }
  if(detail) {
    const west=z=>m.hit([-45,8,z],[1,0,0])?.x;
    for(const z of [-30.6,32.3])assert.equal(west(z),undefined,'glazing ends at the corner');
    for(const x of [-8.25,0,8.25]) {
      const edge=h=>m.hit([x,h,35],[0,0,-1]).z;
      assert.ok(edge(88.5)>edge(89.6)+.06&&edge(89.6)>edge(89.94)+.1,'hub, rim and frieze');
    }
    const facade=y=>m.hit([2,y,30],[0,0,-1]).z;
    for(let i=0;i<26;i++) {
      const y=91.5+i*93/26;
      assert.ok(facade(y+1)>facade(y+2.75)+.06,'horizontal window band '+i);
    }
  }
  close(m.hit([0,282,40],[0,0,-1]).z,.72,.01,'steel crown to needle');
  assert.ok(m.hit([0,316,40],[0,0,-1]).z<.2,'slender needle');
  checkFans(site,detail);
  placement(site,detail,'Chrysler Building',[[0,0],[-23.15,.7],[20.85,-.73],[-7.5,23.77],[15.2,-19.8]],
    [[27.95,16.8],[42.24,-19.56],[47.65,15.37],[24,1]],9);
  const l=lighting(site,detail);
  m.dispose();
  l.dispose();
  return l.tris;
}

for(const detail of [false,true]) {
  const esb=empire(detail),ch=chrysler(detail);
  const lower=['one-wtc','liberty'].map(id=>{
    const g=landmarkGeometry(landmarkSites.find(s=>s.id===id));
    const count=g.index.count/3;
    g.dispose();
    return count;
  });
  const total=esb+ch+lower[0]+lower[1];
  assert.ok(esb+ch<(detail?12000:2400),'combined Midtown budget');
  assert.ok(total<12000,'New York including Lower Manhattan '+total);
  console.log('PASS Manhattan',detail?'near':'far',esb,'Empire State,',ch,'Chrysler,',total,'total triangles');
}

// Follow the real draw list through arrival, a late sloping DEM, individual
// LOD swaps, partial visibility, eviction and re-entry. Compare every element
// with the local meshes, including the original Lower Manhattan geometry.
function checkFlight(night,angle) {
  const ids=['one-wtc','empire-state','chrysler','rockefeller','united-nations','hudson-yards','flatiron','liberty'];
  const sites=ids.map(id=>landmarkSites.find(s=>s.id===id));
  const origin=sites[1],grid=freeGrid(origin),root=new Group();
  const base={...origin,x:370900.3,z:-842500.2,angle};
  if(angle)assert.ok(grid.restore(base,base));
  const centers=sites.map(site=>{
    const [x,n]=grid.fwd(site.lon,site.lat);
    return new Vector3(x,0,-n);
  });
  const heading=centers[2].clone().sub(centers[1]).normalize();
  const towers=ids.length-1;
  let grade=0,revision=0,from;
  function height(x,z) {
    for(const [i,p] of centers.entries()) {
      if(Math.hypot(x-p.x,z-p.z)<100)
        return 9+i*4+revision*(i+1)+grade*(.06*(x-p.x)-.03*(z-p.z));
    }
    return 0;
  }
  const layer=gameLandmarks(root,grid,night,height);
  const get=id=>root.getObjectByName('world-landmark-'+id);
  const buffers=new Set(),released=new Set();
  function step(distance,altitudeM=150,frames=12) {
    const p=centers[1].clone().addScaledVector(heading,distance);
    from=p;
    for(let k=0;k<frames;k++) {
      layer.update({x:p.x,z:p.z,altitudeM});
      root.traverse(m=>{
        if(!m.isMesh||buffers.has(m.geometry))return;
        const g=m.geometry;
        buffers.add(g);
        g.addEventListener('dispose',()=>{
          assert.ok(!released.has(g),'release geometry once');
          released.add(g);
        });
      });
      let calls=0,tris=0;
      root.traverseVisible(m=>{
        if(!m.isMesh)return;
        assert.ok(!released.has(m.geometry));
        assert.ok(m.material.visible&&!Array.isArray(m.material)&&!m.geometry.groups.length);
        calls++;
        tris+=m.geometry.index.count/3;
      });
      assert.ok(calls<=2&&tris<30000,'visible Manhattan calls '+calls+' triangles '+tris);
      assert.ok(calls-(get('liberty')?.visible?1:0)<=1,'one pass for all visible towers');
      for(const id of ['liberty','one-wtc'])if(get(id))
        assert.ok(get(id).parent===root,'original scene placement of '+id);
    }
    root.updateMatrixWorld(true);
  }
  // Every tower within 20 km is in the shared pass, in the order of the sites.
  function compare(count) {
    const draw=get('manhattan'),g=draw.geometry;
    const a=new Vector3(),b=new Vector3();
    let offset=0,start=0;
    const seen=ids.slice(0,towers).map((id,k)=>k).filter(k=>from.distanceTo(centers[k])<20000);
    assert.equal(seen.length,count);
    for(const k of seen) {
      const mesh=get(ids[k]),src=mesh.geometry;
      assert.ok(!mesh.visible&&draw.visible&&mesh.material===draw.material,'only one tower pass');
      close(mesh.position.y,height(centers[k].x,centers[k].z),.001,'site datum');
      for(let i=0;i<src.index.count;i++)assert.equal(g.index.getX(start+i),offset+src.index.getX(i));
      for(let i=0;i<src.attributes.position.count;i++) {
        a.fromBufferAttribute(src.attributes.position,i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(g.attributes.position,offset+i).applyMatrix4(draw.matrixWorld);
        assert.ok(a.distanceTo(b)<.0005,ids[k]+' world-space alignment');
        for(let ch=0;ch<3;ch++)
          assert.equal(g.attributes.color.array[3*(offset+i)+ch],src.attributes.color.array[3*i+ch]);
      }
      offset+=src.attributes.position.count;
      start+=src.index.count;
    }
    assert.equal(g.index.count,start);
    assert.equal(g.attributes.position.count,offset);
    return g;
  }

  step(0);
  const full=compare(towers),version=full.attributes.position.version;
  for(const i of [0,towers]) {
    const reference=landmarkGeometry(sites[i],night);
    const model=get(ids[i]).geometry;
    assert.deepEqual(model.index.array,reference.index.array);
    for(const k of ['position','color'])assert.deepEqual(model.attributes[k].array,reference.attributes[k].array);
    reference.dispose();
  }
  step(0);
  assert.equal(full.attributes.position.version,version,'no upload on steady frames');
  grade=1;
  step(0,150,61);
  assert.ok(compare(towers)===full&&full.attributes.position.version>version,'late street samples');
  revision=3;
  step(0);
  assert.ok(compare(towers)===full,'change tower datums in place');
  step(0,6100);
  const far=compare(towers);
  assert.ok(released.has(full)&&far.index.count<full.index.count,'replace close buffers');
  step(-19500);
  compare(4);
  assert.ok(!get('chrysler').visible&&released.has(far));
  step(-21500);
  assert.ok(!get('manhattan')&&get('one-wtc').visible&&get('liberty').visible);
  step(16500);
  assert.ok(!get('one-wtc').visible&&!get('liberty')?.visible);
  compare(towers-1);
  step(41000);
  assert.equal(root.children.length,0);
  step(0);
  compare(towers);
  layer.dispose();
  assert.equal(root.children.length,0);
  assert.equal(buffers.size,released.size,'all local and shared buffers disposed');
}
checkFlight(0,0);
checkFlight(1,1.36);
// A flight can be cancelled before the first landmark frame.
{
  const root=new Group(),grid=freeGrid(landmarkSites.find(s=>s.id==='chrysler'));
  const layer=gameLandmarks(root,grid);
  layer.dispose();
  layer.update({x:0,z:0});
  assert.equal(root.children.length,0);
}
// Approach from the west, keeping Midtown inside the 20 km hold radius
// while Liberty enters at 18 km. One WTC has never entered its load radius.
{
  const grid=freeGrid(landmarkSites.find(s=>s.id==='empire-state'));
  const root=new Group(),layer=gameLandmarks(root,grid);
  for(const p of [{x:-14400,z:-9650},{x:-18200,z:-5340}])
    for(let i=0;i<12;i++)layer.update(p);
  const draws=[];
  root.traverseVisible(m=>{if(m.isMesh)draws.push(m);});
  assert.ok(!root.getObjectByName('world-landmark-one-wtc'));
  assert.equal(draws.length,2,'cold western arrival');
  assert.ok(draws.some(m=>m.name==='world-landmark-liberty'));
  const pair=root.getObjectByName('world-landmark-manhattan');
  const loaded=['empire-state','chrysler','rockefeller','united-nations','hudson-yards','flatiron']
    .map(id=>root.getObjectByName('world-landmark-'+id)).filter(m=>m&&m.position.distanceTo(new Vector3(-18200,m.position.y,-5340))<20000);
  assert.ok(loaded.length>=2);
  assert.equal(pair.geometry.index.count,loaded.reduce((sum,m)=>sum+m.geometry.index.count,0));
  layer.dispose();
  assert.equal(root.children.length,0);
}
console.log('PASS Manhattan tower pass, two visible draws, rotated flight, LOD and disposal');
