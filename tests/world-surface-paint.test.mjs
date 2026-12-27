// TMPDIR="$PWD/.cache" node tests/world-surface-paint.test.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const bundle = await build({
  stdin:{ contents:`export { paintSurface } from './src/maps/world/surface-paint.js';
    export { PbfWriter } from 'pbf';`, resolveDir:process.cwd() },
  nodePaths:['.cache/vector/node_modules'], bundle:true, write:false, format:'iife', globalName:'surface',
});
const browser = await chromium.launch({ channel:'chrome', headless:true, args:[
  '--mute-audio', '--disable-background-networking', '--disable-component-update',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
] });
try {
  const page = await newSilentPage(browser, { serviceWorkers:'block' });
  const url = 'http://127.0.0.1/?telemetry=0';
  await page.route('**/*', route => route.request().url() === url
    ? route.fulfill({ contentType:'text/html', body:'<link rel="icon" href="data:,">' })
    : route.abort());
  await page.goto(url);
  await page.addScriptTag({ content:bundle.outputFiles[0].text });
  const result = await page.evaluate(() => {
    const { paintSurface, PbfWriter } = surface;
    const tile = new PbfWriter();
    // A small MVT with per-layer extents and delta-encoded paths.
    function layer(name, features, extent = 768) {
      tile.writeMessage(3, (_, l) => {
        l.writeVarintField(15, 2);
        l.writeStringField(1, name);
        l.writeVarintField(5, extent);
        let index = 0;
        for (const [type, properties, lines] of features) {
          const tags = [];
          for (const [k, v] of Object.entries(properties)) {
            l.writeStringField(3, k);
            l.writeMessage(4, (_, value) => value.writeStringField(1, String(v)));
            tags.push(index, index++);
          }
          l.writeMessage(2, (_, f) => {
            f.writeVarintField(1, 0);
            f.writePackedVarint(2, tags);
            f.writeVarintField(3, type);
            const commands = [];
            const zig = n => (n << 1) ^ (n >> 31);
            let x = 0, y = 0;
            for (const line of lines) {
              for (const [i, [u, v]] of line.entries()) {
                if (i === 0) commands.push(9);
                if (i === 1) commands.push(((line.length - 1) << 3) | 2);
                commands.push(zig(u - x), zig(v - y));
                x = u;
                y = v;
              }
              if (type === 3) commands.push(15);
            }
            f.writePackedVarint(4, commands);
          });
        }
      });
    }
    const box = (x, y, s) => [[x,y],[x+s,y],[x+s,y+s],[x,y+s]];
    layer('building', [[3, {render_height:30}, [box(80,80,100), box(100,100,50).reverse(), box(230,80,30)]]]);
    layer('water', [[3, {class:'ocean'}, [box(200,100,150), box(250,150,30).reverse()]]], 384);
    layer('transportation', [
      [2, {class:'motorway', brunnel:'bridge'}, [[[-30,250],[800,250]]]],
      [2, {class:'primary', brunnel:'tunnel'}, [[[0,500],[340,500]]]],
      [2, {class:'rail'}, [[[0,600],[768,600]]]],
    ]);
    layer('waterway', [[2, {class:'river'}, [[[400,400],[700,400]]]]]);
    layer('landcover', [
      [3, {class:'farmland', subclass:'vineyard'}, [box(80,310,135)]],
      [3, {class:'wood'}, [box(240,310,135)]],
    ]);
    const bytes = tile.finish().slice().buffer;
    const options = {x:9510, y:6141, z:14, lat:41, size:768};
    const ctx = new OffscreenCanvas(768, 768).getContext('2d', {willReadFrequently:true});
    ctx.translate(4, 6);
    ctx.globalAlpha = .5;
    const counts = paintSurface(ctx, bytes, options);
    const pixels = () => ctx.getImageData(0, 0, 768, 768).data;
    const first = pixels();
    const pixel = (x, y) => Array.from(first.slice((y*768+x)*4, (y*768+x)*4+4));
    const tones = Array.from({length:100}, (_,i) => pixel(250+i,350)[1]);
    paintSurface(ctx, bytes, options);
    const repeat = pixels().every((v,i) => v === first[i]);
    paintSurface(ctx, new ArrayBuffer(0), options);
    return { counts, repeat, cleared:pixels().every(v => !v), alpha:ctx.globalAlpha, offset:ctx.getTransform().e,
      roof:pixel(90,90), courtyard:pixel(125,125), shade:pixel(185,79), west:pixel(75,150),
      water:pixel(450,400), bank:pixel(402,400), island:pixel(530,330), bridge:pixel(450,250),
      field:pixel(110,360), wood:pixel(315,350), contrast:Math.max(...tones)-Math.min(...tones),
      tunnel:pixel(100,500), rail:pixel(300,600), background:pixel(720,700) };
  });
  assert.deepEqual(result.counts, {buildings:2, roads:1, bridges:1, rail:1, water:2, land:2});
  assert.ok(result.repeat && result.cleared);
  assert.equal(result.alpha, .5);
  assert.equal(result.offset, 4);
  for (const key of ['courtyard','island','tunnel','west','background']) assert.equal(result[key][3], 0, key);
  assert.ok(result.roof[3] > 200 && result.shade[3] > 80 && result.shade[0] < result.roof[0]);
  assert.ok(result.field[3] > 0 && result.field[3] < 90);
  assert.ok(result.wood[1] > result.wood[0] && result.wood[3] < 150 && result.contrast > 50);
  assert.ok(result.water[2] > result.water[0] && result.water[3] < 180);
  assert.ok(result.bank[3] > result.water[3] + 35);
  assert.ok(result.bridge[3] > 200 && result.rail[3] > 120);
  console.log('PASS surface PBF footprints, shadows, water, roads, rail, transparent reuse');
} finally {
  await browser.close();
}
