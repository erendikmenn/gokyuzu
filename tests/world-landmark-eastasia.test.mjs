// Landmarks of Tokyo, Hong Kong and Singapore against their published sizes.
import assert from 'node:assert/strict';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

const top=(m,x,z,r)=>Math.max(...m.points.filter(p=>Math.hypot(p.x-x,p.z-z)<r).map(p=>p.y));
const place=(m,lat,lon)=>{ close(m.site.lat,lat,.000002);close(m.site.lon,lon,.000002); };
const across=(m,y,x=0,z=0)=>[m.hit([x+400,y,z],[-1,0,0]).x-m.hit([x-400,y,z],[1,0,0]).x,m.hit([x,y,z+400],[0,0,-1]).z-m.hit([x,y,z-400],[0,0,1]).z];
for(const detail of [false,true]) {
  // Heights: the owners, and the Council on Tall Buildings for Hong Kong.
  for(const [id,height] of [['icc',484],['bank-of-china',367.4],['ifc-two',412],['central-plaza',374],['hsbc-main',185],
    ['artscience-museum',60],['supertree-grove',51],['esplanade',35],['tokyo-government',243.4],['cocoon-tower',203.65],['senso-ji',53.32],['tokyo-station',46.1]]) {
    const m=measure(id,detail);
    close(m.max.y,height,1.1,id);
    assert.ok(m.min.y<0,id+' stands in the ground');
    facing(m,id);m.dispose();
  }

  // Bank of China: four prisms end one after another.
  const b=measure('bank-of-china',detail),steps=new Set();
  for(const [x,z] of [[0,-18],[18,0],[0,18],[-18,0]])steps.add(Math.round(b.roof(x,z)/20));
  assert.ok(steps.size>=3,'prisms of different height '+[...steps]);b.dispose();

  // Marina Bay Sands: 191 m to the deck, 340 m long and 38 m wide, 66.5 m of
  // it in the air beyond the northern tower.
  const s=measure('marina-bay-sands',detail);
  place(s,1.2835,103.86083);
  close(Math.min(...[[-15.5,-9.7],[-10,-16],[-4,-22],[-24,6]].map(([x,z])=>s.roof(x,z))),198.2,.4,'garden on the roof');
  assert.equal(s.hit([33,150,-300],[0,0,1])?.z>-134,true,'nothing under the end of the deck');
  assert.ok(s.roof(33,-170)>197,'which is there');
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
  assert.ok(top(a,1.6,-11,8)>top(a,-40,21,8)+25,'fingers of different height');
  a.dispose();

  // Trees of 25 to 50 metres, and a walkway 22 metres up between two of them.
  const g=measure('supertree-grove',detail);
  for(const [x,z,h] of [[3.7,1,51],[29.1,-41.9,42],[-18.8,40.7,42],[-26.7,71.8,32]])close(top(g,x,z,9),h,1,'tree at '+x);
  close(g.roof(-37.2,0),22,.1,'walkway');g.dispose();

  // Flower Dome 38 m, Cloud Forest 58 m.
  const c=measure('cooled-conservatories',detail);
  close(top(c,0,-15,90),38,3,'Flower Dome');close(top(c,140,56,60),58,3,'Cloud Forest');
  facing(c,'cooled-conservatories');c.dispose();

  const e=measure('esplanade',detail);
  close(e.roof(-46.2,45.5),35,1.5,'concert hall');close(e.roof(-6.9,-47.3),35,1.5,'theatre');
  close(e.roof(75,20),13,.1,'foyer');e.dispose();

  // Singapore Flyer: 165 m high, a wheel of 150 m, 28 cabins.
  const f=measure('singapore-flyer',detail);
  close(f.max.y,165,2);close(f.max.x-f.min.x,150,5);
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
  close(k.roof(37.3,-2.6),38,.2,'lecture hall');k.dispose();

  // Sensō-ji: ridge of the hall 29.4 m, of the gate 21.7 m, pagoda 53.32 m.
  const j=measure('senso-ji',detail);
  place(j,35.714,139.79665);
  close(j.roof(.9,-82.4),29.4,1,'hall');close(j.roof(1.2,7.2),21.7,1,'gate');
  close(top(j,-56.5,-5.9,3),53.32,.05,'pagoda');
  close(across(j,13.3,.9,-82.4)[0],47.6,1.2,'eaves of the hall');
  assert.ok(j.hit([1.2,1.8,60],[0,0,-1]).z<0,'open passage through the gate');
  assert.equal(j.roof(-30,-40),undefined,'open court');
  j.dispose();

  // Tokyo Station: eaves 16.7 m, domes 37.6 m, finials 46.1 m.
  const w=measure('tokyo-station',detail);
  place(w,35.68124,139.76612);
  for(const [x,z] of [[-9.3,86],[-9.6,-112.3]]) {
    close(top(w,x,z,.6),46.1,.05,'finial');
    close(Math.max(...w.points.filter(p=>Math.hypot(p.x-x,p.z-z)>1&&Math.hypot(p.x-x,p.z-z)<1.5).map(p=>p.y)),37.6,.1,'dome');
  }
  assert.ok(w.max.z-w.min.z>300,'a front of more than 300 m');
  close(w.hit([-200,10,10],[1,0,0]).x,-20.2,.4,'front to the square');
  w.dispose();
}

// The centre of the wheel lies between its cabins on the map.
const flyer=landmarkSites.find(s=>s.id==='singapore-flyer');
close(flyer.lat,1.289409,.00002);close(flyer.lon,103.863126,.00002);
console.log('PASS landmarks of Tokyo, Hong Kong and Singapore');
