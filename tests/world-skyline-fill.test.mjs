// A stage with direct, survey52 and planet53 rows, and a skyline that lacks some of them.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync } from 'node:fs';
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
function tile(n,height,source) {
  const pbf=new PbfWriter();
  pbf.writeMessage(3,(_,layer)=>{
    layer.writeVarintField(15,2);
    layer.writeStringField(1,'building');
    for(let i=0;i<n;i++)layer.writeMessage(2,(_,f)=>{
      const x=100+(i%16)*240,y=100+Math.floor(i/16)*240;
      f.writeVarintField(1,i+1);
      f.writePackedVarint(2,source?[0,0,1,1]:[0,0]);
      f.writeVarintField(3,3);
      f.writePackedVarint(4,[9,zig(x),zig(y),26,zig(90),0,0,zig(90),zig(-90),0,15]);
    });
    layer.writeStringField(3,'render_height');
    if(source)layer.writeStringField(3,'source');
    layer.writeMessage(4,(_,v)=>v.writeVarintField(5,height));
    if(source)layer.writeMessage(4,(_,v)=>v.writeStringField(1,source));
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
  // One block holds them all, so every row has an offset.
  const [block]=store(Buffer.concat([low,city,tower]));
  const lowRow=[block,0,low.length],cityRow=[block,low.length,city.length],towerRow=[block,low.length+city.length,tower.length];
  const old=packCell(4200,6088,tileBlocks(city,4200,6088).blocks);
  const pageRow=cells=>{const raw=gzipSync(packPage(525,761,cells)),[hash]=store(Buffer.concat([low,raw]));return [hash,low.length,raw.length];};
  const page=pageRow([old]);
  const planet=[[4200,6088,cityRow],[4203,6089,cityRow],[4204,6089,lowRow],[4205,6089,towerRow],[4206,6089,lowRow],[4207,6089,lowRow],[8192,8192,cityRow]]
    .map(([x,y,row])=>[planetId('osm/'+x+'-'+y),row]).sort((a,b)=>a[0]-b[0]);
  const sorted=rows=>rows.toSorted((a,b)=>a[0]-b[0]);
  // One leaf for each group of [address, row, run].
  const planetRecord=(...groups)=>{
    const top=groups.map(rows=>{
      const files=[...new Set(rows.map(([,r])=>r[0]))];
      let end=0;
      const gaps=rows.map(([a,,run=1])=>{const gap=a-end;end=a+run;return gap;});
      const leaf=store(gzipSync(Buffer.concat([Buffer.from('P53L'),u32(rows.length,files.length),...files.map(f=>Buffer.from(f,'hex')),
        u32(...gaps,...rows.map(([,,run=1])=>run),...rows.map(([,r])=>files.indexOf(r[0])),...rows.map(([,r])=>r[1]),...rows.map(([,r])=>r[2]))])));
      return Buffer.concat([u32(rows[0][0],end,leaf[2]),hex(leaf)]);
    });
    return store(gzipSync(Buffer.concat([Buffer.from('P53D'),u32(top.length),...top])));
  };
  const codes=[[4206*16384+6089,cityRow],[4207*16384+6089,lowRow],[6*2**29+525*16384+761,page]];
  const names=[block,page[0]].sort();
  const survey=store(gzipSync(Buffer.concat([Buffer.from('IWS2'),u32(codes.length,2),...names.map(f=>Buffer.from(f,'hex')),
    u32(...codes.map(([c],i)=>c-(codes[i-1]?.[0]??0)),...codes.map(([,r])=>names.indexOf(r[0])),...codes.map(([,r])=>r[1]),...codes.map(([,r])=>r[2]))])));
  const map={planet53:planetRecord(planet.slice(0,-1),planet.slice(-1)),survey52:survey,'osm/4207-6089':cityRow};
  writeFileSync(join(stage,'map.json'),JSON.stringify(map));
  writeFileSync(join(extra,'pages.json'),JSON.stringify({'osm/4201-6088':store(small,extra)}));
  const snapshot=()=>['map.json',...readdirSync(join(stage,'map')).sort().map(f=>'map/'+f)].map(f=>[f,createHash('sha256').update(readFileSync(join(stage,f))).digest('hex')]);
  const before=snapshot();

  const out=join(root,'out');
  const stats=fillSkyline(stage,out,{supplements:[extra],minBytes:1,blocks:20,tower:80});
  assert.equal(stats.added,6);assert.equal(stats.kept,1);
  assert.equal(stats.pages,2);assert.equal(stats.extended,1);
  assert.deepEqual(snapshot(),before,'the stage is only read');
  assert.equal(JSON.parse(readFileSync(join(out,'source.json'))).additional,undefined);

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
  // 4206 and 4207 are also small planet tiles, 4207 a small survey tile too. The
  // survey wins over the planet, the direct row over both.
  assert.equal(cells[4].readUInt16LE(1),40);assert.equal(cells[5].readUInt16LE(1),40);
  assert.equal((await read('skyline52/1024-1024')).length,1);

  // Runs of a new supplement folder, and what the game would then read.
  let folders=0;
  const supplement=files=>{
    const dir=join(root,'extra'+ ++folders);mkdirSync(dir);
    for(const [name,data] of Object.entries(files))writeFileSync(join(dir,name),JSON.stringify(data));
    return dir;
  };
  const fill=(files,options={})=>{
    const dir=join(root,'next'+ ++folders);
    const stats=fillSkyline(stage,dir,{supplements:[supplement(files)],minBytes:1,blocks:20,tower:80,...options});
    const refs=JSON.parse(readFileSync(join(dir,'pages.json')));
    const page=key=>pageCells(gunzipSync(readFileSync(join(dir,refs[key][0]+'.bin')).subarray(refs[key][1],refs[key][1]+refs[key][2])));
    return {stats,refs,page,source:JSON.parse(readFileSync(join(dir,'source.json')))};
  };
  // A new planet53 record replaces the staged one. A run shares one payload.
  // The game draws its own Istanbul, whatever the record holds.
  const far=[planetId('osm/16383-8000'),cityRow],own=[planetId('osm/9500-6130'),cityRow];
  const run=[planetId('osm/8192-8192')+4,towerRow,3];
  const more=fill({'planet.json':{planet53:planetRecord(sorted([...planet,far,own,run]))}});
  assert.ok('skyline52/2047-1000' in more.refs);
  assert.ok(!('skyline52/1187-766' in more.refs));
  assert.equal(more.page('skyline52/1024-1024').length,4);
  // Size limits apply before a tile is opened, but not to a supplement's own.
  assert.equal(fill({'pages.json':{'osm/4300-6088':lowRow}},{minBytes:1e6}).stats.added,1);
  // An earlier result is a supplement too, if it holds every published cell.
  const second=packCell(4201,6088,tileBlocks(small,4201,6088).blocks);
  assert.equal(fill({'pages.json':{'skyline52/525-761':pageRow([old,second])}}).stats.kept,2);
  assert.throws(()=>fill({'pages.json':{'skyline52/525-761':pageRow([second])}}),/loses or changes a published cell/);
  // Ranks belong to one tile. A new tile under a published cell needs a rebuild.
  const taller=store(tile(40,60)),swap=planet.map(([id,row])=>[id,id===planetId('osm/4200-6088')?taller:row]);
  for(const files of [{'pages.json':{'osm/4200-6088':taller}},{'planet.json':{planet53:planetRecord(swap)}},
    {'planet.json':{planet53:planetRecord(planet.filter(([id])=>id!==planetId('osm/4200-6088')))}}])
    assert.throws(()=>fill(files),/another tile now.*4200-6088/);
  const again=fill({'planet.json':{planet53:planetRecord(swap)}},{rebuild:true,minBytes:1e6,blocks:50});
  assert.equal(again.stats.rebuilt,1);assert.equal(again.stats.added,0);
  assert.ok(again.page('skyline52/525-761')[0].equals(packCell(4200,6088,tileBlocks(tile(40,60),4200,6088).blocks)));
  assert.deepEqual(again.source.removed,[]);
  // A supplement page that lacks a published cell, or a tile without buildings.
  const back=fill({'pages.json':{'osm/4201-6088':store(small),'skyline52/525-761':pageRow([second])}},{rebuild:true,minBytes:1e6});
  assert.deepEqual(back.page('skyline52/525-761').map(c=>c[0]),[0,1]);
  assert.throws(()=>fill({'pages.json':{'skyline52/525-761':pageRow([second])}},{rebuild:true}),/no tile: 4201-6088/);
  const changed=Buffer.from(old);changed[10]^=1;
  assert.throws(()=>fill({'pages.json':{'skyline52/525-761':pageRow([changed])}}),/loses or changes a published cell/);
  const bare=fill({'pages.json':{'osm/4200-6088':store(tile(1,5))}},{rebuild:true,minBytes:1e6});
  assert.deepEqual(bare.source.removed,['skyline52/525-761']);
  assert.equal(bare.stats.emptied,1);assert.deepEqual(bare.refs,{});
  assert.throws(()=>fill({'pages.json':{'osm/16390-6088':cityRow}}),/Invalid archive key/);
  // Credits cover the cells that a rewritten page already had.
  const credited=store(tile(40,30,'Microsoft Global ML Building Footprints'));
  assert.ok(more.source.additional===undefined&&more.source.supplements[0]['planet.json']);
  {
    const kept=packCell(4300,6088,tileBlocks(tile(40,30,'Microsoft Global ML Building Footprints'),4300,6088).blocks);
    const raw=gzipSync(packPage(537,761,[kept]));
    const result=fill({'pages.json':{'osm/4300-6088':credited,'osm/4301-6088':cityRow,'skyline52/537-761':store(raw)}});
    assert.equal(result.source.additional.length,1);
  }

  assert.throws(()=>fillSkyline(stage,out,{minBytes:1}),/not empty/);
  assert.throws(()=>fillSkyline(stage,join(stage,'new')),/outside the stage/);
  assert.throws(()=>fillSkyline(stage,join(stage,'a','b')),/outside the stage/);
  assert.ok(!readdirSync(stage).includes('a'));
  symlinkSync(stage,join(root,'link'));
  assert.throws(()=>fillSkyline(stage,join(root,'link','new')),/outside the stage/);
  assert.throws(()=>fillSkyline(stage,join(root,'none'),{supplements:[root]}),/No pages.json/);
  assert.throws(()=>mergeCells([old],[Buffer.from(old)]),/already published/);
} finally {rmSync(root,{recursive:true,force:true});}
console.log('PASS skyline fill');
