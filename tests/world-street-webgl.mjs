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
uniform bool uSeam;
uniform float uDistance;
out vec4 result;
void main() {
  float u=gl_FragCoord.x/256.;
  if(uSeam) {
    // Move by exactly one bilinear footprint across the date line.
    float side=uCoverAnchor.x>1. ? .5 : -.5;
    vec2 at=uGeoLocal+vec2((side+(u-.5)/30.)*(360./16384.),0.);
    float opacity;
    vec3 tap;
    vectorSample(at,0.,opacity,tap);
    result=vec4(surveyClasses(tap).yzw,opacity);
    return;
  }
  float row=floor(gl_FragCoord.y);
  vec3 streetTap=vec3(1.+u,1.+3.*mod(row,7.)+.25,0.);
  if(row<7.) {
    result=surveyClasses(streetTap);
    result.x/=6.;
    return;
  }
  vec2 st=(streetTap.xy+.5)/vec2(textureSize(uCoverMap,0).xy);
  vec4 features=textureLod(uCoverMap,vec3(st,0.),0.);
  vec2 geo=vec2(0.),gx=vec2(.12,0.),gy=vec2(0.,.12);
  vec3 vSfWorld=vec3(0.),cameraPosition=vec3(0.,uDistance,0.);
  float coverage=1.,range=uDistance;
  vec4 image=vec4(.15,.20,.08,1.);
${surveyStreets}
  result=image;
}`;
// Code 8 is the untouched alpha of an opaque canvas. Both a filled
// pedestrian polygon and blank ground share it, with different red.
const masks=[[1,6],[3,5],[4,1],[6,6],[1,1],[1,8],[3,8]];
const browser=await chromium.launch({headless:true,args:[
  '--disable-background-networking','--mute-audio','--disable-gpu','--use-angle=swiftshader',
]});
try {
  const page=await browser.newPage({viewport:{width:256,height:14}});
  const {pixels,device,edges,approach}=await page.evaluate(({vertex,fragment,masks})=>{
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=14;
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
    const width=768,height=22,bytes=new Uint8Array(width*height*4);
    for(let k=0;k<masks.length;k++)for(let i=0;i<2;i++)for(let j=0;j<2;j++) {
      const red=masks[k][i]===8?(k===5?235:0):209;
      bytes.set([red,0,k===3?255:0,Math.min(255,masks[k][i]*32)],4*(i+1+width*(1+3*k+j)));
    }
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
    const distance=gl.getUniformLocation(program,'uDistance');
    gl.uniform1f(distance,60);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const bytesOut=new Uint8Array(256*14*4);
    gl.readPixels(0,0,256,14,gl.RGBA,gl.UNSIGNED_BYTE,bytesOut);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL sampling failed');
    const approach=[];
    for(const metres of [90,210,325,450,560,1000]) {
      gl.uniform1f(distance,metres);
      gl.drawArrays(gl.TRIANGLES,0,3);
      const row=new Uint8Array(256*7*4);
      gl.readPixels(0,7,256,7,gl.RGBA,gl.UNSIGNED_BYTE,row);
      approach.push(Array.from(row));
    }
    // A motorway in the last z14 column touches a raised deck in the
    // first. Each has the other one's border texel in its own gutter.
    const edges=[];
    const uniform=name=>gl.getUniformLocation(program,name);
    gl.uniform1i(uniform('uSeam'),1);
    gl.uniform2f(uniform('uGeoBasis'),1,0);
    gl.activeTexture(gl.TEXTURE0);
    gl.viewport(0,0,256,1);
    for(const side of [3,5])for(let shift=0;shift<side;shift++) {
      gl.uniform1i(uniform('uCoverSide'),side);
      const cells=new Float32Array(25*4).fill(-1);
      const layers=new Uint8Array(side*side*32*32*4);
      const offset=side*(8192%side);
      const left=offset+(16383+shift)%side,right=offset+(16384+shift)%side;
      cells.set([16383,8192,1,0],left*4);
      cells.set([0,8192,1,0],right*4);
      for(let i=0;i<32*32;i++) {
        layers[4*(left*1024+i)+3]=32*(i%32===31?6:1);
        layers[4*(right*1024+i)+3]=32*(i%32===0?1:6);
      }
      gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.SRGB8_ALPHA8,32,32,side*side,0,gl.RGBA,gl.UNSIGNED_BYTE,layers);
      for(const crossed of [false,true])for(const stale of [false,true]) {
        cells[4*right]=stale?3:0;
        gl.uniform4fv(uniform('uCoverSlots[0]'),cells);
        gl.uniform4f(uniform('uCoverAnchor'),crossed?0:16383,8192,.5,.5);
        gl.uniform2f(uniform('uGeoLocal'),crossed?.01:.99,.5);
        gl.uniform1f(uniform('uSlotShift'),(shift+(crossed?16384:0))%side);
        gl.drawArrays(gl.TRIANGLES,0,3);
        const row=new Uint8Array(256*4);
        gl.readPixels(0,0,256,1,gl.RGBA,gl.UNSIGNED_BYTE,row);
        if(gl.getError()!==gl.NO_ERROR)throw Error('Street seam sampling failed');
        edges.push({side,shift,crossed,stale,row:Array.from(row)});
      }
    }
    return {pixels:Array.from(bytesOut),device,edges,approach};
  },{vertex,fragment,masks});
  const at=(row,x,channel)=>pixels[(row*256+x)*4+channel];
  for(let x=0;x<256;x++) {
    const u=(x+.5)/256;
    assert.equal(at(0,x,2),0,'a bridge and motorway have no intermediate sidewalk');
    assert.ok(Math.abs(at(0,x,1)-255*u)<=1);
    assert.ok(Math.abs(at(1,x,2)-255*u)<=1);
    assert.ok(Math.abs(at(2,x,3)-255*u)<=1);
    assert.equal(at(3,x,1),255);
    assert.ok(Math.abs(at(5,x,2)-255*u)<=1,'walkway fill keeps its coverage');
    assert.equal(at(6,x,2),0,'empty background does not add pavement');
    assert.equal(at(10,x,3),0,'water under an elevated deck');
    assert.ok(at(11,x,0)>=10&&at(11,x,0)<=18,'ordinary asphalt');
    assert.ok(at(7,x,0)<21,'no spurious paving along a highway transition');
  }
  for(let x=1;x<256;x++)assert.ok(Math.abs(at(12,x,0)-at(12,x-1,0))<3,'continuous paved transition');
  console.log('PASS 3584 WebGL samples, no false sidewalk, intact paint and water',device);
  const history=(row,x,channel=0)=>approach.map(a=>a[4*((row-7)*256+x)+channel]);
  const minor=history(9,0),highway=history(11,0);
  assert.equal(minor[0],at(9,0,0),'preserve the original ground view');
  assert.equal(highway[0],at(11,0,0));
  assert.ok(minor.at(-1)-minor[0]>highway.at(-1)-highway[0]);
  assert.ok(minor.at(-1)>24&&minor.at(-1)<36,'weathered but distinct from the aerial');
  assert.ok(highway.at(-1)>highway[0]&&highway.at(-1)<23);
  for (const profile of [minor,highway]) {
    assert.deepEqual(profile,profile.slice().sort((a,b)=>a-b),'continuous approach to the street');
    assert.equal(profile[4],profile[5],'settled at 560 m');
  }
  for(let x=0;x<256;x++) {
    assert.ok(history(10,x,3).every(v=>v===0),'preserve the water under the bridge');
    assert.ok(history(10,x).every(v=>v===at(10,x,0)),'leave the bridge surface intact');
  }
  assert.ok(history(8,255).every(v=>v===at(8,255,0)),'footpath keeps its own finish');
  console.log('PASS graded street exposure across six distances without changing deck or path colours');
  assert.equal(edges.length,32);
  for(const {row,stale,side,shift,crossed} of edges)for(let i=0;i<256;i++) {
    const info=side+'x'+side+' slot '+shift+' after wrap '+crossed+' pixel '+i;
    const u=(i+.5)/256,j=i*4;
    if(stale)assert.ok(row[j+3]<=2,'unrelated tile visible at '+info);
    else {
      assert.ok(Math.abs(row[j]-255*u)<=1,'bridge sample at '+info);
      assert.equal(row[j+1],0,'phantom sidewalk at '+info);
      assert.ok(Math.abs(row[j+2]-255*(1-u))<=1,'paint sample at '+info);
      assert.ok(row[j+3]>=251,'opacity at '+info);
    }
  }
  console.log('PASS 8192 date line gutter samples in 3×3 and 5×5 windows, before and after reprojection and with a stale neighbour');
} finally { await browser.close(); }
