// TMPDIR="$PWD/.cache" node tests/world-surface-paint.test.mjs [--samples]
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const bundle = await build({
  stdin:{ contents:`export { paintSurface } from './src/maps/world/surface-paint.js';
    export { PbfWriter } from 'pbf';`, resolveDir:process.cwd() },
  nodePaths:['.cache/vector/node_modules'], bundle:true, write:false, format:'iife', globalName:'surface',
});
const browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome', headless:true, args:[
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
    layer('aeroway', [
      [3, {class:'aerodrome'}, [box(400,510,250)]],
      [3, {class:'apron'}, [box(410,515,50)]],
      [2, {class:'taxiway'}, [[[450,545],[620,545]]]],
    ]);
    layer('fields', [
      [3, {confidence_mean:'0.7'}, [box(26,640,62)]],
      [3, {confidence_mean:'0.04'}, [box(120,640,62)]],
    ]);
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
    const railWidth = data => {
      let n = 0;
      for (let y = 580; y < 620; y++) if (data[(y*768+300)*4+3]) n++;
      return n;
    };
    paintSurface(ctx, bytes, options);
    const repeat = pixels().every((v,i) => v === first[i]);
    paintSurface(ctx, bytes, {...options, lat:75});
    const scales = railWidth(pixels()) > railWidth(first);
    paintSurface(ctx, new ArrayBuffer(0), options);
    return { counts, repeat, scales, cleared:pixels().every(v => !v), alpha:ctx.globalAlpha, offset:ctx.getTransform().e,
      roof:pixel(90,90), courtyard:pixel(125,125), shade:pixel(185,79), west:pixel(75,150),
      water:pixel(450,400), bank:pixel(402,400), island:pixel(530,330), bridge:pixel(450,250),
      inferred:pixel(53,666), uncertain:pixel(147,670), field:pixel(110,360), wood:pixel(315,350), contrast:Math.max(...tones)-Math.min(...tones),
      taxiway:pixel(560,545), apron:pixel(420,530), aerodrome:pixel(550,650),
      tunnel:pixel(100,500), rail:pixel(300,600), background:pixel(720,700) };
  });
  assert.deepEqual(result.counts, {buildings:2, roads:1, bridges:1, rail:1, aeroways:2, water:2, land:3, fields:1});
  assert.ok(result.inferred[3]>25 && result.uncertain[3]===0);
  assert.ok(result.repeat && result.cleared && result.scales);
  assert.equal(result.alpha, .5);
  assert.equal(result.offset, 4);
  for (const key of ['courtyard','island','tunnel','west','background','aerodrome']) assert.equal(result[key][3], 0, key);
  assert.ok(result.taxiway[3] > 150 && result.apron[3] > 150);
  assert.ok(result.roof[3] > 200 && result.shade[3] > 80 && result.shade[0] < result.roof[0]);
  assert.ok(result.field[3] > 0 && result.field[3] < 90);
  assert.ok(result.wood[1] > result.wood[0] && result.wood[3] < 150 && result.contrast > 50);
  assert.ok(result.water[2] > result.water[0] && result.water[3] < 180);
  assert.ok(result.bank[3] > result.water[3] + 35);
  assert.ok(result.bridge[3] > 200 && result.rail[3] > 120);
  console.log('PASS surface PBF footprints, shadows, water, roads, rail, transparent reuse');
  if (process.argv.includes('--samples')) await checkSamples(page, bundle.outputFiles[0].text);
} finally {
  await browser.close();
}

// Exercise the actual worker globals and flush rasterization before timing.
// Samples are optional local inputs, never downloaded by this test.
async function checkSamples(page, script) {
  const dir = '.cache/vector/samples/';
  const names = (await readdir(dir)).filter(name => /^\d+-\d+\.pbf$/.test(name)).sort();
  assert.ok(names.length > 0);
  const worker = await page.evaluateHandle(code => {
    function run() {
      const size = 768;
      const ctx = new OffscreenCanvas(size, size).getContext('2d', {willReadFrequently:true});
      self.onmessage = ({data:{x,y,pbf}}) => {
        const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 16384))) * 180 / Math.PI;
        const bytes = Uint8Array.from(atob(pbf), c => c.charCodeAt(0)).buffer;
        const start = performance.now();
        const counts = surface.paintSurface(ctx, bytes, {x, y, lat, z:14, size});
        const rgba = ctx.getImageData(0, 0, size, size).data;
        const ms = performance.now() - start;
        let covered = 0;
        for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) covered++;
        self.postMessage({counts, ms, covered});
      };
    }
    const source = new Blob([code, '\n(', run.toString(), ')()'], {type:'text/javascript'});
    return new Worker(URL.createObjectURL(source));
  }, script);
  const times = [];
  let visible = 0, buildings = 0;
  for (const name of names) {
    const [x,y] = name.slice(0,-4).split('-').map(Number);
    const pbf = (await readFile(dir + name)).toString('base64');
    const result = await worker.evaluate((w, tile) => new Promise((resolve, reject) => {
      w.onmessage = e => resolve(e.data);
      w.onerror = e => reject(new Error(e.message));
      w.postMessage(tile);
    }), { x, y, pbf });
    assert.ok(Object.values(result.counts).every(n => Number.isInteger(n) && n >= 0), name);
    if (!Object.values(result.counts).some(Boolean)) assert.equal(result.covered, 0, name);
    if (result.covered) visible++;
    buildings += result.counts.buildings;
    times.push(result.ms);
  }
  await worker.evaluate(w => w.terminate());
  times.sort((a,b) => a-b);
  const quantile = p => times[Math.floor((times.length - 1)*p)].toFixed(1);
  console.log(`PASS ${names.length} worker tiles, ${visible} visible, ${buildings} footprints, p50 ${quantile(.5)} ms, p95 ${quantile(.95)} ms, max ${quantile(1)} ms`);
}
