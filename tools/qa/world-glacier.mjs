// Run against the complete offline WORLD package, not the streaming-only preview.
// node tools/qa/world-glacier.mjs path/to/world.html
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const url = pathToFileURL(process.argv[2]);
url.search = '?route=ice&probe=1&telemetry=0';
const browser = await chromium.launch({channel:'chrome',headless:true,
  args:['--mute-audio','--disable-background-networking']});
try {
  for (const [width,height] of [[1366,768],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height}});
    const errors = [];
    page.on('pageerror',e => errors.push(e.message));
    await page.context().setOffline(true);
    await page.goto(url.href);
    await page.waitForFunction(() => {
      const data = document.querySelector('canvas[data-stats]')?.dataset.stats;
      if (!data) return false;
      const s = JSON.parse(data);
      return s.survey === 'aletsch' && s.loaded > 0 && s.dem;
    });
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('#mode')?.textContent === 'Duraklatıldı');
    // Sample rendered pixels. A survey label alone does not prove mountain relief
    // is visible in the upper half, especially with a missing height tile.
    const result = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas[data-stats]');
      const tile = document.createElement('canvas');
      tile.width = 120; tile.height = 90;
      const ctx = tile.getContext('2d');
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const until = performance.now()+1800;
      while (performance.now()<until) await frame();
      await frame();
      ctx.drawImage(canvas, 0, 0, 120, 90);
      const pixels = ctx.getImageData(0,0,120,38).data;
      const colors = new Set();
      let flat = 0;
      for (let i=0; i<pixels.length; i+=4) {
        colors.add((pixels[i]>>3)*1024+(pixels[i+1]>>3)*32+(pixels[i+2]>>3));
        if (i>=480 && Math.abs(pixels[i]-pixels[i-480])<3) flat++;
      }
      return { colors:colors.size, flat:flat/(120*37), stats:JSON.parse(canvas.dataset.stats) };
    });
    console.log(width, result.colors, result.flat.toFixed(3), result.stats.dem, result.stats.loaded);
    assert.ok(result.colors>80 && result.flat<.85, 'Insufficient visual variation above the aircraft');
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
