// Run from the repo root with node tests/world-earth-webgl.mjs [path/to/earth.webp].
// Offline GPU probe. Compare the actual old and new textures, including
// their mips, at the date line and on either side of both clamp edges.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const image=await readFile(process.argv[2]||'.cache/world-stage31/earth.webp');
const module=await build({stdin:{
  contents:"export * as T from 'three'; export {chartEarth} from './src/maps/world/earth-source.js'; export {earthCoverage} from './src/maps/world/earth-texture.js';",
  resolveDir:process.cwd(),
},bundle:true,minify:true,format:'esm',platform:'browser',write:false});
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true,
  args:['--mute-audio','--disable-background-networking','--disable-component-update']});
try {
  const base='http://127.0.0.1:5984';
  const page=await newSilentPage(browser,{serviceWorkers:'block'});
  const errors=[];
  let requests=0,recovery=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/*',route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin===base) {
      if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<link rel="icon" href="data:,">'});
      if(pathname==='/probe.js')return route.fulfill({contentType:'text/javascript',body:module.outputFiles[0].text});
      if(pathname==='/build.json')return route.fulfill({json:{}});
      if(pathname==='/earth.webp'){
        requests++;
        return route.fulfill({contentType:'image/webp',body:image});
      }
      if(pathname==='/recovery.webp'){
        recovery++;
        return route.fulfill({contentType:'image/webp',body:recovery===1?image.subarray(0,18):image});
      }
    }
    errors.push('unexpected request '+pathname);
    return route.abort();
  });
  await page.goto(base+'/');
  const verdict=await page.evaluate(async()=>{
    const {T,earthCoverage,chartEarth}=await import('/probe.js');
    globalThis.irtifaEarth='/earth.webp';
    const renderer=new T.WebGLRenderer({antialias:false});
    const gl=renderer.getContext();
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const device=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    const W=512,H=256;
    const quad=new T.PlaneGeometry(2,2),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
    const target=new T.WebGLRenderTarget(W,H,{depthBuffer:false});
    const material=new T.ShaderMaterial({
      uniforms:{image:{value:null},box:{value:new T.Vector4()},level:{value:0}},
      vertexShader:'varying vec2 v; void main(){v=uv; gl_Position=vec4(position,1.);}',
      fragmentShader:'varying vec2 v;uniform sampler2D image;uniform vec4 box;uniform float level;void main(){gl_FragColor=textureLod(image,box.xy+(v-.5)*box.zw,level);}',
    });
    const mesh=new T.Mesh(quad,material),scene=new T.Scene();
    mesh.frustumCulled=false;scene.add(mesh);
    function draw(texture,box,level=0) {
      material.uniforms.image.value=texture;
      material.uniforms.box.value.set(...box);
      material.uniforms.level.value=level;
      renderer.setRenderTarget(target);renderer.render(scene,camera);
      const pixels=new Uint8Array(4*W*H);
      renderer.readRenderTargetPixels(target,0,0,W,H,pixels);
      renderer.setRenderTarget(null);
      return pixels;
    }
    function difference(a,b) {
      let max=0,total=0;
      for(let i=0;i<a.length;i++) {
        const v=Math.abs(a[i]-b[i]);
        max=Math.max(max,v);total+=v;
      }
      return {max,mean:total/(.75*a.length)};
    }
    function edge(texture,pole) {
      const a=draw(texture,[.5,pole,1,.125]);
      const y=pole?H-1:0,d=pole?-1:1;
      let peak=0;
      for(let j=1;j<H/2;j++)for(let k=0;k<4*W;k++) {
        const t=Math.abs(a[y*4*W+k]-a[(y+d*j)*4*W+k]);
        peak=Math.max(peak,t);
      }
      return peak;
    }
    const whole=[.5,.5,1,1],west=[0,.5,.03125,1],east=[1,.5,.03125,1];
    const south=[.5,0,1,.125],north=[.5,1,1,.125];
    const old=await new T.TextureLoader().loadAsync('/earth.webp');
    old.colorSpace=T.SRGBColorSpace;
    old.wrapS=T.RepeatWrapping;
    const before=draw(old,whole);
    function poles(texture) {
      return {dateLine:difference(draw(texture,west),draw(texture,east)).max,
        north:edge(texture,1),south:edge(texture,0)};
    }
    const stats={},controller=new AbortController();
    const page=earthCoverage(renderer,stats,controller.signal);
    const BaseWorker=globalThis.Worker;
    let offscreenResponses=0;
    globalThis.Worker=class extends BaseWorker {
      constructor(url,opts) {
        super(url,opts);
        if(opts?.name==='route overview')this.addEventListener('message',e=>{
          if(e.data?.data?.length===4096*2048*4)offscreenResponses++;
        });
      }
    };
    const chart=chartEarth('/earth.webp');
    const preview=page.uniform.value;
    const initial=poles(preview),first=difference(before,draw(preview,whole));
    await page.load();
    const full=page.uniform.value,final=poles(full);
    const panes=[];
    for(const [name,box] of Object.entries({whole,west,east,north,south}))for(const mip of [0,2,6]) {
      const a=draw(old,box,mip),b=draw(full,box,mip);
      panes.push({name,mip,...difference(a,b)});
    }
    const chartCanvas=document.createElement('canvas');
    const width=chartCanvas.width=old.image.width,height=chartCanvas.height=old.image.height;
    const chartContext=chartCanvas.getContext('2d',{willReadFrequently:true});
    chartContext.drawImage(old.image,0,0,width,height);
    const source=chartContext.getImageData(0,0,width,height).data;
    chartCanvas.width=0;
    const offscreen=difference(source,(await chart).data);
    globalThis.Worker=BaseWorker;
    const cached=globalThis.OffscreenCanvas;
    let sliced;
    try {
      globalThis.OffscreenCanvas=undefined;
      sliced=difference(source,(await chartEarth('/earth.webp')).data);
    } finally {globalThis.OffscreenCanvas=cached;}
    const memory=renderer.info.memory.textures;
    const stop=new AbortController(),partial={};
    const upload=gl.texSubImage2D;
    let strips=0;
    gl.texSubImage2D=function(...args) {
      const result=upload.apply(this,args);
      if(args[4]===4096&&args[5]===128&&++strips===2)stop.abort();
      return result;
    };
    const staged=earthCoverage(renderer,partial,stop.signal);
    try {await staged.load();} finally {gl.texSubImage2D=upload;}
    const leaked=renderer.info.memory.textures-memory;
    const state=partial.overview;
    staged.uniform.value.dispose();
    controller.abort();full.dispose();
    globalThis.irtifaEarth='/recovery.webp';
    const interrupted=new AbortController(),broken={};
    const retry=earthCoverage(renderer,broken,interrupted.signal);
    const saved=retry.uniform.value;
    await retry.load();
    const visible=saved===retry.uniform.value&&broken.overview==='preview'&&broken.overviewRetry===true;
    await new Promise(resolve=>setTimeout(resolve,3050));
    await retry.load();
    const restored=difference(before,draw(retry.uniform.value,whole));
    interrupted.abort();retry.uniform.value.dispose();old.dispose();
    target.dispose();quad.dispose();material.dispose();
    const error=gl.getError();
    renderer.dispose();
    return {device,initial,final,first,stats,panes,offscreen,sliced,abort:{strips,leaked,state},offscreenResponses,visible,restored,error};
  });
  console.log(JSON.stringify({...verdict,requests,recovery},null,2));
  assert.equal(requests,2,'one old reference and one shared globe + chart');
  assert.equal(recovery,2,'one broken response, then one fresh response');
  assert.equal(verdict.visible,true);
  assert.ok(verdict.restored.max<=1);
  assert.equal(verdict.offscreenResponses,1);
  assert.equal(verdict.offscreen.max,0);
  assert.equal(verdict.sliced.max,0);
  assert.deepEqual(errors,[]);
  assert.equal(verdict.error,0);
  assert.equal(verdict.stats.overview,'ready');
  assert.deepEqual(verdict.abort,{strips:2,leaked:0,state:'preview'});
  for(const q of [verdict.initial,verdict.final])assert.deepEqual(q,{dateLine:0,north:0,south:0});
  for(const q of verdict.panes)assert.ok(q.max<=1,JSON.stringify(q));
} finally {await browser.close();}
