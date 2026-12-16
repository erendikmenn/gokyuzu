import * as THREE from 'three';

// A fictional game pickup. One indexed mesh, no texture or per-frame allocation.
// Build it relative to the moving aircraft to retain precision far from the map
// origin. Rigid collars and broad painted bands stay readable on small displays.
export function createServiceLine(night) {
  const sides = 10;
  const dark=0x253746, graphite=0x4c6373, alloy=0xbac6cb, amber=0xf7a342, aqua=0x65f5ed;
  const stations = [[0,.49,dark],[.16,.54,alloy],[.48,.44,graphite],[.68,.31,amber],[.94,.24,graphite]];
  for (let j=0;j<11;j++) {
    const t=(j+.65)/11;
    stations.push([t,.164,dark],[t+.006,.195,graphite],[t+.01,.195,j%3===1 ? amber : alloy],[t+.014,.164,dark]);
  }
  stations.push([-1.72,.18,graphite],[-1.45,.23,alloy],[-1.21,.24,dark],[-1.15,.32,amber],
    [-.91,.34,dark],[-.70,.44,graphite],[-.58,.47,aqua],[-.39,.47,aqua],[-.32,.39,dark],
    [-.15,.36,alloy],[0,.25,graphite],[0,.01,aqua]);

  const points = new Float32Array(stations.length*sides*3);
  const colour = new Float32Array(points.length);
  const indices = [];
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color(), u=[], v=[];
  for (let j=0;j<sides;j++) {
    u.push(Math.cos(j*2*Math.PI/sides));
    v.push(Math.sin(j*2*Math.PI/sides));
  }
  for (let i=0;i<stations.length;i++) for (let j=0;j<sides;j++) {
    const index=i*sides+j;
    const tint=stations[i][2];
    const light=.50+.34*v[j]+.16*u[j];
    c.setHex(tint).multiplyScalar(tint===aqua ? 1 : Math.max(.08,light)*(night ? .26 : 1));
    c.toArray(colour,index*3);
    if (!i) continue;
    const next=i*sides+(j+1)%sides;
    indices.push(index-sides,next-sides,index,index,next-sides,next);
  }
  geometry.setAttribute('position',attribute);
  geometry.setAttribute('color',new THREE.BufferAttribute(colour,3));
  geometry.setIndex(indices);
  const line = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    vertexColors:true, side:THREE.DoubleSide, toneMapped:false,
  }));
  line.name='gok01-service-line';
  line.frustumCulled=false;
  line.visible=false;
  const target=new THREE.Vector3(), reach=new THREE.Vector3(), delta=new THREE.Vector3();
  const tangent=new THREE.Vector3(), right=new THREE.Vector3(), up=new THREE.Vector3();
  const smooth=THREE.MathUtils.smoothstep;
  function update(s,plane,range,rig,pos) {
    line.visible = range<850 && s.elapsed>0 && s.departure<3.4 && !!pos;
    if (!line.visible) return;
    line.position.set(0,-2.12,12.8).applyQuaternion(plane.quaternion).add(plane.position);
    // The animated magnet meets a universal game-space attachment on the
    // player avatar. It moves with the rendered body, including roll.
    target.set(0,.6,.9);
    if (rig?.quaternion) target.applyQuaternion(rig.quaternion);
    target.add(rig?.position || pos);
    const approach = (1-smooth(s.distance,60,440))*(1-smooth(s.departure,0,3.3));
    reach.set(0,-1.6-6*approach,3.3+31*approach).applyQuaternion(plane.quaternion);
    delta.copy(target).sub(line.position);
    // A rapid break should pull the latch free, not stretch it across the sky.
    const contact=smooth(s.link,0,1)*(1-smooth(delta.length(),86,122));
    reach.lerp(delta,contact);
    const len=reach.length();
    if (len<3 || !Number.isFinite(len)) { line.visible=false; return; }
    const bend=Math.min(2.2,len*.045)*(1-.58*contact);
    const sway=.18*Math.sin(s.elapsed*1.67)*approach*(1-contact);
    for (let i=0;i<stations.length;i++) {
      const [mark,radius]=stations[i];
      const d=i<5 ? mark : i<stations.length-12 ? 1+mark*(len-2.8) : len+mark;
      const t=THREE.MathUtils.clamp(d/len,0,1), sag=4*t*(1-t);
      tangent.set(reach.x+4*sway*(1-2*t),reach.y-4*bend*(1-2*t),reach.z).normalize();
      right.set(tangent.z,0,-tangent.x);
      if (right.lengthSq()<1e-8) right.set(1,0,0); else right.normalize();
      up.crossVectors(tangent,right).normalize();
      const x=reach.x*t+sway*sag, y=reach.y*t-bend*sag, z=reach.z*t;
      for (let j=0;j<sides;j++) {
        const a=radius*u[j], b=radius*v[j];
        attribute.setXYZ(i*sides+j,x+a*right.x+b*up.x,y+a*right.y+b*up.y,z+a*right.z+b*up.z);
      }
    }
    attribute.needsUpdate=true;
  }
  return {line,update};
}
