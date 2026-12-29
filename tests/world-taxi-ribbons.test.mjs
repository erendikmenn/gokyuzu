import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { taxiRibbons } from '../src/maps/world/taxi-ribbons.js';
import { taxiJoins } from '../src/maps/world/taxi-joins.js';

const v=(x,y)=>new Vector2(x,y);
function collect(path) {
  const original=path.map(p=>p.toArray());
  const ribbons=[];
  taxiRibbons(path,(points,extra)=>{
    assert.ok(points.length>=2);
    if (extra) {
      assert.equal(extra.length,points.length);
      assert.equal(extra[0],0);
      assert.equal(extra.at(-1),0);
      assert.ok(extra.every(n=>n>=0 && n<=2.6));
    }
    ribbons.push([points,extra]);
  });
  assert.deepEqual(path.map(p=>p.toArray()),original,'do not move a route used by the driver');
  assert.equal(ribbons[0][0][0],path[0]);
  assert.equal(ribbons.at(-1)[0].at(-1),path.at(-1));
  return ribbons;
}

const straight=[v(0,0),v(34,0),v(72,.04)];
const [[unchanged,extra]]=collect(straight);
assert.equal(unchanged,straight);
assert.equal(extra,undefined);

const hairpin=[v(0,0),v(45,0),v(0,2),v(-34,5)];
const turn=collect(hairpin);
assert.equal(turn.length,2);
assert.equal(turn[0][0].at(-1),hairpin[1]);
assert.equal(turn[1][0][0],hairpin[1]);

const taxiway=[v(0,0),v(0,40),v(12,40),v(212,40),v(212,120)];
const [[line,widths]]=collect(taxiway);
const at=p=>widths[line.indexOf(p)];
assert.ok(at(taxiway[1])>2 && at(taxiway[2])>0 && at(taxiway[3])>2);
assert.deepEqual(line.filter(p=>p.y===40 && p.x>12 && p.x<212).map(p=>[Math.round(p.x),at(p)]),
  [[34,0],[190,0]],'tapers return to the measured strip well before the next crossing');
const [[opposite,back]]=collect([...taxiway].reverse());
assert.equal(opposite.length,line.length);
for(let i=0;i<line.length;i++){
  assert.ok(line[i].distanceTo(opposite.at(-1-i))<1e-7);
  assert.ok(Math.abs(widths[i]-back.at(-1-i))<1e-5);
}

// Only a surveyed T at an existing vertex can overlap the through lane.
// Near misses, forks and original regional geometry must keep their ends.
const a=v(-40,0),b=v(0,0),c=v(40,0),d=v(0,40);
for (const measured of [false,true]) for (const delta of [0,.01]) {
  const tip=v(delta,0), side=v(-13,0);
  const cut=taxiJoins([[a,b,c],[tip,d]],[],measured);
  const lap=cut(tip,side,13,true);
  if (measured && !delta) assert.ok(lap>0 && lap<.5);
  else assert.equal(lap,undefined);
  assert.deepEqual(side,v(-13,0));
}
for (const measured of [false,true]) {
  const cut=taxiJoins([[a,b],[b,d]],[],measured);
  const east=v(0,13),north=v(-13,0);
  cut(b,east,13,false);cut(b,north,13,true);
  assert.ok(Math.abs(east.y-13)<1e-9 && Math.abs(north.x+13)<1e-9);
  if (measured) assert.ok(east.distanceTo(north)<1e-7);
  else assert.ok(east.x===0 && north.y===0);
}
console.log('PASS surveyed taxi turns, clipped ends, local tapers and T junctions');
