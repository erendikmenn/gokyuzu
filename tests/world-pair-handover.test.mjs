// Match the controller handback to a measured stop without moving the jet.
import assert from 'node:assert/strict';
import { checkTaxiHandover } from '../tools/qa/taxi-handover.mjs';

// Rounded checkpoints from a live EGLL 417 departure. Brake, permission,
// runway, same-leg progress and zero movement are distinct conditions.
const trace = {
  moving:{phase:'taxiOut',parking:false,runway:'27L',speedKt:10.33,remaining:813.36},
  manual:{parking:false,speedKt:10.58}, denied:{parking:false,speedKt:10.61},
  stopped:{parking:false,speedKt:0,x:1156.25,z:1041.59,heading:23.27},
  rejoin:{phase:'route',parking:true,speedKt:0,x:1156.25,z:1041.59,heading:23.27,runway:'27L',remaining:800.29},
  resumed:{phase:'taxiOut',parking:false,runway:'27L',remaining:794.39}
};
assert.deepEqual(checkTaxiHandover(trace),{shiftM:0,turnDeg:0,runway:'27L',beforeM:813.36,afterM:800.29,resumedM:794.39});
assert.ok(checkTaxiHandover({...trace,stopped:{...trace.stopped,heading:359.8},
  rejoin:{...trace.rejoin,heading:.2}}).turnDeg < .5);
for (const [point,mutation] of [
  ['manual',{parking:true}], ['denied',{phase:'route'}], ['stopped',{speedKt:1}],
  ['rejoin',{x:1157}], ['rejoin',{heading:203.27}], ['rejoin',{atc:{cleared:true}}],
  ['rejoin',{runway:'09R'}], ['rejoin',{remaining:400}],
  ['resumed',{remaining:801}], ['resumed',{parking:true}]
]) assert.throws(() => checkTaxiHandover({...trace,[point]:{...trace[point],...mutation}}),assert.AssertionError);
console.log('PASS taxi handback requires a stop, current leg, same position and fresh clearance');
