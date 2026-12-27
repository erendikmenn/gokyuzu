// ROUTE_RELIEF fragment chunk. Pass linear albedo before land grading and
// the unit camera-to-ground ray. The caller applies ocean coverage and haze.
export const seaShader = `
vec3 daySea(vec3 rgb, vec2 uv, vec3 sight, float dist, float ocean) {
  // Integer turns per degree on both axes. Take gradients before diverging
  // at the coast so even a one-pixel inlet gets the right mip levels.
  vec2 fetchUV = mat2(6.,-8.,3.,17.)*uv;
  vec2 waveUV = mat2(127.,-123.,49.,482.)*uv;
  vec2 fx = dFdx(fetchUV), fy = dFdy(fetchUV);
  vec2 wx = dFdx(waveUV), wy = dFdy(waveUV);
  if (ocean <= 0.) return rgb;
  // Centre each material at its mean green value so filtering at long
  // range and the initial texture upload both tend to the same flat sea.
  float fade = uRockFade*(1.-smoothstep(5500.,18000.,dist));
  float wind = (textureGrad(uCliff,fetchUV,fx,fy).g-.272)*fade;
  // A one-mip bias keeps subpixel crests from flashing in the solar path.
  float wave = (textureGrad(uStone,waveUV,2.*wx,2.*wy).g-.25)*fade;

  // Reject neutral light leaking off the bank. Retain the green signal of
  // shallow water without interpreting a pale beach as a luminous shoal.
  vec2 water = clamp(rgb.gb-rgb.r,vec2(.018,.038),vec2(.135,.155));
  // Satellite acquisition boundaries have different colour casts even in
  // open water. Preserve shoals nearby and converge on a common offshore hue.
  water=mix(water,vec2(.057,.098),.91*smoothstep(2500.,10100.,dist));
  vec3 body = vec3(.002,water*vec2(.88,.72));
  body *= (.74+.26*ocean)*clamp(1.+3.6*wind+.78*wave,.55,1.52);

  // A rough surface reflects more of the pale sky at grazing angles.
  // Approximate its broad gradient without marching the sky's cloud noise.
  float grazing = 1.-clamp(-sight.y,0.,1.);
  float rim = grazing*grazing;
  vec3 sky = mix(vec3(.07,.21,.41),vec3(.54,.68,.81),rim);
  float reflection = (.024+rim*(.085+.29*rim))*clamp(1.+5.*wind+2.3*wave,.4,1.8);
  vec3 sea = mix(body,sky,reflection);

  // The reflected sun shares the sky halo's axis. Wind streaks break the
  // broad highlight into filtered crests, even outside its brightest core.
  float sun = max(0.,dot(sight,normalize(vec3(-.56,-.69,.44))));
  float glint = smoothstep(.04,.155,wave+.65*wind);
  float halo = pow(sun,8.);
  float core = halo*halo;
  float light = .018*glint + halo*(.015+.095*glint) + core*core*(.028+.24*glint);
  return sea + vec3(1.,.91,.76)*light*ocean*(1.-uShowers);
}
`;
