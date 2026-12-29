// Inspect the real panel's 2D drawing calls without starting a renderer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupPage, SmallNode } from './small-dom.mjs';
import { Ctx } from './strict-canvas.mjs';
import { loadField } from './ground-field.mjs';
import { gatePositions } from '../data/world/airfield-gates.js';
import { createUtm } from '../src/maps/utm.js';
import { gridRotation } from '../src/maps/world/game-city.js';
import spec from '../src/aircraft/a350/spec.js';
import { createGroundPanel } from '../src/ground/panel.js';
import { atStand } from '../src/ground/stands.js';
import { straightTow, towOptions, wheelbase } from '../src/ground/tow-path.js';
import { PUSH } from '../src/ground/guidance.js';

const {document} = setupPage();
SmallNode.prototype.getContext = function(type) {
  assert.equal(type,'2d');
  return this.ctx ??= new Ctx(this);
};
const apt = loadField('tr','LTBS')?.apt ??
  {meta:{icao:'LTBS',origin:[0,0],stands:[]},ground:{children:[]}};
const [ref,,lon,lat,bx,by] = gatePositions.LTBS;
const {crs,originUTM} = JSON.parse(readFileSync(new URL('../data/tr/region.json',import.meta.url)));
const grid = createUtm(crs);
const [e,n] = grid.fwd(lon,lat), [backE,backN] = grid.fwd(bx,by);
const stop = {x:e-originUTM[0],z:originUTM[1]-n,h:Math.atan2(e-backE,n-backN)*180/Math.PI,ref,
  nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
const hud = {mountLayer:e=>document.body.appendChild(e)};
const panel = createGroundPanel(hud,()=>{},{runways:{headingOffset:()=>gridRotation(grid,lon,lat)*180/Math.PI}});
panel.begin(apt,stop,true);
const canvas = document.querySelector('article canvas'), c = canvas.getContext('2d');
const amber='#ffb34e', green='#66ffcc', past='#6d8f95';
let points, dash=[], strokes=[], labels=[], bars=[], pilot, transform={};
const stack=[];
for (const [name,record] of Object.entries({
  beginPath(){points=[];}, moveTo(x,y){points.push([x,y]);}, lineTo(x,y){points.push([x,y]);},
  save(){stack.push({...transform});}, restore(){transform=stack.pop();},
  translate(x,y){Object.assign(transform,{x,y});}, rotate(angle){transform.angle=angle;},
  setLineDash(d){dash=d;},
  stroke(){strokes.push({color:c.strokeStyle,width:c.lineWidth,dash,points,...transform});},
  fill(){if (c.fillStyle==='#fff') pilot={...transform};},
  fillText(text){labels.push(text);},
  fillRect(x,y,w,h){if(c.fillStyle===amber)bars.push({...transform,w,h});},
})) {
  const method=c[name];
  c[name]=(...args)=>{method.apply(c,args);record(...args);};
}
const f = {spec,engines:[{out:true,n1:0}],parkingBrake:true,groundSpeed:0};
const t = {phase:'push',stop,guide:{p:stop},progress:0,moved:0,tug:1,atc:{cleared:true,readback:'Approved'}};
function draw() {
  strokes=[]; labels=[]; bars=[]; pilot=null;
  panel.update(t,f);
  assert.equal(c.depth,0);
  assert.deepEqual(dash,[]);
}
const line = color=>strokes.find(s=>s.color===color && s.points.length>1 && !s.dash.length);
const straight = p=>straightTow(p,wheelbase(spec),PUSH);
const origin = {...stop,x:0,z:0,h:0};
const turns = towOptions(origin,spec,[[{x:-130,z:95},{x:130,z:95}]]);
assert.ok(turns.length>=2);
for (const path of [straight(stop),straight(origin),straight({...origin,h:90}),...turns]) {
  t.path=path;
  t.guide.p=path.points[0];
  draw();
  assert.ok(labels.includes('Geri itme') && labels.includes('Çıkış'));
  const tow=line(amber), arrow=line(green);
  assert.equal(tow.points.length,path.points.length);
  assert.ok(tow.width>=10);
  assert.ok(tow.points.every(([x,y])=>x>15 && x<canvas.width-15 && y>arrow.y+32 && y<canvas.height-15),
    'the exit arrow and the tow line have separate space even when the nose faces the gate');
  assert.equal(arrow.angle,path.exit.h*Math.PI/180);
  assert.ok(!line(past));
}
t.path=straight(stop);
t.guide.p=stop;
draw();
assert.equal(document.querySelector('.gk-ground-data').textContent,'52 m · Burun 286°');
assert.match(canvas.getAttribute('aria-label'),/Turuncu.*Yeşil ok/);
f.parkingBrake=false;
Object.assign(t,{phase:'towing',moved:13.5,towSpeed:1.7,atc:null});
t.guide.p = {...stop,...atStand(stop,-t.moved)};
draw();
assert.deepEqual(line(past).points.at(-1),line(amber).points[0]);
const [x,y] = line(amber).points[0];
assert.ok(Math.hypot(pilot.x-x,pilot.y-y)<.01,'live nose and fractional progress coincide');
assert.equal(document.querySelector('strong').textContent,'Geri itiliyor');
assert.match(document.querySelector('article').textContent,/Düz çıkış/);
const straightPath=t.path;
t.path={...straightPath,kind:'apronTurn'};
draw();
assert.match(document.querySelector('article').textContent,/Apron dönüşü · 286°/);
assert.doesNotMatch(document.querySelector('article').textContent,/Düz çıkış/);
t.path=straightPath;
f.parkingBrake=true;
Object.assign(t,{phase:'unhook',aborting:true});
draw();
assert.ok(canvas.hidden,'an interrupted tow is not a departure route');
assert.doesNotMatch(document.querySelector('article').textContent,/Geri itme tamam/);
Object.assign(t,{aborting:false,moved:t.path.length});
draw();
assert.match(document.querySelector('article').textContent,/Çekici ayrılıyor.*Park freni çekili.*Geri itme tamam/);

// A future crossing cannot turn green when the first leg is approved.
const pointsOnLane=[0,100,200,300].map(s=>({x:stop.x+s,z:stop.z,s}));
Object.assign(t,{phase:'route',departure:{ident:'01'},remaining:140,
  lane:{points:pointsOnLane,length:300,hold:240},driver:{travelled:20},
  leg:{phase:'route',goal:160,short:{ident:'12'}},atc:{stage:'idle',action:'Taksi izni iste'}});
draw();
assert.ok(line(amber) && !line(green));
const preview=line(amber).points;
t.atc={cleared:true,readback:'Approved'};
draw();
assert.deepEqual(line(green).points,preview);
const future=strokes.find(s=>s.color===amber && s.dash.length);
assert.deepEqual(future.points[0],preview.at(-1));
assert.deepEqual([bars[0].x,bars[0].y],preview.at(-1));
assert.ok(bars[0].w>bars[0].h && bars[0].h>=line(green).width);
console.log('PASS tow chart heading and separation, partial travel, cancellation and taxi clearance boundary');
