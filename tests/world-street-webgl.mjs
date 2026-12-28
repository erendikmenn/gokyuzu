// Exercise the actual GLSL class resolver on a small isolated WebGL2
// surface. No scene, external requests, user profile or hardware GPU.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { geoGLSL } from '../src/maps/world/precision.js';
import { coverShader } from '../src/maps/world/cover.js';
import { streetSamples,surveyStreets } from '../src/maps/world/surface-samples.js';

const vertex=`#version 300 es
void main() {
  vec2 q=gl_VertexID==1 ? vec2(3.,-1.) : gl_VertexID==2 ? vec2(-1.,3.) : vec2(-1.);
  gl_Position=vec4(q,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
${geoGLSL}
${coverShader}
${streetSamples}
uniform sampler2D uDetailTex;
out vec4 result;
void main() {
  float u=gl_FragCoord.x/256.;
  float row=floor(gl_FragCoord.y);
  vec3 streetTap=vec3(1.+u,1.+3.*mod(row,5.)+.25,0.);
  if(row<5.) {
    result=surveyClasses(streetTap);
    result.x/=6.;
    return;
  }
  vec2 st=(streetTap.xy+.5)/vec2(textureSize(uCoverMap,0).xy);
  vec4 features=textureLod(uCoverMap,vec3(st,0.),0.);
  vec2 geo=vec2(0.),gx=vec2(.12,0.),gy=vec2(0.,.12);
  vec3 vSfWorld=vec3(0.),cameraPosition=vec3(0.,60.,0.);
  float coverage=1.,range=60.;
  vec4 image=vec4(.15,.20,.08,1.);
${surveyStreets}
  result=image;
}`;
const masks=[[1,6],[3,5],[4,1],[6,6],[1,1]];
const browser=await chromium.launch({headless:true,args:[
  '--disable-background-networking','--mute-audio','--disable-gpu','--use-angle=swiftshader',
]});
try {
  const page=await browser.newPage({viewport:{width:256,height:10}});
  const {pixels,device}=await page.evaluate(({vertex,fragment,masks})=>{
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=10;
    const gl=canvas.getContext('webgl2',{antialias:false,premultipliedAlpha:false});
    if(!gl)throw Error('WebGL2 missing');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const device=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
    if(device&&!/SwiftShader/i.test(device))throw Error('Expected software rendering, got '+device);
    const program=gl.createProgram();
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const width=768,height=16,bytes=new Uint8Array(width*height*4);
    for(let k=0;k<masks.length;k++)for(let i=0;i<2;i++)for(let j=0;j<2;j++)
      bytes.set([209,0,k===3?255:0,masks[k][i]*32],4*(i+1+width*(1+3*k+j)));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY,gl.createTexture());
    gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.SRGB8_ALPHA8,width,height,1,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program,'uCoverMap'),0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128,255]));
    gl.uniform1i(gl.getUniformLocation(program,'uDetailTex'),1);
    gl.uniform2f(gl.getUniformLocation(program,'uGeoBasis'),.76,.65);
    gl.disable(gl.DITHER);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const bytesOut=new Uint8Array(256*10*4);
    gl.readPixels(0,0,256,10,gl.RGBA,gl.UNSIGNED_BYTE,bytesOut);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL sampling failed');
    return {pixels:Array.from(bytesOut),device};
  },{vertex,fragment,masks});
  const at=(row,x,channel)=>pixels[(row*256+x)*4+channel];
  for(let x=0;x<256;x++) {
    const u=(x+.5)/256;
    assert.equal(at(0,x,2),0,'a bridge and motorway have no intermediate sidewalk');
    assert.ok(Math.abs(at(0,x,1)-255*u)<=1);
    assert.ok(Math.abs(at(1,x,2)-255*u)<=1);
    assert.ok(Math.abs(at(2,x,3)-255*u)<=1);
    assert.equal(at(3,x,1),255);
    assert.equal(at(8,x,3),0,'water under an elevated deck');
    assert.ok(at(9,x,0)>=10&&at(9,x,0)<=18,'ordinary asphalt');
    assert.ok(at(5,x,0)<21,'no spurious paving along a highway transition');
  }
  console.log('PASS 2560 WebGL samples, no false sidewalk, intact paint and water',device);
} finally { await browser.close(); }
