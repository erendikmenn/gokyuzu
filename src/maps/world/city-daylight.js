// Analytic box filtering keeps the correct average aperture once a pane
// shrinks below a pixel. Pixel-centred sampling alone would erase windows.
export const cityDaylight=`
vec2 openingIntegral(vec2 p,vec2 size) {
  return floor(p)*size+clamp(fract(p)-.5+.5*size,vec2(0.),size);
}
vec3 dayFacade(vec3 wall,vec2 uv,vec2 span,float glass) {
  vec2 width=clamp(span,vec2(.025),vec2(5.));
  vec2 hole=mix(vec2(.52,.58),vec2(.86,.79),glass);
  vec2 coverage=(openingIntegral(uv+.5*width,hole)-openingIntegral(uv-.5*width,hole))/width;
  // Broad banks of windows share a reflection. Higher floors catch sky.
  float sky=smoothstep(.0,22.,uv.y);
  float group=sin(.87*floor(uv.x*.25)+.53*floor(uv.y/5.));
  float slats=1.-smoothstep(.45,1.24,span.y);
  float blind=.5+.5*sin(floor(uv.y)*32.27+floor(uv.x)*18.41);
  float strip=mix(.91,1.10,sky)+.092*group;
  vec3 reflection=mix(vec3(.016,.029,.045),vec3(.061,.108,.148),sky);
  reflection+=vec3(.102,.087,.060)*smoothstep(.82,.98,blind)*slats;
  vec3 cladding=wall*(.64+.32*sky)*strip;
  vec3 rgb=mix(cladding,reflection*(.57+1.56*wall.g)*strip,clamp(coverage.x*coverage.y,0.,1.));
  // Dark floor edge and a thin metal sill on the lower side.
  float floorY=fract(uv.y);
  float ledge=1.-smoothstep(.028,.099,abs(floorY-.095));
  float sill=1.-smoothstep(.006,.044,abs(floorY-.165));
  return rgb*(1.+(.20*sill-.31*ledge)*(1.-smoothstep(.035,.52,span.y)));
}
`;
