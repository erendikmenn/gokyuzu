// Serve only byte ranges and static images from a local stage to Playwright.
// Never run packaged HTML or game code from the archive.
import { open } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';

export function archiveRoute(dir = process.env.STAGE_DIR || '.cache/world-stage') {
  if (!/^\.cache\/[\w-]+$/.test(dir)) throw Error('Expected a local .cache archive directory');
  const base = '/js/dunya-2712-v1/';
  let worker;
  return async (pathname, route) => {
    if (!pathname.startsWith(base)) return false;
    const file = pathname.slice(base.length);
    if (file === 'map-worker.js') {
      // An export for measuring has it built already.
      worker ??= readFile('.world/map-worker.js').catch(async () => (await import('esbuild')).build({ entryPoints:['src/maps/world/cover-worker.js'], format:'iife', bundle:true,
        minify:true, write:false }).then(r => r.outputFiles[0].contents));
      await route.fulfill({ body:Buffer.from(await worker), contentType:'text/javascript' });
    } else if (/^map\/[0-9a-f]{24}\.bin$/.test(file)) {
      const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range);
      const lo = Number(range?.[1]), hi = Number(range?.[2]);
      if (!(lo >= 0 && lo <= hi && hi < 24*1024**2)) {
        await route.fulfill({ status:416 });
        return true;
      }
      const handle = await open(dir+'/'+file,'r');
      try {
        const { size } = await handle.stat();
        if (hi >= size) throw Error('Incomplete stage block '+file);
        const body = Buffer.alloc(hi-lo+1);
        const { bytesRead } = await handle.read(body,0,body.length,lo);
        if (bytesRead !== body.length) throw Error('Incomplete stage range '+file);
        await route.fulfill({ status:206, body, headers:{
          'Content-Range':'bytes '+lo+'-'+hi+'/'+size,
          'Content-Type':'application/octet-stream',
        } });
      } finally { await handle.close(); }
    } else if (/^(?:map\.json|earth\.webp|atlas\/\d+-\d+\.webp|rock_face\.jpg|rocky_terrain_03\.jpg)$/.test(file)) {
      await route.fulfill({ path:dir+'/'+file });
    } else return false;
    return true;
  };
}
