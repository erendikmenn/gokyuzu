import * as T from 'three';
import { ease, rad, station } from './ramp-traffic.js';

// One continuous rubber jacket. Reuse the rings, including while the hose
// pays out. Transport a radial vector along the bend to avoid twisting the
// weave (or flipping the last ring when the tangent becomes vertical).
const steps=48, sides=12, radius=.067;
export function fuelLine(root) {
  const geometry=new T.BufferGeometry(), indices=[];
  const attribute=name=>{
    const a=new T.Float32BufferAttribute(new Float32Array((steps+1)*sides*3),3);
    geometry.setAttribute(name,a);
    return a;
  };
  const vertices=attribute('position'), normals=attribute('normal'), colors=attribute('color');
  vertices.setUsage(T.DynamicDrawUsage);
  normals.setUsage(T.DynamicDrawUsage);
  const color=new T.Color();
  const ring=Array.from({length:sides},(_,j)=>[Math.cos(j*2*Math.PI/sides),Math.sin(j*2*Math.PI/sides)]);
  for(let i=0;i<=steps;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j, b=i*sides+(j+1)%sides;
    if(i<steps)indices.push(a,b,a+sides,b,b+sides,a+sides);
    color.setHex(j%6===0?0x686b68:0x212631);
    colors.setXYZ(a,color.r,color.g,color.b);
  }
  geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.58}));
  mesh.name='refuelling-hose';
  mesh.visible=false;
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  const axis=new T.Vector3(), normal=new T.Vector3(), across=new T.Vector3(), binormal=new T.Vector3();
  const path=Array.from({length:steps+1},()=>new T.Vector3());
  const first=new T.CubicBezierCurve3(), last=new T.CubicBezierCurve3();
  const mix=(a,b,t)=>a.clone().lerp(b,t);
  function draw(p,nose,fuel,k,wide,parts,tubes,shadow) {
    if(k<=.76)return;
    const reach=(k-.76)/.24, extend=ease(reach/.82), lift=ease((reach-.42)/.58);
    const point=(o,d,x,y)=>{
      const q=station(o,d,x);
      return new T.Vector3(q.x,o.y+y,q.z);
    };
    // The working outlet is on the back panel, outside the ladder. Match
    // the aircraft's socket face: A350 already models its projecting boss.
    const outlet=point(p,-4.738,.806,1.38);
    const port=point(nose,...fuel);
    if(!wide)port.y+=.18;
    const neck=mix(outlet,port,extend);
    const paid=ease(reach/.48);
    neck.y=T.MathUtils.lerp(outlet.y-.43*paid,port.y-.42,lift);
    const span=Math.hypot(neck.x-outlet.x,neck.z-outlet.z);
    const low=mix(outlet,neck,.46);
    const aft=new T.Vector3(-Math.sin(p.h*rad),0,Math.cos(p.h*rad));
    low.addScaledVector(aft,.36*extend);
    // The long line takes its weight on the apron. The short A320 run
    // hangs free. Neither curve continues down through the concrete.
    low.y=Math.max(p.y+radius+.004,neck.y-.8*span,outlet.y-.39*span);
    const horizontal=neck.clone().sub(outlet).setY(0);
    first.v0.copy(outlet);
    first.v1.copy(outlet).addScaledVector(aft,Math.min(.86,.38*span));
    first.v2.copy(low).addScaledVector(horizontal,-.22);
    first.v3.copy(low);
    last.v0.copy(low);
    last.v1.copy(low).addScaledVector(horizontal,.38);
    last.v2.copy(neck);
    last.v2.y-=.84*(neck.y-low.y);
    last.v3.copy(neck);
    for(let i=0;i<=steps;i++){
      const t=i*2/steps;
      (t<=1?first:last).getPoint(t<=1?t:t-1,path[i]);
    }
    across.set(Math.cos(p.h*rad),0,Math.sin(p.h*rad));
    for(let i=0;i<=steps;i++){
      axis.subVectors(path[Math.min(steps,i+1)],path[Math.max(0,i-1)]).normalize();
      binormal.crossVectors(axis,across).normalize();
      across.crossVectors(binormal,axis);
      const v=path[i];
      for(let j=0;j<sides;j++){
        const n=i*sides+j;
        normal.copy(across).multiplyScalar(ring[j][0]).addScaledVector(binormal,ring[j][1]);
        normals.setXYZ(n,normal.x,normal.y,normal.z);
        vertices.setXYZ(n,v.x+radius*normal.x,v.y+radius*normal.y,v.z+radius*normal.z);
      }
    }
    vertices.needsUpdate=normals.needsUpdate=true;
    geometry.boundingSphere=null;
    mesh.visible=true;
    const steel=0xb8c7cc, brass=0xf6b430, black=0x212833, red=0xee3822;
    if(span>.55) {
      for(const i of [2,10,35,45]){
        const a=path[i], b=path[i+1];
        tubes.beam(i===2||i===45?steel:0xf4ad1c,a,mix(a,b,.65),.148,.148);
      }
      const line=Math.atan2(horizontal.x,-horizontal.z)/rad;
      for(let i=15;i<34;i+=3){
        const q=path[i];
        if(q.y-p.y<.32)shadow({x:q.x,y:p.y,z:q.z},line,.125,.105*span);
      }
    }
    const at=(d,x,y)=>point({...neck,h:nose.h},d,x,y);
    const band=(c,lo,hi,d)=>tubes.beam(c,at(0,0,lo),at(0,0,hi),d,d);
    band(black,-.04,.122,.174);
    band(steel,.042,.086,.196);
    band(0x627887,.11,.32,.223);
    band(steel,.154,.201,.25);
    band(red,.218,.258,.236);
    band(brass,wide?.413:.354,.301,.308);
    if(!wide)band(0x303641,.354,.414,.331);
    // Twin guarded handles, locking lever and a captive swivel.
    for(const s of [-1,1]){
      const d=.231*s;
      parts.beam(steel,at(.08*s,0,.134),at(d,0,.09),.051,.047);
      parts.beam(brass,at(d,0,.09),at(d,0,.347),.053,.068);
      parts.beam(steel,at(d,0,.347),at(.113*s,0,.347),.049,.062);
      tubes.beam(black,at(d,0,.146),at(d,0,.292),.078,.078);
    }
    parts.beam(red,at(-.07,.106,.282),at(.137,.188,.185),.048,.056);
    tubes.beam(steel,at(-.07,.094,.282),at(-.07,.15,.282),.077,.077);
  }
  return {
    begin(){mesh.visible=false;},draw,
    dispose(){mesh.removeFromParent();geometry.dispose();mesh.material.dispose();},
  };
}
