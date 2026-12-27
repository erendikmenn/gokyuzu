import {createAtlas} from './world-atlas.js';
import {stageReader} from './stage-reader.js';
const notice=document.getElementById('notice');
async function boot(){
  const base=new URL('./',document.baseURI);
  const url=name=>new URL(name,base).href;
  const query=new URLSearchParams(location.search);
  const defaults={map:'world',experimental:'1',worldSurface:'1',runway:'1',catalog:'1',widebody:'1',telemetry:'0'};
  for(const [key,val] of Object.entries(defaults))query.set(key,val);
  if(!query.has('route'))query.set('route','bosphorus');
  if(!query.has('view'))query.set('view','terrain');
  history.replaceState(null,'','?'+query.toString()+location.hash);
  const response=await fetch(url('map.json'),{credentials:'omit'});
  if(!response.ok)throw Error('World index unavailable');
  const reader=stageReader(await response.json(),base);
  const g=globalThis;
  g.irtifaStage={catalog:reader.catalog,libs:url('libs/'),wasm:url('flight.wasm')};
  g.irtifaWorkerURL=url('map-worker.js');
  const streaming=response.headers.get('X-Irtifa-Stream')==='v1';
  g.irtifaWorldLive=streaming && query.get('live')!=='0';
  if(!streaming)document.getElementById('live-tiles').style.setProperty('display','none','important');
  async function terrain(id,signal){
    if(reader.has(id))return reader.bytes(id,signal);
    if(!streaming||!g.irtifaWorldLive||navigator.onLine===false||
       !/^(?:osm\/\d+-\d+|v1\/(?:4|20)\/\d+\/\d+\.webp|v1\/dem\/\d+\/\d+\.gz)$/.test(id))return null;
    const res=await fetch(url('stream/'+id),{signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(res.status===204)return null;
    if(res.status!==200||Number(res.headers.get('Content-Length'))>6000000)throw Error('Tile unavailable');
    const buf=await res.arrayBuffer();
    return buf.byteLength<=6000000 ? buf : null;
  }
  g.irtifaAtlas=createAtlas();
  g.irtifaHasAsset=reader.has;
  g.irtifaSurface=terrain;
  g.irtifaVector=(id,signal)=>terrain('osm/'+id,signal);
  g.irtifaInset=(id,signal)=>reader.bytes('photo/'+id+'.webp',signal);
  g.irtifaStone=id=>url(id+'.jpg');
  g.irtifaEarth=url('earth.webp');
  g.irtifaCockpit=async()=>{
    const res=await fetch(url('assets/aircraft/a350/a350_cockpit.glb'),{credentials:'omit'});
    if(!res.ok)throw Error('A350 cockpit');
    return res.arrayBuffer();
  };
  g.irtifaCockpit.draco=url('libs/draco/gltf/');
  const {start}=await import('./demo.js');
  await start();
  notice.hidden=true;
}
boot().catch(error=>{
  notice.textContent='Dünya haritası açılamadı. Bağlantını kontrol edip yeniden dene.';
  console.error(error);
});
