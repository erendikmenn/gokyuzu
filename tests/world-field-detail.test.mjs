// TMPDIR="$PWD/.cache" node tests/world-field-detail.test.mjs [--ova]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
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
  if (process.argv.includes('--ova')) await compareOva(browser);
} finally {
  await browser.close();
}

// Optional offline check against the old, self-contained demo. Stream the
// large file unchanged. Only this page's WebGL compiler sees the new code.
async function compareOva(browser) {
  const file = '.cache/input.html';
  const path = '/' + file + '?probe=1&telemetry=0&route=step';
  const { size } = await stat(file);
  const server = createServer((request,response) => {
    if (request.url!==path || request.method!=='GET') return response.writeHead(404).end();
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':size});
    createReadStream(file).on('error',e=>response.destroy(e)).pipe(response);
  });
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url = 'http://127.0.0.1:'+server.address().port+path;
    const page = await newSilentPage(browser,{ serviceWorkers:'block', viewport:{width:1280,height:720} });
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
    await page.route('**/*',r=>r.request().url()===url ? r.continue() : r.abort());
    await page.addInitScript(shader => {
      // Keep the demo's adaptive resolution identical across stills by
      // advancing the visual test clock at a fixed rate.
      const schedule = window.requestAnimationFrame.bind(window);
      let last, time = performance.now();
      window.requestAnimationFrame = callback => schedule(now => {
        if (last!==now) { time+=1000/30; last=now; }
        callback(time);
      });
      const proto = WebGL2RenderingContext.prototype;
      const { shaderSource, useProgram } = proto;
      const locations = new WeakMap();
      const end = 'rgb=mix(rgb,sea,ocean)*shade;';
      window.fieldTest = { enabled:0, frames:0 };
      proto.shaderSource = function(stage,source) {
        if (source.includes(end)) {
          source = source.replace('uniform float uRockFade;', '$&\nuniform float uTestField;\n'+shader)
            .replace(end, '$&\nif(uTestField>.5) rgb=fieldDetail(rgb,uv,dist,normal,(1.-near)*(1.-mapped.a)*(1.-ocean));');
        }
        shaderSource.call(this,stage,source);
      };
      proto.useProgram = function(program) {
        useProgram.call(this,program);
        if (!program) return;
        if (!locations.has(program)) locations.set(program,this.getUniformLocation(program,'uTestField'));
        const loc = locations.get(program);
        if (loc) {
          this.uniform1f(loc,window.fieldTest.enabled);
          window.fieldTest.frames++;
        }
      };
    },fieldShader);
    await page.goto(url,{ waitUntil:'domcontentloaded', timeout:60000 });
    await page.waitForSelector('main:not([hidden])');
    await page.addStyleTag({content:'section{position:fixed!important;inset:0;z-index:999;border:0;border-radius:0}'});
    await page.evaluate(()=>{
      const progress = document.querySelector('#progress');
      progress.value = 5000;
      progress.dispatchEvent(new Event('input'));
      document.querySelector('#surface[aria-pressed="false"]:enabled')?.click();
    });
    await page.waitForFunction(()=>{
      const s = JSON.parse(document.querySelector('canvas[data-stats]')?.dataset.stats || '{}');
      return s.loaded===20 && !s.pending && s.cover && !s.coverRequests && s.deckReady && s.dem && window.fieldTest.frames>5;
    });
    const ready = await page.evaluate(()=>{
      document.querySelector('#clouds[aria-pressed="true"]')?.click();
      return window.fieldTest.frames;
    });
    // Allow tile and material fades to finish at the fixed clock rate.
    await page.waitForFunction(n=>window.fieldTest.frames>n+35,ready);
    const scale = () => page.evaluate(()=>JSON.parse(document.querySelector('canvas[data-stats]').dataset.stats).scale);
    assert.equal(await page.locator('#route').inputValue(),'step');
    assert.equal(await page.locator('#progress').inputValue(),'5000');
    assert.equal(await page.locator('#alt').textContent(),'1.900');
    const contrast = [];
    for (const [enabled,name] of ['before','after'].entries()) {
      const frame = await page.evaluate(value=>{
        window.fieldTest.enabled=value;
        return window.fieldTest.frames;
      },enabled);
      await page.waitForFunction(n=>window.fieldTest.frames>n+2,frame);
      assert.equal(await scale(),1);
      const shot = await page.screenshot({path:'.cache/field-'+name+'.png'});
      assert.equal(await scale(),1);
      // Mean absolute luminance difference between horizontal neighbours
      // on the foreground fields left of the tail, outside the HUD.
      contrast.push(await page.evaluate(async png => {
        const image = new Image();
        image.src = 'data:image/png;base64,'+png;
        await image.decode();
        const width = 250, height = 110;
        const ctx = new OffscreenCanvas(width,height).getContext('2d');
        ctx.drawImage(image,-230,-590);
        const { data } = ctx.getImageData(0,0,width,height);
        const luma = i => .23*data[i]+.68*data[i+1]+.09*data[i+2];
        let sum = 0;
        for (let i=4; i<data.length; i+=4) {
          if (i%(4*width)) sum+=Math.abs(luma(i)-luma(i-4));
        }
        return sum/((width-1)*height);
      },shot.toString('base64')));
    }
    assert.deepEqual(errors,[]);
    const [before,after] = contrast;
    assert.ok(after>before*1.05 && after<before*1.8,JSON.stringify(contrast));
    console.log('PASS  Konya 1,900 m, scale 1, foreground contrast',contrast,'.cache/field-{before,after}.png');
  } finally {
    server.close();
  }
}
