import * as T from 'three';
import { ease, rad, station } from './ramp-traffic.js';
import { rampGeometry, tankerTrim } from './ramp-fleet.js';

// The coupler is too high for an operator on the apron. A compact rolling
// hose lift travels with the outlet, with the mast on the aft handle side.
// Bake the fixed undercarriage, four casters and pump into one body.
function hoseLift(root) {
  const {rounded,box,tube,finish}=rampGeometry();
  const frame=0x44525b, yellow=0xf3ad21, rim=0xc8d3d6;
  rounded(frame,0,.223,0,.692,.136,.803,.025);
  rounded(yellow,0,.33,.118,.638,.164,.501,.033);
  box(0x283440,0,.417,.118,.511,.025,.39);
  tube(frame,0,.562,-.154,.215,.565,.215);
  tube(yellow,0,.584,-.154,.221,.375,.221);
  tube(rim,0,.819,-.154,.225,.055,.225);
  for(const s of [-1,1]){
    box(rim,.325*s,.331,.118,.014,.061,.442);
    box(0xb33a20,.328*s,.331,.118,.016,.066,.122);
    for(const z of [-.303,.303]){
      const axle=(x,d,w,c)=>tube(c,s*x,.129,z,d,w,d,0,0,Math.PI/2);
      axle(.301,.258,.102,0x232930);
      axle(.354,.152,.016,rim);
      axle(.364,.064,.02,frame);
      box(frame,s*.244,.199,z,.027,.175,.08);
    }
    tube(frame,.242*s,.511,.31,.039,.279,.039);
  }
  tube(rim,0,.65,.31,.042,.515,.042,0,0,Math.PI/2);
  const lift=new T.Mesh(finish(),new T.MeshStandardMaterial({vertexColors:true,roughness:.54}));
  lift.castShadow=lift.receiveShadow=true;
  lift.name='coupler-lift';
  // At stand distances over 140 m the entire trolley spans a few pixels.
  // Retain the wheels and the load path up to the mast in the same draw.
  const simple=rampGeometry();
  simple.box(frame,0,.223,0,.692,.136,.803);
  simple.box(yellow,0,.33,.118,.638,.164,.501);
  simple.box(frame,0,.562,-.154,.215,.565,.215);
  for(const x of [-.301,.301])for(const z of [-.303,.303])
    simple.box(0x232930,x,.129,z,.102,.258,.232);
  const far=new T.Mesh(simple.finish(),lift.material), lod=new T.LOD();
  far.name='coupler-lift-far';
  far.castShadow=far.receiveShadow=true;
  far.visible=false;
  lod.addLevel(lift,0);
  lod.addLevel(far,140,.12);
  root.add(lod);
  return {
    lift,
    begin(){lod.visible=lift.visible=far.visible=false;},
    place(){
      far.position.copy(lift.position);
      far.quaternion.copy(lift.quaternion);
      lift.visible=lod.getCurrentLevel()===0;
      far.visible=!lift.visible;
      lod.visible=true;
    },
    dispose(){
      lod.removeFromParent();
      lift.geometry.dispose();far.geometry.dispose();lift.material.dispose();
    },
  };
}

// One continuous rubber jacket. Reuse the rings, including while the hose
// pays out. Transport a radial vector along the bend to avoid twisting the
// weave (or flipping the last ring when the tangent becomes vertical).
const steps=48, sides=12, radius=.067;
// The outlet shoulder settles first, then a length of rubber lies
// flat before turning up to the mast. All rings use the same profile
// throughout payout and rewind, including the two painted stripes.
const profile=Array.from({length:steps+1},(_,i)=>{
  const t=2*i/steps, climb=Math.max(0,(t-1.25)/.75);
  return {
    t, bow:.36*Math.sin(Math.PI*t*.5)**2*Math.sin(Math.PI*t),
    settle:ease(t/.71), rise:climb*climb*(.48+.52*climb),
    align:t>1.25?0:ease((i-10)/7),
  };
});

// Tangent of the underside at each refuel panel (rise per metre right
// and aft). The A350 socket already projects below its wing skin.
const socketPlanes={
  a350:[.104,.042,.073],
  a320neo:[.096,.013,.006],
  b737:[.079,.05,.006],
};

// The fixed adapter has a real opening. A solid disc would cover the
// aircraft's socket and bury the top of the moving pressure coupling.
function socket(parts,port,h,aircraft,open){
  const [sx,sz,offset]=socketPlanes[aircraft]||socketPlanes.a320neo;
  const rim=(i,r=.318,down=.041)=>{
    const a=i*Math.PI/6, x=r*Math.cos(a), z=r*Math.sin(a);
    const p=station({...port,h},-z,x);
    const camber=aircraft==='a350'?0:.052*z*z;
    return new T.Vector3(p.x,port.y+offset+sx*x+sz*z+camber-down+.125*(1-open),p.z);
  };
  for(let i=0;i<12;i++){
    parts.beam(i%3===0?0x8f9eaa:0x33404a,rim(i),rim(i+1),.062,.088);
    if(i%3===0){
      parts.beam(0xffbd32,rim(i,.318,.092),rim(i+1,.318,.092),.066,.017);
      parts.box(0x24313c,rim(i+.5,.308,.107),.034,.025,.034,h);
    }
  }
}

// Sample the projected tangent, not a single line between truck and
// wing. A suspended span has a wider, much fainter penumbra than rubber
// resting on the slab. Adjacent footprints overlap at the Bezier join.
function hoseContact(path,floor,shadow,side){
  const grade={right:0,aft:0};
  for(let i=6;i<=42;i+=2){
    const p=path[i],y=floor(p),gap=Math.max(0,p.y-y-radius);
    if(gap>=.85)continue;
    const a=path[i-1],b=path[i+1],dx=b.x-a.x,dz=b.z-a.z;
    const width=.119+gap*.45, length=Math.hypot(dx,dz);
    if(length<.0001)continue;
    side.set(p.x-.2*dz/length,0,p.z+.2*dx/length);
    grade.right=(floor(side)-y)/.2;
    grade.aft=(floor(a)-floor(b))/length;
    const density=.69*ease((.85-gap)/.55)/(1+6*gap);
    shadow({x:p.x,y,z:p.z},Math.atan2(dx,-dz)/rad,
      width,length*1.38+width*.59,density*Math.min(1,length/.14),grade);
  }
}

export function fuelLine(root,aircraft,lamps,slab) {
  const trim=tankerTrim(aircraft);
  const trolley=hoseLift(root), cart=trolley.lift;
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
    color.setHex(j%6===0?0xf2b441:0x272d36);
    colors.setXYZ(a,color.r,color.g,color.b);
  }
  geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.58}));
  mesh.name='refuelling-hose';
  mesh.visible=false;
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  const axis=new T.Vector3(), normal=new T.Vector3(), across=new T.Vector3(), binormal=new T.Vector3();
  const straight=new T.Vector3();
  const path=Array.from({length:steps+1},()=>new T.Vector3());
  const first=new T.CubicBezierCurve3(), last=new T.CubicBezierCurve3();
  const mix=(a,b,t)=>a.clone().lerp(b,t);
  const bed=new T.Plane(),up=new T.Vector3(0,1,0),tilt=new T.Quaternion();
  const slope=q=>-(bed.normal.x*q.x+bed.normal.z*q.z)/bed.normal.y;
  const floor=q=>slope(q)-bed.constant/bed.normal.y;
  // A long delivery line can cross a seam in the terrain tiles. Only
  // probe when the truck datum disagrees with the trolley plane. Sample
  // fixed stations so payout and retrieval reuse the same cached heights.
  const residual=new Float64Array(7),sample=new T.Vector3();
  function hoseBed(outlet,port,base){
    const dx=port.x-outlet.x,dz=port.z-outlet.z,scale=6/Math.max(.01,dx*dx+dz*dz);
    for(let i=0;i<=6;i++){
      sample.lerpVectors(outlet,port,i/6);
      residual[i]=slab(17+i,sample,base)-floor(sample);
    }
    return q=>{
      const u=T.MathUtils.clamp(((q.x-outlet.x)*dx+(q.z-outlet.z)*dz)*scale,0,6);
      const i=Math.min(5,Math.floor(u));
      return floor(q)+T.MathUtils.lerp(residual[i],residual[i+1],u-i);
    };
  }
  function draw(p,nose,fuel,k,wide,parts,tubes,shadow) {
    const reach=Math.max(0,(k-.76)/.24), extend=ease(reach/.82);
    // Finish rolling, seat the head, then throw the lock. Reverse that
    // order on departure so the latch never moves sideways in the socket.
    const brace=ease((reach-.82)/.12);
    const lift=ease((reach-.42+.06*brace)/.58), lock=ease((reach-.94)/.06);
    const point=(o,d,x,y)=>{
      const q=station(o,d,x);
      return new T.Vector3(q.x,o.y+y,q.z);
    };
    // The working outlet is on the back panel, outside the ladder. Match
    // the aircraft's socket face: A350 already models its projecting boss.
    const outlet=point(p,-4.738+trim,.806,1.38);
    const port=point(nose,...fuel);
    if(!wide)port.y+=.18;
    const saddle=point(p,-5.158+trim,.806,.95);
    const neck=mix(saddle,port,extend);
    // The A320 socket is port of the truck. Roll the cradle up beside
    // that short line so the mast cannot cross the rubber as it lifts.
    const heading=p.h+(aircraft==='a320neo'?78:0);
    const at=(d,x,y)=>point({...neck,h:heading},d,x,y);
    // Sample the two ends of the trolley run and the crossfall once,
    // then project the hose, castors and feet onto that same local plane.
    const start=point({...saddle,h:heading},-.725,0,0);
    start.y=slab(14,start,p.y);
    bed.set(up,-start.y);
    if(reach){
      const end=point({...port,h:heading},-.725,0,0);
      const side=new T.Vector3(end.z-start.z,0,start.x-end.x).setLength(2).add(start);
      end.y=slab(15,end,p.y);
      side.y=slab(16,side,p.y);
      bed.setFromCoplanarPoints(start,end,side);
      if(bed.normal.y<.98)bed.set(up,-T.MathUtils.lerp(start.y,end.y,extend));
    }
    neck.y=T.MathUtils.lerp(floor(at(-.725,0,0))+.95,port.y-.42,lift);
    // Tilt the chassis about the sleeve flange. The mast stays vertical
    // and the top of the coupling remains tied to the aircraft datum.
    const flange=at(-.571,0,0);
    flange.y=floor(flange)+.846/bed.normal.y;
    cart.quaternion.setFromAxisAngle(up,-heading*rad).premultiply(tilt.setFromUnitVectors(up,bed.normal));
    cart.position.set(0,-.846,.154).applyQuaternion(cart.quaternion).add(flange);
    trolley.place();
    shadow(cart.position,heading,.584,.675,.48);
    for(const s of [-1,1])for(const d of [-.303,.303])
      shadow(new T.Vector3(s*.301,0,-d).applyQuaternion(cart.quaternion).add(cart.position),heading,.154,.204,.83);
    const steel=0xb8c7cc, brass=0xf6b430, black=0x212833, red=0xee3822;
    const band=(c,lo,hi,d)=>tubes.beam(c,at(0,0,lo),at(0,0,hi),d,d);
    function handles(){
      for(const s of [-1,1]){
        const d=.231*s;
        parts.beam(steel,at(.08*s,0,.134),at(d,0,.09),.051,.047);
        parts.beam(brass,at(d,0,.09),at(d,0,.347),.053,.068);
        parts.beam(steel,at(d,0,.347),at(.113*s,0,.347),.049,.062);
        (reach?tubes:parts).beam(black,at(d,0,.146),at(d,0,.292),.078,.078);
      }
      const angle=-.86+lock*1.03;
      const arm=u=>at(-.07+.193*u*Math.cos(angle),.139+.031*u,.269+.193*u*Math.sin(angle));
      parts.beam(red,arm(0),arm(1),.056,.059);
      parts.beam(black,arm(.72),arm(1.06),.071,.071);
    }
    if(k>.70)socket(parts,port,nose.h,aircraft,ease((k-.70)/.06));
    if(!reach){
      // A folding A-frame keeps the trolley captive during transit. The
      // capped head stays in its saddle, connected to the short pump tail.
      const pin=point(p,-4.524+trim,.806,.637);
      for(const s of [-1,1])
        parts.beam(0xe9a928,at(-.492,s*.218,-.703),pin,.068,.079);
      parts.box(steel,pin,.128,.21,.138,p.h);
      parts.beam(0x637381,at(-.571,0,-.14),at(-.571,0,.119),.133,.133);
      parts.beam(brass,at(-.571,0,.119),at(-.234,0,.119),.095,.076);
      parts.beam(0x596e76,at(-.571,0,-.068),at(-.315,0,.102),.052,.049);
      tubes.beam(black,outlet,neck,.134,.134);
      band(steel,-.052,.32,.211);
      band(brass,.301,.354,.308);
      band(black,.354,.414,.331);
      handles();
      return;
    }
    // Concentric sleeves have a fixed length and overlap even at the
    // highest A350 socket. The saddle grips the handle, clear of the hose.
    const travel=neck.y+.124-flange.y;
    for(let i=1;i<=6;i++){
      const top=at(-.571,0,.124-travel*(1-i/6));
      const diameter=.2-i*.019;
      tubes.beam(i%2?0xa3b6bf:0x657681,top.clone().setY(top.y-.706),top,diameter,diameter);
      tubes.beam(0x303840,top.clone().setY(top.y-.038),top,diameter+.019,diameter+.019);
    }
    parts.beam(0xffb421,at(-.571,0,.119),at(-.234,0,.119),.095,.076);
    parts.beam(0x596e76,at(-.571,0,-.068),at(-.315,0,.102),.052,.049);
    parts.box(0x424f5b,at(-.234,0,.111),.141,.103,.118,heading);
    parts.box(0x333e45,at(-.584,.086,.125),.099,.116,.18,heading);
    lamps.add(at(-.584,.145,.129),heading+90,1.42,.131);
    // Extend the two drop legs only when the caster base is under the
    // socket. Pad tops follow the piston, soles stop exactly on the slab.
    if(brace>0)for(const s of [-1,1]){
      const side=(.285+.247*brace)*s,bottom=.23*(1-brace);
      const anchor=at(-.725,.24*s,0),pad=at(-.725,side,0);
      anchor.y=floor(anchor)+.33;
      const foot=y=>at(-.725,side,0).setY(floor(pad)+y);
      parts.beam(brass,anchor,foot(.33),.109,.097);
      tubes.beam(steel,foot(.047+bottom),foot(.42),.082,.082);
      tubes.beam(black,foot(.006+bottom),foot(.045+bottom),.193,.193);
      parts.box(red,foot(.368),.121,.087,.125,heading);
      shadow(foot(0),heading,.214,.214,.82*brace);
    }
    const span=Math.hypot(neck.x-outlet.x,neck.z-outlet.z);
    const surface=aircraft!=='a320neo' && Math.abs(floor(p)-p.y)>.002 ? hoseBed(outlet,port,p.y) : floor;
    const low=mix(outlet,neck,.46);
    const aft=new T.Vector3(-Math.sin(p.h*rad),0,Math.cos(p.h*rad));
    low.addScaledVector(aft,.36*extend);
    // The long line takes its weight on the apron. The short A320 run
    // hangs free. Neither curve continues down through the concrete.
    const free=aircraft==='a320neo'?.18*extend:0;
    low.y=Math.max(floor(low)+radius+.004+free,neck.y-.8*span,Math.min(neck.y-.275,outlet.y-.39*span));
    const horizontal=neck.clone().sub(outlet).setY(0);
    first.v0.copy(outlet);
    first.v1.copy(outlet).addScaledVector(aft,Math.min(.86,.38*span));
    first.v2.copy(low).addScaledVector(horizontal,-.22);
    first.v2.y-=.22*slope(horizontal);
    first.v3.copy(low);
    last.v0.copy(low);
    last.v1.copy(low).addScaledVector(horizontal,.38);
    last.v1.y+=.38*slope(horizontal);
    last.v2.copy(neck);
    last.v2.y-=.84*(neck.y-low.y);
    last.v3.copy(neck);
    // The captive tail is only 42 cm long horizontally. Putting the full
    // sag into that span folds the inside of the jacket over itself. Start
    // on the stowed line, then pay out slack over the first two metres.
    // Keep the two tangents at the join parallel throughout the blend.
    const taut=1-ease((span-.42)/2);
    if(taut){
      const pull=(control,t)=>control.lerp(straight.lerpVectors(outlet,neck,t),taut);
      pull(first.v1,.22);
      pull(first.v2,.46-.22*2/3);
      pull(first.v3,.46);
      last.v0.copy(first.v3);
      pull(last.v1,.46+.38*2/3);
      pull(last.v2,.74);
    }
    // The heavy hose settles progressively onto the apron. Keep a
    // rounded shoulder at the manifold, a broad sideways bight on the
    // ground, and a vertical take-off to the mast. The short A320 span
    // stays clear. Both tangents meet the floor without a hard kink.
    const weight=aircraft==='a320neo'?0:ease((span-2.42)/3.6);
    const sideways=across.set(horizontal.z,0,-horizontal.x).normalize();
    for(let i=0;i<=steps;i++){
      const {t,bow,settle,rise}=profile[i];
      const v=(t<=1?first:last).getPoint(t<=1?t:t-1,path[i]);
      if(weight){
        v.addScaledVector(sideways,weight*bow);
        const bedY=surface(v)+(radius+.004)/bed.normal.y;
        const y=t<1 ? T.MathUtils.lerp(outlet.y,bedY,settle) : T.MathUtils.lerp(bedY,neck.y,rise);
        v.y=T.MathUtils.lerp(v.y,y,weight);
      }
    }
    across.set(Math.cos(p.h*rad),0,Math.sin(p.h*rad));
    for(let i=0;i<=steps;i++){
      axis.subVectors(path[Math.min(steps,i+1)],path[Math.max(0,i-1)]).normalize();
      // Set the bottom rib of the twelve-sided jacket on the slab.
      // Ease the small rotation in before contact, then transport it
      // through the upward bend without twisting the painted stripes.
      if(weight && profile[i].align){
        straight.crossVectors(bed.normal,axis).normalize();
        if(straight.dot(across)<0)straight.negate();
        across.lerp(straight,weight*profile[i].align);
      }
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
    if(span>.55) {
      for(const i of [2,10,35,45]){
        const a=path[i], b=path[i+1];
        tubes.beam(i===2||i===45?steel:0xf4ad1c,a,mix(a,b,.65),.148,.148);
      }
      hoseContact(path,surface,shadow,straight);
    }
    band(black,-.04,.122,.174);
    band(steel,.042,.086,.196);
    band(0x627887,.11,.32,.223);
    band(red,.218,.258,.236);
    band(brass,wide?.414:.354,.301,.308);
    if(!wide){
      // Tilt the compressible face, not the entire hose or mast.
      const [sx,sz]=socketPlanes[aircraft]||socketPlanes.a320neo;
      const bottom=point({...neck,h:nose.h},-.066*sz*lift,.066*sx*lift,.354);
      tubes.beam(0x303641,bottom,at(0,0,.42),.331,.331);
    }
    // Twin guarded handles, locking lever and a captive swivel.
    handles();
    tubes.beam(steel,at(-.07,.083,.269),at(-.07,.167,.269),.081,.081);
    // The green band is exposed by the sliding interlock sleeve only
    // once the hose is seated and the handle has moved across the detent.
    band(0x48df97,.148,.204,.253);
    band(steel,.143-.068*lock,.21-.068*lock,.263);
  }
  return {
    begin(){mesh.visible=false;trolley.begin();},draw,
    dispose(){
      mesh.removeFromParent();
      mesh.geometry.dispose();mesh.material.dispose();
      trolley.dispose();
    },
  };
}
