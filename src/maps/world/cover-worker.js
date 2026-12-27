import {airportGeometry} from './airport-geometry.js';
import {parseLayout} from './building-layout.js';
import {cityGeometry} from './city-geometry.js';
import {paintLamps} from './night-paint.js';
import {paintSurface} from './surface-paint.js';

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
    const bytes=await vectorData(job,controller.signal);
    if (!bytes || controller.signal.aborted) throw Error('No surface');
    if (!canvas || canvas.width!==size) canvas=new OffscreenCanvas(size,size);
    // Render on a CPU-backed surface. Passing a GPU-backed ImageBitmap to
    // texSubImage3D can synchronously stall the game thread on D3D11.
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.reset();
    const counts=(job.night ? paintLamps : paintSurface)(c,bytes,job);
    const rgba=c.getImageData(0,0,size,size).data.buffer;
    let city,airport;
    if(job.airport) {
      try { airport=airportGeometry(bytes,job); } catch { counts.airportFailed=true; }
    }
    if (job.city) {
      try { city=cityGeometry(bytes,job); } catch { counts.cityFailed=true; }
    }
    if(job.layout && city) {
      try {
        const csv=new Blob([job.layout]).stream().pipeThrough(new DecompressionStream('gzip'));
        const rows=parseLayout(await new Response(csv).text());
        city.houses=rows.subarray(0,Math.max(0,(size>512?2000:600)-city.anchors.length/3)*8);
      } catch { counts.layoutFailed=true; }
    }
    self.postMessage({id,rgba,counts,city,airport},[rgba,...Object.values(city || {}).map(a=>a.buffer)]);
  } catch {
    self.postMessage({id,failed:!job.bytes});
  } finally { clearTimeout(timer);jobs.delete(id); }
};
