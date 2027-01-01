import { chartTile } from './map-tiles.js';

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

// Plain pixel arithmetic, used on the chart worker or on the original
// canvas if the platform cannot transfer an image. Keep it self-contained.
export function gradeChartPixels(p,width,height,regional,gaps,top=0){
  function marine(p,i){
    const r=p[i],g=p[i+1],b=p[i+2];
    return (b>r*1.46 && b>g*1.05) || (b>r*1.26 && g>r*1.34) || r+g+b<43;
  }
  // A dark forest is still land. Apply the old photograph-only guess
  // solely to pages where no coastline mask could be read.
  if(gaps)for(const [l,t,r,b] of gaps){
    const end=Math.min(r,width);
    for(let y=Math.max(0,t-top);y<Math.min(b-top,height);y++)
      for(let x=Math.max(0,l);x<end;x++){
        const i=(y*width+x)*4;
        if(marine(p,i))p[i+3]=0;
      }
  }
  for(let i=0;i<p.length;i+=4){
    // Suppress the faint outer eighth of a filtered mask on both sides,
    // preserving a smooth, half-covered shoreline through the middle.
    const a=gaps ? Math.max(0,Math.min(1,(p[i+3]-32)/191)) : marine(p,i)?0:1;
    if(!a){
      p[i]=10; p[i+1]=24; p[i+2]=42;
    }else if(regional){
      const r=p[i],g=p[i+1],b=p[i+2], grey=.24*r+.68*g+.08*b;
      p[i]=10+a*(r*.45+grey*.34+14);
      p[i+1]=24+a*(g*.47+grey*.37+2);
      p[i+2]=42+a*(b*.49+grey*.4-13);
    }
    if(gaps)p[i+3]=255;
  }
}

// All three chart surfaces use the same mask. A jet needs the next sheet
// every half minute, and starting a worker for each delayed it: one stays
// until no chart has asked for 90 s. One transferable at a time bounds the
// number of live readbacks and lets a cancelled change of view leave the
// queue immediately.
function chartWorker(clean,grade,tone) {
  let ctx;
  self.onmessage = ({data:{bitmap,mask,gaps,regional,plain}}) => {
    try {
      const w=bitmap.width,h=bitmap.height;
      if(!ctx || ctx.canvas.width!==w || ctx.canvas.height!==h)
        ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
      ctx.globalCompositeOperation='copy';
      let coast;
      if(mask){
        ctx.drawImage(mask,0,0,w,h);
        coast=ctx.getImageData(0,0,w,h);
      }
      if(plain)tone(bitmap,ctx.canvas);
      else ctx.drawImage(bitmap,0,0);
      const samples=ctx.getImageData(0,0,w,h);
      if(coast)clean(samples.data,coast.data);
      else grade(samples.data,w,h,regional,gaps);
      // A 1,024px regional sheet is 4 MiB. Return an explicitly closable
      // snapshot to the chart instead of holding each buffer until GC.
      if(!coast && ctx.canvas.transferToImageBitmap){
        ctx.putImageData(samples,0,0);
        const image=ctx.canvas.transferToImageBitmap();
        try { self.postMessage(image,[image]); }
        finally { image.close(); }
      }else self.postMessage(samples,[samples.data.buffer]);
    } catch { self.postMessage(null); }
    finally { mask?.close();bitmap.close(); }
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
    timeout=setTimeout(stop,90000);
    return;
  }
  queued.delete(next);
  running=next;
  // After a blocked page this timer runs before the answer that is already
  // waiting: give the answer 200 ms more.
  timeout=setTimeout(()=>{timeout=setTimeout(fail,200);},2000);
  try {
    // Only the independent mask crop or the chart snapshot is ours
    // to transfer. Never detach a caller's high resolution photograph.
    const {bitmap,mask,gaps,regional,plain}=next;
    worker.postMessage({bitmap,mask,gaps,regional,plain},[mask||bitmap]);
  } catch { fail(); }
}

function ensureWorker() {
  if(unavailable || !globalThis.Worker || !globalThis.OffscreenCanvas)return null;
  if(!worker){
    let url;
    try {
      const parts=[cleanMarineAlpha,gradeChartPixels,chartTile].map(String);
      const source='('+chartWorker.toString()+')('+parts.join(',')+');';
      url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      const instance=worker=new Worker(url,{name:'chart coastline'});
      instance.onmessage=({data})=>{
        if(instance!==worker){data?.close?.();return;}
        if(!data){fail();return;}
        running.resolve(data);
        running=null;
        pump();
      };
      instance.onmessageerror=instance.onerror=e=>{if(instance===worker)fail(e);};
      globalThis.addEventListener?.('pagehide',stop);
      // The first bitmap copy could be cancelled before compose runs.
      pump();
    } catch { fail();return null; }
    finally { if(url)URL.revokeObjectURL(url); }
  }
  return worker;
}

function compose(bitmap,mask,signal,gaps,regional,plain) {
  if(!ensureWorker())return null;
  return new Promise(resolve=>{
    const task={bitmap,mask,gaps,regional,plain,resolve(data){
      signal?.removeEventListener('abort',abort);
      if(signal?.aborted)data?.close?.();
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

// A browser may expose Worker but reject its script. Grade the private
// canvas in place before publishing it, with at most 32k pixels per read.
// A missing coast is described in coordinates of the full sheet.
async function localInk(canvas,gaps,signal,tint){
  const {width,height}=canvas;
  const dy=Math.min(height,Math.max(1,Math.floor(32768/width)));
  const output=canvas.getContext('2d');
  let strip;
  if(tint){
    strip=document.createElement('canvas');
    strip.width=width;strip.height=dy;
    strip.getContext('2d',{willReadFrequently:true});
  }
  let deadline=performance.now()+3;
  for(let top=0;top<height;top+=dy){
    if(top && performance.now()>=deadline){
      if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
      else await new Promise(resolve=>setTimeout(resolve,0));
      deadline=performance.now()+3;
    }
    if(signal?.aborted)return null;
    const rows=Math.min(dy,height-top);
    const ctx=tint?tint(canvas,strip,top).getContext('2d'):output;
    const band=ctx.getImageData(0,tint?0:top,width,rows);
    gradeChartPixels(band.data,width,rows,true,gaps,top);
    output.putImageData(band,0,top);
  }
  return canvas;
}

// Select a CPU-backed atlas before drawing the pages if policy forbids
// the worker. Switching only after the first read stalls the renderer.
export function chartWorkerReady(){
  return !!(globalThis.createImageBitmap && ensureWorker());
}

// A small sheet is replaced in flight. Keep all of it off the graphics card
// (see `paper`): the worker tints it too, so that nothing is read back. The
// page pays for it with the scaling of the pages, 4 to 6 ms for a sheet,
// and without a worker with all of the work, 11 to 14 ms.
async function smallInk(source,signal){
  let rgba,copy;
  if(chartWorkerReady()){
    try{
      copy=await createImageBitmap(source);
      if(!signal?.aborted)rgba=await compose(copy,null,signal,null,false,true);
    }catch{/* the page does it */}
    finally{copy?.close();}
  }
  const c=source.getContext('2d');
  try{
    if(signal?.aborted)return null;
    if(rgba?.close)c.drawImage(rgba,0,0);
    else {
      if(!rgba){
        const {width,height}=source,toned=paper(width,height);
        chartTile(source,toned);
        rgba=toned.getContext('2d').getImageData(0,0,width,height);
        gradeChartPixels(rgba.data,width,height,false);
      }
      c.putImageData(rgba,0,0);
    }
    return source;
  }finally{rgba?.close?.();}
}

// A canvas in main memory. The first context decides for good.
export function paper(width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  canvas.getContext('2d',{willReadFrequently:true});
  return canvas;
}

// Keep the one-shot GPU tint and transferable snapshot on the worker path.
// Check constructor access before spending a full-frame copy on it.
// `regional`: the softer colours of a wide sheet. A small one keeps its own.
export async function chartInk(source,gaps,signal,tint,regional=true){
  if(!regional)return smallInk(source,signal);
  if(signal?.aborted)return null;
  let rgba,copy,canvas=source;
  if(chartWorkerReady()){
    try{
      if(tint){canvas=tint(source);tint=null;}
      copy=await createImageBitmap(canvas);
      if(!signal?.aborted)rgba=await compose(copy,null,signal,gaps,true);
    }catch{/* fall through to the original pixels */}
    finally{copy?.close();}
  }
  if(rgba?.close){
    try{
      if(signal?.aborted)return null;
      canvas.getContext('2d').drawImage(rgba,0,0);
      return canvas;
    }finally{rgba.close();}
  }
  if(signal?.aborted)return null;
  if(!rgba)return localInk(canvas,gaps,signal,tint);
  canvas.getContext('2d').putImageData(rgba,0,0);
  return canvas;
}

// The caller retains ownership of the source bitmap. Decode at most
// once per visible page and keep all readbacks out of the draw loop.
export async function chartWater(bitmap,name,signal,cpu=false) {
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
    // Match the GPU-backed source when the chart resamples this tile, or
    // the small sheet in main memory (`cpu`).
    // Only the local fallback performs pixel reads on the final canvas.
    const c=canvas.getContext('2d',result&&!cpu?undefined:{willReadFrequently:true});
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
