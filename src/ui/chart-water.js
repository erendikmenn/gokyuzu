// A 5° water page is coarser than graded flight imagery. Use it to
// reject weak, dark-blue sea returns, never to stamp over a peninsula,
// breakwater or island that is visible only on the detailed page.
export function cleanMarineAlpha(samples,coast) {
  for(let i=3;i<samples.length;i+=4) {
    if(!samples[i] || coast[i]<64)continue;
    const r=samples[i-3],g=samples[i-2],b=samples[i-1];
    const marine=b>r*1.08 && b>=g*.94 &&
      (r+g+b<165 || (b>r*1.45 && g>r*1.24 && b>g*1.02));
    if(samples[i]<215 || marine)samples[i]=0;
  }
}

// All three chart surfaces use the same mask. Keep one worker only while
// charts are busy. One transferable at a time bounds the number of live
// readbacks and lets a cancelled change of view leave the queue immediately.
function chartWorker(clean) {
  let ctx;
  self.onmessage = ({data:{bitmap,mask}}) => {
    try {
      const w=bitmap.width,h=bitmap.height;
      if(!ctx || ctx.canvas.width!==w || ctx.canvas.height!==h)
        ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
      ctx.globalCompositeOperation='copy';
      ctx.drawImage(mask,0,0,w,h);
      const coast=ctx.getImageData(0,0,w,h);
      ctx.drawImage(bitmap,0,0);
      const samples=ctx.getImageData(0,0,w,h);
      clean(samples.data,coast.data);
      self.postMessage(samples,[samples.data.buffer]);
    } catch { self.postMessage(null); }
    finally { mask.close();bitmap.close(); }
  };
}

let worker, running, timeout, unavailable=false;
const queued=new Set();

function stop() {
  clearTimeout(timeout);
  worker?.terminate();
  worker=null;
  globalThis.removeEventListener?.('pagehide',stop);
  running?.resolve(null);
  running=null;
  for(const task of queued)task.resolve(null);
  queued.clear();
}

function fail(e) {
  e?.preventDefault();
  unavailable=true;
  stop();
}

function pump() {
  if(!worker || running)return;
  clearTimeout(timeout);
  const next=queued.values().next().value;
  if(!next) {
    timeout=setTimeout(stop,6000);
    return;
  }
  queued.delete(next);
  running=next;
  timeout=setTimeout(fail,2000);
  try {
    // The original bitmap belongs to the caller. Transfer only the atlas
    // crop, which was created for this request and can be recreated on error.
    worker.postMessage({bitmap:next.bitmap,mask:next.mask},[next.mask]);
  } catch { fail(); }
}

function compose(bitmap,mask,signal) {
  if(unavailable || !globalThis.Worker || !globalThis.OffscreenCanvas)return null;
  if(!worker){
    let url;
    try {
      const source='('+chartWorker.toString()+')('+cleanMarineAlpha.toString()+');';
      url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      const instance=worker=new Worker(url,{name:'chart coastline'});
      instance.onmessage=({data})=>{
        if(instance!==worker)return;
        if(!data){fail();return;}
        running.resolve(data);
        running=null;
        pump();
      };
      instance.onmessageerror=instance.onerror=e=>{if(instance===worker)fail(e);};
      globalThis.addEventListener?.('pagehide',stop);
    } catch { fail();return null; }
    finally { if(url)URL.revokeObjectURL(url); }
  }
  return new Promise(resolve=>{
    const task={bitmap,mask,resolve(data){
      signal?.removeEventListener('abort',abort);
      resolve(data);
    }};
    function abort(){
      queued.delete(task);
      task.resolve(null);
    }
    signal?.addEventListener('abort',abort,{once:true});
    queued.add(task);
    pump();
  });
}

// The caller retains ownership of the source bitmap. Decode at most
// once per visible page and keep all readbacks out of the draw loop.
export async function chartWater(bitmap,name,signal) {
  const match=/^(?:s2|v1)\/(1|4|20|50)\/(\d+)\/(\d+)\.webp$/.exec(name);
  if(!match||signal?.aborted)return bitmap;
  let mask;
  try {
    const tile={n:+match[1],x:+match[2],y:+match[3]};
    mask=await globalThis.irtifaAtlas?.waterMask?.(tile,signal);
    if(!mask||signal?.aborted)return bitmap;
    const job=compose(bitmap,mask,signal);
    const result=job && await job;
    if(signal?.aborted)return bitmap;
    const canvas=document.createElement('canvas');
    const w=canvas.width=bitmap.width,h=canvas.height=bitmap.height;
    // Match the GPU-backed source when the chart resamples this tile.
    // Only the local fallback performs pixel reads on the final canvas.
    const c=canvas.getContext('2d',result?undefined:{willReadFrequently:true});
    if(result){c.putImageData(result,0,0);return canvas;}
    if(mask.width===0){
      mask=await globalThis.irtifaAtlas?.waterMask?.(tile,signal);
      if(!mask||signal?.aborted)return bitmap;
    }
    c.drawImage(mask,0,0,w,h);
    const coast=c.getImageData(0,0,w,h);
    c.globalCompositeOperation='copy';
    c.drawImage(bitmap,0,0);
    const samples=c.getImageData(0,0,w,h);
    cleanMarineAlpha(samples.data,coast.data);
    c.putImageData(samples,0,0);
    return canvas;
  } catch { return bitmap; }
  finally { mask?.close(); }
}
