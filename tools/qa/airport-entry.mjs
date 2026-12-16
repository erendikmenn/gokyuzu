// Reproduce a streaming pause on the İstanbul to Ankara departure, without
// waiting two minutes for the turn. Local source or bundled staging preview.
// node tools/qa/airport-entry.mjs http://127.0.0.1:8000/ [--webkit] [--night] [--rear] [--max-switch-ms 100]
import { newSilentPage } from './silent-page.mjs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

const site = new URL(process.argv[2]);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname));
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const night = process.argv.includes('--night');
const rear = process.argv.includes('--rear');
const threshold = process.argv.indexOf('--max-switch-ms');
const maxSwitch = threshold < 0 ? Infinity : Number(process.argv[threshold + 1]);
assert.ok(maxSwitch > 0, 'positive --max-switch-ms required');
const browser = await engine.launch(engine === chromium ? { args: ['--mute-audio', '--enable-gpu'] } : {});
try {
  for (const aircraft of ['a320neo', 'b737']) {
    const page = await newSilentPage(browser, { viewport: { width: 1440, height: 810 } });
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
    if (rear) {
      // The Atatürk field is already in draw range behind a Bosphorus
      // departure. It must be ready before the player presses Y.
      await page.waitForFunction(() => {
        const field = __game.world.layers.find(l => l.airports).airports.find(a => a.meta.icao === 'LTBA');
        const r = __game.renderer;
        return field?.root.visible && (!r.extensions.has('KHR_parallel_shader_compile') ||
          field.ground.children.every(m => !!r.properties.get(m.material).currentProgram));
      }, null, { timeout: 12000 });
      await page.keyboard.press('y');
      await page.waitForFunction(() => __game.cameraRig.lookingBack);
      await page.waitForTimeout(1000);
      await page.keyboard.press('y');
      await page.waitForFunction(() => !__game.cameraRig.lookingBack);
      await page.waitForTimeout(900);
    }
    const start = await page.evaluate(() => {
      const g = __game, r = g.renderer;
      const field = g.world.layers.find(l => l.airports).airports.find(a => a.meta.icao === 'LTFJ');
      const parallel = r.extensions.has('KHR_parallel_shader_compile');
      const samples = [];
      const post = field.structs.children.find(m => m.isInstancedMesh && !m.userData.lodDist);
      const targets = [...field.ground.children, field.lights, post, g.night && field.pools].filter(Boolean);
      const programs = () => targets.map(m => r.properties.get(m.material).currentProgram);
      const runway = field.ground.children.find(m => m.name === 'apt-runway');
      const draw = r.render;
      window.entryTest = { field, samples };
      r.render = function (...args) {
        let initial;
        if (args[0] === g.scene && field.root.visible && !window.entryTest.textures) {
          // LTBA and LTFJ share program names. Query the materials of LTFJ
          // itself, before rendering, so another runway cannot pass this test.
          initial = programs();
          // Capture versions *before* the first visible draw can upload them.
          const maps = new Set();
          for (const { material: m } of field.ground.children) {
            maps.add(m.map);
            maps.add(m.normalMap);
            for (const u of Object.values(m.userData.uniforms || {})) if (u.value?.isTexture) maps.add(u.value);
          }
          window.entryTest.textures = [...maps].filter(t => t?.version).map(t => [t.version, r.properties.get(t).__version]);
        }
        const out = draw.apply(this, args);
        if (initial) {
          const after = programs();
          window.entryTest.unprepared = targets.filter((m, i) => !initial[i] || initial[i] !== after[i])
            .map(m => m.name || m.material.name || m.type);
        }
        if (args[0] === g.scene) {
          const distance = Math.hypot(...field.meta.origin.map((x, i) => x - (i ? g.camera.position.z : g.camera.position.x)));
          samples.push({ at: performance.now(), visible: field.root.visible, distance,
            linked: !!r.properties.get(runway.material).currentProgram });
        }
        return out;
      };
      g.flight.reset({ x: 15690, z: -5760, heading: 2.02, altitude: 1650, speed: 161 }, g.world);
      return { parallel, visible: field.root.visible, radius: field.meta.radius, night: !!g.night,
        uploads: parallel && g.quality.gpuBudgetMB >= 1700 };
    });
    assert.equal(start.visible, false);
    assert.equal(start.night, night);
    await page.waitForFunction(() => window.entryTest.field.root.visible || __game.view.crashed, null, { timeout: 40000 });
    await page.waitForTimeout(900);
    const res = await page.evaluate(() => {
      const g = __game, gl = g.renderer.getContext(), { samples } = window.entryTest;
      const idx = samples.findIndex(f => f.visible);
      return { lead: idx - samples.findIndex(f => f.linked), textures: window.entryTest.textures,
        unprepared: window.entryTest.unprepared,
        before: samples[idx - 1], first: samples[idx], linked: samples.at(-1)?.linked,
        switchMs: idx > 0 ? Math.round(samples[idx].at - samples[idx - 1].at) : null,
        lost: gl.isContextLost(), error: gl.getError(), crash: g.view.crashed, view: g.cameraRig.view };
    });
    assert.ok(!res.lost && !res.crash && !res.error && res.view === 'cockpit');
    assert.ok(res.before.distance >= start.radius + 18000 && res.first.distance < start.radius + 18000);
    assert.ok(res.linked);
    if (start.parallel) {
      assert.deepEqual(res.unprepared, [], 'LTFJ materials linked at first draw');
      assert.ok(res.lead > 0, 'runway should be linked while the field is still hidden');
    }
    if (start.uploads) {
      assert.equal(res.textures.length, 8, 'all shared surface, normal and mask images decoded');
      assert.ok(res.textures.every(([need, got]) => need === got), 'late high-resolution texture was missed');
    }
    assert.deepEqual(errors, []);
    assert.ok(res.switchMs <= maxSwitch, aircraft + ' first visible interval ' + res.switchMs + ' ms');
    console.log('PASS', aircraft, engine.name(), night ? 'night' : 'day', start.parallel,
      'lead frames', res.lead, 'first visible interval ms', res.switchMs);
    await page.close();
  }
} finally { await browser.close(); }
