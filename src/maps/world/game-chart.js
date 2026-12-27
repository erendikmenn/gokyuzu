// North-up background for the existing runway picker, minimap and J chart.
// Only the current airport keeps its chart. Always build from the actual field
// coordinates, even for an airport not included in a regional photo pack.
export function airportChart({lon, lat}) {
  let ready;
  return () => ready ||= draw(lon, lat).catch(() => null);
}

async function draw(lon, lat) {
  const width = 768, height = 768, span = 30000;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: false});
  ctx.fillStyle = '#193650';
  ctx.fillRect(0, 0, width, height);
  const mx = 111320 * Math.max(.08, Math.cos(lat*Math.PI/180)), my = 111132;
  const px = width * mx / span, py = height * my / span;
  const u = lon + 180, v = 90 - lat;
  async function layer(n) {
    const jobs = [];
    for (let j = Math.max(0, Math.floor((v-span/(2*my))*n)); j <= Math.min(180*n-1, Math.floor((v+span/(2*my))*n)); j++)
      for (let i = Math.floor((u-span/(2*mx))*n); i <= Math.floor((u+span/(2*mx))*n); i++) {
        const x = (i+360*n)%(360*n), name = 'v1/'+n+'/'+x+'/'+j+'.webp';
        if (n > 1 && !globalThis.irtifaHasAsset(name)) continue;
        jobs.push((async () => {
          const bytes = await globalThis.irtifaSurface(name);
          const tile = bytes ? await createImageBitmap(new Blob([bytes])) : await globalThis.irtifaAtlas({x,y:j,n});
          if (!tile) return;
          const left = Math.round(width/2 + (i/n-u)*px);
          const top = Math.round(height/2 + (j/n-v)*py);
          const right = Math.round(width/2 + ((i+1)/n-u)*px);
          const bottom = Math.round(height/2 + ((j+1)/n-v)*py);
          ctx.drawImage(tile, left, top, right-left, bottom-top);
          tile.close();
        })());
      }
    await Promise.allSettled(jobs);
  }
  await layer(1);
  await layer(4);
  const img = new Image();
  img.src = canvas.toDataURL('image/jpeg', .89);
  await img.decode();
  return {img, meta:{width, height, minX:-span/2, minZ:-span/2, maxX:span/2, maxZ:span/2}};
}
