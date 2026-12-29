import { Vector4 } from 'three';

// The sky switches to moonlight as soon as the sun sets. Use the lamp
// layout from then on (its channels differ from the day road mask), but
// bring its output up gradually, reaching full strength at civil dusk.
export function lampPower(nightK) {
  if(!(nightK>0))return 0;
  const x=Math.min(1,nightK*(8/6));
  return x*x*(3-2*x)+.5*x*(1-x)*(1-x);
}

// The lights and reflected horizon share a single uniform. Keep the sun
// in the survey frame, the same frame as the rotated sky environment.
export function twilightSun(ctx) {
  const k=lampPower(ctx.nightK);
  if(k<=0||k>=1)return;
  const {x,y,z}=ctx.sunDirection??{x:0,y:0,z:-1};
  return {value:new Vector4(x,y,z,k)};
}

export const twilightSky = /* glsl */`
  float dusk=uTwilightSun.w;
  float violet=smoothstep(.06,.72,dusk);
  vec3 skyDome=mix(vec3(.060,.062,.073),vec3(.073,.078,.104),smoothstep(0.,.44,dusk));
  vec3 sunset=mix(vec3(.028,.012,.009),vec3(.055,.015,.026),violet);
  vec3 lowSun=uTwilightSun.xyz;
  #ifdef USE_ENVMAP
    lowSun=lowSun*envMapRotation;
  #endif
`;
