import * as THREE from 'three';

// The nine-metre, six-light module and elevation bands of terminal_panels
// in tools/geo/airports_facades.py. Synthesise the small shared tile once,
// before mounting a field. Alpha stores the linear window emission mask,
// not transparency. Use a second bay to break up the repeating doors.
const W=256, H=256;
let pixels, panelSource;
function terminalPanels() {
  const data=new Uint8Array(4*W*H);
  function rect(x,y,w,h,r,g,b,e=0) {
    for (let v=y;v<y+h;v++) {
      let i=4*(v*W+x);
      for (let u=0;u<w;u++) {
        data[i++]=r; data[i++]=g; data[i++]=b; data[i++]=e;
      }
    }
  }
  rect(0,0,W,H,202,208,211);
  for (let i=0;i<12;i++) rect(Math.round(i*W/12),0,1,103,154,160,163);
  for (let y=15;y<103;y+=19) rect(0,y,W,1,166,172,175);
  rect(0,0,W,6,118,121,126);
  // Louvered service and personnel doors at apron level.
  for (const x of [12,173]) {
    rect(x,0,15,49,77,87,94);
    rect(x+1,1,13,46,110,118,124);
    rect(x+2,30,11,13,58,78,91);
    rect(x+11,20,2,3,199,198,187);
    rect(x-1,48,17,2,87,93,97);
  }
  rect(72,0,32,61,70,77,85);
  rect(74,0,28,58,117,123,126);
  for (let y=0;y<57;y+=4) rect(74,y,28,1,90,98,104);
  rect(0,96,W,8,115,125,134);
  rect(0,101,W,3,203,212,219);
  rect(0,104,W,128,54,62,71);
  const intensity=[172,190,98,0,167,127,58,0,141,210,185,0];
  for (let i=0;i<12;i++) {
    const x=Math.round(i*W/12)+1, w=Math.round((i+1)*W/12)-x-1;
    for (let y=107;y<229;y++) {
      const t=(y-107)/122, band=(i*7%11)-5;
      const sky=Math.round((.34*t+.66*t*t)*66+band-9);
      const glow=Math.min(255,Math.round(intensity[i]*(.45+.55*t)*(t>.88 ? 1.23 : 1)));
      rect(x,y,w,1,76+sky,108+sky,129+sky,glow);
    }
    // Low silhouettes behind lit glazing, as in SF's terminal_panels.
    // Keep the daytime reflection continuous and vary only the mask.
    if (intensity[i]) for (let k=0;k<1+i%3;k++) {
      const span=2+(i+3*k)%5, h=8+(7*i+11*k)%14;
      const left=x+1+(5*i+7*k)%(w-span-2);
      for (let v=107;v<107+h;v++) for (let u=left;u<left+span;u++) {
        data[4*(v*W+u)+3]=16;
      }
    }
    rect(x,117,1,103,157,180,193,Math.round(intensity[i]*.6));
    rect(x,137,w,2,58,68,78);
    rect(x,223,w,3,141,155,160,intensity[i]?222:0);
    if (i%3===2) rect(x+w-1,108,1,120,137,149,157);
  }
  rect(0,231,W,3,113,124,137);
  rect(0,234,W,18,210,215,219);
  for (let x=0;x<W;x+=32) rect(x,234,1,18,170,177,183);
  rect(0,252,W,2,115,126,134);
  rect(0,254,W,2,227,226,219);
  return data;
}

// Put standing seams and skylight bands along the longest surveyed wall.
// Origin and direction stay local to the footprint after a grid rotation.
export function roofFrame(outer) {
  let a,b,longest=-1;
  for (let i=0;i<outer.length;i++) {
    const p=outer[i],q=outer[(i+1)%outer.length], d=p.distanceToSquared(q);
    if (d>longest) { a=p; b=q; longest=d; }
  }
  const length=Math.sqrt(longest)||1;
  const c=(b.x-a.x)/length, s=(b.y-a.y)/length;
  return {x:a.x,z:a.y,c,s,kind:2+.4*((length*.173)%1)};
}

const finish=/* glsl */`
  vec2 metres=vDetail.xy;
  vec2 pixel=max(fwidth(metres),vec2(.001));
  float roughSurface=.82;
  if (vDetail.z<2.5) {
    float variation=clamp((vDetail.z-2.)*2.5,0.,1.);
    float rib=abs(fract(metres.y/.76+.5)-.5);
    float sheet=(1.-smoothstep(.018,.10,rib))*(1.-smoothstep(.06,.65,pixel.y));
    vec2 seam=abs(fract(metres/vec2(12.,6.)+.5)-.5);
    float joint=(1.-smoothstep(.001,.009,min(seam.x,seam.y)))*(1.-smoothstep(.12,1.8,max(pixel.x,pixel.y)));
    vec2 bay=abs(fract(metres/vec2(29.,16.))-.5);
    float light=(1.-smoothstep(.334,.35,bay.x))*(1.-smoothstep(.046,.058,bay.y));
    light*=smoothstep(.35,.64,variation)*(1.-smoothstep(1.5,7.,max(pixel.x,pixel.y)));
    float pane=smoothstep(.006,.028,abs(fract(metres.x/2.)-.5));
    vec3 metal=vec3(.52,.55,.57)*(.76+.24*variation-.12*sheet-.25*joint);
    diffuseColor.rgb=mix(metal,vec3(.113,.215,.25),light*pane);
    totalEmissiveRadiance += vec3(.14,.09,.045)*airportNight*light*pane;
    roughSurface=.76-.38*light;
  } else if (vDetail.z>3.5) {
    // Plain apron-facing shell. As in airports_facades.py's corrugated
    // cladding, use 4 m panels, 2 m stiffeners and a high window strip.
    float y=vMapUv.y*(metres.y+.4)-.4;
    vec2 d=max(fwidth(vec2(metres.x,y)),vec2(.001));
    vec2 seam=abs(fract(vec2(metres.x*.25,y*.5)+.5)-.5)*vec2(4.,2.);
    vec2 line=(1.-smoothstep(vec2(.018),vec2(.048)+d*.42,seam))*(1.-smoothstep(.1,.75,d));
    float rib=.06*cos(23.56*metres.x)*(1.-smoothstep(.04,.21,d.x));
    vec3 metal=vec3(.45,.49,.53)*(1.+rib-.31*line.x-.16*line.y);
    float glass=(1.-smoothstep(.032,.046,abs(vMapUv.y-.86)))*(1.-line.x);
    glass*=1.-smoothstep(.6,2.5,d.y);
    diffuseColor.rgb=mix(metal,vec3(.063,.097,.126),glass)*(.67+.33*smoothstep(.1,2.,y));
    totalEmissiveRadiance+=vec3(.18,.14,.086)*airportNight*glass;
    roughSurface=.78-.36*glass;
  } else {
    float height=metres.y;
    float y=vMapUv.y*(height+.4)-.4;
    float base=min(height*.4,5.25);
    float top=height-min(height*.1,1.3);
    float floors=max(1.,floor((top-base)/5.6+.4));
    float storey=(y-base)*floors/(top-base);
    vec2 coord=vMapUv;
    if (y<base) coord.y=.4*y/base;
    else if (y>=top) coord.y=.9+.1*(y-top)/(height-top);
    else {
      coord.y=.4+.5*fract(storey);
      coord.x+=floor(storey)*(5./12.);
    }
    vec4 wall=texture2D(map,coord);
    float shade=.63+.37*smoothstep(-.4,3.6,y);
    float glass=smoothstep(.03,.105,wall.b-wall.r);
    float bay=fract(floor(metres.x/9.)*.75487767);
    float scale=1.+(.22*bay-.11)*(1.-smoothstep(1.,5.,pixel.x));
    float rim=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normalize(vNormal)))),3.);
    diffuseColor.rgb=wall.rgb*shade*scale+vec3(.115,.16,.212)*(rim*glass);
    // Break up the 18 m lighting repeat across levels. At distance
    // converge to the average instead of flickering between lit bays.
    float level=floor(clamp(storey,0.,floors-.001));
    float occupancy=.32+.68*smoothstep(.05,.42,fract(bay*3.42+level*.618));
    float farGlass=smoothstep(1.5,6.,max(pixel.x,pixel.y));
    occupancy=mix(occupancy,.82,farGlass);
    float cool=smoothstep(.68,.95,fract(bay+.382*level));
    vec3 lamps=mix(vec3(.95,.63,.34),vec3(.61,.76,.85),mix(cool,.18,farGlass));
    vec3 spill=diffuseColor.rgb*vec3(.095,.081,.067)*(1.-smoothstep(base-.5,base+1.,y));
    totalEmissiveRadiance += airportNight*(lamps*wall.a*occupancy*scale+spill);
    roughSurface=.79-.49*glass;
  }
`;

// Standard node materials read emissiveMap.rgb, not the spare alpha
// channel in the facade atlas. Average 2×2 cells for the optional 64 KiB
// night mask. Share the immutable pixels but not the texture lifetime.
let windows;
function windowMap() {
  if (!windows) {
    windows=new Uint8Array(W*H);
    let out=0;
    for (let y=0;y<H;y+=2) for (let x=0;x<W;x+=2) {
      const i=4*(y*W+x)+3, j=i+4*W;
      const light=Math.round((pixels[i]+pixels[i+4]+pixels[j]+pixels[j+4])*.25);
      windows[out++]=light;
      windows[out++]=light;
      windows[out++]=light;
      windows[out++]=255;
    }
  }
  const map=new THREE.DataTexture(windows,W/2,H/2);
  map.wrapS=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

function terminalTexture() {
  pixels ??= terminalPanels();
  const map=new THREE.DataTexture(pixels,W,H);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.anisotropy=4;
  map.generateMipmaps=map.needsUpdate=true;
  // Immutable texels, shared even across departure and nearby fields.
  // Attach the shared source after setting this handle's upload flag so
  // mounting a field never dirties one which has already been drawn.
  if (panelSource) map.source=panelSource;
  else panelSource=map.source;
  return map;
}

export function terminalMaterial(night, stock=false, map=terminalTexture()) {
  const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide});
  mat.name='world-terminal';
  if (stock) {
    if (night>0) {
      mat.emissiveMap=windowMap();
      mat.emissive.setRGB(.71,.50,.29).multiplyScalar(night);
    }
    return mat;
  }
  mat.customProgramCacheKey=()=>'world-terminal-v1';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.airportNight={value:night};
    shader.vertexShader='attribute vec3 detail; varying vec3 vDetail;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDetail=detail;');
    shader.fragmentShader='varying vec3 vDetail; uniform float airportNight;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',finish)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughSurface;');
  };
  return mat;
}
