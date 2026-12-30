import assert from 'node:assert/strict';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { movingChart } from '../src/maps/world/game-chart.js';

function at(site, make=movingChart) {
  return make(freeGrid(site))({x:0,z:0}).labels;
}
const ids=new Set();
for(const site of landmarkSites){
  assert.ok(!ids.has(site.id),'duplicate site '+site.id);
  ids.add(site.id);
  const labels=at(site);
  for(const label of labels){
    assert.equal(typeof label.t,'string');
    assert.ok(label.t.trim() && !/^(undefined|null)$/i.test(label.t.trim()),site.id);
  }
  // Include the original fixed-LOD landmarks, not only the newer detailM sites.
  const centered=labels.filter(l=>l.k==='lm' && Math.hypot(l.x,l.z)<.1);
  assert.equal(centered.length,1,site.id+' label at the surveyed position');
  if(site.id==='sydney-opera')assert.equal(centered[0].t,'Sydney Opera Binası');
}
assert.ok(ids.has('sydney-opera'));

// A temporarily incomplete new entry must leave the neighbouring names intact.
const sydney=landmarkSites.find(s=>s.id==='sydney-harbour');
const expected=at(sydney);
landmarkSites.push({...sydney,id:'new-site'},{...sydney,id:'constructor'});
try{
  const checking=await import('../src/maps/world/game-chart.js?missing-name');
  assert.deepEqual(at(sydney,checking.movingChart),expected);
}finally{
  landmarkSites.splice(-2);
}
console.log('PASS',ids.size,'surveyed chart names, Sydney Opera House and missing-name isolation');
