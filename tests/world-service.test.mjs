import assert from 'node:assert/strict';
import {serviceSave} from '../src/maps/world/service.js';
const memory = new Map();
const slot = () => serviceSave(()=>({ getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k) }));
const a=slot(), b=slot();
assert.equal(a.read(),null);
const snap={v:1,mode:'full',from:'LTFM',to:'KJFK',ticks:343.5};
assert.equal(a.save(snap),true);
assert.deepEqual(slot().read(),snap);
assert.equal(b.finish(),false);
assert.equal(b.save({...snap,ticks:12}),false);
assert.equal(a.finish(),true);
assert.equal(slot().read(),null);
for(const bad of [{to:'x/../y'},{ticks:-1},{ticks:'1'},{mode:'bogus'},{ticks:1e18}]) {
  a.save({...snap,...bad});
  assert.equal(slot().read(),null);
}
console.log('PASS service slot validation and concurrent tabs');
