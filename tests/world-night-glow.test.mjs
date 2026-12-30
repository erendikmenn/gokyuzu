import assert from 'node:assert/strict';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { cityGlow, glowCentres, nightSkyUniforms, regionalGlow } from '../src/world-sf/night_sky.js';

const camera=new PerspectiveCamera(),matrix=new Matrix4().makeRotationY(2.47).setPosition(7200000,0,-5800000);
const uniforms=nightSkyUniforms('world',new Vector3(),new Vector3());
function close(a,b){assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);}
for (const [id,city,x,z] of [['sf',0,-1500,-14500],['tr',1,1300,1500],['tr',0,332000,112000],['ist',0,2700,2800]]) {
  const site=city?'ist':id;
  const sky=nightSkyUniforms(site,new Vector3(),new Vector3()),native=sky.uGlowC.value;
  glowCentres(site,x,z,native);
  const air=cityGlow(site,x,z,native);
  camera.position.set(x,700,z);
  for(const blend of [0,.3,1]) {
    regionalGlow(uniforms,{id,city,camera,matrix,blend});
    for(let i=0;i<native.length;i++){
      const point=new Vector3(native[i].x,0,native[i].y).applyMatrix4(matrix);
      const light=uniforms.uGlowC.value[i];
      close(light.x,point.x);close(light.y,point.z);close(light.z,blend*native[i].z);
    }
    close(uniforms.uGlowIso.value,.8+blend*(sky.uGlowIso.value-.8));
    if (blend===1)close(uniforms.uGlowAir.value,air);
    if (blend===0)close(uniforms.uGlowAir.value,.8);
  }
}
regionalGlow(uniforms,{id:null});
assert.ok(uniforms.uGlowC.value.every(c=>c.lengthSq()===0));
close(uniforms.uGlowAir.value,.8);
console.log('PASS regional night haze and light centres across a rotated long-haul chart and after departure');
