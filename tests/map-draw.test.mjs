// Compact country views trade dense labels for the route and its endpoints.
// The minimap and the normal zoomed chart keep their existing behavior.
import assert from 'node:assert/strict';
import { drawRoute, drawReturnBase, chartLeg, chartUnderlay, crossesLabel } from '../src/ui/map-draw.js';
import { createRoute } from '../src/nav/route.js';

const axis = x => x;
const noop = () => {};
const one = { id: 1, name: '1', x: 40, z: 80, kind: 'wpt' };
function chart(points, options) {
  const labels = [], vertices = [], arrows = [];
  const ctx = {
    save: noop, restore: noop, beginPath: noop, closePath: noop, arc: noop,
    stroke() { if (this.strokeStyle === '#ffb8f4') arrows.push(this.open); },
    fill: noop, setLineDash: noop, lineTo(x,y) { this.open.push([x,y]); }, strokeText: noop,
    measureText: t => ({ width: t.length * 7 }),
    fillText(t, x, y) { labels.push({ t, x, y }); },
    moveTo(x, y) { vertices.push([x, y]); this.open = [[x,y]]; },
  };
  const route = Object.assign(createRoute(), { waypoints: points, active: 0, origin: { x: 5, z: 82 }, altFor: () => 304.8 });
  assert.ok(route.hasActive && route.fromOrigin);
  drawRoute(ctx, route, axis, axis, { big: true, width: 160, height: 120, ...options });
  return { arrows, labels, vertices, text: labels.map(l => l.t) };
}

const defaultText = ['1', '1.000 ft'];
assert.deepEqual(chart([one], {}).text, defaultText);
assert.deepEqual(chart([one], { big: false }).text, []);
assert.deepEqual(chart([one], { width: 47, height: 90 }).text, defaultText, 'normal fallback retained');
assert.deepEqual(chart([one], { width: 47, height: 90, occupied: [] }).text, ['1'], 'no clipped labels');
const reserved = chart([one], { occupied: [52, 70, 160, 90] });
assert.deepEqual(reserved.text, defaultText);
assert.ok(reserved.labels[1].y > 95, 'relocate a label below the point before hiding it');
assert.deepEqual(chart([one], { occupied: [0, 0, 160, 120] }).text, ['1'], 'suppress only the obstructed text');

const route = [one, { id: 2, name: 'FAF', kind: 'faf', x: 130, z: 26 },
  { id: 3, name: '03R', kind: 'thr', x: 136, z: 20 }];
const overview = { occupied: [], player: { x: 28, z: 82 } };
const compact = chart(route, overview);
assert.deepEqual(compact.text, [], 'aircraft and arrival take precedence over overlapping points');
assert.ok(compact.vertices.some(([x, y]) => x === 136 && y === 12), 'destination symbol remains');
assert.ok(compact.vertices.some(([x, y]) => x === 40 && y === 80), 'the route still includes the hidden fix');
assert.ok(chart(route, { ...overview, selectedId: 1 }).text.includes('1'), 'selection stays visible');
assert.ok(chart(route, {}).text.includes('FAF'), 'approach labels remain on the normal chart');
console.log('PASS map overview text placement, symbol priority and normal chart fallback');

const arc = chart([{...one, hiddenFix:true, via:'DÖNÜŞ'}, {...one, id:2, x:90, z:100, hiddenFix:true, via:'DÖNÜŞ'}], {});
assert.deepEqual(arc.text, [], 'the chart does not label every heading sample');
assert.ok(arc.vertices.some(([x,y])=>x===40 && y===80), 'curve samples remain in the route stroke');

const sampled = createRoute();
sampled.setPosition(0, 0, 0);
sampled.add(0, -3000).hiddenFix = true;
sampled.add(4000, -3000).hiddenFix = true;
sampled.add(4000, -2000);
assert.deepEqual(chartLeg(sampled, 2, [false, true, false]),
  { active:true, distance:8000, warning:1, curved:true });
sampled.sequence();
assert.equal(chartLeg(sampled,2).distance, 5000, 'only unflown chords after sequencing');

const bends = [35, 60, 90, 115, 141].map((x,i)=>({ ...one, x, z:82, via:'DÖNÜŞ', hiddenFix:i<4 }));
const near = { player: { x:15, z:82 } };
const direction = chart(bends, near).arrows;
assert.equal(direction.length, 1, 'one chevron, not one per LNAV sample');
const [left, tip, right] = direction[0];
assert.ok(tip[0] > left[0] && tip[0] > right[0] && tip[0] - near.player.x > 36, 'chevron ahead along track');
assert.equal(chart(bends, { player:{x:70,z:82} }).arrows.length, 0, 'no chevron under aircraft');
assert.equal(chart(bends, { ...near, big:false }).arrows.length, 0, 'minimap is clean');
assert.equal(chart(bends, { ...near, occupied:[] }).arrows.length, 0, 'distant overview is clean');

const sfRoot = { img:true, size:131072, fileL:0 };
assert.equal(chartUnderlay(sfRoot, 41), 3, 'KSFO 28R circuit fits on native 32 m pixels');
assert.equal(chartUnderlay(sfRoot, 70), 2, 'extended approach stays below the 64-tile cap');
assert.equal(chartUnderlay(sfRoot, 22), 4);
assert.equal(chartUnderlay({...sfRoot, fileL:-1}, 41), 4);
assert.equal(chartUnderlay(undefined, 41), 4);
const downwind = [{ ...one, x:136, z:130, name:'ARA BACAK', via:'ARA BACAK', fixedAlt:true },
  { ...one, x:201, z:133, hiddenFix:true }, { ...one, x:271, z:139, hiddenFix:true }];
const moved = chart(downwind, { width:320, height:190 }).labels.find(l => l.t === 'ARA BACAK');
assert.ok(moved && (moved.y > 142 || moved.y < 110), 'label moved clear of the downwind leg');

const nearScale={id:7,name:'FAF',kind:'faf',x:42,z:122};
const clipped=chart([nearScale],{width:165,height:85,protectControls:true});
assert.equal(clipped.text.length,0,'no approach altitude fallback over the scale');
assert.ok(clipped.vertices.length>1,'approach geometry remains visible');
const relocated=chart([{...nearScale,x:80,z:95}],{width:165,height:85,protectControls:true});
assert.ok(relocated.text.includes('FAF'));
assert.ok(relocated.labels.every(l=>l.y<85),'move the annotation above the scale when possible');

// A sampled turn can occupy all four usual slots. Keep the fix and its
// altitude together in a free diagonal, never across the incoming leg.
const turn=[
  {id:8,kind:'if',name:'IF',via:'IF',x:152,z:82},
  {...one,hiddenFix:true,x:301,z:82},
  {...one,hiddenFix:true,x:152,z:175},
  {...one,hiddenFix:true,x:152,z:5},
];
const procedure=chart(turn,{width:390,height:220,protectControls:true,speedText:()=>'210 kt'});
assert(procedure.text.includes('IF') && procedure.text.includes('1.000 ft · 210 kt'));
const trace={waypoints:turn,legStart:i=>i ? turn[i-1] : {x:5,z:82}};
for(const p of procedure.labels)
  assert(!crossesLabel(trace,axis,axis,p.x,p.y-6.5,p.t.length*7,13),p.t);
const cramped=chart([{...nearScale,x:43,z:48}],{
  width:88,height:100,protectControls:true,speedText:()=>'210 kt'
});
assert.deepEqual(cramped.text,['FAF'],'identify the approach fix when the altitude and speed do not fit');

// Use a turned grid and an aircraft off centre. The edge arrow must stay
// on the projected bearing, with its label fully inside the canvas.
{
  const X = (x,z) => 160-z, Y = (z,x) => 100+x;
  const plane = {x:-10,z:35};
  let tip, angle, caption;
  const ctx = {
    save:noop,restore:noop,beginPath:noop,stroke:noop,arc:noop,fill:noop,
    closePath:noop,setLineDash:noop,moveTo:noop,lineTo:noop,fillRect:noop,strokeRect:noop,
    translate(x,y) { tip=[x,y]; }, rotate(a) { angle=a; },
    measureText:t=>({width:t.length*7}), fillText(t,x,y) { caption=[t,x,y]; },
  };
  drawReturnBase(ctx,{icao:'TEST',x:0,z:0},plane,X,Y,320,200);
  assert.deepEqual(tip,[160,100]);
  assert.equal(angle,undefined);
  assert.equal(caption[0],'TEST · İKMAL');
  for (const [x,z] of [[-900,-700],[20,1000],[850,400],[-10,-1000],[900,35]]) {
    drawReturnBase(ctx,{icao:'TEST',x,z},plane,X,Y,320,200);
    assert.ok(tip[0]>=21 && tip[0]<=299 && tip[1]>=21 && tip[1]<=179);
    assert.ok(Math.abs(Math.atan2(tip[1]-90,tip[0]-125)-angle)<1e-8);
    assert.ok(caption[1]>=50 && caption[1]<=270 && caption[2]>=10 && caption[2]<=190);
  }
  console.log('PASS rotated rearm marker, edge direction and code bounds');
}
