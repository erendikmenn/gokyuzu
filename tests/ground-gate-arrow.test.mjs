// The arrow over a stand is for an airliner on its way in: after a landing or
// a call for a stand, and never for one that starts on the runway or leaves.
import assert from 'node:assert/strict';
import { groundGame, land } from './ground-game.mjs';

const atRunway=({ends})=>({x:ends[0].x+ends[0].dx*60,z:ends[0].z+ends[0].dz*60,heading:ends[0].course});
{
  const g=groundGame('LTFM',{spawn:atRunway}),{gate,step}=g;
  const arrow=()=>!!gate.inbound;
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!arrow(),'lined up for departure');
  assert.ok(g.request());
  assert.ok(arrow(),'called for the stand');
  g.ops.reset();
  assert.ok(!arrow());
  await land(g,'36');
  assert.ok(arrow(),'landed');
  g.press('cancel');
  for(let i=0;i<30;i++)step(.05);
  assert.ok(arrow(),'still taxiing in without the service');
  g.ops.reset();
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!arrow(),'a new flight');
  g.dispose();
}
console.log('PASS the stand arrow shows on the way in only');
