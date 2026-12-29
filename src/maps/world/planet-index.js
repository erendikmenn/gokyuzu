import {nativeCell} from './native-areas.js';
// tools/geo/world/planet_packages.py. One directory for the planet, a
// small number of decoded neighbourhoods, never the full z14 feature index.
import {inflateLimited} from './deflate.js';

const horizon=1<<28,cap=6000000;
function invalid(){throw Error('Invalid World scenery directory');}
function key(data,pos) {
  let s='';
  for(let i=0;i<12;i++)s+=data.getUint8(pos+i).toString(16).padStart(2,'0');
  return s;
}

// Hilbert order keeps a run of adjacent cells close on disk. Only the
// low bits are used at each step, so the sign of a reflected axis is OK.
export function planetId(id,omitNative=false) {
  const match=/^osm\/(0|[1-9]\d{0,4})-(0|[1-9]\d{0,4})$/.exec(id);
  if(!match)return -1;
  let x=+match[1],y=+match[2],distance=0;
  if(x>=16384 || y>=16384 || (omitNative && nativeCell(x,y)))return -1;
  for(let n=8192;n;n>>=1){
    const right=x&n?1:0,down=y&n?1:0;
    distance+=n*n*((right*3)^down);
    if(!down){
      const east=x;
      x=right?n-1-y:y;
      y=right?n-1-east:east;
    }
  }
  return distance;
}

function locate(n,starts,ends,k) {
  let lo=0,hi=n;
  while(lo<hi){
    const m=(lo+hi)>>1;
    if(k<starts[m])hi=m;
    else if(k>=ends[m])lo=m+1;
    else return m;
  }
  return -1;
}

async function readLeaf(bytes,first,last) {
  const data=new DataView(await inflateLimited(bytes,12+1024*12+20000*20));
  if(data.byteLength<12 || data.getUint32(0)!==0x5035334c)invalid();
  const n=data.getUint32(4,true),m=data.getUint32(8,true);
  if(!n || n>20000 || !m || m>1024 || data.byteLength!==12+m*12+n*20)invalid();
  const files=Array.from({length:m},(_,i)=>key(data,12+i*12));
  const pos=12+m*12,columns=new Uint32Array(data.buffer,pos);
  if(new Uint8Array(new Uint32Array([1]).buffer)[0]!==1){
    for(let i=0;i<columns.length;i++)columns[i]=data.getUint32(pos+i*4,true);
  }
  const starts=columns.subarray(0,n),ends=columns.subarray(n,n*2);
  let end=0;
  for(let i=0;i<n;i++){
    const start=end+starts[i];
    end=start+ends[i];
    if(start>=end || end>last || columns[2*n+i]>=m || !columns[4*n+i] ||
       columns[3*n+i]+columns[4*n+i]>cap)invalid();
    starts[i]=start;ends[i]=end;
  }
  if(starts[0]!==first || end!==last)invalid();
  return k=>{
    const i=locate(n,starts,ends,k);
    return i<0?null:[files[columns[2*n+i]],columns[3*n+i],columns[4*n+i]];
  };
}

// A single unavailable page may own all 25 visible cells. Between failures
// throttle requests for that range across all its cells. No work is scheduled
// until a reader asks again, and dropping its last reader cancels the wait.
function delayUntil(deadline,signal) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      signal.removeEventListener('abort',cancel);
      resolve();
    },Math.ceil(deadline-performance.now()));
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal.addEventListener('abort',cancel,{once:true});
  });
}

// The lead row can change while three cells wait for the same directory.
// A cancelled neighbour should neither evict nor abort an active reader.
function shared(cache,loading,limit) {
  const failures=new Map();
  return async function get(id,signal,read){
    signal?.throwIfAborted();
    if(cache.has(id)){
      const value=cache.get(id);
      cache.delete(id);cache.set(id,value);
      return value;
    }
    let job=loading.get(id);
    if(!job) {
      job={ctrl:new AbortController(),count:0};
      loading.set(id,job);
      const {signal:sharedSignal}=job.ctrl;
      const prior=failures.get(id);
      const ready=prior && prior.until>performance.now()
        ? delayUntil(prior.until,sharedSignal) : Promise.resolve();
      job.result=ready.then(()=>{
        sharedSignal.throwIfAborted();
        return read(sharedSignal);
      }).then(value=>{
        if(!sharedSignal.aborted){
          failures.delete(id);
          if(cache.size>=limit)cache.delete(cache.keys().next().value);
          cache.set(id,value);
        }
        return value;
      },error=>{
        if(!sharedSignal.aborted && error?.name!=='AbortError'){
          const delay=prior?Math.min(4000,prior.delay*2):250;
          failures.delete(id);
          if(failures.size>=limit)failures.delete(failures.keys().next().value);
          failures.set(id,{delay,until:performance.now()+delay});
        }
        throw error;
      }).finally(()=>{if(loading.get(id)===job)loading.delete(id);});
    }
    return new Promise((resolve,reject)=>{
      job.count++;
      let waiting=true;
      const cancel=()=>{
        if(!waiting)return;
        waiting=false;
        if(--job.count===0 && loading.get(id)===job){
          loading.delete(id);
          job.ctrl.abort();
        }
        reject(signal.reason);
      };
      signal?.addEventListener('abort',cancel,{once:true});
      const settle=callback=>value=>{
        if(!waiting)return;
        waiting=false;
        job.count--;
        signal?.removeEventListener('abort',cancel);
        callback(value);
      };
      job.result.then(settle(resolve),settle(reject));
    });
  };
}

export async function readPlanet(bytes,fetchRange) {
  const data=new DataView(await inflateLimited(bytes,8+8192*24));
  if(data.byteLength<8 || data.getUint32(0)!==0x50353344)invalid();
  const n=data.getUint32(4,true);
  if(!n || n>8192 || data.byteLength!==8+n*24)invalid();
  const starts=new Uint32Array(n),ends=new Uint32Array(n),refs=[];
  for(let i=0;i<n;i++){
    const p=8+i*24;
    starts[i]=data.getUint32(p,true);ends[i]=data.getUint32(p+4,true);
    const size=data.getUint32(p+8,true);
    if((i && starts[i]<ends[i-1]) || starts[i]>=ends[i] || ends[i]>horizon ||
       !size || size>=512000)invalid();
    refs.push([key(data,p+12),0,size]);
  }
  const leaves=new Map();
  const resolve=shared(leaves,new Map(),6);
  // Common ocean/vegetation squares share a range. A transferred buffer
  // must never detach a cached result still used by another worker.
  const repeat=shared(new Map(),new Map(),32);
  return {
    get count(){return n;},get resident(){return leaves.size;},
    has(id){
      const k=planetId(id,true);
      if(k<0)return false;
      const i=locate(n,starts,ends,k);
      return i>=0 && (!leaves.has(i) || !!leaves.get(i)(k));
    },
    async bytes(id,signal) {
      const k=planetId(id,true);
      if(k<0)return null;
      const i=locate(n,starts,ends,k);
      if(i<0)return null;
      const find=await resolve(i,signal,async s=>readLeaf(await fetchRange(refs[i],s),starts[i],ends[i]));
      signal?.throwIfAborted();
      const row=find(k);
      if(!row)return null;
      if(row[2]>8192)return fetchRange(row,signal);
      const bytes=await repeat(row.join('/'),signal,s=>fetchRange(row,s));
      return bytes.slice(0);
    }
  };
}
