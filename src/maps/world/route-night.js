import * as T from 'three';
import { createUtm } from '../utm.js';

const zone=createUtm('EPSG:32635');
export function nightLights(u){
  const pos=new T.Vector4(1e7,1e7,1,0);
  u.uNight={value:0};
  u.uLampPos={value:pos};
  u.uCityLamp={value:null};
  let released=false,started=false;
  async function load(){
    const raw=globalThis.irtifaSurface?.('istanbul-lamps.gz');
    if (!raw) return;
    const zipped=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=await new Response(zipped).arrayBuffer();
    if(released||data.byteLength!==2048*2048*2)return;
    const atlas=new T.DataTexture(new Uint8Array(data),2048,2048,T.RGFormat);
    atlas.magFilter=T.LinearFilter;
    atlas.minFilter=T.LinearMipmapLinearFilter;
    atlas.generateMipmaps=true;
    atlas.needsUpdate=true;
    u.uCityLamp.value=atlas;
  }
  return {
    setNight(on){u.uNight.value=Number(on);},
    update({lon,lat}){
      if (!u.uNight.value)return;
      if(Math.abs(lon-29)>1.7||Math.abs(lat-41)>1.35){
        pos.set(1e7,1e7,1,0);return;
      }
      if(!started){started=true;load().catch(()=>{});}
      if(!u.uCityLamp.value)return;
      const [e,n]=zone.fwd(lon,lat);
      const g=(lon-27)*Math.PI/180*Math.sin(lat*Math.PI/180);
      pos.set(e-665970.929,4543471.274-n,Math.cos(g),Math.sin(g));
    },
    dispose(){released=true;u.uCityLamp.value?.dispose();}
  };
}

export const nightSky=`
vec3 nightSky(vec3 ray,float path) {
  float m=length(ray-normalize(vec3(.42,.135,-.91)));
  vec3 sky=mix(vec3(.002,.005,.017),vec3(.043,.055,.087),path);
  // Fixed celestial directions, with extinction toward the horizon.
  vec2 p=ray.xz*425.;
  float h=fract(sin(dot(floor(p),vec2(35.67,84.32)))*4192.87);
  float star=smoothstep(.996,1.,h)*(1.-smoothstep(.06,.42,length(fract(p)-.5)));
  sky+=vec3(.58,.73,1.)*(.19*star*smoothstep(.08,.33,ray.y)+
    .074*exp(-9.*m)+.23*exp(-46.*m)+1.25*(1.-smoothstep(.007,.009,m)));
  return mix(sky,mix(vec3(.006,.010,.021),vec3(.048,.052,.068),path),uShowers);
}`;

export const nightShader=`
uniform vec4 uLampPos;
uniform sampler2D uCityLamp;
// Jitter individual lamps in the 24 m road-density grid. Fade their
// contrast once a pixel covers a block so distant roads stay steady.
float streetGlow(vec2 tr,float pixel) {
  vec2 cell=tr/17.;
  vec3 q=fract(floor(cell).xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  vec3 r=fract((q.xxy+q.yzz)*q.zyx);
  vec2 d=fract(cell)-(.14+.72*r.xy);
  float glow=exp(-dot(d,d)*mix(98.,16.,smoothstep(2.,14.,pixel)));
  return mix(.13+glow*(.54+3.35*r.z*r.z),.25,smoothstep(5.,23.,pixel));
}
vec3 nightGround(vec3 land,vec2 uv,vec2 offset,float dist){
  vec3 direction=normalize(vWorld-cameraPosition);
  vec3 haze=skyRadiance(direction);
  vec3 base=vec3(.0012,.0028,.006)+land*vec3(.025,.049,.089);
  vec2 tr=uLampPos.xy+mat2(uLampPos.z,-uLampPos.w,uLampPos.w,uLampPos.z)*(offset*vec2(1.0028,.9987));
  vec2 local=(tr+vec2(18432.,28672.))/49152.;
  vec2 border=min(local,1.-local);
  float region=smoothstep(.002,.07,min(border.x,border.y));
  vec3 light=vec3(0.);
  vec4 lamps=vectorDetail(uv,dist);
  float pixel=max(1.,length(fwidth(offset)));
  if(region>.0){
    vec2 e=textureLod(uCityLamp,local,max(0.,log2(pixel/34.))).rg;
    vec2 bloom=textureLod(uCityLamp,local,3.25).rg;
    e=e*e;
    bloom=bloom*bloom;
    light=(vec3(.49,.175,.045)*e.r+vec3(.77,.639,.423)*e.g)*(1.-.84*lamps.a);
    light*=streetGlow(tr,pixel);
    light+=vec3(.166,.074,.037)*(bloom.r+bloom.g)*(.46+1.0*uShowers);
    light*=region;
  }
  light+=lamps.rgb*lamps.a*1.5;
  float wet=smoothstep(.005,.075,land.b-land.r);
  float glint=pow(max(0.,dot(normalize(direction.xz+vec2(.00001)),normalize(vec2(.42,-.91)))),100.);
  base+=vec3(.067,.105,.157)*wet*glint*(1.-uShowers)*smoothstep(-.5,-.11,direction.y);
  float transmission=exp(-max(0.,dist-440.)*(.000044+uShowers*.000144));
  vec3 rgb=mix(haze,base+light,transmission);
  return mix(rgb,haze,smoothstep(33500.,67400.,dist));
}`;

