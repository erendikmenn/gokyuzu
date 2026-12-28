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

// The caller retains ownership of the source bitmap. Decode at most
// once per visible page and keep all readbacks out of the draw loop.
export async function chartWater(bitmap,name,signal) {
  const match=/^(?:s2|v1)\/(1|4|20|50)\/(\d+)\/(\d+)\.webp$/.exec(name);
  if(!match||signal?.aborted)return bitmap;
  let mask;
  try {
    mask=await globalThis.irtifaAtlas?.waterMask?.({n:+match[1],x:+match[2],y:+match[3]},signal);
    if(!mask||signal?.aborted)return bitmap;
    const canvas=document.createElement('canvas');
    const w=canvas.width=bitmap.width,h=canvas.height=bitmap.height;
    const c=canvas.getContext('2d',{willReadFrequently:true});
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
