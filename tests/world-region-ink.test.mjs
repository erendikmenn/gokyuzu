// A regional J sheet can be thousands of km away from the aircraft.
// Verify date-line wrapping, mask coverage and localised photo fallback.
import assert from 'node:assert/strict';
import { movingChart } from '../src/maps/world/game-chart.js';

const grid={inv:()=>({lon:180,lat:0}),fwd:(lon,lat)=>[(lon-180)*111320,lat*111132]};
const navy=[10,24,42,255];
let interrupted=false, canvas, reads=0;
const pages=[],bands=[];
globalThis.irtifaAtlas=async()=>{reads++;return {width:512,height:512,close(){}};};
globalThis.irtifaAtlas.drawChartPage=async(ctx,tile,box)=>{
  pages.push([tile,box]);
  return !(interrupted && tile.x===355 && tile.y===85);
};
globalThis.document={createElement(){
  const el={};
  const ctx={
    drawImage(){},fillRect(){},
    getImageData(x,y,width,height){
      // The no-worker path tints a reusable strip, never the entire sheet.
      assert.equal(width,1024);
      assert.ok(height>0 && width*height<=32768);
      const data=new Uint8ClampedArray(width*height*4);
      // Dark forest, blue shadow, a lake, a coast, near-transparent
      // resampling fringe, then an equally dark forest on the east page.
      for(const off of [0,512*4]){
        data.set([5,7,4,255, 7,23,39,255, 226,228,226,0, 80,80,80,128, 80,80,80,24],off);
      }
      return {data};
    },
    putImageData({data},x,y){
      assert.equal(x,0);
      if(!y)canvas=new Uint8ClampedArray(4*el.width*el.height);
      bands.push([y,data.length/(4*el.width)]);
      canvas.set(data,y*el.width*4);
    }
  };
  el.getContext=()=>ctx;
  return el;
}};
const sample=x=>Array.from(canvas.slice(4*x,4*x+4));
for(const fallback of [false,true]){
  pages.length=bands.length=0;interrupted=fallback;
  const image=await movingChart(grid,430000)({x:0,z:0}).image();
  assert.ok(image,'the no-worker fallback produced a chart');
  let rows=0;
  for(const [top,height] of bands){
    assert.equal(top,rows);
    rows+=height;
  }
  assert.equal(rows,1024,'every row arrives once, including the southern pages');
  assert.ok(image.meta.opaque,'graded regional chart still covers the backing');
  assert.deepEqual(pages.map(([{x,y}])=>[x,y]),[[355,85],[0,85],[355,90],[0,90]]);
  assert.ok(pages.every(([tile])=>tile.wholePage && tile.n===1));
  assert.equal(reads,+fallback,'no second colour or coast request for the masked pages');
  assert.equal(pages[0][1][0]+pages[0][1][2],pages[1][1][0]);
  assert.equal(pages[0][1][1]+pages[0][1][3],pages[2][1][1]);
  assert.equal(sample(0)[0]===10,fallback,'guess only on the missing page');
  assert.notDeepEqual(sample(512),navy);
  assert.notDeepEqual(sample(513),navy);
  assert.deepEqual(sample(514),navy);
  assert.ok(sample(515)[0]>10 && sample(515)[0]<88);
  assert.deepEqual(sample(516),navy);
  for(let x=512;x<517;x++)assert.equal(sample(x)[3],255);
}


// A deliberately late first sheet must not pin the four atlas reads or
// prevent a second request at the exact same position on reopen.
const jobs=[];
globalThis.irtifaAtlas.drawChartPage=(_,tile,box,signal)=>new Promise(resolve=>jobs.push({signal,resolve}));
const vicinity=movingChart(grid,430000), here=vicinity({x:0,z:0});
const first=here.image();
assert.equal(jobs.length,4);
assert.ok(here.cancel());
assert.ok(jobs.every(j=>j.signal.aborted));
const again=here.image();
assert.notEqual(again,first);
for(const j of jobs.slice(0,4))j.resolve(false);
assert.equal(await first,null);
assert.equal(again,here.image());
for(const j of jobs.slice(4))j.resolve(true);
assert.ok((await again).img);
assert.equal(here.cancel(),false);
assert.equal(here.image(),again);
const next=vicinity({x:60000,z:0}).image();
const behind=jobs.slice(8);
assert.equal(behind.length,4);
vicinity({x:120000,z:0});
assert.ok(behind.every(j=>j.signal.aborted));
behind.forEach(j=>j.resolve(false));
assert.equal(await next,null);
const last=vicinity({x:120000,z:0}).image();
vicinity.dispose();
for(const j of jobs.slice(12)){
  assert.ok(j.signal.aborted);
  j.resolve(false);
}
assert.equal(await last,null);
console.log('PASS  regional J preserves trees, shadows and lakes on both sides of 180°, including one missing coast page');
