import * as T from 'three';

// Single mip chain on all continents. The band-pass residuals cannot replace
// local colour, invent new waterways or project an entire town elsewhere.
export function loadGrain(uniforms,detail) {
  const tex=new T.DataTexture(new Uint8Array([128,128,128,128]),1,1);
  tex.needsUpdate=true;
  uniforms.uGrain={value:tex};
  uniforms.uGrainFade={value:0};
  detail.push(tex);
  const stop=new AbortController();
  const key='material42/biomes.gz';
  if (globalThis.irtifaHasAsset?.(key)) (async()=>{
    const bytes=await globalThis.irtifaSurface(key,stop.signal);
    if (!bytes || stop.signal.aborted) return;
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const pixels=new Uint8Array(await new Response(stream).arrayBuffer());
    if (pixels.length!==512*512*4 || stop.signal.aborted) return;
    const map=new T.DataTexture(pixels,512,512);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.magFilter=T.LinearFilter;
    map.generateMipmaps=true;
    map.anisotropy=2;
    map.needsUpdate=true;
    uniforms.uGrain.value=map;
    detail.push(map);
  })().catch(()=>{ /* base imagery stays usable offline */ });
  return {
    tick(dt){ if (uniforms.uGrain.value!==tex) uniforms.uGrainFade.value=Math.min(1,uniforms.uGrainFade.value+dt*1.65); },
    dispose(){stop.abort();}
  };
}

export const grainShader=`
uniform sampler2D uGrain;
uniform float uGrainFade;
vec3 broadDetail(vec3 c,vec2 uv,float dist,float mask,float elevation,float slope) {
  // Integer cycles in the local geodetic frame keep the pattern fixed when
  // the origin changes. Physical texel footprints drive mip filtering.
  vec2 a=mat2(15.,-7.,6.,19.)*uv;
  vec2 b=mat2(-38.,-19.,21.,-53.)*uv;
  vec2 k=mat2(61.,-105.,117.,55.)*uv;
  vec2 da=dFdx(a),ea=dFdy(a),db=dFdx(b),eb=dFdy(b),dk=dFdx(k),ek=dFdy(k);
  float power=mask*uGrainFade*(1.-smoothstep(10500.,30000.,dist))
        *(1.-smoothstep(.045,.19,slope))*(1.-smoothstep(2100.,3900.,elevation));
  float lum=dot(c,vec3(.23,.68,.09));
  power*=smoothstep(.009,.054,lum)*(1.-smoothstep(.41,.76,min(c.r,min(c.b,c.g))));
  if (power<.002) return c;
  float green=smoothstep(-.005,.033,c.g-c.r)*(1.-smoothstep(.0,.024,c.b-c.g));
  float rust=smoothstep(.06,.26,c.r-c.g);
  float sand=smoothstep(.13,.4,lum)*(1.-rust*.71);
  vec4 weights=mix(vec4(0.,sand,1.-sand,0.),vec4(.72,0.,0.,.28),green);
  vec4 large=textureGrad(uGrain,a,da,ea)-vec4(.502);
  vec4 mid=textureGrad(uGrain,b+.062*large.ra,db,eb)-vec4(.502);
  vec4 micro=textureGrad(uGrain,k+.13*mid.bg,dk,ek)-vec4(.502);
  float trait=dot(large,weights);
  float contrast=dot(large*1.05+mid*.86+micro*.62,weights);
  float shade=clamp(contrast,-.55,.52)*power;
  vec3 tint=mix(vec3(.088,-.033,-.102),vec3(-.065,.044,-.027),green);
  return c*((1.+shade)*(1.+tint*trait*power));
}
`;
