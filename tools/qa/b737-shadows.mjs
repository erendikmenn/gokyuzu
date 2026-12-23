#!/usr/bin/env node
// Local WebGL integration test with the installed B737 and İstanbul assets.
// node tools/qa/b737-shadows.mjs http://127.0.0.1:5173/
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { openGame } from '../perf/lib.mjs';
import { newSilentPage } from './silent-page.mjs';

const base = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const browser = await chromium.launch({ args: ['--mute-audio', '--enable-gpu'] });

async function verify(name) {
  const swap = name === 'swap', off = name === 'control', night = name === 'night';
  const page = await newSilentPage(browser, { viewport: { width: 1440, height: 810 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let release;
  if (swap) {
    const gate = new Promise(r => { release = r; });
    await page.route(/\/aircraft\/b737\/b737(?:\.phone)?\.glb(?:\?|$)/, async route => {
      if (!route.request().headers().range) await gate;
      await route.continue();
    });
  }
  const ready = () => window.__game?.readyAt && window.__game.rig.cockpitReady && window.__game.displays.length === 9;
  const select = async view => {
    await page.keyboard.press('t', { delay: 80 });
    await page.waitForFunction(v => window.__game.cameraRig.view === v, view);
  };
  const count = () => page.evaluate(() => {
    const g = window.__game, deck = g.rig.object.getObjectByName('interior');
    const batches = [], joined = [];
    deck.traverse(o => {
      if (o.isBatchedMesh) joined.push({ name: o.name, casts: o.castShadow });
      if (o.userData.shadowProxy) batches.push({ parent: o.parent.name, bytes: o.geometry.index.array.byteLength + o.geometry.attributes.position.array.byteLength });
    });
    return { joined, n: batches.length, bytes: batches.reduce((s, v) => s + v.bytes, 0),
      parents: batches.map(v => v.parent).sort(), ready: !g.halted && !g.renderer.getContext().isContextLost(),
      live: g.displays.length, cockpit: deck.visible, preset: g.quality.id };
  });
  const check = async (expected, inside = true) => {
    const r = await count();
    assert.ok(r.ready && r.live === 9);
    assert.equal(r.cockpit, inside);
    assert.equal(r.n, expected);
    if (expected) {
      assert.ok(r.bytes < 200 * 1024, 'large deck surfaces stayed out of the batches');
      assert.deepEqual(r.parents, ['interior'], 'the display faces; the controls are joined and cast themselves');
      assert.ok(r.joined.length && r.joined.every(b => b.casts), 'joined controls cast shadows');
    }
  };
  const preset = async quality => {
    await page.evaluate(quality => {
      window.dispatchEvent(new CustomEvent('gokyuzu:settings', { detail: { ...window.__game.settings, muted: true } }));
      window.dispatchEvent(new CustomEvent('gokyuzu:quality', { detail: quality }));
    }, quality);
    await page.waitForFunction(q => window.__game.quality.id === q, quality);
  };
  try {
    await openGame(page, { base: base.href, aircraft: 'b737', spawn: 'LTBA-05', quality: name === 'low' ? 'low' : 'high',
      extra: '&map=ist&look=cinema&telemetry=0&lod=' + Number(swap) + '&night=' + Number(night)
        + (swap ? '' : '&view=cockpit') + (off ? '&deckshadow=0' : '') });
    if (swap) {
      assert.ok(await page.evaluate(() => !!window.__game.standIn));
      await select('cockpit');
      await page.waitForFunction(ready);
      await check(0);
      release();
      await page.waitForFunction(() => !!window.__game.swapAt);
    }
    await page.waitForFunction(ready);
    if (name === 'low') { await check(0); await preset('high'); }
    const expected = night || off ? 0 : 1;
    await check(expected);
    for (let i = 0; i < 3; i++) {
      await select('exterior');
      await check(expected, false);
      await select('cockpit');
      await check(expected);
    }
    await preset('low');
    await preset('high');
    await check(expected);
    if (name === 'restore') {
      // Only this test page loses its context. The game reloads a saved
      // flight at one quality step down, creating a new WebGL renderer.
      await page.evaluate(() => window.__game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
      await page.waitForURL(url => url.searchParams.has('resume'));
      await page.waitForFunction(() => window.__game?.readyAt);
      if (await page.evaluate(() => window.__game.cameraRig.view !== 'cockpit')) await select('cockpit');
      await page.waitForFunction(ready);
      await check(expected);
      assert.equal((await count()).preset, 'medium');
    }
    assert.deepEqual(errors, []);
    console.log('PASS', name, await count());
  } finally {
    release?.();
    await page.close();
  }
}

try {
  for (const name of ['control', 'night', 'low', 'swap', 'restore']) await verify(name);
} finally { await browser.close(); }
