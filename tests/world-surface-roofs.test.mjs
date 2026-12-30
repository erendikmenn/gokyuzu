// TMPDIR="$PWD/.cache" node tests/world-surface-roofs.test.mjs
import assert from 'node:assert/strict';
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
    const ctx = new OffscreenCanvas(768,768).getContext('2d', { willReadFrequently:true });
    function paint(x, rectangles) {
      const tile = new PbfWriter();
      const zig = n => (n << 1) ^ (n >> 31);
      tile.writeMessage(3, (_, layer) => {
        layer.writeVarintField(15, 2);
        layer.writeStringField(1, 'building');
        layer.writeVarintField(5, 768);
        layer.writeStringField(3, 'render_height');
        rectangles.forEach(([left, top, w, h, height, diagonal = false], index) => {
          layer.writeMessage(4, (_, v) => v.writeVarintField(5, height));
          layer.writeMessage(2, (_, feature) => {
            feature.writePackedVarint(2, [0,index]);
            feature.writeVarintField(3, 3);
            feature.writePackedVarint(4, [
              9, zig(left), zig(top), 26,
              zig(w), zig(diagonal ? w : 0), zig(diagonal ? -h : 0), zig(h),
              zig(-w), zig(diagonal ? -w : 0), 15,
            ]);
          });
        });
      });
      paintSurface(ctx, tile.finish().slice().buffer, { x, y:6141, z:14, lat:41, size:768 });
      return ctx.getImageData(0,0,768,768).data;
    }
    const offset = (x,y) => (768*y+x)*4;
    const tower = [220,100,100,100,60];
    const lower = [320,100,75,100,6];
    const single = paint(9510, [tower]);
    const pair = paint(9510, [tower, lower]);
    const reverse = paint(9510, [lower, tower]);
    const tones = [];
    for (let x = 225; x < 310; x++) tones.push(single[offset(x,150)+1]);
    // One warehouse, cut to the two adjacent tiles' 12px buffers. Compare
    // corresponding full repeats of the roof material and surface grain.
    const west = paint(9510, [[520,250,260,120,5]]);
    const east = paint(9511, [[-12,250,248,120,5]]);
    let joined = true;
    for (let y = 255; y < 365; y++) {
      const row = west.subarray(offset(576,y), offset(768,y));
      if (!row.every((value,i) => value === east[offset(0,y)+i])) joined = false;
    }
    // A NW-SE roof. The membrane joints vary more across than along
    // the eave. Integrate over the interior to discount isolated skylights.
    const rotated = paint(9510, [[330,250,120,84,35,true]]);
    let along = 0, across = 0;
    for (let y = 320; y < 384; y++) {
      for (let x = 312; x < 376; x++) {
        const i = offset(x,y)+1;
        along += Math.abs(rotated[i] - rotated[i + offset(1,1)]);
        across += Math.abs(rotated[i] - rotated[i + offset(1,-1)]);
      }
    }
    const house = paint(9510, [[100,100,8,24,5]]);
    const buffered = paint(9510, [[-10,200,6,30,60], [350,770,80,8,60]]);
    return {
      along, across,
      slope:house[offset(101,110)+1] - house[offset(106,110)+1],
      incoming:[buffered[offset(0,210)+3], buffered[offset(370,767)+3]],
      near:single[offset(320,150)+3], far:single[offset(327,150)+3],
      outside:single[offset(332,150)+3], west:single[offset(219,150)+3],
      relief:Math.max(...tones)-Math.min(...tones),
      shadow:pair[offset(325,150)+1], exposed:paint(9510, [lower])[offset(325,150)+1],
      ordered:pair.every((v,i) => v === reverse[i]), joined,
    };
  });
  assert.ok(result.near > result.far + 20 && result.far > 90, 'contact and cast shadow');
  assert.equal(result.outside, 0, 'shadow must fit in the provider buffer');
  assert.equal(result.west, 0, 'no halo on the sunward side');
  assert.ok(result.relief > 70, 'roof equipment and its shade vary along the same eave');
  assert.ok(result.ordered && result.shadow < result.exposed, 'towers shade lower roofs in either input order');
  assert.ok(result.slope > 40, 'west-facing roof plane receives direct sunlight');
  assert.ok(result.across > 1.2 * result.along, 'roof joints follow diagonal eaves');
  assert.ok(result.incoming.every(alpha => alpha > 90), 'off-tile buildings still cast into the tile');
  assert.ok(result.joined, 'clipped roof remains continuous across tile boundary');
  console.log('PASS roof relief, contact shadows, height ordering and buffered joins');
} finally {
  await browser.close();
}
