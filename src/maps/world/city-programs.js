// The first near tile can arrive long after the first distant skyline.
// A rooftop uses the same material with a second, instanced vertex shader.
// Link both from the selected atlas layout without drawing or uploading it.
// `shown`: the preview, where its layout is another one. Near blocks and
// rooftops can come into view before the atlas has replaced it.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Mesh } from 'three';
import { cityProfile } from './city-profile.js';

export function cityPrograms(ctx,holder,atlas,night,shown) {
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
  const near=[atlas.material];
  const distant=[far];
  if(shown) {
    near.push(shown.material);
    distant.push(new Mesh(geometry,shown.materialFar));
    group.add(new Mesh(geometry,shown.material),distant[1]);
  }
  // Match the compact vector window and the worker's roof budget.
  const full=renderer.capabilities.maxTextureSize>=8192&&!globalThis.matchMedia?.('(pointer:coarse)').matches;
  let roofs,closed=false,unsure=false;
  function wantsRoof() {
    const profile=cityProfile(ctx.quality);
    return full&&profile!=='low'&&profile!=='software';
  }
  function addRoof() {
    roofs=near.map(material=>new InstancedMesh(geometry,material,0));
    group.add(...roofs);
  }
  function link() {
    for(const obj of group.children) {
      obj.castShadow=!distant.includes(obj)&&!night&&!!ctx.quality?.cityShadows;
      obj.receiveShadow=true;
    }
    // Before takeoff let the ordinary scene pass include these in its
    // final light setup. Streamed arrivals have no such loading screen.
    if(!ctx.playable&&holder) {
      holder.add(group);
      // That pass runs once the world is ready (`linking`) and may be over:
      // the walls would then link in their first draw and the rooftops in
      // flight. What it did link is not linked again.
      unsure=!ctx.linking;
      if(unsure)return;
    }
    try {Promise.resolve(ctx.precompile(group,false)).catch(()=>{});}
    catch {} // A missed link is retried by the first draw.
  }
  if(wantsRoof())addRoof();
  link();
  return {
    update(){
      if(closed||ctx.closed)return;
      const missing=!roofs&&wantsRoof();
      // A start without that pass (a hidden tab) is caught up with here.
      if(!missing&&!(unsure&&ctx.playable&&!ctx.linking))return;
      if(renderer.getContext?.()?.isContextLost?.())return;
      if(missing)addRoof();
      unsure=false;
      link();
    },
    dispose() {
      if(closed)return;
      closed=true;
      group.removeFromParent();
      group.clear();
      for(const roof of roofs||[])roof.dispose();
      geometry.dispose();
    },
  };
}
