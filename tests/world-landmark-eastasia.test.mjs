// Landmarks of Tokyo, Hong Kong and Singapore against their published sizes.
import assert from 'node:assert/strict';
import { Triangle, Vector3 } from 'three';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

const top=(m,x,z,r)=>Math.max(...m.points.filter(p=>Math.hypot(p.x-x,p.z-z)<r).map(p=>p.y));
const place=(m,lat,lon)=>{ close(m.site.lat,lat,.000002);close(m.site.lon,lon,.000002); };
const across=(m,y,x=0,z=0)=>[m.hit([x+400,y,z],[-1,0,0]).x-m.hit([x-400,y,z],[1,0,0]).x,m.hit([x,y,z+400],[0,0,-1]).z-m.hit([x,y,z-400],[0,0,1]).z];
// Where each stands on the map and which way it is turned: the models themselves
// are measured with their front to the north.
for(const [id,lat,lon,bearing] of [['icc',22.3033789,114.1602256,42.3],['bank-of-china',22.279268,114.1615684,16.2],['ifc-two',22.2853,114.1592758,31.4],
  ['central-plaza',22.2800001,114.1736507,0],['hsbc-main',22.2802856,114.1595121,14.6],['marina-bay-sands',1.2835,103.86083,0],['artscience-museum',1.28627,103.85926,0],
  ['supertree-grove',1.28195,103.8639,0],['cooled-conservatories',1.28438,103.86478,0],['esplanade',1.28978,103.8556,0],['singapore-flyer',1.2894095,103.863126,321.7],
  ['tokyo-government',35.689495,139.6917133,349],['cocoon-tower',35.6915939,139.696942,0],['senso-ji',35.714,139.79665,5.65],['tokyo-station',35.68124,139.76612,17.26]]) {
  const site=landmarkSites.find(s=>s.id===id);
  place({site},lat,lon);close(site.bearing,bearing,.05,id+' bearing');
}
for(const detail of [false,true]) {
  // Heights: the owners, and the Council on Tall Buildings for Hong Kong.
  for(const [id,height] of [['icc',484],['bank-of-china',367.4],['ifc-two',412],['central-plaza',374],['hsbc-main',178.8],
    ['artscience-museum',60],['supertree-grove',51],['esplanade',35],['tokyo-government',243.4],['cocoon-tower',203.65],['senso-ji',53.32],['tokyo-station',46.1]]) {
    const m=measure(id,detail);
    close(m.max.y,height,1.1,id);
    assert.ok(m.min.y<0,id+' stands in the ground');
    facing(m,id);m.dispose();
  }

  // Bank of China: four prisms end one after another.
  // One, two, three and five storeys of bracing, 52 m each: the lowest in the
  // north, then west, east and south.
  const b=measure('bank-of-china',detail),peak=33*(1-18/26.6);
  for(const [x,z,units] of [[0,-18,1],[-18,0,2],[18,0,3],[0,18,5]])close(b.roof(x,z),20+52.4*units+peak,1.5,'prism of '+units);
  b.dispose();

  // ICC: the hall runs out to the north, falling like a tail. The south has none.
  const i=measure('icc',detail);
  close(i.roof(0,-45),44.5,2.5,'hall');close(i.roof(0,-62),34.6,1.5,'its middle');close(i.roof(0,-80),19,4,'its end');
  close(i.roof(0,37),45.7,1,'canopy');assert.equal(i.roof(0,44),undefined,'the ring road is free');
  i.dispose();

  // HSBC: the storeys between the trusses are closed, near and far.
  const h=measure('hsbc-main',detail);
  for(const y of [44,79,112])assert.ok(h.hit([200,y,0],[-1,0,0]),'floor behind the truss at '+y);
  assert.ok(h.max.x-h.min.x>62,'with its stair towers');
  close(h.roof(5,-19),135,1.5,'northern slab');close(h.roof(5,20),108,1.5,'southern slab');h.dispose();

  // Marina Bay Sands: 191 m to the deck, 340 m long and 38 m wide, 58 m of
  // it in the air beyond the northern tower.
  const s=measure('marina-bay-sands',detail);
  place(s,1.2835,103.86083);
  close(Math.min(...[[-15.5,-9.7],[-10,-16],[-4,-22],[-24,6]].map(([x,z])=>s.roof(x,z))),198.2,.4,'garden on the roof');
  assert.equal(s.hit([33,150,-300],[0,0,1])?.z>-134,true,'nothing under the end of the deck');
  assert.ok(s.roof(33,-170)>197,'which is there');
  // Across the deck, square to its axis, beside the pool and near the end.
  const ray=(x,z,dx,dz)=>{ const h=s.hit([x,196.5,z],[dx,0,dz]);return Math.hypot(h.x-x,h.z-z); };
  const breadth=ray(120,40,-.94,-.34)+ray(-120,-47,.94,.34);
  close(Math.hypot(240,87)-breadth,38,3,'width of the deck');
  const deck=s.points.filter(p=>p.y>199&&p.y<199.6);
  const length=Math.max(...deck.flatMap(p=>deck.map(q=>Math.hypot(p.x-q.x,p.z-q.z))));
  close(length,340,8,'deck');
  // Each tower is wider at its foot than at the deck, and hollow between.
  for(const [x,z] of [[-71.9,92.3],[-15.5,-9.7],[15.8,-108.1]]) {
    const west=y=>s.hit([x-150,y,z],[1,0,0]).x,east=y=>s.hit([x+150,y,z],[-1,0,0]).x;
    assert.ok(east(6)-west(6)>east(180)-west(180)+8,'legs at '+x);
  }
  facing(s,'marina-bay-sands');s.dispose();

  // ArtScience Museum: ten fingers, the tallest in the north.
  const a=measure('artscience-museum',detail);
  place(a,1.28627,103.85926);
  close(Math.max(...a.points.filter(p=>p.z<-8&&p.x>-9).map(p=>p.y)),60,.1,'northern finger');assert.ok(Math.max(...a.points.filter(p=>p.x<-36).map(p=>p.y))<37,'low fingers in the west');
  // The fingers touch and close to a bowl.
  const bowl=Array.from({length:72},(_,k)=>a.roof(-9+20*Math.sin(k*Math.PI/36),20+20*Math.cos(k*Math.PI/36))>8);
  assert.ok(bowl.filter(Boolean).length>62,'one bowl, '+bowl.filter(Boolean).length+' of 72');
  a.dispose();

  // Trees of 25 to 50 metres, and a walkway 22 metres up between two of them.
  const g=measure('supertree-grove',detail);
  for(const [x,z,h] of [[3.7,1,51],[29.1,-41.9,42],[-18.8,40.7,42],[-26.7,71.8,32]])close(top(g,x,z,9),h,1,'tree at '+x);
  close(g.roof(-37.2,0),22,.1,'walkway');
  // It reaches the ring round the tree at either end.
  for(const [x,z] of [[-22.7,38.7],[24.8,-44.1]])assert.ok(g.hit([x,24,z],[0,-1,0])?.y>21.9,'landing at '+x);
  g.dispose();

  // Flower Dome 38 m, Cloud Forest 58 m.
  const c=measure('cooled-conservatories',detail);
  close(top(c,0,-15,90),38,3,'Flower Dome');close(top(c,140,56,60),58,3,'Cloud Forest');
  // The shore falls away 9 m below the middle of the two domes.
  assert.ok(c.min.y<-11,'footing of the domes');
  facing(c,'cooled-conservatories');c.dispose();

  const e=measure('esplanade',detail);
  close(e.roof(-46.2,45.5),35,1.5,'concert hall');close(e.roof(-6.9,-47.3),35,1.5,'theatre');
  close(e.roof(75,20),13,.1,'foyer');assert.ok(e.min.y<-11,'footing on the bay');e.dispose();

  // Singapore Flyer: 165 m high, a wheel of 150 m, 28 cabins.
  const f=measure('singapore-flyer',detail);
  close(f.max.y,165,.8);
  const cabins=f.points.filter(p=>Math.abs(p.z)>3.5&&Math.abs(p.z)<3.7&&Math.abs(Math.hypot(p.x,p.y-90)-72.9)<2.3);
  close(Math.max(...cabins.map(p=>Math.hypot(p.x,p.y-90))),75,.4,'radius over the cabins');
  assert.equal(new Set(cabins.map(p=>Math.floor((Math.atan2(p.x,p.y-90)/(2*Math.PI)+1)*28)%28)).size,28,'cabins');
  assert.ok(cabins.every(p=>Math.abs((Math.atan2(p.x,p.y-90)/(2*Math.PI)+1)*28%1-.5)<.2),'evenly spaced');
  // The wheel turns in an open court: nothing between the lowest cabin and the ground.
  assert.equal(f.hit([-12,12,0],[0,-1,0]),undefined,'court under the wheel');
  // Two columns of 2.85 m.
  close(f.hit([30,28,13.5],[-1,0,0]).x-f.hit([-30,28,13.5],[1,0,0]).x,2.85,.5,'column');
  close(f.roof(0,35),21,.1,'terminal');
  for(const [x,z] of [[42,31],[-42,31],[42,-31],[-42,-31]])assert.ok(f.points.some(p=>Math.hypot(p.x-x,p.z-z)<1&&p.y<0),'stay in the ground at '+x);
  assert.equal(f.hit([20,150,100],[0,0,-1])===undefined||f.hit([20,150,100],[0,0,-1]).z<4,true,'open wheel');
  facing(f,'singapore-flyer');f.dispose();

  // Two towers 64 m apart over a body of 108.8 by 44.8 m.
  const t=measure('tokyo-government',detail);
  close(t.max.z-t.min.z,108.8,1.2);close(across(t,100,0,49)[0],44.8,.8);
  for(const z of [-32,32])close(top(t,0,z,24),243.4,.1,'tower at '+z);
  close(t.roof(0,0),133,.1,'between them');
  t.dispose();

  // Widest below the middle, almost a point at the top.
  const k=measure('cocoon-tower',detail);
  const wide=y=>across(k,y)[1];
  assert.ok(wide(75)>wide(10)+4&&wide(75)>wide(180)+10,'a cocoon');
  // Shells 24 metres wide, with bays of glass between them set back behind.
  for(const y of [50,75,120]) {
    const edge=Math.max(...k.points.filter(p=>Math.abs(p.y-y)<12).map(p=>Math.hypot(p.x,p.z)));
    let shell=0;
    for(let i=0;i<360;i++) { const a=i*Math.PI/180,h=k.hit([60*Math.sin(a),y,60*Math.cos(a)],[-Math.sin(a),0,-Math.cos(a)]);if(Math.hypot(h.x,h.z)>edge-2.2)shell++; }
    const wide=2*edge*Math.sin(shell/3*Math.PI/360);
    assert.ok(wide>20&&wide<28,'shells at '+y+' m: '+wide);
  }
  close(k.roof(37.3,-2.6),29.7,.2,'lecture hall');k.dispose();

  // Sensō-ji: ridge of the hall 29.4 m, of the gate 21.7 m, pagoda 53.32 m.
  const j=measure('senso-ji',detail);
  place(j,35.714,139.79665);
  close(j.roof(.9,-82.4),29.4,.15,'hall');close(j.roof(1.2,7.2),21.7,.15,'gate');
  close(top(j,-56.5,-5.9,3),53.32,.05,'pagoda');
  // Nothing of the red attic comes through the grey tiles.
  for(const x of [16.6,16.9,17.2])for(const q of [-1,1]) { const [r,,b]=j.colour([.9+q*x,60,-82.4],[0,-1,0]);assert.ok(b>=r,'tiles at '+q*x); }
  close(across(j,13.3,.9,-82.4)[0],47.6,1.2,'eaves of the hall');
  assert.ok(j.hit([1.2,1.8,60],[0,0,-1]).z<0,'open passage through the gate');
  assert.equal(j.roof(-30,-40),undefined,'open court');
  j.dispose();

  // Tokyo Station: eaves 16.7 m, domes 37.6 m, finials 46.1 m.
  const w=measure('tokyo-station',detail);
  place(w,35.68124,139.76612);
  for(const [x,z] of [[-9.3,86],[-9.6,-112.3]]) {
    close(top(w,x,z,.6),46.1,.05,'finial');
    close(Math.max(...w.points.filter(p=>Math.hypot(p.x-x,p.z-z)>1&&Math.hypot(p.x-x,p.z-z)<1.5).map(p=>p.y)),37.6,.1,'copper cap');
    const dome=[[1,0],[-1,0]].map(([dx,dz])=>w.hit([x+dx*60,27,z+dz*60],[-dx,0,-dz]).x);
    close(dome[0]-dome[1],22,1.6,'dome');
  }
  assert.ok(w.max.z-w.min.z>300,'a front of more than 300 m');
  close(w.hit([-200,10,10],[1,0,0]).x,-20.2,.4,'front to the square');
  close(w.roof(-12,-13.3),29.3,.3,'roof of the centre');
  for(const [x,z] of [[-15.5,123],[-17.4,-145.2]])close(top(w,x,z,1),27.8,.3,'end tower at '+z);
  w.dispose();
}

// After dark a tower is about as bright from a distance as from nearby.
for(const id of ['icc','bank-of-china','ifc-two','central-plaza','hsbc-main','tokyo-government','cocoon-tower','hudson-yards','rockefeller']) {
  const site=landmarkSites.find(s=>s.id===id);
  const [far,near]=[false,true].map(detail=>{
    const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail),p=night.attributes.position,index=night.index.array;
    const bright=(g,i)=>{const c=g.attributes.color;return .21*c.getX(i)+.72*c.getY(i)+.07*c.getZ(i);};
    let light=0;
    for(let i=0;i<index.length;i+=3) {
      const v=bright(night,index[i]);
      if(v>.15&&v>=bright(day,index[i]))light+=v*new Triangle(...[0,1,2].map(k=>new Vector3().fromBufferAttribute(p,index[i+k]))).getArea();
    }
    day.dispose();night.dispose();
    return light;
  });
  assert.ok(far/near>.6&&far/near<1.5,id+' far and near '+(far/near).toFixed(2));
}

// The walkway between the Supertrees comes with the model, the footbridges
// around the grove stay the map's. Points of OpenStreetMap, as lat and lon.
{
  const job={x:12918,y:8133},span=40030228.88/16384;
  const at=([lat,lon])=>({x:((180+lon)*16384/360-job.x-.5)*span,z:(8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)-job.y-.5)*span});
  const walk=(...points)=>({kind:'walk',level:1,width:2.7,points:points.map(at),length:100,start:{},end:{}});
  const others=[walk([1.282558,103.862008],[1.282397,103.862802]),walk([1.28221,103.862925],[1.28192,103.862957]),
    walk([1.282805,103.864309],[1.282944,103.864309]),walk([1.28103,103.863054],[1.280928,103.863102])];
  assert.deepEqual(unclaimed([walk([1.281657,103.863655],[1.28195,103.8635],[1.28236,103.864062]),...others],job,span),others,'only the walkway goes');
}

// The centre of the wheel lies between its cabins on the map.
const flyer=landmarkSites.find(s=>s.id==='singapore-flyer');
close(flyer.lat,1.289409,.00002);close(flyer.lon,103.863126,.00002);
console.log('PASS landmarks of Tokyo, Hong Kong and Singapore');
