// Landmarks of Seoul, Beijing, Shanghai and Bangkok against their published
// sizes. Every model near and far.
import assert from 'node:assert/strict';
import { Triangle, Vector3 } from 'three';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

// id, latitude, longitude, bearing, height.
const all=[
  ['oriental-pearl',31.2418935,121.4952599,0,468],['shanghai-tower',31.2355644,121.5012695,0,632],['shanghai-wfc',31.2365779,121.5030406,null,492],['jin-mao',31.2372522,121.5013956,null,420.5],
  ['n-seoul-tower',37.551197,126.98822,null,236.7],['lotte-world-tower',37.512541,127.1026587,null,554.5],['building-63',37.5198504,126.9402485,321.7,null],['gyeongbokgung',37.578545,126.9769898,2.4,null],
  ['cctv-headquarters',39.9138112,116.4579677,0,234],['citic-tower',39.9115013,116.4602352,0,528],['birds-nest',39.991416,116.3904394,0,69],['grand-theatre',39.9033432,116.3835494,0,46.5],
  ['forbidden-city',39.9158959,116.3908148,357.8,35.2],['meridian-gate',39.9124792,116.3909856,357.8,null],['tiananmen',39.9073392,116.3912548,358.3,34.7],['temple-of-heaven',39.8822503,116.4066234,358,38.2],
  ['wat-arun',13.7436921,100.4889018,341,81.85],['wat-phra-kaew',13.7515027,100.4926112,351,41],['chakri-maha-prasat',13.7500333,100.4912779,357,null],['maha-nakhon',13.7233555,100.5282242,340.1,314.2],
];
const lights={};
for(const [id,lat,lon,bearing,height] of all) {
  const site=landmarkSites.find(s=>s.id===id);
  close(site.lat,lat,.000002,id);close(site.lon,lon,.000002,id);
  if(bearing!==null)close(site.bearing,bearing,.05,id+' bearing');
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    if(height)close(m.max.y,height,1.1,id);
    // Beside a river the ground falls away under the model.
    assert.ok(m.min.y<=(['oriental-pearl','wat-arun','building-63'].includes(id)?-11.9:-5),id+' stands in the ground: '+m.min.y);
    assert.equal(m.empty(),0,id+' empty faces');
    facing(m,id);m.dispose();
    lights[id]=[...(lights[id]||[]),glowing(site,detail)];
  }
  const [far,near]=lights[id];
  assert.ok(near>0&&far/near>.6&&far/near<1.5,id+' light, far and near '+(far/near).toFixed(2));
  floating(site);
}
// After dark a landmark is about as bright from a distance as from nearby.
function glowing(site,detail) {
  const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail),p=night.attributes.position,index=night.index.array;
  const bright=(g,i)=>{const c=g.attributes.color;return .21*c.getX(i)+.72*c.getY(i)+.07*c.getZ(i);};
  let light=0;
  for(let i=0;i<index.length;i+=3) {
    const v=bright(night,index[i]);
    if(v>.15&&v>=bright(day,index[i]))light+=v*new Triangle(...[0,1,2].map(k=>new Vector3().fromBufferAttribute(p,index[i+k]))).getArea();
  }
  day.dispose();night.dispose();
  return light;
}
// Nothing hangs in the air: from the ground every part is reached over parts
// which touch, near and far. And no part ends at the ground: what stands on
// it goes down four metres or lies between parts
// which do, for the ground may fall away.
function floating(site) {
  const deep=-3.9;
  for(const detail of [false,true]) {
    const label=site.id+(detail?' near':' far'),g=landmarkGeometry(site,0,detail),p=g.attributes.position,index=g.index.array,boxes=[];
    for(let i=0;i<index.length;i+=3) {
      const q=[0,1,2].map(k=>[p.getX(index[i+k]),p.getY(index[i+k]),p.getZ(index[i+k])]);
      const low=q.sort((a,b)=>a[1]-b[1]).filter(v=>v[1]<q[0][1]+.05);
      boxes.push([...[0,1,2].flatMap(a=>[Math.min(...q.map(v=>v[a])),Math.max(...q.map(v=>v[a]))]),...[0,2].map(a=>low.reduce((n,v)=>n+v[a]/low.length,0))]);
    }
    const near=(a,b,r)=>a[0]<b[1]+r&&b[0]<a[1]+r&&a[2]<b[3]+r&&b[2]<a[3]+r&&a[4]<b[5]+r&&b[4]<a[5]+r;
    const reached=boxes.filter(b=>b[2]<=deep);
    let rest=boxes.filter(b=>b[2]>deep);
    const feet=reached.slice();
    for(let i=0;i<reached.length&&rest.length;i++) {
      const next=[];
      for(const b of rest)(near(reached[i],b,.45)?reached:next).push(b);
      rest=next;
    }
    assert.equal(rest.length,0,label+' has loose parts, at '+rest.slice(0,2).map(b=>b.map(v=>v.toFixed(1))).join(' | '));
    for(const b of boxes)if(b[2]>deep&&b[2]<.3&&b[3]>b[2]+.3) {
      const [,,,,,,x,z]=b;
      const between=(p,q,u,v)=>feet.some(f=>f[q]<v+.3&&f[q+1]>v-.3&&f[p]<u+.3)&&feet.some(f=>f[q]<v+.3&&f[q+1]>v-.3&&f[p+1]>u-.3);
      assert.ok(feet.some(f=>x>f[0]-.6&&x<f[1]+.6&&z>f[4]-.6&&z<f[5]+.6)||between(0,4,x,z)&&between(4,0,z,x),label+' ends at the ground at '+b.map(v=>v.toFixed(1)));
    }
    g.dispose();
  }
}
const across=(m,y,x=0,z=0)=>[m.hit([x+400,y,z],[-1,0,0]).x-m.hit([x-400,y,z],[1,0,0]).x,m.hit([x,y,z+400],[0,0,-1]).z-m.hit([x,y,z-400],[0,0,1]).z];
for(const detail of [false,true]) {
  // Three pearls of the tower: 50, 45 and 14 metres.
  const p=measure('oriental-pearl',detail),wide=(low,high)=>2*Math.max(...p.points.filter(q=>q.y>low&&q.y<high).map(q=>Math.hypot(q.x,q.z)));
  close(wide(85,100),50,4,'lower pearl');close(wide(255,270),45,4,'upper pearl');p.dispose();

  // CITIC Tower: 78 metres at the foot, 54 at the waist, 69 at the top.
  const c=measure('citic-tower',detail);
  for(const [y,w] of [[14,77],[385,54],[525,69]])across(c,y).forEach(d=>close(d,w,2.5,'CITIC at '+y));
  c.dispose();

  // CCTV: the overhang begins 161 metres up, with free air below it and a
  // podium only on the far corner.
  const t=measure('cctv-headquarters',detail);
  assert.ok(t.hit([-40,0,50],[0,1,0])?.y>155,'free under the overhang');
  close(t.roof(40,-60),45,1,'podium');assert.ok(t.roof(-50,-50)>225,'high tower');assert.ok(t.roof(50,50)>205,'low tower');t.dispose();

  // National Stadium: 332 by 296 metres, open in the middle.
  const n=measure('birds-nest',detail);
  const steel=n.points.filter(q=>q.y>25);
  close(2*Math.max(...steel.map(q=>q.x)),296,8,'stadium');close(2*Math.max(...steel.map(q=>q.z)),332,8,'stadium');assert.ok(n.roof(0,0)<4,'pitch under the sky');n.dispose();

  // Opera house 212 by 144 metres, in its lake.
  const o=measure('grand-theatre',detail);
  close(across(o,1.2)[0],212,3,'opera');close(2*o.hit([0,1.2,300],[0,0,-1]).z,143.6,3,'opera');assert.ok(o.roof(85,75)<1,'lake');o.dispose();

  // Forbidden City: 8.13 metres of terrace, three halls and 35 metres in all.
  const f=measure('forbidden-city',detail);
  close(f.roof(45,0),8.13,.1,'terrace');close(f.roof(0,0),35,1.5,'Supreme Harmony');
  close(f.roof(0,-64.5),27.7,1.5,'Central Harmony');assert.ok(f.roof(0,-123.5)>26,'Preserving Harmony');f.dispose();

  // Temple of Heaven: terraces 90.3, 79.3 and 68.2 metres across, 5.2 high.
  const h=measure('temple-of-heaven',detail);
  close(h.roof(25,12),5.2,.1,'upper terrace');close(h.roof(25,28),3.5,.2,'middle terrace');
  for(const [y,d] of [[1,90.3],[2.9,79.3],[4.6,68.2]]) { const a=2.3,s=Math.sin(a),k=Math.cos(a),q=h.hit([200*s,y,200*k],[-s,0,-k]);close(2*Math.hypot(q.x,q.z),d,2,'terrace at '+y); }
  h.dispose();

  // Throne hall in Seoul: two tiers of 1.36 metres; the banquet hall is open below.
  const g=measure('gyeongbokgung',detail);
  close(g.roof(19.5,14),2.72,.1,'royal terrace');assert.ok(g.roof(-95.8,-130)>21,'Gyeonghoeru');
  assert.ok(g.hit([-88.5,2,-127.4],[0,1,0]).y>5.5,'open under Gyeonghoeru');g.dispose();

  // MahaNakhon: 39.4 metres square under the spiral, less at the top.
  const k=measure('maha-nakhon',detail);
  across(k,15).forEach(d=>close(d,39.4,.2,'MahaNakhon'));
  assert.ok(Math.min(...across(k,308,-3,3))<36,'pixels missing at the top');k.dispose();

  // Wat Arun: four towers at the corners, a terrace at 5.2 metres.
  const w=measure('wat-arun',detail);
  for(const x of [-21,21])for(const z of [-21,21])close(w.roof(x,z),34.5,.6,'corner tower');
  close(w.roof(27,8),5.2,.1,'terrace over the river');w.dispose();
}
assert.deepEqual(landmarkSites.filter(s=>s.sacred&&s.id.startsWith('wat-')).map(s=>s.id).sort(),['wat-arun','wat-phra-kaew']);
console.log('PASS landmarks of Seoul, Beijing, Shanghai and Bangkok');
