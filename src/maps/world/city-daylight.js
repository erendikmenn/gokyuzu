// Analytic box filtering keeps the correct average aperture once a pane
// shrinks below a pixel. Pixel-centred sampling alone would erase windows.
export const cityDaylight=`
vec2 openingIntegral(vec2 p,vec2 size) {
  return floor(p)*size+clamp(fract(p)-.5+.5*size,vec2(0.),size);
}
// Integrate over a full pixel in facade coordinates. Broad structural
// elements survive after the individual panes have become subpixel.
vec2 facadeCoverage(vec2 p,vec2 width,vec2 size) {
  return clamp((openingIntegral(p+.5*width,size)-openingIntegral(p-.5*width,size))/width,0.,1.);
}
vec3 dayFacade(vec3 wall,vec2 uv,vec2 span,float glass,float phase) {
  vec2 width=clamp(span,vec2(.025),vec2(5.));
  vec2 hole=mix(vec2(.52,.58),vec2(.86,.79),glass);
  vec2 coverage=facadeCoverage(uv,width,hole);
  // Broad banks of windows share a reflection. Higher floors catch sky.
  float sky=smoothstep(.0,22.,uv.y);
  float group=sin(.64*floor(uv.y/6.));
  float slats=1.-smoothstep(.20,.69,max(span.x,span.y));
  vec3 seed=fract(floor(uv.xyx)*vec3(.1031,.11369,.13787));
  seed+=dot(seed,seed.yzx+33.33);
  float blind=fract((seed.x+seed.y)*seed.z);
  float strip=mix(.91,1.10,sky)+.045*group;
  vec3 reflection=mix(vec3(.016,.029,.045),vec3(.061,.108,.148),sky);
  reflection+=vec3(.068,.055,.044)*smoothstep(.82,.98,blind)*slats;
  vec3 cladding=wall*(.64+.32*sky)*strip;
  vec3 rgb=mix(cladding,reflection*(.57+1.56*wall.g)*strip,clamp(coverage.x*coverage.y,0.,1.));
  // At approach altitude the spacing of mullions is much smaller than a
  // pixel. Group windows into structural bays and recessed service floors,
  // anchored to the existing metre-based UVs, never to the moving camera.
  float tower=max(glass,smoothstep(6.,13.,uv.y));
  if(tower>.001){
    // Use one dominant rhythm per facade. Vertical limestone ribs,
    // horizontal spandrels and uninterrupted glass should read differently.
    float vertical=smoothstep(.31,.73,phase);
    float horizontal=1.-smoothstep(.26,.49,phase);
    vec2 period=vec2(4.+floor(phase*4.),6.+floor(phase*14.));
    vec2 grid=uv/period;
    vec2 footprint=clamp(span/period,vec2(.004),vec2(3.));
    vec2 rib=facadeCoverage(grid+.5,footprint,vec2(.082,.083));
    // Glazed towers pick up broad bands of cooler sky and darker nearby
    // buildings. Stop the reflection before the banks blur into one pixel.
    vec2 skyPatch=abs(fract(grid*vec2(.34,.12)+phase+grid.yx*vec2(.033,.046))-.5);
    float reflected=dot(skyPatch,vec2(1.31,.69));
    float detail=1.-smoothstep(.12,.76,max(footprint.x,footprint.y));
    vec3 coating=mix(vec3(.64,.95,1.14),vec3(1.29,1.04,.79),phase);
    vec3 glazed=rgb*coating*(.66+.66*reflected);
    rgb=mix(rgb,glazed,detail*glass);
    vec3 pier=mix(cladding*1.23,vec3(.219,.24,.26)*strip,glass);
    rgb=mix(rgb,pier,(.05+.68*vertical)*rib.x*tower*detail);
    rgb*=1.-tower*(.08+.41*horizontal)*rib.y*detail;
  }
  // Dark floor edge and a thin metal sill on the lower side.
  float floorY=fract(uv.y);
  float ledge=1.-smoothstep(.028,.099,abs(floorY-.095));
  float sill=1.-smoothstep(.006,.044,abs(floorY-.165));
  return rgb*(1.+(.20*sill-.31*ledge)*(1.-smoothstep(.035,.52,span.y)));
}
`;
