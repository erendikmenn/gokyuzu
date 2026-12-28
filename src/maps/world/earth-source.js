import { assetBitmap, assetData, bitmapDecodeOk } from '../../core/assets.js';
import { decodeCapped } from '../../core/bitmap.js';

// A planned flight asks for the same overview twice: south-first for the
// 3D sampler, north-first for the chart. Share the encoded file, never
// the differently oriented or independently disposable decoded images.
let current,corruptURL;
export async function earthFile(url,signal) {
  signal?.throwIfAborted();
  let page=current;
  if(!page||page.url!==url) {
    const controller=new AbortController();
    page=current={url,controller,readers:0};
    const init={signal:controller.signal,credentials:'omit'};
    if(url===corruptURL)init.cache='reload';
    page.ready=assetData(url,'blob',init).then(file=>{
      page.file=file;
      if(current===page)corruptURL=undefined;
      return file;
    },error=>{
      if(current===page)current=null;
      throw error;
    });
  }
  page.readers++;
  let released=false;
  function release() {
    if(released)return;
    released=true;
    page.readers--;
    if(!page.readers&&!page.file) {
      if(current===page)current=null;
      page.controller.abort();
    }
  }
  signal?.addEventListener('abort',release,{once:true});
  try {
    const file=await page.ready;
    signal?.throwIfAborted();
    return file;
  } finally {
    signal?.removeEventListener('abort',release);
    release();
  }
}

// An HTTP 200 can still carry a truncated picture. Only the offending
// response should evict itself, never a newer scene or a recovered file.
async function decode(file,options,maxSize) {
  try {
    return await decodeCapped(file,options,maxSize);
  } catch(error) {
    if(current?.file===file) {
      corruptURL=current.url;
      current=null;
    }
    throw error;
  }
}

export async function earthBitmap(url,signal,maxSize) {
  if(!bitmapDecodeOk())return assetBitmap(url,{maxSize,init:{signal,credentials:'omit'}});
  const file=await earthFile(url,signal);
  const {image}=await decode(file,{imageOrientation:'flipY',premultiplyAlpha:'none'},maxSize);
  return {image,flipY:false};
}

// Reading all 8.4 million pixels from a DOM canvas can stall an otherwise
// smooth flight even when the chart is closed. The worker transfers its
// actual buffer, and only the projected chart survives after painting.
const source=`onmessage=async({data:file})=>{
  let image;
  try {
    image=await createImageBitmap(file);
    const width=Math.min(image.width,4096),height=Math.round(width*image.height/image.width);
    const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0,width,height);
    const {data}=ctx.getImageData(0,0,width,height);
    postMessage({width,height,data},[data.buffer]);
  } catch {postMessage(null);}
  finally {image?.close();}
};`;
function offscreen(file) {
  return new Promise(resolve=>{
    let url,worker,timer;
    function finish(result) {
      clearTimeout(timer);worker?.terminate();
      if(url)URL.revokeObjectURL(url);
      resolve(result);
    }
    try {
      url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      worker=new Worker(url,{name:'route overview'});
      worker.onmessage=e=>finish(e.data);
      worker.onerror=e=>{e.preventDefault();finish(null);};
      timer=setTimeout(()=>finish(null),12000);
      worker.postMessage(file);
    } catch {finish(null);}
  });
}

export async function chartEarth(url) {
  let image;
  if(bitmapDecodeOk()) {
    const file=await earthFile(url);
    const result=globalThis.Worker&&globalThis.OffscreenCanvas&&await offscreen(file);
    if(result)return result;
    ({image}=await decode(file,{premultiplyAlpha:'none'},4096));
  } else {
    image=new Image();
    image.src=url;
    await image.decode();
  }
  const canvas=document.createElement('canvas');
  try {
    const width=canvas.width=Math.min(image.width,4096);
    const height=Math.round(width*image.height/image.width);
    const rows=canvas.height=Math.min(128,height);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const data=new Uint8ClampedArray(width*height*4);
    for(let y=0;y<height;y+=rows) {
      if(y)await new Promise(resolve=>setTimeout(resolve,0));
      const n=Math.min(rows,height-y);
      ctx.drawImage(image,0,-y,width,height);
      data.set(ctx.getImageData(0,0,width,n).data,y*width*4);
    }
    return {data,width,height};
  } finally {
    image.close?.();
    canvas.width=0;
  }
}
