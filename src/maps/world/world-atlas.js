// Optional static fallback. The host opts in with globalThis.irtifaAtlas = createAtlas().
const side = 512;
const marbleImages = new WeakSet();
export const isBlueMarble = image => marbleImages.has(image);

// The chart and the 3D terrain can ask for the same water mask independently
// of the colour page. Cancel a range only after its final consumer leaves.
function pageCache(decode) {
  const pages = new Map();
  function discard(key) {
    const page = pages.get(key);
    pages.delete(key);
    page.controller.abort();
    page.image?.close();
  }
  return async (key,signal) => {
    if(signal?.aborted)return null;
    let page = pages.get(key);
    if (page) pages.delete(key);
    else {
      // A 3x3 neighbourhood touches at most four pages, even at the date line.
      if (pages.size === 4) discard(pages.keys().next().value);
      page = { controller:new AbortController(), readers:0 };
      page.ready = decode(key,page.controller.signal).then(bitmap=>{
        if(page.controller.signal.aborted)bitmap?.close();
        else page.image=bitmap;
      }).catch(()=>null);
    }
    pages.set(key, page);
    if (!page.image) {
      page.readers++;
      const release = () => {
        if (--page.readers === 0 && !page.image && pages.get(key) === page) discard(key);
      };
      signal?.addEventListener('abort', release, { once:true });
      await page.ready;
      if (signal?.aborted) return null;
      signal?.removeEventListener('abort', release);
      release();
    }
    return page.controller.signal.aborted ? null : page.image;
  };
}

export function atlasCrop(tile, span=5) {
  const n=tile?.n, cols=360*n;
  if(![1,4,20,50].includes(n) || (tile.wholePage && n!==1) || !Number.isSafeInteger(tile.x) ||
    !Number.isInteger(tile.y) || tile.y<0 || tile.y>=180*n)return null;
  const x=((tile.x%cols)+cols)%cols, y=tile.y, group=span*n;
  return {key:Math.floor(x/group)+'-'+Math.floor(y/group),
    x:tile.wholePage?0:(x%group)/n, y:tile.wholePage?0:(y%group)/n, width:tile.wholePage?span:1/n};
}

// North at row zero. Include the one-sample gutter in the filter, clipping
// it off the canvas on all four sides, including fractional high zoom crops.
function drawPage(ctx, image, region, span) {
  if(image.width===1)return ctx.drawImage(image,0,0,side,side);
  const ppd=(image.width-2)/span, crop=region.width*ppd, pad=side/crop;
  ctx.drawImage(image, region.x*ppd,region.y*ppd,crop+2,crop+2,
    -pad,-pad,side+2*pad,side+2*pad);
}

export function createAtlas(root = document.baseURI, packed = null, coast=null) {
  const span = packed ? 5 : 15;
  const fallback = packed ? createAtlas(root) : null;
  const base = new URL('./atlas/', root);
  const colour=pageCache(async (key,signal)=>{
    const res = packed
      ? new Response(await packed(key,signal),{headers:{'Content-Type':'image/webp'}})
      : await fetch(new URL(key+'.webp',base), { signal, mode:'same-origin', credentials:'omit' });
    if (!res.ok || res.status === 204 || signal.aborted) return;
    const image = await createImageBitmap(await res.blob(), { colorSpaceConversion:'none' });
    const ppd = (image.width-2)/span;
    if (image.height===image.width && Number.isInteger(ppd) && (packed ? ppd===240 : ppd>=30 && ppd<=120))return image;
    image.close();
  });
  const water=packed && coast && pageCache(async (key,signal)=>{
    const mask=await coast(key,signal);
    if(!mask||signal.aborted)return;
    const image=await createImageBitmap(new Blob([mask],{type:'image/png'}),{colorSpaceConversion:'none'});
    if(image.width===image.height && (image.width===1 || image.width===1202))return image;
    image.close();
  });
  let staged,wide,maskCtx;
  async function atlas(tile,signal) {
    if(tile?.n!==1 || (tile.wholePage&&!packed) || signal?.aborted || !globalThis.OffscreenCanvas)return null;
    const region=atlasCrop(tile,span);
    if(!region)return null;
    const [image,mask]=await Promise.all([colour(region.key,signal),water?.(region.key,signal)]);
    if(signal?.aborted)return null;
    if(!image?.width)return fallback?.(tile,signal)??null;
    // Frequent 1° crops need a CPU-backed canvas to avoid a synchronous
    // readback in texSubImage3D when the aircraft crosses a degree. Keep
    // the native downsampling filter for whole 5° pages along the coast.
    const ctx=tile.wholePage
      ? (wide ??= new OffscreenCanvas(side,side).getContext('2d',{alpha:false}))
      : (staged ??= new OffscreenCanvas(side,side).getContext('2d',{alpha:false,willReadFrequently:true}));
    if (!ctx) return null;
    drawPage(ctx,image,region,span);
    if(mask?.width)drawPage(ctx,mask,region,span);
    const result = ctx.canvas.transferToImageBitmap();
    if (packed) marbleImages.add(result);
    return result;
  }
  // Keep the real coastline as alpha until the regional chart is graded.
  // Drawing the native page directly also avoids reducing its 1200 pixels
  // to a 512 px terrain tile before magnifying the chart for a panned city.
  if(water)atlas.drawChartPage=async (target,tile,box,signal)=>{
    const region=tile?.wholePage && atlasCrop(tile);
    if(!region || signal?.aborted)return false;
    const key=region.key;
    const [image,mask]=await Promise.all([colour(key,signal),water(key,signal)]);
    if(!image?.width || signal?.aborted)return false;
    // water-pages.py omits all-land pages. A mask listed in the index
    // but lost in transit must still fall back to the ordinary atlas.
    if(!mask?.width){
      const has=globalThis.irtifaHasAsset;
      if(!has?.('water42/0-0') || has('water42/'+key))return false;
    }
    const paint=bmp=>bmp.width===1 ? target.drawImage(bmp,...box) :
      target.drawImage(bmp,1,1,bmp.width-2,bmp.height-2,...box);
    paint(image);
    if(mask?.width){
      target.save();
      try { target.globalCompositeOperation='destination-out';paint(mask); }
      finally { target.restore(); }
    }
    return true;
  };
  // An independently owned 512² crop. Alpha 255 means water. The caller
  // closes this bitmap and can never close the shared decoded atlas page.
  atlas.waterMask=async (tile,signal)=>{
    if(!water||signal?.aborted||!globalThis.OffscreenCanvas)return null;
    const region=atlasCrop(tile);
    if(!region)return null;
    const mask=await water(region.key,signal);
    if(!mask?.width || signal?.aborted)return null;
    // In main memory: whoever asks for it reads its pixels.
    maskCtx??=new OffscreenCanvas(side,side).getContext('2d',{willReadFrequently:true});
    if(!maskCtx)return null;
    drawPage(maskCtx,mask,region,span);
    return maskCtx.canvas.transferToImageBitmap();
  };
  return atlas;
}
