// Landmarks of Seoul, Beijing, Shanghai and Bangkok against their published
// sizes. Every model near and far.
import assert from 'node:assert/strict';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { floating, glowing } from './world-landmark-ground.mjs';
import { close, facing, lifted, measure } from './world-landmark-measure.mjs';

// id, latitude, longitude, bearing, height.
const all=[
  ['oriental-pearl',31.2418935,121.4952599,0,468],['shanghai-tower',31.2355644,121.5012695,0,632],['shanghai-wfc',31.2365779,121.5030406,null,492],['jin-mao',31.2372522,121.5013956,null,420.5],
  ['n-seoul-tower',37.551197,126.98822,null,236.7],['lotte-world-tower',37.512541,127.1026587,null,554.5],['building-63',37.5198504,126.9402485,321.7,null],['gyeongbokgung',37.578545,126.9769898,2.4,null],
  ['cctv-headquarters',39.9138112,116.4579677,0,234],['citic-tower',39.9115013,116.4602352,0,528],['birds-nest',39.991416,116.3902864,0,69],['grand-theatre',39.9033432,116.3835494,0,46.5],
  ['forbidden-city',39.9158959,116.3908148,357.8,35.2],['meridian-gate',39.9124792,116.3909856,357.8,null],['tiananmen',39.9073392,116.3912548,358.3,34.7],['temple-of-heaven',39.8822503,116.4066234,358,38.2],
  ['wat-arun',13.7436921,100.4889018,341,61.2],['wat-phra-kaew',13.7515027,100.4926112,356.5,41],['chakri-maha-prasat',13.7500333,100.4912779,357,51],['maha-nakhon',13.7233555,100.5282242,340.1,314.2],
];
const lights={};
for(const [id,lat,lon,bearing,height] of all) {
  const site=landmarkSites.find(s=>s.id===id);
  close(site.lat,lat,.000002,id);close(site.lon,lon,.000002,id);
  if(bearing!==null)close(site.bearing,bearing,.05,id+' bearing');
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    if(height)close(m.max.y+(site.sinkM||0),height,1.1,id);
    // Beside a river the ground falls away under the model.
    assert.ok(m.min.y<=(['oriental-pearl','wat-arun','building-63'].includes(id)?-11.9:-5),id+' stands in the ground: '+m.min.y);
    assert.equal(m.empty(),0,id+' empty faces');
    facing(m,id);m.dispose();
    lights[id]=[...(lights[id]||[]),glowing(site,detail)];
  }
  const [far,near]=lights[id];
  // The panes of CCTV are as tall as four floors, brighter ones read as slabs.
  assert.ok(near>0&&far/near>(id==='cctv-headquarters'?.5:.6)&&far/near<1.5,id+' light, far and near '+(far/near).toFixed(2));
  floating(site);
}
const across=(m,y,x=0,z=0)=>[m.hit([x+400,y,z],[-1,0,0]).x-m.hit([x-400,y,z],[1,0,0]).x,m.hit([x,y,z+400],[0,0,-1]).z-m.hit([x,y,z-400],[0,0,1]).z];
for(const detail of [false,true]) {
  // Three pearls of the tower: 50, 45 and 14 metres.
  const p=measure('oriental-pearl',detail),wide=(low,high)=>2*Math.max(...p.points.filter(q=>q.y>low&&q.y<high).map(q=>Math.hypot(q.x,q.z)));
  close(wide(92,105),50,3,'lower pearl');close(wide(255,270),45,4,'upper pearl');close(wide(344,360),14,1,'top pearl');
  assert.ok(Math.max(...p.points.filter(q=>q.y<-1).map(q=>Math.hypot(q.x,q.z)))<61,'legs end in their plinths');p.dispose();

  // Shanghai Tower: the notch begins in the south-west, turns clockwise and
  // ends in the north. The crown climbs clockwise from it to 632 metres.
  const u=measure('shanghai-tower',detail);
  const notch=y=>{
    const r=Array.from({length:180},(_,i)=>{ const a=i*Math.PI/90,p=u.hit([300*Math.sin(a),y,-300*Math.cos(a)],[-Math.sin(a),0,Math.cos(a)]);return Math.hypot(p.x,p.z); });
    const less=i=>Math.min(r[(i+60)%180],r[(i+120)%180])-r[i];
    return 2*r.reduce((best,_,i)=>less(i)>less(best)?i:best,0);
  };
  close(notch(45),240,8,'notch at the foot');close(notch(552),348,8,'notch at the top');
  const size=y=>[0,60,120,180,240,300].reduce((s,d)=>{ const a=(d+(y<100?0:108)+30)*Math.PI/180,p=u.hit([300*Math.sin(a),y,-300*Math.cos(a)],[-Math.sin(a),0,Math.cos(a)]);return s+Math.hypot(p.x,p.z); },0);
  close(size(552)/size(47),.592,.03,'taper');
  const crown=turn=>Math.max(...u.points.filter(q=>q.y>570&&Math.hypot(q.x,q.z)>15&&Math.abs(((Math.atan2(q.x,-q.z)*180/Math.PI-348-turn+900)%360)-180)<25).map(q=>q.y));
  assert.ok(crown(-45)>crown(45)+20,'crown climbs clockwise');u.dispose();

  // The World Financial Center ends in a blade along 50 degrees.
  const b=measure('shanghai-wfc',detail),blade=(x,z)=>{ const a=b.hit([200*x,485,200*z],[-x,0,-z]);return 2*Math.hypot(a.x,a.z); };
  assert.ok(blade(.641,-.768)>60&&blade(.768,.641)<20,'blade');assert.ok(b.hit([200*.768,457,200*.641],[-.768,0,-.641])===undefined,'opening');
  // The opening is 60 % of the blade wide at the sill, 77 % at the head.
  for(const [y,w] of [[441,51.4],[457,58],[473,64.6]]) { const q=k=>b.hit([0,y,0],[k*.641,0,-k*.768]);close(Math.hypot(q(1).x-q(-1).x,q(1).z-q(-1).z),w,.6,'opening at '+y); }
  close(blade(.641,-.768),84.8,.6,'width of the blade');
  close(b.roof(60,40),19,.5,'shopping hall');b.dispose();

  // Lotte World Tower opens at its two sharp corners.
  const l=measure('lotte-world-tower',detail),split=(x,z,y)=>{ const a=l.hit([200*x,y,200*z],[-x,0,-z]);return a?Math.hypot(a.x,a.z):0; };
  assert.ok(split(.926,.378,540)<5&&split(-.378,.926,540)>6,'seam of the tower');l.dispose();

  const gold=measure('building-63',detail);close(gold.roof(26,9),249,1.5,'63 Building');
  // Its long walls are one sheet of gold glass: every storey has one shade
  // from end to end, a little lighter than the one below. Two pairs of dark
  // belts and a grey core are on the narrow sides only.
  const red=(x,y,z,...to)=>gold.colour([x,y,z],to)[0],pane=(x,y)=>red(x,y,-100,0,0,1);
  let below=0;
  for(const y of [22,79.5,110,149.5,200]) {
    const gleam=pane(7.3,y),next=pane(7.3,y+4);
    for(const x of [-26,-22.2,-3,11,15,26])assert.equal(pane(x,y),gleam,'one shade across at '+y);
    assert.ok(next>=gleam&&next<1.06*gleam,'smooth gold at '+y);assert.ok(gleam>below,'lighter at '+y);below=gleam;
  }
  assert.ok(below<1.6*pane(7.3,22),'gold at the top');
  for(const y of [79.5,83.3,149.5,153.3])assert.ok(red(100,y,9,-1,0,0)<.3*red(100,110,9,-1,0,0),'belt at '+y);
  const core=gold.colour([100,110,0],[-1,0,0]);assert.ok(core[0]<1.1*core[2],'grey core');gold.dispose();
  const ns=measure('n-seoul-tower',detail);close(across(ns,92.8)[0],24,1.5,'deck of N Seoul Tower');
  // The lattice mast next to it: 22 metres wide at the foot, 110 metres high.
  const mast=ns.points.filter(q=>q.x<-56);
  close(Math.max(...mast.map(q=>q.y)),110.4,.3,'lattice mast');close(Math.max(...mast.map(q=>q.x))-Math.min(...mast.map(q=>q.x)),22,.6,'foot of the mast');ns.dispose();

  // CITIC Tower: 78 metres at the foot, 54 at the waist, 69 at the top.
  const c=measure('citic-tower',detail);
  for(const [y,w] of [[14,77],[385,54],[525,69]])across(c,y).forEach(d=>close(d,w,2.5,'CITIC at '+y));
  c.dispose();

  // CCTV: the overhang begins 161 metres up, with free air below it and a
  // podium only on the far corner.
  const t=measure('cctv-headquarters',detail);
  assert.ok(t.hit([-40,0,50],[0,1,0])?.y>155,'free under the overhang');
  close(t.roof(40,-60),45,1,'podium');close(t.roof(-50,-50),231.7,1,'high tower');close(t.roof(50,50),197.8,1,'low tower');t.dispose();

  // National Stadium: 332 by 296 metres, open in the middle.
  const n=measure('birds-nest',detail);
  const steel=n.points.filter(q=>q.y>25);
  close(2*Math.max(...steel.map(q=>q.x)),296,8,'stadium');close(2*Math.max(...steel.map(q=>q.z)),332,8,'stadium');assert.ok(n.roof(0,0)<4,'pitch under the sky');n.dispose();

  // Opera house 212 by 144 metres, in its lake.
  const o=measure('grand-theatre',detail);
  close(across(o,1.2)[0],212,3,'opera');close(2*o.hit([0,1.2,300],[0,0,-1]).z,143.6,3,'opera');assert.ok(o.roof(100,90)===undefined,'the lake belongs to the map');o.dispose();

  // Forbidden City: 8.13 metres of terrace, three halls and 35 metres in all.
  const f=measure('forbidden-city',detail);
  close(f.roof(45,0),8.13,.1,'terrace');close(f.roof(0,0),35,1.5,'Supreme Harmony');
  close(f.roof(0,-64.5),27.7,1.5,'Central Harmony');assert.ok(f.roof(0,-123.5)>26,'Preserving Harmony');

  assert.ok(f.roof(30,73)>2&&!(f.roof(30,79)>1),'front of the lowest terrace');f.dispose();

  // Meridian Gate: the main hall is 60 metres wide.
  const e=measure('meridian-gate',detail,false);close(e.hit([41,16,2],[-1,0,0]).x-e.hit([-41,16,2],[1,0,0]).x,60,1.2,'hall over the gate');
  for(const x of [-51,51]) {
    // Three metres beside the ridge and the finial.
    const side=x+(x<0?3:-3);
    for(const z of [20,41.5,62])close(e.roof(side,z),19.2,.3,'gallery on the arm');
    for(const z of [0,83])close(e.roof(side,z),26,.5,'pavilion on the arm');
  }
  // Its doors are not more than a metre below the squares on both sides.
  lifted('meridian-gate',detail,-1.5);e.dispose();

  // Tiananmen: the frame over the passage stands upright.
  const a=measure('tiananmen',detail),front=(x,y)=>a.hit([x,y,100],[0,0,-1]).z;
  const step=(x,y,X,Y)=>{ for(let t=0;t<=5;t+=.05)if(Math.abs(front(x+X*(t+.05),y+Y*(t+.05))-front(x+X*t,y+Y*t))>.2)return t;return 5; };
  const wide3=step(0,11,1,0)+step(0,11,-1,0),tall=step(0,11,0,1)+step(0,11,0,-1);
  close(wide3,2.7,.2,'frame');assert.ok(tall>1.2*wide3&&tall<4,'upright frame, '+tall.toFixed(2)+' high');a.dispose();

  // Temple of Heaven: terraces 90.3, 79.3 and 68.2 metres across, 5.2 high.
  const h=measure('temple-of-heaven',detail,false);
  close(h.roof(25,12),5.2,.1,'upper terrace');close(h.roof(25,28),3.5,.2,'middle terrace');
  for(const [y,d] of [[1,90.3],[2.9,79.3],[4.6,68.2]]) { const a=2.3,s=Math.sin(a),k=Math.cos(a),q=h.hit([200*s,y,200*k],[-s,0,-k]);close(2*Math.hypot(q.x,q.z),d,2,'terrace at '+y); }
  for(const [x,z] of [[-49.8,70.9],[55.8,70.2]])close(h.roof(x,z),12.3,.8,'side hall');
  // The hall sinks to the level of its court, the side halls stay on theirs.
  lifted('temple-of-heaven',detail,-1.5);
  const sunk=measure('temple-of-heaven',detail);close(sunk.roof(-49.8,70.9),h.roof(-49.8,70.9),.01,'side hall on its ground');sunk.dispose();h.dispose();

  // Throne hall in Seoul: two tiers of 1.36 metres; the banquet hall is open below.
  const g=measure('gyeongbokgung',detail);
  close(g.roof(19.5,14),2.72,.1,'royal terrace');assert.ok(g.roof(0,-37.5)>7,'corridor closes the yard');assert.ok(g.roof(-95.8,-130)>21,'Gyeonghoeru');
  assert.ok(g.hit([0,2.86,13.5],[0,0,-1]).z>5,'throne hall on its terrace');assert.ok(g.hit([-88.5,2,-127.4],[0,1,0]).y>5.5,'open under Gyeonghoeru');
  for(const [x,z,y] of [[-1,-58,13.6],[0,90,17],[54,26,7.6],[-54,26,7.6],[33,90,7.6],[-33,90,7.6],[33,-37.5,7.6],[-33,-37.5,7.6]])close(g.roof(x,z),y,.3,'hall or corridor of Gyeongbokgung at '+x+' '+z);
  // The gates have hipped roofs: beyond the end of the ridge the roof slopes
  // down evenly, where a gable would fall off.
  for(const [x,z,y] of [[5,291,17.7],[5.5,90,13.9],[5.2,177,12.7]])close(g.roof(x,z),y,.4,'hip of the gate at '+z);
  g.dispose();

  // Chakri hall: the two outer spires are nine metres lower than the middle
  // one. The long roofs are red, their borders green.
  const ch=measure('chakri-maha-prasat',detail);
  for(const s of [-1,1])close(Math.max(...ch.points.filter(q=>q.x*s>25).map(q=>q.y)),42,.1,'outer spire');
  const [r5,g5]=ch.colour([18.8,60,-1.5],[0,-1,0]),[r6,g6]=ch.colour([18.8,60,-7],[0,-1,0]);
  assert.ok(r5>3*g5,'red tiles');assert.ok(g6>1.5*r6,'green border');ch.dispose();

  // MahaNakhon: 39.4 metres square under the spiral, less at the top.
  const k=measure('maha-nakhon',detail);
  across(k,60).forEach(d=>close(d,39.4,.2,'MahaNakhon'));
  assert.ok(Math.min(...across(k,308,-3,3))<36,'pixels missing at the top');k.dispose();

  // The eight towers east of Wat Phra Kaew, from north to south.
  const t8=measure('wat-phra-kaew',detail),want=['white','blue','pink','green','purple','light','red','yellow'];
  const seen=[[52.4,-63.9],[54.1,-44],[53.6,-26],[55.5,-6.5],[58.3,10.5],[60.1,28.9],[62.7,43],[64.1,62]].map(([x,z])=>{
    const c=[];for(let y=3;y<16;y+=.5) { const v=t8.colour([x+40,y,z],[-1,0,0]);if(v)c.push(v); }
    return c.sort((a,b)=>Math.max(...b)-Math.min(...b)-Math.max(...a)+Math.min(...a))[0];
  });
  const kind=([r,g,b])=>{ const hi=Math.max(r,g,b),lo=Math.min(r,g,b);return hi-lo<.3*hi?'white':r===hi&&b>g&&g>.3*r?'pink':r===hi?(g>.35*r?'yellow':'red'):g===hi?'green':r>g*1.2?'purple':g>.65*b?'light':'blue'; };
  assert.deepEqual(seen.map(kind),want,'colours of the towers '+JSON.stringify(seen.map(c=>c.map(v=>+v.toFixed(2)))));t8.dispose();

  // Wat Arun: four towers at the corners, a terrace at 5.2 metres, two more
  // on the way up and a slim head, as on photographs.
  const w=measure('wat-arun',detail);
  for(const x of [-21,21])for(const z of [-21,21])close(w.roof(x,z),26.7,.6,'corner tower');
  close(w.roof(27,8),5.2,.1,'terrace over the river');
  close(w.roof(3,11.8),12.7,.1,'first terrace of the tower');close(w.roof(3,8.5),20.4,.1,'second terrace of the tower');
  for(const [y,d,o] of [[11,27.5,5],[19,20,5],[28,11,0],[36,9.2,0],[50,4,0]])across(w,y,o,o).forEach(v=>close(v,d,.7,'Wat Arun at '+y));
  w.dispose();
}
assert.deepEqual(landmarkSites.filter(s=>s.sacred&&s.id.startsWith('wat-')).map(s=>s.id).sort(),['wat-arun','wat-phra-kaew']);
console.log('PASS landmarks of Seoul, Beijing, Shanghai and Bangkok');
