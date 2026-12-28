import { surfaceFrame, placeSurface } from './surface-frame.js';
import { cityDaylight } from './city-daylight.js';
import { roofSurvey } from './roof-survey.js';
import { buildingKit } from './building-kit.js';
import * as T from 'three';

// Measured relative to local geographic east. Keep all geometry in the same
// frame as the surface even at the opposite end of a long great-circle leg.
export function gridRotation(utm, lon, lat) {
  if (!utm.fwd) return 0;
  const [x,n]=utm.fwd(lon-.00001,lat), [X,N]=utm.fwd(lon+.00001,lat);
  return Math.atan2(N-n,X-x);
}

export function gameCity(group, utm, getHeight, excluded, night, stats, uniforms) {
  const roof=roofSurvey(utm,uniforms,night);
  const tiles=new Map(),kit=buildingKit(night,roof);
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
  material.onBeforeCompile=s=>{
    const vary='varying vec2 cityUV;\n'+(night?'':'flat varying float vBayPhase;\n');
    s.vertexShader=vary+s.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      cityUV=uv;
      ${night?'':'vBayPhase=fract(uv.x); cityUV.x=floor(uv.x);'}`);
    s.fragmentShader=(night?'':cityDaylight)+vary+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 d=fwidth(cityUV);
      if(cityUV.x>=0.) {
        float windowMask=1.-smoothstep(.06,.48,max(d.x,d.y));
        vec2 pane=smoothstep(vec2(.18),vec2(.24),fract(cityUV))*(1.-smoothstep(vec2(.72),vec2(.82),fract(cityUV)));
        float windows=pane.x*pane.y*windowMask;
        ${night ? `float lit=step(.76,fract(sin(dot(floor(cityUV),vec2(35.2,74.6)))*871.2));
          diffuseColor.rgb+=windows*lit*vec3(.94,.55,.23);` :
          `vec3 wall=diffuseColor.rgb;
          float facade=smoothstep(.006,.052,wall.b-wall.r);
          wall*=.26+.58*sqrt(wall);
          diffuseColor.rgb=dayFacade(wall,cityUV,d,facade,vBayPhase);`}
      } ${night?'':'else { diffuseColor.rgb*=.22+.48*diffuseColor.rgb; }'}`);
    roof?.(s,'cityUV.x<0.');
  };
  material.customProgramCacheKey=()=>night?'world-night':'world-day';
  function remove(slot) {
    const entry=tiles.get(slot);
    if (!entry) return;
    entry.mesh.removeFromParent();
    entry.mesh.geometry.dispose();
    entry.blocks?.geo.dispose();
    tiles.delete(slot);
  }
  function settle(entry,first) {
    const {mesh,anchors,levels}=entry, attr=mesh.geometry.attributes.position;
    const {x,z}=mesh.position, [a,b,k,d]=entry.axes;
    let start=0, changed=false;
    for(let i=0;i<anchors.length;i+=3) {
      const X=x+a*anchors[i]+k*anchors[i+1], Z=z+b*anchors[i]+d*anchors[i+1], end=anchors[i+2];
      const j=i/3;
      if (first && excluded(X,Z)) {
        attr.array.fill(0,3*start,3*end); levels[j]=NaN; entry.count--;
      }
      if (Number.isFinite(levels[j])) {
        const h=getHeight(X,Z), dh=h-levels[j];
        if (Math.abs(dh)>.15) {
          for(let k=start;k<end;k++) attr.array[3*k+1]+=dh;
          levels[j]=h; changed=true;
        }
      }
      start=end;
    }
    const batch=entry.blocks;
    if(batch) {
      let moved=false;
      const data=batch.place.array;
      for(let j=0;j<batch.count;j++) {
        const i=j*4;
        if(data[i+1]===-10000)continue;
        const u=x+a*data[i]+k*data[i+2],v=z+b*data[i]+d*data[i+2];
        const height=first&&excluded(u,v)?-10000:getHeight(u,v);
        if(height===-10000)entry.count--;
        if(Math.abs(height-data[i+1])>.15){data[i+1]=height;moved=true;}
      }
      if(moved)batch.place.needsUpdate=true;
    }
    if(changed) { attr.needsUpdate=true; mesh.geometry.boundingSphere=null; }
  }
  function install(t,city) {
    remove(t.slot);
    if(!city) return;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/16384)))*180/Math.PI;
    const lon=(t.x+.5)*360/16384-180, [x,north]=utm.fwd(lon,lat);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(city.pos,3));
    g.setAttribute('uv',new T.BufferAttribute(city.uv,2));
    g.setAttribute('color',new T.BufferAttribute(city.rgb,3,true));
    g.setIndex(new T.BufferAttribute(city.faces,1));
    const mesh=new T.Mesh(g,material);
    mesh.name='world-city-'+t.key;
    const axes=surfaceFrame(utm,lon,lat);
    mesh.position.set(x,0,-north); placeSurface(mesh,axes);
    const count=city.anchors.length/3;
    const blocks=kit.attach(mesh,city.houses || []);
    const entry={mesh,axes,blocks,anchors:city.anchors,levels:new Float32Array(count),count:count+(blocks?.count||0),age:0};
    settle(entry,true); tiles.set(t.slot,entry); group.add(mesh);
  }
  let cursor=0;
  function update(point,dt) {
    let count=0, calls=0, reused=0;
    const refresh=cursor++%Math.max(1,tiles.size);
    let index=0;
    for (const entry of tiles.values()) {
      const p=entry.mesh.position;
      const d=Math.hypot(point.x-p.x,point.z-p.z);
      entry.mesh.visible=d<6100 && point.altitudeM-(stats.meanHeight||0)<4700;
      entry.age+=dt;
      if (entry.mesh.visible) {
        if(index===refresh && entry.age>.32) { settle(entry,false); entry.age=0; }
        count+=entry.count; calls++; reused+=entry.blocks?.count||0;
      }
      index++;
    }
    stats.buildings=count; stats.kitInstances=reused; stats.buildingTiles=calls;
  }
  function dispose() { for(const slot of tiles.keys()) remove(slot); material.dispose(); kit.dispose(); }
  return {install,update,dispose};
}
