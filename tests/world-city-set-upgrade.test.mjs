import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The full atlas arrives while the first country's set is being written into
// the small one: no wall goes back to the stand-in it had before.
globalThis.fetch=async()=>new Response(new Uint8Array(8));
globalThis.createImageBitmap=async(i,x,y,w,h)=>({width:w??512,height:h??256,close(){}});
const gl=new Proxy({},{get:(_,k)=>/^[A-Z]/.test(String(k))?1:()=>null});
const renderer={isWebGLRenderer:true,capabilities:{maxTextureSize:4096},getContext:()=>gl,initTexture(){},resetState(){},properties:{get:()=>({})},state:{activeTexture(){},bindTexture(){},pixelStorei(){}}};
let full,onCell;
const job=()=>({async add(){},close(){},done:Promise.resolve(),free(){},copyTo(t,l,p){const f=p?.first??0;for(let i=f;i<f+(p?.count??8);i++)t.cells[i]='set';onCell?.(t);}});
const atlas=()=>{const part=()=>({color:{setRGB(){}},defines:{},onBeforeCompile(){},customProgramCacheKey:()=>'',dispose(){}});
 const tx=()=>({isCompressedArrayTexture:true,cells:Array(8).fill('stand-in'),dispose(){}}),a={meta:{cell:128},textures:[tx(),tx(),tx()],uniforms:{uCityNight:{value:0}},material:part(),materialFar:part(),materialFarBatch:part()};a.material.atlas=a;return a;};
globalThis.__r={encoder:{family:'bc',collect:job,start:job},async make(url){const a=atlas();if(url.includes('packs'))return a;await new Promise(r=>{full=r;});return a;}};
const swaps={'gpu-bc.js':'export const textureEncoder=async()=>globalThis.__r.encoder;','city_material.js':'export const createCityMaterial=async(r,u)=>globalThis.__r.make(u);'};
const hooks=registerHooks({resolve(n,c,next){const code=swaps[n.split('/').pop()];if(!code||!c.parentURL?.endsWith('/city-materials.js'))return next(n,c);return {url:'data:text/javascript,'+encodeURIComponent(`export * from '${next(n,c).url}';`+code),shortCircuit:true};}});
const {cityMaterials}=await import('../src/maps/world/city-materials.js');hooks.deregister();
let skip=0;const now=performance.now.bind(performance);performance.now=()=>now()+skip;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const city=cityMaterials({playable:true,slowLine:true,quality:{id:'high',deviceClass:'desktop'},renderer},false,{});
city.visit(30,-40);await city.load();          // over the sea, small atlas
city.load();skip+=7000;city.load();await wait(20);   // the full one is being fetched
let cells=0;onCell=()=>{if(++cells===12)full();};
city.visit(48.857,2.352);
let most=0;
for(let i=0;i<400&&!(most===8&&i>100);i++){
  city.visit(48.857,2.352);city.load();
  const set=city.select(true).atlas?.textures[0].cells.filter(c=>c==='set').length??0;
  assert.ok(set>=most,'from '+most+' cells of the set back to '+set);
  most=set;
  await wait(4);
}
assert.equal(most,8);
city.dispose();performance.now=now;
console.log('PASS the full facades wait for a set that is half written');
