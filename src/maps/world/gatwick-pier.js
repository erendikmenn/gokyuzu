import * as T from 'three';
import { clearStand, inside, rectangle } from './world-airfield-clearance.js';

// Pier 6, EGKK. Both the Pier 6 building part and the parent North Terminal
// polygon cover taxiway L on the ground in the 2026-12 OSM survey. Only
// replace the crossing if the two footprints AND the through lane agree.
// https://www.newsteelconstruction.com/wp/gatwick-passenger-bridge/
const halfway=99, deck=22, pier=64;
// Three broad pools of reflected gallery light, in the local span frame.
// These are artistic samples, not a survey of additional apron fixtures.
const spill=[-36,0,36];
export function pierSix(plan,utm,field,paths,project,eligible) {
  if(field.icao!=='EGKK'||!plan.taxiRefs?.includes('L'))return;
  const [east,north]=utm.fwd(-.17767,51.15726);
  const p=new T.Vector2(east-field.x,-north-field.z);
  let center,axis,nearest=5;
  for (const [i,path] of paths.entries()) {
    if(plan.taxiRefs[i]!=='L'||plan.omitTaxi?.includes(i))continue;
    for(let k=1;k<path.length;k++){
      const a=path[k-1],b=path[k],d=b.clone().sub(a).normalize();
      const s=p.clone().sub(a).dot(d);
      if(Math.min(s,a.distanceTo(b)-s)<18)continue;
      const foot=a.clone().addScaledVector(d,s);
      if(foot.distanceTo(p)>=nearest)continue;
      nearest=foot.distanceTo(p);
      center=foot;
      axis=new T.Vector2(-d.y,d.x);
    }
  }
  if(!center)return;
  const span=rectangle(center.x,center.y,axis.x,axis.y,halfway-1,9);
  const probes=[-78,0,78].map(s=>center.clone().addScaledVector(axis,s));
  const sections=new Map();
  let elevated=false;
  for(const [i,[h,...footprint]] of (plan.buildings||[]).entries()){
    if(h<12||h>40)continue;
    const rings=footprint.map(project);
    const onSolid=({x,y})=>inside(x,y,rings[0])&&!rings.slice(1).some(r=>inside(x,y,r));
    if(!probes.every(onSolid))continue;
    if(!eligible(rings[0],i))return;
    // Never open an unrelated hangar or a broad terminal apron face.
    if([-13,13].some(d=>onSolid({x:center.x+d*axis.y,y:center.y-d*axis.x})))return;
    const ends=clearStand(rings,span);
    if(!ends.length)return;
    elevated ||= h>=28;
    sections.set(i,ends);
  }
  if(elevated && sections.size>=2)return {center,axis,sections,
    chaseCeiling:passageCeiling(field,center,axis),
    spill:spill.map(s=>[center.x+axis.x*s,center.y+axis.y*s,deck])};
}

// Lower the default follow view only where its sightline can cross
// the measured span. Ease down before the fin reaches the glazed tunnel
// and recover after the camera has cleared it, in either taxi direction.
function passageCeiling(field,center,axis) {
  const x=field.x+center.x,z=field.z+center.y,limit=field.elevation+deck-2.4;
  // Separation of a segment from an interval centred at zero.
  const gap=(a,b,r)=>Math.max(Math.min(a,b),-Math.max(a,b))-r;
  return (plane,eye)=>{
    if(!(eye.y>limit && plane.y<limit))return eye.y;
    const u=plane.x-x,v=plane.z-z,p=eye.x-x,q=eye.z-z;
    const across=gap(u*axis.x+v*axis.y,p*axis.x+q*axis.y,halfway);
    const along=gap(v*axis.x-u*axis.y,q*axis.x-p*axis.y,12);
    const weight=T.MathUtils.smoothstep(Math.max(across,along),0,65);
    return T.MathUtils.lerp(limit,eye.y,weight);
  };
}

// The glazed gallery, tapered waist, arch chords and A/Y-shaped supports
// use a single indexed mesh. Keep every subassembly in local metres.
export function pierSixMesh({center,axis},night) {
  const vertices=[],colors=[],indices=[];
  const lit=night>.5;
  const metal=(day,evening)=>new T.Color(lit ? evening:day);
  const frame=metal(0xc2ccd0,0x455164),roof=metal(0x9aa8ab,0x202635);
  const edge=metal(0x78868d,0x34404d),under=metal(0x6a777f,0x171e2b);
  const support=metal(0xd5d9da,0x6b6056);
  const panes=(lit ? [0xc1c9cb,0x96a7b5,0xbab6a8,0xb6c5ca] :
    [0x405c6d,0x486476,0x3e5668,0x435d6b]).map(c=>new T.Color(c));
  function quad(a,b,c,d,color) {
    const i=vertices.length/3;
    for(const p of [a,b,c,d]) {
      vertices.push(...p);
      let level=1;
      if(lit && color===support)level=.36+.9*Math.exp(-p[1]*.19);
      else if(lit && panes.includes(color))level=p[1]>28?.44:1;
      // Let a little of the light reach the folded metal under each
      // window bay. Use the existing vertices; preserve the clear span.
      let bounce=0;
      if(lit && (color===under || color===edge)){
        for(const x of spill)bounce+=Math.exp(-((p[0]-x)**2)/175);
        if(p[1]>deck)bounce*=.25;
      }
      colors.push(color.r*level+.059*bounce,color.g*level+.034*bounce,color.b*level+.013*bounce);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function box(a,b,width,depth,color) {
    const along=new T.Vector3().subVectors(b,a).normalize();
    const u=new T.Vector3(0,0,1).cross(along).normalize();
    const v=along.clone().cross(u).multiplyScalar(depth/2);
    u.multiplyScalar(width/2);
    const offsets=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,y])=>u.clone().multiplyScalar(x).addScaledVector(v,y));
    const end=p=>offsets.map(o=>p.clone().add(o).toArray());
    const A=end(a),B=end(b);
    for(let i=0;i<4;i++)quad(A[i],A[(i+1)%4],B[(i+1)%4],B[i],color);
    quad(A[3],A[2],A[1],A[0],color);
    quad(B[0],B[1],B[2],B[3],color);
  }
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  const top=x=>29.1+3.5*Math.max(0,1-(x/81)**2);
  const waist=x=>5.75+.60*(x/halfway)**2;
  const panels=44;
  for(let n=0;n<panels;n++){
    const a=(2*n/panels-1)*halfway,b=(2*(n+1)/panels-1)*halfway;
    const ya=top(a),yb=top(b);
    const pane=panes[(Math.imul(n+5,194591317)>>>12)%panes.length];
    quad([a,ya,7.3],[b,yb,7.3],[b,yb,-7.3],[a,ya,-7.3],roof);
    quad([a,deck,-1.5],[b,deck,-1.5],[b,deck,1.5],[a,deck,1.5],under);
    for(const sign of [-1,1]) {
      const r=7.3*sign,za=sign*waist(a),zb=sign*waist(b);
      quad([a,deck,sign*1.5],[b,deck,sign*1.5],[b,24.5,zb],[a,24.5,za],edge);
      quad([a,24.5,za],[b,24.5,zb],[b,yb,r],[a,ya,r],pane);
      box(V(a,ya,r),V(b,yb,r),.55,.28,frame);
      box(V(a,24.5,za),V(b,24.5,zb),.44,.27,frame);
      // Vertical glazing mullions on raking sides.
      box(V(a,24.5,za),V(a,ya,r),.13,.14,frame);
      const low=V(a,24.7,za),high=V(b,yb-.25,r);
      if(n%2){low.set(b,24.7,zb);high.set(a,ya-.25,r);}
      box(low,high,.24,.31,frame);
    }
  }
  for(const side of [-1,1])for(const leg of [-1,1]){
    const x=side*pier, mid=V(x,13,leg*4.3);
    box(V(x,-.35,leg*7),mid,2.2,1.55,support);
    for(const offset of [-11,11])box(mid,V(x+offset,24.5,leg*3),1.33,1.25,support);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // At night the luminaires are inside the gallery. Use a prelit
  // vertex palette in the same draw, with no point lights or textures.
  const material=lit ? new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})
    : new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.53,metalness:.12});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='gatwick-pier-6';
  mesh.position.set(center.x,0,center.y);
  mesh.rotation.y=-Math.atan2(axis.y,axis.x);
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

// A raised OSM building:part is excluded from ground-floor airportHalls
// but remains in the generic city mesh. Suppress only the high envelope
// that matches the fitted span in position, width, altitude and length.
export function pierSixKey({center,axis},field,grid,{anchors,pos}) {
  if(!pos || !anchors)return;
  const {x,z,a,b,k,d,key}=grid;
  for(let i=0;i<anchors.length;i+=3){
    const u=anchors[i],v=anchors[i+1];
    const tx=x-field.x-center.x, tz=z-field.z-center.y;
    if(Math.hypot(tx+a*u+k*v,tz+b*u+d*v)>6)continue;
    const end=anchors[i+2];
    let low=Infinity,high=-Infinity,width=0;
    for(let j=i?anchors[i-1]:0;j<end;j++) {
      const h=pos[3*j+1];
      if(!(h>=deck && h<=40)){width=Infinity;break;}
      const m=pos[3*j],n=pos[3*j+2];
      const e=tx+a*m+k*n,s=tz+b*m+d*n,along=e*axis.x+s*axis.y;
      width=Math.max(width,Math.abs(e*axis.y-s*axis.x));
      low=Math.min(low,along);high=Math.max(high,along);
    }
    if(width<=12 && low<=-85 && high>=85 && Math.max(-low,high)<110)return key(u,v);
  }
}
