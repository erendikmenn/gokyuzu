// Include inside ROUTE_RELIEF after uStone and uRockFade. Call on linear
// daylight colour before fog, with the caller's continuous land mask.
export const fieldShader = `
vec3 fieldDetail(vec3 rgb, vec2 uv, float dist, vec3 normal, float mask) {
  float amount = mask*smoothstep(.968,.997,normal.y)*(1.-smoothstep(3200.,8200.,dist));
  float luma = dot(rgb,vec3(.23,.68,.09));
  // Dark irrigated fields can have just a slight excess of green over
  // red. Allow a small blue cast, but reject neutral rock and deep shade.
  float crop = min(rgb.g-rgb.r,rgb.g-rgb.b+.006);
  float soil = max(rgb.r-rgb.b,3.*crop);
  amount *= smoothstep(.004,.031,soil)*smoothstep(.024,.075,luma)
          * (1.-smoothstep(.29,.48,luma));

  // Integer cycles per degree survive a change of geodetic origin. Take
  // derivatives before branching and before wrapping the swath phases.
  vec2 swath = mat2(7651.,-3287.,3781.,10733.)*uv;
  vec2 footprint = fwidth(swath);
  vec2 earth = mat2(326.,-135.,166.,409.)*uv;
  vec2 dx = dFdx(earth), dy = dFdy(earth);
  if (amount <= .001) return rgb;

  // Increase separation along existing satellite gradients, without
  // assuming that a particular field shape or size exists.
  float dry = smoothstep(-.012,.035,rgb.r-rgb.g);
  vec3 colour = rgb + .19*(rgb-luma);
  colour *= 1.+clamp((luma-.145)*2.1,-.16,.19);
  colour *= mix(vec3(.96,1.10,.76),vec3(1.026,1.042,.87),dry);

  // A single mip-filtered sample breaks up the roughly 10 m working
  // widths. Fade one orientation out before the other becomes dominant.
  float grain = clamp((textureGrad(uStone,earth,dx,dy).g-.25)*5.,-1.,1.)*uRockFade;
  vec2 rows = 4.*abs(fract(swath+.13*grain)-.5)-1.;
  rows *= 1.-smoothstep(vec2(.16),vec2(.48),footprint);
  float furrow = dot(rows,max(vec2(0.),vec2(dry,1.-dry)*2.-1.));
  colour *= 1.+.19*grain+(.084+.055*grain)*furrow*(1.-smoothstep(1100.,2800.,dist));
  return mix(rgb,max(colour,vec3(.0)),amount);
}
`;
