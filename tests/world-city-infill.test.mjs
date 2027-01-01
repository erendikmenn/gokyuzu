// A house of the infill has a guessed height. It must not take the place of a
// building that the map knows: the near view and the skyline stop at a rank.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';

const extent=4096,span=1600,source='Overture Maps Foundation';
const box=(x,w)=>[[x,600],[x+w,600],[x+w,600+w],[x,600+w],[x,600]].map(([x,y])=>({x,y}));
const order=(...list)=>footprints({length:list.length,extent,feature:i=>({type:3,properties:list[i][1],loadGeometry:()=>[box(100+600*i,list[i][0])]})},
  span,8192,8192,cityZones({},span),false).map(p=>p.cx);
const at=i=>expectation=>expectation.indexOf(Math.round((100+600*i-extent/2)*span/extent));
const rank=(i,w,list)=>at(i)(order(...list).map(x=>Math.round(x-w*span/extent/2)));

// 40 m wide each. The score varies by a third with the key.
const w=102,guess={render_height:16,source};
assert.ok(rank(1,w,[[w,guess],[w,{render_height:10}]])<rank(0,w,[[w,guess],[w,{render_height:10}]]),'a known height first');
assert.equal(rank(0,w,[[w,{render_height:16}],[w,{render_height:10}]]),0,'the map itself by height');
assert.equal(rank(1,w,[[1.5*w,guess],[w,{}]]),0,'a house of unknown height too');
const wide=[[w,guess],[2*w,guess]];
assert.ok(order(...wide)[0]>order(...wide)[1],'the larger of two guessed ones first');
// 1 m and no more: a small old house without a height (5 m) comes before a guessed one of thrice its area, not of sixty times.
assert.equal(rank(0,40,[[40,{}],[70,guess]]),0);
assert.ok(order([40,{}],[400,guess])[0]>order([40,{}],[400,guess])[1]);
const [house]=footprints({length:1,extent,feature:()=>({type:3,properties:guess,loadGeometry:()=>[box(100,w)]})},span,8192,8192,cityZones({},span),false);
assert.equal(house.height,16,'its height stays');
assert.equal(rank(0,w,[[w,{...guess,source:'Microsoft'}],[w,{render_height:10}]]),0,'a measured height of another source counts');
// Both tools must name the source alike, or the rule is never used.
assert.ok(readFileSync(new URL('../tools/geo/world/overture_infill.py',import.meta.url),'utf8').includes(`CREDIT = '${source}'`));
assert.ok(readFileSync(new URL('../src/maps/world/city-infill.js',import.meta.url),'utf8').includes(`infill='${source}'`));
