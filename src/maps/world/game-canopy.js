import { createCityTrees } from '../../world-sf/city_trees.js';
import { surfaceFrame } from './surface-frame.js';
import { shapeCrown, seatCrown, canopyShadows, leafDetail, tintFar } from './tree-crowns.js';
import { createLeafEdges } from './tree-edges.js';
import { species } from './city-canopy.js';

// Feed the same SF tree loader, two model LODs, projected 250 m bins,
// terrain resnap, material preparation and instancing code as the native
// map. The only replacement is the source of its TRE1 position records.
export function gameCanopy(group,utm,getHeight,excluded,stats,ctx) {
  const pages=new Map();
  let layer=null,edges=null,closed=false,loading=false,retryAt=0,quality,parts=0;
  const stream={
    version:0,excluded,tintFar,
    nearby(x,z,radius) {
      const selected=new Map();
      for(const [slot,t] of pages) {
        if(Math.hypot(x-t.x,z-t.z)<radius+t.radius)selected.set(slot,t);
      }
      return selected;
    },
  };
  function project({lon,lat,buffer}) {
    const [x,n]=utm.fwd(lon,lat),[a,b,k,d]=surfaceFrame(utm,lon,lat);
    const half=20015114.44*Math.cos(lat*Math.PI/180)/16384;
    const radius=half*Math.max(Math.hypot(a+k,b+d),Math.hypot(a-k,b-d));
    return {buffer,lon,lat,x,z:-n,a,b,k,d,radius};
  }
  function install(t,records) {
    const removed=pages.delete(t.slot);
    if(records) {
      const lon=(t.x+.5)*360/16384-180;
      const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/16384)))*180/Math.PI;
      pages.set(t.slot,project({lon,lat,buffer:records.buffer}));
    }
    if(removed||records)stream.version++;
  }
  async function load() {
    const assets='assets/sf/',base=assets+'city/';
    loading=true;stats.treePack='loading';
    try {
      const packs=await ctx.loader.loadJSON(assets+'packs.json');
      if(closed)return;
      if(packs.city?.trees?.species?.join(',')!==species.join(','))throw Error('Unexpected SF tree species');
      const treeOptions={frameBudgetMs:.85,maxNearPerSpecies:420,maxPerSpecies:18000,r0:340,r1:2350,tileRadius:2650};
      const trees=await createCityTrees({...ctx,assets,base,packs,treeOptions,treeTiles:stream,
        indexUrl:base+'trees/trees.json',getH:getHeight,treeClear:null});
      if(closed){trees.disposeStream();return;}
      quality=ctx.quality;
      for(const mesh of trees.object.children)shapeCrown(mesh);
      seatCrown(trees.object);
      canopyShadows(trees.object,quality);
      trees.object.name='world-vegetation';
      // The distant canopy can arrive after the loading scene. Link its
      // actual materials off-scene, just like the near-tree pack.
      try { await ctx.precompile?.(trees.object); }
      catch(error) { trees.disposeStream(); throw error; }
      if(closed){trees.disposeStream();return;}
      layer=trees;
      group.add(layer.object);
      stats.treePack='sf';
    } catch {
      if(!closed){retryAt=performance.now()+30000;stats.treePack='offline';}
    } finally {loading=false;}
  }
  function update(agl,dt) {
    const visible=group.visible&&agl<2600&&pages.size>0;
    if(!layer) {
      if(visible&&!loading&&!closed&&ctx.camera&&ctx.loader?.loadJSON&&ctx.renderer&&performance.now()>=retryAt)load();
      return;
    }
    layer.object.visible=visible;
    if(!visible){stats.cityTrees=0;stats.treeEdges=0;return;}
    if(quality!==ctx.quality){
      quality=ctx.quality;
      layer.setQuality(quality);
      canopyShadows(layer.object,quality);
    }
    if(parts!==layer.object.children.length){
      leafDetail(layer.object);
      if(!edges&&!(ctx.nightK>.5))edges=createLeafEdges(layer.object);
      parts=layer.object.children.length;
    }
    layer.update(dt,ctx.camera);
    stats.treeEdges=edges?.(ctx.camera,quality)||0;
    const detail=layer.stats;
    stats.cityTrees=detail.instances;stats.treeInstanceMB=detail.instMB;
  }
  function reproject() {
    for(const [slot,page] of pages)pages.set(slot,project(page));
    stream.version++;
  }
  return {install,update,reproject,dispose(){closed=true;pages.clear();layer?.disposeStream();}};
}
