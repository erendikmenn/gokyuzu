// Two depth-tested draws. The shower curtains share the deck's Earth-fixed water field.
// The second batch shares its fixed budget between airborne drops and wet glass.
import * as THREE from 'three';
import { SPEED_MPS } from './journey.js';

export const rainField = /* glsl */`
float water(vec3 q) {
  return .57*lobe(q*vec3(1.,2.,3.)) + .27*lobe(3.*q+.27) + .16*lobe(8.*q);
}`;

const curtainVertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uBase, uGround;
varying vec3 vPosition;
void main() {
  // Integrate three horizontal ranges from far to near. Each strip is clipped by
  // the actual depth of the terrain and extends a little way into the cloud.
  float range = gl_InstanceID==0 ? 12400. : (gl_InstanceID==1 ? 5900. : 2350.);
  vPosition.xz = cameraPosition.xz + position.xz*range;
  vPosition.y = mix(uGround-350.,uBase+300.,position.y+.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPosition,1.);
  #include <logdepthbuf_vertex>
}`;

const curtainFragment = /* glsl */`
#include <logdepthbuf_pars_fragment>
uniform highp sampler3D uVolume;
uniform mat3 uAxes;
uniform vec3 uOrigin;
uniform float uBase, uPeriod, uStrength, uGround, uNight;
varying vec3 vPosition;
float lobe(vec3 q) { return textureLod(uVolume,q,0.).r; }
${rainField}
void main() {
  #include <logdepthbuf_fragment>
  // Trace the fall back to the same wet layer used by the overcast. Wind
  // turns below the cloud, so the lower part of the shower trails behind.
  float fall = uBase-vPosition.y;
  float descent = max(0.,fall)*.001;
  vec3 source = vec3(vPosition.x-fall*(.07+.055*descent), uBase+480.,
                     vPosition.z+fall*(.09-.035*descent));
  vec3 q = uOrigin + uAxes*(source/uPeriod);
  // As the rain descends, broad wisps deflect the fine strands and open
  // gaps. Both use the existing volume with different vertical scales.
  vec3 vertical = uAxes[1]*(fall/uPeriod);
  float wisp = lobe(9.*q-5.*vertical);
  float gust = (wisp-.55)*descent;
  float wet = smoothstep(.42,.74,water(q)+.10*gust);
  float strand = lobe(59.*q-20.*vertical+uAxes[0]*(.16*gust));
  float density = wet*(.30+.48*wisp+.39*strand);
  float a = density*smoothstep(-300.,80.+560.*(1.-wisp),fall);
  a *= 1.-smoothstep(.35,2.35,descent)*(.75-.62*wisp);
  a *= smoothstep(uGround,uGround+mix(1500.,500.,wisp),vPosition.y);
  vec3 colour = mix(vec3(.315,.391,.457),vec3(.069,.104,.151),wet);
  gl_FragColor = vec4(colour*mix(vec3(1.),vec3(.069,.085,.114),uNight),a*.44*uStrength);
  #include <colorspace_fragment>
}`;

const dropVertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uTravel, uVelocity;
uniform vec2 uSize;
uniform mat4 uDeckView;
uniform float uGlass, uFilm, uFlow;
varying float vAlpha, vAspect;
varying vec2 vCorner;

// Front and quarter lights from blender/aircraft/a350/deck_cabin.py,
// in aircraft local metres (apron height - 5.54, nose station - 33.7).
// Move on the bilinear panes. The frame, wipers and glare shield occlude
// the water in the same depth buffer as the airborne streaks.
vec3 pane(vec2 uv, bool quarter, float side) {
  vec3 sill = vec3(1.33,.95,-30.17), rail = vec3(1.194,1.842,-29.714);
  vec3 bottom = quarter ? mix(sill,vec3(1.598,.915,-29.29),uv.x)
                        : mix(vec3(0.,.985,-30.85),sill,uv.x);
  vec3 top = quarter ? mix(rail,vec3(1.427,1.858,-29.15),uv.x)
                     : mix(vec3(0.,1.846,-30.099),rail,uv.x);
  vec3 p = mix(bottom,top,uv.y);
  p.x = (p.x+.024)*side;
  p.z -= .022;
  return (uDeckView*vec4(p,1.)).xyz;
}

void bead(float id, vec3 seed) {
  bool quarter = gl_InstanceID >= 640;
  float side = mod(id,2.) < 1. ? -1. : 1.;
  // Integer cycles over the wrapped clock keep the impact pattern continuous.
  float cycles = floor(26.+seed.x*62.);
  float life = seed.z+uFilm*cycles;
  float age = fract(life);
  vec2 uv = fract(seed.xy + floor(life)*vec2(7.,13.)/cycles);
  float mass = fract(37.17*seed.z*(seed.x+.27));
  float run = mass*mass*age*age;
  // Gravity wins at rest. In flight water runs up and out, then aft
  // around the shoulder. Tiny beads cling while larger ones leave trails.
  vec2 wind = quarter ? vec2(.34,.07) : vec2(.09+.12*uv.x,.27);
  vec2 flow = mix(vec2(.008,-.14),wind,uFlow);
  uv += flow*run;
  float edge = min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  vAlpha = smoothstep(.05,.13,edge)*smoothstep(0.,.09,age)*(1.-smoothstep(.71,1.,age));
  vec3 eye = pane(uv,quarter,side);
  vec3 delta = pane(uv+.01*flow,quarter,side)-eye;
  vec2 tangent = delta.xy+eye.xy*(delta.z/max(.1,-eye.z));
  vec2 axis = tangent/max(.000001,length(tangent));
  float pixels = .5*uSize.y*projectionMatrix[1][1]/max(.5,-eye.z);
  float radius = clamp((.0022+.006*mass*mass)*pixels,1.,.0055*uSize.y+1.);
  vAspect = 1.+(.45+uFlow*7.)*run;
  vec2 offset = axis*(1.+(position.y-1.)*vAspect) + vec2(axis.y,-axis.x)*position.x;
  // A long quad can reach behind the reveal or wiper, but shares the
  // depth of its head. Bias along the viewing ray, keeping xy unchanged.
  vec3 behind = eye*(1.+.45/max(.1,-eye.z));
  gl_Position = projectionMatrix*vec4(behind,1.);
  gl_Position.xy += offset*(2.*radius)*gl_Position.w/uSize;
}

void main() {
  // Low-discrepancy seeds in a 40 m cube. Fade a drop at every wrap boundary.
  float id = float(gl_InstanceID+1);
  vec3 seed = fract(id*vec3(.8191725,.6710436,.5497005));
  vCorner = position.xy;
  if (uGlass > .5 && gl_InstanceID < 960) {
    bead(id,seed);
    #include <logdepthbuf_vertex>
    return;
  }
  vec3 p = (fract(seed+uTravel)-.5)*40.;
  vec3 edge = abs(p);
  float fade = 1.-smoothstep(15.,20.,max(edge.x,max(edge.y,edge.z)));
  vec3 eye = mat3(viewMatrix)*p;
  float z = max(1.,-eye.z);
  vec3 motion = mat3(viewMatrix)*uVelocity;
  // Project the relative wind, including the radial flow away from the vanishing point.
  vec2 tangent = motion.xy + eye.xy*(motion.z/z);
  float speed = max(.001,length(tangent));
  vec2 axis = tangent/speed;
  float pixels = .5*uSize.y*projectionMatrix[1][1]/z;
  float span = clamp(speed*pixels*(.012+.011*seed.y),3.,.067*uSize.y);
  float width = clamp((.028+.015*seed.x)*pixels,1.65,4.7);
  vAspect = 0.;
  vAlpha = fade*smoothstep(2.,5.,-eye.z)*(.24+.4*seed.x);
  gl_Position = projectionMatrix * vec4(eye,1.);
  vec2 offset = axis*span*position.y + vec2(axis.y,-axis.x)*width*position.x;
  gl_Position.xy += offset*gl_Position.w/uSize;
  #include <logdepthbuf_vertex>
}`;

const dropFragment = /* glsl */`
#include <logdepthbuf_pars_fragment>
uniform float uStrength, uNight;
varying float vAlpha, vAspect;
varying vec2 vCorner;
void main() {
  #include <logdepthbuf_fragment>
  float opacity = uStrength*vAlpha;
  if (vAspect > .5) {
    // Rounded head, dark refracting rim, bright lower caustic and thin wake.
    vec2 p = vec2(vCorner.x,1.-(1.-vCorner.y)*vAspect);
    float d = dot(p,p);
    float body = 1.-smoothstep(.52,1.,d);
    float rim = smoothstep(.14,.74,d);
    float glint = 1.-smoothstep(.10,.49,length(p-vec2(-.26,.35)));
    float shine = max(glint,smoothstep(.23,.83,-p.y));
    float wake = (1.-smoothstep(.04,.48,abs(p.x)))*smoothstep(-1.,.65,vCorner.y);
    vec3 tint = mix(vec3(.012,.027,.041),vec3(.84,.96,1.),max(shine,1.-body));
    float a = body*(.16+.31*rim+.39*shine)+.35*wake*(1.-body);
    gl_FragColor = vec4(tint*mix(1.,.31,uNight),opacity*a);
  } else {
    float core = 1.-smoothstep(.04,1.,abs(vCorner.x));
    float end = (1.-vCorner.y*vCorner.y)*(.84+.42*vCorner.y);
    gl_FragColor = vec4(.76,.87,.98,opacity*core*end*(1.-.57*uNight));
  }
  #include <colorspace_fragment>
}`;

export function createRouteRain(scene, cloud, base, period, size) {
  const travel = new THREE.Vector3(), velocity = new THREE.Vector3();
  const strength = { value:0 }, ground = { value:0 };
  const deckView = new THREE.Matrix4(), glass = { value:0 }, film = { value:0 }, flow = { value:0 };
  function instances(name, shape, count, uniforms, vertexShader, fragmentShader, side) {
    const geometry = new THREE.InstancedBufferGeometry().copy(shape);
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      name, uniforms, vertexShader, fragmentShader, side,
      transparent:true, depthWrite:false, toneMapped:false,
    });
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = name;
    mesh.frustumCulled = mesh.visible = false;
    scene.add(mesh);
    return mesh;
  }
  const curtains = instances('route-rain-shafts',new THREE.CylinderGeometry(1,1,1,64,1,true),3,{
    uVolume:cloud.uVolume, uOrigin:cloud.uOrigin, uAxes:cloud.uAxes,
    uNight:cloud.uNight, uBase:{ value:base }, uPeriod:{ value:period }, uGround:ground, uStrength:strength,
  },curtainVertex,curtainFragment,THREE.BackSide);
  const drops = instances('route-rain-streaks',new THREE.PlaneGeometry(2,2),2048,{
    uNight:cloud.uNight, uSize:{ value:size }, uTravel:{ value:travel }, uVelocity:{ value:velocity }, uStrength:strength,
    uDeckView:{ value:deckView }, uGlass:glass, uFilm:film, uFlow:flow,
  },dropVertex,dropFragment,THREE.FrontSide);
  drops.renderOrder = 1;

  function hide() { curtains.visible = drops.visible = false; }
  function update(point, dt, camera, elevation, cockpit) {
    ground.value = elevation;
    strength.value = cloud.uFade.value * (1-THREE.MathUtils.smoothstep(camera.position.y,base-150,base+800));
    curtains.visible = strength.value>.001 && elevation<base;
    drops.visible = strength.value>.001;
    if (!drops.visible) return;
    const angle = (point.headingDeg ?? 0)*Math.PI/180;
    const groundSpeed = Math.max(0,point.speedMps ?? SPEED_MPS);
    const speed = Math.min(32,groundSpeed*.28);
    velocity.set(2.1-speed*Math.sin(angle),-9,speed*Math.cos(angle)-.7);
    // A large time warp or a resumed tab advances once, without catching up in substeps.
    const step = THREE.MathUtils.clamp(dt,0,.05);
    travel.addScaledVector(velocity,step/40);
    travel.set(travel.x%1,travel.y%1,travel.z%1);
    glass.value = cockpit ? 1 : 0;
    if (cockpit) {
      deckView.compose(cockpit.position,cockpit.quaternion,cockpit.scale).premultiply(camera.matrixWorldInverse);
      flow.value = THREE.MathUtils.smoothstep(groundSpeed,5,115);
      film.value = (film.value+step*(.8+1.7*flow.value)/64)%1;
    }
  }
  return { update, hide, dispose() {
    hide();
    for (const mesh of [curtains,drops]) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  } };
}
