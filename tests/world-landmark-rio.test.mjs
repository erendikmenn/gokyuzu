import assert from 'node:assert/strict';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

// The terrain of the game cuts both peaks off. The two models bring their
// own rock: 704 m at the feet of the statue, 392 m on the Sugarloaf.
checkLandmarks({
  'cristo-redentor':[38,.1,-184.8],
  'pao-de-acucar':[6,.2,-126],
  maracana:[32,.8,-2.5,9],
  'catedral-rio':[75,2.1,0,6],
  'museu-do-amanha':[21,.6,-1,8],
  candelaria:[63,.3,0,8],
  'copacabana-palace':[44,.3,0,9],
  'theatro-municipal-rio':[38,.3,3,9],
  'mac-niteroi':[16,.1,-5,14],
  'ponte-estaiada':[138,2.1,0,9,1500],
  'theatro-municipal-sao-paulo':[32.7,.5,1,8],
});
// A tram of the bonde stands on the arches close by.
checkLandmarks({'arcos-da-lapa':[21.3,2.4,0,8]});

for(const detail of [false,true]) {
  const christ=measure('cristo-redentor',detail);
  close(christ.max.y+-184.8,38,.1,'statue on its pedestal');
  const arms=[];christ.count(p=>{if(Math.abs(p.y-184.8-32)<4)arms.push(p.x);return false;});
  close(Math.max(...arms)-Math.min(...arms),28,1,'arms from hand to hand');
  christ.dispose();

  // 42 arches in two rows: daylight between the piers.
  const arcos=measure('arcos-da-lapa',detail);
  let open=0;
  for(let z=-130;z<=130;z+=.5)if(!arcos.hit([-20,12.5,z],[1,0,0]))open++;
  assert.ok(open>130,'open arches '+open);
  arcos.dispose();

  // The pitch lies in the open, the stands under the roof.
  const stadium=measure('maracana',detail);
  assert.ok(stadium.roof(0,0)<5,'pitch '+stadium.roof(0,0));
  assert.ok(stadium.roof(100,0)>24,'roof over the stands');
  stadium.dispose();

  // The map's two roads pass between the legs, over the lower tie.
  const bridge=measure('ponte-estaiada',detail),through=y=>!!bridge.hit([0,y,-60],[0,0,1]);
  assert.ok(through(4.5)&&through(93),'tie and crossing of the legs');
  for(const y of [6.5,9,12,16,20,30])assert.ok(!through(y),'free for the roads at '+y);
  bridge.dispose();

  // The saucer is wider than its foot.
  const mac=measure('mac-niteroi',detail);
  assert.equal(mac.hit([-60,2.5+5,20],[1,0,0]),undefined,'free below the saucer');
  mac.dispose();
}
console.log('PASS Rio and São Paulo: statue, rock, stadium, arches, museums, theatres and bridge');
