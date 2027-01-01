import * as THREE from 'three';
import { drain } from '../../core/slices.js';
import { stockPaving } from './world-airfield-stock.js';
import { fieldNight, fieldReceiver } from '../../world-sf/airfield-night.js';

// Inside a bend tighter than the strip width a mitre can reverse a
// triangle. Test the Float32 positions uploaded for paving and paint.
// Vertical faces have no signed area in x/z and keep their winding.
export function faceUp(p,faces) {
  for (let i=0;i<faces.length;i+=3) {
    const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3;
    if ((p[b+2]-p[a+2])*(p[c]-p[a]) < (p[b]-p[a])*(p[c+2]-p[a+2])) {
      const j=faces[i+1];
      faces[i+1]=faces[i+2];
      faces[i+2]=j;
    }
  }
}

// A local grid keeps edge, fixture and sign queries off the full set of
// several thousand legs. Insert each leg with a margin so a point query
// only needs one cell, including at a tile cut.
const cell = v => Math.floor(v/64);
const key = (i,j) => i*65536+j;
export function taxiSpace(lanes,pads,field,walls=[]) {
  const grid = new Map(), rows=new Map();
  for (const line of lanes) for (let i=1;i<line.length;i++) {
    const a=line[i-1], b=line[i];
    const u=b.x-a.x, v=b.z-a.z;
    const leg={line,x:a.x,z:a.z,u,v,inv:1/(u*u+v*v||1)};
    // A kilometre-long diagonal needs only a thin band of cells.
    const first=cell(Math.min(a.x,b.x)-20), last=cell(Math.max(a.x,b.x)+20);
    for (let col=first;col<=last;col++) {
      let lo=a.z,hi=b.z;
      if (last-first>1 && Math.abs(v)>64) {
        const t=(col*64-20-a.x)/u, r=((col+1)*64+20-a.x)/u;
        lo+=v*Math.max(0,Math.min(t,r));
        hi=a.z+v*Math.min(1,Math.max(t,r));
      }
      const end=cell(Math.max(lo,hi)+20);
      for (let row=cell(Math.min(lo,hi)-20);row<=end;row++) {
        const k=key(col,row);
        let bucket=grid.get(k);
        if (!bucket) grid.set(k,bucket=[]);
        bucket.push(leg);
      }
    }
  }
  // Query buildings first, including where a mapped apron goes under
  // a roof. Light spill requires an uncovered apron, edge stripes neither.
  for (const [index,rings] of walls.map(w=>w.rings).concat(pads).entries()) {
    const {min,max}=new THREE.Box2().setFromPoints(rings[0]);
    // Each ray only crosses edges in its own 64 m north/south band.
    // Include every courtyard in the same even/odd parity test.
    const first=cell(min.y), bands=[];
    for (const ring of rings) {
      let a=ring.at(-1);
      for (const b of ring) {
        const end=cell(Math.max(a.y,b.y));
        for (let row=cell(Math.min(a.y,b.y));row<=end;row++) {
          let band=bands[row-first];
          if (!band) {
            let bucket=rows.get(row);
            if (!bucket) rows.set(row,bucket=[]);
            band=bands[row-first]={min,max,edges:[],surface:index<walls.length?2:1};
            bucket.push(band);
          }
          band.edges.push(a,b);
        }
        a=b;
      }
    }
  }
  // Test against *all* centre lines. A normal edge is 11.5 m from its
  // own line, so 11 m detects an overlapping branch or a tight reversal.
  function offLane(x,z,radius,except) {
    const row=cell(z),bucket = grid.get(key(cell(x),row));
    if (bucket) for (let i=0;i<bucket.length;i++) {
      const p=bucket[i];
      if (p.line===except) continue;
      const dx=x-p.x, dz=z-p.z;
      const t=Math.min(1,Math.max(0,(dx*p.u+dz*p.v)*p.inv));
      if ((dx-t*p.u)**2+(dz-t*p.v)**2 < radius*radius) return false;
    }
    return true;
  }
  function surface(x,z) {
    const bands=rows.get(cell(z));
    if (bands) for (let i=0;i<bands.length;i++) {
      const {min,max,edges}=bands[i];
      if (x<min.x || x>max.x || z<min.y || z>max.y) continue;
      let inside=false;
      for (let j=0;j<edges.length;j+=2) {
        const a=edges[j],b=edges[j+1];
        if ((a.y>z)!==(b.y>z) && x<a.x+(z-a.y)*(b.x-a.x)/(b.y-a.y)) inside=!inside;
      }
      if (inside) return bands[i].surface;
    }
    return 0;
  }
  function clear(x,z,radius,margin=0) {
    return !field.clearance.service.contains(x,z,margin) && offLane(x,z,radius) && !surface(x,z);
  }
  return {clear,offLane,apron:(x,z)=>surface(x,z)===1};
}

// One narrow, opaque paint pass for the entire survey. Paving and ink use
// identical mitres, but the two intersecting strips cannot erase each
// other's centre line. Runways and stop bars win the final depth test.
export function taxiMarkings(...args) { return drain(taxiMarkingSteps(...args)); }
export function* taxiMarkingSteps(lanes,space,night,{stock,grain}={},junction) {
  // Most surveyed legs contribute a centre plus one or two exposed edges.
  // Write directly to upload buffers. A long line cut by many branches can
  // still grow, without a second full copy for each attribute on every hub.
  const legs=lanes.reduce((sum,line)=>sum+line.length-1,0);
  let count=0, capacity=Math.max(8,Math.ceil(legs*2.25));
  let pos=new Float32Array(capacity*12), edges=new Uint8Array(capacity);
  function corner(a,b,w,t,i) {
    const x=a.x+a.nx*w,z=a.z+a.nz*w;
    pos[i]=x+(b.x+b.nx*w-x)*t;
    pos[i+1]=-.027;
    pos[i+2]=z+(b.z+b.nz*w-z)*t;
  }
  function ribbon(a,b,offset,t0,t1) {
    if (count>=capacity) {
      capacity=Math.ceil(capacity*1.5);
      const p=new Float32Array(capacity*12),e=new Uint8Array(capacity);
      p.set(pos);
      e.set(edges);
      pos=p;
      edges=e;
    }
    const i=count*12;
    edges[count++]=offset===0?0:1;
    corner(a,b,offset-.325,t0,i);
    corner(a,b,offset+.325,t0,i+3);
    corner(a,b,offset-.325,t1,i+6);
    corner(a,b,offset+.325,t1,i+9);
  }
  // A coarse step tells us which spans merge. Refine only those ends
  // to meet the crossing's 11.5 m edge, with at most 16 cm uncertainty.
  function exposed(x,z,u,v,open,blocked) {
    for (let k=0;k<6;k++) {
      const t=(open+blocked)*.5;
      if (space.clear(x+t*u,z+t*v,11.43)) open=t; // 7 cm overlap inside the double line
      else blocked=t;
    }
    return open;
  }
  // One clear sample at a shared mitre has no ribbon of its own. Extend
  // the adjoining ribbon into that short tip, only on a gentle bend.
  function tip(k,a,b,w,n,first) {
    const other=k+(first?6:-6);
    const x=a.x+w*a.nx,z=a.z+w*a.nz;
    const dx=x-(pos[other]+pos[other+3])*.5,dz=z-(pos[other+2]+pos[other+5])*.5;
    const u=b.x+w*b.nx-x,v=b.z+w*b.nz-z;
    const d=Math.hypot(dx,dz), length=Math.hypot(u,v);
    if (dx*u+dz*v<=0 || d<.1) return;
    const t=exposed(x,z,u,v,0,1/n);
    const skew=Math.abs(dx*v-dz*u);
    // Two branches may also share the mitre. If the new leg turns
    // immediately under the other lane, follow the exposed tangent
    // within one paint width of the surveyed edge.
    if (t*length<.65) {
      const r=exposed(x,z,dx,dz,0,Math.min(3,length/n)/d);
      if (r*d>t*length && r*skew<=.65*length) {
        for (let i=k;i<=k+3;i+=3) {
          pos[i]+=r*dx;
          pos[i+2]+=r*dz;
        }
        return;
      }
    }
    if (t*skew>.65*d) return;
    corner(a,b,w-.325,t,k);
    corner(a,b,w+.325,t,k+3);
  }
  // Adjacent legs share their exact mitre and its clearance result.
  // head stores the sample count of a clipped first section, tail
  // the buffer offset to extend if the next section ends immediately.
  const open=[false,false], head=[0,0], tail=[-1,-1];
  let walked=0;
  for (const line of lanes) for (let i=1;i<line.length;i++) {
    const a=line[i-1], b=line[i];
    if ((walked+=b.distance-a.distance)>6000) { walked=0; yield; }
    ribbon(a,b,0,0,1);
    for (let side=0;side<2;side++) {
      const edge=side ? 11.5 : -11.5;
      const x=a.x+edge*a.nx, z=a.z+edge*a.nz;
      const u=b.x+edge*b.nx-x, v=b.z+edge*b.nz-z;
      const n=Math.max(1,Math.ceil(Math.sqrt(u*u+v*v)/10));
      const initial=i===1 ? space.clear(x,z,11) : open[side];
      let from=initial ? 0 : -1;
      const prior=i>1 ? head[side] : 0, prev=i>1 ? tail[side] : -1;
      head[side]=0;
      tail[side]=-1;
      for (let j=1; j<=n+1; j++) {
        if (j<=n && space.clear(x+j/n*u,z+j/n*v,11)) {
          if (from<0) from=j;
        } else if (from>=0) {
          const end=j-1;
          if (end>from) {
            const lo=from>0 ? exposed(x,z,u,v,from/n,(from-1)/n) : 0;
            const hi=end<n ? exposed(x,z,u,v,end/n,j/n) : 1;
            ribbon(a,b,edge,lo,hi);
            const k=(count-1)*12;
            if (!from && prior) tip(k,a,line[i-2],edge,prior,true);
            if (end===n) tail[side]=k+6;
          } else if (from===n) {
            head[side]=n;
          } else if (!from && prev>=0) {
            tip(prev,a,b,edge,n,false);
          }
          if (j<=n) from=-1;
        }
      }
      // A clipped span means this side merges with a crossing or apron.
      // Never continue an apparent kerb across that connected asphalt.
      if (from!==0) junction?.(line,i,side);
      open[side]=from>=0;
    }
  }
  yield;
  const g=new THREE.BufferGeometry(),normal=new Int8Array(count*12),kind=new Int8Array(count*8);
  const indices=count*4>65535 ? new Uint32Array(count*6) : new Uint16Array(count*6);
  for (let i=0;i<count;i++) {
    const k=i*4, j=i*6;
    indices[j]=k;
    indices[j+1]=indices[j+4]=k+1;
    indices[j+2]=indices[j+3]=k+2;
    indices[j+5]=k+3;
    for (let p=k;p<k+4;p++) {
      kind[p*2]=p%2?1:-1;
      kind[p*2+1]=edges[i];
      normal[p*3+1]=127;
    }
  }
  const vertices=count*1.25<capacity ? pos.slice(0,count*12) : pos.subarray(0,count*12);
  faceUp(vertices,indices);
  g.setAttribute('position',new THREE.BufferAttribute(vertices,3));
  g.setAttribute('stripe',new THREE.BufferAttribute(kind,2));
  g.setAttribute('normal',new THREE.BufferAttribute(normal,3,true));
  g.setIndex(new THREE.BufferAttribute(indices,1));
  const mesh=new THREE.Mesh(g,stock ? stockPaving(g,night) : taxiPaintMaterial(night,grain));
  mesh.name='taxi-markings';
  mesh.receiveShadow=true;
  mesh.renderOrder=4.5;
  return mesh;
}

export function taxiPaintMaterial(night,grain) {
  const receive=fieldNight({nightK:night});
  const m=new THREE.MeshStandardMaterial({roughness:.74});
  m.customProgramCacheKey=()=>'world-taxi-paint-v2';
  m.onBeforeCompile=shader=>{
    shader.uniforms.taxiNight={value:receive ? 0 : night};
    shader.uniforms.pavingGrain={value:grain};
    shader.vertexShader='attribute vec2 stripe; varying vec2 vStripe; varying vec2 vPaving;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStripe = stripe; vPaving = position.xz;');
    shader.fragmentShader='varying vec2 vStripe; varying vec2 vPaving; uniform sampler2D pavingGrain; uniform float taxiNight;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        float radius = abs(vStripe.x);
        float blur = clamp(fwidth(vStripe.x)*.55,.04,.47);
        float dist = mix(radius,abs(radius-.48),vStripe.y);
        float width = mix(.55,.24,vStripe.y);
        float line = 1. - smoothstep(width-blur,width+blur,dist);
        line = mix(line,.52,smoothstep(.25,.47,blur));
        vec2 wear = texture2D(pavingGrain,vPaving/4.).rg-.5;
        vec3 yellow = vec3(.95,.60,.052)*clamp(.94+.28*wear.r+.21*wear.g,.7,1.);
        diffuseColor.rgb = mix(vec3(.044,.046,.043),yellow,line);
        totalEmissiveRadiance += yellow * (taxiNight * .085 * line);
      `);
  };
  return receive ? fieldReceiver(m, true) : m;
}
