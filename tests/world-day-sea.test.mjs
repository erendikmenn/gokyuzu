// TMPDIR="$PWD/.cache" node tests/world-day-sea.test.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { seaShader } from '../src/maps/world/day-sea.js';

assert.doesNotMatch(seaShader, /\bsampler\w*\b/);
assert.ok((seaShader.match(/\btexture\w*\s*\(/g) || []).length <= 2);

const browser = await chromium.launch({ channel:'chrome', headless:true, args:[
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers:'block' });
  const origin = 'http://127.0.0.1';
  const files = new Map([
    ['/three.module.js','node_modules/three/build/three.module.js'],
    ['/three.core.js','node_modules/three/build/three.core.js'],
    ['/stone.jpg','assets/lagoon/rocky_terrain_03.jpg'],
    ['/cliff.jpg','assets/lagoon/rock_face.jpg'],
  ]);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:'<link rel="icon" href="data:,">' });
    const path = files.get(url.pathname);
    return path ? route.fulfill({ path }) : route.abort();
  });
  await page.goto(origin+'/?telemetry=0');
  const result = await page.evaluate(async shader => {
    const T = await import('/three.module.js');
    const renderer = new T.WebGLRenderer();
    const size = 128;
    renderer.setSize(size,size);
    const gl = renderer.getContext();
    const loader = new T.TextureLoader();
    const [stone, cliff] = await Promise.all(['/stone.jpg','/cliff.jpg'].map(async path => {
      const map = await loader.loadAsync(path);
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.anisotropy = 2;
      return map;
    }));
    const uniforms = {
      uStone:{value:stone}, uCliff:{value:cliff}, uRockFade:{value:1}, uShowers:{value:0},
      shift:{value:new T.Vector2()}, viewRay:{value:new T.Vector3(0,-1,0)},
      albedo:{value:new T.Vector3(.006,.037,.073)}, rangeM:{value:1300}, wetness:{value:1},
    };
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader:'void main(){ gl_Position = vec4(position,1.); }',
      fragmentShader:`
        uniform sampler2D uStone, uCliff;
        uniform float uRockFade, uShowers, rangeM, wetness;
        uniform vec2 shift;
        uniform vec3 viewRay, albedo;
        ${shader}
        void main(){
          vec2 local = gl_FragCoord.xy/65536. + shift;
          vec3 sea = daySea(albedo,local,normalize(viewRay),rangeM,wetness);
          gl_FragColor = vec4(sea,1.);
          #include <colorspace_fragment>
        }`,
    });
    const quad = new T.Mesh(new T.PlaneGeometry(2,2),material);
    const camera = new T.Camera();
    function draw() {
      renderer.render(quad,camera);
      const pixels = new Uint8Array(size*size*4);
      gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels.filter((_,i)=>i%4===1);
    }
    const mean = pixels => pixels.reduce((a,b)=>a+b,0)/pixels.length;
    const spread = pixels => Math.max(...pixels)-Math.min(...pixels);
    function shiftError(reference,x,y) {
      uniforms.shift.value.set(x,y);
      const moved = draw();
      uniforms.shift.value.set(0,0);
      return mean(moved.map((v,i)=>Math.abs(v-reference[i])));
    }
    const base = draw();
    const errors = [shiftError(base,1,0),shiftError(base,0,-1)];
    uniforms.rangeM.value = 20000;
    const far = draw();
    uniforms.rangeM.value = 1300;
    uniforms.uRockFade.value = 0;
    const unloaded = draw();
    uniforms.uRockFade.value = 1;
    uniforms.albedo.value.set(.006,.12,.13);
    const shoal = draw();
    uniforms.albedo.value.set(.066,.097,.133);
    const bank = draw();
    // Partial coverage belongs to the caller. A neutral offset should
    // still cancel on the water side of a mixed land/water pixel.
    uniforms.wetness.value = .4;
    const paleEdge = draw();
    uniforms.albedo.value.set(.006,.037,.073);
    const darkEdge = draw();
    uniforms.wetness.value = 1;
    uniforms.viewRay.value.set(1,-.1,0);
    const rim = draw();
    uniforms.viewRay.value.set(-.56,-.69,.44);
    const sun = draw();
    // The strongest specular response is also the most prone to aliasing.
    // Pan one eighth of a pixel across both wave axes at constant incidence.
    const step = 1/(8*65536);
    const drift = shiftError(sun,step,-step);
    errors.push(shiftError(sun,-1,1));
    uniforms.uShowers.value = 1;
    const rain = draw();
    return { errors, drift, edgeBleed:Math.abs(mean(paleEdge)-mean(darkEdge)),
      contrast:spread(base), far:spread(far), unloaded:spread(unloaded),
      deep:mean(base), bank:mean(bank), shoal:mean(shoal), rim:mean(rim), sun:mean(sun), rain:mean(rain) };
  }, seaShader);
  assert.ok(result.errors.every(e=>e<.5), 'integer-degree rebase changed wave phase');
  assert.ok(result.drift<3, 'unstable glints during a subpixel pan');
  assert.ok(result.contrast>10 && result.contrast<90, 'bounded wind detail');
  assert.equal(result.far,0);
  assert.equal(result.unloaded,0);
  assert.ok(result.shoal>result.deep+15, 'preserve green shoals');
  assert.ok(Math.abs(result.bank-result.deep)<1, 'reject neutral bleed');
  assert.ok(result.edgeBleed<1, 'leave partial land blending to the caller');
  assert.ok(result.rim>result.deep+20, 'grazing reflection');
  assert.ok(result.sun>result.rain+12, 'rain suppresses direct sun');
  console.log('PASS  daylight water, mip-filtered wind, degree wrap, shores, reflection and rain', result);
} finally { await browser.close(); }
