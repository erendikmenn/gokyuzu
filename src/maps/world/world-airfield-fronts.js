import * as THREE from 'three';

// Resolve a gate point to the closest broad wall, not to a neighbouring
// pier or a thin return. All coordinates are local metres. Only enrich
// already measured walls. These faces do not allocate any new stands.
function faces(walls) {
  const grid=new Map();
  const cell=x=>Math.floor(x/64);
  const key=(i,j)=>i*65536+j;
  for (const {ring,h,cut,ribbed} of walls) {
    if (cut || ribbed || h<6) continue;
    for (let i=0; i<ring.length; i++) {
      const a=ring[i], b=ring[(i+1)%ring.length], d=a.distanceTo(b);
      if (d<4.5) continue;
      const edge={a,b,d,h,u:(b.x-a.x)/d,v:(b.y-a.y)/d};
      for (let ix=cell(Math.min(a.x,b.x)-24); ix<=cell(Math.max(a.x,b.x)+24); ix++) {
        for (let iz=cell(Math.min(a.y,b.y)-24); iz<=cell(Math.max(a.y,b.y)+24); iz++) {
          const k=key(ix,iz);
          let bucket=grid.get(k);
          if (!bucket) grid.set(k,bucket=[]);
          bucket.push(edge);
        }
      }
    }
  }
  return (x,z)=>{
    const bucket=grid.get(key(cell(x),cell(z)));
    let nearest, distance=24;
    if (bucket) for (const edge of bucket) {
      const {a,u,v,d}=edge;
      const t=Math.min(d-1.8,Math.max(1.8,(x-a.x)*u+(z-a.y)*v));
      const px=a.x+t*u, pz=a.y+t*v;
      const gap=Math.hypot(x-px,z-pz);
      if (gap>=distance) continue;
      distance=gap;
      nearest={edge,x:px,z:pz,gap};
    }
    return nearest;
  };
}

export function terminalFronts(walls,gates,field,resident) {
  if (!gates.length || !walls.length) return {};
  const nearest=faces(walls), segments=new Set(), boards=[], fronts=[], counts=new Map();
  const x=field.gate.x-field.x,z=field.gate.z-field.z;
  for (const {ref} of gates) counts.set(ref,(counts.get(ref)||0)+1);
  gates.sort((a,b)=>(a.x-x)**2+(a.z-z)**2-(b.x-x)**2-(b.z-z)**2);
  for (const gate of gates) {
    const hit=nearest(gate.x,gate.z);
    if (!hit) continue;
    segments.add(hit.edge);
    if (hit.edge.h>=8) fronts.push(hit);
    // A single streamed tile cannot disambiguate repeated numbers in
    // different terminals. Only sign a unique ref on a complete chart.
    const {ref}=gate;
    if (!resident || !/^[a-z0-9]{1,5}$/i.test(ref) || counts.get(ref)!==1 ||
        ref===field.gate.id || hit.gap>5 || hit.edge.h<8 || boards.length>=14) continue;
    if (field.clearance.service.contains(hit.x,hit.z,4) || field.clearance.tunnel.contains(hit.x,hit.z,4)) continue;
    if (boards.some(b=>(hit.x-b.x)**2+(hit.z-b.z)**2<12**2)) continue;
    // The outward normal is the right normal of a CCW outer ring. Inset
    // the back of the SF sign into the wall, above apron service doors.
    const {u,v,h}=hit.edge;
    boards.push({s:'info',t:ref,x:hit.x+.13*v,z:hit.z-.13*u,
      y:Math.min(.4*h,5.25)+1.15,h:Math.atan2(v,u)*180/Math.PI});
  }
  if (!segments.size) return {};
  // Fascia, sunshade, sill and vertical mullions in one instance buffer.
  // Leave the four-corner contact test to the real wall under this mesh.
  const limit=resident ? (field.compact?150:480) : (field.compact?28:76);
  const pieces=[];
  for (const edge of segments) {
    const {a,b,u,v,h,d}=edge;
    if (field.clearance.service.overlaps([a,b],1)) continue;
    const base=Math.min(.4*h,5.25), top=h-Math.min(.1*h,1.3);
    const pier=Math.min(12,Math.round(d/8));
    const contact=field.clearance.tunnel.overlaps([a,b],1);
    const cost=2+(contact?0:1+pier);
    if (pieces.length+cost>limit) continue;
    function member(along,y,offset,width,height,depth,color) {
      pieces.push({u,v,x:a.x+along*u+offset*v,z:a.y+along*v-offset*u,y,width,height,depth,color});
    }
    member(d/2,h-.17,.16,d,.36,.7,0xe1e3e3);
    member(d/2,top+.12,.31,d,.22,.98,0x9ca9ae);
    if (contact) continue;
    member(d/2,base+.04,.16,d,.22,.46,0x43545d);
    for (let j=0;j<pier;j++) {
      member(d*(j+.5)/pier,(base+top)/2,.06,.18,top-base,.33,0xb8c2c7);
    }
  }
  if (!pieces.length) return {boards,fronts};
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),frameMaterial(),pieces.length);
  const matrix=new THREE.Matrix4(), tint=new THREE.Color();
  pieces.forEach(({u,v,x,z,y,width,height,depth,color},i)=>{
    mesh.setMatrixAt(i,matrix.set(u*width,0,-v*depth,x, 0,height,0,y, v*width,0,u*depth,z, 0,0,0,1));
    mesh.setColorAt(i,tint.setHex(color));
  });
  mesh.name='terminal-frame';
  mesh.receiveShadow=true;
  return {trim:mesh,boards,fronts};
}

const frameMaterial=()=>new THREE.MeshStandardMaterial({roughness:.62,metalness:.18});

// The program of the frame above, without a terminal.
export function frameProgram(geometry) {
  const mesh=new THREE.InstancedMesh(geometry,frameMaterial(),0);
  mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(0),3);
  mesh.receiveShadow=true;
  return mesh;
}
