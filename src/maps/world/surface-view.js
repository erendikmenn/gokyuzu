// Shared surface for the route, exercise runway and native game.
import { createLagoon } from '../../world-sf/lagoon.js';
import { surveyAt, cityBasis, paris } from './surveys.js';
import { summitLayer } from './summit-layer.js';
import { loadGrain, grainShader } from './biome-grain.js';
import { fieldShader } from './field-detail.js';
import { seaShader } from './day-sea.js';
import { nightLights, nightShader, nightSky } from './route-night.js';
import { coverLayer, coverShader } from './cover.js';
import { relief, reliefVertex } from './relief.js';
import * as THREE from 'three';
import { createSurfaceLayer, surfaceShader, surfaceURL } from './surface-layer.js';

// Sky and distant terrain share a directional extinction colour. Their
// intersection stays invisible at all camera pitches, including FL350.
const atmosphere = `
uniform float uShowers, uHighClouds, uNight;
${nightSky}
float vapor(vec2 p) {
  vec2 cell=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec4 h=dot(cell,vec2(57.,113.))+vec4(0.,57.,113.,170.);
  vec4 v=fract(sin(h)*4375.83);
  return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
}
vec3 skyRadiance(vec3 ray) {
  float h = max(0.,ray.y);
  float path = exp(-h*9.6);
  if(uNight>.5)return nightSky(ray,path);
  float thin = smoothstep(2300.,10500.,cameraPosition.y);
  float halo = pow(max(0.,dot(ray,normalize(vec3(-.56,.69,.44)))),9.);
  vec3 clear = mix(mix(vec3(.043,.162,.39),vec3(.012,.064,.204),thin),
                   mix(vec3(.61,.733,.824),vec3(.38,.463,.592),thin),path);
  if (h>.014 && uHighClouds>.0) {
    // Thin ice streaks live in world directions so panning never moves them with the lens.
    vec2 p=mat2(1.35,.6,-.14,4.7)*ray.xz/(h+.073);
    float wind=vapor(p*.28);
    vec2 q=p+vec2(.25,1.6)*wind;
    float a=.54*vapor(q)+.29*vapor(q*2.58)+.17*vapor(q*5.87);
    float veil=smoothstep(.39,.80,a)*smoothstep(.014,.145,h)*(.14+.32*wind);
    clear=mix(clear,vec3(.64,.691,.775),veil);
  }
  vec3 wet=mix(vec3(.091,.124,.17),vec3(.277,.336,.407),path);
  return mix(clear+vec3(.30,.19,.11)*halo,wet,uShowers);
}`;
export function createWorldFloor(renderer, scene, elevation, origin, game = null) {
  const uniforms = {}, stream = createSurfaceLayer(renderer,uniforms,!!game);
  uniforms.uHighClouds = {value:0};
  uniforms.uShowers = { value:0 };
  uniforms.uCityBasis = { value:new THREE.Vector4() };
  const inset = createLagoon(uniforms,globalThis.irtifaInset,renderer,surveyAt);
  const earth = new THREE.TextureLoader().load(globalThis.irtifaEarth || surfaceURL('earth.webp'));
  earth.colorSpace = THREE.SRGBColorSpace;
  earth.wrapS = THREE.RepeatWrapping;
  uniforms.uEarth = { value:earth };
  const lamps=nightLights(uniforms);
  const cover = coverLayer(renderer,uniforms,game);
  const heights = game?.heightRenderer || renderer;
  const peaks = !origin && summitLayer(heights,uniforms);
  // Vector4 defaults to w=1. On a cold start outside a summit patch the
  // layer has no previous key to leave, so its empty texture would override
  // both the streamed DEM and the sunlight until the first patch crossing.
  if (peaks) uniforms.uPeakArea.value.w = 0;
  const mountain = !origin && relief(heights,uniforms);
  // Two repeating CC0 materials, streamed only for the route. Keep a neutral
  // multiplier until both have uploaded. No additional geographic tiles.
  const detail = [];
  const grain=mountain ? loadGrain(uniforms,detail) : null;
  uniforms.uRockFade = { value:0 };
  let loaded = 0;
  if (mountain) {
    for (const [key,name] of [['uCliff','rock_face'],['uStone','rocky_terrain_03']]) {
      const path = globalThis.irtifaStone?.(name) || new URL('../../../assets/lagoon/'+name+'.jpg',import.meta.url).href;
      const tile = new THREE.TextureLoader().load(path,()=>{loaded++;});
      tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
      tile.anisotropy = 2;
      uniforms[key] = { value:tile };
      detail.push(tile);
    }
  }
  // The native sky patches three's fog chunks. Project the moving grid in
  // view space so large map coordinates never enter the local UV calculation.
  if (game) Object.assign(uniforms, THREE.UniformsUtils.clone(THREE.UniformsLib.fog));
  const vertex = game ? `
    #include <fog_pars_vertex>
    varying vec2 vLocalGround;
  ` + reliefVertex.replace('gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);', `
    vLocalGround = p.xz;
    vec4 mvPosition = modelViewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  `) : reliefVertex;
  const mat = new THREE.ShaderMaterial({
    defines: mountain ? { ROUTE_RELIEF:1, ...(game ? {WORLD_FLIGHT:1} : {}) } : {},
    uniforms,
    vertexShader: mountain ? vertex : `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: surfaceShader + coverShader + atmosphere + `
      varying vec3 vWorld;
      #ifdef USE_FOG
        #include <fog_pars_fragment>
        varying vec2 vLocalGround;
      #endif
      uniform sampler2D uEarth;
      ${nightShader}
      #ifdef ROUTE_RELIEF
        #include <logdepthbuf_pars_fragment>
        varying vec3 vTerrainNormal;
        uniform sampler2D uCliff, uStone, uPeak;
        uniform vec4 uPeakArea;
        varying float vOcclusion;
        uniform float uRockFade;
        ${grainShader}
        ${fieldShader}
        ${seaShader}
        // Limit the final linear exposure, after both local overlays and
        // sunlight. A single gain keeps coloured highlights on the same hue.
        // Unit slope at the knee, asymptotic to .97 with no hard white plateau.
        vec3 exposeLand(vec3 colour, float strength) {
          float peak=max(colour.r,max(colour.g,colour.b));
          float excess=max(0.,peak-.34);
          return colour*(1.-strength*excess*excess/((.63+excess)*max(.34,peak)));
        }
      #endif
      uniform sampler2D uLagoon;
      uniform vec2 uLagoonOrigin;
      uniform vec4 uCityBasis;
      uniform float uLagoonBlend;
      // Local affine bases are the geodetic corners of the two original 4096 m surveys.
      vec2 surveyUV(vec2 ll) {
        if (uLagoonOrigin.x == -5.) return (ll-uCityBasis.xy)*uCityBasis.zw+.5;
        if (uLagoonOrigin.x == -4.) return (ll-uCityBasis.xy)*uCityBasis.zw+.5;
        if (uLagoonOrigin.x == -3.) return (ll-vec2(.099927474,.444008240))/vec2(.052145052,.035983576);
        if (uLagoonOrigin.x == -1.) return (ll-vec2(.602346076,.362980269))/vec2(.045307848,.036039517);
        if (uLagoonOrigin.x == -2.) return (ll-vec2(.522476081,.524011144))/vec2(.053047838,.035977768);
        bool south = uLagoonOrigin.y > 490000.;
        vec2 at = south ? vec2(.09506834,.43302980) : vec2(.09706598,.35922821);
        mat2 grid = south ? mat2(.04574497,-.000813,-.00099609,-.03690117)
                          : mat2(.04578851,-.000815,-.00099973,-.03690067);
        return inverse(grid)*((ll-at)*vec2(1.,-1.));
      }
      void main() {
        #ifdef ROUTE_RELIEF
          #include <logdepthbuf_fragment>
        #endif
        #ifdef USE_FOG
          vec2 offset = vLocalGround;
        #else
          vec2 offset = vWorld.xz - uWorldAnchor.xy;
        #endif
        vec2 uv = relativeUV(offset);
        vec2 world = uv+uGeoWhole;
        vec3 rgb = texture2D(uEarth,vec2(world.x/360.,1.-world.y/180.)).rgb;
        rgb = mix(vec3(.018,.074,.125),rgb*.55,smoothstep(.0,.1,length(rgb)));
        float dist = length(cameraPosition-vWorld);
        float coarse;
        rgb = terrainColor(rgb,uv,dist,coarse);
        // The selected surveys fit in a single degree. Adding and subtracting
        // whole degrees here reintroduces metre-scale jitter on Metal.
        vec2 site = surveyUV(uv);
        vec2 edge = min(site,1.-site);
        float near = smoothstep(.0,.09,min(edge.x,edge.y))*uLagoonBlend;
        if (uLagoonOrigin.x == -4.) {
          // A broad rounded transition hides the corners of a rectangular city survey.
          float radius = mix(max(abs(site.x-.5),abs(site.y-.5)),length(site-.5),.54);
          near *= 1.-smoothstep(.272,.49,radius);
        }
        vec2 dx = dFdx(site), dy = dFdy(site);
        if (near > .001) {
          // Preserve water colour. The inset itself has no bathymetry.
          float land = uLagoonOrigin.x < 0. ? 1. : 1.-smoothstep(.015,.059,rgb.b-rgb.r*1.3);
          vec4 overlay = textureGrad(uLagoon,site,dx,dy);
          vec3 air = overlay.rgb;
          if (uLagoonOrigin.x == -4.) {
            // The tile can have transparent water and holes. Preserve the satellite below.
            near *= overlay.a;
            float luma = dot(air,vec3(.23,.7,.07));
            air = mix(air,vec3(luma),.26);
            air *= vec3(1.,1.025,1.066);
          }
          if (uLagoonOrigin.x == -1.) air = max(vec3(0.),air*vec3(1.12,1.08,1.02)-vec3(.085,.098,.115));
          rgb = mix(rgb,air,near*land);
        }
        #ifdef ROUTE_RELIEF
          vec3 normal = normalize(vTerrainNormal);
          float slope = 1.-normal.y;
          // At the high end of the WorldCover composite, red and green
          // saturate first. Recover contrast from the remaining blue range.
          float openGround=(1.-near)*(1.-smoothstep(.06,.26,slope))*uLandscape;
          float sand=smoothstep(.55,.79,min(rgb.r,rgb.g))*smoothstep(.085,.235,min(rgb.r,rgb.g)-rgb.b)*openGround;
          float rust=smoothstep(.104,.297,rgb.r-rgb.g)*smoothstep(.021,.104,rgb.g-rgb.b)*openGround;
          float windblown=clamp((rgb.b-.505)*1.8+(rgb.g-.864)*1.1,-.21,.22);
          rgb=mix(rgb,vec3(.491,.331,.189)*(1.+windblown),sand);
          float dryMatter=max(sand,rust);
          // The Sentinel converter uses 11/57/83 for empty samples. A high
          // ridge carrying that exact sea code needs mineral/ice shading.
          float voidBlue=1.-smoothstep(.006,.026,length(rgb-vec3(.00335,.04092,.0865)));
          voidBlue*=smoothstep(3900.,5450.,vWorld.y)*max(smoothstep(.003,.055,slope),smoothstep(5000.,6200.,vWorld.y));
          rgb=mix(rgb,mix(vec3(.388,.431,.486),vec3(.082,.076,.072),smoothstep(.045,.34,slope)),voidBlue);
          float light = dot(normal,normalize(vec3(-.64,.78,.15)));
          float mountain = smoothstep(210.,1400.,vWorld.y);
          float rock = smoothstep(.025,.26,slope);
          float amount = (1.-near)*max(mountain*.74,rock)*uRockFade*(1.-smoothstep(4100.,14500.,dist));
          // Integer rotations and periods in degree space keep the detail phase
          // continuous at cell boundaries. Add height to break vertical stretching.
          vec2 aUV = mat2(117.,41.,-58.,159.)*uv + vWorld.y*vec2(.00021,.0012);
          vec2 bUV = mat2(262.,-93.,139.,351.)*uv + vWorld.y*vec2(.0017,.0006);
          vec2 da = dFdx(aUV), db = dFdy(aUV), dc = dFdx(bUV), dd = dFdy(bUV);
          if (amount > .001) {
            float cliff = textureGrad(uCliff,aUV,da,db).g;
            float stone = textureGrad(uStone,bUV,dc,dd).g;
            float grain = clamp((cliff-.46)*1.48 + (stone-.5)*1.22,-.65,.65);
            // Retain snow from the satellite and grow highlights on broad ledges.
            // A dry, dark summit stays bare regardless of latitude or altitude.
            float ice = smoothstep(.22,.68,min(rgb.r,rgb.g)*.65+rgb.b*.35);
            float snow = ice*smoothstep(1850.,3400.,vWorld.y)*smoothstep(.26,.76,normal.y+.21*grain);
            rgb *= 1.+amount*grain*(1.28-.78*ice);
            rgb = mix(rgb,vec3(.84,.916,.99)*(.93+.19*grain),snow*amount*.61);
          }
          // Geodetic integer frequencies lock detail at degree and date-line
          // crossings. Never burn foliage into runways, rooftops, ice or water.
          float rangeFactor = (1.-.82*coarse)*uLandscape*uRockFade*(1.-near)*(1.-smoothstep(3500.,10200.,dist));
          // Integer coefficients make every material phase periodic at degree boundaries.
          vec2 crown = mat2(507.,-232.,191.,639.)*uv;
          vec2 grout = mat2(82.,105.,-119.,73.)*uv;
          vec2 cdx = dFdx(crown), cdy = dFdy(crown);
          vec2 gdx = dFdx(grout), gdy = dFdy(grout);
          if (rangeFactor>.001) {
            float forest = smoothstep(.003,.047,rgb.g-max(rgb.r*.87,rgb.b*1.06));
            float deep = smoothstep(.008,.054,rgb.b-rgb.r*1.55)*(1.-smoothstep(.028,.064,rgb.r));
            float white = smoothstep(.28,.71,min(rgb.r,min(rgb.g,rgb.b)));
            float stone = textureGrad(uStone,crown,cdx,cdy).g;
            float seam = textureGrad(uCliff,grout,gdx,gdy).g;
            float bark = clamp((stone-.46)*1.9+(seam-.42)*.81,-.61,.55);
            float canopy = forest*(1.-rock);
            float soil = (1.-deep)*(1.-white)*(1.-rock)*(1.-smoothstep(1700.,2900.,vWorld.y));
            float green = smoothstep(-.019,.057,rgb.g-rgb.r);
            float brown = smoothstep(-.013,.044,rgb.r-rgb.b+.015);
            vec3 tint=mix(vec3(1.05,.94,.76),vec3(.69,1.04,.68),green);
            float mid = dot(rgb,vec3(.235,.68,.085));
            float agri = soil*(1.-smoothstep(.26,.54,mid));
            // Keep the unmodified satellite for the far end of the blend.
            // Applying these gains to rgb made even a tiny rangeFactor switch
            // the entire soil treatment on at once, including during upload.
            vec3 land = max(vec3(.001),rgb+agri*(rgb-vec3(mid))*.28);
            land *= mix(vec3(1.),tint,agri*max(green,brown)*.54);
            // No synthetic field boundaries in unmapped countryside.
            land*=1.+agri*.32*bark;
            float dry = (1.-deep)*(1.-white);
            float sparkle = .94+.21*stone;
            land *= 1.+dry*(.21+.69*canopy)*bark;
            land *= mix(vec3(1.),vec3(.88,1.015,.94),canopy*.91);
            float ridge = smoothstep(.06,.43,slope+.11*bark);
            land = mix(land,land*vec3(.68,.71,.77),ridge*white);
            vec3 water = max(rgb*vec3(.74,.98,1.06),vec3(.004,.045,.089));
            water *= 1.+(sparkle-1.)*(1.-smoothstep(1800.,4300.,dist));
            rgb = mix(rgb,mix(land,water,deep),rangeFactor);
          }
          // Deep ice shadows can have a water-like infrared response in
          // the composite. Suppress blue patches only high on steep ridges.
          float falseWater = smoothstep(2150.,3120.,vWorld.y)*smoothstep(.003,.06,slope)
                           * smoothstep(.008,.047,rgb.b-1.22*rgb.r);
          float iceGrey = dot(rgb,vec3(.2126,.7152,.0722));
          rgb = mix(rgb,vec3(.78,.87,1.)*(iceGrey*.72+.118),falseWater);
          // High, cold terrain may be nearly black in the source composite.
          // Keep the actual contours and restore shaded snow on gentler slopes.
          float summit = smoothstep(4850.,6800.,vWorld.y);
          float accumulation = summit*(1.-smoothstep(.12,.50,slope));
          float frost = smoothstep(.03,.6,iceGrey);
          vec3 firn = vec3(.48,.565,.66) + vec3(.28,.265,.23)*frost;
          rgb = mix(rgb,firn,accumulation*.74);
          vec3 bounce = mix(vec3(.37,.48,.64),vec3(.64,.67,.72),smoothstep(-.32,.24,light));
          vec3 lit = bounce + vec3(.53,.47,.39)*max(light,.0);
          if (uLandscape<.5) {
            rgb *= mix(vec3(1.),lit,clamp(.45+rock+mountain,.0,1.));
          } else {
            // Directional light and horizon obstruction work on every streamed DEM.
            float up=normal.y;
            float energy=.16+.72*(1.-vOcclusion)*max(0.,dot(normal,normalize(vec3(-.90,.585,.43))));
            vec2 puv=(uv-uPeakArea.xy)*uPeakArea.z+.5;
            float fine=uPeakArea.w*smoothstep(.0,.13,.5-max(abs(puv.x-.5),abs(puv.y-.5)));
            vec2 sunDir=vec2(-.90/max(.34,uGeoBasis.x),.43);
            float crest=0., edgeLight=0.;
            if (fine>.001) {
              vec4 sampleDEM=textureLod(uPeak,puv,0.);
              up=mix(up,sampleDEM.b,fine);
              energy=mix(energy,sampleDEM.a,fine);
              // Compare elevations about 65 m either side along the light ray.
              // The second difference cancels planar slopes on both aspects.
              vec2 stepUV=sunDir*(.00058*uPeakArea.z);
              vec4 mean=.5*(textureLod(uPeak,puv-stepUV,0.)+textureLod(uPeak,puv+stepUV,0.));
              crest=fine*clamp(dot(sampleDEM.rg-mean.rg,vec2(65280.,255.))/18.,-1.,1.);
              edgeLight=fine*clamp((sampleDEM.a-mean.a)*.38,-.08,.08);
            }
            float tilt=max(rock,smoothstep(.015,.26,1.-up));
            float relief=max(tilt,smoothstep(80.,1650.,vWorld.y));
            float alpine=smoothstep(1750.,3400.,vWorld.y)*(1.-near*.95);
            float high=smoothstep(3300.,5350.,vWorld.y);
            // Long fractures and shorter bedding cross at different angles.
            // Integer periods survive rebasing. Filter both by their projected footprint.
            const mat2 bedding=mat2(7.,3.,-4.,5.);
            vec2 strata=bedding*uv+vWorld.y*vec2(.000006,.000017);
            vec2 cracks=mat2(37.,-9.,19.,26.)*uv+vWorld.y*vec2(-.00021,-.000105);
            vec2 sx=dFdx(strata),sy=dFdy(strata),cx=dFdx(cracks),cy=dFdy(cracks);
            float crag=max(alpine,smoothstep(.003,.075,1.-up)*mountain*(1.-near)*.85);
            if (crag>.001) {
              // Compare the same outcrop along the DEM sun direction. Sample
              // separation is fixed on the ground, independent of the lens.
              vec2 sunStep=bedding*sunDir*.00031;
              float face=textureGrad(uStone,strata,sx,sy).g;
              float rim=textureGrad(uStone,strata+sunStep,sx,sy).g;
              float seam=textureGrad(uCliff,cracks,cx,cy).g-.273;
              float detail=clamp((face-.25)*1.81+seam*5.15,-.37,.37)*uRockFade;
              float split=clamp((face-rim)*1.62+seam*2.0,-.23,.23)*uRockFade;
              float rugged=crag*(.48+.52*tilt);
              energy+=crag*edgeLight+rugged*(split+.22*(energy-.52))*smoothstep(.14,.37,energy);
              // Broken rock pokes through convex slopes. Retain broad snow
              // shelves and allow thin streaks of ice in sheltered gullies.
              float line=5550.-3200.*smoothstep(20.,67.,abs(90.-world.y));
              float altitude=smoothstep(line-590.,line+580.,vWorld.y-detail*530.);
              float signal=smoothstep(.17,.73,iceGrey);
              float ledge=up-detail*.38+.018*altitude-.065*crest;
              float shelf=smoothstep(.78,1.012,ledge);
              float cover=max(signal*.93,altitude*shelf);
              cover*=smoothstep(.36,.81,ledge);
              vec3 stoneCol=vec3(.038,.037,.036)*(.78+.43*up+1.46*detail);
              vec3 snowy=vec3(.765,.842,.92)*(.69+.16*detail);
              vec3 mountainColor=mix(stoneCol,snowy,cover);
              float restore=max(max(high,signal*.72),max(falseWater,tilt*.58));
              rgb=mix(rgb,mountainColor,alpine*restore);
              rgb*=1.+rugged*(.94*detail+.50*split+.14*crest)*(1.-.71*cover);
            }
            float solar=smoothstep(.12,.84,energy);
            vec3 irradiance=mix(vec3(.315,.419,.568),vec3(1.46,1.32,1.16),solar);
            rgb*=mix(vec3(.91,.902,.888),irradiance,relief*(1.-.5*near));
            // Roll off the brightest sunlit slopes before the warm light tint.
            float peak=max(rgb.r,max(rgb.g,rgb.b));
            float excess=max(0.,peak-.77);
            rgb*=1.-crag*excess*excess/((.23+excess)*max(.77,peak));
            // Cooler skylight in shadow, warm direct light on exposed snow.
            rgb*=mix(vec3(1.),mix(vec3(.65,.79,1.025),vec3(1.03,.98,.91),solar),alpine);
          }
        #endif
        float horizon=1.;
        #if defined(WORLD_FLIGHT) && defined(USE_FOG)
          // Fade into the very same sky already drawn by the simulator.
          // An axis-aligned tile boundary must never become the horizon.
          float range = clamp(1.06*sqrt(3185500.*max(0.,cameraPosition.y)),80000.,320000.);
          horizon = 1.-smoothstep(.42*range,.92*range,length(vLocalGround));
        #endif
        if(uNight>.5){
          gl_FragColor=vec4(nightGround(rgb,uv,offset,dist),horizon);
          #include <colorspace_fragment>
          return;
        }
        if (uLandscape>.5) {
          // A daytime tile may contain the full albedo of a roof or road.
          // Preserve contrast beyond the nose. A second range falloff here
          // previously exposed blurry 10 m imagery in the middle of a city.
          vec4 mapped=vectorDetail(uv,dist);
          float lum=dot(rgb,vec3(.22,.71,.07));
          float blend=mapped.a*(1.-near);
          float roofY=dot(mapped.rgb,vec3(.22,.71,.07));
          float midrange=smoothstep(1100.,5100.,dist);
          // Carry the geographic colour and low-frequency exposure of the
          // source through the drawn detail. Concrete keeps a neutral cast.
          vec3 roofs=mix(mapped.rgb,vec3(roofY),.14+.29*midrange);
          vec3 tint=clamp((rgb+.08)/(lum+.08),vec3(.62),vec3(1.43));
          roofs*=mix(vec3(1.),tint,.36+.34*midrange);
          roofs*=clamp(.75+.62*lum,.73,1.04);
          float neighborhood=clamp((lum+.13)/(roofY+.13),.56,1.29);
          roofs*=mix(1.,neighborhood,.29+.35*midrange);
          rgb=mix(rgb,roofs,blend*(.97-.07*midrange));
          #ifdef ROUTE_RELIEF
            // The camera moves with the aircraft. Local geographic UVs, not
            // screen space, keep wavelets and cloud shade fixed to the ground.
            float surfaceLight=1.-smoothstep(7800.,22000.,dist);
            vec2 swash=mat2(74.,-98.,102.,71.)*uv;
            float shimmer=textureGrad(uStone,swash,dFdx(swash),dFdy(swash)).g;
            float ocean=smoothstep(.007,.046,rgb.b-1.36*rgb.r)*
              (1.-smoothstep(.038,.099,rgb.r))*(1.-smoothstep(16.,145.,vWorld.y));
            vec3 sight=normalize(vWorld-cameraPosition);
            vec3 sea=daySea(rgb,uv,sight,dist,ocean);
            float rural=(1.-near)*(1.-ocean)*(1.-smoothstep(.07,.52,mapped.a));
            rural*=1.-smoothstep(1450.,2250.,vWorld.y);
            rgb=broadDetail(rgb,uv,dist,rural*max(coarse,.86*sand+.23*rust),vWorld.y,slope);
            // Furrows need local imaging. Never lay rows across a low-LOD desert.
            rgb=fieldDetail(rgb,uv,dist,normal,rural*(1.-coarse)*(1.-dryMatter));
            // Near vertical slopes are badly undersampled by nadir imagery.
            // Blend two vertical projections in addition to the overhead one.
            // Height is measured in metres; integer longitudinal periods keep
            // both samples in phase through every one-degree rebase.
            vec2 faceX=vec2(uv.y*354.,-vWorld.y/313.)+uv.x*vec2(0.,41.);
            vec2 faceZ=vec2(uv.x*263.,-vWorld.y/313.)+uv.y*vec2(0.,-27.);
            vec2 joints=uv*vec2(674.,939.)-vWorld.y*vec2(.0041,.0054);
            vec2 fx=dFdx(faceX),fy=dFdy(faceX),zx=dFdx(faceZ),zy=dFdy(faceZ);
            vec2 jx=dFdx(joints),jy=dFdy(joints);
            float exposed=smoothstep(.064,.35,slope)*uRockFade*(1.-smoothstep(3700.,13500.,dist));
            if(exposed>.002){
              vec2 sides=normal.xz*normal.xz;
              sides*=sides;
              float facing=sides.x/max(.00001,sides.x+sides.y);
              vec3 outcrop=mix(textureGrad(uCliff,faceZ,zx,zy).rgb,
                               textureGrad(uCliff,faceX,fx,fy).rgb,facing);
              vec3 fracture=textureGrad(uStone,joints,jx,jy).rgb;
              float scatter=clamp((outcrop.g-.28)*2.3+(fracture.g-.25)*1.12,-.42,.51);
              float woods=smoothstep(.005,.051,rgb.g-max(rgb.r,rgb.b));
              float snow=smoothstep(.29,.64,min(rgb.g,rgb.b))*smoothstep(900.,2550.,vWorld.y);
              float mineral=clamp(.62+scatter*.71+.36*light+.23*normal.y,.25,1.38);
              vec3 shale=mix(vec3(.104,.108,.11),vec3(.195,.164,.131),smoothstep(.0,.45,light));
              vec3 deposit=shale*mineral+vec3(.021,.031,.048)*max(0.,-light);
              // Preserve rock colour and vegetation on moderate gradients.
              // Snow remains on sheltered ledges, not the sheer wall below.
              float foliage=woods*(1.-smoothstep(.19,.46,slope));
              float shelf=snow*(1.-smoothstep(.13,.44,slope-.16*scatter));
              float weight=exposed*(.78-.54*foliage)*(1.-.9*shelf);
              rgb=mix(rgb,deposit,weight);
              rgb*=1.+scatter*exposed*(.58+.26*foliage);
            }
            // Subtle multi-scale shadow variation across the tree canopy,
            // with the underlying satellite deciding where vegetation lives.
            float greenStand=smoothstep(.002,.036,rgb.g-max(rgb.r*.995,rgb.b*1.065))*
                            (1.-smoothstep(.085,.235,rgb.g));
            vec2 patchUV=mat2(117.,-69.,43.,142.)*uv;
            float canopyMass=textureGrad(uStone,patchUV,dFdx(patchUV),dFdy(patchUV)).g;
            float branch=clamp(1.09*(shimmer-.25)+1.74*(canopyMass-.25),-.41,.56);
            rgb*=1.+uRockFade*greenStand*branch*surfaceLight;
            float shade=1.;
            if (uHighClouds>.1) {
              float cloud=vapor(uv*49.)*.69+vapor(uv*133.)*.31;
              shade=1.-.29*smoothstep(.50,.77,cloud)*(1.-uShowers);
            }
            // Compensate for the blue cast and dull whites in the global
            // satellite composite without tinting the high-altitude snow.
            float lowland=1.-smoothstep(1400.,2800.,vWorld.y);
            float L=dot(rgb,vec3(.23,.68,.09));
            vec3 daylight=max(vec3(.002),rgb*vec3(1.186,1.122,1.026)-vec3(.004,.003,.005));
            daylight+=.045*(daylight-vec3(dot(daylight,vec3(.23,.68,.09))));
            daylight*=mix(.93,1.10,smoothstep(.035,.29,L));
            rgb=mix(rgb,max(vec3(.002),daylight),lowland*(1.-.64*near));
            rgb=mix(rgb,vec3(dot(rgb,vec3(.23,.68,.09))),rust*.34);
            rgb=exposeLand(rgb,1.-smoothstep(1750.,2900.,vWorld.y));
            rgb=mix(rgb,sea,ocean)*shade;
          #endif
        }
        #ifndef USE_FOG
        vec3 fog = vec3(.60,.735,.84);
        float a = smoothstep(2400.,96000.,dist);
        if (uLandscape>.5) {
          // Rayleigh-weighted extinction, keeping nearby detail on high ridges.
          float optical = max(0.,dist-850.)*.000016*exp(-max(0.,vWorld.y)*.00026);
          vec3 veil = max(vec3(a),1.-exp(-vec3(.69,.91,1.22)*optical));
          rgb = mix(rgb,vec3(.56,.69,.815),veil);
        } else rgb = mix(rgb,fog,a);
        #ifdef ROUTE_RELIEF
          vec3 direction = normalize(vWorld-cameraPosition);
          rgb = mix(rgb,skyRadiance(direction),smoothstep(29800.,67400.,dist));
        #endif
        if (uShowers>.001) {
          float transmit=exp(-max(dist-820.,0.)*.000085);
          vec3 wetLand=rgb*vec3(.54,.611,.69);
          rgb=mix(rgb,mix(vec3(.277,.336,.407),wetLand,transmit),uShowers);
        }
        #endif
        gl_FragColor = vec4(rgb,horizon);
        #ifdef USE_FOG
          #include <tonemapping_fragment>
        #endif
        #include <colorspace_fragment>
      }`,
    fog:!!game, toneMapped:!!game, transparent:!!game,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(190000,190000,mountain?288:1,mountain?288:1).rotateX(-Math.PI/2),mat);
  mesh.position.y = game ? 0 : elevation - .35;
  mesh.frustumCulled = false;
  // On the flat runway the overview is a backdrop. Writing its depth
  // flickers against the grass a few hundred metres before the threshold.
  if (origin) { mesh.renderOrder = -2; mat.depthWrite = false; }
  else mesh.renderOrder = 2;
  scene.add(mesh);
  let sky;
  if (mountain && !game) {
    sky = new THREE.Mesh(new THREE.SphereGeometry(80000,24,16),new THREE.ShaderMaterial({
      uniforms:{uNight:uniforms.uNight,uShowers:uniforms.uShowers,uHighClouds:uniforms.uHighClouds},
      side:THREE.BackSide, depthTest:false, depthWrite:false, toneMapped:false,
      vertexShader:`varying vec3 dir;
        void main(){
          dir=position;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        }`,
      fragmentShader:atmosphere+`
        varying vec3 dir;
        void main(){
          gl_FragColor=vec4(skyRadiance(normalize(dir)),1.);
          #include <colorspace_fragment>
        }`,
    }));
    sky.renderOrder=-10;
    sky.frustumCulled=false;
    scene.add(sky);
  }
  function update(point,dt,field) {
    inset.update(point,dt);
    const site = uniforms.uLagoonOrigin.value;
    if (site.x === -5) {
      const p=origin||point,k=111319.49/paris.span;
      uniforms.uCityBasis.value.set(paris.lon+180-Math.floor(p.lon+180),90-paris.lat-Math.floor(90-p.lat),
        Math.cos(paris.lat*Math.PI/180)*k,k);
    }
    if (site.x === -4) cityBasis(site.y,origin || point,uniforms.uCityBasis.value);
    stream.stats.survey = inset.loaded;
    if (game) mesh.position.set(point.x,0,point.z);
    stream.update(point, dt, mesh.position.x, mesh.position.z, null, origin || point);
    if (mountain) {
      // Draw the backdrop first when the standard log-depth airfield is visible.
      const runway = uniforms.uAirfield.value;
      if (field) runway.copy(field);
      else runway.w = 0;
      // First translucent draw, before cloud sprites, canopy and guidance.
      mesh.renderOrder = game ? -2000 : field ? -2 : 2;
      mat.depthWrite = !field || !!game;
      mountain.update(point,dt);
      // Native aircraft can actually hit a ridge. Never lower it with the camera.
      if (game) uniforms.uHeadroom.value = 10000;
      peaks.update(point,dt,stream.stats);
      stream.stats.globalRelief = mountain.stats.globalRelief;
      stream.stats.meanHeight = mountain.stats.meanHeight;
      stream.stats.heightSource=mountain.stats.heightSource;
      stream.stats.dem = mountain.stats.loaded ? mountain.stats.center : null;
    }
    lamps.update(origin||point);
    cover.update(point,dt,origin||point,stream.stats);
    grain?.tick(dt);
    if (loaded===2) uniforms.uRockFade.value = Math.min(1,uniforms.uRockFade.value+dt*2);
    if (origin) {
      // Follow the camera for prefetch, but keep the runway at its surveyed position.
      uniforms.uWorldAnchor.value.set(0,0,origin.lon,origin.lat);
    }
  }
  return { mesh, update, setNight:lamps.setNight, setCloudCover(on){uniforms.uHighClouds.value=Number(on);}, setRain(value){uniforms.uShowers.value=value;}, setLandscape(on){ uniforms.uLandscape.value = Number(on); }, stats:stream.stats, dispose(){
    if (sky) { scene.remove(sky); sky.geometry.dispose(); sky.material.dispose(); }
    grain?.dispose();
    lamps.dispose();
    cover.dispose();
    inset.dispose();
    for (const tile of detail) tile.dispose();
    if (mountain) { peaks.dispose(); mountain.dispose(); }
    scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); stream.dispose(); earth.dispose();
  } };
}
