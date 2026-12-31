// Building sets of single countries. A set is eight cells which replace
// the San Francisco cells on ordinary buildings: six walls, one street
// floor and one roof, in this order. Only the set of the country under
// the aircraft is resident: city-regional.js copies it over the spare
// layers behind the atlas. docs/map/world-regional-sets.md says how to
// add one. No imports: the tile worker and the tools read this table too.
export const regionalLayer=42;   // the first spare layer: cells.length in city-styles.js
// What a slot shows until the country's own picture is there. The repeat
// lengths of the replacement should be close to these.
export const fallbacks=['apartment_stucco','rear_stucco','apartment_brick','modern_midrise',
  'apartment_brick','civic_stone','gf_storefront','roof_tile'];

// aTint multiplies the linear albedo. Never 255 in all three channels:
// the shared shader takes pure white on layer 43 for a flag.
const linear=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4;
// A wall colour as seen on a photograph, for a cell whose plaster has
// the mean sRGB value `ground`.
export const paint=(colours,ground=[214,209,199])=>colours.map(c=>c.map((v,i)=>
  Math.min(250,Math.round(255*linear(v)/linear(ground[i])))));

const ochre=paint([[212,174,126],[220,188,144],[204,154,110],[196,138,104],[214,166,130],[224,202,166],[208,178,140],[186,126,98],[218,192,154]]);
const cream=paint([[224,206,172],[214,186,142],[206,168,124],[226,212,186],[212,178,150],[198,190,170]]);
const modern=paint([[222,206,176],[212,182,136],[226,216,196],[206,160,118],[216,196,160],[202,194,178]]);
const pale=[[250,250,250],[245,240,230],[238,230,216]];

/* id       the folder under regions/ and the name in the statistics
 * lands    rings of [lon,lat], a rough outline of the country
 * cells    [name, width, height, storeys, tints, side]: metres per
 *          repeat, colours, and the windowless wall (default stucco)
 * old, modern, houses, commerce, civic   which walls stand where. A name
 *          may repeat to make it more common.
 * cores    [lat, lon, km]: old towns. Inside the radius nearly every
 *          building is old, at twice the radius nearly none.
 * age      the share of old buildings everywhere else
 * tiled    share of tiled roofs: [old, modern, houses]
 * pitched  the largest [area, height] which gets an inferred hip or gable */
export const regions=[{
  id:'italy',
  lands:[
    [[7.5,43.77],[7.0,44.25],[6.85,45.1],[6.8,45.85],[7.9,45.98],[8.4,46.45],[8.8,46.05],[9.05,45.83],[9.3,46.5],[10.1,46.6],
      [10.5,46.87],[12.1,47.09],[12.4,46.75],[13.7,46.53],[13.4,46.2],[13.62,45.95],[13.92,45.62],[13.6,45.55],[12.9,45.3],[12.7,44.6],[13.9,43.6],[14.5,42.5],
      [16.3,42.0],[18.6,40.5],[18.6,39.7],[17.3,40.1],[17.4,38.7],[16.0,37.8],[15.55,37.95],[15.6,39.8],[14.0,40.5],[12.1,41.6],[10.9,42.2],[9.9,42.5],[10.2,43.8],[8.8,44.3]],
    [[12.2,38.2],[13.3,38.35],[15.7,38.35],[15.3,36.5],[12.3,37.5]],
    [[8.0,40.9],[9.15,41.28],[9.9,41.0],[9.8,39.0],[8.3,38.7]],
  ],
  cells:[
    ['italy_palazzo',7.2,7.6,2,ochre],
    ['italy_old_flats',7.6,6.6,2,ochre],
    ['italy_umbertino',7.6,8,2,cream],
    ['italy_balcony_flats',8,6.2,2,modern],
    ['italy_brick_flats',8,6.2,2,pale,'blank_brick'],
    ['italy_travertine',8,9,2,pale],
    ['italy_shops',8,4.4,1],
    ['italy_coppi',5,5,0,[[250,250,250],[238,226,214],[250,236,212],[226,206,196],[214,204,200]]],
  ],
  old:['italy_palazzo','italy_old_flats','italy_old_flats','italy_umbertino','italy_palazzo'],
  modern:['italy_balcony_flats','italy_balcony_flats','italy_brick_flats','italy_umbertino','italy_balcony_flats'],
  houses:['italy_old_flats','italy_old_flats','italy_balcony_flats'],
  commerce:['italy_umbertino','italy_travertine','italy_balcony_flats'],
  civic:['italy_travertine'],
  rear:'italy_old_flats',
  cores:[[41.8986,12.4768,2.4],[45.4642,9.19,1.7],[40.8505,14.2585,1.9],[45.0703,7.6869,1.6],[43.7712,11.2542,1.5],
    [45.4371,12.3326,2.6],[44.4939,11.3428,1.4],[44.4093,8.9317,1.5],[38.1157,13.3613,1.5],[45.4386,10.9928,1.3]],
  age:.22,
  tiled:[.86,.24,.93],
  pitched:[650,21],
}];

for(const r of regions) {
  r.named={};
  r.cells=r.cells.map(([name,width,height,floors,tints=pale,side='blank_stucco'],slot)=>
    r.named[name]={name,width,height,floors,index:regionalLayer+slot,tints,side,regional:true});
  for(const use of ['old','modern','houses','commerce','civic'])r[use]=r[use].map(name=>r.named[name]);
  r.rear=r.named[r.rear];
  [r.ground,r.roof]=r.cells.slice(6);
  r.boxes=r.lands.map(ring=>[0,1].map(i=>ring.map(p=>p[i])).map(a=>[Math.min(...a),Math.max(...a)]));
}

function inside(ring,lon,lat) {
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [x,y]=ring[i],[X,Y]=ring[j];
    if(y>lat!==Y>lat&&lon<(X-x)*(lat-y)/(Y-y)+x)hit=!hit;
  }
  return hit;
}
// Every building of a z14 cell asks with the same centre.
let lastLat=NaN,lastLon=NaN,last=null,share=0;
export function regionAt(lat,lon) {
  if(lat===lastLat&&lon===lastLon)return last;
  lastLat=lat;lastLon=lon;last=null;
  for(const r of regions)for(const [i,[[w,e],[s,n]]] of r.boxes.entries())
    if(lon>=w&&lon<=e&&lat>=s&&lat<=n&&inside(r.lands[i],lon,lat))last=r;
  share=last?oldShare(last,lat,lon):0;
  return last;
}
function oldShare(r,lat,lon) {
  let share=r.age;
  for(const [y,x,km] of r.cores) {
    const d=Math.hypot(lat-y,(lon-x)*Math.cos(lat*Math.PI/180))*111.195/km;
    share=Math.max(share,Math.min(.96,1.94-.98*d));
  }
  return share;
}

/** Wall, street floor and roof of an ordinary building in region r, which
 * regionAt() has just found for this place. roof undefined: a flat deck. */
export function regionalStyle(r,{area,height,key},{civic,commercial}) {
  const old=((key>>>20)&255)/256<share;
  const house=!civic&&!commercial&&area<380&&height<9;
  const list=civic?r.civic:commercial?r.commerce:old?r.old:house?r.houses:r.modern;
  const wall=list[(key>>>4)%list.length];
  // Tall post-war blocks end in a terrace.
  const tiled=!old&&height>22?0:r.tiled[house?2:old?0:1];
  return {wall,
    ground:civic||house&&key%4?undefined:r.ground,
    roof:((key>>>8)&255)/256<tiled?r.roof:undefined};
}

/** The far layer stores only cells of the base atlas. Give its ordinary
 * walls and roofs the same set as the buildings that replace them. */
const plain=/^(apartment_|house_siding|sunset_house|victorian|edwardian|rear_stucco|modern_midrise)/;
export function regionalSkyline(style,lat,lon,{height,seed}) {
  const r=height<38&&regionAt(lat,lon);
  if(!r)return style;
  const pick=list=>list[seed%list.length];
  if(style.roof.name==='roof_tile'){style.roof=r.roof;style.roofTint=pick(r.roof.tints);}
  const wall=style.wall.name==='civic_stone'?pick(r.civic):
    plain.test(style.wall.name)?pick(((seed*37)&255)/256<share?r.old:r.modern):null;
  if(wall){style.wall=style.side=wall;style.tint=wall.tints[(seed>>>3)%wall.tints.length];}
  return style;
}
