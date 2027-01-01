// Streaming counterpart of tools/geo/city_mesh.py. One indexed draw per
// z14 cell with the attributes consumed by world-sf/city_material.js.
import { styleFor,repeats,storeys,tooNarrow,named } from './city-styles.js';
import { regionAt } from './city-regions.js';
import { infill } from './city-footprints.js';
import { roofPitch } from './city-pitch.js';
import { roofAxis, roofPlan } from './city-roof.js';
import { terraceFrames,terraceWalls } from './city-terraces.js';
import { towerFronts } from './city-facade-parts.js';
import { surveyFronts,surveyPlan,surveyWall } from './city-survey-front.js';
import { facadeBudget,crestCost } from './city-facade-budget.js';
import { smallPlan } from './city-foundation.js';
import { facadePlan,facadeWall,opaquePanel } from './city-facade.js';

// Shops of a country's own set stand up to 26 m from the middle of a main road.
const boulevard=26;

function flatten(rings,scale,half) {
  const flat=[],holes=[];
  for(const r of rings) {
    if(r.length<4)continue;
    if(flat.length)holes.push(flat.length/2);
    for(let j=0;j<r.length-1;j++)flat.push((r[j].x-half)*scale,(r[j].y-half)*scale);
  }
  return {flat,holes};
}

function planSize(flat) {
  let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
  for(let i=0;i<flat.length;i+=2) {
    left=Math.min(left,flat[i]);right=Math.max(right,flat[i]);
    back=Math.min(back,flat[i+1]);front=Math.max(front,flat[i+1]);
  }
  return Math.hypot(right-left,front-back);
}

const packed=x=>Math.round(Math.max(-1,Math.min(1,x))*127);

export function extrudeCity({toHalfFloat,cut},buildings,zones,{lat,x=0,y,size,cityProfile},span,extent,ranks=null) {
  if(!buildings.length)return null;
  const scale=span/extent,lon=(x+.5)*360/16384-180;
  // A far shaft can be there twice (skyline.js). The copy gets room for plain
  // walls and takes no detail from the others.
  const own=ranks?buildings.filter(b=>!b.copy):buildings;
  let {capacity,extra,protectedHeight,held}=facadeBudget(own,zones,scale,extent/2,size<=512,cityProfile,!!ranks,regionAt(lat,lon)?boulevard:0);
  const frames=terraceFrames(own,scale,extent/2,extra-held,x,y);
  for(const b of buildings)if(b.copy)capacity+=9*b.corners+14;
  let allowance=extra-held-(frames?.cost||0);
  // Two signed-byte normal channels would require a different shader.
  // Use three, and keep exact unsigned layer and seed values for the atlas.
  const pos=new Float32Array(3*capacity),normal=new Int8Array(3*capacity);
  // Repeats are relative to each facade or roof, never planet-scale.
  // Store them as half floats on both sides of the worker transfer.
  const uv=new Uint16Array(2*capacity),layer=new Uint8Array(2*capacity),tint=new Uint8Array(4*capacity);
  const Index=capacity>65535?Uint32Array:Uint16Array;
  const faces=new Index(3*capacity),anchors=new Float32Array(3*buildings.length),ends=new Uint32Array(buildings.length);
  const roofLimit=ranks||size<=512||cityProfile==='software'||cityProfile==='low'?0:cityProfile==='medium'?230:640;
  const places=buildings.some(b=>b.place>=0)?new Uint32Array(buildings.length):null;
  const roofs=[],ramparts=[];
  let n=0,f=0,count=0,seed=0,inferred=-1,added=0,alpha=255,gentle=0,walled=false;
  // The most that the outlines still to come can need, as in facadeBudget. A
  // plinth never takes the place of a building.
  const most=b=>9*b.corners+(b.corners===4&&b.height<=16?14:0);
  let rest=0;
  for(const b of buildings)rest+=most(b);

  function vertex(x,y,z,nx,ny,nz,u,v,cell,col) {
    pos[n*3]=x;pos[n*3+1]=y;pos[n*3+2]=z;
    normal[n*3]=nx;normal[n*3+1]=ny;normal[n*3+2]=nz;
    uv[n*2]=toHalfFloat(u);uv[n*2+1]=toHalfFloat(v);
    layer[n*2]=cell.index;layer[n*2+1]=seed;
    tint[n*4]=col[0];tint[n*4+1]=col[1];tint[n*4+2]=col[2];tint[n*4+3]=alpha;
    n++;
  }
  function triangle(a,b,c) { faces[f++]=a;faces[f++]=b;faces[f++]=c; }
  function quad(a) { triangle(a,a+1,a+2);triangle(a,a+2,a+3); }

  function roofPlane(plane,style) {
    const [a,b,c,start,end,gable]=plane;
    const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
    const length=Math.hypot(nx,ny,nz),first=n;
    const u=packed(nx/length),v=packed(ny/length),w=packed(nz/length);
    const cell=gable?style.side:style.roof;
    const dx=end[0]-start[0],dz=end[2]-start[2],edge=Math.hypot(dx,dz);
    for(let i=0;i<3;i++) {
      const [x,y,z]=plane[i],s=x-start[0],t=z-start[2];
      const along=-(dx*s+dz*t)/edge;
      const slope=gable?y-start[1]:Math.hypot((dx*t-dz*s)/edge,y-start[1]);
      vertex(x,y,z,u,v,w,along/cell.width,slope/cell.height,cell,gable?style.tint:style.roofTint);
    }
    triangle(first,first+1,first+2);
  }

  function panel(x,z,X,Z,nx,nz,bottom,top,u,U,lo,hi,cell,low,high,ground=false) {
    const i=n;
    // Windows which start at the ground: V is negative on their foundation
    // and nowhere else. The alpha is how far below the entrance they keep
    // their windows, in halves of a repeat: one floor at first, more on a deep
    // drop, see extendWalls. 64 marks a picture of a single floor. A shop
    // front has no windows there. A large plan has 128 more until its ground
    // is known, see markWalls. A town wall follows the ground and has no
    // foundation.
    if(bottom<0&&lo<0&&cell.floors&&!walled)alpha=gentle+(ground?0:cell.floors>1?1:66);
    vertex(X,bottom,Z,nx,0,nz,-U,lo,cell,low);
    vertex(x,bottom,z,nx,0,nz,u?-u:0,lo,cell,low);
    vertex(x,top,z,nx,0,nz,u?-u:0,hi,cell,high);
    vertex(X,top,Z,nx,0,nz,-U,hi,cell,high);
    alpha=255;
    quad(i);
  }

  function soffit(points,h,paint) {
    const start=n,a=points[0];
    for(const p of points) {
      vertex(p.x,h,p.z,0,-127,0,(p.x-a.x)/8,(p.z-a.z)/8,named.blank_stucco,paint);
    }
    quad(start);
  }

  function wall(x,z,X,Z,nx,nz,length,bottom,base,top,cell,paint,ground) {
    const u=repeats(cell,length),height=storeys(cell,top-base);
    const hi=ground?1:cell.floors?height:1;
    const lo=ground?0:hi-height;
    const skirt=lo-(base-bottom)*(hi-lo)/(top-base);
    panel(x,z,X,Z,nx,nz,bottom,top,0,u,skirt,hi,cell,paint,paint,ground);
  }

  const axis={};
  const records=!ranks&&surveyFronts(x,y,extent);
  const fronts=ranks?null:towerFronts(buildings,lat,lon,scale,extent/2);
  for(const b of buildings) {
    if(capacity-n<15)break;
    const {rings,base,height,cx,cz,key,corners}=b;
    rest-=most(b);
    if(n+corners*5>capacity)continue;
    const front=height>=38&&fronts?.get(b);
    const style=b.style||front?.style||styleFor(b,lat,lon);
    const {flat,holes}=flatten(rings,scale,extent/2);
    gentle=planSize(flat)>smallPlan?128:0;walled=!!style.rampart;
    const peak=style.pitched&&!holes.length&&n+corners*5+14<=capacity&&roofPitch(flat,height,style);
    const top=peak?peak.eave:height;
    seed=key>>>24;
    if(peak) {
      for(const plane of peak.planes)roofPlane(plane,style);
    } else {
      const tris=cut(flat,holes);
      if(!tris.length)continue;
      const start=n,cell=style.roof;
      roofAxis(axis,flat,holes[0]);
      for(let i=0;i<flat.length;i+=2) {
        const x=flat[i],z=flat[i+1],dx=x-cx,dz=z-cz;
        vertex(x,top,z,0,127,0,(dx*axis.ux+dz*axis.uz)/cell.width,
          (dx*axis.uz-dz*axis.ux)/cell.height,cell,style.roofTint);
      }
      // Check winding after float conversion. Clipped MVT edges can
      // contain collinear corners which round to tiny reversed triangles.
      for(let i=0;i<tris.length;i+=3) {
        const a=start+tris[i],b=start+tris[i+1],c=start+tris[i+2];
        const abx=pos[b*3]-pos[a*3],abz=pos[b*3+2]-pos[a*3+2];
        const acx=pos[c*3]-pos[a*3],acz=pos[c*3+2]-pos[a*3+2];
        const winding=abz*acx-abx*acz;
        if(Math.abs(winding)<.25*scale*scale)continue;
        if(winding>0)triangle(a,b,c);else triangle(a,c,b);
      }
    }

    const skirt=base || -Math.min(14,3+Math.sqrt(b.area)*.21);
    // A reserved span for all perimeter walls avoids splitting a building
    // when the remaining buffer holds the structure but not extra bands.
    let space=capacity-n-4*corners;
    const tower=front||ranks&&height>=38&&style.wall.floors===2&&style.wall.name!=='parking';
    const sides=holes[0]??corners,group=front?.group;
    let grant=b.copy?0:allowance;
    if(group&&group.sides>sides) {
      // Commit a common number of complete courses the first time any
      // wing is visited. Later ranks cannot spend a sibling's share.
      // At most 15 extra quads per side even with two transfer floors.
      if(group.perSide===undefined) {
        group.perSide=4*Math.min(15,Math.floor(allowance/(4*group.sides)));
        allowance-=group.perSide*group.sides;
      }
      grant=group.perSide*sides;
      allowance+=grant;
    }
    if(height>=protectedHeight&&!b.copy) {
      const crest=crestCost(b,protectedHeight);
      allowance+=crest;
      grant+=crest;
    }
    const surveyed=records&&surveyPlan(records,b,Math.min(grant,space),style.tower);
    const facade=!surveyed&&tower&&height-base>=2.6?
      facadePlan(b,front,style,flat,sides,axis,Math.min(grant,space),!!ranks):null;
    let begin=0;
    for(let r=0;r<=holes.length;r++) {
      const end=r<holes.length?holes[r]:flat.length/2;
      for(let i=begin;i<end;i++) {
        const j=(i+1===end?begin:i+1)*2;
        const x=flat[2*i],z=flat[2*i+1],X=flat[j],Z=flat[j+1];
        const dx=X-x,dz=Z-z,length=Math.hypot(dx,dz);
        if(length<.05)continue;
        const nx=packed(dz/length),nz=packed(-dx/length);
        if(surveyed) {
          const before=n;
          surveyWall(surveyed,panel,i,x,z,X,Z,nx,nz,length,skirt,top);
          space-=n-before-4;
          allowance-=n-before-4;
          continue;
        }
        let lower=base,bottom=skirt;
        const band=style.ground,narrow=tooNarrow(style.wall,length);
        const shop=!base&&band&&space>=4&&top>band.height+2&&length>=.55*band.width;
        const street=r===0&&(shop||!narrow&&style.rear)
          ?zones.road((x+X)*.5,(z+Z)*.5,dz/length,-dx/length,style.wall.regional?boulevard:0):0;
        const party=front?.party?.[i]||0;
        const lobby=shop&&(street===2||street===1&&top<9);
        if(facade&&!r) {
          const before=n;
          facadeWall(facade,panel,i,x,z,X,Z,nx,nz,length,bottom,base,top,lobby?band:null,party);
          space-=n-before-4;
          allowance-=Math.max(0,n-before-(lobby?8:4));
          continue;
        }
        // Thin survey parts at an upper setback are spandrels. There is
        // no room there for a complete occupied floor.
        if(tower&&height-base<2.6) {
          opaquePanel(panel,x,z,X,Z,nx,nz,length,base,height,style.tint);
          continue;
        }
        // A piazza is no road. Old towns show their fronts there too, and the
        // rear in the courtyard only.
        const court=!street&&style.rear&&(r||!style.wall.regional);
        // A front with windows on the sides of its bays may have a rear without.
        const cell=narrow||party>=top||court&&style.wall.slim&&tooNarrow(style.rear,length)?style.side:court?style.rear:style.wall;
        if(lobby) {
          // Down a slope the shops would repeat below their own floor.
          if(style.wall.regional&&space>=8&&capacity-n-4*corners-8>=rest+allowance) {
            opaquePanel(panel,x,z,X,Z,nx,nz,length,bottom,0,style.tint);
            bottom=0;
            space-=4;
          }
          wall(x,z,X,Z,nx,nz,length,bottom,base,band.height,party?style.side:band,style.tint,!party);
          lower=bottom=band.height;
          space-=4;
        }
        wall(x,z,X,Z,nx,nz,length,bottom,lower,top,cell,style.tint,false);
      }
      begin=end;
    }
    const frame=frames?.items.get(b);
    if(frame)terraceWalls(frame,base,style.tint,panel,soffit);
    if(roofLimit&&!peak&&!holes.length)roofPlan(roofs,flat,b,style,count,roofLimit,axis);
    anchors[count*3]=cx;anchors[count*3+1]=cz;anchors[count*3+2]=n;
    if(b.inferred&&inferred<0)inferred=count;
    if(!ranks&&b.tags?.source===infill)added++;
    if(style.rampart)ramparts.push(count);
    if(places)places[count]=b.place??(count?places[count-1]:0);
    if(ranks)ranks[count]=b.rank;
    ends[count++]=f;
  }
  if(!count)return null;
  const trim=(array,len)=>array.length===len?array:array.slice(0,len);
  return {pos:trim(pos,n*3),normal:trim(normal,n*3),uv:trim(uv,n*2),layer:trim(layer,n*2),
    tint:trim(tint,n*4),faces:n<=65535&&Index===Uint32Array?new Uint16Array(faces.subarray(0,f)):trim(faces,f),
    ...(inferred>=0?{inferred:Uint32Array.of(inferred)}:{}),...(added?{added:Uint32Array.of(added)}:{}),...(places?{places:trim(places,count)}:{}),
    ...(ramparts.length?{ramparts:new Uint32Array(ramparts)}:{}),
    anchors:trim(anchors,3*count),ends:trim(ends,count),...(roofs.length?{roofs:new Float32Array(roofs)}:{})};
}
