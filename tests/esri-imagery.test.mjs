import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUtm } from '../src/maps/utm.js';
import { tilePosition, tileFrame, zoomAt, viewTiles } from '../src/world-sf/imagery-esri.js';
import { createTerrainMaterial } from '../src/world-sf/terrain-material.js';

const region=JSON.parse(readFileSync(new URL('../data/ist/region.json',import.meta.url)));
const projection=createUtm(region.crs);
const toGeo=(x,z)=>projection.inv(region.originUTM[0]+x,region.originUTM[1]-z);
assert.deepEqual(tilePosition({lat:0,lon:0},2),[2,2]);
assert.equal(zoomAt(450),16);
assert.equal(zoomAt(700,15),15);
assert.equal(zoomAt(700,16),16);
assert.equal(zoomAt(2800),14);
for (const [x,z] of [[0,0],[-21450,-25795],[25012,15239],[4073,-1581]]) {
  const f=tileFrame(x,z,16,toGeo);
  const [a,b]=tilePosition(toGeo(x+840,z+560),16);
  assert.ok(Math.abs(a-f.cx-840*f.xx-560*f.zx)*256<.25);
  assert.ok(Math.abs(b-f.cy-840*f.xy-560*f.zy)*256<.25);
  for(const heading of [0,1,2,3,4,5]) {
    const {wanted}=viewTiles(f,16,Math.cos(heading),Math.sin(heading));
    assert.ok(wanted.length>0 && wanted.length<=36);
    assert.equal(new Set(wanted.map(t=>t.index)).size,wanted.length);
    assert.ok(wanted.every(t=>t.key==='16/'+t.y+'/'+t.x && t.index>=0 && t.index<36));
  }
}
assert.equal(createTerrainMaterial({},{}).defines.GK_ORTHO,undefined);
assert.equal(createTerrainMaterial({uOrthoTiles:{}},{},{row:65}).defines.GK_ORTHO,1);
console.log('PASS Istanbul UTM footprint, Esri z/y/x layout, bounded slots and default shader');
