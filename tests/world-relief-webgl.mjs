// node tests/world-relief-webgl.mjs. Compare the real displacement shader
// against the flight sampler. No game, server, data downloads or sound.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { DataUtils } from 'three';
import { newSilentPage } from '../tools/qa/silent-page.mjs';
import { reliefSampler } from '../src/maps/world/game-terrain.js';
import { geoGLSL } from '../src/maps/world/precision.js';
import { elevationInputs, displaceGround } from '../src/maps/world/relief.js';

const slots=[8,6,2,0],heights=[100,200,300,500].map(h=>DataUtils.toHalfFloat(h));
const fine=[],regional=[];
for(const [i,k] of slots.entries()) {
  // A variable slope exposes reversed, transposed and stale edge reads.
  // At the higher nodes a rounded R16F filter result can err by 25 cm.
  const origin=180+(i%2)*90+Math.floor(i/2)*180;
  regional[k]=Uint16Array.from({length:91*91},
    (_,p)=>DataUtils.toHalfFloat(origin+p%91+2*Math.floor(p/91)));
}
for(const [i,k] of slots.entries())fine[k]=new Uint16Array(1200*1200).fill(heights[i]);
const coords=[];
for(const x of [-190,-5,-4,-1.2,-.75,-.5,-.25,0,.5,1.5,5,480])
  for(const y of [-190,-5,-4,-1.2,-.75,-.5,-.25,0,.5,1.5,5,480])coords.push([x/1200,y/1200]);
const runs=[];
const reserve=Uint16Array.from({length:451*451},(_,n)=>DataUtils.toHalfFloat(35+n%451+Math.floor(n/451)));
// Exercise the same grid, all four orientations of a mixed boundary,
// diagonal corners and a delayed global overview.
for(const mask of [0,5,10,3,12,6,9,15])for(const globalFade of [1,0])
for(const ages of [[1,1,1,1],[1,.4,1,.7],[.6,.13,.51,.83],[1,1,1,-1],[1,-1,-1,1],[-1,-1,-1,1]]) {
  const tiles=[],kinds=new Array(9).fill(0);
  for(const [i,k] of slots.entries()){
    kinds[k]=Number(!!(mask&(1<<i)));
    tiles[k]=kinds[k]?regional[k]:fine[k];
  }
  const cells=Array.from({length:9},()=>({x:-1,y:-1,z:0}));
  for(const [i,k] of slots.entries()) {
    if(ages[i]<0)continue;
    cells[k]={x:i%2?0:359,y:i<2?89:90,z:ages[i]};
  }
  const uniforms={
    uRelief:{value:cells},uRegional:{value:kinds},uGlobalFade:{value:globalFade},
    uGlobalHeight:{value:{image:{data:new Uint8Array([17]),width:1,height:1}}},
    uPeakArea:{value:{w:0}},uHeadroom:{value:8000},
  };
  // Exercise both sides of the date line. A stale 5° sheet on the
  // opposite side must not influence either probe.
  for(const [x,y,z] of [[0,0,0],[355,85,1],[0,90,1],[355,90,.64]]) {
    uniforms.uRegionalGrid={value:{image:{data:reserve}}};
    uniforms.uRegionalBase={value:{x,y,z}};
    const sample=reliefSampler(uniforms,{tiles});
    const expected=coords.map(([x,y])=>sample({lon:180+x,lat:-y}));
    runs.push({ages,expected,globalFade,kinds,base:[x,y,z],cells:cells.flatMap(({x,y,z})=>[x,y,z])});
  }
}
// Supply known angular offsets in place of the map projection.
const vertex=[
  '#version 300 es','precision highp float;','precision highp int;',
  geoGLSL.slice(0,geoGLSL.indexOf('vec2 relativeUV(')),
  'in vec2 coord; out float height; vec2 relativeUV(vec2 p){return coord;}',
  elevationInputs,
  'void main(){vec3 p=vec3(0.);vec2 scale=vec2(1.);vec3 vTerrainNormal;float vOcclusion;',
  displaceGround,
  'height=p.y;gl_Position=vec4(0.,0.,0.,1.);}',
].join('\n');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-background-networking','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  const p=await newSilentPage(browser,{serviceWorkers:'block',viewport:{width:1,height:1}});
  const samples=await p.evaluate(({vertex,coords,runs,slots,heights,regional,reserve})=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const gl=canvas.getContext('webgl2'),program=gl.createProgram();
    function compile(kind,code) {
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    compile(gl.VERTEX_SHADER,vertex);
    compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;\nout vec4 color;void main(){color=vec4(1.);}');
    gl.transformFeedbackVaryings(program,['height'],gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniform=name=>gl.getUniformLocation(program,name);
    gl.uniform2f(uniform('uGeoWhole'),360,90);
    gl.uniform1f(uniform('uHeadroom'),8000);
    gl.uniform1i(uniform('uHeights'),1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    function texture(unit,type) {
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(type,gl.createTexture());
      gl.texParameteri(type,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(type,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(type,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(type,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    texture(0,gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([17]));
    gl.uniform1i(uniform('uRegionalGrid'),2);
    texture(2,gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R16F,451,451,0,gl.RED,gl.HALF_FLOAT,new Uint16Array(reserve));
    texture(1,gl.TEXTURE_2D_ARRAY);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.R16F,1200,1200,9);
    const data=new Uint16Array(1200*1200);
    for(const [i,k] of slots.entries()) {
      data.fill(heights[i]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,k,1200,1200,1,gl.RED,gl.HALF_FLOAT,data);
    }
    const attr=gl.getAttribLocation(program,'coord');
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords.flat()),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
    const dst=gl.TRANSFORM_FEEDBACK_BUFFER,buffer=gl.createBuffer();
    gl.bindBuffer(dst,buffer);
    const values=new Float32Array(coords.length);
    gl.bufferData(dst,values.byteLength,gl.STREAM_READ);
    gl.bindBufferBase(dst,0,buffer);gl.enable(gl.RASTERIZER_DISCARD);
    const active=new Array(9).fill(0);
    return runs.map(run=>{
      for(const [i,k] of slots.entries()){
        if(active[k]===run.kinds[k])continue;
        active[k]=run.kinds[k];
        // Real regional uploads occupy just the first 91² samples of a
        // recycled 1200² slot. The rest deliberately retains old texels.
        const n=active[k]?91:1200;
        const bytes=active[k]?new Uint16Array(regional[k]):data.fill(heights[i]);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,k,n,n,1,gl.RED,gl.HALF_FLOAT,bytes);
      }
      gl.uniform1f(uniform('uGlobalFade'),run.globalFade);
      gl.uniform3fv(uniform('uRegionalBase'),run.base);
      gl.uniform1fv(uniform('uRegional[0]'),run.kinds);
      gl.uniform3fv(uniform('uRelief[0]'),run.cells);
      gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,coords.length);gl.endTransformFeedback();
      gl.getBufferSubData(dst,0,values);
      const e=gl.getError();if(e)throw Error('GL '+e);
      return Array.from(values);
    });
  },{vertex,coords,runs,slots,heights,reserve:Array.from(reserve),regional:regional.map(a=>Array.from(a))});
  let worst=0;
  for(const [i,run] of runs.entries())for(const [k,target] of run.expected.entries()){
    const error=Math.abs(samples[i][k]-target);
    worst=Math.max(worst,error);
    assert.ok(error<.08,JSON.stringify({kinds:run.kinds,globalFade:run.globalFade,ages:run.ages,coord:coords[k],actual:samples[i][k],target,error}));
  }
  console.log('PASS',coords.length*runs.length,'GPU/flight DEM joins, max error (m)',worst);
} finally { await browser.close(); }
