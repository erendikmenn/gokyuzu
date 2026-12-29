import {readSurveys} from './survey-index.js';
import {readPlanet} from './planet-index.js';

// Retry a transient transport failure once. Neighbouring pages can share
// the same file, so keep the original range and stagger the retry by offset.
const transient=new Set([408,500,502,503,504]);
function retryDelay(signal,lo){
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      signal?.removeEventListener('abort',cancel);
      resolve();
    },160+lo%97);
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal?.addEventListener('abort',cancel,{once:true});
  });
}

// The directory is needed before there is a reader or a menu retry action.
// A fetch can fail at the response headers or halfway through the body.
export async function readWorldIndex(url){
  for(let attempt=0;;attempt++){
    if(attempt)await retryDelay(null,0);
    try{
      const response=await fetch(url,{credentials:'omit'});
      if(response.ok)return {index:await response.json(),streaming:response.headers.get('X-Irtifa-Stream')==='v1'};
      response.body?.cancel().catch(()=>{});
      if(attempt || !transient.has(response.status) || response.headers.has('Retry-After'))
        throw Error('World index unavailable');
    }catch(error){
      if(attempt || !(error instanceof TypeError))throw error;
    }
  }
}

// Bounded, immutable byte ranges keep the first flight independent of atlas size.
export function stageReader(index, base, request=fetch){
  let surveys,loading,planet,pending;
  const has=id=>Object.hasOwn(index,id)||!!surveys?.has(id)||!!planet?.has(id);
  async function range(row,signal,allowRetry=true){
    const [hash,lo,count]=row;
    if(!/^[0-9a-f]{24}$/.test(hash)||!Number.isSafeInteger(lo)||lo<0||
       !Number.isSafeInteger(count)||count<=0||lo+count>24*1024**2)throw Error('Invalid world index');
    const hi=lo+count-1;
    const url=new URL('map/'+hash+'.bin',base);
    const options={signal,credentials:'omit',headers:{Range:'bytes='+lo+'-'+hi}};
    for(let attempt=0;attempt<2;attempt++){
      const canRetry=allowRetry && attempt===0;
      if(attempt)await retryDelay(signal,lo);
      signal?.throwIfAborted();
      let r;
      try {
        r=await request(url,options);
      }catch(error){
        if(!canRetry || !(error instanceof TypeError) || signal?.aborted)throw error;
        continue;
      }
      if(r.status!==206 && r.status!==200){
        r.body?.cancel().catch(()=>{});
        if(canRetry && transient.has(r.status) && !r.headers.has('Retry-After'))continue;
        throw Error('Map '+r.status);
      }
      const range=r.headers.get('Content-Range');
      if(r.status===206&&!range?.startsWith('bytes '+lo+'-'+hi+'/'))throw Error('Invalid world range');
      if(Number(r.headers.get('Content-Length'))>24*1024**2)throw Error('Oversize world part');
      let block;
      try {block=await r.arrayBuffer();}
      catch(error){
        if(!canRetry || !(error instanceof TypeError) || signal?.aborted)throw error;
        continue;
      }
      signal?.throwIfAborted();
      const result=r.status===206?block:block.slice(lo,lo+count);
      if(result.byteLength!==count)throw Error('Incomplete map part');
      return result;
    }
  }
  async function bytes(id,signal){
    // Hand-authored and augmented surveys always own their cells. A late
    // archive response must never overwrite them or change catalogue data.
    const row=Object.hasOwn(index,id) ? index[id] : surveys?.range(id);
    // Airport lookup has a separate retry action and can be superseded by typing.
    if(row)return range(row,signal,!id.startsWith('/.cache/world-airports/'));
    return planet?.bytes(id,signal)??null;
  }
  async function catalog(path){
    if(!path.startsWith('/.cache/world-airports/')||!has(path))throw Error('Unknown airport cell');
    const raw=await bytes(path);
    const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  async function openSurveys(signal){
    if(!Object.hasOwn(index,'survey52'))return 0;
    if(surveys)return surveys.count;
    loading??=bytes('survey52',signal).then(readSurveys).finally(()=>{loading=null;});
    surveys=await loading;
    return surveys.count;
  }
  async function openPlanet(signal){
    if(!Object.hasOwn(index,'planet53'))return 0;
    if(planet)return planet.count;
    pending??=bytes('planet53',signal).then(data=>readPlanet(data,range)).finally(()=>{pending=null;});
    planet=await pending;
    return planet.count;
  }
  return {bytes,has,catalog,openSurveys,openPlanet};
}
