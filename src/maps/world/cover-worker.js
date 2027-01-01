// Turn vector tiles into transferable cover, shoreline, city and airport buffers.
import {coastField,lakeField} from './coast-field.js';
import {beachContacts,wetContacts,pierContacts} from './coast-contact.js';
import {airportGeometry} from './airport-geometry.js';
import {bridgeGeometry} from './bridge-geometry.js';
import {cityGeometry} from './city-geometry.js';
import {paintLamps} from './night-paint.js';
import {surveyCover,coverTile,featherTrees} from './survey-cover.js';
import {decodeHeights} from './survey-heights.js';

let canvas, source, tiles;
const jobs=new Map();
async function vectorData(job,signal) {
  if (job.bytes) {
    const block=new Blob([job.bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(block).arrayBuffer();
  }
  // Resolve only OpenFreeMap’s versioned planet tiles. Never forward cookies.
  const fetchData=path=>fetch(path,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if (!source) {
    tiles ??= fetch('https://tiles.openfreemap.org/planet',{signal:AbortSignal.timeout(7500),credentials:'omit',referrerPolicy:'no-referrer'})
      .then(r=>r.json()).then(meta=>meta.tiles[0]).finally(()=>{tiles=null;});
    const provider=await tiles;
    if (!/^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(provider)) throw Error('Unknown vector provider');
    source=provider;
  }
  const res=await fetchData(source.replace('{z}',job.z).replace('{x}',job.x).replace('{y}',job.y));
  if (!res.ok || res.status===204) return null;
  const bytes=await res.arrayBuffer();
  return bytes.byteLength && bytes.byteLength<6000000 ? bytes : null;
}
self.onmessage=async ({data:job})=>{
  const {id,size}=job;
  if (job.cancel) { jobs.get(id)?.abort();return; }
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),11500);
  jobs.set(id,controller);
  try {
    if (job.height) {
      const height=await decodeHeights(job.bytes);
      if(!controller.signal.aborted)self.postMessage({id,height},[height]);
      return;
    }
    const bytes=await vectorData(job,controller.signal);
    if (!bytes || controller.signal.aborted) throw Error('No surface');
    if (!canvas || canvas.width!==size) canvas=new OffscreenCanvas(size,size);
    // Render on a CPU-backed surface. Passing a GPU-backed ImageBitmap to
    // texSubImage3D can synchronously stall the game thread on D3D11.
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.reset();
    // Generate the elevated deck before committing the street field.
    // A complete plan and the underlying street share this message.
    const coverage={};
    const tile=coverTile(bytes);
    let city,airport,bridges,counts,rgba,pier;
    if(job.bridges) {
      try { bridges=bridgeGeometry(bytes,job,coverage); } catch { coverage.failed=true; }
    }
    if(job.night) {
      // MVT ways extend across each tile. Preserve a one-pixel gutter
      // for the same filtered sample on both sides of the seam.
      c.fillStyle='#000';c.fillRect(0,0,size,size);
      c.translate(1,1);
      counts=paintLamps(c,tile,{...job,size:size-2});
      rgba=c.getImageData(0,0,size,size).data.buffer;
      if(counts.pier)pier=pierContacts(rgba,true);
    } else ({counts,rgba,pier}=surveyCover(c,tile,job,coverage.complete));
    if(coverage.failed)counts.bridgeFailed=true;
    // The catalogue and the cover worker race on a cold free flight.
    // Preserve aeroways in the bounded city slot even if the nearest
    // airport has not mounted yet. Ordinary tiles pay only a layer lookup.
    if(job.airport || (job.city && tile.layers.aeroway)) {
      try { airport=airportGeometry(bytes,job); } catch { counts.airportFailed=true; }
    }
    if (job.city) {
      try { city=cityGeometry(bytes,job,rgba); } catch { counts.cityFailed=true; }
      if(job.openEdges && city?.trees) {
        const trees=featherTrees(city.trees,job,tile.layers.landcover);
        if(trees)city.trees=trees;
        else delete city.trees;
      }
    }
    const transfer=[rgba];
    let coast,beach;
    if(counts.shore) {
      try {
        coast=coastField(rgba,size,tile.layers.landcover,tile.layers.water,job.night);
        beach=beachContacts(coast,rgba,size,job.night);
      } catch { coast=null;counts.coastFailed=true; }
    } else if(!job.night) {
      try { coast=lakeField(tile.layers.water); } catch {}
      if(coast)counts.lake=1;
    }
    const wet=(tile.layers.water?.length || tile.layers.waterway?.length) && wetContacts(rgba,job.night);
    if(pier)transfer.push(pier.buffer);
    if(wet?.buffer)transfer.push(wet.buffer);
    if(coast)transfer.push(coast.buffer);
    if(beach)transfer.push(beach.buffer);
    for(const plan of [city,bridges])if(plan)for(const a of Object.values(plan))transfer.push(a.buffer);
    self.postMessage({id,rgba,counts,coast,beach,wet,pier,city,airport,bridges},transfer);
  } catch {
    self.postMessage({id,failed:job.height || !job.bytes});
  } finally { clearTimeout(timer);jobs.delete(id); }
};
