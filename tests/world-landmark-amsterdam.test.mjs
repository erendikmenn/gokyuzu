import assert from 'node:assert/strict';
import { checkLandmarks, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { measure } from './world-landmark-measure.mjs';

checkLandmarks({
  rijksmuseum:[55.4,1],'dam-palace':[57,.1],westerkerk:[87,.1],'amsterdam-centraal':[48.9,1],
});

checkRoofs('rijksmuseum',[[31.7,.5,27.4],[-31.7,.5,27.4],[0,-22,31.4],[55.8,-15,28.4],[31.7,-44.8,29.4]]);
checkRoofs('dam-palace',[[22,15,31.8],[-22,-15,31.8],[0,33.8,31.8],[13.1,18.5,24.2]]);
checkRoofs('westerkerk',[[0,0,34],[15,0,34],[-20,10,16.9],[-14,-18,5]]);
checkRoofs('amsterdam-centraal',[[48,0,24.8],[-48,0,24.8],[0,0,33],[-150,7,20.4],[124,8.6,12.6]]);
checkWalls('westerkerk',[[[0,21,60],[0,0,-1],'z',6.9],[[0,8,-60],[0,0,1],'z',-14.8]]);
checkWalls('amsterdam-centraal',[[[50,12.6,-60],[0,0,1],'z',-11.5],[[-50,12.6,-60],[0,0,1],'z',-11.5]]);
checkWalls('dam-palace',[[[70,14.4,20],[-1,0,0],'x',28],[[-70,14.4,20],[1,0,0],'x',-28]]);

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
