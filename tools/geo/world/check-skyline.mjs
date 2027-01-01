import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { skylinePage,skylineMesh,pageSpan } from '../../../src/maps/world/skyline.js';
import { buried } from '../../../src/maps/world/city-regions.js';

/** How many blocks of a cell lie underground. The archive keeps them for its
 * ranks, and the game leaves them out. */
function underground({x,y,data,count}) {
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI,
    lon=(x+.5)*360/16384-180,span=pageSpan(lat)/8;
  let n=0,i=0;
  for(let k=0;k<count;k++) {
    const corners=data.getUint8(i),height=data.getUint16(i+3,true)*.1;
    i+=14;
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,u=0,v=0;
    for(let j=0;j<corners;j++) {
      const dx=j?data.getInt8(i++):-128;
      if(dx===-128) {
        u=data.getInt16(i,true);v=data.getInt16(i+2,true);i+=4;
      } else {u+=dx;v+=data.getInt8(i++);}
      x0=Math.min(u,x0);y0=Math.min(v,y0);x1=Math.max(u,x1);y1=Math.max(v,y1);
    }
    n+=buried({cx:((x0+x1)/2048-.5)*span,cz:((y0+y1)/2048-.5)*span,height},lat,lon);
  }
  return n;
}

const dir=process.argv[2],index=JSON.parse(readFileSync(join(dir,'pages.json')));
const {stats}=JSON.parse(readFileSync(join(dir,'source.json')));
let total=0,tiles=0,points=0,triangles=0,hidden=0;
const groups=Map.groupBy(Object.entries(index),([key,[hash]])=>hash);
for(const [hash,entries] of groups) {
  const file=readFileSync(join(dir,hash+'.bin'));
  assert.equal(createHash('sha256').update(file).digest('hex').slice(0,24),hash);
  let offset=0;
  // The index can be in the order of its keys.
  for(const [key,[,start,length]] of entries.sort((a,b)=>a[1][1]-b[1][1])) {
    assert.match(key,/^skyline52\/\d+-\d+$/);
    const [x,y]=key.split('/')[1].split('-').map(Number);
    assert.equal(start,offset);assert.ok(length>0);
    const block=gunzipSync(file.subarray(start,start+length),{maxOutputLength:1710000});
    offset+=length;
    for(const cell of skylinePage(block.buffer.slice(block.byteOffset,block.byteOffset+block.length),{x,y})) {
      const city=skylineMesh(cell);
      const left=underground(cell);
      assert.equal(city?.ends.length,cell.count-left,key+' '+cell.key);
      hidden+=left;
      assert.ok(city.pos.every(Number.isFinite));
      assert.ok(city.uv.every(v=>(v&0x7c00)!==0x7c00));
      assert.ok(city.ranks.every((v,i)=>!i||v>city.ranks[i-1]));
      let f=0,lo=0;
      for(let i=0;i<city.ends.length;i++) {
        const hi=city.anchors[i*3+2];
        for(;f<city.ends[i];f++)assert.ok(city.faces[f]>=lo&&city.faces[f]<hi);
        lo=hi;
      }
      assert.equal(f,city.faces.length);
      assert.equal(lo,city.pos.length/3);
      total+=cell.count;
      tiles++;points+=lo;triangles+=f/3;
    }
  }
  assert.equal(file.length,offset);
}
assert.equal(total,stats.blocks);assert.equal(tiles,stats.urban);
assert.equal(groups.size,stats.archives);assert.equal(Object.keys(index).length,stats.pages);
console.log('PASS skyline archives', {pages:stats.pages,tiles,total,underground:hidden,points,triangles});
