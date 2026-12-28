// Geographic height sources. The flight CPU samples these exact uploads via reliefSampler.
import * as THREE from 'three';
import { gradeGLSL } from './regional-grade.js';
import { geoGLSL } from './precision.js';
import { planTiles, streamTiles } from './surface-stream.js';
import { regionalHeights, regionalBase } from './relief-pages.js';
import { surfaceURL } from './surface-layer.js';

export const elevationInputs = `
  uniform highp sampler2DArray uHeights;
  uniform highp sampler2D uGlobalHeight;
  uniform float uGlobalFade;
  uniform highp sampler2D uRegionalGrid;
  uniform vec3 uRegionalBase;
  // The regional 5° block is already in memory. Use its original
  // endpoint-inclusive nodes as the reference for both sides of a
  // loading seam, without displacing any finer 1° surveys.
  float baseRegional(vec2 st) {
    vec2 p=clamp(st*90.,vec2(0.),vec2(450.));
    ivec2 a=ivec2(min(p,vec2(449.)));
    vec2 t=p-vec2(a);
    float top=mix(texelFetch(uRegionalGrid,a,0).r,texelFetch(uRegionalGrid,a+ivec2(1,0),0).r,t.x);
    float bottom=mix(texelFetch(uRegionalGrid,a+ivec2(0,1),0).r,texelFetch(uRegionalGrid,a+ivec2(1),0).r,t.x);
    return mix(top,bottom,t.y);
  }
  uniform sampler2D uPeak;
  uniform vec4 uPeakArea;
  float horizon(vec3 tc,float h,float lengthM,float cf) {
    vec2 offset=vec2(-.9015/cf,.4327)*lengthM/111195.;
    vec2 uv=tc.xy+offset;
    if (min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))<.001) return 0.;
    float rise=(textureLod(uHeights,vec3(uv,tc.z),0.).r-h)/lengthM;
    return smoothstep(.45,.71,rise);
  }
  float baseHeight(vec2 st) {
    float code = textureLod(uGlobalHeight,st,0.).r;
    return code*code*9000.*uGlobalFade;
  }
  uniform vec3 uRelief[9];
  uniform float uRegional[9];
  uniform vec4 uWorldAnchor;
  uniform float uHeadroom;
  #ifdef WORLD_FLIGHT
    uniform float uSurfaceFade;
    ${gradeGLSL}
  #endif
  uniform vec4 uAirfield;
  uniform vec4 uOtherFields[4];
  uniform int uOtherCount;
  // Keep a loaded mountain continuous across a degree boundary. If a grid is
  // missing, taper only that edge while the neighbour streams in.
  int reliefSlot(vec2 c) {
    return int(mod(c.x,3.))+3*int(mod(c.y,3.));
  }
  float neighbour(vec2 cell, vec2 direction, int layer) {
    vec2 other = wrapCell(cell+direction,1.);
    int i = reliefSlot(other);
    vec3 r = uRelief[i];
    return all(equal(r.xy,other)) && uRegional[i]==uRegional[layer] ? smoothstep(0.,1.,r.z) : 0.;
  }
  // Interpolate the compact grid in highp. Some R16F filter units
  // round the result back to a half, even when the sampler is highp.
  // Clamp all four taps to this page's populated 91×91 rectangle.
  float regionalHeight(vec2 st,int layer) {
    vec2 p=clamp(st*90.,vec2(0.),vec2(90.));
    ivec3 a=ivec3(ivec2(min(p,vec2(89.))),layer);
    vec2 t=p-vec2(a.xy);
    float top=mix(texelFetch(uHeights,a,0).r,texelFetch(uHeights,a+ivec3(1,0,0),0).r,t.x);
    float bottom=mix(texelFetch(uHeights,a+ivec3(0,1,0),0).r,texelFetch(uHeights,a+ivec3(1,1,0),0).r,t.x);
    return mix(top,bottom,t.y);
  }
  // A Mapzen page includes its last sample. Both sides of a
  // mixed-resolution join meet at exactly that edge instead of
  // sinking to the overview. If either fades, retain its base share.
  float regionalJoin(vec2 cell, vec2 st, int layer, vec2 dir, float base) {
    vec2 other=wrapCell(cell+dir,1.);
    int i=reliefSlot(other);
    vec3 r=uRelief[i];
    if(any(notEqual(r.xy,other)) || uRegional[i]==uRegional[layer])return 0.;
    bool local=uRegional[layer]>.5;
    vec2 edge=mix(st,.5+dir*(local?.5:-.5),abs(dir));
    return (regionalHeight(edge,local?layer:i)-base)*smoothstep(0.,1.,r.z);
  }
  // Mirror reliefSampler. The first texel in the adjacent 1200-wide
  // page closes the last interval. 91-wide pages share their endpoints.
  float joinedHeight(vec2 cell,vec2 st,vec2 uv,float h,float here,vec2 adjacent,float corner) {
    vec2 t=max(st*1200.-1199.,vec2(0.));
    vec4 w=vec4(here,adjacent,corner)*vec4(1.-t.x,t.x,1.-t.x,t.x)*vec4(1.-t.y,1.-t.y,t.y,t.y);
    float sum=dot(w,vec4(1.));
    if(sum<=0.)return h;
    float value=w.x*h;
    const float first=.5/1200.;
    if(w.y>0.)value+=w.y*textureLod(uHeights,vec3(first,uv.y,float(reliefSlot(cell+vec2(1.,0.)))),0.).r;
    if(w.z>0.)value+=w.z*textureLod(uHeights,vec3(uv.x,first,float(reliefSlot(cell+vec2(0.,1.)))),0.).r;
    if(w.w>0.)value+=w.w*textureLod(uHeights,vec3(first,first,float(reliefSlot(cell+vec2(1.)))),0.).r;
    return value/sum;
  }
`;
export const displaceGround = `
    vec2 uv = relativeUV(p.xz);
    vec2 cell = wrapCell(uGeoWhole+floor(uv),1.);
    int layer = int(mod(cell.x,3.))+3*int(mod(cell.y,3.));
    // The far ground remains three-dimensional even when detail requests
    // miss. Blend to the local 90 m height field without double-counting.
    vec2 worldUV=(uGeoWhole+uv)/vec2(360.,180.);
    float coarse=baseHeight(worldUV);
    vec2 delta=vec2(1./5400.,0.);
    float gx=baseHeight(worldUV-delta)-baseHeight(worldUV+delta);
    float gz=baseHeight(worldUV-2.*delta.yx)-baseHeight(worldUV+2.*delta.yx);
    vTerrainNormal=normalize(vec3(gx/scale.x,14826.,gz));
    if(uRegionalBase.z>0.) {
      vec2 st=cell-uRegionalBase.xy+fract(uv);
      vec2 edge=min(st,5.-st);
      float weight=smoothstep(0.,1.,uRegionalBase.z)*smoothstep(0.,.004,min(edge.x,edge.y));
      if(weight>0.)coarse=mix(coarse,baseRegional(st),weight);
    }
    float ground=coarse;
    vOcclusion=0.;
    vec3 rec = uRelief[layer];
    if (rec.z > .0 && all(equal(rec.xy,cell))) {
      vec2 st = fract(uv);
      // A medium cell uses only the first 91 by 91 samples of a slot.
      // Clamp derivatives and horizon reads to avoid stale neighbouring bytes.
      bool regional=uRegional[layer]>.5;
      float steps=regional?90.:1200.;
      vec3 tc = vec3((st*steps+.5)/1200.,float(layer));
      float h = regional ? regionalHeight(st,layer) : textureLod(uHeights,tc,0.).r;
      vec2 edge = min(st,1.-st);
      float here=smoothstep(0.,1.,rec.z),fade=here,corner=0.;
      vec2 adjacent=vec2(0.);
      if(min(edge.x,edge.y)<.004) {
        vec2 amount=1.-smoothstep(vec2(0.),vec2(.004),edge);
        vec2 dir=sign(st-.5);
        if(edge.x<.004) { adjacent.x=neighbour(cell,vec2(dir.x,0.),layer);fade*=mix(1.,adjacent.x,amount.x); }
        if(edge.y<.004) { adjacent.y=neighbour(cell,vec2(0.,dir.y),layer);fade*=mix(1.,adjacent.y,amount.y); }
        // Leave the original four-way blend intact at a corner.
        if(amount.x>0. && adjacent.x==0.)ground+=here*amount.x*(1.-amount.y)*regionalJoin(cell,st,layer,vec2(dir.x,0.),coarse);
        if(amount.y>0. && adjacent.y==0.)ground+=here*amount.y*(1.-amount.x)*regionalJoin(cell,st,layer,vec2(0.,dir.y),coarse);
        if(max(edge.x,edge.y)<.004){corner=neighbour(cell,dir,layer);fade*=mix(1.,corner,amount.x*amount.y);}
        if(!regional && max(st.x,st.y)>1199./1200.)h=joinedHeight(cell,st,tc.xy,h,here,adjacent,corner);
      }
      ground += (h-coarse)*fade;
      // Central differences on the DEM instead of per-triangle face normals.
      vec3 dx = vec3(1./1200.,0.,0.), dz = dx.yxz;
      vec3 limit=vec3((steps+.5)/1200.,(steps+.5)/1200.,tc.z);
      float west = textureLod(uHeights,tc-dx,0.).r - textureLod(uHeights,min(tc+dx,limit),0.).r;
      float north = textureLod(uHeights,tc-dz,0.).r - textureLod(uHeights,min(tc+dz,limit),0.).r;
      vTerrainNormal = mix(vTerrainNormal,normalize(vec3(west/scale.x,222390./steps,north)),fade);
      if (!regional && h>40. && length(p.xz)<46000.) {
        float a=max(horizon(tc,h,170.,scale.x),horizon(tc,h,430.,scale.x));
        float b=max(horizon(tc,h,960.,scale.x),horizon(tc,h,2330.,scale.x));
        vOcclusion=max(a,b)*fade;
      }
    }
    if (uPeakArea.w>.0) {
      vec2 st=(uv-uPeakArea.xy)*uPeakArea.z+.5;
      float margin=.5-max(abs(st.x-.5),abs(st.y-.5));
      if (margin>.0) {
        vec4 code=textureLod(uPeak,st,0.);
        ground=mix(ground,dot(code.rg,vec2(65280.,255.))-500.,smoothstep(.0,.13,margin)*uPeakArea.w);
      }
    }
    p.y += clamp(ground,-450.,uHeadroom);
    // Feather the landing area into local relief so a low-resolution
    // DSM cannot bury the pavement during the approach.
    vec2 planar=p.xz;
    #ifdef WORLD_FLIGHT
      planar=(mat3(modelMatrix)*p).xz;
    #endif
    if (uAirfield.w>0.) {
      float planarMix = 1.-smoothstep(uAirfield.w,uAirfield.w+1800.,distance(planar,uAirfield.xy));
      float level=uAirfield.z;
      #ifdef WORLD_FLIGHT
        if (uGradeCount>0 && planarMix>0.) level=surveyGrade(planar)-.35;
      #endif
      p.y = mix(p.y,level,planarMix);
      vTerrainNormal = mix(vTerrainNormal,vec3(0.,1.,0.),planarMix);
    }
    for(int i=0; i<uOtherCount; ++i) {
      vec4 field=uOtherFields[i];
      vec2 d=planar-field.xy;
      if(dot(d,d)<(field.w+1800.)*(field.w+1800.)){
        float fade=1.-smoothstep(field.w,field.w+1800.,length(d));
        p.y=mix(p.y,field.z,fade);
        vTerrainNormal=mix(vTerrainNormal,vec3(0.,1.,0.),fade);
      }
    }
`;
export const fadeDepth = `
    #ifdef WORLD_FLIGHT
      // Let the incoming region show through the distant ground, even
      // where the two surveys disagree. Never move the aircraft depth.
      if(uSurfaceFade>0. && isPerspectiveMatrix(projectionMatrix)){
        float bias=1.-.42*smoothstep(300.,1400.,gl_Position.w);
        #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
          vFragDepth=1.+gl_Position.w*bias;
        #else
          gl_Position.z+=projectionMatrix[3].z*(1./bias-1.);
        #endif
      }
    #endif
`;

export const reliefVertex = geoGLSL + `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vWorld, vTerrainNormal;
  varying float vOcclusion;
  ${elevationInputs}
  void main() {
    vTerrainNormal = vec3(0.,1.,0.);
    vec3 p = position;
    vec2 shift = uGeoPhase;
    if (uGeoBasis.x < .34) shift.x = 0.;
    vec2 grid = p.xz*(144./95000.);
    vec2 q = grid-shift*(1.-smoothstep(vec2(75.),vec2(114.),abs(grid)));
    vec2 outer = max(vec2(0.),(abs(q)-76.)/68.);
    vec2 scale = vec2(max(.34,uGeoBasis.x),1.);
    p.xz = q*46.3312834*scale + sign(q)*outer*outer*outer*88400.;
    #ifdef WORLD_FLIGHT
      // Keep the dense central grid and stretch only the distant skirt.
      // Match the physical horizon used by the simulator camera at FL350.
      float extent = clamp(1.06*sqrt(3185500.*max(0.,cameraPosition.y)),80000.,320000.);
      float farScale = max(1.,1.18*extent/90000.);
      p.xz *= mix(1.,farScale,smoothstep(31000.,89000.,length(p.xz)));
    #endif
    ${displaceGround}
    vWorld = (modelMatrix * vec4(p,1.)).xyz;
    gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
    #include <logdepthbuf_vertex>
    ${fadeDepth}
  }
`;

export function relief(renderer, uniforms, decodeHeight) {
  const base = new THREE.DataTexture(new Uint8Array(1),1,1,THREE.RedFormat);
  base.wrapS=THREE.RepeatWrapping;
  base.minFilter=base.magFilter=THREE.LinearFilter;
  base.needsUpdate=true;
  uniforms.uGlobalHeight={value:base};
  uniforms.uGlobalFade={value:0};
  const source = new AbortController();
  let ready=false, width=5400, height=2700;
  async function loadBase() {
    if (renderer.capabilities.maxTextureSize<2048) return;
    const bytes=await globalThis.irtifaSurface?.('relief.gz',source.signal);
    const file=bytes ? new Response(bytes) : await fetch(surfaceURL('relief.gz'),{signal:source.signal,credentials:'omit'});
    if (!file.ok || !file.body) return;
    const data=await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (source.signal.aborted || data.byteLength!==5400*2700) return;
    // Texture dimensions are immutable after the first GPU upload.
    let pixels=new Uint8Array(data);
    if (renderer.capabilities.maxTextureSize<5400) {
      const factor=renderer.capabilities.maxTextureSize>=2700 ? 2 : 3;
      width=5400/factor; height=2700/factor;
      const reduced=new Uint8Array(width*height);
      for(let line=0;line<height;line++){
        const row=line*5400*factor;
        for(let x=0;x<width;x++){
          const i=row+x*factor;
          reduced[line*width+x]=(pixels[i]+pixels[i+1]+pixels[i+5400]+pixels[i+5401]+2)>>2;
        }
      }
      pixels=reduced;
    }
    const grid=new THREE.DataTexture(pixels,width,height,THREE.RedFormat);
    grid.wrapS=THREE.RepeatWrapping;
    grid.minFilter=grid.magFilter=THREE.LinearFilter;
    grid.needsUpdate=true;
    // This texture is bound through a custom uniform. Three's regular
    // material texture scan cannot see it behind a native region.
    renderer.initTexture(grid);
    uniforms.uGlobalHeight.value=grid;
    ready=true;
    base.dispose();
  }
  loadBase().catch(()=>{}); // Detailed streaming is independent of the overview.
  const heights = new THREE.DataArrayTexture(null,1200,1200,9);
  heights.format = THREE.RedFormat;
  heights.type = THREE.HalfFloatType;
  heights.magFilter = heights.minFilter = THREE.LinearFilter;
  heights.source.dataReady = false;
  heights.needsUpdate = true;
  renderer.initTexture(heights);
  const cells = Array.from({length:9},()=>new THREE.Vector3(-1,-1,0));
  uniforms.uRelief = { value:cells };
  const regional=new Float32Array(9);
  uniforms.uRegional={value:regional};
  const secondary=globalThis.irtifaHasAsset?.('relief42/0-1')
    ? regionalHeights(globalThis.irtifaSurface,source.signal) : null;
  const reserve=regionalBase(uniforms,secondary,renderer);
  uniforms.uHeights = { value:heights };
  uniforms.uOtherFields = {value:Array.from({length:4},()=>new THREE.Vector4())};
  uniforms.uOtherCount = {value:0};
  uniforms.uGradeCount = { value:0 };
  uniforms.uGradeBend = { value:new THREE.Vector3(-1,0,0) };
  uniforms.uGradeBase = { value:Array.from({length:6},()=>new THREE.Vector4()) };
  uniforms.uGradeAxis = { value:Array.from({length:6},()=>new THREE.Vector4()) };
  uniforms.uAirfield = { value:new THREE.Vector4(0,0,0,0) };
  uniforms.uHeadroom = { value:8000 };
  const heightPage=t=>'h52/'+t.x+'-'+t.y;
  const known=t=>globalThis.irtifaHasAsset(heightPage(t)) ||
    globalThis.irtifaHasAsset('v1/dem/'+t.x+'/'+t.y+'.gz');
  const stream = streamTiles(async (tile,signal) => {
    if (decodeHeight && globalThis.irtifaHasAsset?.(heightPage(tile))) {
      try {
        const data=await globalThis.irtifaSurface(heightPage(tile),signal);
        const block=data && await decodeHeight(data,signal);
        if (block?.byteLength===1200*1200*2) return {block, close(){}};
      } catch (e) {
        if(signal.aborted)throw e;
        stream.stats.heightRetries=(stream.stats.heightRetries||0)+1;
      }
      if(signal.aborted)return null;
    }
    const id = 'v1/dem/'+tile.x+'/'+tile.y+'.gz';
    let bytes;
    try { bytes=await globalThis.irtifaSurface?.(id,signal); }
    catch (e) { if (signal.aborted || !secondary) throw e; }
    if (!bytes && globalThis.irtifaStage) return secondary?.(tile,signal) ?? null;
    const res = bytes ? new Response(bytes) : await fetch(surfaceURL(id),{signal,credentials:'omit'});
    if (res.status === 204 || res.status === 404) return null;
    if (!res.ok || !res.body) throw Error('Elevation '+res.status);
    const block = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (block.byteLength !== 1200*1200*2) throw Error('DEM size');
    return { block, close(){} };
  }, (tile, data) => {
    const n=data.regional ? 91 : 1200;
    const src = new THREE.DataTexture(new Uint16Array(data.block),n,n,THREE.RedFormat,THREE.HalfFloatType);
    renderer.copyTextureToTexture(src,heights,null,new THREE.Vector3(0,0,tile.slot));
    src.dispose();
    regional[tile.slot]=Number(!!data.regional);
    cells[tile.slot].set(tile.x,tile.y,0);
  }, dt => {
    for (const c of cells) if (c.x >= 0) c.z = Math.min(1,c.z+dt*.74);
  }, globalThis.irtifaHasAsset ? known : null);
  let age = 1;
  let live;
  return { stats:stream.stats, update(p,dt) {
    if (live!==globalThis.irtifaWorldLive) { live=globalThis.irtifaWorldLive; stream.plan([]); age=1; }
    if (ready) uniforms.uGlobalFade.value=Math.min(1,uniforms.uGlobalFade.value+dt*.82);
    stream.stats.globalRelief=ready;
    if (ready) {
      // Estimate the height of the local landscape from the always-resident
      // overview, independent of late detail tiles. Interpolate at cell edges.
      const data=uniforms.uGlobalHeight.value.image.data;
      const x=(p.lon+180)*(width/360)-.5, y=Math.max(0,Math.min(height-1,(90-p.lat)*(height/180)-.5));
      const i=Math.floor(x),j=Math.floor(y);
      const code=(u,v)=>data[Math.min(v,height-1)*width+(u+width)%width]/255;
      const row=v=>THREE.MathUtils.lerp(code(i,v),code(i+1,v),x-i);
      stream.stats.meanHeight=9000*THREE.MathUtils.lerp(row(j),row(j+1),y-j)**2;
    }
    const field = uniforms.uAirfield.value;
    uniforms.uHeadroom.value = Math.max(p.altitudeM-260,field.w>0 ? field.z+250 : -450);
    age += dt;
    if (age > .3) {
      stream.plan(planTiles(p,18000).slice(0,4));
      age = 0;
    }
    stream.tick(dt);
    reserve.update(p,dt);
    const slot=(Math.floor(p.lon+180)%3)+3*(Math.min(179,Math.floor(90-p.lat))%3);
    stream.stats.heightSource=stream.stats.loaded ? (regional[slot]?'mapzen-z6':'copernicus-90') : ready?'global':'loading';
  }, dispose() { source.abort(); reserve.dispose(); uniforms.uGlobalHeight.value.dispose(); stream.dispose(); heights.dispose(); } };
}
