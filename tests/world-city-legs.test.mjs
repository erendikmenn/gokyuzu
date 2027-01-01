// The shafts of a lookout tower are thinner than any house. They count where
// the map has a raised part on them.
import assert from 'node:assert/strict';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';

const span=1600,extent=4096,per=extent/span;
const box=(x,y,w,h=w)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([a,b])=>({x:Math.round(a*per),y:Math.round(b*per)}));
const plans=(...list)=>footprints({length:list.length,extent,feature:i=>({type:3,properties:list[i][1],loadGeometry:()=>list[i][0]})},
  span,13488,6202,cityZones({},span)).filter(p=>!p.base);
const legs=(w=3.1)=>[0,1,2].map(i=>box(300+12*i,300,w));
const head=(base,more)=>[[box(290,290,50)],{render_height:base+10,render_min_height:base,...more}];
const tower={render_height:132};

assert.equal(plans([legs(),tower],head(105)).length,3,'the Olympic tower in Beijing');
assert.equal(plans(head(105),[legs(),tower]).length,3,'in any order');
assert.equal(plans([legs(),{...tower,render_min_height:0}],head(105)).length,3);
assert.equal(plans([[legs()[0]],{render_height:60}],head(64)).length,1,'a single shaft, up to the underside');
assert.ok(plans([legs(),tower],head(105)).every(p=>p.height===132&&p.area<12));

const none=(message,...list)=>assert.equal(plans(...list).length,0,message);
none('a mast or a mistake of the map',[legs(),{render_height:1440}]);
none('the head ends beside the shafts',[legs(),tower],[[box(400,290,50)],{render_height:115,render_min_height:105}]);
none('the head is above the shafts',[legs(),tower],head(137));
none('a canopy at street level',[legs(),tower],head(11));
none('a head that is not drawn',[legs(),tower],head(105,{hide_3d:true}));
none('lower than a tower',[legs(),{render_height:59}],head(40));
none('a part of a roof',[legs(),{render_height:132,render_min_height:120}],head(105));
none('a head too small to be drawn',[legs(),tower],[[box(301,301,2)],{render_height:140,render_min_height:130}]);
none('poles',[legs(2.1),tower],head(105));
assert.equal(plans([legs(2.6),tower],head(105)).length,3,'7 m2');
assert.equal(plans([legs(),tower],head(13)).length,3,'a low head');
{
  const part=[legs(),{render_height:132,render_min_height:20}],list=[part,head(105)];
  assert.ok(!footprints({length:2,extent,feature:i=>({type:3,properties:list[i][1],loadGeometry:()=>list[i][0]})},span,13488,6202,cityZones({},span)).some(p=>p.area<12),'a shaft that starts in the air');
}
assert.equal(plans([[box(300,300,3.6)],{render_height:20}]).length,1,'12 m2 always count');
