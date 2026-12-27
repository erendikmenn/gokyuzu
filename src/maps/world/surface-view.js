// Visual layer under the route and exercise runway. No terrain or collision inputs to the FDM.
import { relief, reliefVertex } from './relief.js';
import * as THREE from 'three';
import { createSurfaceLayer, surfaceShader, surfaceURL } from './surface-layer.js';

export function createWorldFloor(renderer, scene, elevation, origin) {
  const uniforms = {}, stream = createSurfaceLayer(renderer,uniforms);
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
    stream.update(point, dt);
    if (mountain) mountain.update(point,dt);
    if (origin) {
      // Follow the camera for prefetch, but keep the runway at its surveyed position.
      uniforms.uWorldAnchor.value.set(0,0,origin.lon,origin.lat);
    }
  }
  return { update, stats:stream.stats, dispose(){
    if (mountain) mountain.dispose();
    scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); stream.dispose(); earth.dispose();
  } };
}
