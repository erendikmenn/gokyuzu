// Visual layer under the route and exercise runway. No terrain or collision inputs to the FDM.
import { createLagoon } from '../../world-sf/lagoon.js';
import { createUtm } from '../utm.js';
import { relief, reliefVertex } from './relief.js';
import * as THREE from 'three';
import { createSurfaceLayer, surfaceShader, surfaceURL } from './surface-layer.js';

export function createWorldFloor(renderer, scene, elevation, origin) {
  const uniforms = {}, stream = createSurfaceLayer(renderer,uniforms);
  const inset = createLagoon(uniforms,globalThis.irtifaInset,renderer);
  const projection = createUtm('EPSG:32635');
  let inRegion = false;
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
        bool south = uLagoonOrigin.y > 490000.;
        vec2 at = south ? vec2(29.09506834,36.56697020) : vec2(29.09706598,36.64077179);
        mat2 grid = south ? mat2(.04574497,-.000813,-.00099609,-.03690117)
                          : mat2(.04578851,-.000815,-.00099973,-.03690067);
        return inverse(grid)*(ll-at);
      }
      void main() {
        vec2 offset = vWorld.xz - uWorldAnchor.xy;
        // Tangent plane to a sphere. Use the forward geodesic at poles, not 1/cos(latitude).
        vec2 ll = radians(uWorldAnchor.zw);
        vec2 stepEN = offset * vec2(1.,-1.) / 6371008.8;
        float r = max(length(stepEN), 1.e-8);
        vec2 dir = stepEN / r;
        float c = cos(ll.y), s = sin(ll.y), u = sin(r), v = cos(r);
        float phi = asin(clamp(s*v+c*u*dir.y,-1.,1.));
        float lambda = ll.x+atan(u*dir.x,c*v-s*u*dir.y);
        vec2 uv = vec2(mod(degrees(lambda)+180.,360.),clamp(90.-degrees(phi),0.,179.99997));
        vec3 rgb = texture2D(uEarth, vec2(uv.x/360.,1.-uv.y/180.)).rgb;
        rgb = mix(vec3(.018,.074,.125),rgb*.55,smoothstep(.0,.1,length(rgb)));
        float dist = length(cameraPosition-vWorld);
        rgb = terrainColor(rgb,uv,dist);
        vec2 site = surveyUV(vec2(degrees(lambda),degrees(phi)));
        vec2 edge = min(site,1.-site);
        float near = smoothstep(.0,.09,min(edge.x,edge.y))*uLagoonBlend;
        vec2 dx = dFdx(site), dy = dFdy(site);
        if (near > .001) {
          // Preserve water colour. The inset itself has no bathymetry.
          float land = 1.-smoothstep(.015,.059,rgb.b-rgb.r*1.3);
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
    if (Math.abs(point.lon-29.12)<.2 && Math.abs(point.lat-36.59)<.2) {
      const [e,n] = projection.fwd(point.lon, point.lat);
      inset.update({x:e-665970.929,z:4543471.274-n,y:point.altitudeM},dt);
      inRegion = true;
    } else if (inRegion) {
      inset.update({x:0,z:0,y:0},dt);
      inRegion = false;
    }
    stream.update(point, dt);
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
