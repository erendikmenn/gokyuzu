import { loadCode } from '../../core/load-code.js';
import {loadWorldAssets} from './game-data.js';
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
  const streaming = await loadWorldAssets(base,query);
  if(!streaming)document.getElementById('live-tiles').style.setProperty('display','none','important');
  const g=globalThis;
  g.irtifaCockpit=async()=>{
    const res=await fetch(url('assets/aircraft/a350/a350_cockpit.glb'),{credentials:'omit'});
    if(!res.ok)throw Error('A350 cockpit');
    return res.arrayBuffer();
  };
  g.irtifaCockpit.draco=url('libs/draco/gltf/');
  const {start}=await loadCode(() => import('./demo.js'));
  await start();
  notice.hidden=true;
}
boot().catch(error=>{
  notice.textContent='Dünya haritası açılamadı. Bağlantını kontrol edip yeniden dene.';
  console.error(error);
});
