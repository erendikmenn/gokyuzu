// Two depth-tested draws. The shower curtains share the deck's Earth-fixed water field.
// The small camera-relative volume only models drops during a short shutter exposure.
import * as THREE from 'three';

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
varying float vAlpha;
varying vec2 vCorner;
void main() {
  // Low-discrepancy seeds in a 40 m cube. Fade a drop at every wrap boundary.
  float id = float(gl_InstanceID+1);
  vec3 seed = fract(id*vec3(.8191725,.6710436,.5497005));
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
  float span = clamp(speed*pixels*(.009+.009*seed.y),2.,.052*uSize.y);
  float width = clamp(.018*pixels,1.18,2.3);
  vCorner = position.xy;
  vAlpha = fade*smoothstep(2.,6.,-eye.z)*(.105+.21*seed.x);
  gl_Position = projectionMatrix * vec4(eye,1.);
  vec2 offset = axis*span*position.y + vec2(axis.y,-axis.x)*width*position.x;
  gl_Position.xy += offset*gl_Position.w/uSize;
  #include <logdepthbuf_vertex>
}`;

const dropFragment = /* glsl */`
#include <logdepthbuf_pars_fragment>
uniform float uStrength, uNight;
varying float vAlpha;
varying vec2 vCorner;
void main() {
  #include <logdepthbuf_fragment>
  float a = vAlpha*(1.-abs(vCorner.x))*(1.-vCorner.y*vCorner.y);
  gl_FragColor = vec4(.69,.795,.88,uStrength*a*(1.-.61*uNight));
  #include <colorspace_fragment>
}`;

export function createRouteRain(scene, cloud, base, period, size) {
  const travel = new THREE.Vector3(), velocity = new THREE.Vector3();
  const strength = { value:0 }, ground = { value:0 };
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
  },dropVertex,dropFragment,THREE.FrontSide);
  drops.renderOrder = 1;

  function hide() { curtains.visible = drops.visible = false; }
  function update(point, dt, camera, elevation) {
    ground.value = elevation;
    strength.value = cloud.uFade.value * (1-THREE.MathUtils.smoothstep(camera.position.y,base-150,base+800));
    curtains.visible = strength.value>.001 && elevation<base;
    drops.visible = strength.value>.001;
    if (!drops.visible) return;
    const angle = (point.headingDeg ?? 0)*Math.PI/180;
    const speed = Math.min(32,Math.max(0,point.speedMps ?? 120)*.28);
    velocity.set(2.1-speed*Math.sin(angle),-9,speed*Math.cos(angle)-.7);
    // A large time warp or a resumed tab advances once, without catching up in substeps.
    travel.addScaledVector(velocity,THREE.MathUtils.clamp(dt,0,.05)/40);
    travel.set(travel.x%1,travel.y%1,travel.z%1);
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
