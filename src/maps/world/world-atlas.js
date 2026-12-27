// Optional static fallback. The host opts in with globalThis.irtifaAtlas = createAtlas().
const side = 512;
const marbleImages = new WeakSet();
export const isBlueMarble = image => marbleImages.has(image);

async function load(url, page, span, packed, key, coast) {
  const { signal } = page.controller;
  const res = packed
    ? new Response(await packed(key,signal),{headers:{'Content-Type':'image/webp'}})
    : await fetch(url, { signal, mode:'same-origin', credentials:'omit' });
  if (!res.ok || res.status === 204 || signal.aborted) return;
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion:'none' });
  const ppd = (image.width-2)/span;
  if (signal.aborted || image.height !== image.width || !Number.isInteger(ppd) || (packed ? ppd !== 240 : ppd < 30 || ppd > 120)) {
    image.close();
    return;
  }
  if (coast) {
    try {
      const mask=await coast(key,signal);
      if (mask && !signal.aborted) {
        const bitmap=await createImageBitmap(new Blob([mask],{type:'image/png'}),{colorSpaceConversion:'none'});
        if (!signal.aborted && bitmap.width===bitmap.height && (bitmap.width===1 || bitmap.width===image.width)) page.mask=bitmap;
        else bitmap.close();
      }
    } catch { /* water is supplementary */ }
  }
  if (signal.aborted) image.close();
  else page.image = image;
}

export function createAtlas(root = document.baseURI, packed = null, coast=null) {
  const span = packed ? 5 : 15;
  const fallback = packed ? createAtlas(root) : null;
  const base = new URL('./atlas/', root);
  const pages = new Map();
  let ctx;

  function discard(key) {
    const page = pages.get(key);
    pages.delete(key);
    page.controller.abort();
    page.image?.close();
    page.mask?.close();
  }

  return async function atlas(tile, signal) {
    if (tile?.n !== 1 || (tile.wholePage && !packed) || signal?.aborted || !globalThis.OffscreenCanvas || !Number.isInteger(tile.x) ||
        !Number.isInteger(tile.y) || tile.y < 0 || tile.y >= 180) return null;
    const x = ((tile.x%360)+360)%360, y = tile.y;
    const key = Math.floor(x/span)+'-'+Math.floor(y/span);
    let page = pages.get(key);
    if (page) pages.delete(key);
    else {
      // A 3x3 neighbourhood touches at most four pages, even at the date line.
      if (pages.size === 4) discard(pages.keys().next().value);
      page = { controller:new AbortController(), readers:0 };
      page.ready = load(new URL(key+'.webp', base), page, span, packed, key, coast).catch(() => null);
    }
    pages.set(key, page);
    if (!page.image) {
      // Adjacent cells share a fetch and decode. Abort only after the last reader leaves.
      page.readers++;
      const release = () => {
        if (--page.readers === 0 && !page.image && pages.get(key) === page) discard(key);
      };
      signal?.addEventListener('abort', release, { once:true });
      await page.ready;
      if (signal?.aborted) return null;
      signal?.removeEventListener('abort', release);
      release();
      if (!page.image || page.controller.signal.aborted) return fallback?.(tile,signal) ?? null;
    }

    // North at row zero, west at column zero. Include the one-sample gutter
    // in the filter, clipping it off the canvas on all four sides.
    ctx ??= new OffscreenCanvas(side, side).getContext('2d', { alpha:false });
    if (!ctx) return null;
    const ppd = (page.image.width-2)/span;
    const crop=tile.wholePage ? ppd*span : ppd, pad=side/crop;
    const sx=tile.wholePage ? 0 : (x%span)*ppd, sy=tile.wholePage ? 0 : (y%span)*ppd;
    ctx.drawImage(page.image, sx, sy, crop+2, crop+2,
      -pad, -pad, side+2*pad, side+2*pad);
    if (page.mask) {
      if (page.mask.width===1) ctx.drawImage(page.mask,0,0,side,side);
      else ctx.drawImage(page.mask,sx,sy,crop+2,crop+2,
        -pad,-pad,side+2*pad,side+2*pad);
    }
    const image = ctx.canvas.transferToImageBitmap();
    if (packed) marbleImages.add(image);
    return image;
  };
}
