import assert from 'node:assert/strict';
import { Group } from 'three';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const grid=freeGrid({lat:tile.lat,lon:.010986328});
const plan=bridgeGeometry(vectors([[road,[[1400,2048],[2696,2048]]]]),tile);
for(const mode of ['hidden','closed','startup','node','miss']) {
  const holder=new Group(),stats={},quality={id:'low'};
  const links=[];
  holder.visible=false;
  const ctx={quality,playable:mode!=='startup',renderer:{isWebGLRenderer:mode!=='node'},
    precompile(obj,upload){
      links.push([obj,upload,obj.visible]);
      if(mode==='miss')throw Error('closing');
      return Promise.reject(new Error('link cancelled'));
    }};
  const bridges=gameBridges(holder,grid,()=>0,stats,{},ctx);
  const closed=mode==='closed';
  if(closed)bridges.dispose();
  bridges.install(tile,null);
  assert.equal(links.length,0);
  bridges.install(tile,plan);
  bridges.install(tile,plan);
  if(mode==='hidden'||mode==='miss'){
    assert.equal(links.length,1);
    const [[mesh,upload,visible]]=links;
    assert.equal(mesh,holder.children[0]);
    assert.equal(upload,false);
    assert.equal(visible,false);
    assert.equal(mesh.geometry.attributes.color.itemSize,4);
    assert.equal(mesh.material.customProgramCacheKey(),'world-bridge-street-v3');
  }else assert.equal(links.length,0);
  bridges.dispose();
  assert.equal(holder.children.length,0);
  assert.equal(stats.bridgeBufferBytes,0);
}
