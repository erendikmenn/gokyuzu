// Loaded only by the open navigation chart, after its plan, procedure
// and native survey names have claimed their screen space.
import { cells } from './chart-cities-data.js';
import { chartOccupied } from '../../ui/chart-symbols.js';
import { crossesLabel } from '../../ui/map-draw.js';
import { LANG } from '../../i18n/index.js';

const scales=[0,.000055,.00016,.00028,.0007,.0014,.0025,.0045,.007,.012,.016];
const centered=[0], nearby=[0,-20,20], close=[0,-20,20,30,-30];
function rankFor(scale) {
  let index=scales.length-1;
  while(index>0 && scale<scales[index])index--;
  return index;
}

// Nearby cells in geographic degrees. Wrap longitude, clip at the poles,
// then project the points themselves in the active great-circle / free grid.
export function townsNear(utm,x,z,radius,limit) {
  const {lon,lat}=utm.inv(x,-z);
  const dy=radius/110000;
  const pole=Math.min(90,Math.abs(lat)+dy);
  const dx=Math.min(180,dy/Math.cos(pole*Math.PI/180));
  const south=Math.max(0,Math.floor((lat-dy+90)/5));
  const north=Math.min(35,Math.floor((lat+dy+90)/5));
  const west=Math.floor((lon-dx+180)/5);
  const east=Math.min(west+71,Math.floor((lon+dx+180)/5));
  const rows=[];
  for(let j=south;j<=north;j++)for(let i=west;i<=east;i++){
    const cell=cells[72*j+(i%72+72)%72];
    if(!cell)continue;
    for(const [rank,lng,phi,name,english] of cell){
      if(rank>limit)break; // every cell sorted by priority at build time
      const [u,v]=utm.fwd(lng/1e5,phi/1e5);
      const dist=(u-x)**2+(v+z)**2;
      if(dist<=radius*radius)rows.push({rank,name,shown:LANG!=='tr' && english || name,x:u,z:-v,dist});
    }
  }
  rows.sort((a,b)=>a.rank-b.rank || a.dist-b.dist);
  return rows;
}

// One projected neighbourhood per chart. A small margin absorbs ordinary
// panning and aircraft tracking. A free-flight rebase invalidates it.
export function cityLayer(utm) {
  let cache;
  return ({ctx,view,W,H,PX,PY,route,placed,player,labels,label,sans,scaleEdge=42,twoColumns=false})=>{
    const {cx,cz,s}=view;
    const rank=rankFor(s), radius=Math.hypot(W,H)/(2*s);
    if(!cache || cache.revision!==utm.revision || cache.rank!==rank ||
        Math.hypot(cache.cx-cx,cache.cz-cz)+radius>cache.radius) {
      const margin=1.43*radius;
      const rows=townsNear(utm,cx,cz,margin,rank);
      cache={revision:utm.revision,rank,cx,cz,radius:margin,rows};
    }
    const quota=Math.min(22,Math.max(1,Math.floor(W*H/43000)));
    const compact=W<600 || H<400;
    const count=placed.length;
    // Reserve the pilot, the cursor readout, lower hint and both scales.
    placed.push(0,0,152,46,0,H-scaleEdge,W,H,0,H-scaleEdge-40,250,H);
    if(twoColumns)placed.push(W-96,0,W,96);
    const px=player&&PX(player.x,player.z), py=player&&PY(player.z,player.x);
    if(player)placed.push(px-21,py-21,px+21,py+21);
    let shown=0;
    for(const item of cache.rows){
      const x=PX(item.x,item.z), y=PY(item.z,item.x);
      if(x<10||x>W-10||y<12||y>H-12)continue;
      if(labels?.some(l=>l.t===item.name && s>=(l.min||.012)))continue;
      const major=item.rank<=3;
      const font=(major&&!compact?'750 12.5px ':'650 11px ')+sans;
      ctx.font=font;
      const w=ctx.measureText(item.shown).width, left=x-w/2, right=x+w/2;
      if(left<8||right>W-8)continue;
      if(crossesLabel(route,PX,PY,left-3,y-9,w+6,18))continue;
      // At city scales a landmark can occupy downtown. Try a nearby line
      // without ever moving its marker, covering the pilot or crossing a leg.
      if(player && Math.abs(px-x)<21 && Math.abs(py-y)<21)continue;
      const slots=compact || item.rank>2 || s<.0045 ? centered : s<.01 ? nearby : close;
      for(const dy of slots){
        const ty=y+dy;
        if(ty<12||ty>H-12||chartOccupied(placed,left-5,ty-10,right+5,ty+10))continue;
        if(dy && crossesLabel(route,PX,PY,left-3,Math.min(y,ty)-9,w+6,18+Math.abs(dy)))continue;
        if(!label(item.shown,x,ty,major?'#e1edf9e0':'#c9dbefca',font,'center'))continue;
        placed.push(left-14,ty-18,right+14,ty+18);
        shown++;
        break;
      }
      if(shown>=quota)break;
    }
    placed.length=count;
  };
}
