// Champ-de-Mars and Trocadéro. Tree positions are from Ville de Paris.
// Bridge and mooring locations measured on IGN BD ORTHO, Licence Ouverte 2.0,
// using the pixel transform from tools/geo/world/paris-ortho.mjs.
import * as T from 'three';
import { lowSun } from './landmark-light.js';
import { parisTrees } from './paris-trees.js';
import { drain } from '../../core/slices.js';

const lat=48.85837, lon=2.2945;
const north=111319.49, east=north*Math.cos(48.858*Math.PI/180);
const pixel=(utm,u,v)=>utm.fwd(2.305+(u-2048)*10000/4096/east,48.858-(v-2048)*10000/4096/north);

function canopy(turn) {
  // Shared trunk and rounded crown. Bake vertical ambient shading and
  // sun-facing highlights into the rings so no lights or shadow map are needed.
  // The bright side is the south-west, in a grid turned by this angle.
  const south=Math.cos(turn)+Math.sin(turn), east=Math.sin(turn)-Math.cos(turn);
  const p=[], c=[], idx=[];
  function ring(y,r,n,light,connect=true) {
    const k=p.length/3;
    for(let j=0;j<n;j++) {
      const a=Math.PI*2*j/n, x=Math.cos(a), z=Math.sin(a);
      p.push(r*x,y,r*z);
      const l=light*(1+(z*south+x*east)*.18);
      c.push(l,l,l);
      if(connect) {
        const a=k+j,b=k+(j+1)%n;
        idx.push(a-n,b-n,a);
        if(r>0) idx.push(b,b-n,a);
      }
    }
  }
  ring(-.27,.07,4,.14,false); ring(.48,.054,4,.27);
  ring(.26,.31,7,.27,false); ring(.47,.94,7,.49); ring(.75,1,7,.84);
  ring(.94,.59,7,1.08); ring(1,0,7,1.18);
  // The distant crown reuses the widest ring and the top/bottom centres.
  // Index ranges keep LOD changes allocation-free with the same instance data.
  const nearCount=idx.length, bottom=p.length/3, belt=bottom-21, tip=bottom-1;
  p.push(0,.15,0); c.push(.19,.19,.19);
  for(let i=0;i<7;i++) {
    const a=belt+i,b=belt+(i+1)%7;
    idx.push(bottom,a,b,tip,b,a);
  }
  const g=new T.BufferGeometry();
  g.userData.nearCount=nearCount;
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.setIndex(idx);
  return g;
}

// How far the map grid has turned on the way. Where ctx.sunTurns is set, the
// sun keeps its true bearing all the same.
function gridTurn(utm) {
  const [a,b]=utm.fwd(lon-.00001,lat),[u,v]=utm.fwd(lon+.00001,lat);
  return Math.atan2(v-b,u-a);
}

// Each step places a part of the trees, with the height of the ground under
// each: all 4010 in one frame are 10 to 20 ms of a slow processor.
const partTrees=700;
function* grove(utm,material,x,z,height,fade,sunTurns) {
  const s=atob(parisTrees);
  const data=new DataView(Uint8Array.from(s,c=>c.charCodeAt(0)).buffer);
  yield;
  const trees=new T.InstancedMesh(canopy(sunTurns?gridTurn(utm):0),material,s.length/5);
  trees.name='world-paris-trees';
  const palette=[0x536936,0x64753c,0x45592f,0x475f3b,0x586c43,0x6a753f].map(v=>new T.Color(v).multiply(fade.crown));
  const m=new T.Matrix4();
  for(let i=0;i<trees.count;i++) {
    if(i%partTrees===0)yield;
    const a=data.getInt16(i*5,true), b=data.getInt16(i*5+2,true);
    const [u,v]=utm.fwd(lon+a/east,lat-b/north);
    const k=Math.abs((a*137+b*293)%101);
    const h=T.MathUtils.clamp(data.getUint8(i*5+4)||10+k*.05,3,31);
    const r=Math.min(8.4,h*(.29+.001*k));
    trees.setMatrixAt(i,m.makeScale(r,h,r*(.87+k*.0026)).setPosition(u-x,height(u,-v),-v-z));
    trees.setColorAt(i,palette[k%palette.length]);
  }
  trees.position.set(x,0,z);
  yield;
  trees.computeBoundingSphere();
  trees.boundingSphere.radius+=150;
  return trees;
}

// Pont d'Iéna. Five stone arches with broad footways over the river.
// Put all masonry, deck, parapets and moored boats in a single static batch.
function crossing(utm,material,fade) {
  const [ax,an]=pixel(utm,1637,1941), [bx,bn]=pixel(utm,1683,1985);
  const len=Math.hypot(bx-ax,bn-an), dx=(bx-ax)/len,dz=(an-bn)/len;
  const p=[],c=[],idx=[];
  function face(color,share,...vertices) {
    const i=p.length/3, col=new T.Color(color).multiply(share);
    for(const [x,y,z] of vertices) {
      p.push(x*dx-z*dz,y,x*dz+z*dx);
      c.push(col.r,col.g,col.b);
    }
    idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  function slab(x,z,w,d,y,top,base,side) {
    const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2;
    face(base,fade.level,[a,top,l],[a,top,r],[b,top,r],[b,top,l]);
    for(const z of [l,r]) face(side,fade.wall,[a,y,z],[b,y,z],[b,top,z],[a,top,z]);
    for(const x of [a,b]) face(side,fade.wall,[x,y,l],[x,y,r],[x,top,r],[x,top,l]);
  }
  const stone=0xc0b5a3, shade=0x8f8170;
  slab(0,0,len,35,-1.5,0,0x6e6c6a,stone);
  for(const s of [-1,1]) {
    slab(0,s*14, len,7,0,.18,stone,shade);
    slab(0,s*17,len,.9,.18,1.1,0xd5cbb9,shade);
    for(let i=-2;i<=2;i++) {
      const arc=k=>[(i+(k/8-.5)*.88)*len/5,-5+3.3*Math.sin(k/8*Math.PI),s*17.5];
      for(let k=0;k<8;k++) {
        const a=arc(k),b=arc(k+1);
        face(stone,fade.wall,a,b,[b[0],-1.5,b[2]],[a[0],-1.5,a[2]]);
      }
    }
  }
  for(let j=0;j<=5;j++) slab((j/5-.5)*len,0,len*.024,35.8,-19,-1.52,stone,shade);
  // Moored excursion boats along Port de la Bourdonnais.
  for(const [u,v,l] of [[1700,1937,56],[1644,2008,45],[1687,1950,28]]) {
    const [x,n]=pixel(utm,u,v);
    const a=x-(ax+bx)/2,b=(an+bn)/2-n;
    const w=a*dx+b*dz,d=b*dx-a*dz;
    slab(w,d,10,l,-13,-5.1,0xbdb9ae,0x595956);
    slab(w,d,8,l*.72,-5.1,-3,0xeeeae3,0x34454d);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(c,3));
  geometry.setIndex(idx);
  const mesh=new T.Mesh(geometry,material);
  mesh.name='world-pont-iena';
  mesh.position.set((ax+bx)/2,0,-(an+bn)/2);
  return mesh;
}

// A wall in the sun, the level deck, and a crown, which faces both ways.
function fading(y,cloud) {
  const {sun,sky,level}=lowSun(y,cloud);
  const wall=sun.map((v,i)=>.6*v+.4*sky[i]);
  const color=share=>new T.Color().fromArray(share);
  return {wall:color(wall),level:color(level),crown:color(wall.map((v,i)=>(v+level[i])/2))};
}

// The park shows at 7 km. Before that it is built hidden, a part a frame.
// If it has to show and is not ready (a jump close by), it comes some frames
// later. Only two cases build it in one frame: before the flight is playable,
// and when the origin of the map has moved with the park in view.
const shows=7000**2, starts=8800**2, ends=9000**2, links=30000**2;

export function parisPark(group,utm,nightK=0,getHeight=()=>0,ctx) {
  const material=new T.MeshBasicMaterial({name:'world-painted',vertexColors:true,side:T.DoubleSide});
  if(nightK>0)material.color.setScalar(.1);
  // By day the parts take the share of a low sun by the way they face.
  const fade=fading(nightK>0?undefined:ctx?.sunDirection?.y,ctx?.air?.cover);
  let x,z;
  let trees,bridge,work;
  let frame=0,shown=false,stood=false,linked=false,done=false;
  const height=(x,z)=>Number(getHeight(x,z))||0;
  function place() {
    const [east,n]=utm.fwd(lon,lat);
    x=east;z=-n;
  }
  place();
  // The trees and the bridge each have a program of this material. Link both
  // some seconds ahead, or the first frame with the park waits for them. (The
  // queue reads the uniforms of one per material; the world's sweep the other's.)
  function link() {
    // Behind the loading screen they are linked with the scene.
    if(ctx&&!ctx.playable)return;
    linked=true;
    if(!ctx?.precompile||!ctx.renderer?.isWebGLRenderer)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3));
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(9),3));
    const tree=new T.InstancedMesh(g,material,1);
    tree.setColorAt(0,new T.Color());
    const stand=new T.Group().add(new T.Mesh(g,material),tree);
    try {Promise.resolve(ctx.precompile(stand,false)).catch(()=>{});}
    catch {} // The first draw links them, as before.
  }
  function clear() {
    for(const mesh of [trees,bridge]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
    }
    trees?.dispose();
    trees=bridge=work=null;
  }
  function* build() {
    const grown=yield* grove(utm,material,x,z,height,fade,ctx?.sunTurns);
    yield;
    trees=grown;
    bridge=crossing(utm,material,fade);
    trees.visible=bridge.visible=false;
    group.add(trees,bridge);
  }
  function update(point) {
    if(done) return;
    const altitude=point.altitudeM||0;
    const flat=(x-point.x)**2+(z-point.z)**2, d=flat+altitude**2;
    if(!linked && flat<links) link();
    if(d>ends) { clear(); shown=stood=false; return; }
    // (shown without trees: a new origin or a jump, and it is not built yet)
    if(d>starts && !trees && !shown) return;
    // From above it is built too, so that a descent finds it ready.
    const high=altitude>4750;
    shown||=d<=shows && !high;
    if(!trees) {
      work??=build();
      if(shown && !high && (stood || !ctx?.playable)) drain(work);
      else work.next();
      if(!trees) return;
      work=null;
      stood=false;
    }
    // (the heights go on while it is hidden: the ground gets finer on the way down)
    trees.visible=bridge.visible=shown && !high;
    const g=trees.geometry, n=g.userData.nearCount;
    if(d>2200**2) g.setDrawRange(n,g.index.count-n);
    else g.setDrawRange(0,n);
    // Refresh 1/24 of the heights per frame while relief streams in.
    const data=trees.instanceMatrix.array;
    let moved=false;
    const block=frame%24;
    const first=Math.floor(block*trees.count/24);
    const end=Math.floor((block+1)*trees.count/24);
    for(let i=first;i<end;i++) {
      const j=i*16+13, h=height(x+data[j-1],z+data[j+1]);
      if(Math.abs(h-data[j])>.08) { data[j]=h; moved=true; }
    }
    if(moved) {
      trees.instanceMatrix.addUpdateRange(16*first,16*(end-first));
      trees.instanceMatrix.needsUpdate=true;
    }
    frame++;
    bridge.position.y=height(bridge.position.x,bridge.position.z)+6;
  }
  return {
    update,
    // The origin of the map has moved. The next update builds the park at its
    // new place, at once if it was in view. The material keeps its programs.
    reproject() { stood||=!!trees?.visible; place(); clear(); },
    dispose(){ done=true; clear(); material.dispose(); }
  };
}
