// Aerial, trail and wing cameras can see either side of the cloud layer.
// One periodic volume in Earth-fixed axes follows the ground, including across the date line.
import * as THREE from 'three';
import { ROUTE_RADIUS_M, surfaceAxes } from './geo.js';
import { createRouteRain, rainField } from './route-rain.js';

const BASE = 2100, TOP = 4700, PERIOD = 65536;
const SIZE = 96, SEEDS = 820;
const MAX_RAYS = 800 * 450;

// Distance to scattered centres, truncated in clear air. Splat each ball through the tile
// boundaries instead of searching the neighbourhood of every voxel. Prepare between frames.
function billows() {
  const texture = new THREE.Data3DTexture(null, SIZE, SIZE, SIZE);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  let seed = 3587, count = 0, timer = null;
  function coordinate() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed * SIZE / 4294967296;
  }
  function ball(cx, cy, cz) {
    const r = 14, data = texture.image.data;
    for (let z = Math.ceil(cz-r); z < cz+r; z++) {
      const layer = (z+SIZE) % SIZE * SIZE;
      for (let y = Math.ceil(cy-r); y < cy+r; y++) {
        const row = (layer + (y+SIZE) % SIZE) * SIZE;
        const d2 = (y-cy)**2 + (z-cz)**2;
        if (d2 >= r*r) continue;
        const span = Math.sqrt(r*r-d2);
        for (let x = Math.ceil(cx-span); x < cx+span; x++) {
          const i = row + (x+SIZE) % SIZE;
          const v = 255 - Math.sqrt(d2 + (x-cx)**2) * (255/r);
          if (v > data[i]) data[i] = v;
        }
      }
    }
  }
  function fill() {
    texture.image.data ??= new Uint8Array(SIZE ** 3);
    const end = Math.min(count + 24, SEEDS);
    for (; count < end; count++) ball(coordinate(),coordinate(),coordinate());
    if (count < SEEDS) timer = setTimeout(fill,0);
    else {
      timer = null;
      texture.needsUpdate = true;
    }
  }
  function pause() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  return { texture, pause, ready() {
    if (count === SEEDS) return true;
    if (timer === null) timer = setTimeout(fill,0);
    return false;
  } };
}

const vertexShader = /* glsl */`
uniform mat4 uInvProj;
varying vec3 vRay;
varying vec2 vUv;
void main() {
  vUv = position.xy*.5+.5;
  vec4 eye = uInvProj * vec4(position.xy, 1., 1.);
  vRay = (eye.xyz / -eye.z) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 0., 1.);
}`;

// Test the near boundary against opaque relief, also on the full-resolution composite.
// vRay is scaled to unit view depth, not unit length.
const depthShader = /* glsl */`
uniform float uClearance;
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  uniform float logDepthBufFC;
#else
  uniform mat4 projectionMatrix;
#endif
void cloudDepth() {
  float z = max(uClearance, max((${BASE}. - cameraPosition.y)/max(vRay.y,.001),
                              (cameraPosition.y - ${TOP}.)/max(-vRay.y,.001)));
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    gl_FragDepth = log2(1.+z) * logDepthBufFC * .5;
  #else
    vec4 clip = projectionMatrix * vec4(0., 0., -z, 1.);
    gl_FragDepth = .5 + .5*clip.z/clip.w;
  #endif
}`;

const fragmentShader = /* glsl */`
uniform highp sampler3D uVolume;
uniform mat3 uAxes;
uniform vec3 uOrigin;
uniform float uFade, uPixel, uLandscape, uRain, uNight;
varying vec3 vRay;
${depthShader}
const float base = ${BASE}.0, top = ${TOP}.0;
const vec3 sun = normalize(vec3(-25., 48., 19.));

float lobe(vec3 q) { return textureLod(uVolume, q, 0.).r; }
${rainField}
float body(vec3 p, out vec3 q) {
  float h = (p.y-base) / (top-base);
  vec3 world = uOrigin + uAxes * (p / ${PERIOD}.0);
  q = world * 2.;
  vec3 centre = world + uAxes[1] * ((base+730.-p.y) * .48 / ${PERIOD}.0);
  // Broad moist patches support taller, wider towers. Stretch the groups, not their billows.
  float wet = lobe(centre + .35);
  float crown = max(h-.17, 0.);
  float taper = 5950.-wet*3210.;
  if (uLandscape>.5) {
    float front = smoothstep(.28,.81,lobe(centre.yzx+vec3(.51,.15,.26)));
    // Reuse the broad fields to bend the cell outlines. Neighbouring towers
    // share the wind but lean and spread differently across a front.
    vec2 drift = vec2((.13+.47*front)*h+.58*(wet-.55), .37*(front-.5));
    centre += (uAxes[0]*drift.x + uAxes[2]*drift.y)*((top-base)/${PERIOD}.0);
    wet = clamp(wet+.78*(front-.5),0.,1.);
    crown = max(h-mix(.05,.21,wet),0.);
    taper = mix(8200.,3200.,front);
  }
  float d = (lobe(centre * vec3(1.,2.,2.))-.806) * 4450.;
  return d + (wet-.6)*1910. + uRain*490. - taper*crown*crown;
}
float skin(float d, vec3 q, out float floorH) {
  // Compression of the largest lobes keeps their crests round and opens deep creases.
  vec3 r = 1.-vec3(lobe(q*3.), lobe(q*7.), lobe(q*15.));
  floorH = .21*(r.x-.12) + uLandscape*.09*(r.y-.24);
  return d + 355. - dot(r*r, vec3(1340., 620., 315.));
}
float breakup(vec3 q, float footprint) {
  if (footprint>=90.) return 0.;
  vec2 r = 1.-vec2(lobe(q*31.), lobe(q*71.));
  vec2 weight = 1.-smoothstep(vec2(25.,10.), vec2(90.,42.), vec2(footprint));
  return dot(.18-r*r, weight*vec2(275.,158.));
}
float sunlight(vec3 p, float footprint, float surface, out float scatter) {
  float optical = 0.;
  float facing = 1.;
  float stepM = 65.;
  for (int j=0; j<3; j++) {
    vec3 q;
    float d = body(p + sun*stepM, q);
    float floorH;
    if (j < 2) d = skin(d, q, floorH);
    if (j == 0) {
      d += breakup(q,footprint);
      scatter = 1.-smoothstep(-15.,135.,d);
      // Reuse the first light sample as a directional derivative. Grazing light
      // on a crest should reveal its folds even when nothing blocks the sun.
      facing = .54+.46*smoothstep(-45.,175.,surface-d);
    }
    optical += stepM * smoothstep(-25., 125., d) * (1.-smoothstep(top-200.,top,p.y+sun.y*stepM));
    stepM *= 3.7;
  }
  return .69*facing*exp(-.009*optical) + .31*exp(-.002*optical);
}
// A broken higher sheet visible through the gaps between cumulus banks.
// Sample on a common world plane so turns and rapid playback never reseed the sky.
vec4 sheet(vec3 ray) {
  float level = mix(4150.,base+480.,uRain);
  float t = (level-cameraPosition.y)/(ray.y>0. ? max(.001,ray.y) : min(-.001,ray.y));
  if (t <= 0. || t >= 68000.) return vec4(0.);
  vec3 p = cameraPosition + ray*t;
  vec3 q = uOrigin + uAxes*(p/${PERIOD}.0);
  float mass = water(q);
  float detail = lobe(19.*q+.42)-.55;
  mass += detail*.08;
  float fade = smoothstep(650.,2600.,t) * (1.-smoothstep(37000.,68000.,t));
  if (uRain>.5) {
    float wet = smoothstep(.37,.74,mass);
    float above = step(ray.y,0.);
    vec3 slate = mix(vec3(.34,.403,.472),vec3(.075,.102,.143),wet);
    slate += .13*detail + above*(.18+.26*wet);
    float a = mix(.69+.3*wet,.71*wet,above);
    return vec4(mix(vec3(.277,.346,.428),slate,exp(-t*.000036)),a*fade);
  }
  float a = smoothstep(.49,.74,mass+detail*.15)*fade;
  float glow = 1.-smoothstep(.50,.73,mass);
  vec3 colour = mix(vec3(.20,.268,.37),vec3(1.,.962,.898),glow) + detail*.18;
  return vec4(mix(vec3(.61,.727,.844),colour,exp(-t*.000026)),a*.68);
}
void main() {
  // Below the deck most chase-camera pixels point at terrain. Skip them before
  // normalizing the ray and entering the march, including in the reduced target.
  if (cameraPosition.y<=base && vRay.y<=0.) {
    #ifdef CLOUD_BUFFER
      gl_FragColor = vec4(0.);
      return;
    #else
      discard;
    #endif
  }
  vec3 ray = normalize(vRay);
  bool up = ray.y > 0.;
  float down = max(-ray.y, .001);
  float t = max(650., (cameraPosition.y-top)/down);
  float end = min(61000., (cameraPosition.y-base)/down);
  if (up) {
    t = max(650.,(base-cameraPosition.y)/max(.001,ray.y));
    end = min(61000.,(top-cameraPosition.y)/max(.001,ray.y));
    if (uLandscape<.5 && uRain<.5) end = 0.;
  }
  bool haze = up && uLandscape>.5 && uRain<.5;
  const float hazeEnd = 48000.;
  if (haze) end = min(end,hazeEnd);
  float trans = 1., opacity = 0.;
  vec3 light = vec3(0.);
  float forward = pow(.5+.5*dot(ray,sun), 3.);
  for (int i=0; i<72; i++) {
    if (t >= end || trans < .015) break;
    vec3 p = cameraPosition + ray*t;
    vec3 q;
    float d = body(p, q);
    // A steep ray approaches the curved roof faster than the sides. Shorten the empty
    // steps there so the first illuminated samples aren't skipped on a descent.
    float h = (p.y-base)/(top-base);
    float slope = down*max(h-.17,0.)*3.9;
    if (d < -435.) { t += max(85., -(d+270.)/(1.22+slope)); continue; }
    float floorH;
    d = skin(d, q, floorH);
    if (d < -80.) { t += max(36., -d/(3.2+slope)); continue; }
    // The sun and the eye must lose the finest octave together at a distance.
    float footprint = t*uPixel;
    d += breakup(q,footprint);
    float stride = max(23.+footprint, max(-d*.28, d*.19));
    if (d > 0.) {
      // Vary the condensation boundary to break up the flat underside.
      float density = smoothstep(0., 84.+footprint, d) * smoothstep(floorH,floorH+.065,h);
      if (density < .001) { t += stride; continue; }
      float a = 1.-exp(-.013 * density * stride * smoothstep(650., 1800., t));
      float scatter;
      float lit = sunlight(p, footprint, d, scatter);
      float rim = (1.-density) * lit * (.21+forward);
      float indirect = (1.-smoothstep(.08,.32,h))*(1.-smoothstep(0.,1360.,d));
      vec3 colour;
      if (uRain>.5) {
        vec3 ambient = mix(vec3(.06,.082,.116),vec3(.29,.361,.44),h);
        float direct = lit*(.24+.37*h)+.07*scatter+.058*indirect;
        colour = ambient + vec3(.99,.96,.92)*direct;
        colour = mix(vec3(.277,.346,.428),colour,exp(-t*.000028));
      } else if (uLandscape>.5) {
        // Sun-facing edges get a warm highlight. In shadow, attenuate the
        // second scattering order more slowly through the lower cloud deck.
        float facing = max(0.,dot(ray,sun));
        float edge = scatter*(.10+.28*pow(facing,6.));
        float bounce = .11*sqrt(lit)*(1.-lit) + .085*indirect;
        vec3 ambient = mix(vec3(.058,.088,.15),vec3(.27,.321,.43),clamp(h,0.,1.));
        colour = ambient + vec3(1.,.912,.795)*(lit*(.70+edge)+bounce+.17*rim);
        colour = mix(vec3(.55,.661,.795),colour, exp(-t*.000026));
      } else {
        vec3 sky = vec3(.089,.138,.231) + h*vec3(.25,.29,.338);
        sky += (.103*scatter+.05*(1.-density))*vec3(.8,.89,1.);
        colour = sky + lit*vec3(.755,.682,.57) + rim*vec3(.85,.92,1.);
        colour = mix(vec3(.57,.716,.845), colour, exp(-t*.000021));
      }
      // Attenuate the accumulated contribution, not each step's extinction.
      // Otherwise even a hazy distant tower builds up to full opacity.
      if (!haze) a *= 1.-smoothstep(36000.,61000.,t);
      float weight = trans*a;
      if (haze) weight *= 1.-smoothstep(14000.,hazeEnd,t);
      opacity += weight;
      light += weight*colour;
      trans *= 1.-a;
    }
    t += stride;
  }
  trans = 1.-opacity;
  if (((up && uLandscape>.5) || uRain>.5) && trans>.02) {
    vec4 layer = sheet(ray);
    light += trans*layer.a*layer.rgb;
    trans *= 1.-layer.a;
  }
  // On the route's sea-level plane estimate the shadow beneath the main updraft.
  // Keep it diffuse: the actual relief isn't available until the scene is drawn.
  float ground = cameraPosition.y/down;
  if (trans > .02 && !up && cameraPosition.y>base && ground<47000.) {
    vec3 q;
    vec3 p = cameraPosition + ray*ground + sun*((base+650.)/sun.y);
    float d = body(p,q);
    float shade = smoothstep(-320., 410., d + 420.*(lobe(q*3.)-.55));
    float a = .34*shade * (1.-smoothstep(12000.,54000.,ground)) * smoothstep(base,top,cameraPosition.y);
    a *= 1.-smoothstep(28000.,47000.,ground);
    light += trans*a*vec3(.008,.025,.059);
    trans *= 1.-a;
  }
  if(uNight>.5)light=light*vec3(.038,.057,.102)+vec3(.015,.011,.010)*(1.-trans);
  float alpha = 1.-trans;
  #ifdef CLOUD_BUFFER
    // Premultiply for interpolation through clear air. Square root keeps the blue shadows
    // out of the bottom few codes in RGBA8. Write every pixel even with autoClear off.
    gl_FragColor = vec4(sqrt(light * alpha), alpha);
  #else
    if (alpha < .002) discard;
    cloudDepth();
    gl_FragColor = vec4(light/alpha, alpha*uFade);
    #include <colorspace_fragment>
  #endif
}`;

const compositeShader = /* glsl */`
uniform sampler2D uClouds;
uniform float uFade;
varying vec2 vUv;
varying vec3 vRay;
${depthShader}
void main() {
  vec4 c = texture2D(uClouds,vUv);
  if (c.a < .002) discard;
  cloudDepth();
  vec3 colour = c.rgb/c.a;
  gl_FragColor = vec4(colour*colour,c.a*uFade);
  #include <colorspace_fragment>
}`;

// Large canvases only. Render the cloud mesh in isolation, never the aircraft or the terrain.
function reducedPass(renderer, geometry, uniforms) {
  const target = new THREE.WebGLRenderTarget(1,1,{ depthBuffer:false });
  const march = new THREE.ShaderMaterial({
    name:'route-clouds-reduced', uniforms, vertexShader, fragmentShader, defines:{ CLOUD_BUFFER:1 },
    depthTest:false, depthWrite:false, blending:THREE.NoBlending, toneMapped:false,
  });
  const quad = new THREE.Mesh(geometry,march);
  quad.frustumCulled = false;
  const composite = new THREE.ShaderMaterial({
    name:'route-clouds-composite', vertexShader, fragmentShader:compositeShader,
    uniforms:{ uClouds:{ value:target.texture }, uFade:uniforms.uFade,
      uInvProj:uniforms.uInvProj, uClearance:uniforms.uClearance },
    transparent:true, depthWrite:false, toneMapped:false,
  });
  return {
    warm(camera,scene) {
      const old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      let pending;
      try {
        renderer.setRenderTarget(target);
        pending = renderer.compileAsync(quad,camera,scene);
      } finally {
        renderer.setRenderTarget(old,face,mip);
      }
      return Promise.all([pending,renderer.compileAsync(new THREE.Mesh(geometry,composite),camera,scene)]);
    },
    render(camera, width, height) {
      target.setSize(width,height);
      const old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      try {
        renderer.setRenderTarget(target);
        renderer.render(quad,camera);
      } finally {
        renderer.setRenderTarget(old,face,mip);
      }
      return composite;
    },
    dispose() {
      target.dispose();
      march.dispose();
      composite.dispose();
    },
  };
}

export function createRouteClouds(renderer, scene, rayBudget=MAX_RAYS) {
  const noise = billows();
  const axes = new THREE.Matrix3(), origin = new THREE.Vector3();
  const uniforms = {
    uLandscape:{ value:1 }, uAxes:{ value:axes }, uOrigin:{ value:origin }, uInvProj:{ value:null },
    uClearance:{ value:0 }, uPixel:{ value:0 }, uNight:{ value:0 }, uRain:{ value:0 },
    uVolume:{ value:noise.texture }, uFade:{ value:0 },
  };
  const material = new THREE.ShaderMaterial({
    name:'route-clouds', uniforms, vertexShader, fragmentShader,
    transparent:true, depthWrite:false, toneMapped:false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
  const size = new THREE.Vector2();
  let reduced, rain, disposed = false;
  function setRain(on) {
    if (disposed) return;
    uniforms.uRain.value = on ? 1 : 0;
    if (on) rain ??= createRouteRain(scene,uniforms,BASE,PERIOD,size);
    else rain?.hide();
  }
  function update(point, dt, camera, elevation=0, cockpit) {
    mesh.visible = false;
    rain?.hide();
    if (disposed) return;
    // A low cumulus deck must not be drawn over the top of a summit.
    const cover=1.-THREE.MathUtils.smoothstep(elevation,1950,4250);
    if (cover<.001) { noise.pause(); uniforms.uFade.value=0; return; }
    // The highest frustum corner can see sky even when the wing camera is banked.
    const view = camera.matrixWorld.elements, inv = camera.projectionMatrixInverse.elements;
    const highest = Math.abs(view[1]*inv[0]) + Math.abs(view[5]*inv[5]) - view[9];
    const raining = uniforms.uRain.value;
    const seeDeck = camera.position.y > BASE || (highest > 0 && (uniforms.uLandscape.value || raining));
    if (!seeDeck && !raining) {
      noise.pause();
      return;
    }
    if (!noise.ready()) return;
    surfaceAxes(point,axes);
    origin.setFromMatrix3Column(axes,1).multiplyScalar(ROUTE_RADIUS_M / PERIOD);
    origin.set(origin.x%1,origin.y%1,origin.z%1);
    uniforms.uInvProj.value = camera.projectionMatrixInverse;
    // The chase rig pulls back on narrow canvases. Allow room for the tail and wingtips.
    const eye = camera.position;
    uniforms.uClearance.value = Math.max(420, Math.hypot(eye.x,eye.y-point.altitudeM,eye.z)+75);
    const fade = uniforms.uFade;
    fade.value = Math.min(cover,dt > 0 ? fade.value + dt*2 : fade.value || cover);
    renderer.getDrawingBufferSize(size);
    if (raining) rain.update(point,dt,camera,elevation,cockpit);
    if (!seeDeck) return;
    const scale = Math.min(1,Math.sqrt(rayBudget/(size.x*size.y)));
    const height = Math.max(1,Math.floor(size.y*scale));
    uniforms.uPixel.value = 2*camera.projectionMatrixInverse.elements[5]/height;
    if (scale < 1) {
      reduced ??= reducedPass(renderer,mesh.geometry,uniforms);
      mesh.material = reduced.render(camera,Math.max(1,Math.floor(size.x*scale)),height);
    } else {
      mesh.material = material;
    }
    mesh.visible = true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    mesh.visible = false;
    scene.remove(mesh);
    noise.pause();
    rain?.dispose();
    reduced?.dispose();
    mesh.geometry.dispose();
    material.dispose();
    noise.texture.dispose();
  }
  // Compile the active path while the aircraft downloads, instead of blocking
  // the first high-altitude frame waiting for the long march program to link.
  async function warm(camera) {
    if (disposed || !renderer.compileAsync) return;
    renderer.getDrawingBufferSize(size);
    if (size.x*size.y > rayBudget) {
      reduced ??= reducedPass(renderer,mesh.geometry,uniforms);
      await reduced.warm(camera,scene);
    } else {
      await renderer.compileAsync(mesh,camera,scene);
    }
  }
  return { update, dispose, warm, setRain, setNight(on){uniforms.uNight.value=Number(on);}, setLandscape(on){ uniforms.uLandscape.value = Number(on); } };
}
