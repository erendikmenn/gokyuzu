import assert from 'node:assert/strict';
import { checkLandmarks } from './world-landmark-central-europe.mjs';
import { measure } from './world-landmark-measure.mjs';

checkLandmarks({
  rijksmuseum:[55.4,1],'dam-palace':[57,.1],westerkerk:[87,.1],'amsterdam-centraal':[48.9,1],
});

for(const detail of [false,true]) {
  const rijks=measure('rijksmuseum',detail);
  assert.ok(rijks.roof(15.5,-52.1)>50&&rijks.roof(-15.5,-52.1)>50,'twin towers');
  rijks.dispose();

  const wester=measure('westerkerk',detail);
  assert.ok(wester.count(p=>p.y>80&&Math.hypot(p.x+30.5,p.z)>2)===0,'tower at the west end');
  wester.dispose();

  const centraal=measure('amsterdam-centraal',detail);
  assert.ok(centraal.roof(0,37)>20,'hall over the tracks');
  centraal.dispose();
}
console.log('PASS Amsterdam: towers and station halls');
