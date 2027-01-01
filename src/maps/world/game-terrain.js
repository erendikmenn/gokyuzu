// The game keeps its east / up / south frame. Only the streamed relief grid
// follows the camera. The pavement and the flight model stay in map metres.
import * as THREE from 'three';
import { surveyDetailsFade } from './region-objects.js';
import { openingSurvey } from './opening-survey.js';
import { fieldWindow } from './vicinity.js';
import { freeDeparture, moveGuidance } from './free-airfield.js';
import { nearbyRunways } from '../../flight/fixedwing-autopilot.js';
import { parisPark } from './paris-park.js';
import { gameLandmarks } from './game-landmarks.js';
import { targetStream } from '../../targets/stream.js';
import { surfaceFrame, placeSurface } from './surface-frame.js';
import { gameCity } from './game-city.js';
import { gameBridges } from './game-bridges.js';
import { createSurveyTerrain } from './survey-terrain.js';
import { uploadGrade } from './regional-grade.js';
import { approachShore } from './world-airfield-lights.js';
import { gameAirfield, airfieldSteps, airfieldPrograms } from './game-airfield.js';

const { clamp, lerp, smoothstep, euclideanModulo: mod } = THREE.MathUtils;

// Keep the exact buffers uploaded by relief.js, with the same nine-slot
// lifetime. No second fetch, decoder, GPU readback or global renderer hook.
export function heightUploads(renderer) {
  const tiles = [], summits = new WeakMap();
  const heightRenderer = {
    capabilities: renderer.capabilities,
    initTexture: texture => renderer.initTexture(texture),
    copyTextureToTexture(src, dest, region, offset) {
      renderer.copyTextureToTexture(src, dest, region, offset);
      uploads.revision++;
      const { data, width } = src.image;
      if (dest.isDataArrayTexture) {
        tiles[offset.z] = data;
      } else {
        // summit-layer uploads RGBA in bands. Only RG encodes elevation.
        if (!offset.y) summits.set(dest, new Uint16Array(width * dest.image.height));
        const codes = summits.get(dest);
        for (let i = 0; i < data.length; i += 4) codes[offset.y * width + i / 4] = data[i] * 256 + data[i + 1];
      }
    },
  };
  const uploads={heightRenderer,tiles,summits,revision:1};
  return uploads;
}

function bilinear(data, w, h, x, y, decode, repeat = false) {
  y = clamp(y, 0, h - 1);
  x = repeat ? mod(x, w) : clamp(x, 0, w - 1);
  const i = Math.floor(x), j = Math.floor(y), next = i + 1 < w ? i + 1 : repeat ? 0 : i;
  const row = k => lerp(decode(data[k * w + i]), decode(data[k * w + next]), x - i);
  return lerp(row(j), row(Math.min(h - 1, j + 1)), y - j);
}

const code = v => v;
// Mirror reliefVertex's texel centres, slot validity, neighbouring edge
// fades and summit blend, including while the overview is still loading.
export function reliefSampler(u, { tiles, summits }) {
  const cells = u.uRelief.value;
  function fade(x, y, kind) {
    x = mod(x, 360);
    const slot=x % 3 + 3 * (y % 3);
    if (kind!==u.uRegional.value[slot]) return 0;
    const c = cells[slot];
    return c && c.x === x && c.y === y ? smoothstep(c.z, 0, 1) : 0;
  }
  // A high-resolution page stores 1200 samples, not 1201. Its final
  // interval ends on the first sample of the page to the east or south.
  // Use only resident pages, including the diagonal at a corner. Weight
  // a loading neighbour just like its own surface at the shared edge.
  function across(x,y,s,t,h,here,east,south,corner) {
    const u=Math.max(0,s-1199),v=Math.max(0,t-1199);
    const w=here*(1-u)*(1-v),a=east*u*(1-v),b=south*(1-u)*v,c=corner*u*v;
    const total=w+a+b+c;
    if(!total)return h;
    const next=(x+1)%3,down=3*((y+1)%3);
    let value=w*h;
    if(a)value+=a*bilinear(tiles[next+3*(y%3)],1200,1200,0,t,THREE.DataUtils.fromHalfFloat);
    if(b)value+=b*bilinear(tiles[x%3+down],1200,1200,s,0,THREE.DataUtils.fromHalfFloat);
    if(c)value+=c*THREE.DataUtils.fromHalfFloat(tiles[next+down][0]);
    return value/total;
  }
  // A regional (91×91) grid includes both of its degree boundaries.
  // Where it meets a 1200-wide page use that exact edge from either
  // direction. Keep the ordinary overview blend at four-way corners.
  function edgeNode(x,y,s,t,kind,dx,dz) {
    const slot=kind ? x%3+3*(y%3) : mod(x+dx,3)+3*((y+dz)%3);
    const sign=kind ? .5 : -.5;
    const a=dx ? .5+dx*sign : s, b=dz ? .5+dz*sign : t;
    return bilinear(tiles[slot],91,91,a*90,b*90,THREE.DataUtils.fromHalfFloat);
  }
  return ({ lon, lat }, levelOnly = false) => {
    const x = mod(lon + 180, 360), y = clamp(90 - lat, 0, 180);
    const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
    const kind=u.uRegional.value[i%3+3*(j%3)];
    const here=fade(i,j,kind);
    let f=here,h=0,side=0,end=0,corner=0;
    let edgeX=0,edgeY=0,joined=false;
    const ex = Math.min(s, 1 - s), ey = Math.min(t, 1 - t);
    if(ex<.004 || ey<.004) {
      const a=1-smoothstep(ex,0,.004),b=1-smoothstep(ey,0,.004);
      const ix=i+Math.sign(s-.5),jy=j+Math.sign(t-.5);
      if(ex<.004){side=fade(ix,j,kind);f*=lerp(1,side,a);}
      if(ey<.004){end=fade(i,jy,kind);f*=lerp(1,end,b);}
      // Only the weight missing from the ordinary same-resolution
      // blend can use a different grid. Incomplete data keeps its
      // overview weight and cannot qualify as coverage for cruise.
      if(here && a && !side){
        const other=fade(ix,j,1-kind);
        edgeX=a*(1-b)*here*other;
        joined=here===1 && other===1 && !b;
      }
      if(here && b && !end){
        const other=fade(i,jy,1-kind);
        edgeY=b*(1-a)*here*other;
        joined=here===1 && other===1 && !a;
      }
      // Both sides must approach the same overview blend, even when
      // the fourth page is missing or has another resolution.
      if(ex<.004&&ey<.004){corner=fade(ix,jy,kind);f*=lerp(1,corner,a*b);}
    }
    if (!levelOnly && f < 1 && u.uGlobalFade.value) {
      const { data, width, height } = u.uGlobalHeight.value.image;
      const raw = bilinear(data, width, height, x * width / 360 - .5, y * height / 180 - .5, code, true);
      h = 9000 * (raw / 255) ** 2 * u.uGlobalFade.value;
    }
    const reserve=u.uRegionalBase?.value;
    let backup=0;
    if(reserve?.z>0 && f<1) {
      const px=x-reserve.x,py=y-reserve.y;
      const edge=Math.min(px,py,5-px,5-py);
      backup=smoothstep(reserve.z,0,1)*smoothstep(edge,0,.004);
      if(!levelOnly && backup>0) {
        const data=u.uRegionalGrid.value.image.data;
        h=lerp(h,bilinear(data,451,451,px*90,py*90,THREE.DataUtils.fromHalfFloat),backup);
      }
    }
    if (!levelOnly && (f > 0 || edgeX || edgeY)) {
      const data = tiles[i % 3 + 3 * (j % 3)];
      let m = kind ? bilinear(data,91,91,s*90,t*90,THREE.DataUtils.fromHalfFloat)
        : bilinear(data, 1200, 1200, s * 1200, t * 1200, THREE.DataUtils.fromHalfFloat);
      if(!kind && (s>1199/1200||t>1199/1200))m=across(i,j,s*1200,t*1200,m,here,side,end,corner);
      const base=h;
      if (Number.isFinite(m)) h = lerp(base, m, f);
      if(edgeX)h+=edgeX*(edgeNode(i,j,s,t,kind,Math.sign(s-.5),0)-base);
      if(edgeY)h+=edgeY*(edgeNode(i,j,s,t,kind,0,Math.sign(t-.5))-base);
    }
    const peak = u.uPeakArea.value;
    if (peak.w > 0) {
      const whole = u.uGeoWhole.value;
      const a = (x - whole.x - peak.x) * peak.z, b = (y - whole.y - peak.y) * peak.z;
      const edge = .5 - Math.max(Math.abs(a), Math.abs(b));
      const blend = smoothstep(edge, 0, .13) * peak.w;
      if (levelOnly && blend === 1) return 3;
      if (!levelOnly && blend > 0) {
        const texture = u.uPeak.value, n = texture.image.width;
        const raw = bilinear(summits.get(texture), n, n, (a + .5) * n - .5, (b + .5) * n - .5, code);
        h = lerp(h, raw * u.uPeakStep.value - 500, blend);
      }
    }
    // HUD look-ahead and cruise checks only use fully established coverage.
    if (levelOnly) {
      if(f===1)return kind ? 1 : 2;
      if(joined)return 1;
      // Count the temporary base only as an overview. It must never
      // certify an approach or override the airborne clearance checks.
      return u.uGlobalFade.value===1 || backup===1 ? 0 : -1;
    }
    return clamp(h, -450, u.uHeadroom.value);
  };
}

export function createGameTerrain(ctx) {
  const { renderer, map, runways, focus, nightK } = ctx;
  const object = new THREE.Group();
  object.name = 'world-terrain';
  const uploads = heightUploads(renderer);
  const globe = map.regions ? new THREE.Group() : object;
  // Keep the survey plane independent from its bounded scenery stream.
  // A native district can reuse the latter without a second ground plane.
  const overlay = map.regions ? new THREE.Group() : object;
  if (map.regions) {
    overlay.name = 'world-details';
    object.add(overlay);
    globe.name = 'global-surface';
    object.add(globe);
  }
  const fadeDetails = map.regions ? surveyDetailsFade(overlay) : null;
  const floor = createSurveyTerrain(ctx,globe,uploads);
  if (map.findFields && ctx.precompile && renderer.compileAsync) {
    const programs=airfieldPrograms(nightK,renderer);
    object.add(programs);
    ctx.precompile(programs);
  }
  const sample = reliefSampler(floor.mesh.material.uniforms, uploads);
  const local = new THREE.Vector4();
  const utm = map.utm || map.module.utm;
  // Pass the lighting backend only after dark. Keep the existing field
  // density selection for both the resident and streamed surveys.
  const shore=approachShore(floor,utm);
  const lighting={nightRenderer:nightK>0 ? renderer : undefined,infield:floor.infield,shore};
  const fields=[],airportTiles=new Map();
  const departure=freeDeparture({map,runways,fields,
    mount(source) {
      const group=new THREE.Group();
      group.name='departure-'+runways.airports[0].icao;
      object.add(group);
      const value=gameAirfield(group,{...source,relocatable:true},runways.airports,utm,nightK,lighting);
      if(!value){release(group);return null;}
      for(const {t,plan,buildings} of airportTiles.values())value.install(t,plan,buildings);
      return {group,value};
    },
    remove({group,value}){value.dispose();release(group);},
    changed(){uploads.revision++;},
  });
  if(departure)departure.prepare(focus);
  else for(const f of map.fields || [map.field]){
    const value=gameAirfield(object,f,runways.airports,utm,nightK,lighting);
    if(value)fields.push(value);
  }
  // A cold departure must not depend on which direction the pilot looked.
  fields[0]?.gate?.prepareTaxi?.()?.catch?.(()=>{});
  uploads.fields=fields;
  const initial=fields.length;
  let arriving=null;   // a nearby airport under construction: it takes the tiles of its frames too
  // Its budget per update: an eighth of the frame, 2 to 6 ms. No limit before the flight.
  const mountMs=dt=>ctx.playable?clamp(dt*125,2,6):Infinity;
  const windowed=map.findFields && fieldWindow({
    anchors:runways.airports,find:map.findFields,stats:floor.stats,
    project:f=>map.projectField(f,utm),
    *mount({airport,field}) {
      const group=new THREE.Group();
      group.name='nearby-'+airport.icao;
      let value, whole=false;
      try {
        value=yield* airfieldSteps(group,{...field,streamed:true},[airport],utm,nightK,lighting);
        if(!value)return null;
        arriving=value;
        for(const {t,plan,buildings} of airportTiles.values()){value.install(t,plan,buildings);yield;}
        object.add(group);
        whole=true;
        return {airport,field,group,value};
      } finally {
        arriving=null;
        if(!whole){value?.dispose();release(group);}
      }
    },
    remove({group,value}) {
      value.dispose();
      release(group);
    },
    changed(items) {
      uploads.revision++; // the airport levelling footprint changed
      const fixed=departure?.count??initial;
      fields.splice(fixed,fields.length-fixed,...items.map(i=>i.value));
      nearbyRunways(runways,items.map(i=>i.airport),departure?.route?.approach?.rw);
    },
  });
  let landmarks=utm.fwd && map.field?.id ? gameLandmarks(object,utm,nightK,getHeight,ctx) : null;
  const park=utm.fwd && map.field?.id ? parisPark(object,utm,nightK,getHeight,ctx) : null;
  const targets=utm.fwd && map.field?.id ? targetStream(object,utm,ctx) : null;
  let supplement=null;
  const detailHeight=(x,z)=>supplement?supplement.height(x,z):getHeight(x,z);
  const bridges=utm.fwd ? gameBridges(overlay,utm,detailHeight,floor.stats,floor.mesh.material.uniforms,ctx) : null;
  uploads.onBridges=bridges?.install;
  const city=gameCity(overlay,utm,detailHeight,(x,z,tree)=>supplement?.excludes(x,z,tree)||bridges?.excludes(x,z)||landmarks?.excludes(x,z)||
    fields.some(f=>f.excludes(x,z)),nightK>0,floor.stats,floor.mesh.material.uniforms,ctx);
  uploads.onCity=(t,buildings,airport)=>{
    if(windowed && Number.isInteger(t.slot) && t.slot>=0 && t.slot<25){
      // A neighbouring cell can contribute a long wall to a stand even
      // when there is no taxi geometry in that cell. Share the city's
      // existing arrays until the same bounded slot is overwritten.
      if(airport || buildings)airportTiles.set(t.slot,{t,plan:airport,buildings});
      else airportTiles.delete(t.slot);
    }
    for(const f of fields) f.install(t,airport,buildings);
    arriving?.install(t,airport,buildings);
    city.install(t,buildings);
  };
  const nearest=(x,z)=>fields.length<2 ? fields[0] : fields.reduce((a,b)=>
    (b.x-x)**2+(b.z-z)**2<(a.x-x)**2+(a.z-z)**2?b:a);
  const distance = (x,z,field=nearest(x,z)) => field ? Math.hypot(x-field.x,z-field.z)-field.radius : Infinity;
  function getHeight(x, z) {
    const field=nearest(x,z), d=distance(x,z,field);
    const level=d<1800 && (field.grade?.height(x,z) ?? field.elevation);
    if (d <= 0) return level;
    const h = sample(utm.inv(x, -z));
    return d >= 1800 ? h : lerp(level, h, smoothstep(d, 0, 1800));
  }
  function levelAt(x, z) {
    return distance(x, z) <= 0 ? 2 : sample(utm.inv(x, -z), true);
  }
  let heading, previous, closed=false;
  function move({ x, y, z }, dt, camera, detailsOnly=false) {
    shore.time+=dt;
    const geo=utm.inv(x,-z);
    windowed?.update({x,z},geo,mountMs(dt));
    const field=nearest(x,z);
    uploads.nearAirport=fields.some(f=>f.needsTiles && Math.hypot(f.x-x,f.z-z)<8000+f.radius);
    for(const f of fields) f.update({x,z},detailsOnly?supplement.height:undefined);
    if (previous) {
      const east=(mod(geo.lon-previous.lon+180,360)-180)*Math.cos(geo.lat*Math.PI/180);
      const north=geo.lat-previous.lat;
      const dist=Math.hypot(east,north)*111195;
      if (dist>=10) {
        heading=dist<10000 ? Math.atan2(east,north)*180/Math.PI : undefined;
        previous=geo;
      }
    } else previous=geo;
    const point = { ...geo, x, z, headingDeg:heading, altitudeM: y ?? field?.elevation ?? 0 };
    if(detailsOnly) {
      if(camera && point.altitudeM>7200) {
        point.axes=surfaceFrame(utm,point.lon,point.lat);
        point.camera=camera;
      }
      floor.updateCover(point,dt,detailHeight(x,z));
      bridges?.update(point,dt,camera,supplement);
      city.update(point,dt);
      return;
    }
    // Keep the satellite a little below the feathered grass and pavement.
    uploadGrade(floor.mesh.material.uniforms,field?.grade,x,z);
    if (field) local.set(field.x-x,field.z-z,field.elevation-.35,field.radius);
    // Flatten every visible airport, not only whichever is closest
    // to the camera. The extra uniforms stay in camera-local metres.
    const extra=floor.mesh.material.uniforms.uOtherFields.value;
    let count=0;
    for(const other of fields)if(other!==field && count<extra.length){
      const east=other.x-x,south=other.z-z;
      if(east*east+south*south<46000**2)
        extra[count++].set(east,south,other.elevation-.35,other.radius);
    }
    floor.mesh.material.uniforms.uOtherCount.value=count;
    point.axes=surfaceFrame(utm,point.lon,point.lat);
    point.camera=camera;
    floor.update(point, dt, field && local);
    placeSurface(floor.mesh,point.axes);
    landmarks?.update(point);
    targets?.update(point,dt);
    park?.update(point);
    bridges?.update(point,dt,camera,supplement);
    city.update(point,dt,uploads);
  }
  if(!map.regions)move(focus, 0);
  // Deliberately no tree/const query: the worker cannot mirror streamed DEMs.
  // The normal main-thread host runs composeQueries against this same surface.
  return {
    object, stats: floor.stats, getHeight, levelAt, fields,
    surveyPages:floor.mesh.material.uniforms,
    warmStart(position) {
      const point=utm.inv(position.x,-position.z);
      return openingSurvey(position,fields,point,floor.stats,()=>move(position,.18),
        ()=>sample(point,true),()=>closed,{prepare:city.prepare});
    },
    trackFreeRoute:departure?.track,
    prepareDeparture:departure?.prepare,
    reproject(position) {
      // During prolonged flight over a dense region even the extended
      // free-grid radius can be crossed with up to three live aerodromes.
      // Replace pavement and guidance together, before the next queries.
      if(position)windowed?.reproject(({field},mount)=>{
        const next=map.projectField(field,utm), centre=next.airport.center;
        if(Math.hypot(centre.x-position.x,centre.z-position.z)>50000)return null;
        const item=mount(next);
        if(item)moveGuidance(runways,next.airport,departure?.route);
        return item;
      });
      bridges?.reproject();
      city.reproject?.();
      // These two small catalogues cache projected coordinates, even
      // when their actual meshes have not entered the camera yet.
      if(landmarks){landmarks.dispose();landmarks=gameLandmarks(object,utm,nightK,getHeight,ctx);}
      park?.reproject();
      targets?.reproject();
    },
    showGlobe(visible) {
      globe.visible=visible;
      overlay.visible=visible||!!supplement;
    },
    setSupplement(next) {
      if(next===supplement)return;
      supplement=next;
      overlay.visible=globe.visible||!!next;
      city.reproject(true);
      bridges?.reproject();
    },
    prepareOutside(point,altitudeM,dt,withCover,camera) {
      const axes=altitudeM>7200 ? surfaceFrame(utm,point.lon,point.lat) : null;
      floor.prepareOutside({...point,altitudeM,camera,axes},dt,withCover);
    },
    updateSupplement(dt,cam) { move(cam.position,dt,cam,true); },
    setRegionBlend(weight) {
      // A partial regional survey keeps the globe’s streets and buildings.
      fadeDetails?.(supplement ? 0 : weight);
      const material=floor.mesh.material;
      // The regional mesh has already rendered. Keep depth writes on
      // for this transparent pass so a distant skirt cannot paint a
      // vertical wall through the terrain drawn just in front of it.
      material.uniforms.uSurfaceFade.value=weight;
      // Slightly different ridge lines lose contrast at a 50/50 mix.
      // Keep the original colour curve at the outer edge and ease into
      // the local survey inside. The shared depth ramp stays geometric.
      const inner=(1-weight)*(1-.5*weight);
      // At night the globe also provides light around unlit local hills.
      const daylight=1-material.uniforms.uNight.value;
      material.opacity=lerp(1,inner,smoothstep(weight,.08,.56)*daylight);
    },
    updateSigns(position,dt=0) {
      if(ctx.playable)floor.warm();
      if(windowed) windowed.update(position,utm.inv(position.x,-position.z),mountMs(dt));
      for(const f of fields) f.update(position,this.getHeight);
    },
    isWater(x,z) {
      if(distance(x,z)<=0)return false;
      const point=utm.inv(x,-z);
      // An incomplete photo footprint falls back to a measured sea-level
      // sample. A resident beach (including its at-grade roads) can still
      // supply the visible dry surface while the photograph is loading.
      const wet=floor.water(point);
      if(wet==null)return getHeight(x,z)===0 && levelAt(x,z)>=0 && !floor.beach(point);
      return wet && !(floor.beach(point) && Math.abs(getHeight(x,z))<=8);
    },
    update(dt, cam) { move(cam.position, dt, cam); },
    dispose() {
      fadeDetails?.(0);
      closed=true;
      // The nearby window publishes its last (empty) list while closing.
      // Keep the primary slot alive until after that callback.
      windowed?.dispose(); airportTiles.clear();
      departure?.dispose();
      bridges?.dispose();
      floor.dispose(); city.dispose(); landmarks?.dispose(); park?.dispose(); targets?.dispose();
      for(const f of fields) f.dispose();
      uploads.tiles.length = 0;
      release(object);
    },
  };
}

function release(object) {
  const resources = new Set();
  object.traverse(o => {
    if (o.isInstancedMesh) resources.add(o);
    if (o.geometry) resources.add(o.geometry);
    if (o.material) {
      resources.add(o.material);
      for (const value of Object.values(o.material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
  object.removeFromParent();
}
