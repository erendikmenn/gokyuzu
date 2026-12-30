// Mapzen zoom 6, resampled to shared nodes on a geographic grid. Keep
// outstanding reads separate from resident data; one abort must not cancel
// other 1-degree cells in the same 5-degree page.
import { DataUtils, DataTexture, HalfFloatType, RedFormat, Vector3 } from 'three';
const edge=451, count=90, side=count+1;
const metres=Uint16Array.from({length:256},(_,i)=>DataUtils.toHalfFloat(9000*(i/255)**2));

export function regionalHeights(fetchPage, life) {
  const pages=new Map();
  async function read(key) {
    const bytes=await fetchPage(key,life);
    if (!bytes || life.aborted) return null;
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=new Uint8Array(await new Response(stream).arrayBuffer());
    if (data.length!==edge*edge) throw Error('Regional elevation size');
    return data;
  }
  async function cell({x,y},signal) {
    // Low zoom bare-earth data can be the bed beneath an ice sheet.
    // Keep our surface-height overview in Antarctica and around Greenland.
    // A higher-priority local Copernicus grid still wins in these regions.
    if (signal.aborted || life.aborted || y<5 || y>=150 ||
        (y<31 && x>=105 && x<170)) return null;
    const key='relief42/'+Math.floor(x/5)+'-'+Math.floor(y/5);
    let p=pages.get(key);
    if (p) pages.delete(key);
    else {
      if (pages.size>=4) pages.delete(pages.keys().next().value);
      p={};
      p.ready=read(key).then(grid=>p.grid=grid).catch(error=>{
        if (pages.get(key)===p) pages.delete(key);
        throw error;
      });
    }
    pages.set(key,p);
    const grid=await p.ready;
    if (!grid || signal.aborted || life.aborted) return null;
    const data=new Uint16Array(side*side);
    let k=(x%5)*count+(y%5)*count*edge;
    for(let j=0;j<side;j++,k+=edge)
      for(let i=0;i<side;i++) data[j*side+i]=metres[grid[k+i]];
    return { block:data.buffer, regional:true, close(){} };
  }
  // Synchronous lookup only. Never initiate another request for the
  // overview and never use a polar bedrock page as the ice surface.
  cell.resident=(x,y)=>!life.aborted && pages.get('relief42/'+x+'-'+y)?.grid;
  return cell;
}

// Before the global survey arrives, one cached 5° page can supply the
// shared base under the higher detail 1° slots. EGLL is a typical case:
// the aircraft's 91×91 patch ends at -1°, but the other four degrees are
// already decoded, including the exact same boundary and the approach.
// At most one ~397 KiB R16F texture, only during a delayed cruise start.
export function regionalBase(u,reader,renderer) {
  const page=new Vector3(-1,-1,0);
  u.uRegionalBase={value:page};
  u.uRegionalGrid={value:null};
  let texture;
  function release(){
    texture?.dispose();
    texture=null;
    page.set(-1,-1,0);
    u.uRegionalGrid.value=null;
  }
  function update(p,dt) {
    if(!reader || (!texture && (!(p.altitudeM>=2500) || u.uGlobalFade.value>0)))return;
    const x=Math.floor((p.lon+180)/5), y=Math.floor((90-p.lat)/5);

    // A five-degree page crossing the Greenland cutoff at 31° cannot
    // be trusted over the ice, even if its southern degrees are cached.
    if(!texture && y>=1 && y<30 && !(y<7 && x>=21 && x<34)) {
      const raw=reader.resident(x,y);
      if(!raw)return;
      const values=new Uint16Array(raw.length);
      for(let i=0;i<raw.length;i++)values[i]=metres[raw[i]];
      texture=new DataTexture(values,edge,edge,RedFormat,HalfFloatType);
      texture.needsUpdate=true;
      renderer.initTexture(texture);
      u.uRegionalGrid.value=texture;
      page.set(x*5,y*5,0);
    }
    if(!texture)return;
    if(u.uGlobalFade.value===1 || x*5!==page.x || y*5!==page.y) {
      page.z-=dt*.74;
      if(page.z<=0)release();
    } else page.z=Math.min(1,page.z+dt*.74);
  }
  return {update,dispose:release};
}
