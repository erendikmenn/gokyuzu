// Town walls: which plans are one, what they look like, and that the wall in
// the game follows the slope through every way a building is moved.
import assert from 'node:assert/strict';
import {Group} from 'three';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';
import {makeCityMesh} from '../src/maps/world/city-mesh.js';
import {named,styleFor} from '../src/maps/world/city-styles.js';
import {rampart,wallShape} from '../src/maps/world/city-regions.js';
import {gameCity} from '../src/maps/world/game-city.js';
import {freeGrid} from '../src/maps/world/free-grid.js';

const tile=(lat,lon)=>[Math.floor((lon+180)*16384/360),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192)];
const span=1600,extent=4096,per=extent/span;
// Metres from the corner of the tile.
const ring=list=>[...list,list[0]].map(([x,y])=>({x:Math.round(x*per),y:Math.round(y*per)}));
const box=(x,y,w,h)=>ring([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const layer=list=>({length:list.length,extent,feature:i=>({type:3,properties:list[i][1],loadGeometry:()=>Array.isArray(list[i][0][0])?list[i][0]:[list[i][0]]})});
const plans=(list,[x,y]=tile(50.083,14.4),layers={},sets=true)=>
  footprints(layer(list.map(([r,h=5,t={}])=>[r,{render_height:h,...t}])),span,x,y,cityZones(layers,span),sets);
const walls=(...args)=>plans(...args).filter(p=>p.freeWall);

// Prague's Hunger Wall and its short end, which stand alone.
assert.equal(walls([[box(300,300,700,1.8),10]]).length,1);
assert.equal(walls([[box(300,300,40,1.8),10]]).length,1);
// A wall with towers every 30 m, as in Rome.
const towers=[[200,300]];
for(let x=230;x<700;x+=30)towers.push([x,300],[x,296.5],[x+7,296.5],[x+7,300]);
towers.push([720,300],[720,303.6],[200,303.6]);
assert.equal(walls([[ring(towers)]]).length,1,'towers do not make it a building');

// Length, width and height at the limits, alone and for a piece that touches a wall.
for(const [length,width,height,alone,joined] of [[36,1.9,5,1,1],[34,1.9,5,0,1],[36,2.1,5,0,1],[46,2.5,5,1,1],[46,2.7,5,0,1],[101,3.9,5,1,1],
  [101,4.1,5,0,1],[301,4.5,5,1,1],[301,4.7,5,0,0],[21,4.5,5,0,1],[19,1.9,5,0,0],[101,3,14,1,1],[101,3,14.1,0,0]]) {
  const shape={area:length*width,perimeter:2*length,height};
  assert.deepEqual([wallShape(shape),wallShape(shape,true)],[!!alone,!!joined],[length,width,height].join(' x '));
}

// Ávila: a high wall with a tower every 30 m, and houses that lean on it.
const fort=n=>{
  const outline=[[200,300]];
  for(let i=0;i<n;i++)outline.push([211+30*i,300],[211+30*i,293],[218+30*i,293],[218+30*i,300]);
  outline.push([200+30*n,300],[200+30*n,303],[200,303]);
  return [[ring(outline),12],...Array.from({length:n-1},(_,i)=>[box(222+30*i,303,14,12),8])];
};
assert.equal(walls(fort(12)).length,1,'many towers and houses at a wall of 360 m');
assert.equal(walls(fort(6)).length,0,'the same on 180 m may be a building');

// The map cuts a wall into pieces. A short or wide one goes on from a wall,
// whichever comes first, but does not make a wall on its own.
const bend=box(400,302,2.8,40),stub=box(402.8,338,25,4);
assert.equal(walls([[stub],[bend],[box(200,300,202.8,2)]]).length,3,'a chain of pieces');
assert.equal(walls([[stub],[bend]]).length,0,'no wall to go on from');
assert.equal(walls([[box(200,300,202.8,2)],[box(300,302,40,12)]]).length,1,'a house at the wall stays a house');

const no=(message,...args)=>assert.equal(walls(...args).length,0,message);
no('the front of a block',[[box(300,300,80,2),11],[box(300,302,80,13),11]]);
no('a strip between two blocks',[[box(300,300,80,2),11],[box(300,302,80,13),11],[box(300,287,80,13),11]]);
assert.equal(walls([[box(300,300,100,2)],[box(300,302,60,12)]]).length,1,'a house along a third of the outline');
no('a house along more than a third',[[box(300,300,100,2)],[box(300,302,80,12)]]);
no('a terrace',[[box(300,300,106,4.2)]]);
no('a row of houses',[[box(300,300,244,8.2)]]);
no('a shed',[[box(300,300,20,1.8)]]);
no('the edge of a tower',[[box(300,300,60,2),30]]);
no('the front of a five-storey house, which stands free in the map',[[box(300,300,63,2),19]]);
no('a front four metres off its block',[[box(300,300,80,2),11],[box(300,306,80,13),11],[box(300,284,80,12),11]]);
no('a front on an outline that is not drawn',[[box(300,300,80,2)],[box(300,302,80,13),5,{hide_3d:true}],[box(300,287,80,13),5,{hide_3d:true}]]);
no('a wing of three storeys between two houses',[[box(300,300,50,2.4),11],[box(288,296,12,12),11],[box(350,296,12,12),11],[box(310,302.4,9,9),8]]);
assert.equal(walls([[box(300,300,50,2.4),10],[box(288,296,12,12),11],[box(350,296,12,12),11],[box(310,302.4,9,9),8]]).length,1,'a lower wall between houses');
no('a courtyard',[[[box(300,300,120,3),box(310,301,100,1).reverse()]]]);
assert.equal(walls([[box(300,300,202,2)],[box(505,300,25,4)]]).length,1,'a piece three metres off does not go on from the wall');
assert.equal(walls([[box(300,300,150,2)],[ring([[290,290],[460,290],[460,298],[298,298],[298,320],[290,320]])]]).length,1,'an L-shaped house around a wall is not on it');
no('a raised part',[[box(300,300,150,2),9,{render_min_height:4}]]);
assert.equal(walls([[box(300,300,150,2)],[box(300,306,150,13)]]).length,1,'a low wall along a street stays one');
no('a mapped colour',[[box(300,300,150,2),5,{colour:'#dfd8bf'}]]);
no('long wings on a hall',[[ring([[300,300],[420,300],[420,285],[440,285],[440,300],[560,300],[560,302],[440,302],[440,310],[420,310],[420,302],[300,302]])]]);
const area=(kind,props)=>({[kind]:layer([[box(200,200,900,200),props]])});
no('a platform roof',[[box(300,300,157,2.4)]],undefined,area('transportation',{class:'path',subclass:'platform'}));
{
  const path=(props)=>({transportation:{length:1,extent,feature:()=>({type:2,properties:{class:'path',subclass:'platform',...props},
    loadGeometry:()=>[[[290,301],[470,301]].map(([x,y])=>({x:x*per,y:y*per}))]})}});
  no('a roof over a platform that is a line',[[box(300,300,157,2.4)]],undefined,path({}));
  assert.equal(walls([[box(300,300,157,2.4)]],undefined,path({brunnel:'tunnel'})).length,1,'an underground platform');
  assert.equal(walls([[box(300,300,157,2.4)]],undefined,path({layer:-1})).length,1,'a platform below the ground');
}
no('a jetty',[[box(300,300,157,2.4)]],undefined,area('water',{class:'lake'}));
no('a station',[[box(300,300,157,2.4)]],undefined,area('landuse',{class:'railway'}));
no('a works',[[box(300,300,157,2.4)]],undefined,area('landuse',{class:'industrial'}));
no('the packer of the archive',[[box(300,300,700,1.8),10]],undefined,{},false);

// An old town raises what nobody has measured, but not its wall.
const old=tile(48.8606,2.3376),many=Array.from({length:30},(_,i)=>[box(100+i%5*150,100+(i/5|0)*150,85,2.4)]);
const houses=many.map(([r])=>[box(r[0].x/per+20,r[0].y/per+8,20,15)]);
const low=plans([...many,...houses],old),thin=low.filter(p=>p.freeWall);
assert.equal(thin.length,30);
assert.ok(thin.every(p=>p.height===5));
assert.ok(low.some(p=>p.height>5),'houses there still rise');

// Blank stone, also in a country without a set. A record keeps its own finish.
const plan=plans([[box(300,300,700,1.8),10]])[0];
// Prague, Cape Town, and Xi'an and Seoul, whose flat roofs have colours of their own.
for(const [lat,lon] of [[50.083,14.4],[-33.9,18.4],[34.262,108.947],[37.57,126.99]]) {
  const s=styleFor(plan,lat,lon);
  assert.equal(s.roof,named.roof_gravel);
  assert.equal(s.wall,named.roof_gravel);
  assert.equal(s.side,named.roof_gravel);
  assert.ok(rampart.includes(s.tint)&&s.roofTint===s.tint&&s.rampart);
}
const brick=styleFor({...plan,cx:0,cz:0},41.8733,12.4992);
assert.equal(brick.wall,named.blank_brick);
assert.equal(brick.side,named.blank_brick,'the sides of the towers too');
assert.ok(brick.rampart,'the Aurelian Walls follow the ground');
assert.ok(!styleFor({...plan,freeWall:false},50.083,14.4).rampart);

// Outlines which the map hides and `palaces` brings back: a wall of the Kremlin
// follows the slope in its own brick, the Louvre stands level.
for(const [lat,lon,w,h,height,wall] of [[55.74956,37.61963,70,4,9,true],[55.75235,37.62148,5,90,12,true],[48.86148,2.33517,60,40,21,false]]) {
  const [x,y]=tile(lat,lon),mid=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const cx=(lon-(x+.5)*360/16384+180)*111195*Math.cos(mid*Math.PI/180),cz=(mid-lat)*111195;
  const [p,...more]=plans([[box(span/2+cx-w/2,span/2+cz-h/2,w,h),height,{hide_3d:true}]],[x,y]);
  assert.deepEqual([more.length,p.height,!!p.freeWall],[0,height,wall],lat+','+lon);
  const s=styleFor(p,mid,(x+.5)*360/16384-180);
  assert.equal(!!s.rampart,wall);
  if(wall)assert.equal(s.wall,named.blank_brick);
  // What the map stands on top goes with it, what it draws beside does not.
  const parts=plans([[box(span/2+cx-w/2,span/2+cz-h/2,w,h),height,{hide_3d:true}],
    [box(span/2+cx-1,span/2+cz-1,3,5),height+2,{render_min_height:height}],[box(span/2+cx+w,span/2+cz+h,12,12),height+2,{render_min_height:height}]],[x,y]);
  assert.deepEqual(parts.map(p=>[p.height,!!p.freeWall]).sort((a,b)=>a[0]-b[0]||b[1]-a[1]),[[height,wall],[height+2,wall],[height+2,false]]);
}

// In the game. The wall is neither first nor last in the cell.
const [x,y]=tile(50.083,14.4),lon=(x+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
const list=plans([[box(900,900,40,30),30],[ring(towers),10],[box(1000,1100,12,10),5]]);
const at=list.findIndex(p=>p.freeWall),source=makeCityMesh(list,cityZones({},span),{lat,x,y,size:768},span,extent);
assert.equal(at,1);
assert.deepEqual([...source.ramparts],[1]);
// No foundation of a house below it: its stone goes on to the ground, see city-foundation.js.
assert.ok(source.tint.subarray(4*source.anchors[2],4*source.anchors[5]).every((v,i)=>i%4!==3||v===255));
const first=source.anchors[2],end=source.anchors[5],authored=source.pos.slice();
// Also far from the origin of the leg, where the cell is turned.
for(const away of [0,25]) {
  let slope=[.2,-.1,200],hidden=false,bump=null;
  const ground=(X,Z)=>slope[2]+slope[0]*(X-X0)+slope[1]*(Z+N0)+(bump&&Math.hypot(X-bump[0],Z-bump[1])<60?20:0);
  const grid=freeGrid({lon:lon-away,lat}),[X0,N0]=grid.fwd(lon,lat);
  const city=gameCity(new Group(),grid,ground,(X,Z)=>hidden&&Math.hypot(X-hidden[0],Z-hidden[1])<5,false,{},{uGlobalFade:{value:1},uPeakArea:{value:{w:0}},uRelief:{value:[]},uRegional:{value:[]}});
  const cell=structuredClone(source);
  const entry=city.install({x,y,slot:0,key:'wall'},cell);
  if(away)assert.ok(Math.abs(entry.axes[1])>.2,'turned cell');
  let revision=0;
  const run=()=>{revision++;for(let i=0;i<400;i++)city.update({x:X0,z:-N0,altitudeM:500,lat,lon},1/30,{revision});};
  const follows=message=>{
    const [a,b,c,d]=entry.axes,p=entry.mesh.position;
    for(let i=first;i<end;i++) {
      const u=cell.pos[3*i],v=cell.pos[3*i+2];
      const want=authored[3*i+1]+ground(p.x+a*u+c*v,p.z+b*u+d*v);
      assert.ok(Math.abs(cell.pos[3*i+1]-want)<.2,message+': '+(cell.pos[3*i+1]-want));
    }
  };
  run();
  follows('settled');
  slope=[-.15,.25,260];run();follows('new relief');
  // The ground turns under a wall whose middle keeps its height.
  const p=entry.mesh.position,[a,b,c,d]=entry.axes,mx=p.x+a*source.anchors[3]+c*source.anchors[4]-X0,mz=p.z+b*source.anchors[3]+d*source.anchors[4]+N0;
  slope=[.1,.05,260-.15*mx+.25*mz-.1*mx-.05*mz];
  run();follows('turned about its middle');
  // Nothing but the wall is hidden.
  hidden=[X0+mx,mz-N0];run();
  assert.ok(cell.pos[3*first+1]<-5000&&entry.hidden.has(at),'hidden with an airport');
  const mask=entry.exclusionRevision;
  slope=[.1,.1,90];hidden=false;run();follows('back again');
  assert.ok(!entry.hidden.has(at)&&entry.exclusionRevision>mask,'drawn again');
  // Only one end of the wall moves: the new corners must reach the GPU.
  const {version}=entry.mesh.geometry.attributes.position,settled=entry.groundVersion;
  bump=[p.x+a*cell.pos[3*first]+c*cell.pos[3*first+2],p.z+b*cell.pos[3*first]+d*cell.pos[3*first+2]];
  run();follows('a bump at one end');
  assert.ok(entry.mesh.geometry.attributes.position.version>version&&entry.groundVersion>settled,'uploaded');
  // A cell that holds nothing but a wall is not culled in the mountains.
  bump=null;slope=[.1,.1,4000];
  const only=makeCityMesh(plans([[ring(towers),10]]),cityZones({},span),{lat,x,y,size:768},span,extent);
  const {boundingSphere:sphere}=city.install({x,y,slot:1,key:'alone'},only).mesh.geometry;
  assert.ok(Math.abs(only.pos[1]-sphere.center.y)<sphere.radius,'bounds of a wall alone');
  city.dispose();
}
console.log('PASS town walls: which plans, stone and brick, old towns, slope, new relief, hidden and back');
