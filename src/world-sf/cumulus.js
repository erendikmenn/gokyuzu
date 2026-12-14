// A moving field of cumulus in world metres. March a shallow volume at a separate
// pixel budget and project it back onto a depth-tested shell. No history buffers:
// a cockpit cut, a teleport and a banking turn all use the current camera.
import * as THREE from 'three';
import { cloudBudget } from './daylight.js';

// Pack two successive slices in RG. One bilinear sample and one mix give
// continuous value noise in three dimensions, including across repeat seams.
function noiseTable() {
  const size = 256;
  const bytes = new Uint8Array(size * size * 2);
  let seed = 90217;
  for (let i = 0; i < bytes.length; i += 2) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    bytes[(y * size + x) * 2 + 1] = bytes[(((y + 53) & 255) * size + ((x + 37) & 255)) * 2];
  }
  const t = new THREE.DataTexture(bytes, size, size, THREE.RGFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const FIELD = /* glsl */`
precision highp float;
uniform sampler2D uNoise;
uniform vec3 uEye, uSun;
uniform float uTime;
uniform mat3 uRotation;
uniform mat4 uUnproject;
uniform int uSteps;
varying vec2 vUV;
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f *= f*(3.0-2.0*f);
  vec2 tex = i.xz + i.y * vec2(37.,53.) + f.xz;
  vec2 s = texture2D(uNoise,(tex+0.5)/256.).rg;
  return mix(s.x,s.y,f.y);
}
float bank(vec3 p) {
  float h = (p.y - 1600.) / 2160.;
  vec3 q = p * vec3(0.00049,0.00069,0.00049);
  float mask = smoothstep(-0.04,0.24,h) * (1.0-smoothstep(0.33,1.0,h));
  float broad = n3(vec3(q.x*0.42,0.28,q.z*0.42));
  float body = n3(q)*0.56 + n3(q*2.15+9.)*0.25 + n3(q*4.61+21.)*0.19;
  return body + (broad-0.5)*0.46 - 0.595 - (1.-mask)*0.51;
}
float density(vec3 p, float b) {
  vec3 q = p * 0.005;
  float fine = n3(q) * 0.55 + n3(q*2.3+12.)*0.29 + n3(q*5.2+63.)*0.16;
  return smoothstep(-0.035,0.13,b+(fine-0.5)*0.30);
}
void main() {
  vec3 ray = normalize(uRotation*(uUnproject*vec4(vUV*2.-1.,1.,1.)).xyz);
  vec3 origin = uEye + vec3(1320.+uTime*8.,0.,680.-uTime*3.);
  float vy = abs(ray.y)<0.0001 ? 0.0001 : ray.y;
  vec2 hits = (vec2(1520.,3790.)-origin.y)/vy;
  float t = max(240.,min(hits.x,hits.y));
  float end = min(26500.,max(hits.x,hits.y));
  if (end <= t) { gl_FragColor=vec4(0.); return; }
  float mu = max(dot(ray,uSun),0.);
  float rim = pow(mu,14.) + 1.75*pow(mu,100.);
  float dusk = 1.-smoothstep(0.10,0.43,uSun.y);
  vec3 light = mix(vec3(1.30,1.21,1.09),vec3(1.75,0.99,0.49),dusk);
  float span = end-t;
  float stride = span / float(uSteps);
  float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));
  t += stride * mix(0.16,0.84,jitter);
  vec3 result = vec3(0.);
  float trans = 1.;
  for (int i=0;i<52;i++) {
    if (i >= uSteps || t >= end || trans < 0.015) break;
    vec3 pos = origin + ray*t;
    float b = bank(pos);
    if (b > -0.143) {
      float d = density(pos,b);
      if (d > 0.002) {
        float h = clamp((pos.y-1750.)/1950.,0.,1.);
        float shadow = max(0.,bank(pos + uSun*190.))*7.0
                     + max(0.,bank(pos + uSun*490.))*5.0
                     + max(0.,bank(pos + uSun*1030.))*3.5;
        float direct = exp(-shadow*2.55-0.80*d);
        vec3 diffuse = mix(vec3(0.055,0.085,0.15), vec3(0.45,0.56,0.77), smoothstep(0.03,0.8,h));
        diffuse *= 1.-0.24*dusk;
        vec3 lit = diffuse + light*(0.018+direct*(0.16+0.73*smoothstep(0.05,0.65,h)+rim*(1.6-0.64*d)));
        float opacity = 1.-exp(-d*min(stride,300.)*0.009);
        opacity *= smoothstep(240.,810.,t)*(1.-smoothstep(11800.,26500.,t));
        vec3 air = mix(vec3(0.451,0.583,0.756),vec3(1.15,0.735,0.458),mu*mu*dusk);
        lit = mix(lit,air,1.-exp(-t*0.000029));
        result += lit * opacity * trans;
        trans *= 1.-opacity;
      }
    }
    t += stride;
  }
  // Premultiplied, with headroom for the forward scattering lobe on RGBA8 targets.
  gl_FragColor = vec4(sqrt(max(result,vec3(0.))*0.23),1.-trans);
}
`;

export function createCumulus(renderer, scene, sun, quality) {
  const budget = cloudBudget(quality);
  if (!budget) return null;
  const rt = new THREE.WebGLRenderTarget(1,1,{ depthBuffer:false, stencilBuffer:false });
  rt.texture.name = 'cumulus-light';
  const uniforms = {
    uEye: { value: new THREE.Vector3() }, uNoise: { value: noiseTable() },
    uTime: { value: 0 }, uSun: { value: sun }, uSteps: { value: 36 },
    uRotation: { value: new THREE.Matrix3() }, uUnproject: { value: new THREE.Matrix4() }
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    name:'cumulus-scatter', uniforms, depthTest:false, depthWrite:false, toneMapped:false,
    vertexShader: 'varying vec2 vUV; void main(){ vUV=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: FIELD
  }));
  quad.frustumCulled = false;
  const ortho = new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  // Use actual shell distance in view space so cockpit frames, bridges and the
  // aircraft stay in front. The per-vertex ray also handles a rolled camera.
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2,2,64,40), new THREE.ShaderMaterial({
    name:'cumulus-compose', uniforms: { uCloud: {value:rt.texture}, uUnproject:uniforms.uUnproject,
      uRotation:uniforms.uRotation, uLimit:{value:50000} },
    transparent:true, depthWrite:false, fog:false,
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform mat4 uUnproject;
      uniform mat3 uRotation;
      uniform float uLimit;
      varying vec3 vScreen;
      void main() {
        vec3 v = normalize((uUnproject*vec4(position.xy,1.,1.)).xyz);
        float y = (uRotation*v).y;
        float height = max(max(1520.-cameraPosition.y, cameraPosition.y-3790.),0.);
        float range = clamp(height/max(abs(y),0.0001),260.,uLimit);
        gl_Position=projectionMatrix*vec4(v*range,1.);
        vScreen=vec3(uv*gl_Position.w,gl_Position.w);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uCloud;
      varying vec3 vScreen;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 uv=vScreen.xy/vScreen.z;
        vec2 off=0.53/vec2(textureSize(uCloud,0));
        vec4 layer=0.25*(texture2D(uCloud,uv+off)+texture2D(uCloud,uv-off)
                        +texture2D(uCloud,uv+vec2(-off.x,off.y))+texture2D(uCloud,uv+vec2(off.x,-off.y)));
        if (layer.a<0.006) discard;
        gl_FragColor=vec4(layer.rgb*layer.rgb/(0.23*layer.a),layer.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='sf-cumulus';
  mesh.renderOrder=-20;
  mesh.frustumCulled=false;
  mesh.visible=false;
  scene.add(mesh);
  let width = budget;
  return {
    setQuality(q) {
      width = cloudBudget(q);
      if (!width) { mesh.visible=false; rt.setSize(1,1); }
    },
    draw(cam, time, active) {
      mesh.visible = !!(width && cam && active);
      if (!mesh.visible) return;
      cam.updateMatrixWorld();
      // Entire frustum points away from the bank (e.g. looking down below cloud base).
      const m = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
      const dy = Math.abs(m[1]/p[0]) + Math.abs(m[5]/p[5]);
      if ((cam.position.y < 1520 && m[9] > dy) || (cam.position.y > 3790 && -m[9] > dy)) {
        mesh.visible=false;
        return;
      }
      const aspect = Math.max(0.1,cam.aspect);
      const w = Math.min(width, Math.round(560*aspect),renderer.domElement.width);
      const h = Math.max(1,Math.round(w/aspect));
      rt.setSize(Math.max(1,w),h);
      uniforms.uSteps.value = width>800 ? 52 : width>600 ? 38 : 24;
      uniforms.uEye.value.copy(cam.position);
      uniforms.uTime.value = time;
      uniforms.uRotation.value.setFromMatrix4(cam.matrixWorld);
      uniforms.uUnproject.value.copy(cam.projectionMatrixInverse);
      mesh.material.uniforms.uLimit.value=cam.far*0.86;
      const old = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(rt);
        renderer.render(quad,ortho);
      } finally { renderer.setRenderTarget(old); }
    }
  };
}
