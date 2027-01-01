// Decode *each* polygon, not each MVT feature. OpenMapTiles groups
// unrelated buildings by render height; one feature can contain an entire
// neighbourhood. Keep the original rings, including interior courtyards.
import { heightSurvey,heightTags } from './city-height-survey.js';
import { classifyRings } from '@mapbox/vector-tile';
import { dimensions, featureSeed } from './city-styles.js';
import { regionalHeight,underground,wallShape,wholePalace } from './city-regions.js';

function signedArea(ring) {
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=ring[i-1].x*ring[i].y-ring[i-1].y*ring[i].x;
  return sum*.5;
}

function within(rings,x,y) {
  let hit=false;
  for(const r of rings)for(let i=1;i<r.length;i++) {
    const a=r[i-1],b=r[i];
    if(a.y>y!==b.y>y&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }
  return hit;
}

// Walk around a thin plan. A town wall has open ground on most of its outline
// and is thin apart from its towers. The front of a house leans on the house,
// a school with long wings has a thick part, a canopy covers a platform. The
// front of a high house can stand a few metres off in the map, and a wing of
// three storeys has a building at its end. No house is 300 m long: a wall like
// that of Ávila may have more towers, and more houses that lean on it.
function standsFree(rings,near,scale,barred,height) {
  const reach=height>7?[1,3,6]:[1];
  let all=0,open=0,deep=0,bar=0,joined=0;
  for(const r of rings)for(let i=1;i<r.length;i++) {
    const a=r[i-1],dx=r[i].x-a.x,dy=r[i].y-a.y,length=Math.hypot(dx,dy);
    if(!length)continue;
    const nx=dy/length/scale,ny=-dx/length/scale,count=Math.ceil(length*scale/3),share=length/count;
    for(let k=.5;k<count;k++) {
      const x=a.x+dx*k/count,y=a.y+dy*k/count;
      all+=share;
      const built=reach.find(d=>{
        const u=x+d*nx,v=y+d*ny;
        return near.some(q=>q[0]<=u&&q[2]>=u&&q[1]<=v&&q[3]>=v&&within(q[4],u,v));
      });
      if(!built)open+=share;
      if(built===1)joined+=share;
      if(within(rings,x-8*nx,y-8*ny))deep+=share;
      if(barred(x,y))bar+=share;
    }
  }
  const long=all*scale>=600;
  return open>=.65*all&&(height<=10||joined<(long?.25:.12)*all)&&deep<(long?.2:.15)*all&&bar<.3*all;
}

const touches=(rings,near,scale)=>near.length>0&&rings[0].some(a=>near.some(q=>q[4][0].some((b,i,r)=>{
  if(!i)return false;
  const c=r[i-1],dx=b.x-c.x,dy=b.y-c.y,t=Math.max(0,Math.min(1,((a.x-c.x)*dx+(a.y-c.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(a.x-c.x-t*dx,a.y-c.y-t*dy)*scale<.6;
})));

// Does a bridge or an elevated road pass over this outline, or a lane beside it?
function spanned(rings,x0,z0,x1,z1,spans,extent,scale) {
  return spans.some(([a,b,size,side])=>{
    const pad=side/scale,k=extent/size,ax=a.x*k,ay=a.y*k,dx=b.x*k-ax,dy=b.y*k-ay;
    if(Math.min(ax,ax+dx)>x1+pad||Math.max(ax,ax+dx)<x0-pad||Math.min(ay,ay+dy)>z1+pad||Math.max(ay,ay+dy)<z0-pad)return false;
    const near=p=>{
      const t=Math.max(0,Math.min(1,((p.x-ax)*dx+(p.y-ay)*dy)/(dx*dx+dy*dy||1)));
      return Math.hypot(p.x-ax-t*dx,p.y-ay-t*dy)<pad;
    };
    if(rings[0].some(near))return true;
    const n=Math.ceil(Math.hypot(dx,dy)*scale/4)||1;
    for(let i=0;i<=n;i++)if(within(rings,ax+dx*i/n,ay+dy*i/n))return true;
    return false;
  });
}

// The source that overture_infill.py writes.
export const infill='Overture Maps Foundation';

// The raised parts of a tile that are drawn, as [underside, rings]. Listed when
// the first thin and tall outline asks: most tiles have none.
function raisedParts(layer,scale) {
  const list=[];
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i),{render_min_height:base,hide_3d}=f.properties;
    if(f.type!==3||!(base>=12)||hide_3d===true||hide_3d===1)continue;
    for(const rings of classifyRings(f.loadGeometry())) {
      const area=rings.reduce((sum,r,j)=>sum+(j?-1:1)*Math.abs(signedArea(r)),0)*scale*scale;
      if(area>=12)list.push([base,rings]);
    }
  }
  return list;
}

// The packer of the skyline archive keeps the source heights (sets=false).
export function footprints(layer,span,x,y,zones,sets=true) {
  if(!layer)return [];
  const {extent}=layer, scale=span/extent, result=[],heights=heightSurvey(x,y);
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI,lon=(x+.5)*360/16384-180;
  const palaces=[],boxes=[],raised=[],thin=[],concealed=[];
  let heads;
  const wet=(a,b)=>zones.submerged?.(a/zones.step+zones.width/2,b/zones.step+zones.width/2);
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i), tags=f.properties;
    const hidden=tags.hide_3d===true||tags.hide_3d===1;
    if(f.type!==3||hidden&&!sets)continue;
    for(const rings of classifyRings(f.loadGeometry())) {
      const exterior=rings[0];
      if(exterior.length<4)continue;
      let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
      for(const p of exterior) {
        x0=Math.min(x0,p.x); x1=Math.max(x1,p.x);
        z0=Math.min(z0,p.y); z1=Math.max(z1,p.y);
      }
      const u=(x0+x1)/2,v=(z0+z1)/2;
      // No roof over a metro station below a park.
      const sunken=sets&&tags.render_height<=5&&underground({height:tags.render_height,cx:(u-extent/2)*scale,cz:(v-extent/2)*scale},lat,lon);
      if(!sunken)(hidden?concealed:boxes).push([x0,z0,x1,z1,rings]);
      // A palace of which the map has only a few parts keeps its outline.
      const whole=hidden&&wholePalace({cx:(u-extent/2)*scale,cz:(v-extent/2)*scale},lat,lon);
      if(hidden&&!whole)continue;
      if(!sunken)zones.clearBuilding(x0,z0,x1,z1,extent);
      // MVT has an overlap margin. Exactly one cell owns the centre, even
      // when a building straddles 180 degrees or a north/south cell edge.
      if(u<0||v<0||u>=extent||v>=extent)continue;
      let area=0,corners=0,perimeter=0;
      for(let j=0;j<rings.length;j++) {
        const r=rings[j], a=signedArea(r);
        // In x-east/z-south the exterior is clockwise, the holes opposite.
        if((a<0)!==(j>0))r.reverse();
        area+=(j?-1:1)*Math.abs(a);
        corners+=r.length-1;
        for(let k=1;k<r.length;k++)perimeter+=Math.hypot(r[k].x-r[k-1].x,r[k].y-r[k-1].y)*scale;
      }
      area*=scale*scale;
      // The shafts of a lookout tower are thinner than any house. They count
      // where the map has a raised part on them, which would float without.
      if(!(area>=12||area>=6&&tags.render_height>=60&&!(tags.render_min_height>0)&&
        (heads??=raisedParts(layer,scale)).some(([base,top])=>base<=tags.render_height+4&&within(top,u,v)))||corners>4096)continue;
      const cx=(u-extent/2)*scale,cz=(v-extent/2)*scale;
      const key=featureSeed(2*x*extent+x0+x1,2*y*extent+z0+z1);
      const zone=zones.landUse(cx,cz);
      const dims=dimensions(heights?heightTags(tags,heights.get(key)):tags,area,key,zone);
      if(!dims)continue;
      // The outline of a fortress wall follows the slope as well.
      const slim=whole&&area<3*perimeter;
      if(whole){dims.height=whole;dims.base=0;palaces.push({rings,height:whole,slim});}
      // Keep a distant skyline first. A small stable variation prevents
      // identical one-storey neighbours from disappearing in source order.
      // The height of an infilled outline is a guess, and a full tile ends with
      // the last ones. Such a house counts as 1 m high, or it would take the
      // place of old quarters whose houses have no height either (5 m).
      const known=tags.source===infill?1:Math.max(4,dims.height);
      const score=Math.sqrt(area)*known*(.8+(key&255)/640);
      // The score keeps the height of the source: its order is the rank in
      // the skyline archive, which has the station as well.
      if(sunken){result.push({tags,key,score,sunken});continue;}
      // A pontoon or a boat on a river stays as low as it is. A courtyard
      // with a pool belongs to no boat. Nor does a house grow through a bridge,
      // but the hall of a large station has the tracks and ramps inside.
      let height=sets&&!whole&&dims.height<=5&&!(within(rings,u,v)&&wet(cx,cz))?regionalHeight({area,perimeter,...dims,seed:key>>>24,zone,cx,cz},lat,lon):dims.height;
      if(height>dims.height&&area<10000&&zones.spans?.length&&spanned(rings,x0,z0,x1,z1,zones.spans,extent,scale))height=dims.height;
      result.push({rings,tags,area,corners,cx,cz,key,zone,height,base:dims.base,score});
      if(slim)result.at(-1).freeWall=true;
      if(sets&&!hidden&&wallShape({area,perimeter,...dims,rings,tags},true))
        thin.push([result.at(-1),dims.height,boxes.at(-1),
          !/^(industrial|railway)$/.test(zone)&&wallShape({area,perimeter,...dims,rings,tags})]);
      if(height>dims.height&&area<400)raised.push([result.at(-1),dims.height,boxes.at(-1)]);
    }
  }
  // A town house has neighbours. What is small and stands alone is a kiosk or
  // a park lodge, and nobody measured it because it is low.
  if(raised.length) {
    const cell=256,gap=12/scale,grid=new Map();
    const each=(b,pad,visit)=>{
      for(let i=Math.floor((b[0]-pad)/cell);i<=(b[2]+pad)/cell;i++)
        for(let j=Math.floor((b[1]-pad)/cell);j<=(b[3]+pad)/cell;j++)if(visit(i*65536+j))return true;
      return false;
    };
    for(const b of boxes)each(b,0,k=>{const list=grid.get(k);if(list)list.push(b);else grid.set(k,[b]);});
    for(const [p,height,b] of raised)
      if(!each(b,gap,k=>grid.get(k)?.some(q=>q!==b&&q[0]<b[2]+gap&&q[2]>b[0]-gap&&q[1]<b[3]+gap&&q[3]>b[1]-gap)))p.height=height;
  }
  // A town wall keeps the height of the map too. The map often cuts one wall
  // into pieces, so what is as thin and goes on from a wall is one as well.
  const barred=(u,v)=>{
    const cx=(u-extent/2)*scale,cz=(v-extent/2)*scale;
    return zones.platform?.(cx,cz)||wet(cx,cz);
  };
  const around=(b,list)=>{
    const pad=7/scale;
    return list.filter(q=>q!==b&&q[0]<b[2]+pad&&q[2]>b[0]-pad&&q[1]<b[3]+pad&&q[3]>b[1]-pad);
  };
  const walls=[],solid=thin.length?boxes.concat(concealed):boxes;
  let rest=thin;
  for(let found=true;found&&rest.length;) {
    found=false;
    rest=rest.filter(([p,height,b,sure])=>{
      if(!sure&&!touches(p.rings,around(b,walls),scale))return true;
      if(standsFree(p.rings,around(b,solid),scale,barred,height)) {
        p.freeWall=true;p.height=height;
        walls.push(b);found=true;
      }
      return false;
    });
  }
  result.sort((a,b)=>b.score-a.score||a.key-b.key);
  if(!palaces.length&&!result.some(p=>p.sunken))return result;
  // The skyline archive has no outline of a palace, but its lower parts, and
  // it has what lies underground: place counts the buildings of the archive
  // up to this one.
  let place=0;
  for(const p of result)p.place=p.tags.hide_3d?place:++place;
  // The lower parts of a palace share the walls of its outline. Battlements
  // go up and down with the wall below them.
  return result.filter(p=>{
    if(p.sunken)return false;
    if(p.tags.hide_3d)return true;
    const q=palaces.find(q=>within(q.rings,p.cx/scale+extent/2,p.cz/scale+extent/2));
    if(q?.slim&&p.base>=q.height-1)p.freeWall=true;
    return !(p.height<=q?.height);
  });
}
