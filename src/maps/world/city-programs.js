// The first near tile can arrive long after the first distant skyline.
// A rooftop uses the same material with a second, instanced vertex shader.
// Link both from the selected atlas layout without drawing or uploading it.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Mesh } from 'three';
import { cityProfile } from './city-profile.js';

export function cityPrograms(ctx,holder,atlas,night) {
  const renderer=ctx.renderer;
  if(!renderer?.isWebGLRenderer||!ctx.precompile||ctx.closed||
     renderer.getContext?.()?.isContextLost?.())return;
  const group=new Group(), geometry=new BufferGeometry();
  group.name='world-city-programs';
  group.visible=false;
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(9),3));
  geometry.setAttribute('normal',new BufferAttribute(new Float32Array(9),3));
  const facade=new Mesh(geometry,atlas.material),far=new Mesh(geometry,atlas.materialFar);
  group.add(facade,far);
  // Match the compact vector window and the worker's roof budget.
  const full=renderer.capabilities.maxTextureSize>=8192&&!globalThis.matchMedia?.('(pointer:coarse)').matches;
  let roof,closed=false;
  function wantsRoof() {
    const profile=cityProfile(ctx.quality);
    return full&&profile!=='low'&&profile!=='software';
  }
  function addRoof() {
    roof=new InstancedMesh(geometry,atlas.material,0);
    group.add(roof);
  }
  function link() {
    for(const obj of group.children) {
      obj.castShadow=obj!==far&&!night&&!!ctx.quality?.cityShadows;
      obj.receiveShadow=true;
    }
    // Before takeoff let the ordinary scene pass include these in its
    // final light setup. Streamed arrivals have no such loading screen.
    if(!ctx.playable&&holder)holder.add(group);
    else {
      try {Promise.resolve(ctx.precompile(group,false)).catch(()=>{});}
      catch {} // A missed link is retried by the first draw.
    }
  }
  if(wantsRoof())addRoof();
  link();
  return {
    update(){
      if(closed||roof||!full||ctx.closed||!wantsRoof())return;
      if(renderer.getContext?.()?.isContextLost?.())return;
      addRoof();link();
    },
    dispose() {
      if(closed)return;
      closed=true;
      group.removeFromParent();
      group.clear();
      roof?.dispose();
      geometry.dispose();
    },
  };
}
