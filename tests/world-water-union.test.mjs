// Adjacent water features share an antialiased edge. Drawing twice left
// a bright road across the river, visible even without bridge geometry.
import assert from 'node:assert/strict';
import { paintWater } from '../src/maps/world/survey-cover.js';

function check(paint,ctx) {
  const size=64;
  const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
  // Shores meet halfway through a texel. An opposite-winding lake
  // overlaps both reaches and contains a small dry island of its own.
  const left=[rect(1,1,31.5,62),rect(6,8,7,8).reverse()];
  const right=[rect(32.5,1,28.5,62)];
  const lake=[rect(29,24,34,24).reverse(),rect(61,32,1,8)];
  const layer=features=>({length:features.length,feature:i=>features[i]});
  const polygon=(rings,properties={class:'lake'})=>({type:3,extent:size,loadGeometry:()=>rings,properties});
  const layers={
    water:layer([polygon(left,{class:'ocean'}),polygon(right)]),
    waterway:layer([polygon(lake),polygon([rect(2,2,20,20)],{intermittent:1}),
      {type:2,extent:size,properties:{class:'river',brunnel:'tunnel'},loadGeometry(){throw Error('hidden line');}}]),
  };
  const result=[];
  for(const night of [false,true]){
    if(ctx.fillRect){
      ctx.globalCompositeOperation='copy';
      ctx.fillStyle='#000';ctx.fillRect(0,0,size,size);
    }
    ctx.globalCompositeOperation=night?'destination-out':'source-over';
    const counts=night?{}:{water:0};
    paint(ctx,layers,size,1,counts,night);
    result.push(counts);
    if(!ctx.getImageData)continue;
    const raw=ctx.getImageData(0,0,size,size).data;
    const water=(x,y)=>night?255-raw[4*(size*y+x)+3]:raw[4*(size*y+x)+2];
    for(let y=2;y<62;y++)if(water(32,y)<254)throw Error('open seam '+[night,y,water(32,y)]);
    if(water(8,11)>0 || water(61,34)>0 || water(30,27)!==255 || water(48,31)!==255)
      throw Error('lost island or overlap '+night);
  }
  return result;
}
const fills=[];
const ctx={beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){throw Error('hidden stroke');},
  fill(rule){fills.push([this.globalCompositeOperation,rule]);}};
assert.deepEqual(check(paintWater,ctx),[{water:3,shore:1},{shore:1}]);
assert.deepEqual(fills,[['source-over','nonzero'],['destination-out','nonzero']]);
console.log('PASS adjacent water painted in one pass per profile, excluding tunnels and seasonal water');

// node tests/world-water-union.test.mjs --canvas
if(process.argv.includes('--canvas')){
  const {withWorldPage}=await import('../tools/qa/world-page.mjs');
  const {build}=await import('esbuild');
  const bundle=await build({entryPoints:['src/maps/world/survey-cover.js'],format:'iife',
    bundle:true,write:false,globalName:'cover'});
  const result=await withWorldPage(async page=>{
    await page.addScriptTag({content:bundle.outputFiles[0].text+'\nwindow.checkWater = '+check.toString()});
    return page.evaluate(()=>window.checkWater(window.cover.paintWater,new OffscreenCanvas(64,64).getContext('2d')));
  });
  assert.deepEqual(result,[{water:3,shore:1},{shore:1}]);
  console.log('PASS real canvas, opposite winding, dry holes, overlapping water and subpixel joins');
}
