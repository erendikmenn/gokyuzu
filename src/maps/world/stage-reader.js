import {readSurveys} from './survey-index.js';

// Bounded, immutable byte ranges keep the first flight independent of atlas size.
export function stageReader(index, base, request=fetch){
  let surveys,loading;
  const has=id=>Object.hasOwn(index,id)||!!surveys?.has(id);
  async function bytes(id,signal){
    const row=Object.hasOwn(index,id) ? index[id] : surveys?.range(id);
    if(!row)return null;
    const [hash,lo,count]=row;
    if(!/^[0-9a-f]{24}$/.test(hash)||!Number.isSafeInteger(lo)||lo<0||
       !Number.isSafeInteger(count)||count<=0||lo+count>24*1024**2)throw Error('Invalid world index');
    const hi=lo+count-1;
    const r=await request(new URL('map/'+hash+'.bin',base),{
      signal,credentials:'omit',headers:{Range:'bytes='+lo+'-'+hi}
    });
    if(r.status!==206&&r.status!==200)throw Error('Map '+r.status);
    const range=r.headers.get('Content-Range');
    if(r.status===206&&!range?.startsWith('bytes '+lo+'-'+hi+'/'))throw Error('Invalid world range');
    if(Number(r.headers.get('Content-Length'))>24*1024**2)throw Error('Oversize world part');
    const block=await r.arrayBuffer();
    const result=r.status===206?block:block.slice(lo,lo+count);
    if(result.byteLength!==count)throw Error('Incomplete map part');
    return result;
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
  return {bytes,has,catalog,openSurveys};
}
