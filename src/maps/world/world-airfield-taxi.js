import * as THREE from 'three';

// A local grid keeps edge, fixture and sign queries off the full set of
// several thousand legs. Insert each leg with a margin so a point query
// only needs one cell, including at a tile cut.
const cell = v => Math.floor(v/64);
const key = (i,j) => i*65536+j;
export function taxiSpace(lanes,pads,field) {
  const grid = new Map(), rows=new Map();
  for (const line of lanes) for (let i=1;i<line.length;i++) {
    const a=line[i-1], b=line[i];
    const u=b.x-a.x, v=b.z-a.z;
    const leg={x:a.x,z:a.z,u,v,inv:1/(u*u+v*v||1)};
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
  for (const rings of pads) {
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
            band=bands[row-first]={min,max,edges:[]};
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
  function clear(x,z,radius,margin=0) {
    if (field.clearance.service.contains(x,z,margin)) return false;
    const row=cell(z),bucket = grid.get(key(cell(x),row));
    if (bucket) for (let i=0;i<bucket.length;i++) {
      const p=bucket[i];
      const dx=x-p.x, dz=z-p.z;
      const t=Math.min(1,Math.max(0,(dx*p.u+dz*p.v)*p.inv));
      if ((dx-t*p.u)**2+(dz-t*p.v)**2 < radius*radius) return false;
    }
    const bands=rows.get(row);
    if (bands) for (let i=0;i<bands.length;i++) {
      const {min,max,edges}=bands[i];
      if (x<min.x || x>max.x || z<min.y || z>max.y) continue;
      let inside=false;
      for (let j=0;j<edges.length;j+=2) {
        const a=edges[j],b=edges[j+1];
        if ((a.y>z)!==(b.y>z) && x<a.x+(z-a.y)*(b.x-a.x)/(b.y-a.y)) inside=!inside;
      }
      if (inside) return false;
    }
    return true;
  }
  return {clear};
}

// One narrow, opaque paint pass for the entire survey. Paving and ink use
// identical mitres, but the two intersecting strips cannot erase each
// other's centre line. Runways and stop bars win the final depth test.
export function taxiMarkings(lanes,space,night) {
  const pos=[], kind=[], indices=[];
  function ribbon(a,b,offset,t0,t1) {
    const start=pos.length/3;
    for (const t of [t0,t1]) for (const side of [-1,1]) {
      const w=offset+side*.325;
      const x=a.x+a.nx*w, z=a.z+a.nz*w;
      pos.push(x+(b.x+b.nx*w-x)*t,-.027,z+(b.z+b.nz*w-z)*t);
      kind.push(side,offset===0?0:1);
    }
    indices.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  for (const line of lanes) for (let i=1;i<line.length;i++) {
    const a=line[i-1], b=line[i];
    ribbon(a,b,0,0,1);
    for (const edge of [-11.5,11.5]) {
      const x=a.x+edge*a.nx, z=a.z+edge*a.nz;
      const u=b.x+edge*b.nx-x, v=b.z+edge*b.nz-z;
      const n=Math.max(1,Math.ceil(Math.hypot(u,v)/10));
      let from=-1;
      for (let j=0; j<=n; j++) {
        const t=j/n;
        if (space.clear(x+t*u,z+t*v,11)) {
          if (from<0) from=j;
        } else if (from>=0) {
          if (j-1>from) ribbon(a,b,edge,from/n,(j-1)/n);
          from=-1;
        }
      }
      if (from>=0 && n>from) ribbon(a,b,edge,from/n,1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('stripe',new THREE.Int8BufferAttribute(kind,2));
  const normal=new Int8Array(pos.length);
  for (let i=1;i<normal.length;i+=3) normal[i]=127;
  g.setAttribute('normal',new THREE.BufferAttribute(normal,3,true));
  g.setIndex(indices);
  const m=new THREE.MeshStandardMaterial({roughness:.74,side:THREE.DoubleSide});
  m.customProgramCacheKey=()=>'world-taxi-paint';
  m.onBeforeCompile=shader=>{
    shader.uniforms.taxiNight={value:night};
    shader.vertexShader='attribute vec2 stripe; varying vec2 vStripe;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStripe = stripe;');
    shader.fragmentShader='varying vec2 vStripe; uniform float taxiNight;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        float radius = abs(vStripe.x);
        float blur = clamp(fwidth(vStripe.x)*.55,.04,.47);
        float dist = mix(radius,abs(radius-.48),vStripe.y);
        float width = mix(.55,.24,vStripe.y);
        float line = 1. - smoothstep(width-blur,width+blur,dist);
        line = mix(line,.52,smoothstep(.25,.47,blur));
        vec3 yellow = vec3(.95,.60,.052);
        diffuseColor.rgb = mix(vec3(.044,.046,.043),yellow,line);
        totalEmissiveRadiance += yellow * (taxiNight * .085 * line);
      `);
  };
  const mesh=new THREE.Mesh(g,m);
  mesh.name='taxi-markings';
  mesh.receiveShadow=true;
  mesh.renderOrder=4.5;
  return mesh;
}
