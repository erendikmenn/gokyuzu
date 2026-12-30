import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { distance, groundGame, models } from './ground-game.mjs';

for(const [id,make] of [['LTFM',models[0]],['LTFJ',models.at(-1)]]){
  if (!hasAirportMesh(id)) continue;
  const g=groundGame(id,{make});
  const {ops,f,gate,press,until,permit,step}=g;
  assert.ok(g.request());
  const t=ops.active;
  press('next');until('connect');press('skip');permit('push','next');
  until('towing',()=>t.moved>8);
  const {path}=t;
  const start=id==='LTFM'?path.parts[0].end:10;
  const obstacle=path.points.find(p=>p.s>start+15);
  assert.ok(obstacle && !f.parkingBrake);
  const paved=gate.paved;
  gate.paved=p=>paved(p) && distance(p,obstacle)>2;
  until('unhook');
  assert.ok(t.aborting && f.parkingBrake && !t.towSpeed);
  assert.ok(t.moved<obstacle.s-2 && t.moved>8 && distance(t.guide.p,obstacle)>2);
  const stopped={...f.position};
  assert.match(g.document.body.textContent,/Geri itme yolu kapandı/);
  until('start',()=>{
    assert.ok(f.engines.every(e=>e.out) && t.tug===0);
    return true;
  });
  assert.ok(distance(stopped,f.position)<.1 && f.parkingBrake);
  press('next');
  for(let i=0;i<160 && ops.active;i++)step(.1);
  assert.ok(!ops.active && !g.state.owner && f.parkingBrake && f.engines.every(e=>!e.out));
  assert.ok(distance(stopped,f.position)<.1);
  console.log('PASS',id,path.kind,'stopped before a new pavement gap at',t.moved.toFixed(1),'m, released safely');
  g.dispose();
}
