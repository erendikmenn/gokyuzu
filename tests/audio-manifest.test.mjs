// No audio output or network. One failed manifest should not report each
// dependent engine, gear and radio layer as an independent failure.
import assert from 'node:assert/strict';

const {createAudioSystem}=await import('../src/audio/index.js');
const originalWarn=console.warn, warnings=[];
console.warn=(...items)=>warnings.push(items.join(' '));
let deviceOpens=0;
globalThis.window={
  addEventListener(){},
  AudioContext:class { constructor(){deviceOpens++;} },
  OfflineAudioContext:class {
    decodeAudioData(data,resolve){assert.equal(data.byteLength,4);resolve({});}
  }
};
globalThis.document={hidden:false,addEventListener(){}};
Object.defineProperty(globalThis,'navigator',{configurable:true,
  value:{userActivation:{hasBeenActive:false},userAgent:'node'}});
async function load(first) {
  const files=[],requests=[];
  globalThis.fetch=async(url,init)=>{
    url=String(url);
    if(url.endsWith('/assets/audio/manifest.json')){
      requests.push(init.cache);
      return requests.length===1 ? new Response(null,{status:first}) : Response.json({});
    }
    if(/\/src\/audio\/(voices|loops)\/.*\.mp3/.test(url)) return new Response(new Uint8Array(4));      // (they come with the code)
    if(url.includes('/assets/audio/')){
      files.push(url);
      return new Response(new Uint8Array(4));
    }
    return new Response(null,{status:404});
  };
  const audio=createAudioSystem({settings:false});
  await audio.loadAircraft('f4');
  assert.ok(files.length>=4,'engine layers are loaded after a single shared manifest settles');
  assert.ok(requests.every(v=>v==='no-cache'),'always revalidate file hashes');
  return requests.length;
}
try {
  assert.equal(await load(502),2,'one retry for all waiting layers');
  assert.equal(await load(404),1,'a development tree can omit its published manifest');
  assert.equal(deviceOpens,0);
  assert.deepEqual(warnings.filter(w=>w.includes('sound ')&&w.includes('unavailable')),[]);
  console.log('PASS shared manifest 502 recovery, local fallback, no playback');
} finally { console.warn=originalWarn; }
