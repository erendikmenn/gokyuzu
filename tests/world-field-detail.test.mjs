// TMPDIR="$PWD/.cache" node tests/world-field-detail.test.mjs
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { fieldShader } from '../src/maps/world/field-detail.js';

assert.doesNotMatch(fieldShader, /\b(?:uniform|sampler\w*|for|while|discard)\b/);
assert.ok((fieldShader.match(/\btexture\w*\s*\(/g) || []).length <= 2);
process.env.TMPDIR = resolve('.cache');
await mkdir(process.env.TMPDIR, { recursive:true });
const browser = await chromium.launch({ channel:'chrome', headless:true, args:[
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers:'block' });
  const url = 'http://127.0.0.1/?telemetry=0';
  await page.route('**/*', r => r.request().url() === url
    ? r.fulfill({ contentType:'text/html', body:'<canvas width="64" height="64"></canvas>' })
    : r.abort());
  await page.goto(url);
  const result = await page.evaluate(shader => {
    const gl = document.querySelector('canvas').getContext('webgl2', { antialias:false });
    const program = gl.createProgram();
    function attach(type, source) {
      const stage = gl.createShader(type);
      gl.shaderSource(stage, '#version 300 es\nprecision highp float;\n' + source);
      gl.compileShader(stage);
      if (!gl.getShaderParameter(stage,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage));
      gl.attachShader(program,stage);
    }
    attach(gl.VERTEX_SHADER, `
      void main() {
        vec2 p = vec2(gl_VertexID==1 ? 3. : -1.,gl_VertexID==2 ? 3. : -1.);
        gl_Position = vec4(p,0.,1.);
      }`);
    attach(gl.FRAGMENT_SHADER, `
      uniform sampler2D uStone;
      uniform float uRockFade, dist, mask, up, pixel;
      uniform vec2 origin;
      uniform vec3 colour;
      out vec4 outColour;
      ${shader}
      void main() {
        vec2 uv = origin+(gl_FragCoord.xy-32.)*pixel;
        vec3 n = vec3(sqrt(1.-up*up),up,0.);
        outColour = vec4(fieldDetail(colour,uv,dist,n,mask),1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.disable(gl.DITHER);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    const data = Uint8Array.from({length:64*64*4}, (_,i) => 36 + (i*17 % 57));
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,64,64,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    gl.generateMipmap(gl.TEXTURE_2D);
    const location = name => gl.getUniformLocation(program,name);
    const dry = [.19,.145,.11], green = [.10,.14,.075];
    function draw({ rgb=dry, mask=1, up=1, dist=1400, fade=1, pixel=1/131072, origin=[0,0] }={}) {
      gl.uniform3fv(location('colour'),rgb);
      gl.uniform2fv(location('origin'),origin);
      for (const [key,value] of Object.entries({ mask,up,dist,pixel,uRockFade:fade })) {
        gl.uniform1f(location(key),value);
      }
      gl.drawArrays(gl.TRIANGLES,0,3);
      const pixels = new Uint8Array(64*64*4);
      gl.readPixels(0,0,64,64,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    }
    function delta(a,b) {
      return a.reduce((peak,v,i) => Math.max(peak,Math.abs(v-b[i])),0);
    }
    function stats(opts) {
      const a = draw(opts), g = a.filter((_,i) => i%4===1);
      const mean = [0,1,2].map(c => a.reduce((s,v,i) => s+(i%4===c?v:0),0)/g.length);
      const rms = Math.sqrt(g.reduce((s,v) => s+(v-mean[1])**2,0)/g.length);
      let x=0, y=0;
      for (let i=64; i<g.length; i++) if (i%64) {
        x+=Math.abs(g[i]-g[i-1]);
        y+=Math.abs(g[i]-g[i-64]);
      }
      return { mean,rms,x,y };
    }
    const full = draw(), off = draw({mask:0}), half = draw({mask:.5});
    const excluded = [{up:.92},{dist:9000},{rgb:[.12,.12,.12]},
      {rgb:[.01,.07,.16]},{rgb:[.8,.69,.62]},{rgb:[.008,.02,.004]}];
    return {
      masked:delta(off,off.map((_,i) => Math.round(255*(dry[i%4]??1)))),
      excluded:excluded.map(o => delta(draw(o),draw({...o,mask:0}))),
      half:delta(half,full.map((v,i) => Math.round((v+off[i])/2))),
      // Each patch straddles both seams. Shift the local origin only.
      wraps:[[1,0],[0,-1],[-1,1]].map(origin => delta(full,draw({origin}))),
      grain:delta(full,draw({fade:0})),
      dry:stats({fade:0}), green:stats({rgb:green,fade:0}),
      muted:stats({rgb:[.082,.092,.091],fade:0}),
      coarse:stats({pixel:1/8192,fade:0}),
      light:stats({rgb:dry.map(c=>c*1.2),fade:0}),
      error:gl.getError(),
    };
  },fieldShader);
  assert.equal(result.error,0);
  assert.equal(result.masked,0);
  assert.ok(result.excluded.every(d=>d===0));
  assert.ok(result.half<=1);
  assert.ok(result.wraps.every(d=>d<=1), JSON.stringify(result.wraps));
  assert.ok(result.grain>1);
  const { dry, green, coarse, light } = result;
  assert.ok(dry.rms>.7 && dry.rms<3 && green.rms>.7 && green.rms<3);
  assert.ok(dry.x>dry.y*1.4 && green.y>green.x*1.4);
  assert.equal(coarse.rms,0);
  assert.ok(dry.mean[0]-dry.mean[2] > .08*255);
  assert.ok(green.mean[1]-green.mean[0] > .04*255);
  assert.ok(result.muted.mean[1]-result.muted.mean[2] > 2);
  assert.ok(light.mean[1]-dry.mean[1] > .145*.2*255);
  console.log('PASS  field detail, WebGL2 masks, wrap, contrast, row orientation and minification');
} finally {
  await browser.close();
}
