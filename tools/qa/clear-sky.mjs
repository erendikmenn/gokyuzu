// node tools/qa/clear-sky.mjs http://127.0.0.1:5173/ [--webkit]
// Render both branches. An unbound sky uniform fails only on the GPU at night.
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { openGame } from '../perf/lib.mjs';

const base = process.argv[2];
assert.ok(base?.endsWith('/'), 'provide a game base URL ending in /');
const browser = process.argv.includes('--webkit')
  ? await webkit.launch()
  : await chromium.launch({ args: ['--enable-gpu', '--mute-audio'] });
try {
  for (const [map, spawn] of [['tr', 'TR-AIR-ANK'], ['ist', 'IST-AIR-LTFJ-FINAL'], ['sf', 'KSFO-28R']]) {
    for (const night of [0, 1]) {
      const page = await newSilentPage(browser, { viewport:{width:960, height:540} });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {
        if (m.type() === 'error' && /shader|WebGL|GL_INVALID/i.test(m.text())) errors.push(m.text().slice(0, 750));
      });
      await openGame(page, {base, spawn, aircraft:'a320neo', quality:'high',
        extra:'&telemetry=0&map='+map+'&night='+night+'&clouds=1&cumulus=1&look=cinema'});
      const result = await page.evaluate(async () => {
        const g = window.__game, sky = g.scene.getObjectByName('sf-sky-dome');
        const clouds = [];
        g.scene.traverse(o => { if (/(cloud|cumulus|cirrus)/i.test(o.name)) clouds.push(o.name); });
        for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
        const gl = g.renderer.getContext();
        return { clouds, sky:!!sky, night:!!sky?.material?.defines?.SF_NIGHT_SKY,
          lost:gl.isContextLost(), error:gl.getError() };
      });
      await page.close();
      assert.deepEqual(errors, []);
      // Free flight in SF always uses daylight, even on saved legacy night links.
      const nightEnabled = !!night && map !== 'sf';
      assert.deepEqual(result, {clouds:[], sky:true, night:nightEnabled, lost:false, error:0});
      console.log('PASS', map, nightEnabled ? 'night' : night ? 'day fallback' : 'day');
    }
  }
} finally {
  await browser.close();
}
