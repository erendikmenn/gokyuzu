// Run the real cover worker (gzip, parsing and postMessage transfer). The
// raster API is a CPU stub; this exercises vector delivery, not pixel output.
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { once } from 'node:events';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { PbfWriter } from 'pbf';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';

function vectorTile(envelope=false,frontage,offset) {
  const writer = new PbfWriter();
  function layer(name,features) {
    writer.writeMessage(3,(_,l)=>{
      l.writeVarintField(15,2);
      l.writeStringField(1,name);
      l.writeVarintField(5,4096);
      const keys = ['class','ref','render_height','render_min_height','hide_3d','brunnel','layer','level'];
      for (const key of keys) l.writeStringField(3,key);
      let value = 0;
      for (const [props,type,points] of features) {
        const tags = [];
        for (const [key,v] of Object.entries(props)) {
          l.writeMessage(4,(_,field)=>typeof v === 'boolean' ?
            field.writeBooleanField(7,v) : field.writeStringField(1,String(v)));
          tags.push(keys.indexOf(key),value++);
        }
        l.writeMessage(2,(_,f)=>{
          f.writePackedVarint(2,tags);
          f.writeVarintField(3,type);
          let x=0, y=0;
          const commands = [], zig = v=>(v<<1)^(v>>31);
          for (const [i,[u,v]] of points.entries()) {
            if (!i) commands.push(9);
            if (i===1) commands.push(((points.length-1)<<3)|2);
            commands.push(zig(u-x),zig(v-y));
            x=u; y=v;
          }
          if (type===3) commands.push(15);
          f.writePackedVarint(4,commands);
        });
      }
    });
  }
  if (frontage==='bridge') {
    const {height=26,y=1900,x=1700,brunnel='bridge',level=7,layer:grade=2}=offset;
    layer('aeroway',[
      [{class:'gate'},1,[[1700,2180]]],
      [{class:'taxiway',ref:'B7'},2,[[300,y],[3200,y]]],
    ]);
    layer('building',[[{render_height:height},3,[[1680,1680],[1720,1680],[1720,2150],[1680,2150]]]]);
    if (envelope) layer('transportation',[
      [{class:'path',brunnel,layer:grade,level},2,[[x,1750],[x,2100]]],
    ]);
    return writer.finish();
  }
  if (frontage) {
    const rect=(x,y,w,d)=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d]];
    layer('aeroway',[
      ...(envelope ? [[{class:'aerodrome'},3,rect(450,180,2000,1800)]] : []),
      [{class:frontage},3,rect(50,972,845,650)],
      ...(offset==null ? [] : [[{class:'taxiway'},2,[[285,970+offset],[2170,970+offset]]]]),
    ]);
    layer('building',[
      [{render_height:14},3,rect(540,800,270,170)],
      [{render_height:15},3,rect(100,800,280,170)], // outside airport
      [{render_height:11},3,rect(1040,800,350,170)], // not on apron
      [{render_height:8},3,rect(842,950,18,20)], // small kiosk
      [{render_height:30,render_min_height:12},3,rect(540,800,270,170)],
    ]);
    return writer.finish();
  }
  const hall = [[820,1200],[1510,1200],[1510,1360],[820,1360]];
  layer('aeroway',[
    ...(envelope ? [
      [{class:'aerodrome'},3,[[12,12],[1850,12],[1850,2100],[12,2100]]],
      [{class:'gate'},1,[[1330,1380]]],
      [{class:'gate'},1,[[1180,1380]]],
    ] : []),
    [{class:'gate',ref:'A5'},1,[[1050,1380]]],
    [{class:'gate',ref:'X2'},1,[[4096,3000]]],
    [{class:'taxiway',ref:'B12'},2,[[-22,1680],[1500,1680],[4200,1680]]],
    [{class:'taxiway',ref:'!@!!'},2,[[245,1880],[1500,1880]]],
    [{class:'taxiway',ref:'K'},2,[[1500,1880],[245,1880]]],
    [{class:'taxiway'},2,[[4200,1680],[1500,1680],[-22,1680]]],
    [{class:'taxiway'},2,[[4200,1680],[1500,1679],[-22,1680]]],
    [{class:'runway',ref:'09/27'},2,[[40,10],[4080,10]]],
    [{class:'apron'},3,[[102,1370],[1840,1370],[1840,1950],[102,1950]]],
    [{class:'apron',ref:'B'},3,[[102,1370],[1840,1370],[1840,1950],[102,1950]]],
    [{class:'apron'},3,[[102,1370],[210,1370],[210,1380],[102,1380]]],
  ]);
  layer('building',[
    ...(envelope ? [
      // Complete pier plus interior 3D part. Another large, inset core
      // sits 135 m from three gates, a third lies outside the airport.
      [{hide_3d:true,render_height:5},3,[[780,1180],[1560,1180],[1560,1370],[780,1370]]],
      [{render_height:5},3,[[800,860],[1580,860],[1580,1154],[800,1154]]],
      [{render_height:5},3,[[975,1540],[3200,1540],[3200,1860],[975,1860]]],
    ] : []),
    [{render_height:5},3,hall],
    [{render_height:19},3,hall],
    [{render_height:28,render_min_height:23},3,hall],
    [{render_height:52},3,[[1980,3000],[3700,3000],[3700,3120],[1980,3120]]],
  ]);
  return writer.finish();
}

if (!isMainThread) {
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} addPath() {} };
  globalThis.DOMMatrix = class { translate() { return this; } rotate() { return this; } };
  globalThis.OffscreenCanvas = class {
    constructor(width,height) { Object.assign(this,{width,height}); }
    getContext() {
      const pixels = (w,h) => ({data:new Uint8ClampedArray(w*h*4)});
      const c = {createImageData:pixels, getImageData:()=>pixels(this.width,this.height),
        createPattern:()=>({setTransform(){}}), createLinearGradient:()=>({addColorStop(){}})};
      return new Proxy(c,{get:(target,key)=>target[key] ?? (()=>{})});
    }
  };
  globalThis.self = {postMessage:(data,list)=>parentPort.postMessage(data,list)};
  await import('../src/maps/world/cover-worker.js');
  parentPort.on('message',data=>self.onmessage({data}));
} else {
  const worker = new Worker(new URL(import.meta.url));
  try {
    const input = vectorTile();
    for (const size of [512,768]) {
      const job = {x:8192,y:8192,z:14,lat:-.0109863,airport:true,city:true,id:size,size,night:size===512};
      const overpass=airportGeometry(vectorTile(true,'bridge',{}),job);
      assert.ok(overpass.spans?.[0],'an elevated walkway crosses the taxiway inside the terminal');
      for (const options of [null,{height:19},{brunnel:'tunnel'},{layer:0},{level:0},{x:1725},{y:2170}]) {
        const missing=airportGeometry(vectorTile(!!options,'bridge',options||{}),job);
        assert.equal(missing.spans,undefined,'no inferred deck '+JSON.stringify(options));
        assert.equal(missing.buildings.length,1);
      }
      const face=airportGeometry(vectorTile(true,'apron'),job);
      assert.equal(face.buildings?.length,1,'only a full outline facing an airport apron');
      assert.equal(face.buildings[0][0],14);
      assert.deepEqual(face.ribbed,[0]);
      assert.deepEqual(face.gates,[],'a plain hall cannot generate a gate');
      assert.ok(!airportGeometry(vectorTile(false,'apron'),job).buildings?.length);
      assert.ok(!airportGeometry(vectorTile(true,'taxiway'),job).buildings?.length);
      for (const offset of [-48,20,26]) {
        const tile=airportGeometry(vectorTile(true,'apron',offset),job);
        assert.equal(tile.taxi.length,1,'retain the ground path into a shed');
        assert.equal(tile.buildings.length,offset===26?1:0,'respect the 26 metre taxi strip including its middle');
      }
      const pier = airportGeometry(vectorTile(true), job);
      assert.equal(pier.buildings.length,2,'reconstruct terminal core and entire pier once');
      assert.deepEqual(pier.estimated,[true,true]);
      assert.equal(pier.covered.length,2,'retain city ownership of the overlapping interior part');
      assert.ok(pier.buildings.some(([,outline])=>outline.includes(1560)));
      const direct = airportGeometry(input,job);
      const bytes = Uint8Array.from(gzipSync(input)).buffer;
      worker.postMessage({...job,bytes},[bytes]);
      const [reply] = await once(worker,'message');
      assert.equal(reply.rgba?.byteLength,4*size*size);
      assert.ok(reply.city?.pos.length);
      assert.deepEqual(reply.airport,direct,'the cover worker delivers the same local vectors');
      // A cold overflight asks for the central city tile before the
      // airport catalogue has discovered its field. That slot remains
      // resident while the field catches up, including at night.
      const early = Uint8Array.from(gzipSync(input)).buffer;
      worker.postMessage({...job,id:size+1,airport:false,bytes:early},[early]);
      const [cold] = await once(worker,'message');
      assert.deepEqual(cold.airport,direct,'keep aeroways for a late field in a loaded city tile');
      assert.ok(cold.city?.pos.length);
      const {taxi,apron,taxiRefs,buildings,gates} = reply.airport;
      assert.equal(taxi.length,5,'leave every path and omit the runway');
      assert.deepEqual(reply.airport.omitTaxi,[1,3],'only paint the labelled copy of a coincident path');
      assert.equal(apron.length,2,'skip only the coincident apron copy, even if the reference differs');
      assert.equal(Math.max(...apron[1][0]),1380);
      assert.deepEqual(taxiRefs,['B12','','K','','']);
      assert.deepEqual(gates,[[1050,1380,'A5']],'no second reference from the tile margin');
      assert.equal(buildings.length,1,'exclude distant blocks, raised parts and the duplicate low outline');
      assert.equal(buildings[0][0],19);
      assert.deepEqual(reply.airport.estimated,[false],'keep measured heights distinct from area estimates');
      assert.ok(buildings[0][1] instanceof Float32Array);
      assert.equal(Math.max(...buildings[0][1]),1510);
    }
    console.log('PASS compact and full cover worker, airport-only footprints, verified refs and clone safety');
    const {available,directory,tiles}=await import('./world-airfield-archive.mjs');
    if (available) for (const icao of ['SBGR','KJFK','EGLL','LFPG','KORD','VHHH']) {
      const source=[...tiles(await directory.get(icao))];
      let completed=0, buildings=0, lines=0;
      for (const size of [768,512]) for (const t of source) {
        const job={...t,size,id:size+'-'+t.key,airport:true,city:true,night:size===512};
        const direct=airportGeometry(gunzipSync(t.bytes),job);
        if (!direct) continue;
        const bytes=Uint8Array.from(t.bytes).buffer;
        worker.postMessage({...job,bytes},[bytes]);
        const [reply]=await once(worker,'message');
        const stamp=icao+' '+job.id;
        assert.equal(reply.id,job.id);
        assert.equal(reply.rgba?.byteLength,4*size*size,stamp+' raster failed');
        assert.ok(!reply.counts.airportFailed && !reply.counts.cityFailed,stamp+' worker decode');
        assert.ok(isDeepStrictEqual(reply.airport,direct),stamp+' worker lost survey data');
        assert.equal(direct.taxi.length,direct.taxiRefs.length);
        if (direct.buildings) {
          assert.equal(direct.anchors.length,2*direct.buildings.length);
          buildings+=direct.buildings.length;
        }
        lines+=direct.taxi.length;
        completed++;
      }
      assert.ok(buildings>0 && lines>100 && completed>=4,icao+' archiving coverage');
      console.log('PASS',icao,completed,'z14 jobs,',buildings,'footprints,',lines,'polylines');
    }
  } finally {
    await worker.terminate();
  }
}
