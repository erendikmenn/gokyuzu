import assert from 'node:assert/strict';
import { unclaimed } from '../src/maps/world/bridge-sites.js';
import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, measure } from './world-landmark-measure.mjs';
import { checkStanding } from './world-landmark-standing.mjs';

// The terrain of the game cuts both peaks off. The two models bring their
// own rock: 704 m at the feet of the statue, 392 m on the Sugarloaf. The
// forest of the Corcovado stays dark at night, only its statue is lit.
checkLandmarks({
  'cristo-redentor':[38,.1,-186.5,0,undefined,.08],
  'pao-de-acucar':[6,.2,-126],
  maracana:[32,.8,-2.5,9],
  'catedral-rio':[75,2.1,0,6],
  'museu-do-amanha':[19.5,.3,-1,8],
  candelaria:[63,.3,0,8],
  'copacabana-palace':[44,.3,0,9],
  'theatro-municipal-rio':[38,.3,3,9],
  'mac-niteroi':[16,.1,-5,14],
  'ponte-estaiada':[138,2.1,0,9,1500],
  'theatro-municipal-sao-paulo':[32.7,.5,1,8],
});
// A tram of the bonde stands on the arches close by.
checkLandmarks({'arcos-da-lapa':[21.3,2.4,0,8]});

// The bell tower stands apart from the church, low wings around the stadium
// and the pool of the hotel lie where the survey has them. So do the station
// of the cable car and the round roof on the Sugarloaf.
checkRoofs('catedral-rio',[[-80.6,46,74]]);
checkRoofs('copacabana-palace',[[48,15,6.35],[68,10,9.2],[17,58,17.2],[-30,52,17.2]]);
checkRoofs('pao-de-acucar',[[20,14,4.3],[0,28,6]]);
checkRoofs('maracana',[[95,-130,8],[-95,130,8],[45,158,8]]);
checkStanding('cristo-redentor','pao-de-acucar','maracana','arcos-da-lapa','catedral-rio','museu-do-amanha','candelaria','copacabana-palace','theatro-municipal-rio','mac-niteroi','ponte-estaiada','theatro-municipal-sao-paulo');

for(const detail of [false,true]) {
  const christ=measure('cristo-redentor',detail);
  close(christ.max.y-186.5,38,.1,'statue on its pedestal');
  const arms=[];christ.count(p=>{if(Math.abs(p.y-186.5-32)<4)arms.push(p.x);return false;});
  close(Math.max(...arms)-Math.min(...arms),28,1,'arms from hand to hand');
  // No tree on the terraces. All of the statue is in the light.
  for(let a=0;a<6.28;a+=.1)for(const r of [14,20,26]) {
    const x=r*Math.sin(a),z=6+r*Math.cos(a);
    if(Math.abs(z)>3)assert.ok(christ.roof(x,z)-186.5<3.5,'free around the statue at '+x+','+z);
  }
  christ.dispose();
  const night=landmarkGeometry({...landmarkSites.find(s=>s.id==='cristo-redentor'),sinkM:0},1,detail),{position,color}=night.attributes;
  for(let i=0;i<position.count;i++)if(position.getY(i)>8.5)assert.ok(color.getX(i)>.1,'statue lit at '+position.getY(i));
  night.dispose();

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
  // It leans with the bowl, against the axis of the site: one corner of the
  // surveyed pitch on the grass, its mirror image already on the stands.
  close(stadium.roof(-41.5,45.4)-2.5,1.28,.05,'corner of the pitch');
  assert.ok(stadium.roof(41.5,45.4)-2.5>1.6,'stand beside the pitch');
  close(stadium.roof(106,-106)-2.5,20.9,.3,'rim of the bowl');
  stadium.dispose();

  // The glass of the hall reaches the roof at both ends.
  const hall=measure('museu-do-amanha',detail);
  for(const e of [-1,1])for(const [u,y] of [[0,16.4],[5,13.9],[-5,13.9],[9.6,11.4],[-9.6,11.4]])close(hall.hit([3-84*e*.048+u,y+1,86*e],[0,0,-e]).z,84*e,.1,'glass of the hall at '+u);
  hall.dispose();

  // The map's two roads pass between the legs, over the lower tie.
  const bridge=measure('ponte-estaiada',detail),through=y=>!!bridge.hit([0,y,-60],[0,0,1]);
  assert.ok(through(4.5)&&through(93),'tie and crossing of the legs');
  for(const y of [6.5,9,12,16,20,30])assert.ok(!through(y),'free for the roads at '+y);
  bridge.dispose();

  // The dome of the theatre is closed towards the stage house.
  const theatre=measure('theatro-municipal-rio',detail);
  close(theatre.hit([-7,28-3,10.9],[0,0,-1]).z,10,.1,'gable of the dome');
  assert.ok(theatre.face([-7,28-3,10.9],[0,0,-1])<0,'gable faces the stage');
  theatre.dispose();

  // A wide saucer on a narrow foot, and the ramp reaches its door.
  const mac=measure('mac-niteroi',detail);
  assert.equal(mac.hit([-60,2.5+5,20],[1,0,0]),undefined,'free below the saucer');
  assert.ok(mac.hit([-60,15+5,0],[1,0,0]).x<-24,'rim of the saucer');
  close(mac.hit([-60,3+5,0],[1,0,0]).x,-4.6,.3,'foot of the saucer');
  close(mac.hit([8.7,6+5,-16.1],[0,1,0]).y-5,8.6,.3,'ramp at the door');
  mac.dispose();
}
// The models bring their own tram line and ramp, the map's bridges there go.
for(const [lat,lon,bearing,mine,other] of [[-22.913027,-43.179955,15,[[1,-142],[0,139]],[[40,-142],[40,139]]],[-22.907934,-43.125868,0,[[-7,-63],[3,-62],[10,-56],[2,-44],[5,-26]],[[60,-80],[60,80]]]]) {
  const x0=(180+lon)*16384/360,y0=8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI),job={x:Math.floor(x0),y:Math.floor(y0)};
  const span=40030228.88/16384*Math.cos(lat*Math.PI/180),a=bearing*Math.PI/180;
  const way=list=>({kind:'path',level:1,width:3,length:200,start:{},end:{},points:list.map(([u,v])=>({x:(x0-job.x-.5)*span+u*Math.cos(a)-v*Math.sin(a),z:(y0-job.y-.5)*span+u*Math.sin(a)+v*Math.cos(a)}))});
  assert.equal(unclaimed([way(mine)],job,span).length,0,'bridge of the model');
  assert.equal(unclaimed([way(other)],job,span).length,1,'another bridge');
}
console.log('PASS Rio and São Paulo: statue, rock, stadium, arches, museums, theatres and bridge');
