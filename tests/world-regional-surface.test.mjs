import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { fitRegion, regionalSurface } from '../src/maps/world/regional-surface.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { assetsAt } from '../src/maps/tr-grid.js';
import { NIGHT_GROUND_FRAG } from '../src/world-sf/night_ground.js';
const grid=regionalGrid({crs:'EPSG:32635',originUTM:[665970.929,4543471.274]});
let worst=0,cases=0;
for(const [lat,lon] of [[36.55,29.12],[41.02,28.97],[37.53,27.58],[38.20,31.92],
  [37.9,40.2],[39.73,43.05],[36.25,36.26],[42.2,35.2],[39.2,44.55]]){
  const pt=grid.position({lon,lat}),x=Math.round(pt.x/1000)*1000,z=Math.round(pt.z/1000)*1000;
  const f=fitRegion(grid,x,z);
  for(let t=0;t<120;t++)for(const r of [.05,.46,1.33,3.4,6.6,9.5]){
    const dx=r*Math.cos(t),dz=r*Math.sin(t);
    const test=grid.point(x+1000*dx,z+1000*dz);
    const calc=q=>q[0]*dx+q[1]*dz+q[2]*dx*dx+q[3]*dz*dz+q[4]*dx*dz;
    const err=111320*Math.hypot(180+test.lon-f.origin[0]-calc(f.east),90-test.lat-f.origin[1]-calc(f.south));
    assert.ok(err<.046,'metres '+err);cases++;
    worst=Math.max(worst,err);
  }
}
for(const night of [false,true]){
  const source={uNight:{value:+night},uGeoWhole:{value:new Vector2(209,53)},uWorldImages:{value:{}},uCoverMap:{value:{}}};
  const r=regionalSurface(grid,source);
  const shader={uniforms:{},fragmentShader:night?NIGHT_GROUND_FRAG:'float texels = length(fwidth(vSfUv * 512.0));'};
  r.patch(shader);
  const u=shader.uniforms;
  assert.equal(u.uWorldImages,source.uWorldImages);assert.equal(u.uCoverMap,source.uCoverMap);
  assert.match(shader.fragmentShader,night?/nl=mix\(nl,road/:/float onRoad/);
  assert.doesNotMatch(shader.fragmentShader,/img\.a\s*=/);
  if (night) {
    assert.match(shader.fragmentShader,/surveyBounce\(diffuseColor.rgb,road.b\*road.a\*w\)/);
    assert.match(shader.fragmentShader,/ambient\*sfLandA\*blend/);
    assert.ok(shader.fragmentShader.indexOf('nl *= nl;') < shader.fragmentShader.indexOf('nl=mix(nl,road'));
  } else assert.doesNotMatch(shader.fragmentShader,/surveyBounce/);
  r.update({x:0,z:0});assert.equal(u.uRegionalCross.value.z,0);
  assert.ok(assetsAt(0,0));
  r.update({x:22574,z:496921});assert.equal(u.uRegionalCross.value.z,1);
  const v=u.uRegionalOrigin.value.z;
  source.uGeoWhole.value.x++;
  assert.ok(Math.abs(u.uRegionalOrigin.value.z+1-v)<1e-8);
  r.update({x:0,z:0});assert.equal(u.uRegionalCross.value.z,0);
}
console.log('PASS',cases,'native ground fits, worst residual',worst.toFixed(4),'m, original İstanbul and coast retained');
