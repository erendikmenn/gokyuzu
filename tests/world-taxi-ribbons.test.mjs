// Check the taxi batch geometry supplied to game-airfield independently
// from routing, including the edge plane at shared z14 tile boundaries.
import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { taxiRibbons, taxiFillets, cutTaxiEdge } from '../src/maps/world/taxi-ribbons.js';
import { taxiJoins } from '../src/maps/world/taxi-joins.js';

const v=(x,y)=>new Vector2(x,y);
function collect(path,sectors=[]) {
  const original=path.map(p=>p.toArray());
  const ribbons=[];
  taxiRibbons(path,({points,extraHalfWidths:extra})=>{
    assert.ok(points.length>=2);
    if (extra) {
      assert.equal(extra.length,points.length);
      assert.equal(extra[0],0);
      assert.equal(extra.at(-1),0);
      assert.ok(extra.every(n=>n>=0 && n<=2.6));
    }
    ribbons.push({points,extraHalfWidths:extra});
  },(p,start,bend,divisions)=>sectors.push({p,start,bend,divisions}));
  assert.deepEqual(path.map(p=>p.toArray()),original,'do not move a route used by the driver');
  assert.equal(ribbons[0].points[0],path[0]);
  assert.equal(ribbons.at(-1).points.at(-1),path.at(-1));
  return ribbons;
}

function check(name,run) {
  try {
    run();
    console.log('PASS',name);
  } catch (e) {
    process.exitCode=1;
    console.error('FAIL',name,e);
  }
}

check('unmodified straight',()=>{
  const straight=[v(0,0),v(34,0),v(72,.04)];
  const [{points:unchanged,extraHalfWidths:extra}]=collect(straight);
  assert.equal(unchanged,straight);
  assert.equal(extra,undefined);
});

check('return bends on either side',()=>{
  const hairpin=[v(0,0),v(45,0),v(0,2),v(-34,5)];
  const turns=[];
  const turn=collect(hairpin,turns);
  assert.equal(turn.length,2);
  assert.equal(turn[0].points.at(-1),hairpin[1]);
  assert.equal(turn[1].points[0],hairpin[1]);

  assert.equal(turns.length,1);
  for (const side of [-1,1]) {
    // A four-metre step beyond this turn used to fall through the bare
    // gap between perpendicular strip ends even though the axes coincided.
    const corner=v(80,40),caps=[];
    collect([v(40,40),corner,v(60,40+side*35)],caps);
    assert.equal(caps.length,1);
    const [{p,start,bend,divisions}]=caps;
    assert.equal(p,corner);
    assert.ok(divisions>=6 && divisions<=12);
    assert.equal(Math.sign(bend),side);
    const target=v(84,40);
    let covered=false;
    const ray=i=>v(13*Math.cos(start+bend*i/divisions),13*Math.sin(start+bend*i/divisions));
    for (let i=0; i<divisions; i++) {
      const a=ray(i), b=ray(i+1), r=target.clone().sub(p);
      const u=r.cross(b)/a.cross(b), w=a.cross(r)/a.cross(b);
      if (Math.min(u,w)>=-1e-9 && u+w<=1) covered=true;
    }
    assert.ok(covered,'outer turn at (84,40) needs a paved sector');
    assert.ok(Math.abs(ray(0).x)<1e-7 && Math.abs(ray(divisions).dot(v(-20,side*35)))<1e-7);
  }
});

check('short tapers and long straights',()=>{
  const taxiway=[v(0,0),v(0,40),v(12,40),v(212,40),v(212,120)];
  const [{points:line,extraHalfWidths:widths}]=collect(taxiway);
  const at=p=>widths[line.indexOf(p)];
  assert.ok(at(taxiway[1])>2 && at(taxiway[2])>0 && at(taxiway[3])>2);
  assert.deepEqual(line.filter(p=>p.y===40 && p.x>12 && p.x<212).map(p=>[Math.round(p.x),at(p)]),
    [[34,0],[190,0]],'tapers return to the measured strip well before the next crossing');
  const [{points:opposite,extraHalfWidths:back}]=collect([...taxiway].reverse());
  assert.equal(opposite.length,line.length);
  for(let i=0;i<line.length;i++){
    assert.ok(line[i].distanceTo(opposite.at(-1-i))<1e-7);
    assert.ok(Math.abs(widths[i]-back.at(-1-i))<1e-5);
  }
});

check('measured junctions without bridging gaps',()=>{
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
});

check('tile cuts retain normal width',()=>{
  for (const u of [0, .30, .42, .59, .65, .66, .94, 1]) for (const sign of [-1,1]) {
    const edge=v(Math.sqrt(1-u*u),u*sign);
    const init=edge.clone(), delta=v(0,13);
    const lap=cutTaxiEdge(delta,edge,13,true);
    assert.ok(Math.abs(delta.y-13)<1e-8);
    assert.ok(delta.length()<=13/.66+1e-8);
    if (u>=.66) assert.ok(Math.abs(delta.cross(init))<1e-8);
    if (u<.42) assert.deepEqual(delta,v(0,13));
    if (u<.66) assert.ok(lap>0 && lap<.5);
    else assert.equal(lap,undefined);
    const legacy=v(0,13);
    assert.equal(cutTaxiEdge(legacy,init.clone(),13,false),undefined);
    if (u<.66) assert.deepEqual(legacy,v(0,13));
  }
});

check('mapped corners add tangent pavement without joining bare gaps',()=>{
  const a=[v(-45,0),v(45,0)],b=[v(0,-40),v(0,40)];
  function fillets(paths) {
    const arcs=[];
    taxiFillets(paths,(cx,cy,dx,dy,start,bend)=>{
      const at=t=>v(cx+17*dx+4*Math.cos(start+bend*t),cy+17*dy+4*Math.sin(start+bend*t));
      arcs.push([at(0),at(.5),at(1)]);
    });
    return arcs;
  }
  const corners=fillets([a,b]);
  assert.equal(corners.length,4);
  const quadrants=new Set();
  for(const [start,mid,end] of corners) {
    for(const p of [start,end]){
      assert.ok(Math.abs(Math.min(Math.abs(p.x),Math.abs(p.y))-13)<1e-6);
      assert.ok(Math.abs(Math.max(Math.abs(p.x),Math.abs(p.y))-17)<1e-6);
    }
    assert.ok(Math.abs(mid.x)>14 && Math.abs(mid.x)<14.2 && Math.abs(Math.abs(mid.x)-Math.abs(mid.y))<1e-6);
    quadrants.add(Math.sign(mid.x)+','+Math.sign(mid.y));
  }
  assert.equal(quadrants.size,4);
  assert.equal(fillets([a,[v(0,.2),b[1]]]).length,2,'quantised T');
  assert.equal(fillets([a,[v(0,1),b[1]]]).length,0,'disconnected tip');
  assert.equal(fillets([a,[v(0,0),v(0,15)]]).length,0,'no arc past a short end');
  assert.equal(fillets([a,[v(-45,8),v(45,8)]]).length,0,'parallel');
  assert.equal(fillets([a,[v(0,0),v(0,0)]]).length,0,'collapsed tip');
  assert.equal(fillets([[v(0,8),v(0,50)],[v(4,0),v(50,0)]]).length,0);
});

check('short, curved Y has no notch on either approach',()=>{
  const left=[v(9,15),v(4,10),v(2,7),v(0,0)];
  const right=left.map(p=>v(-p.x,p.y));
  function endWidths(paths){
    const {tightFork}=taxiJoins(paths,[],true);
    return paths.map(path=>{
      const widths=[];
      taxiRibbons(path,({extraHalfWidths})=>widths.push(...extraHalfWidths),()=>assert.fail(),tightFork);
      return widths;
    });
  }
  for(const w of endWidths([left,right])) {
    assert.ok(w.at(-1)>0 && w.at(-1)===w.at(-2));
    assert.equal(w[0],0);
  }
  const [alone]=endWidths([left]);
  assert.equal(alone.at(-1),0);
  assert.deepEqual(endWidths([left.slice().reverse(),right])[0].slice().reverse(),endWidths([left,right])[0]);
});
