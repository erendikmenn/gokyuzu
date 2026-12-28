import { atStand } from './stands.js';
import { serviceLayout } from './ramp-traffic.js';

// Use the same nose-gear origin as the equipment. Fixed shot changes avoid
// flying through a wing, the terminal or the cabin between service stations.
export function serviceShot(t,id,actors) {
  const nose=t.guide.p, {hold,fuel,door}=serviceLayout(id);
  const point=(d,r,y)=>({...atStand(nose,d,r),y});
  const shot=(eye,focus)=>({eye,focus});
  const wide=id==='a350';
  switch(t.phase){
    case 'unloading': case 'empty': case 'load': case 'loading': case 'loaded':
      return shot(point(hold[0]-11.5,wide?12:10.7,5.05),point(hold[0],wide?5.5:4.6,hold[2]*.63));
    case 'refuel': {
      const vehicle=actors?.tanker;
      const d=fuel[0]+(wide?6.7:4.9);
      const eye=point(fuel[0]-(wide?6:5),fuel[1]+(wide?11.5:10.2),4.76);
      const focus=point(d,fuel[1],2.2);
      if(vehicle) {
        const travel=1-t.tanker;
        focus.x+=travel*(vehicle.x-focus.x)*.84;
        focus.z+=travel*(vehicle.z-focus.z)*.84;
      }
      return shot(eye,focus);
    }
    case 'hook': case 'push': case 'unhook': {
      const v=actors?.tug;
      return shot(point(9.7,10.8,3.6),v ? {...v,y:1.45} : point(4,0,1.45));
    }
    case 'towing': case 'start': case 'starting': case 'route':
      return shot(point(17,18,11),point(-1.5,1,1.89));
    case 'docking': case 'disconnect': case 'unload':
      return shot(point(-8.55,door[1]-10.5,4.33),point(door[0],door[1]-3.5,door[2]*.61));
    default:
      return shot(point(16,19,7.65),point(.7,1.2,3.21));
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
    const {eye,focus}=serviceShot(t,id,actors);
    const p=t.guide.p,ground=world.getGroundHeight(p.x,p.z);
    camera.position.set(eye.x,Math.max(ground+eye.y,world.getGroundHeight(eye.x,eye.z)+1.5),eye.z);
    camera.up.set(0,1,0);
    camera.lookAt(focus.x,ground+focus.y,focus.z);
    camera.updateMatrixWorld();
    return true;
  }
  return {toggle,end,film};
}
