import { nativeCities as cities } from './native-areas.js';
import * as T from 'three';
import { approachHandoff } from './regional-approach.js';
import { arrivalField, arrivalOrder, arrivalUpload, linkArrivalTerrain } from './arrival-programs.js';
import { createSurveyLens } from './survey-lens.js';
import { loadBayMap } from '../../ui/baymap.js';
import { BAY_AIRPORTS } from '../../ui/data.js';
import { chartPlaces } from '../../ui/chart-symbols.js';
import { movingChart, legendFor } from './game-chart.js';
import { reserveArrival, arrivalCab, openTaxiPaths, parkBridges } from '../../ground/stands.js';
import { regionalPavement } from '../../ground/guidance.js';
import { bayDistance, fieldMargin } from './sf-survey.js';
import { regionalSurface } from './regional-surface.js';
import { outsideInset, trOccupancy, regionalDetails } from './tr-occupancy.js';
import { surveyDistance } from './tr-survey.js';
import { parallelTaxi } from './regional-taxi.js';
import { edgeDistance } from './region-grid.js';
import { composeQueries } from '../../sim/world-query.js';
import { createClearZones } from '../../world-sf/clear-zones.js';

// Only lightweight footprints are resident worldwide. Never call useMap or
// register: the World route, HUD, aircraft and navigation must stay alive.
const turkey=[25.6,34.5,44.9,42.2];
const preload=17000, release=24000;
export function selectRegion(point,catchments=[],current=null) {
  for(const [id,box] of cities){
    const d=edgeDistance(point,box);
    if(d<(current===id?release:preload))return {id,d};
  }
  // The country pack includes neighbouring states in its bounding box.
  // Use only surveyed areas, never mask an unrelated airport abroad.
  if(edgeDistance(point,turkey)<release){
    let d=Infinity;
    for(const f of catchments){
      const x=(point.lon-f.lon)*111195*Math.cos(f.lat*Math.PI/180);
      const y=(point.lat-f.lat)*111195;
      d=Math.min(d,Math.hypot(x,y)-f.radius);
    }
    if(d<(current==='tr'?release:preload))return {id:'tr',d};
  }
  return null;
}
export function regionMatrix(out,t) {
  const {a,b,c,d,x,z,u,v}=t;
  return out.set(a,0,b,u-a*x-b*z, 0,1,0,0, c,0,d,v-c*x-d*z, 0,0,0,1);
}
function releasePack(pack){
  if(!pack)return;
  pack.local.closed=true;
  pack.warm?.stop();
  pack.ships?.dispose();
  pack.root.removeFromParent();
  pack.terrain.dispose();
  // Only release resources created for this scene, not shared loader images
  // or a texture still in use by an aircraft / other map.
  const resources=new Set();
  for(const layer of pack.layers){
    layer.dispose?.();
    layer.object.traverse(o=>{
      if(o.isInstancedMesh||o.isBatchedMesh)resources.add(o);
      if(o.geometry&&!o.geometry.userData.shared)resources.add(o.geometry);
      for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)resources.add(m);
    });
  }
  pack.local.releaseModels(resources);
  for(const x of resources)x.dispose?.();
}
// Start the directory, manifests and first terrain reads together. The
// directory is shared with navigation: cancelling the approaching region
// releases its private requests only, even when that directory is late.
function regionStart(ctx,def,id,factories) {
  const controller=new AbortController(),{signal}=controller;
  let claimed=false;
  const cancelled=new Promise(resolve=>signal.addEventListener('abort',()=>resolve(null),{once:true}));
  const sources=Promise.all([
    ()=>ctx.map.regions.read(id),()=>def.load?.(),
    ()=>ctx.loader.loadJSON(def.assets+'packs.json',{signal}),
    ()=>ctx.loader.loadJSON(def.data+'landmarks.json',{signal}),
    ()=>factories.terrainInputs?.(def.assets,signal),
  ].map(async read=>read()));
  return {
    async read(){
      const result=await Promise.race([sources,cancelled]);
      if(signal.aborted)return null;
      claimed=true;
      return result;
    },
    // Once handed to the scene, the regular releasePack path owns it.
    cancel(){if(!claimed)controller.abort();},
    close(){controller.abort();},
    signal,
  };
}
async function assemble(ctx,registry,id,point,factories,fields,pages,wanted,start) {
  const sources=await start.read();
  if(!sources)return null;
  const [{region,runways,grid},mod,packs,landmarks,terrainInputs]=sources;
  const def=registry[id];
  const map={...def,...mod?.MAP,module:mod,region};
  const utm=ctx.map.utm;
  const focus=grid.position(point);
  const root=new T.Group(),cam=new T.PerspectiveCamera(),view=new T.Matrix4();
  root.name='native-region-'+id;
  root.matrixAutoUpdate=false;
  cam.matrixAutoUpdate=false;
  // Landmark GLTF scenes are modified on placement. A route can return
  // to a region, so cache these only for this particular mount.
  const models=new Map(),pictures=new Set();
  const loader={...ctx.loader,loadGLTF(url,options={}){
    if(models.has(url)&&options.cache!==false)return models.get(url);
    const task=ctx.loader.loadGLTF(url,{...options,cache:false}).then(model=>{
      model.scene.traverse(o=>{
        for(const m of Array.isArray(o.material)?o.material:[o.material]){
          if(!m)continue;
          for(const v of Object.values(m))if(v?.isTexture){
            if(local.closed)v.dispose();else pictures.add(v);
          }
        }
      });
      return model;
    });
    if(options.cache!==false){
      models.set(url,task);
      task.catch(()=>{if(models.get(url)===task)models.delete(url);});
    }
    return task;
  }};
  const arrivals=new Map(),grounds=new Map();
  // Only a stand start waits for a terminal. Do not block en-route
  // surveying or an airborne approach on building downloads.
  const gateStart=fields?.find(f=>f.gate && Math.hypot(f.gate.x-ctx.focus.x,f.gate.z-ctx.focus.z)<2);
  // Ramp vehicles and the parked airport vehicles read one immutable
  // library. Keep mutable landmark scenes in the per-mount loader above.
  const local={...ctx,loader,airportPropsLoader:ctx.loader,closed:false,initialTerminal:!ctx.playable&&gateStart?.gate.icao,
    airportGround(meta,ground) {
      if(local.closed)return;
      const code=meta.icao.toUpperCase();
      if(ground)grounds.set(code,ground);
      else grounds.delete(code);
      const record=arrivals.get(meta);
      if(!record)return;
      record.gate.paved=ground ? regionalPavement({meta,ground},record.stop,record.wideApron ? 520 : 260,
        {indexed:record.wideApron,position:p=>grid.position(utm.inv(p.x,-p.z))}) : null;
      // Keep the existing paint mesh in its native frame. Only a planned
      // taxi to a runway needs to inspect its final approach to the hold.
      const paint=ground?.getObjectByName?.('apt-marks');
      record.gate.regionalPaint=paint ? {geometry:paint.geometry,origin:meta.origin,signs:meta.signs,
        position:p=>grid.position(utm.inv(p.x,-p.z))} : null;
      if(!ground){record.gate.regionalCab=null;record.gate.openTaxi=null;arrivals.delete(meta);}
    },
    airportTerminal(meta,object) {
      const record=arrivals.get(meta);
      if(record && !local.closed)record.gate.regionalCab=object ? record.cab : null;
    },
    reserveStand(meta){
      const selected=fields?.find(f=>(f.regional===id || (def.includesIstanbul && f.regional==='ist'))&&f.gate?.icao===meta.icao.toUpperCase());
      const gate=selected?.gate;
      if(!gate)return meta;
      const toLocal=p=>grid.position(utm.inv(p.x,-p.z));
      const stop=toLocal(gate.stop),entry=toLocal(gate.entry);
      const h=Math.atan2(stop.x-entry.x,entry.z-stop.z)*180/Math.PI;
      const survey=gate.regionalTaxi && (()=>gate.regionalTaxi().map(line=>line.map(toLocal)));
      const mark={...stop,h}, contact=gate.label.startsWith('Kapı ');
      const layout=contact && selected.regional==='tr' ? parkBridges(meta,mark) : meta;
      const reserved=reserveArrival(layout,mark,survey);
      const cab=contact && arrivalCab(reserved,mark);
      gate.regionalCab=null;
      const record={gate,stop,cab:null,wideApron:selected.regional==='tr'};
      if(cab){
        const {lon,lat}=grid.point(cab.x,cab.z);
        const [x,n]=utm.fwd(lon,lat);
        record.cab={x,z:-n};
        if (Number.isFinite(cab.floor)) record.cab.floor=cab.floor;
      }
      if(gate.chartPaths || gate.regionalTaxi) {
        const parallel=selected.regional==='tr' && parallelTaxi(gate.icao,runways,grid,utm);
        gate.openTaxi=(paths,span,field)=>openTaxiPaths(reserved,parallel?parallel(paths,field):paths,toLocal,span);
      }
      arrivals.set(reserved,record);
      return reserved;
    },
    releaseModels(out){
      for(const {gate} of arrivals.values()){gate.paved=null;gate.regionalCab=null;gate.regionalPaint=null;gate.openTaxi=null;}
      arrivals.clear();grounds.clear();
      models.clear();for(const t of pictures)out.add(t);pictures.clear();},
    assets:def.assets,focus,map,packs,landmarks,runways,region,camera:cam,terrainInputs,
    nativeDetail:id==='tr' && pages ? regionalSurface(grid,pages) : null,
    regionView:{value:cam.matrixWorld},regionBlend:pages?.uSurfaceFade,
    treeClear:createClearZones(),
    regionFrame:{matrix:view,visible:()=>root.visible&&!local.closed},
    player:()=>{const p=ctx.player?.();return p&&grid.position(utm.inv(p.x,-p.z));},
    get playable(){return ctx.playable;},get early(){return ctx.early;}};
  if(ctx.precompile)local.precompile=(...args)=>local.closed?Promise.resolve():ctx.precompile(...args);
  const terrain=local.terrain=await factories.terrain(local);
  local.terrainInputs=null;
  linkArrivalTerrain(terrain,local,wanted);
  if(ctx.playable&&id==='sf') {
    local.regionFrame.approachOrder=order=>arrivalOrder(order,ctx.runways?.airports);
  }
  local.regionFrame.primeField=arrivalField(local,wanted);
  local.regionFrame.primeUpload=arrivalUpload(local,wanted);
  const layers=[];
  const pack={root,cam,view,grid,id,terrain,layers,local,grounds,
    chart:{terrain,assets:def.assets,image:map.mapImage || 'bay-map',axes:[1,0,0,1,0,0],...legendFor(id,map,[1,0,0,1,0,0])}};
  // The in-flight charts use the original landmarks and typography,
  // independent of the menu's overview and the current flight's active fields.
  function sheetSymbols(chart,fields,info,bounds) {
    const inBounds = p => !bounds || (p.x>=bounds.minX && p.x<=bounds.maxX && p.z>=bounds.minZ && p.z<=bounds.maxZ);
    chart.landmarks=(landmarks.landmarks||[]).filter(inBounds);
    chart.fields=fields.airports;
    chart.airportNames=id==='sf'?BAY_AIRPORTS:info?.IST_AIRPORTS;
    chart.drawPlaces=chartPlaces(info?.MAP?.drawPlaces,chart.axes);
    chart.labels=[];
  }
  try {
    if(id==='sf'||id==='ist')sheetSymbols(pack.chart,runways,mod);
    // The city chart and airport data share the Galata datum with the
    // country. Switch only the sheet, never the live scene or its queries.
    if(def.includesIstanbul){
      const [info,city]=await Promise.all([registry.ist.load(),ctx.map.regions.read('ist')]);
      const axes=pack.chart.axes;
      // Use the same country bake, quadtree, labels and ICAO aliases as
      // Türkiye mode. Isolate its registration from the flight directory.
      sheetSymbols(pack.chart,runways,mod);
      pack.chart.country=true;
      pack.chart.airportNames={};
      mod?.register?.({AIRPORTS:pack.chart.airportNames,AIRPORT_ORDER:[]},runways);
      pack.cityBounds=city.region.local;
      // Inset nodes carry their original IST URL. The rest of the tree,
      // visible on extended approaches, belongs to the TR asset directory.
      pack.cityChart={terrain,inset:map.terrainInset,assets:def.assets,image:info.MAP.mapImage,axes,
        ...legendFor('ist',info.MAP,axes)};
      sheetSymbols(pack.cityChart,city.runways,info,pack.cityBounds);
    }
    if(!terrain.tree)throw Error('Missing regional terrain '+id);
    root.add(terrain.object);
    const results=await Promise.allSettled(factories.layers.map(factory=>factory(local)));
    for(const r of results)if(r.status==='fulfilled'&&r.value){
      layers.push(r.value);
      root.add(r.value.object);
    }
    const err=results.find(r=>r.status==='rejected');
    if(err)throw err.reason;
    if(layers.length!==factories.layers.length)throw Error('Incomplete region '+id);
    await Promise.all([terrain,...layers].map(l=>l.ready));
    for(const layer of layers)if(ctx.nightK>0){
      layer.setNight?.(ctx.nightK);
      layer.setDaylight?.(1-ctx.nightK);
    }
    pack.queries=composeQueries(terrain,layers,runways);
    pack.ships=factories.shipTraffic?.(local,root);
    pack.setQuality=q=>{
      if(!q)return;
      local.quality=q;
      pack.ships?.setQuality(q);
      for(const part of [terrain,...layers])part.setQuality?.(q);
    };
    pack.setQuality(ctx.quality);
    return pack;
  } catch(error){ releasePack(pack);throw error; }
}

// In flight these materials missed the initial loading screen. Once the
// hidden pack has selected tiles, give each layer a turn in the same
// shader and texture queue as the local maps. Visibility never waits on it.
function prepareRegion(pack) {
  if (pack.warm || !pack.local.precompile || !pack.local.playable) return;
  pack.warm = {
    stopped: false,
    // The texture queue may have sent only part of a compressed mip.
    // Complete that picture synchronously before it can be drawn.
    stop() {
      this.stopped = true;
      try { this.upload?.finish(); } catch { /* three retries on draw */ }
      this.upload = null;
    },
  };
  const parts = [pack.terrain, ...pack.layers];
  const next = () => {
    if (pack.warm.stopped || !parts.length) return;
    const part = parts.shift();
    Promise.resolve().then(() => {
      if (!pack.warm.stopped) return pack.local.precompile(part.object, pack.warm);
    }).catch(() => {}).then(() => {
      if (parts.length && !pack.warm.stopped) setTimeout(next, 24);
    });
  };
  next();
}

// The local camera culls/streams the original models. The inverse maps their
// metres back to the route at draw time, without rebasing the simulation.
function frame(pack,utm,position,camera){
  const {cam,view,grid,root}=pack;
  pack.position=position;
  regionMatrix(view,grid.transform(utm,position.x,position.z));
  root.matrix.copy(view).invert();
  root.matrixWorldNeedsUpdate=true;
  const e=root.matrix.elements, axes=pack.chart.axes;
  axes[0]=e[0];axes[1]=e[2];axes[2]=e[8];axes[3]=e[10];axes[4]=e[12];axes[5]=e[14];
  if(!camera)return;
  camera.updateWorldMatrix(true,false);
  cam.matrix.multiplyMatrices(view,camera.matrixWorld);
  cam.matrix.decompose(cam.position,cam.quaternion,cam.scale);
  cam.projectionMatrix.copy(camera.projectionMatrix);
  cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  cam.fov=camera.fov;
  cam.zoom=camera.zoom;
  cam.near=camera.near;
  cam.far=camera.far;
  cam.coordinateSystem=camera.coordinateSystem;
  cam._reversedDepth=camera.reversedDepth;
  cam.updateMatrixWorld(true);
}

export function streamRegions(ctx,base,registry,factories){
  const {map,focus}=ctx,utm=map.utm,stats=base.stats;
  let pack=null,pending=null,desired=null,active=null,stopped=false,opening=null;
  const retryAt=new Map();
  let districts=null;
  const fields=map.fields.filter(f=>f.regional==='tr').map(f=>({...f,radius:30000}));
  const local=new T.Vector3();
  const sample=(x,z)=>local.set(x,0,z).applyMatrix4(active.view);
  const geo=p=>utm.inv(p.x,-p.z);
  const original={...base},approach=approachHandoff();
  const blend=base.setRegionBlend?.bind(base);
  let progress=0;
  const skyFrame={id:null,blend:0,camera:null,matrix:null,city:0,yaw:0,lens:createSurveyLens()};
  const moving=movingChart(utm), vicinity=movingChart(utm,430000);
  const continuous=registry.tr?.includesIstanbul;
  let surveyEdge,edgeX,edgeZ,lastEdge,returning;
  function select(p,position,dt=0) {
    const match=selectRegion(p,districts||fields,pack?.id);
    if(!continuous)return match;
    const bay=bayDistance(p);
    const id=Number.isFinite(bay)?'sf':'tr';
    // At cruise the middle imagery covers the gaps between coastal tiles.
    // Keep the entire fade within that ring. Field protection still wins.
    const cruise=id==='tr'?T.MathUtils.smoothstep(position?.y??0,1200,4500):0;
    let d=Math.min(bay,surveyDistance(p,cruise),match?.d??Infinity);
    const prior=surveyEdge;
    surveyEdge=d;
    if(d>=release){
      // An arrival reset can place the camera just beyond the release
      // band of the very chart being flown back into. Keep this one
      // scene dormant only across such a cut. A normal crossing in the
      // outbound direction still frees the chart at the original edge.
      if(pack?.id===id && position?.y>=1500 && d<release+12000){
        const now=performance.now();
        if(!returning && prior<release && d-prior>Math.max(2000,6500*dt))
          returning={since:now,nearest:d};
        if(returning && now-returning.since<7500 && d<=returning.nearest+10){
          returning.nearest=Math.min(d,returning.nearest);
          return {id,d,dormant:true};
        }
      }
      returning=null;
      return null;
    }
    returning=null;
    if(d>=preload && pack?.id!==id && !(pending && desired===id)) {
      // At 16× a 4K facade atlas can take longer than the last 7 km
      // before the first blend. Only use the outer retention band while
      // converging in cruise. A cut or a grid rebase is not a velocity.
      const travel=position?Math.hypot(position.x-edgeX,position.z-edgeZ):0;
      const closing=Math.min(travel,prior-d);
      if(!(position?.y>=1500 && dt>0 && travel<6500*dt && Number.isFinite(prior) && d-10000<5*closing/dt))return null;
    }
    // A high or panned camera can cross the overflight threshold while
    // the aircraft is parked. Keep the pavement under the aircraft for
    // the entire approach, taxi and departure, including camera cuts.
    // Mobile renderers defer scenery for a few seconds after the
    // controls are live. The first valid flight pose is already usable.
    const aircraft=ctx.player?.();
    const contact=Number.isFinite(aircraft?.x) && Number.isFinite(aircraft.y) &&
      Number.isFinite(aircraft.z) ? aircraft : position;
    if(contact)d=Math.max(d,fieldMargin(contact,base.fields));
    return {id,d};
  }
  function country(p){
    if(districts||edgeDistance(p,turkey)>60000)return;
    districts=fields;
    map.regions.read('tr').then(({grid,runways})=>{
      districts=runways.airports.map(apt=>({
        ...grid.point(apt.center.x,apt.center.z),radius:30000,
      }));
    }).catch(()=>{districts=null;});
  }
  function load(id,point){
    stats.regionLoading=id;
    // Start both metadata and image before the airborne tile queue fills
    // the connection. The main HUD must not wait behind city meshes.
    if(typeof document!=='undefined'){
      if(id==='sf')loadBayMap('bay-map');
      if(id==='ist'||(registry[id]?.includesIstanbul&&edgeDistance(point,cities[0][1])<40000))
        loadBayMap('ist-map');
      else if(registry[id]?.includesIstanbul)loadBayMap('tr-map');
    }
    const start=opening=regionStart(ctx,registry[id],id,factories);
    pending=assemble(ctx,registry,id,point,factories,base.fields,base.surveyPages,()=>!stopped&&desired===id,start).then(result=>{
      if(!result)return;
      if(stopped||desired!==id){releasePack(result);return;}
      pack=result;
      pack.root.visible=false;
      base.object.add(pack.root);
      retryAt.delete(id);
      stats.regionError=null;
    }).catch(error=>{
      if(!start.signal.aborted)throw error;
    }).finally(()=>{start.close();opening=null;pending=null;stats.regionLoading=null;});
    return pending;
  }
  function toggle(next){
    if(next===active)return;
    next?.warm?.stop();
    active=next;
    stats.region=next?.id||null;
    stats.regionMounts=(stats.regionMounts||0)+(next?1:0);
    stats.regionLayers=next?.layers.map(l=>l.object.name)||[];
  }
  function present(dt,camera,distance){
    // Query ownership still changes at its normal safety thresholds. The
    // flight camera, route and the two regional grids keep moving throughout.
    const step=blend && pack && camera ? T.MathUtils.clamp(dt,0,.1)/1.6 : 1;
    // At a real survey boundary ease over kilometres, not over a fixed
    // timer following a trigger. A reversal retraces the same blend.
    const spatial=blend && pack && camera && continuous && Number.isFinite(distance);
    const target=spatial?T.MathUtils.clamp((10000-distance)/12500,0,1):active?1:0;
    progress+=T.MathUtils.clamp(target-progress,-step,step);
    if(pack)pack.root.visible=progress>0;
    base.showGlobe(progress<1);
    stats.regionBlend=T.MathUtils.smoothstep(progress,0,1);
    blend?.(stats.regionBlend);
    // Use the exact frame that produced this picture for local weather,
    // night lights and the marine layer, including the end of a long leg.
    const shown=pack?.root.visible?pack:null;
    skyFrame.id=shown?.id??null;
    skyFrame.blend=stats.regionBlend;
    skyFrame.camera=shown?.cam??null;
    skyFrame.matrix=shown?.root.matrix??null;
    // The route grid can turn by over 120 degrees between Istanbul and
    // the Bay. Follow geographic east during cruise, then the survey's
    // exact projected east where its terrain has baked solar shadows.
    const {x,z}=camera?.position||focus;
    const course=T.MathUtils.degToRad(ctx.runways?.headingOffset?.(x,z)||0);
    skyFrame.yaw=course;
    if(shown){
      const axes=shown.chart.axes;
      const delta=Math.atan2(-axes[1],axes[0])-course;
      skyFrame.yaw+=skyFrame.blend*Math.atan2(Math.sin(delta),Math.cos(delta));
    }
    skyFrame.city=0;
    if(shown?.cityBounds){
      const {minX,maxX,minZ,maxZ}=shown.cityBounds,{x,z}=shown.cam.position;
      skyFrame.city=1-T.MathUtils.smoothstep(Math.max(minX-x,x-maxX,minZ-z,z-maxZ),0,15000);
    }
  }
  let frameRevision=utm.revision;
  function preparePosition(position){
    const moved=utm.follow?.(position,base.fields?.some(f=>Math.hypot(f.x-position.x,f.z-position.z)<46000));
    original.prepareDeparture?.(position);
    if(moved || frameRevision!==utm.revision){
      frameRevision=utm.revision;
      original.reproject?.(position);
    }
  }
  function supplementFor(pack,position) {
    if(!base.setSupplement||pack?.id!=='tr')return null;
    const p=local.set(position.x,0,position.z).applyMatrix4(pack.view);
    if(!outsideInset(p.x,p.z,9000))return null;
    if(!pack.supplement&&!pack.detailPending&&performance.now()>=(pack.detailRetry||0)){
      const pending=trOccupancy();
      pack.detailPending=true;
      pending.then(mask=>{
        if(!mask)pack.detailRetry=Infinity;
        else if(!stopped&&!pack.local.closed)pack.supplement=regionalDetails(pack,mask);
      }).catch(error=>{
        stats.regionalDetailError=String(error);pack.detailRetry=performance.now()+30000;
      }).finally(()=>{pack.detailPending=false;});
    }
    return pack.supplement||null;
  }
  // Signed distance to the nearest surveyed edge increases only on the
  // outbound leg. Use real metres per wall second, so an accelerated leg
  // has the same time to fetch elevation, decode imagery and fade pages in.
  function approachingExit(position,d,dt) {
    const travel=Math.hypot(position.x-edgeX,position.z-edgeZ);
    const closing=Math.min(travel,d-lastEdge);
    edgeX=position.x;edgeZ=position.z;lastEdge=d;
    if(!(d<-3500 && position.y>=1500 && dt>0 && travel<6500*dt && closing>0))return false;
    return -2500-d<=5.5*closing/dt;
  }
  function tick(position,dt,camera){
    preparePosition(position);
    const point=geo(position);
    const match=select(point,position,dt);
    desired=match?.id||null;
    if(ctx.playable && opening && stats.regionLoading!==desired)opening.cancel();
    // An Istanbul preload can interrupt a Turkish district while it is
    // still on screen. Finish the outgoing fade before recycling that pack.
    const outgoing=blend && pack?.id==='tr' && desired==='ist' && progress>0;
    if(pack&&desired!==pack.id&&!outgoing){
      toggle(null);
      releasePack(pack);pack=null;
    }
    if(!pack&&!pending&&desired&&performance.now()>=(retryAt.get(desired)??0)){
      // A resumed flight can cross the ocean while a regional request
      // is outstanding. Its retry window belongs to that region alone.
      const id=desired;
      stats.regionError=null;
      load(id,point).catch(e=>{
        if(stopped||desired!==id)return;
        stats.regionError=String(e);retryAt.set(id,performance.now()+20000);
        console.warn('[world] regional package unavailable',id,e);
      });
    }
    stats.retainedRegion=match?.dormant?desired:null;
    if(pack&&match?.dormant){
      // Do not advance the previous camera, upload tiles or expose
      // stale collision, weather or lights on the far side of a cut.
      toggle(null);
      progress=0;
    }else if(pack){
      frame(pack,utm,position,camera);
      toggle(!outgoing&&match.d<(active?6500:3500)?pack:null);
      if(camera){
        pack.terrain.update(dt,pack.cam);
        pack.ships?.update(dt,pack.cam);
        for(const layer of pack.layers)layer.update(dt,pack.cam);
        if(!active&&progress===0)prepareRegion(pack);
      }
    }
    // Start fetching before ownership changes. The original region keeps
    // every runway, building and tree even if the extra stream is offline.
    const supplement=match?.dormant?null:supplementFor(pack,position);
    const extra=active&&supplement;
    base.setSupplement?.(extra);
    stats.regionalDetails=extra?'active':pack?.detailPending?'loading':'off';
    const outbound=approachingExit(position,match?.d,dt);
    stats.regionPreparing=!!(outbound&&camera&&active&&progress===1&&original.prepareOutside);
    if(!active||(camera&&progress<1)||match.d>-3500)original.update(dt,camera||{position});
    else {
      if(stats.regionPreparing)original.prepareOutside(point,position.y,dt,!!extra,camera);
      if(extra&&camera)base.updateSupplement(dt,camera);
      else base.updateSigns(position,dt);
    }
    present(dt,camera,match?.d);
    if(camera&&ctx.playable)
      stats.arrivalStrips=approach.update(base.fields,position,desired,registry[desired]?.includesIstanbul,pack,active,stats.regionBlend);
    if(!pack&&!continuous)country(point);
  }
  const obstacle={
    heightAt(x,z){if(!near(x,z))return -Infinity; const p=sample(x,z);return active.queries.getObstacleHeight(p.x,p.z);},
    spanAt(x,z,out){
      if(!near(x,z)){out.bottom=out.top=-Infinity;return out;}
      const p=sample(x,z);return active.queries.getObstacleSpan(p.x,p.z,out);
    },
    hitTest(x,y,z,r){
      if(!near(x,z))return null;
      const p=sample(x,z);return active.queries.hitTest(p.x,y,p.z,r);
    },
  };
  const initial=geo(focus);
  const ready=(async()=>{
    if(!continuous&&edgeDistance(initial,turkey)<60000&&!select(initial)){
      const tr=await map.regions.read('tr');
      districts=tr.runways.airports.map(a=>({...tr.grid.point(a.center.x,a.center.z),radius:30000}));
    }
    const match=select(initial,focus);
    if(stopped)return;
    if(!match||match.d>3500){
      original.update(0,{position:focus});
      await original.warmStart?.(focus);
      return;
    }
    desired=match.id;
    await load(desired,initial);
    if(!stopped&&pack)tick(focus,0,null);
  })();
  const near=(x,z)=>active&&Math.abs(x-active.position.x)<60000&&Math.abs(z-active.position.z)<60000;
  return Object.assign(base,{
    ready,obstacle,preparePosition,skyFrame,
    resetOrigin:utm.resetOrigin,
    // A panned J chart has its own centre and may show another city.
    // Read the aircraft's district from the active survey instead, without
    // changing chartAt's edge hysteresis or the current navigation target.
    surveyAt(p){
      if(!near(p.x,p.z))return null;
      const {x,z}=sample(p.x,p.z), {map,landmarks,region}=active.local;
      const bounds=region.local;
      if(!bounds || x<bounds.minX || x>bounds.maxX || z<bounds.minZ || z>bounds.maxZ)return null;
      const b=active.cityBounds;
      const city=b&&x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ?active.cityChart:active.chart;
      return {x,z,regionName:map.regionName,airportNames:city.airportNames,landmarks:landmarks.landmarks};
    },
    chartAround:vicinity,
    chartAt(p){
      if(!active)return moving(p);
      const bounds=active.cityBounds||active.local.region?.local;
      if(!bounds||(!active.cityChart&&active.id==='tr'))return active.chart;
      // Native terrain starts *outside* the finite SF / Istanbul artwork.
      // Keep the moving chart until a whole HUD square fits, even at the
      // rotated end of a transcontinental route. Reserve more room at cruise.
      const {x,z}=sample(p.x,p.z),e=active.view.elements;
      const halfSpan=T.MathUtils.clamp(3700+(p.y||0),3700,9000);
      const clearance=box=>Math.min(
        Math.min(x-box.minX,box.maxX-x)/(Math.abs(e[0])+Math.abs(e[8])),
        Math.min(z-box.minZ,box.maxZ-z)/(Math.abs(e[2])+Math.abs(e[10])))-halfSpan;
      const gap=clearance(bounds);
      active.onSheet=gap>(active.onSheet?0:650);
      if(!active.onSheet){
        if(active.cityChart){
          if(gap>-16000&&!active.chartWarmed&&typeof document!=='undefined'){
            loadBayMap(active.cityChart.image);active.chartWarmed=true;
          }
          // Istanbul is an inset of the national sheet. The country's
          // bake is rounded down by less than one pixel (600 metres).
          const outer=clearance(active.local.region.local)-600;
          active.onCountry=outer>(active.onCountry?0:650);
          if(active.onCountry){
            if(outer<3000&&ctx.playable&&typeof document!=='undefined')moving(p).preload();
            return active.chart;
          }
        }
        return moving(p);
      }
      if(gap<3000 && ctx.playable && typeof document!=='undefined'){
        if(active.cityChart)loadBayMap(active.chart.image);
        else moving(p).preload();
      }
      return active.cityChart||active.chart;
    },
    update(dt,camera){
      skyFrame.lens.restore();
      if(!stopped)tick(camera.position,dt,camera);
    },
    setQuality(q){pack?.setQuality(q);},
    getHeight(x,z){
      if(!near(x,z))return original.getHeight(x,z);
      const p=sample(x,z), y=active.terrain.getHeight(p.x,p.z);
      return stats.regionBlend<1 ? approach.height(x,z,original.getHeight,y,stats.regionBlend) : y;
    },
    levelAt(x,z){
      if(!near(x,z))return original.levelAt(x,z);
      const p=sample(x,z);return active.terrain.levelAt?.(p.x,p.z)??2;
    },
    isWater(x,z){
      if(!near(x,z))return original.isWater(x,z);
      const p=sample(x,z);return active.terrain.isWater(p.x,p.z);
    },
    dispose(){
      stopped=true;opening?.cancel();approach.close();skyFrame.lens.restore();
      moving.dispose();vicinity.dispose();
      toggle(null);present(0,null);releasePack(pack);pack=null;original.dispose();
    },
  });
}
