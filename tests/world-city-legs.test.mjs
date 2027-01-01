// The shafts of a lookout tower are thinner than any house, but they count.
import assert from 'node:assert/strict';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';

const span=1600,extent=4096,per=extent/span;
const box=(x,y,w,h=w)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([a,b])=>({x:Math.round(a*per),y:Math.round(b*per)}));
const plans=(parts,tags)=>footprints({length:1,extent,feature:()=>({type:3,properties:tags,loadGeometry:()=>parts})},span,13488,6202,cityZones({},span));
const legs=(n,w=3.1)=>Array.from({length:n},(_,i)=>box(300+20*i,300,w));

const tower=plans(legs(3),{render_height:132});
assert.equal(tower.length,3,'the Olympic tower in Beijing');
assert.ok(tower.every(p=>p.height===132&&p.base===0));
assert.equal(plans(legs(3),{render_height:132,render_min_height:0}).length,3);

assert.equal(plans(legs(2),{render_height:132}).length,0,'two thin outlines are no tower');
assert.equal(plans(legs(1),{render_height:1440}).length,0,'one is a mast or a mistake');
assert.equal(plans(legs(3),{render_height:59}).length,0,'sheds and posts stay out');
assert.equal(plans(legs(3),{render_height:132,render_min_height:120}).length,0,'parts of a roof stay out');
assert.equal(plans(legs(3,2.2),{render_height:132}).length,0,'poles stay out');
assert.equal(plans([...legs(3),box(500,300,20)],{render_height:132}).length,1,'slices of a building stay out');
