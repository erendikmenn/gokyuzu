// ROUTE_RELIEF fragment chunk. Pass linear albedo before land grading and
// the unit camera-to-ground ray. The caller applies ocean coverage and haze.
export const seaShader = `
vec3 daySea(vec3 rgb, vec2 uv, vec3 sight, float dist, float ocean) {
  // Integer turns per degree on both axes. Take gradients before diverging
  // at the coast so even a one-pixel inlet gets the right mip levels.
  vec2 fetchUV = mat2(9.,-14.,4.,37.)*uv;
  vec2 waveUV = mat2(67.,-137.,31.,359.)*uv;
  vec2 fx = dFdx(fetchUV), fy = dFdy(fetchUV);
  vec2 wx = dFdx(waveUV), wy = dFdy(waveUV);
  if (ocean <= 0.) return rgb;
  float fade = uRockFade*(1.-smoothstep(5500.,18000.,dist));
  float wind = (textureGrad(uCliff,fetchUV,fx,fy).g-.272)*fade;
  float wave = (textureGrad(uStone,waveUV,wx,wy).g-.25)*fade;

  // Reject neutral light leaking off the bank. Retain the green signal of
  // shallow water without interpreting a pale beach as a luminous shoal.
  vec2 water = clamp(rgb.gb-rgb.r,vec2(.018,.038),vec2(.135,.155));
  vec3 body = vec3(.002,water*vec2(.82,.74));
  body *= (.74+.26*ocean)*clamp(1.+5.*wind+.85*wave,.55,1.52);

  // A rough surface reflects more of the pale sky at grazing angles.
  // Approximate its broad gradient without marching the sky's cloud noise.
  float grazing = 1.-clamp(-sight.y,0.,1.);
  float rim = grazing*grazing;
  vec3 sky = mix(vec3(.07,.21,.41),vec3(.54,.68,.81),rim);
  float reflection = (.022+.39*rim*rim)*clamp(1.+6.*wind+2.*wave,.4,1.8);
  vec3 sea = mix(body,sky,reflection);

  // The reflected sun shares the sky halo's axis. Wind streaks break the
  // broad highlight into filtered crests, even outside its brightest core.
  float sun = max(0.,dot(sight,normalize(vec3(-.56,-.69,.44))));
  float glint = smoothstep(.045,.18,wave+1.35*wind);
  float light = (.009*glint + pow(sun,32.)*(.038+.34*glint))*(1.-uShowers);
  return sea + vec3(1.,.91,.76)*light*ocean;
}
`;
