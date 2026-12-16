// Reproduce a streaming pause on the İstanbul to Ankara departure, without
// waiting two minutes for the turn. Local source or bundled staging preview.
// node tools/qa/airport-entry.mjs http://127.0.0.1:8000/ [--webkit] [--night]
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const site = new URL(process.argv[2]);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname));
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const night = process.argv.includes('--night');
const browser = await engine.launch(engine === chromium ? { args: ['--mute-audio', '--enable-gpu'] } : {});
try {
  for (const aircraft of ['a320neo', 'b737']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status()); });
    await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ tutorial: false, muted: true, radio: 'off' })));
    site.search = new URLSearchParams({ aircraft, map: 'tr', spawn: 'TR-AIR-IST', quality: 'low', pr: 1,
      sim: 'thread', telemetry: 0, ...(night ? { night: '1' } : {}) });
    await page.goto(site.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.readyAt, null, { timeout: 90000 });
    await page.keyboard.press('t');
    await page.waitForFunction(() => __game.rig.cockpitReady && __game.displays.length &&
      __game.world.layers.find(l => l.airports)?.airports.some(a => a.meta.icao === 'LTFJ'), null, { timeout: 45000 });
    const start = await page.evaluate(() => {
      const g = __game, r = g.renderer;
      const field = g.world.layers.find(l => l.airports).airports.find(a => a.meta.icao === 'LTFJ');
      const parallel = r.extensions.has('KHR_parallel_shader_compile');
      const samples = [];
      const draw = r.render;
      window.entryTest = { field, samples };
      r.render = function (...args) {
        const out = draw.apply(this, args);
        if (args[0] === g.scene) {
          const distance = Math.hypot(...field.meta.origin.map((x, i) => x - (i ? g.camera.position.z : g.camera.position.x)));
          samples.push({ at: performance.now(), visible: field.root.visible, distance,
            linked: r.info.programs.some(p => p.name === 'apt-runway') });
        }
        return out;
      };
      g.flight.reset({ x: 15690, z: -5760, heading: 2.02, altitude: 1650, speed: 161 }, g.world);
      return { parallel, visible: field.root.visible, radius: field.meta.radius, night: !!g.night };
    });
    assert.equal(start.visible, false);
    assert.equal(start.night, night);
    await page.waitForFunction(() => window.entryTest.field.root.visible || __game.view.crashed, null, { timeout: 40000 });
    await page.waitForTimeout(900);
    const res = await page.evaluate(() => {
      const g = __game, gl = g.renderer.getContext(), { samples } = window.entryTest;
      const idx = samples.findIndex(f => f.visible);
      return { lead: idx - samples.findIndex(f => f.linked), count: samples.length,
        before: samples[idx - 1], first: samples[idx], linked: samples.at(-1)?.linked,
        switchMs: idx > 0 ? Math.round(samples[idx].at - samples[idx - 1].at) : null,
        lost: gl.isContextLost(), error: gl.getError(), crash: g.view.crashed, view: g.cameraRig.view };
    });
    assert.ok(!res.lost && !res.crash && !res.error && res.view === 'cockpit');
    assert.ok(res.before.distance >= start.radius + 18000 && res.first.distance < start.radius + 18000);
    assert.ok(res.linked);
    if (start.parallel) assert.ok(res.lead > 0, 'runway should be linked while the field is still hidden');
    assert.deepEqual(errors, []);
    console.log('PASS', aircraft, engine.name(), night ? 'night' : 'day', start.parallel,
      'lead frames', res.lead, 'first visible interval ms', res.switchMs);
    await page.close();
  }
} finally { await browser.close(); }
