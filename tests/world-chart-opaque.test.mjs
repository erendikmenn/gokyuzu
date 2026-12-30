import assert from 'node:assert/strict';
import { coversChart } from '../src/ui/map-backing.js';
import { createChartFrame } from '../src/ui/chart-frame.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { movingChart } from '../src/maps/world/game-chart.js';

const meta={minX:-215000,minZ:-215000,maxX:215000,maxZ:215000,width:1024,height:1024,opaque:true};
assert.equal(coversChart({...meta,opaque:false},[-5,-5,5,5]),false);
assert.equal(coversChart(meta,[-205000,-5,5,5]),true);
assert.equal(coversChart(meta,[-205000,-5,5,5],true),false);
assert.equal(coversChart(meta,[-300001,-5,5,5]),false);
assert.equal(coversChart(meta,[-5,-5,5,214000]),false);
assert.equal(coversChart(meta,[-5,-5,5,5],true),true);

let full=0,partial=0,wrap=0;
for(const lon of [179.97,-179.97,-122.31,28.97]){
  const grid=freeGrid({lon,lat:42});
  const layer=movingChart(grid,430000);
  const frame=createChartFrame();
  const at=layer({x:0,z:0});
  const [a,b,c,d,u,v]=at.axes;
  for(const x of [-38000,0,38000]){
    const point=grid.inv(x,0);
    if(Math.abs(point.lon-lon)>350)wrap++;
    for(const angle of [0,18,39,62,90,147,225,272]){
      frame.set({axes:at.axes},{headingOffset:()=>angle},x,0);
      for(const W of [320,971,2134,3840,6400]){
        for(const mpp of [5,40,98,190,320]){
          const w=(W/2+66)*mpp,h=(510+66)*mpp;
          const bounds=frame.bounds(x,0,w,h,at.axes);
          if(!coversChart(meta,bounds)){partial++;continue;}
          full++;
          for(const i of [-w,w])for(const j of [-h,h]){
            const X=x+frame.east(i,j)-u,Z=frame.south(i,j)-v;
            const px=(d*X-c*Z)/(a*d-b*c),pz=(a*Z-b*X)/(a*d-b*c);
            assert(Math.abs(px)<215000 && Math.abs(pz)<215000);
          }
        }
      }
    }
  }
  layer.dispose();
}
assert(full>100 && partial>100 && wrap>=2);
console.log('PASS opaque coverage only for complete rotated extents', {full,partial,wrap});
