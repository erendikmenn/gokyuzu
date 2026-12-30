import * as THREE from 'three';

// WebGPURenderer converts built-ins to node materials without executing
// onBeforeCompile. Use the same metre coordinates and paint geometry with
// ordinary UVs. The second row on mapped lanes blends out edge wear at
// apron and taxiway crossings, matching the WebGL clearance mask.
const W=512;
let samples, lanes;
function profiles() {
  const data=new Uint8Array(W*4);
  const yellow=[242,153,13], red=[158,17,11], outline=[11,12,11];
  const put=(i,c)=>data.set([...c,255],i*4);
  for (const [start,n] of [[0,256],[256,128]]) {
    for (let i=0;i<n;i++) {
      const d=13*Math.abs(2*i/(n-1)-1);
      const stripe=!start && Math.min(d,Math.abs(d-11.5))<.19;
      const shade=1-.19*Math.max(0,1-Math.abs(d-3.8)/3)-(d>11.6 ? .32 : 0);
      put(start+i,stripe ? yellow : [37*shade,38*shade,38*shade]);
    }
  }
  for (let i=0;i<32;i++) {
    const d=Math.abs(2*i/31-1);
    put(384+i,d<.55 ? yellow : outline);
    put(416+i,Math.abs(d-.48)<.24 ? yellow : outline);
  }
  for (let i=448;i<W;i++) put(i,i<472 ? [81,79,72] : i<492 ? yellow : red);
  return data;
}

export function stockPaving(geometry,night) {
  const {position,detail,stripe}=geometry.attributes;
  const uv=new Uint16Array(position.count*2);
  const surveyed=detail?.getZ(0)>1.25 && detail.getZ(0)<1.5;
  samples ??= profiles();
  if (surveyed && !lanes) {
    lanes=new Uint8Array(W*8);
    lanes.set(samples);
    // Use the centre of the uninterrupted asphalt profile at junctions.
    const centre=samples.subarray(320*4,321*4);
    for (let i=0;i<W;i++) lanes.set(centre,(W+i)*4);
  }
  for (let i=0;i<position.count;i++) {
    let x;
    if (stripe) x=384+32*stripe.getY(i)+15.5*(stripe.getX(i)+1);
    else {
      const kind=detail.getZ(i);
      if (kind<.5) x=460;
      else if (kind<1.5) {
        const t=(detail.getX(i)/13+1)/2;
        x=kind>1.25 ? 256+127*t : 255*t;
      } else x=kind<4.5 ? 482 : 502;
    }
    uv[2*i]=Math.round((x+.5)*65535/W);
    uv[2*i+1]=surveyed ? (detail.getY(i)>0 ? 16384 : 49151) : 32768;
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2,true));
  const map=surveyed ? new THREE.DataTexture(lanes,W,2) : new THREE.DataTexture(samples,W,1);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const material=new THREE.MeshStandardMaterial({map,roughness:stripe ? .74 : .84,
    side:stripe ? THREE.FrontSide : THREE.DoubleSide});
  if (night>0) {
    material.emissiveMap=map;
    material.emissive.setScalar(night*(stripe ? .085 : .065));
  }
  return material;
}

// Preserve the 24 m side and 34 m end fades without a per-runway alpha
// texture. Place the interior samples at the measured pavement edge.
export function stockVerge(w,h,width,span,soft,material,rows=1) {
  // One loop per fade boundary, four corners on flat approaches.
  // When draping a crossing, sample all loops at the same interior
  // stations. Connecting only the corners would bridge the grade.
  const geometry=new THREE.BufferGeometry();
  const rings=soft ? 2 : 4, loop=2*(rows+1), count=rings*loop;
  const position=new Float32Array(count*3), uv=new Float32Array(count*2);
  const normal=new Int8Array(count*3), rgba=new Uint8Array(count*4);
  const edge=width/2+Math.min(5.8,width*.14), end=span/2;
  const x=[w/2,w/2-24,edge+.45,Math.max(.01,edge-.45)];
  const z=[h/2,h/2-34,end+.45,Math.max(.01,end-.45)];
  const gravel=new THREE.Color(.088,.086,.083);
  const faces=[];
  for (let i=0;i<count;i++) {
    const ring=Math.floor(i/loop), side=i%loop;
    const left=side<=rows, row=left ? side : loop-1-side;
    const u=left ? -x[ring] : x[ring];
    const v=row===0 ? -z[ring] : row===rows ? z[ring] : z[rings-1]*(2*row/rows-1);
    position[i*3]=u;
    position[i*3+2]=v;
    normal[i*3+1]=127;
    uv[i*2]=.5+u/w;
    uv[i*2+1]=.5-v/h;
    const color=ring===3 ? gravel : material.color;
    rgba[i*4]=Math.round(255*color.r);
    rgba[i*4+1]=Math.round(255*color.g);
    rgba[i*4+2]=Math.round(255*color.b);
    rgba[i*4+3]=ring ? 255 : 0;
    if (ring) {
      const j=side===loop-1 ? i-loop+1 : i+1;
      faces.push(i-loop,j-loop,j, i-loop,j,i);
    }
  }
  for(let row=0;row<rows;row++) {
    const left=count-loop+row, right=count-1-row;
    faces.push(left,left+1,right-1, left,right-1,right);
  }
  geometry.setIndex(faces);
  geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normal,3,true));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.BufferAttribute(rgba,4,true));
  material.color.setScalar(1);
  material.vertexColors=true;
  return geometry;
}
