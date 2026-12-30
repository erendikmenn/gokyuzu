// The moving HUD, J chart and 3D terrain sample the same immutable WebP
// ranges. Share the network work, not the decoded pixels: their colour
// space, premultiplication and bitmap lifetime are different.
const IMAGE=/^(?:s2|v1)\/(?:1|4|20|50)\/\d+\/\d+\.webp$/;
const MAX_PAGES=40;
const BYTE_LIMIT=4*1024*1024;
const aborted=signal=>signal.reason || new DOMException('Aborted','AbortError');

export function surveyBytes(read,has) {
  const pending=new Map(),cache=new Map();
  const stats={requests:0,joined:0,hits:0,bytes:0};
  function remember(key,bytes) {
    if(!bytes?.byteLength || bytes.byteLength>BYTE_LIMIT)return;
    while(cache.size>=MAX_PAGES || stats.bytes+bytes.byteLength>BYTE_LIMIT) {
      const oldest=cache.keys().next().value;
      stats.bytes-=cache.get(oldest).byteLength;
      cache.delete(oldest);
    }
    cache.set(key,bytes);
    stats.bytes+=bytes.byteLength;
  }
  function start(key) {
    const request={controller:new AbortController(),readers:0};
    pending.set(key,request);
    stats.requests++;
    request.ready=Promise.resolve().then(()=>read(key,request.controller.signal)).then(bytes=>{
      if(!request.controller.signal.aborted)remember(key,bytes);
      return bytes;
    }).finally(()=>{if(pending.get(key)===request)pending.delete(key);});
    return request;
  }
  function surface(key,signal) {
    // Live availability can change while the aircraft is airborne. Never
    // cache a gateway miss, a catalogue lookup, a height page or a live tile.
    if(!IMAGE.test(key)||!has(key))return read(key,signal);
    if(signal?.aborted)return Promise.reject(aborted(signal));
    if(cache.has(key)){
      const bytes=cache.get(key);
      cache.delete(key);cache.set(key,bytes);
      stats.hits++;
      return Promise.resolve(bytes.slice(0));
    }
    const request=pending.get(key)||start(key);
    if(request.readers>0)stats.joined++;
    request.readers++;
    return new Promise((resolve,reject)=>{
      const cancel=()=>{
        if(--request.readers===0 && pending.get(key)===request){
          pending.delete(key);
          request.controller.abort();
        }
        reject(aborted(signal));
      };
      signal?.addEventListener('abort',cancel,{once:true});
      const finish=(callback,value)=>{
        if(signal?.aborted)return;
        signal?.removeEventListener('abort',cancel);
        request.readers--;
        callback(value);
      };
      // A browser is free to transfer/detach a buffer on decode. Keep the
      // cached bytes immutable even if one consumer transfers its result.
      request.ready.then(bytes=>{if(!signal?.aborted)finish(resolve,bytes?.slice(0)??null);},error=>finish(reject,error));
    });
  }
  Object.defineProperty(surface,'stats',{get:()=>({...stats})});
  return surface;
}
