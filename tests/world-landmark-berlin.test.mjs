import assert from 'node:assert/strict';
import { checkLandmarks, checkQuadriga, checkRoofs, checkWalls } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  brandenburg:[26,1.5],reichstag:[51.6,2],'berlin-tv-tower':[368,.1],'berliner-dom':[98,.1],'victory-column':[67,.6],
});

checkRoofs('brandenburg',[[25,-14.6,13.6],[-25,-14.6,13.6],[25,0,12.6],[0,5,20.5]]);
checkRoofs('reichstag',[[0,50,23.9],[0,-50,23.9],[-40,0,27.4],[35,0,25.5]]);
checkRoofs('berliner-dom',[[9,-3,70.6],[33.2,27.5,59.6],[24.4,-3.6,38.4],[-24.4,-3.6,38.4],[8.7,35.5,24.2]]);
// Cupolas of the front towers and drums of the side domes.
checkWalls('berliner-dom',[[[70,46,27.5],[-1,0,0],'x',39.2],[[-70,46,27.5],[1,0,0],'x',-39.2],[[60,29,-3.6],[-1,0,0],'x',30.9]]);
checkRoofs('victory-column',[[7.5,0,18],[10.2,10.2,9.5]]);
// Into the city, over Pariser Platz.
checkQuadriga('brandenburg',[0,21.1,-.4],[0,-1],.9);

for(const detail of [false,true]) {
  const gate=measure('brandenburg',detail);
  // Five passages through the gate, the widest in the middle.
  for(const x of [0,6.45,-6.45,12,-12])assert.equal(gate.hit([x,5,60],[0,0,-1]),undefined,'passage '+x);
  assert.ok(gate.hit([3.69,5,60],[0,0,-1])?.z>4.5,'column');
  gate.dispose();

  const bundestag=measure('reichstag',detail);
  close(bundestag.roof(0,0),48.3,.4,'dome');
  assert.ok((bundestag.roof(0,30)??0)<27,'court beside the plenary hall');
  bundestag.dispose();

  const tv=measure('berlin-tv-tower',detail);
  close(tv.hit([200,212,0],[-1,0,0]).x,16,.8,'sphere of 32 m');
  close(tv.hit([200,150,0],[-1,0,0]).x,5.7,.6,'shaft');
  tv.dispose();
}
console.log('PASS Berlin: gate, dome, tower and passages');
