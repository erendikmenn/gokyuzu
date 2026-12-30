import assert from 'node:assert/strict';
import { cityLayer, townsNear } from '../src/maps/world/chart-cities.js';
import { cells } from '../src/maps/world/chart-cities-data.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { chartOccupied } from '../src/ui/chart-symbols.js';
import { crossesLabel, drawRoute } from '../src/ui/map-draw.js';

const all = Object.values(cells).flat();
assert.equal(all.length,7289);
for (const [id,rows] of Object.entries(cells)) {
  let last=-1;
  for(const [rank,x,y,name] of rows) {
    assert(rank>=last && rank<=10 && Number.isInteger(rank));
    assert(name && name===name.trim() && !/[\u0000-\u001f]|\s\s/.test(name));
    assert(Math.abs(x)<=18000000 && Math.abs(y)<=9000000);
    assert.equal((Math.floor(x/500000)+36)+(Math.floor(y/500000)+18)*72,+id);
    last=rank;
  }
}
assert.equal(all.filter(t=>t[3]==='Niamey').length,1);
for (const [lon,lat,name] of [
  [7.0964,13.4916,'Maradi'],[28.97428,41.01760,'İstanbul'],
  [8.9048,47.5526,'Frauenfeld'],[105.973,49.462,'Darkhan'],
  [8.5481,47.382,'Zürih'],[-118.23199,34.04922,'Los Angeles'],
  [6.14,46.21,'Cenevre'],[12.481,41.898,'Roma'],[16.365,48.202,'Viyana'],
  [23.731,37.985,'Atina'],[-.119,51.502,'Londra'],[71.428,51.181,'Astana'],
  [26.098,44.435,'Bükreş'],[120.618,31.302,'Suzhou'],[15.758,-12.748,'Huambo']
]) {
  const here=townsNear(freeGrid({lon,lat}),0,0,300,10);
  assert(here.some(p=>p.name===name),name);
}

// Compare the indexed search to an exhaustive projection at the date line,
// across the polar cap, at a cell corner and just outside a real survey.
function matchesFullScan(utm,cx,cz,radius,limit) {
  const expected=[];
  for (const [rank,x,y,name] of all) if(rank<=limit) {
    const [u,v]=utm.fwd(x/1e5,y/1e5);
    if(Math.hypot(u-cx,-v-cz)<=radius)expected.push(name);
  }
  const found=townsNear(utm,cx,cz,radius,limit);
  assert.deepEqual(found.map(t=>t.name).sort(),expected.sort());
  return found;
}
const bering=freeGrid({lon:179.998,lat:67});
const names=matchesFullScan(bering,0,0,550000,10).map(t=>t.name);
assert(names.includes('Egvekinot') && names.includes('Beringovskiy'));
for(const [lon,lat,r] of [[-179.999,-16,440000],[5,50,140000],[45,88,1300000],
  [150,-82,4400000],[28.98,41,180000],[0,0,24000000]]) {
  const grid=freeGrid({lon,lat});
  matchesFullScan(grid,3812,-1900,r,10);
}

// Panning away from the aircraft uses the oblique route's grid, including
// the longitude seam. Do not query cells at the aircraft's previous centre.
for (const [from,to] of [
  [{lon:28.7,lat:41.27},{lon:-73.78,lat:40.64}],
  [{lon:139.78,lat:35.55},{lon:-122.37,lat:37.62}],
]) {
  const grid=routeProjection(from,to);
  for(const [lon,lat,r] of [[179.5,53,450000],[-118.3,34.05,75000],
                           [8.55,47.38,175000],[-4.5,57,3000000]]) {
    const [u,v]=grid.fwd(lon,lat);
    matchesFullScan(grid,u,-v,r,8);
  }
}

// At a clear scale Zurich receives one label. Manual survey text,
// waypoints, procedure geometry, the player and buttons take precedence.
const origin={lon:8.54806,lat:47.38193};
const utm=freeGrid(origin);
let projections=0;
const draw=cityLayer({inv:utm.inv,fwd:(x,y)=>{projections++;return utm.fwd(x,y);},
  get revision(){return utm.revision;}});
const width=t=>7*t.length;
const ctx = new Proxy({measureText:t=>({width:width(t)})},{get(o,k){return o[k]??(()=>{});}});
const empty={waypoints:[]};
function render({W=970,H=665,s=.017,cx=0,cz=0,angle=0,route=empty,labels,player,placed=[]}={}) {
  const a=Math.cos(angle), b=Math.sin(angle);
  const PX=(x,z)=>W/2+s*(a*(x-cx)+b*(z-cz)),PY=(z,x)=>H/2+s*(a*(z-cz)-b*(x-cx));
  const captured=[], base=placed.slice();
  function label(name,x,y) {
    const l=x-width(name)/2,r=x+width(name)/2;
    assert(l>=4&&r<=W-4&&y>=9&&y<H-9);
    assert(!chartOccupied(placed,l,y-7,r,y+7),name);
    assert(!crossesLabel(route,PX,PY,l,y-7,r-l,14),name);
    placed.push(l,y-7,r,y+7);
    captured.push(name);
    return true;
  }
  draw({ctx,view:{s,cx,cz},W,H,PX,PY,route,labels,placed,player,label,sans:'system-ui'});
  assert.deepEqual(placed,base);
  return captured;
}
const central='Zürih';
assert(render().includes(central));
const first=projections;
assert(first>0);
assert(render({cx:100,cz:30}).includes(central));
assert.equal(projections,first,'do not reproject on every frame');
assert(!render({labels:[{t:central}]}).includes(central));
assert(!render({placed:[446,304,513,356]}).includes(central));
assert(render({placed:[464,326,509,339]}).includes(central),'try a nearby label slot above a landmark');
assert(render({placed:[448,302,507,350]}).includes(central),'clear two lines of landmark names downtown');
assert(!render({s:.0025,placed:[464,326,509,339]}).includes(central),'do not displace a city at country scale');
assert(!render({player:{x:150,z:210}}).includes(central));
const route={waypoints:[{x:12500,z:0,kind:'wpt',name:'1'}],altFor:()=>800,legStart:()=>({x:-12500,z:0})};
assert(!render({route}).includes(central));
for(const [W,H] of [[970,665],[320,478],[500,215],[285,144]]) {
  const placed=[W-58,0,W,202,0,H-80,235,H];
  // A very shallow panel reserves its centre for the ruler. Pan the
  // settlement into the clear upper-right area for that case.
  const clear = H===144
    ? render({W,H,s:.0025,cx:-18400,cz:15000,placed})
    : render({W,H,s:.0025,angle:1.9,placed});
  assert(clear.includes(central),W+'x'+H);
  assert(!render({W,H,s:.0025,angle:-2.35,placed,route}).includes(central));
}
const reserved=[];
drawRoute(ctx,route,(x)=>x/100+500,(z)=>z/100+350,
  {big:true,width:970,height:665,textBounds:reserved});
assert(reserved.length>=4 && chartOccupied(reserved,622,349,628,351));
const before=projections;
assert(utm.follow({x:310000,z:0}));
render({s:.0025});
assert(projections>before,'cached projection expires on free flight rebase');
console.log('PASS 7,289 native names, poles, date line, rotated screens, route priority, cache and free flight');
