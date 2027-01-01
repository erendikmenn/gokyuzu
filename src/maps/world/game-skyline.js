import { readSkyline,skylinePlan,skylineMesh,pageSpan,skylineRanks,skylineWhole } from './skyline.js';
import { streamTiles } from './surface-stream.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>x*x*(3-2*x);

// The far layer is the next part of the same city, never a second copy of
// the nearby buildings. Its footprint is radial even when a sharp turn
// requests an entirely different leading row of z14 vector tiles.
export function skylineCount(count,range,radius) {
  if(range>=radius||radius<=0)return 0;
  const t=clamp((range/radius-.22)/.78);
  return Math.round(count*(1-smooth(t)));
}

export function gameSkyline(install,remove,stats) {
  const pages=new Map(),mounted=new Map(),nearby=new Map();
  const stream=streamTiles(readSkyline,(t,page)=>pages.set(t.slot,{...page,key:t.key}),()=>{});
  let plan=[],last='',age=1,time=0,frame=0,profile=0;
  function drop(slot) {
    remove(slot);mounted.delete(slot);
  }
  function update(point,agl,scale,dt,enabled,covered,visible) {
    age+=dt;time+=dt;frame++;
    const {lat,lon}=point,has=globalThis.irtifaHasAsset;
    nearby.clear();
    for(const entry of visible) {
      entry.skylineRanks=null;
      nearby.set(entry.key,entry);
    }
    const supported=enabled&&has&&globalThis.irtifaSurface&&Number.isFinite(lon+lat)&&Math.abs(lat)<=84.95;
    const span=supported?pageSpan(lat):0;
    const radius=Math.min(.97*span,14000*(.45+.55*scale));
    const altitude=agl*1.55;
    const active=radius>altitude;
    if(!active&&!plan.length&&!mounted.size)return;
    const u=active?(lon+180)*16384/360:0;
    const v=active?(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192:0;
    const key=active?Math.floor(u)+'/'+Math.floor(v):'';
    if(age>.32||key!==last||profile!==scale) {
      plan=active?skylinePlan(point,radius,has):[];
      stream.plan(plan);
      last=key;age=0;
      if(profile!==scale)for(const slot of mounted.keys())drop(slot);
      profile=scale;
    }
    stream.tick(dt);
    const jobs=[];
    for(const t of plan) {
      const page=pages.get(t.slot);
      if(page?.key!==t.key)continue;
      for(const c of page.cells) {
        if(c.failed)continue;
        let dx=Math.abs(c.x+.5-u);
        dx=Math.min(dx,16384-dx);
        const distance=Math.hypot(dx,c.y+.5-v)*span/8;
        const limit=Math.ceil(c.count*Math.min(1,scale*scale));
        const range=Math.hypot(distance,altitude);
        const count=skylineCount(limit,range,radius);
        if(!count)continue;
        const close=covered.get(c.key)||0;
        const near=nearby.get(c.key);
        if(near) {
          try {near.skylineRanks=skylineRanks(c);}
          catch {c.failed=true;stats.skylineErrors=(stats.skylineErrors||0)+1;continue;}
        }
        if(close>=4096)continue;
        const entry=mounted.get(c.slot);
        if(!entry){jobs.push({c,count,distance,limit});continue;}
        entry.frame=frame;entry.active=time;entry.distance=distance;
        entry.target=Math.min(skylineWhole(c)[count],entry.ends.length);
        entry.mesh.visible=true;
        visible.push(entry);
      }
    }
    for(const [slot,e] of mounted) {
      if(e.frame===frame)continue;
      e.mesh.visible=false;
      if(!enabled||time-e.active>2)drop(slot);
    }
    // Keep unused polygons packed in memory. Expand only the cells that
    // can enter this view and spread their first upload across frames.
    const deadline=performance.now()+.65;
    jobs.sort((a,b)=>a.distance-b.distance);
    for(let i=0;i<Math.min(3,jobs.length);i++) {
      if(i&&performance.now()>=deadline)break;
      const {c,count,distance,limit}=jobs[i];
      let mesh;
      try {mesh=skylineMesh(c,skylineWhole(c)[limit]);} catch {c.failed=true;}
      if(!mesh){c.failed=true;stats.skylineErrors=(stats.skylineErrors||0)+1;continue;}
      const entry=install(c,mesh,true);
      entry.frame=frame;entry.active=time;entry.distance=distance;
      entry.target=Math.min(skylineWhole(c)[count],entry.ends.length);
      entry.near=false;
      mounted.set(c.slot,entry);
      visible.push(entry);
    }
    stats.skylinePages=plan.filter(t=>pages.get(t.slot)?.key===t.key).length;
    stats.skylineRequests=stream.stats.pending;
    stats.skylineCells=mounted.size;
    stats.skylineQueue=jobs.length;
    stats.skylinePageMiB=+([...pages.values()].reduce((n,p)=>n+p.byteLength,0)/1048576).toFixed(2);
  }
  function dispose(){stream.dispose();pages.clear();mounted.clear();nearby.clear();}
  return {update,dispose};
}
