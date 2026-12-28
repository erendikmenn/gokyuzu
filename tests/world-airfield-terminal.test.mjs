import assert from 'node:assert/strict';
import { Group, ShaderLib, SRGBColorSpace } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { sample } from './world-airfield-fixtures.mjs';

for (const id of ['SBGR','EGLL','LFPG','KJFK']) {
  const record=sample(id), utm=freeGrid(record);
  const {airport,field}=airportRecord(record,utm);
  for (const night of [0,1]) {
    const object=new Group(), site=gameAirfield(object,field,[airport],utm,night);
    const hall=object.getObjectByName('terminals');
    const {map}=hall.material;
    assert.ok(map?.isDataTexture,'resident daylight and window emission in a single tile');
    const {width,height,data}=map.image;
    assert.ok(data.byteLength<=256*256*4 && map.generateMipmaps);
    assert.equal(map.colorSpace,SRGBColorSpace);
    let lit=0, dark=0;
    for (let i=0;i<width*height;i++) {
      const v=Math.floor(i/width)/height, alpha=data[i*4+3];
      if (v<.38 || v>.91) assert.equal(alpha,0,'no light through the apron cladding or fascia');
      if (alpha>30) lit++;
      if (v>.42 && v<.88 && !alpha) dark++;
    }
    assert.ok(lit>width*height*.1 && dark>width*height*.04);
    const shader={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
    hall.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.airportNight.value,night);
    assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance +='));
    const {position,normal,detail,uv}=hall.geometry.attributes;
    assert.equal(uv.count,position.count);
    let walls=0, roofs=0;
    for (let i=0;i<position.count;i++) {
      assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)));
      if (Math.abs(normal.getY(i))>.99) {
        assert.ok(normal.getY(i)>0);
        roofs++;
      } else if (detail.getZ(i)===3) {
        assert.ok(uv.getY(i)>=0 && uv.getY(i)<=1);
        walls++;
      }
    }
    assert.ok(roofs>70 && walls>150);
    site.dispose();
  }
  console.log('PASS',id,'oriented roofs, day cladding, bounded emission mask and indexed terminal mesh');
}
