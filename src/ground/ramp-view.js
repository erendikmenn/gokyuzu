import { atStand } from './stands.js';
import { ease, rad, serviceLayout } from './ramp-traffic.js';

// Metres from the live nose contact, in [forward, starboard, height].
// Frame the rear manifold and underwing fitting against clear pavement.
// The A320's short hose is best seen from beyond the rear of the truck.
const fuelShots={
  a350:    [[-26.1,22.1,3.25],[-23.3,15.1,2.17]],
  a320neo: [[-17.45,9.25,2.51],[-12.1,9.85,1.89]],
  b737:    [[-17.77,18.9,2.55],[-15.5,12,1.65]],
};
// Fit the A350 tanker from its rear hose fitting to the cab between the
// service panel and the altitude tape. Keep the tall-screen coupling view.
const wideFuelEye=[-26.5,28.25,3.83];

// An airside view for contact stands, followed by progressively higher
// views for stands lined by a terminal wing or an adjacent parked plane.
// Each row is eye and target relative to the current nose wheel.
const apronViews=[
  [27.5,35.8,14.1,2.4,10.8,2.68],
  [13.8,41.5,15.6,2.4,10.8,2.68],
  [6,42,17,1,12,.9],
  [5.3,37,26,1,13,.5],
  [2.5,38,34,1,13,.5],
];

// The compact service panel sits above the open part of a tall screen.
// Fade this framing out as the panel moves alongside the aircraft.
const portrait=aspect=>ease((1-aspect)/.25);
// At the same aspect ratio, a short phone loses a much larger fraction
// of the view to fixed-size controls than a tall phone or tablet.
const compact=()=>ease((790-(globalThis.innerHeight || 790))/222);

export function serviceShot(t,id,actors,aspect=16/9,view=0,apron) {
  const nose=t.guide.p, {hold,door,fuel}=serviceLayout(id);
  const point=(d,r,y,origin=nose)=>({...atStand(origin,d,r),y});
  const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k});
  const shot=(eye,focus,anchor=focus)=>{
    // Back out on narrow screens without changing the pilot's lens.
    const scale=Math.max(1,1.76/aspect);
    return {eye:scale===1?eye:mix(anchor,eye,scale),focus};
  };
  const wide=id==='a350';
  switch(t.phase){
    case 'unload': case 'unloading': case 'empty': case 'load': case 'loading': case 'loaded': {
      const d=hold[0];
      const belt=shot(point(d-5.35,wide?14.88:12.96,wide?6.67:5.84),
        point(d-.23,wide?6.38:5.15,hold[2]*.44));
      const extra=portrait(aspect)*compact();
      if(extra)belt.eye=mix(belt.focus,belt.eye,1+.75*extra);
      return {...belt,conveyor:true};
    }
    case 'refuel': {
      const vehicle=actors?.tanker;
      if(vehicle && t.tanker<.76){
        // Establish the truck on its approach. Cut under the wing only
        // when it stops, before the line starts to pay out.
        return shot(point(-10,10,5.8,{...vehicle,h:nose.h}),{...vehicle,y:1.62});
      }
      const [eye,target]=fuelShots[id]||fuelShots.a320neo;
      // Keep the horizontal bearing to the socket while backing out.
      // Pivoting about the frame centre lines up the rising head with
      // the 737 main wheels on a 4:3 display.
      const arm=point(fuel[0],fuel[1],target[2]);
      const k=wide ? ease((aspect-1)/.11) : 0;
      if(k){
        // At 5:4 and 4:3 the front lights run behind the altitude tape.
        // Pan toward the cab without moving the eye across the engine.
        const pan=.52*ease((1.5-aspect)/.36);
        const landscape=shot(point(...wideFuelEye),point(-21.12+pan,15.51,2.2),arm);
        if(k===1)return landscape;
        const normal=shot(point(...eye),point(...target),arm);
        return {eye:mix(normal.eye,landscape.eye,k),focus:mix(normal.focus,landscape.focus,k)};
      }
      const normal=shot(point(...eye),point(...target),arm);
      const ratio=portrait(aspect);
      if(!ratio)return normal;
      const narrow=id==='a320neo';
      const extension=(narrow ? .17 : .68)+compact()*(narrow ? 1.15 : .5);
      const backed=mix(arm,normal.eye,1+ratio*extension);
      // Keep the port on the tanker’s rear face visible from tall screens.
      const aft=narrow ? 0 : wide ? 3 : 5;
      return {eye:point(-aft*ratio,0,backed.y+(id==='b737'?4*ratio:0),{...backed,h:nose.h}),
        focus:mix(normal.focus,point(fuel[0]+(narrow ? .6 : wide ? 8.6 : 6.8),fuel[1],target[2]),ratio)};
    }
    case 'hook': case 'push': case 'towing': case 'unhook': {
      const v=actors?.tug;
      if(v && t.tug<.84){
        const centre=mix(point(1.4,0,1.06),{...v,y:1.28},.74);
        return shot(point(4.2,13.3,5.77,{...centre,h:nose.h}),centre);
      }
      // Look across the drawbar from slightly behind its pin. Rotate
      // around the steered axle so that the tractor never hides the fork.
      const axis={...nose,h:nose.h+(t.towAngle||0)/rad};
      const moving=t.phase==='towing';
      // A tight right turn on a narrow display can place the eye
      // behind the A320's intake. Stay forward of its leading lip.
      const ahead=id==='a320neo' ? 1.55*ease(((t.towAngle||0)-.48)/.46) : 0;
      // A narrow display backs the lens behind the parked tanker. Stay
      // above its roof when following the nose pin and drawbar.
      const height=(moving?3.12+ahead*.82:1.81)+(moving?1.1:2.32)*portrait(aspect);
      return shot(point(moving?1.3+ahead:.47,moving?9.3:7.89,height,axis),
        point(moving?2.66:2.36,0,moving?1.68:1.36,axis));
    }
    case 'start': case 'starting': case 'route':
      return shot(point(17,18,11),point(-1.5,1,1.89));
    case 'docking': case 'disconnect': {
      const cab=actors?.bridge;
      if(cab) {
        // Face the moving head across the sleeve. Aft-rooted bridges
        // (Ankara 116, Izmir 42) otherwise put the lens inside the cab.
        const dx=cab.x-nose.x,dz=cab.z-nose.z,h=nose.h*rad;
        const along=dx*Math.sin(h)-dz*Math.cos(h)-door[0];
        const side=along<0 ? 1 : -1;
        const travel=ease(t.dock||0);
        const end=point(door[0],door[1]-2.53,door[2]);
        const head=mix({...cab,y:cab.floor??3.8},end,travel);
        const target=mix(point(...door),head,.57);
        target.y+=.52;
        const extent=Math.min(6,Math.hypot(cab.x-end.x,cab.z-end.z)*.32)*(1-travel);
        const eye=point(door[0]+side*(10.6+extent),door[1]-10.4-extent,door[2]+3.4+extent*.55);
        return shot(eye,target);
      }
      const close=ease(((t.dock||0)-.3)/.7);
      return shot(point(door[0]-11.6+2.15*close,door[1]-16.6+6.2*close,door[2]+2.25-close),
        point(door[0],door[1]-9.2+4.82*close,door[2]*.68));
    }
    default: {
      const [d,r,h,u,v,y]=apronViews[view];
      const far=shot(point(d,r,h),point(u,v,y));
      if(!apron || apron(far.eye.x,far.eye.z,3))return {...far,apron:true};
      // Stay airside even with a long nose and a narrow screen. Raising
      // the lens keeps both parked trucks inside the frame without ever
      // backing through the glass wall or into the adjacent stand.
      const offset=portrait(aspect), short=compact()*offset;
      const high=Math.max(22,h)*Math.max(1,(1.53+.75*offset+1.7*short)/aspect,7.1*short);
      return {eye:point(12,32.5,high,t.stop),focus:point(1,14.5,1.5,t.stop),apron:true};
    }
  }
}

// Protect the near field of the lens as well as its centre ray. A roof
// above the eye can cover half the view while the nose remains visible.
function clearView(world,ground,nose,{eye,focus}) {
  if(!world.getObstacleHeight)return true;
  for(let i=0;i<9;i++) {
    const a=i*Math.PI/4,r=i===8?0:3;
    if(world.getObstacleHeight(eye.x+r*Math.cos(a),eye.z+r*Math.sin(a))>ground+eye.y-2)return false;
  }
  for(const target of [focus,{...nose,y:2},atStand(nose,.4,24),atStand(nose,11.6,12)]) {
    for(let i=1;i<=7;i++) {
      const k=i*.1,x=eye.x+(target.x-eye.x)*k,z=eye.z+(target.z-eye.z)*k;
      const y=eye.y+((target.y??1)-eye.y)*k;
      if(world.getObstacleHeight(x,z)>ground+y-.75)return false;
    }
  }
  return true;
}

export function serviceCamera(world,id,panel){
  let enabled=false, mode, previous, view;
  // Reframe close work in the visible window without moving the eye
  // through a nacelle, a fuel truck or a bridge. The physical sightlines
  // and pilot FOV remain unchanged. Release the crop as soon as F8 folds.
  let shifted, framing;
  function restoreLens(){
    shifted?.clearViewOffset();
    shifted=framing=null;
  }
  function fitContact(camera,t,shot){
    if(shifted && shifted!==camera)restoreLens();
    const close=shot.conveyor || t.phase==='refuel' || ['hook','push','towing','unhook'].includes(t.phase);
    const band=close && panel.cameraBand?.();
    if(!band)return restoreLens();
    if(band===framing || camera.view?.enabled && !shifted)return;
    const {w,h,left,right,bottom}=band;
    // In the service shots the coupled tug and hose occupy roughly one
    // frame height, centred slightly to the right of the aircraft.
    const scale=Math.max(.34,Math.min(1,(right-left-16)/(1.06*h)));
    const dx=(left+right-w)/2-.13*h*scale;
    const dy=Math.min(0,bottom-8-h*(.5+.28*scale));
    camera.setViewOffset(h*camera.aspect,h,((scale-1)*w/2-dx)/scale,
      ((scale-1)*h/2-dy)/scale,w/scale,h/scale);
    shifted=camera;
    framing=band;
  }
  function end(restore=true){
    restoreLens();
    if(!enabled)return;
    enabled=false;view=null;panel.watching(false);
    if(restore && mode?.mode==='chase' && previous!=='chase')mode.select(previous);
    mode=null;
  }
  function toggle(){
    if(enabled)end();
    else {enabled=true;panel.watching(true);}
  }
  function film(rig,camera,t,actors){
    if(!enabled || !t)return restoreLens();
    if(!mode){
      mode=rig;
      previous=rig.mode;
      if(previous!=='chase')rig.select('chase');
    }
    if(rig.mode!=='chase'||t.phase==='taxi'){end(false);return;}
    const p=t.guide.p,ground=world.getGroundHeight(p.x,p.z);
    let shot=serviceShot(t,id,actors,camera.aspect,view?.index,view?.apron);
    if(shot.apron) {
      // Probe once on entry and after a resize or stand change. Late
      // regional geometry can move the view outwards but never oscillate.
      if(!view||view.trip!==t||view.aspect!==camera.aspect||
         Math.hypot(p.x-view.x,p.z-view.z)>1||Math.abs(p.h-view.h)>1) {
        const field=world.terrain?.fields?.find(f=>f.gate?.icao===t.icao);
        view={trip:t,aspect:camera.aspect,x:p.x,z:p.z,h:p.h,frames:0,apron:field?.inServiceArea,
          index:t.stop?.bridge||t.access==='bridge'?1:0};
        shot=serviceShot(t,id,actors,camera.aspect,view.index,view.apron);
      }
      if(!(view.frames++%40)){
        while(view.index<apronViews.length-1 && !clearView(world,ground,p,shot))
          shot=serviceShot(t,id,actors,camera.aspect,++view.index,view.apron);
      }
    } else view=null;
    const {eye,focus}=shot;
    camera.position.set(eye.x,Math.max(ground+eye.y,world.getGroundHeight(eye.x,eye.z)+1.5),eye.z);
    camera.up.set(0,1,0);
    camera.lookAt(focus.x,ground+focus.y,focus.z);
    // Keep the 1L door, coupling or cargo bay in the band between the
    // card and instruments. Leave the pilot's FOV and orbit untouched.
    const offset=portrait(camera.aspect);
    if(offset>0){
      const refuel=t.phase==='refuel'&&t.tanker>=.76;
      const shift=shot.apron ? .36+.338*compact() : .285+(refuel||shot.conveyor ? .225 : .324)*compact();
      // A wider compact display also brings up a larger lower map.
      const footer=compact()*ease((camera.aspect-.56)/.125);
      const lift=shot.conveyor ? .14 : refuel ? .087 : shot.apron ? .069 : 0;
      camera.rotateX(Math.atan((shift-lift*footer)*offset*Math.tan(camera.fov*rad*.5)));
    }
    fitContact(camera,t,shot);
    camera.updateMatrixWorld();
    return true;
  }
  return {toggle,end,film};
}
