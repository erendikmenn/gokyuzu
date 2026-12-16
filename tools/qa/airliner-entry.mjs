#!/usr/bin/env node
// node tools/qa/airliner-entry.mjs http://127.0.0.1:8000/ [--inspect]
// Exercise the Windows code path with deterministic device labels on any
// test host. This tests resource readiness, NOT performance or driver timing.
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const inspect = process.argv.includes('--inspect');
const browser = await chromium.launch({ args: ['--mute-audio', '--enable-gpu'] });
try {
  for (const [aircraft, integrated, direct, delivery = 'normal'] of [
    ['a320neo', false, false], ['a320neo', true, false], ['b737', false, false], ['a320neo', false, true],
    ['a320neo', false, false, 'late'], ['b737', false, false, 'retry']
  ]) {
    const page = await newSilentPage(browser, { viewport: { width: 1380, height: 802 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/136.0.0.0 Safari/537.36' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    let requests = 0;
    await page.route(/_cockpit(?:\.phone)?\.glb(?:\?|$)/, async route => {
      requests++;
      if (delivery === 'late') await pending;
      if (delivery === 'retry' && requests <= 3)
        return route.fulfill({ status: 503, body: 'temporary' });
      return route.continue();
    });
    await page.addInitScript(integrated => {
      const p = WebGL2RenderingContext.prototype, get = p.getParameter;
      p.getParameter = function (name) {
        if (name === 0x9246) return integrated ? 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)' :
          'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11)';
        return get.call(this, name);
      };
      localStorage.setItem('gokyuzu.settings', JSON.stringify({ tutorial: false, muted: true, radio: 'off' }));
    }, integrated);
    const url = new URL('?map=tr&spawn=TR-AIR-IST&to=ANK&telemetry=0&pr=1', base);
    url.searchParams.set('aircraft', aircraft);
    url.searchParams.set('quality', integrated ? 'low' : 'high');
    if (direct) url.searchParams.set('view', 'cockpit');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt, null, { polling: 'raf' });
    const sample = () => page.evaluate(() => {
      const g = window.__game, r = g.renderer;
      const root = g.rig.object, glass = root.getObjectByName('cockpit_glass');
      const unprepared = new Set();
      root.getObjectByName('interior')?.traverse(o => {
        for (const m of [].concat(o.material || [])) {
          for (const t of Object.values(m)) {
            if (t?.isCompressedTexture && r.properties.get(t).__version !== t.version) unprepared.add(t);
          }
        }
      });
      return { view: g.cameraRig.view, ready: g.rig.cockpitReady, deck: g.displays.length,
        lazy: g.quality.lazyCockpit, airframe: g.def.id, side: glass?.material?.side,
        panes: r.info.programs.filter(p => p.name === 'cockpit_glass').length,
        atlases: unprepared.size, lost: r.getContext().isContextLost(), error: r.getContext().getError() };
    });
    const atStart = await sample();
    if (integrated) assert.equal(requests, 0, 'keep the on-demand cockpit lazy');
    if (delivery !== 'normal') assert.ok(requests > 0 && requests <= 3 && !atStart.ready);
    if (!direct) await page.keyboard.press('t');
    release();
    await page.waitForFunction(() => window.__game.cameraRig.view === 'cockpit' &&
      window.__game.rig.cockpitReady && window.__game.displays.some(x => x.display.draws > 0));
    await page.waitForTimeout(520);
    const after = await sample();
    console.log(aircraft, integrated ? 'integrated' : 'discrete', direct ? 'direct' : 'switch', delivery, atStart, after);
    assert.equal(requests, delivery === 'retry' ? 4 : 1);
    assert.deepEqual(errors, []);
    assert.equal(atStart.lazy, integrated);
    assert.equal(atStart.view, direct ? 'cockpit' : 'exterior');
    assert.equal(!!atStart.ready, !integrated && delivery === 'normal');
    assert.equal(after.error, 0);
    assert.ok(!after.lost && after.deck);
    if (!inspect && aircraft === 'a320neo') {
      assert.equal(atStart.side, direct ? 2 : 0);
      assert.equal(after.side, 2);
      assert.ok(atStart.panes && atStart.panes === after.panes, 'no first-use glass shader');
    }
    if (!inspect && !integrated && !direct) assert.equal(atStart.atlases, 0, 'cold cockpit atlas');
    await page.close();
  }
} finally {
  await browser.close();
}
