// Reuse the mission fleet's airborne F-16. Keep a procedural stand-in
// available when its geometry or paint cannot be loaded.
import * as THREE from 'three';
import { inTime } from '../core/shadow-programs.js';

function body() {
  const pos=[],rgb=[], colour=new THREE.Color();
  const red=0x526779, orange=0xec603c, slate=0x253344, silver=0xb7c7cd, black=0x101a22;
  function triangle(a,b,c,tint) {
    pos.push(...a,...b,...c);
    colour.setHex(tint);
    for(let i=0;i<3;i++) rgb.push(colour.r,colour.g,colour.b);
  }
  function quad(a,b,c,d,tint) { triangle(a,b,c,tint);triangle(a,c,d,tint); }
  function loft(x,rings,top,under) {
    const point=(r,i)=>[x+r[1]*Math.cos(i*Math.PI/8),r[3]+r[2]*Math.sin(i*Math.PI/8),r[0]];
    for(let k=1;k<rings.length;k++) for(let i=0;i<16;i++) {
      const a=rings[k-1], b=rings[k];
      quad(point(a,i),point(a,i+1),point(b,i+1),point(b,i),b[4] || (i<8?top:under));
    }
  }
  // Rings are (longitudinal station, width, height, vertical offset, optional finish).
  loft(0,[[-10,.02,.03,.04],[-8.5,.47,.44,0,slate],[-5,1,.92,0],[-2,1.45,1.18,.02],[2,1.35,.96,0],[6,.75,.7,.04],[7.4,.12,.25,.19,slate],[7.45,0,0,.19]],red,slate);
  loft(0,[[-6.6,.08,.12,.58],[-4.5,.64,.67,.94,0x294b62],[-2.8,.74,.78,1.08],[-1,.54,.41,1.1,0x142836],[.1,.1,.1,1.09,orange]],0x23546b,slate);
  for(const sign of [-1,1]){
    const w=(x,y,z)=>[x*sign,y,z];
    const root=w(.65,.15,-4.3), tip=w(9.1,.32,2.95), tail=w(8.8,.34,4.15), back=w(.65,.15,3.8);
    quad(root,tip,tail,back,red);
    quad(root,w(9.1,.32,2.95),w(9.1,.37,3.29),w(.8,.26,-3.58),orange);
    quad(w(.8,.15,3.8),w(8.8,.34,4.15),w(8.8,.05,4.15),w(.8,-.34,3.8),slate);
    quad(w(1,.3,-3.3),w(1,-.3,-3.3),w(9.1,.04,2.95),tip,slate);
    quad(w(.82,-.3,-3.45),w(9.1,.04,2.95),w(8.8,.05,4.15),w(.82,-.34,3.8),silver);
    quad(w(6.25,.42,.59),w(7.1,.42,1.27),w(6.13,.42,4.03),w(5.1,.42,4.01),silver);
    quad(w(7.35,.44,1.6),w(7.65,.44,1.85),w(7.04,.44,4.08),w(6.66,.44,4.06),slate);
    quad(w(8.7,.32,2.64),w(9.3,1.12,3.72),w(9.23,1.1,4.38),tail,orange);
    quad(w(.65,.34,3.95),w(4.3,.32,6.62),w(4.02,.25,7.6),w(.68,.35,6.76),red);
    const x=sign*1.35;
    loft(x,[[-3,.04,.04,0],[-2,.6,.56,-.15,black],[1,.88,.88,-.1],[4.6,.75,.72,-.08],[5.8,.62,.62,-.1,slate],[6.12,.6,.59,-.1,black],[6.14,.45,.45,-.1,orange],[6.2,0,0,-.1,0xffdfaf]],orange,slate);
    quad(w(1.12,.5,1.45),w(2.3,3.27,5),w(2.37,3.34,6.48),w(1.4,.51,5.8),red);
    quad(w(2.05,2.63,4.17),w(2.34,3.35,5),w(2.39,3.39,6.55),w(2.12,2.71,6.33),silver);
    quad(w(1.91,2.29,3.8),w(2.02,2.52,4.08),w(2.07,2.59,6.3),w(1.99,2.34,6.2),slate);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.14,side:THREE.DoubleSide,emissive:0x241007});
  const plane=new THREE.Mesh(geo,mat);
  plane.name='duel-racer';
  return plane;
}

export function createRacer(scene,small,camera) {
  const plane=body(), count=small?24:44, stride=12;
  plane.scale.setScalar(1.14);
  const coords=new Float32Array(count*stride), col=[], idx=[];
  for(let i=0;i<count;i++) for(let j=0;j<2;j++){
    const n=i*4+j*2,a=.33*(1-i/(count-1))**1.5;
    col.push(.65,.72,.8,a,.86,.93,1,a);
    if(i>0)idx.push(n-4,n,n+1,n-4,n+1,n-3);
  }
  const geo=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(coords,3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',position);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,4));
  geo.setIndex(idx);
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide,depthWrite:false,toneMapped:false});
  mat.forceSinglePass=true;
  const trail=new THREE.Mesh(geo,mat);trail.name='duel-trail';trail.frustumCulled=false;
  scene.add(plane,trail);
  const tip=new THREE.Vector3();
  const nearLimit=(small?130:280)**2;
  let last=-1, near, far;
  async function prepare(loader) {
    if (!loader) return;
    const dir='assets/missions/air/';
    const pair=await inTime(Promise.all([
      loader.loadGLTF(dir+'f16.glb'),
      loader.loadGLTF(dir+(small?'f16-tr.phone.glb':'f16-tr.glb'))
    ]),4500).catch(()=>null);
    if (!pair) return;
    const model=pair[0].scene.getObjectByName('body');
    let map;
    pair[1].scene.traverse(o=>{if(o.isMesh && o.material.map)map=o.material.map;});
    if (!model?.isMesh || !map) return;
    plane.geometry.dispose();
    plane.material.dispose();
    plane.geometry=near=model.geometry;
    far=pair[0].scene.getObjectByName('far')?.geometry;
    plane.material=model.material.clone();
    plane.material.map=map;
    plane.name='duel-f16';
    plane.scale.setScalar(1);
  }
  return {
    plane,prepare,
    update(b,time,reset=false){
      plane.position.set(b.x,b.y,b.z);
      if (far && camera) plane.geometry=camera.position.distanceToSquared(plane.position)<nearLimit?near:far;
      plane.rotation.set(b.pitch,-b.heading,b.roll,'YXZ');
      trail.visible=Math.abs(b.roll)>.52;
      if(reset || time<last){last=-1;}
      if(time-last>=.04 || last<0){
        coords.copyWithin(stride,0,coords.length-stride);
        last=time;
      }
      for(let i=0;i<4;i++){
        const side=i<2?-1:1;
        if (near) tip.set(side*(i%2?4.94:4.64),.15*(i%2),1.3);
        else tip.set(side*(i%2?9.23:8.56),.02+(i%2)*.8,4.1);
        tip.multiply(plane.scale).applyQuaternion(plane.quaternion).add(plane.position);
        tip.toArray(coords,i*3);
      }
      if(reset)for(let i=1;i<count;i++)coords.copyWithin(i*stride,0,stride);
      position.needsUpdate=true;
    }
  };
}
