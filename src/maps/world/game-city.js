import * as T from 'three';

// Measured relative to local geographic east. Keep all geometry in the same
// frame as the surface even at the opposite end of a long great-circle leg.
export function gridRotation(utm, lon, lat) {
  if (!utm.fwd) return 0;
  const [x,n]=utm.fwd(lon-.00001,lat), [X,N]=utm.fwd(lon+.00001,lat);
  return Math.atan2(N-n,X-x);
}

export function gameCity(group, utm, getHeight, excluded, night, stats) {
  const tiles=new Map();
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
  material.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 cityUV;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncityUV=uv;');
    s.fragmentShader='varying vec2 cityUV;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 d=fwidth(cityUV);
      if(cityUV.x>=0.) {
        float windowMask=1.-smoothstep(.06,.48,max(d.x,d.y));
        vec2 pane=smoothstep(vec2(.18),vec2(.24),fract(cityUV))*(1.-smoothstep(vec2(.72),vec2(.82),fract(cityUV)));
        float windows=pane.x*pane.y*windowMask;
        ${night ? `float lit=step(.76,fract(sin(dot(floor(cityUV),vec2(35.2,74.6)))*871.2));
          diffuseColor.rgb+=windows*lit*vec3(.94,.55,.23);` :
          'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.064,.10,.14),windows*.78);'}
      }`);
  };
  material.customProgramCacheKey=()=>night?'world-night':'world-day';
  function remove(slot) {
    const entry=tiles.get(slot);
    if (!entry) return;
    entry.mesh.removeFromParent();
    entry.mesh.geometry.dispose();
    tiles.delete(slot);
  }
  function settle(entry,first) {
    const {mesh,anchors,levels}=entry, attr=mesh.geometry.attributes.position;
    const {x,z}=mesh.position, c=Math.cos(mesh.rotation.y), s=Math.sin(mesh.rotation.y);
    let start=0, changed=false;
    for(let i=0;i<anchors.length;i+=3) {
      const X=x+c*anchors[i]+s*anchors[i+1], Z=z-s*anchors[i]+c*anchors[i+1], end=anchors[i+2];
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
    mesh.position.set(x,0,-north); mesh.rotation.y=gridRotation(utm,lon,lat);
    const count=city.anchors.length/3;
    const entry={mesh,anchors:city.anchors,levels:new Float32Array(count),count,age:0};
    settle(entry,true); tiles.set(t.slot,entry); group.add(mesh);
  }
  let cursor=0;
  function update(point,dt) {
    let count=0, calls=0;
    const refresh=cursor++%Math.max(1,tiles.size);
    let index=0;
    for (const entry of tiles.values()) {
      const p=entry.mesh.position;
      const d=Math.hypot(point.x-p.x,point.z-p.z);
      entry.mesh.visible=d<6100 && point.altitudeM-(stats.meanHeight||0)<4700;
      entry.age+=dt;
      if (entry.mesh.visible) {
        if(index===refresh && entry.age>.32) { settle(entry,false); entry.age=0; }
        count+=entry.count; calls++;
      }
      index++;
    }
    stats.buildings=count; stats.buildingTiles=calls;
  }
  function dispose() { for(const slot of tiles.keys()) remove(slot); material.dispose(); }
  return {install,update,dispose};
}
