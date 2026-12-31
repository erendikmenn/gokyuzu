// A stage with direct, survey52 and planet53 rows, and a skyline that lacks some of them.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync,gzipSync } from 'node:zlib';
import { PbfWriter } from 'pbf';
import { planetId } from '../src/maps/world/planet-index.js';
import { stageReader } from '../src/maps/world/stage-reader.js';
import { packCell,packPage } from '../tools/geo/world/skyline-layout.mjs';
import { planetCell,pageCells } from '../tools/geo/world/skyline-source.mjs';
import { fillSkyline,mergeCells,tileBlocks } from '../tools/geo/world/skyline-fill.mjs';

for(const [x,y] of [[0,0],[0,16383],[16383,0],[4203,6089],[8303,5634],[14726,12321]])
  assert.deepEqual(planetCell(planetId('osm/'+x+'-'+y)),[x,y]);

const zig=n=>n<0?-2*n-1:2*n;
// n square buildings of one height in a z14 vector tile.
function tile(n,height) {
  const pbf=new PbfWriter();
  pbf.writeMessage(3,(_,layer)=>{
    layer.writeVarintField(15,2);
    layer.writeStringField(1,'building');
    for(let i=0;i<n;i++)layer.writeMessage(2,(_,f)=>{
      const x=100+(i%16)*240,y=100+Math.floor(i/16)*240;
      f.writeVarintField(1,i+1);
      f.writePackedVarint(2,[0,0]);
      f.writeVarintField(3,3);
      f.writePackedVarint(4,[9,zig(x),zig(y),26,zig(90),0,0,zig(90),zig(-90),0,15]);
    });
    layer.writeStringField(3,'render_height');
    layer.writeMessage(4,(_,v)=>v.writeVarintField(5,height));
    layer.writeVarintField(5,4096);
  });
  return gzipSync(pbf.finish());
}
const root=mkdtempSync(join(tmpdir(),'skyline-fill-')),stage=join(root,'stage'),extra=join(root,'extra');
try {
  mkdirSync(join(stage,'map'),{recursive:true});mkdirSync(extra);
  const store=(data,dir=join(stage,'map'))=>{
    const hash=createHash('sha256').update(data).digest('hex').slice(0,24);
    writeFileSync(join(dir,hash+'.bin'),data);
    return [hash,0,data.length];
  };
  const u32=(...values)=>{const b=Buffer.alloc(values.length*4);values.forEach((v,i)=>b.writeUInt32LE(v,i*4));return b;};
  const hex=row=>Buffer.from(row[0],'hex');
  const city=tile(40,30),low=tile(3,20),tower=tile(1,120),small=tile(2,15);
  assert.equal(tileBlocks(city,4203,6089).blocks.length,40);
  assert.equal(tileBlocks(low,4203,6089).blocks.length,3);

  // Page 525-761: one published cell. Its neighbours sit in all three indexes.
  const [cityRow,lowRow,towerRow]=[city,low,tower].map(data=>store(data));
  const old=packCell(4200,6088,tileBlocks(city,4200,6088).blocks);
  const page=store(gzipSync(packPage(525,761,[old])));
  const planet=[[4200,6088,cityRow],[4203,6089,cityRow],[4204,6089,lowRow],[4205,6089,towerRow],[8192,8192,cityRow]]
    .map(([x,y,row])=>[planetId('osm/'+x+'-'+y),row]).sort((a,b)=>a[0]-b[0]);
  const files=[cityRow,lowRow,towerRow];
  const planetRecord=rows=>{
    let end=0;
    const gaps=rows.map(([a])=>{const gap=a-end;end=a+1;return gap;});
    const leaf=store(gzipSync(Buffer.concat([Buffer.from('P53L'),u32(rows.length,files.length),...files.map(hex),
      u32(...gaps,...rows.map(()=>1),...rows.map(([,r])=>files.indexOf(r)),...rows.map(()=>0),...rows.map(([,r])=>r[2]))])));
    return store(gzipSync(Buffer.concat([Buffer.from('P53D'),u32(1,rows[0][0],rows.at(-1)[0]+1,leaf[2]),hex(leaf)])));
  };
  const codes=[[4206*16384+6089,cityRow],[6*2**29+525*16384+761,page]];
  const names=[cityRow,page].sort((a,b)=>a[0]<b[0]?-1:1);
  const survey=store(gzipSync(Buffer.concat([Buffer.from('IWS2'),u32(2,2),...names.map(hex),
    u32(codes[0][0],codes[1][0]-codes[0][0],...codes.map(([,r])=>names.indexOf(r)),0,0,...codes.map(([,r])=>r[2]))])));
  const map={planet53:planetRecord(planet),survey52:survey,'osm/4207-6089':cityRow};
  writeFileSync(join(stage,'map.json'),JSON.stringify(map));
  writeFileSync(join(extra,'pages.json'),JSON.stringify({'osm/4201-6088':store(small,extra)}));
  const before=readdirSync(join(stage,'map')).sort();

  const out=join(root,'out');
  const stats=fillSkyline(stage,out,{supplements:[extra],minBytes:1,blocks:20,tower:80});
  assert.equal(stats.added,6);assert.equal(stats.kept,1);
  assert.equal(stats.pages,2);assert.equal(stats.extended,1);
  assert.deepEqual(readdirSync(join(stage,'map')).sort(),before,'the stage is only read');

  // Read the result as the game does: a direct row hides the survey row.
  const refs=JSON.parse(readFileSync(join(out,'pages.json')));
  const request=async(url,{headers:{Range}})=>{
    const [lo,hi]=Range.slice(6).split('-').map(Number),file=url.pathname.split('/').at(-1);
    const data=readFileSync(join(readdirSync(out).includes(file)?out:join(stage,'map'),file));
    return new Response(data.subarray(lo,hi+1),{status:206,headers:{'Content-Range':`bytes ${lo}-${hi}/${data.length}`}});
  };
  const game=stageReader({...map,...refs},'https://example.test/',request);
  await game.openSurveys();await game.openPlanet();
  const read=async key=>pageCells(gunzipSync(Buffer.from(await game.bytes(key))));
  const cells=await read('skyline52/525-761');
  assert.deepEqual(cells.map(c=>c[0]),[0,1,11,13,14,15],'cell order. The low tile 4204-6089 stays out');
  assert.ok(cells[0].equals(old),'a published cell keeps its bytes');
  assert.equal((await read('skyline52/1024-1024')).length,1);

  // A new planet53 record replaces the staged one.
  const later=join(root,'later');mkdirSync(later);
  writeFileSync(join(later,'planet.json'),JSON.stringify({planet53:planetRecord([...planet,[planetId('osm/16383-8000'),cityRow]].sort((a,b)=>a[0]-b[0]))}));
  const next=join(root,'next');
  fillSkyline(stage,next,{supplements:[later],minBytes:1,blocks:20,tower:80});
  assert.ok('skyline52/2047-1000' in JSON.parse(readFileSync(join(next,'pages.json'))));

  assert.throws(()=>fillSkyline(stage,out,{minBytes:1}),/not empty/);
  assert.throws(()=>fillSkyline(stage,join(stage,'new')),/outside the stage/);
  assert.throws(()=>fillSkyline(stage,join(root,'none'),{supplements:[root]}),/No pages.json/);
  assert.throws(()=>mergeCells([old],[Buffer.from(old)]),/already published/);
} finally {rmSync(root,{recursive:true,force:true});}
console.log('PASS skyline fill');
