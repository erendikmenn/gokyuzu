import * as THREE from 'three';

// WebGPURenderer converts built-ins to node materials without executing
// onBeforeCompile. Use the same metre coordinates and paint geometry with
// ordinary UVs. Two kilobytes cover the full set of pavement profiles.
const W=512;
let samples;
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
    uv[2*i+1]=32768;
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2,true));
  samples ??= profiles();
  const map=new THREE.DataTexture(samples,W,1);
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
