import {nativeVector} from './native-areas.js';
import { loadCode } from '../../core/load-code.js';
import {createAtlas} from './world-atlas.js';
import {stageReader} from './stage-reader.js';
import {surveyBytes} from './survey-bytes.js';

// The flight and the visual regression fixture share assets, never controls or a simulation loop.
export async function loadWorldAssets(base, query) {
  const url=name=>new URL(name,base).href;
  const response=await fetch(url('map.json'),{credentials:'omit'});
  if(!response.ok)throw Error('World index unavailable');
  const reader=stageReader(await response.json(),base);
  // An interrupted supplemental download must not disable the regional
  // fields, legacy installations or the complete low-resolution globe.
  if(reader.has('survey52') || reader.has('planet53')) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    try {
      await Promise.all([
        reader.openSurveys(controller.signal).catch(()=>console.warn('[world] detailed survey index unavailable')),
        reader.openPlanet(controller.signal).catch(()=>console.warn('[world] global street index unavailable')),
      ]);
    }
    finally { clearTimeout(timer); }
  }
  const g=globalThis;
  g.irtifaStage={catalog:reader.catalog,libs:url('libs/'),wasm:url('flight.wasm')};
  g.irtifaWorkerURL=globalThis.__GK_COVER__ || url('map-worker.js');
  const streaming=response.headers.get('X-Irtifa-Stream')==='v1';
  g.irtifaWorldLive=streaming && query.get('live')!=='0';
  async function terrain(id,signal){
    if(reader.has(id))return reader.bytes(id,signal);
    if(nativeVector(id)||!streaming||!g.irtifaWorldLive||navigator.onLine===false||
       !/^(?:osm\/\d+-\d+|v1\/(?:4|20)\/\d+\/\d+\.webp|v1\/dem\/\d+\/\d+\.gz)$/.test(id))return null;
    const res=await fetch(url('stream/'+id),{signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(res.status===204)return null;
    if(res.status!==200||Number(res.headers.get('Content-Length'))>6000000)throw Error('Tile unavailable');
    const buf=await res.arrayBuffer();
    return buf.byteLength<=6000000 ? buf : null;
  }
  g.irtifaAtlas=createAtlas(base,reader.has('atlas40/0-0')
    ? (key,signal)=>reader.bytes('atlas40/'+key,signal) : null,
    (key,signal)=>reader.bytes('water42/'+key,signal));
  g.irtifaHasAsset=reader.has;
  g.irtifaTaxi=(id,signal)=>reader.has('taxi/'+id) ? reader.bytes('taxi/'+id,signal) : null;
  g.irtifaSurface=surveyBytes(terrain,reader.has);
  g.irtifaVector=(id,signal)=>terrain('osm/'+id,signal);
  g.irtifaInset=(id,signal)=>reader.bytes('photo/'+id+(id==='paris'?'.jpg':'.webp'),signal);
  g.irtifaStone=id=>url(id+'.jpg');
  g.irtifaEarth=url('earth.webp');
  return streaming;
}

let pending;
export function prepareWorldData() {
  if (!pending) pending = loadGameData().catch(e => { pending = null; throw e; });
  return pending;
}

async function loadGameData() {
  const base = new URL('/js/dunya-2712-v1/', document.baseURI);
  await loadWorldAssets(base, new URLSearchParams(location.search));
  const [{configureWidths}, {regionalWidths}] = await Promise.all([
    loadCode(() => import('./catalog.js')), loadCode(() => import('./widths.js')),
  ]);
  try {
    const r = await fetch(new URL('data/tr/airfields.json', base), {credentials:'omit'});
    if (r.ok) configureWidths(regionalWidths((await r.json()).airfields));
  } catch { /* global runway measurements remain usable */ }
}
