import assert from 'node:assert/strict';
import {SRGBColorSpace,NoColorSpace,RepeatWrapping,LinearMipmapLinearFilter} from 'three';
import {cityPreview} from '../src/maps/world/city-preview.js';
import {side} from '../src/maps/world/city-preview-data.js';
import {cells} from '../src/maps/world/city-styles.js';
import {spareLayers} from '../src/maps/world/city-regional.js';

const depth=cells.length+spareLayers.length;

for(const packed of [false,true])for(const nightWin of [true,false]) {
  const b=cityPreview({nightWin,winGain:1.02,litSpread:true,streetBounce:nightWin},packed);
  const {material,materialFar,textures,uniforms}=b;
  assert.equal(textures.length,3);
  assert.ok(side<=8);
  for(const [i,t] of textures.entries()) {
    assert.equal(t.image.width,side);
    assert.equal(t.image.height,side);
    assert.equal(t.image.depth,depth);
    assert.equal(t.colorSpace,i?NoColorSpace:SRGBColorSpace);
    assert.equal(t.image.data.length,side*side*depth*4);
    assert.equal(t.wrapS,RepeatWrapping);
    assert.equal(t.wrapT,RepeatWrapping);
    assert.equal(t.minFilter,LinearMipmapLinearFilter);
    assert.equal(t.generateMipmaps,true);
  }
  for(const m of [material,materialFar,b.materialFarBatch]) {
    assert.equal(m.userData.uniforms,uniforms);
    assert.equal(!!m.defines.CITY_PACKED,packed);
    assert.equal(!!m.defines.CITY_NIGHT_WIN,nightWin);
    assert.equal(!!m.defines.CITY_STREET_BOUNCE,nightWin);
  }
  const [albedo,mat,norm]=textures.map(t=>t.image.data);
  for(let i=0;i<mat.length;i+=4)assert.equal(mat[i+3],norm[i+2],'packed metalness');
  function mean(bytes,name,c) {
    const start=cells.find(l=>l.name===name).index*side*side;
    let n=0;
    for(let i=start;i<start+side*side;i++)n+=bytes[4*i+c];
    return n/(side*side);
  }
  assert.ok(mean(albedo,'glass_blue',2)>mean(albedo,'glass_blue',0)+20);
  assert.ok(mean(albedo,'roof_tile',0)>mean(albedo,'roof_tile',2)+65);
  assert.ok(mean(albedo,'roof_membrane',1)>mean(albedo,'roof_tar',1)+80);
  assert.ok(mean(mat,'glass_sky',2)>80,'office window mask survives');
  assert.ok(mean(mat,'roof_gravel',2)<8,'roof stays dark at night');
  assert.ok(mean(mat,'roof_tile',0)>240,'paint mask survives');
  // A country's own cells show their stand-in before its set arrives.
  const layer=(bytes,i)=>[...bytes.subarray(i*side*side*4,(i+1)*side*side*4)];
  for(const bytes of [albedo,mat,norm])for(const [slot,from] of spareLayers.entries())
    assert.deepEqual(layer(bytes,cells.length+slot),layer(bytes,from));
  for(const x of [...textures,material,materialFar,b.materialFarBatch])x.dispose();
}
console.log('PASS embedded 42-layer native city mip preserves colour, masks, night, tiling and compressed layouts');
