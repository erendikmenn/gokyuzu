import assert from 'node:assert/strict';
import { blockEncoder,chainLayout,compressedTexture,nextWrite } from '../src/core/gpu-bc.js';

// The real encoder on a context that only writes down what it is asked for:
// an array that comes row by row, its way into a texture, and that nothing
// stays on the card.
const names=new Map();
const number=k=>names.get(k)??names.set(k,names.size+1000).get(k);
let calls=[],lost=false,frame=0;
const alive=new Set();
globalThis.WebGL2RenderingContext=class {
  constructor() {
    return new Proxy(this,{get(target,k){
      if(typeof k!=='string')return target[k];
      if(/^[A-Z]/.test(k))return number(k);
      return (...a)=>{
        calls.push([k,...a,frame]);
        if(k==='isContextLost')return lost;
        if(k==='getError')return number('NO_ERROR');
        if(k==='getExtension')return null;
        if(k==='getParameter')return lost?null:16384;
        if(k==='getProgramParameter')return true;
        if(k==='getSyncParameter')return number('SIGNALED');
        if(/^(create|fenceSync)/.test(k)){const o={k};if(/Texture|Buffer$|fence/.test(k)&&k!=='createFramebuffer')alive.add(o);return o;}
        if(k.startsWith('delete')){if(a[0]&&!/Shader|Program/.test(k))assert.ok(alive.delete(a[0]),k+' of something that is gone');}
        return null;
      };
    }});
  }
};
Object.setPrototypeOf(WebGL2RenderingContext,{[Symbol.hasInstance]:()=>true});
const gl=new WebGL2RenderingContext(),handles=new WeakMap();
const renderer={
  getContext:()=>gl,extensions:{has:()=>true},capabilities:{maxTextureSize:16384},resetState(){},initTexture(){},
  state:{activeTexture(){},bindTexture(){}},
  info:{render:{frame:0}},
  properties:{get:t=>{if(!handles.has(t))handles.set(t,{__webglTexture:{of:t}});return handles.get(t);}}
};
const encoder=blockEncoder(renderer);
const warn=console.warn;console.warn=()=>{}; // (its self test finds no pixels here)
await encoder.ready;
console.warn=warn;
for(const kind of ['bc7s','bc7two','bc5'])encoder.has(kind);
// The game held at 30: the browser calls back twice for each drawn frame.
const timer=globalThis.setTimeout;
let turns=0,drawn=[];
globalThis.requestAnimationFrame=f=>{drawn.push(f);};
globalThis.setTimeout=(f,ms)=>ms===250?0:timer(f,0);
const beat=setInterval(()=>{if(++turns%2)frame=++renderer.info.render.frame;const now=drawn;drawn=[];for(const f of now)f();},1);
const start=()=>{calls=[];return new Set(alive);};
const writes=()=>calls.filter(c=>c[0]==='compressedTexSubImage3D').map(([,,level,x,y,layer,w,h,count,,bytes,at,f])=>({level,x,y,layer,w,h,count,bytes,at,f}));
const size={w:512,h:512,levels:10},{parts}=chainLayout(512,512,10,8);
try {
  {
    const before=start(),job=encoder.collect('bc7s',{...size,count:8});
    await job.add([{}],[0,1,2,3].map(i=>[i,512*i,0]));
    await job.add([{}],[4,5,6,7].map(i=>[i,512*(i-4),0]));
    // Every block of every picture is drawn, a bounded part of them a turn.
    const areas=new Map();
    let total=0,task=0;
    for(const [k,,,w,h] of calls)if(k==='viewport'){total+=w*h;areas.set(task,(areas.get(task)||0)+w*h);}else if(k==='flush')task++;
    assert.equal(total,parts.reduce((n,p)=>n+p.bytes/16,0));
    assert.ok(areas.size>1&&Math.max(...areas.values())<=64*1024,'a turn draws '+Math.max(...areas.values()));
    assert.equal(calls.filter(c=>c[0]==='readPixels').length,0);
    job.close();
    assert.equal(calls.filter(c=>c[0]==='readPixels').length,1,'read once');
    await job.done;

    // The whole array: each level once, whole, from its own place.
    calls=[];
    await job.copyPaced(compressedTexture('bc7s',512,512,10,8));
    const all=writes();
    assert.deepEqual(all.map(c=>c.level).sort((a,b)=>a-b),[0,1,2,3,4,5,6,7,8,9]);
    for(const c of all)assert.deepEqual([c.layer,c.count,c.bytes,c.at],[0,8,parts[c.level].bytes,parts[c.level].at]);
    const large=all.find(c=>c.level===0).f;
    assert.equal(all.filter(c=>c.f===large).length,1,'the largest level alone');
    assert.ok(frame>large,'and nothing after it in its frame');
    assert.equal(new Set(all.map(c=>c.f)).size,4,'a drawn frame for each step');

    // One picture of it into one layer.
    calls=[];
    job.copyTo(compressedTexture('bc7s',512,512,10,50),42+5,{first:5,count:1});
    const one=writes();
    assert.equal(one.length,10);
    for(const c of one)assert.deepEqual([c.layer,c.count,c.bytes,c.at],[47,1,parts[c.level].bytes/8,parts[c.level].at+5*parts[c.level].bytes/8]);
    job.free();job.free();
    assert.deepEqual([...alive].filter(o=>!before.has(o)),[],'nothing is left');
  }
  {
    // Two arrays and an exchanged cell at once still take turns.
    start();
    const pair=['bc7two','bc5'].map(k=>encoder.collect(k,{...size,count:8}));
    for(const j of pair)j.close();
    const seen=[];
    await Promise.all([...pair.map(j=>j.copyPaced(compressedTexture('bc5',512,512,10,8))),nextWrite(renderer).then(()=>seen.push(frame))]);
    const levels=writes().filter(c=>c.level===0||c.level===1||c.level===4||c.level===7);
    assert.equal(levels.length,8);
    // (levels 1 to 3 share a step, so 1, 4, 7 and 0 stand for one each)
    const at=[...levels.map(c=>c.f),...seen];
    assert.equal(new Set(at).size,at.length,'one write in a drawn frame: '+at);
    for(const j of pair)j.free();
  }
  {
    // A strip or a part of an array that waits behind a write is not in its
    // frame either.
    start();
    const job=encoder.collect('bc5',{...size,count:8}),written=nextWrite(renderer).then(()=>frame);
    await job.add([{}],[[0,0,0]]);
    assert.ok(calls.find(c=>c[0]==='drawArrays').at(-1)>await written,'behind a write');
    job.free();
  }
  {
    // The browser calls back, the game draws nothing (the open map): the
    // queue goes on.
    start();
    const {render}=renderer.info,job=encoder.collect('bc5',{...size,count:8});
    renderer.info.render={get frame(){return 7;},set frame(n){}};
    const late=timer(()=>{console.error('the queue waits for a picture that never comes');process.exit(1);},5000);
    await Promise.all([nextWrite(renderer),nextWrite(renderer),job.add([{}],[[0,0,0]])]);
    clearTimeout(late);
    renderer.info.render=render;
    job.free();
  }
  {
    // Given up halfway.
    const before=start(),job=encoder.collect('bc5',{...size,count:8});
    const adding=job.add([{}],[0,1,2,3,4,5,6,7].map(i=>[i,0,0]));
    job.free();
    await adding;
    assert.equal(calls.filter(c=>c[0]==='drawArrays').length,0,'nothing drawn into what is gone');
    assert.deepEqual([...alive].filter(o=>!before.has(o)),[]);
  }
  {
    // The picture was lost: no error, which would start the plain textures.
    lost=true;
    const job=encoder.collect('bc7s',{...size,count:50});
    await job.add([{}],[[0,0,0]]);
    job.close();await job.done;job.free();
    lost=false;
  }
} finally {clearInterval(beat);globalThis.setTimeout=timer;delete globalThis.requestAnimationFrame;}
console.log('PASS an array comes row by row, goes up level by level and leaves nothing behind');
