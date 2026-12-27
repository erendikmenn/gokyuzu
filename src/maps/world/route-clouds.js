// The route camera always looks down. March only between the tops and the condensation level.
// One periodic volume in Earth-fixed axes follows the ground, including across the date line.
import * as THREE from 'three';
import { ROUTE_RADIUS_M, surfaceAxes } from './geo.js';

const BASE = 2100, TOP = 4700, PERIOD = 65536;
const SIZE = 96, SEEDS = 820;
const MAX_RAYS = 864 * 486;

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
uniform float uClearance;
varying vec3 vRay;
varying vec2 vUv;
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  uniform float logDepthBufFC;
#endif
void main() {
  vUv = position.xy*.5+.5;
  vec4 eye = uInvProj * vec4(position.xy, 1., 1.);
  vRay = (eye.xyz / -eye.z) * mat3(viewMatrix);
  // Behind the entire aircraft. Fixed vertex depth permits early rejection on opaque parts.
  vec4 nearCloud = projectionMatrix * vec4(0., 0., -uClearance, 1.);
  float z = nearCloud.z / nearCloud.w;
  #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
    z = log2(1.+uClearance) * logDepthBufFC - 1.;
  #endif
  gl_Position = vec4(position.xy, z, 1.);
}`;

const fragmentShader = /* glsl */`
uniform highp sampler3D uVolume;
uniform mat3 uAxes;
uniform vec3 uOrigin;
uniform float uFade, uPixel, uLandscape;
varying vec3 vRay;
const float base = ${BASE}.0, top = ${TOP}.0;
const vec3 sun = normalize(vec3(-25., 48., 19.));

float lobe(vec3 q) { return textureLod(uVolume, q, 0.).r; }
float body(vec3 p, out vec3 q) {
  float h = (p.y-base) / (top-base);
  vec3 world = uOrigin + uAxes * (p / ${PERIOD}.0);
  q = world * 2.;
  vec3 centre = world + uAxes[1] * ((base+730.-p.y) * .48 / ${PERIOD}.0);
  // Broad moist patches support taller, wider towers. Stretch the groups, not their billows.
  float wet = lobe(centre + .35);
  // Let coherent banks alternate with large clear corridors. A second
  // integer-frequency field retains exact continuity around the Earth.
  if (uLandscape>.5) {
    float front = smoothstep(.28,.81,lobe(centre.yzx+vec3(.51,.15,.26)));
    wet = clamp(wet+front*.62-.31,.0,1.);
  }
  float crown = max(h-.17, 0.);
  float d = (lobe(centre * vec3(1.,2.,2.))-.797) * 4450.;
  return d + (wet-.6)*1240. - (5350.-wet*2390.)*crown*crown;
}
float skin(float d, vec3 q) {
  // Compression of the largest lobes keeps their crests round and opens deep creases.
  vec3 r = 1.-vec3(lobe(q*3.), lobe(q*7.), lobe(q*15.));
  return d + 355. - dot(r*r, vec3(1340., 620., 315.));
}
float breakup(vec3 q, float footprint) {
  vec2 r = 1.-vec2(lobe(q*31.), lobe(q*71.));
  vec2 weight = 1.-smoothstep(vec2(25.,10.), vec2(90.,42.), vec2(footprint));
  return dot(.18-r*r, weight*vec2(275.,158.));
}
float sunlight(vec3 p, float footprint, out float scatter) {
  float optical = 0.;
  float stepM = 52.;
  for (int j=0; j<5; j++) {
    vec3 q;
    float d = body(p + sun*stepM, q);
    if (j < 3) d = skin(d, q);
    if (j == 0) {
      d += breakup(q,footprint);
      scatter = 1.-smoothstep(-15.,135.,d);
    }
    optical += stepM * smoothstep(-25., 125., d);
    stepM *= 2.25;
  }
  return .64*exp(-.008*optical) + .36*exp(-.0016*optical);
}
void main() {
  vec3 ray = normalize(vRay);
  bool up = ray.y > .002;
  float down = max(-ray.y, .001);
  float t = max(650., (cameraPosition.y-top)/down);
  float end = min(72000., (cameraPosition.y-base)/down);
  if (up && uLandscape>.5) {
    t = max(650.,(base-cameraPosition.y)/ray.y);
    end = min(62000.,(top-cameraPosition.y)/ray.y);
  }
  float trans = 1.;
  vec3 light = vec3(0.);
  float forward = pow(.5+.5*dot(ray,sun), 3.);
  for (int i=0; i<104; i++) {
    if (t >= end || trans < .015) break;
    vec3 p = cameraPosition + ray*t;
    vec3 q;
    float d = body(p, q);
    // A steep ray approaches the curved roof faster than the sides. Shorten the empty
    // steps there so the first illuminated samples aren't skipped on a descent.
    float h = (p.y-base)/(top-base);
    float slope = down*max(h-.17,0.)*3.9;
    if (d < -435.) { t += max(85., -(d+270.)/(1.22+slope)); continue; }
    d = skin(d, q);
    if (d < -80.) { t += max(36., -d/(3.2+slope)); continue; }
    // The sun and the eye must lose the finest octave together at a distance.
    float footprint = t*uPixel;
    d += breakup(q,footprint);
    float stride = max(23.+footprint, max(-d*.28, d*.19));
    if (d > 0.) {
      float density = smoothstep(0., 106.+footprint, d) * smoothstep(0., .095, h);
      float a = 1.-exp(-.013 * density * stride * smoothstep(650., 1800., t));
      float scatter;
      float lit = sunlight(p, footprint, scatter);
      float rim = (1.-density) * lit * (.21+forward);
      vec3 sky = vec3(.089,.138,.231) + h*vec3(.25,.29,.338);
      sky += (.103*scatter+.05*(1.-density))*vec3(.8,.89,1.);
      vec3 colour = sky + lit*vec3(.755,.682,.57) + rim*vec3(.85,.92,1.);
      if (uLandscape>.5) {
        // Sun-facing edges get a warm highlight. In shadow, attenuate the
        // second scattering order more slowly through the lower cloud deck.
        float facing = max(0.,dot(ray,sun));
        float edge = scatter*(.13+.28*pow(facing,6.));
        float bounce = .14*sqrt(max(.0,lit))*(1.-lit);
        vec3 ambient = mix(vec3(.14,.205,.314),vec3(.42,.51,.63),clamp(h,0.,1.));
        colour = ambient + vec3(1.,.939,.831)*(lit*(.74+edge)+bounce+.14*rim);
        colour = mix(vec3(.59,.735,.879),colour, exp(-t*.000017));
      } else colour = mix(vec3(.57,.716,.845), colour, exp(-t*.000021));
      light += trans*a*colour;
      trans *= 1.-a;
    }
    t += stride;
  }
  // On the route's sea-level plane estimate the shadow beneath the main updraft.
  // Keep it diffuse: the actual relief isn't available until the scene is drawn.
  if (trans > .02 && !up) {
    float ground = cameraPosition.y/down;
    vec3 q;
    vec3 p = cameraPosition + ray*ground + sun*((base+650.)/sun.y);
    float d = body(p,q);
    float shade = smoothstep(-320., 410., d + 420.*(lobe(q*3.)-.55));
    float a = .34*shade * (1.-smoothstep(12000.,54000.,ground)) * smoothstep(base,top,cameraPosition.y);
    a *= 1.-smoothstep(28000.,47000.,ground);
    light += trans*a*vec3(.008,.025,.059);
    trans *= 1.-a;
  }
  float alpha = 1.-trans;
  #ifdef CLOUD_BUFFER
    // Premultiply for interpolation through clear air. Square root keeps the blue shadows
    // out of the bottom few codes in RGBA8. Write every pixel even with autoClear off.
    gl_FragColor = vec4(sqrt(light * alpha), alpha);
  #else
    if (alpha < .002) discard;
    gl_FragColor = vec4(light/alpha, alpha*uFade);
    #include <colorspace_fragment>
  #endif
}`;

const compositeShader = /* glsl */`
uniform sampler2D uClouds;
uniform float uFade;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uClouds,vUv);
  if (c.a < .002) discard;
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
    uniforms:{ uClouds:{ value:target.texture }, uFade:uniforms.uFade, uClearance:uniforms.uClearance },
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

export function createRouteClouds(renderer, scene) {
  const noise = billows();
  const axes = new THREE.Matrix3(), origin = new THREE.Vector3();
  const uniforms = {
    uLandscape:{ value:1 }, uAxes:{ value:axes }, uOrigin:{ value:origin }, uInvProj:{ value:null },
    uClearance:{ value:0 }, uPixel:{ value:0 },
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
  let reduced, disposed = false;
  function update(point, dt, camera, elevation=0) {
    mesh.visible = false;
    if (disposed) return;
    // A low cumulus deck must not be drawn over the top of a summit.
    const cover=1.-THREE.MathUtils.smoothstep(elevation,1950,4250);
    if (cover<.001) { noise.pause(); uniforms.uFade.value=0; return; }
    // A trail camera can see the underside while flying below the layer.
    if (camera.position.y <= BASE && (!uniforms.uLandscape.value ||
        camera.matrixWorld.elements[9] > camera.projectionMatrixInverse.elements[5])) { noise.pause(); return; }
    if (!noise.ready()) return;
    surfaceAxes(point,axes);
    origin.setFromMatrix3Column(axes,1).multiplyScalar(ROUTE_RADIUS_M / PERIOD);
    origin.set(origin.x%1,origin.y%1,origin.z%1);
    uniforms.uInvProj.value = camera.projectionMatrixInverse;
    // The chase rig pulls back on narrow canvases. Allow room for the tail and wingtips.
    const eye = camera.position;
    uniforms.uClearance.value = Math.max(420, Math.hypot(eye.x,eye.y-point.altitudeM,eye.z)+75);
    const fade = uniforms.uFade;
    fade.value = dt > 0 ? Math.min(cover,fade.value + dt*2) : fade.value || cover;
    renderer.getDrawingBufferSize(size);
    const scale = Math.min(1,Math.sqrt(MAX_RAYS/(size.x*size.y)));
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
    if (size.x*size.y > MAX_RAYS) {
      reduced ??= reducedPass(renderer,mesh.geometry,uniforms);
      await reduced.warm(camera,scene);
    } else {
      await renderer.compileAsync(mesh,camera,scene);
    }
  }
  return { update, dispose, warm, setLandscape(on){ uniforms.uLandscape.value = Number(on); } };
}
