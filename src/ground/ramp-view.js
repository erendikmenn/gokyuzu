import { atStand } from './stands.js';
import { ease, rad, serviceLayout } from './ramp-traffic.js';

// Metres from the live nose contact, in [forward, starboard, height].
// Frame the rear manifold and underwing fitting against clear pavement.
// The A320's short hose is best seen from beyond the rear of the truck.
const fuelShots={
  a350:    [[-24.35,23.3,2.94],[-22.44,15.1,2.17]],
  a320neo: [[-16.82,9.25,2.37],[-12.1,9.85,2.05]],
  b737:    [[-17.77,18.9,2.55],[-15.5,12,1.65]],
};

export function serviceShot(t,id,actors,aspect=16/9) {
  const nose=t.guide.p, {hold,door}=serviceLayout(id);
  const point=(d,r,y,origin=nose)=>({...atStand(origin,d,r),y});
  const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k});
  const shot=(eye,focus)=>{
    // Back out on narrow screens without changing the pilot's lens.
    const scale=Math.max(1,1.76/aspect);
    return {eye:scale===1?eye:mix(focus,eye,scale),focus};
  };
  const wide=id==='a350';
  switch(t.phase){
    case 'unload': case 'unloading': case 'empty': case 'load': case 'loading': case 'loaded': {
      const d=hold[0];
      return shot(point(d-8.9,wide?14.65:12.85,wide?6.8:5.72),
        point(d-.61,wide?4.94:3.82,hold[2]*.58));
    }
    case 'refuel': {
      const vehicle=actors?.tanker;
      if(vehicle && t.tanker<.76){
        // Establish the truck on its approach. Cut under the wing only
        // when it stops, before the line starts to pay out.
        return shot(point(-10,10,5.8,{...vehicle,h:nose.h}),{...vehicle,y:1.62});
      }
      const [eye,target]=fuelShots[id]||fuelShots.a320neo;
      return shot(point(...eye),point(...target));
    }
    case 'hook': case 'push': case 'towing': case 'unhook': {
      const v=actors?.tug;
      if(v && t.tug<.84){
        const centre=mix(point(1.4,0,1.06),{...v,y:1.28},.74);
        return shot(point(10.4,14.6,6.52,{...centre,h:nose.h}),centre);
      }
      // Look across the drawbar from slightly behind its pin. Rotate
      // around the steered axle so that the tractor never hides the fork.
      const axis={...nose,h:nose.h+(t.towAngle||0)/rad};
      const moving=t.phase==='towing';
      // A tight right turn on a narrow display can place the eye
      // behind the A320's intake. Stay forward of its leading lip.
      const ahead=id==='a320neo' ? 1.55*ease(((t.towAngle||0)-.48)/.46) : 0;
      return shot(point(moving?1.3+ahead:-.25,moving?9.3:7.52,moving?3.46+ahead*.82:2.32,axis),
        point(moving?2.66:2.36,0,moving?1.68:1.36,axis));
    }
    case 'start': case 'starting': case 'route':
      return shot(point(17,18,11),point(-1.5,1,1.89));
    case 'docking': case 'disconnect': {
      const close=ease(((t.dock||0)-.3)/.7);
      return shot(point(door[0]-11.6+2.15*close,door[1]-16.6+6.2*close,door[2]+2.25-close),
        point(door[0],door[1]-9.2+4.82*close,door[2]*.68));
    }
    default:
      return shot(point(21.5,25.8,10.7),point(3.8,3.1,2.19));
  }
}

export function serviceCamera(world,id,panel){
  let enabled=false, mode, previous;
  function end(restore=true){
    if(!enabled)return;
    enabled=false;panel.watching(false);
    if(restore && mode?.mode==='chase' && previous!=='chase')mode.select(previous);
    mode=null;
  }
  function toggle(){
    if(enabled)end();
    else {enabled=true;panel.watching(true);}
  }
  function film(rig,camera,t,actors){
    if(!enabled || !t)return;
    if(!mode){
      mode=rig;
      previous=rig.mode;
      if(previous!=='chase')rig.select('chase');
    }
    if(rig.mode!=='chase'||t.phase==='taxi'){end(false);return;}
    const {eye,focus}=serviceShot(t,id,actors,camera.aspect);
    const p=t.guide.p,ground=world.getGroundHeight(p.x,p.z);
    camera.position.set(eye.x,Math.max(ground+eye.y,world.getGroundHeight(eye.x,eye.z)+1.5),eye.z);
    camera.up.set(0,1,0);
    camera.lookAt(focus.x,ground+focus.y,focus.z);
    camera.updateMatrixWorld();
    return true;
  }
  return {toggle,end,film};
}
