import assert from 'node:assert/strict';
import { inspectTransfer } from '../tools/qa/pair-service.mjs';

for (const loading of [true,false]) {
  const steps = (loading ? [1,15,30,45,58] : [15,30,45,58]).map((crossed,i) => {
    const name = crossed===1 ? 'First' : crossed===58 ? 'Last' : 100*crossed/60;
    const bags = loading ? crossed : 60-crossed;
    const fuel = 27550-i*3;
    return { label:(loading ? 'belt':'returnBelt')+name, parking:true, speedKt:0,
      phase:loading?'loading':'unloading', bags, planned:60, fuel, mass:152300 + 20*bags + fuel, progress:crossed/60 };
  });
  const check = change => inspectTransfer(steps.map((s,i)=>i===1 ? {...s,...change} : s), loading);
  assert.deepEqual(check({}), []);
  assert.match(check({ mass:steps[1].mass+20 }).join(), /dry weight/);
  assert.match(check({ bags:steps[0].bags }).join(), /transfer direction/);
  assert.match(check({ bags:steps[1].bags+4 }).join(), /case count/);
  assert.match(check({ parking:false }).join(), /moving/);
  assert.match(check({ speedKt:.4 }).join(), /moving/);
  assert.match(check({ phase:'empty' }).join(), /missing/);
  assert.match(inspectTransfer(steps.slice(1),loading).join(), /missing/);
}
console.log('PASS both baggage directions, progress, parking and dry mass independent of fuel');
