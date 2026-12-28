import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { skylinePage,skylineMesh } from '../../../src/maps/world/skyline.js';
const dir=process.argv[2],index=JSON.parse(readFileSync(join(dir,'pages.json')));
const {stats}=JSON.parse(readFileSync(join(dir,'source.json')));
let total=0,tiles=0,points=0,triangles=0;
const groups=Map.groupBy(Object.entries(index),([key,[hash]])=>hash);
for(const [hash,entries] of groups) {
  const file=readFileSync(join(dir,hash+'.bin'));
  assert.equal(createHash('sha256').update(file).digest('hex').slice(0,24),hash);
  let offset=0;
  for(const [key,[,start,length]] of entries) {
    assert.match(key,/^skyline52\/\d+-\d+$/);
    const [x,y]=key.split('/')[1].split('-').map(Number);
    assert.equal(start,offset);assert.ok(length>0);
    const block=gunzipSync(file.subarray(start,start+length),{maxOutputLength:1710000});
    offset+=length;
    for(const cell of skylinePage(block.buffer.slice(block.byteOffset,block.byteOffset+block.length),{x,y})) {
      const city=skylineMesh(cell);
      assert.equal(city?.ends.length,cell.count,key+' '+cell.key);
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
console.log('PASS skyline archives', {pages:stats.pages,tiles,total,points,triangles});
