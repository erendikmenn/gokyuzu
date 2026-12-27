// Visual layer under the route and exercise runway. No terrain or collision inputs to the FDM.
import { createLagoon } from '../../world-sf/lagoon.js';
import { surveyAt } from './surveys.js';
import { relief, reliefVertex } from './relief.js';
import * as THREE from 'three';
import { createSurfaceLayer, surfaceShader, surfaceURL } from './surface-layer.js';

export function createWorldFloor(renderer, scene, elevation, origin) {
  const uniforms = {}, stream = createSurfaceLayer(renderer,uniforms);
  const inset = createLagoon(uniforms,globalThis.irtifaInset,renderer,surveyAt);
  const earth = new THREE.TextureLoader().load(globalThis.irtifaEarth || surfaceURL('earth.webp'));
  earth.colorSpace = THREE.SRGBColorSpace;
  earth.wrapS = THREE.RepeatWrapping;
  uniforms.uEarth = { value:earth };
  const mountain = !origin && relief(renderer,uniforms);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: mountain ? reliefVertex : `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: surfaceShader + `
      varying vec3 vWorld;
      uniform sampler2D uEarth;
      uniform sampler2D uLagoon;
      uniform vec2 uLagoonOrigin;
      uniform float uLagoonBlend;
      // Local affine bases are the geodetic corners of the two original 4096 m surveys.
      vec2 surveyUV(vec2 ll) {
        if (uLagoonOrigin.x == -1.) return (ll-vec2(.602346076,.362980269))/vec2(.045307848,.036039517);
        if (uLagoonOrigin.x == -2.) return (ll-vec2(.522476081,.524011144))/vec2(.053047838,.035977768);
        bool south = uLagoonOrigin.y > 490000.;
        vec2 at = south ? vec2(.09506834,.43302980) : vec2(.09706598,.35922821);
        mat2 grid = south ? mat2(.04574497,-.000813,-.00099609,-.03690117)
                          : mat2(.04578851,-.000815,-.00099973,-.03690067);
        return inverse(grid)*((ll-at)*vec2(1.,-1.));
      }
      void main() {
        vec2 offset = vWorld.xz - uWorldAnchor.xy;
        vec2 uv = relativeUV(offset);
        vec2 world = uv+uGeoWhole;
        vec3 rgb = texture2D(uEarth,vec2(world.x/360.,1.-world.y/180.)).rgb;
        rgb = mix(vec3(.018,.074,.125),rgb*.55,smoothstep(.0,.1,length(rgb)));
        float dist = length(cameraPosition-vWorld);
        rgb = terrainColor(rgb,uv,dist);
        // The selected surveys fit in a single degree. Adding and subtracting
        // whole degrees here reintroduces metre-scale jitter on Metal.
        vec2 site = surveyUV(uv);
        vec2 edge = min(site,1.-site);
        float near = smoothstep(.0,.09,min(edge.x,edge.y))*uLagoonBlend;
        vec2 dx = dFdx(site), dy = dFdy(site);
        if (near > .001) {
          // Preserve water colour. The inset itself has no bathymetry.
          float land = uLagoonOrigin.x < 0. ? 1. : 1.-smoothstep(.015,.059,rgb.b-rgb.r*1.3);
          rgb = mix(rgb,textureGrad(uLagoon,site,dx,dy).rgb,near*land);
        }
        vec3 normal = normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        float shade = dot(normal,normalize(vec3(-.64,.78,.15)));
        rgb *= clamp(.60+.54*shade,.40,1.20);
        vec3 fog = vec3(.60,.735,.84);
        float a = smoothstep(300.,85000.,dist);
        gl_FragColor = vec4(mix(rgb, fog, a),1.);
        #include <colorspace_fragment>
      }`,
    toneMapped:false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(190000,190000,mountain?288:1,mountain?288:1).rotateX(-Math.PI/2),mat);
  mesh.position.y = elevation - .35;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);
  function update(point,dt) {
    inset.update(point,dt);
    stream.stats.survey = inset.loaded;
    stream.update(point, dt, 0, 0, null, origin || point);
    if (mountain) mountain.update(point,dt);
    if (origin) {
      // Follow the camera for prefetch, but keep the runway at its surveyed position.
      uniforms.uWorldAnchor.value.set(0,0,origin.lon,origin.lat);
    }
  }
  return { update, stats:stream.stats, dispose(){
    inset.dispose();
    if (mountain) mountain.dispose();
    scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); stream.dispose(); earth.dispose();
  } };
}
