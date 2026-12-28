// Streaming counterpart of tools/geo/city_mesh.py. One indexed draw per
// z14 cell with the attributes consumed by world-sf/city_material.js.
import { styleFor, repeats, storeys } from './city-styles.js';
import { roofPlan } from './city-roof.js';
import { vertexBudget } from './city-profile.js';

function flatten(rings,scale,half) {
  const flat=[],holes=[];
  for(const r of rings) {
    if(r.length<4)continue;
    if(flat.length)holes.push(flat.length/2);
    for(let j=0;j<r.length-1;j++)flat.push((r[j].x-half)*scale,(r[j].y-half)*scale);
  }
  return {flat,holes};
}

const packed=x=>Math.round(Math.max(-1,Math.min(1,x))*127);

function ridge(flat,top) {
  if(flat.length!==8)return;
  const length=(i,j)=>Math.hypot(flat[i]-flat[j],flat[i+1]-flat[j+1]);
  let a=0,b=2,c=4,d=6;
  if(length(a,b)<length(b,c))[a,b,c,d]=[b,c,d,a];
  const width=Math.min(length(a,b),length(c,d)),depth=Math.min(length(a,d),length(b,c));
  if(depth<3||width<4||width>55||depth>28)return;
  // Do not square off skewed outlines to make a roof fit. Only inset a
  // ridge if every corner of the real plan is close to a right angle.
  for(let i=0;i<8;i+=2) {
    const j=(i+2)%8,k=(i+4)%8;
    const dot=(flat[j]-flat[i])*(flat[k]-flat[j])+(flat[j+1]-flat[i+1])*(flat[k+1]-flat[j+1]);
    if(Math.abs(dot)>length(i,j)*length(j,k)*.27)return;
  }
  const x=(flat[a]+flat[d])*.5,z=(flat[a+1]+flat[d+1])*.5;
  const X=(flat[b]+flat[c])*.5,Z=(flat[b+1]+flat[c+1])*.5;
  const t=Math.min(.38,.43*depth/width);
  const eave=top-Math.min(top*.35,depth*.26,3.6);
  const p=[x+(X-x)*t,top,z+(Z-z)*t],q=[X+(x-X)*t,top,Z+(z-Z)*t];
  const corner=i=>[flat[i],eave,flat[i+1]];
  const A=corner(a),B=corner(b),C=corner(c),D=corner(d);
  return {eave,planes:[[A,p,q],[A,q,B],[B,q,C],[C,q,p],[C,p,D],[D,p,A]]};
}

export function extrudeCity({toHalfFloat,cut},buildings,zones,{lat,x=0,size,cityProfile},span,extent,ranks=null) {
  if(!buildings.length)return null;
  const capacity=Math.min(vertexBudget(size<=512,cityProfile),buildings.reduce((n,b)=>n+9*b.corners+14,0));
  // Two signed-byte normal channels would require a different shader.
  // Use three, and keep exact unsigned layer and seed values for the atlas.
  const pos=new Float32Array(3*capacity),normal=new Int8Array(3*capacity);
  // Repeats are relative to each facade or roof, never planet-scale.
  // Store them as half floats on both sides of the worker transfer.
  const uv=new Uint16Array(2*capacity),layer=new Uint8Array(2*capacity),tint=new Uint8Array(4*capacity);
  const Index=capacity>65535?Uint32Array:Uint16Array;
  const faces=new Index(3*capacity),anchors=new Float32Array(3*buildings.length),ends=new Uint32Array(buildings.length);
  const roofLimit=ranks||size<=512||cityProfile==='software'||cityProfile==='low'?0:cityProfile==='medium'?230:640;
  const roofs=[];
  let n=0,f=0,count=0,seed=0;

  function vertex(x,y,z,nx,ny,nz,u,v,cell,col) {
    pos[n*3]=x;pos[n*3+1]=y;pos[n*3+2]=z;
    normal[n*3]=nx;normal[n*3+1]=ny;normal[n*3+2]=nz;
    uv[n*2]=toHalfFloat(u);uv[n*2+1]=toHalfFloat(v);
    layer[n*2]=cell.index;layer[n*2+1]=seed;
    tint[n*4]=col[0];tint[n*4+1]=col[1];tint[n*4+2]=col[2];tint[n*4+3]=255;
    n++;
  }
  function triangle(a,b,c) { faces[f++]=a;faces[f++]=b;faces[f++]=c; }
  function quad(a) { triangle(a,a+1,a+2);triangle(a,a+2,a+3); }

  function roofPlane(plane,style,cx,cz) {
    const [a,b,c]=plane;
    const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
    const length=Math.hypot(nx,ny,nz),first=n;
    const u=packed(nx/length),v=packed(ny/length),w=packed(nz/length);
    const cell=style.roof;
    for(const [x,y,z] of plane)vertex(x,y,z,u,v,w,(x-cx)/cell.width,(cz-z)/cell.height,cell,style.roofTint);
    triangle(first,first+1,first+2);
  }

  function wall(x,z,X,Z,nx,nz,length,bottom,base,top,cell,paint,ground) {
    const u=repeats(cell,length),height=storeys(cell,top-base);
    const hi=ground?1:cell.floors?height:1;
    const lo=ground?0:hi-height;
    const skirt=lo-(base-bottom)*(hi-lo)/(top-base);
    const i=n;
    vertex(X,bottom,Z,nx,0,nz,-u,skirt,cell,paint);
    vertex(x,bottom,z,nx,0,nz,0,skirt,cell,paint);
    vertex(x,top,z,nx,0,nz,0,hi,cell,paint);
    vertex(X,top,Z,nx,0,nz,-u,hi,cell,paint);
    quad(i);
  }

  const scale=span/extent,lon=(x+.5)*360/16384-180;
  for(const b of buildings) {
    if(capacity-n<15)break;
    const {rings,base,height,cx,cz,key,corners}=b;
    if(n+corners*5>capacity)continue;
    const style=b.style||styleFor(b,lat,lon);
    const {flat,holes}=flatten(rings,scale,extent/2);
    const peak=style.pitched&&!holes.length&&n+corners*5+14<=capacity&&ridge(flat,height);
    const top=peak?peak.eave:height;
    seed=key>>>24;
    if(peak) {
      for(const plane of peak.planes)roofPlane(plane,style,cx,cz);
    } else {
      const tris=cut(flat,holes);
      if(!tris.length)continue;
      const start=n,cell=style.roof;
      for(let i=0;i<flat.length;i+=2) {
        const x=flat[i],z=flat[i+1];
        vertex(x,top,z,0,127,0,(x-cx)/cell.width,(cz-z)/cell.height,cell,style.roofTint);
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
    let begin=0;
    for(let r=0;r<=holes.length;r++) {
      const end=r<holes.length?holes[r]:flat.length/2;
      for(let i=begin;i<end;i++) {
        const j=(i+1===end?begin:i+1)*2;
        const x=flat[2*i],z=flat[2*i+1],X=flat[j],Z=flat[j+1];
        const dx=X-x,dz=Z-z,length=Math.hypot(dx,dz);
        if(length<.05)continue;
        const nx=packed(dz/length),nz=packed(-dx/length);
        const cell=length<.55*style.wall.width?style.side:style.wall;
        let lower=base,bottom=skirt;
        const band=style.ground;
        if(!base&&r===0&&band&&space>=4&&top>band.height+2&&length>=.55*band.width) {
          const street=zones.road((x+X)*.5,(z+Z)*.5,dz/length,-dx/length);
          if(street===2||street===1&&top<9) {
            wall(x,z,X,Z,nx,nz,length,bottom,base,band.height,band,style.tint,true);
            lower=bottom=band.height;
            space-=4;
          }
        }
        wall(x,z,X,Z,nx,nz,length,bottom,lower,top,cell,style.tint,false);
      }
      begin=end;
    }
    if(roofLimit&&!peak&&!holes.length)roofPlan(roofs,flat,b,style,count,roofLimit);
    anchors[count*3]=cx;anchors[count*3+1]=cz;anchors[count*3+2]=n;
    if(ranks)ranks[count]=b.rank;
    ends[count++]=f;
  }
  if(!count)return null;
  const trim=(array,len)=>array.length===len?array:array.slice(0,len);
  return {pos:trim(pos,n*3),normal:trim(normal,n*3),uv:trim(uv,n*2),layer:trim(layer,n*2),
    tint:trim(tint,n*4),faces:n<=65535&&Index===Uint32Array?new Uint16Array(faces.subarray(0,f)):trim(faces,f),
    anchors:trim(anchors,3*count),ends:trim(ends,count),...(roofs.length?{roofs:new Float32Array(roofs)}:{})};
}
