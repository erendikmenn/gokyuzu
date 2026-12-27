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
  // Slanted fall lines extend the wet patches downward, with finer streaks
  // evaporating before the large ones. No screen noise or time-dependent reseeding.
  float fall = uBase-vPosition.y;
  vec3 source = vec3(vPosition.x-.14*fall, uBase+480., vPosition.z+.046*fall);
  vec3 q = uOrigin + uAxes*(source/uPeriod);
  float wet = smoothstep(.44,.70,water(q));
  float filaments = .59*lobe(16.*q) + .41*lobe(47.*q);
  float density = wet * (.19 + 1.04*filaments);
  float a = density * smoothstep(-300.,110.,fall) * (1.-.32*smoothstep(200.,2400.,fall));
  a *= smoothstep(uGround,uGround+480.,vPosition.y);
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
