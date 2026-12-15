#!/usr/bin/env node
// Source server. Compare two real renders of the same flight and camera inside
// one JS task. No simulation, streaming or panel update can land between them.
// PERF_BASE=http://127.0.0.1:5195/ node tools/perf/deck-mask.mjs
//   [--mode 1|order] [--night] [--depth rz] [--engine chromium|webkit] [--shots]
//   [--aircraft a320neo,b737] [--size 1920x1080] [--repeats 6]
import assert from 'node:assert/strict';
import { launch, openGame, setPose, settle, sleep, arg, flag, save, OUT } from './lib.mjs';

const mode = arg('--mode', '1'), engine = arg('--engine', 'chromium');
const night = flag('--night'), rz = arg('--depth', '') === 'rz';
const [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const repeats = Number(arg('--repeats', 0));
assert.ok(['1', 'order'].includes(mode) && ['webkit', 'chromium'].includes(engine));
assert.ok(Number.isSafeInteger(repeats) && repeats >= 0);
const angles = [[0, 0], [-45, 0], [45, 0], [65, 0], [-90, 0], [90, -10], [0, -36], [0, 52], [-24, 10, -2], [55, 12, 2]];

async function look(page, [yawRight, pitchDown, wheel = 0]) {
  await page.evaluate(async () => {
    const g = window.__game;
    g.renderer.domElement.dispatchEvent(new MouseEvent('dblclick'));
    g.cameraRig.reset();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.evaluate(({ yawRight, pitchDown, wheel }) => {
    const g = window.__game, el = g.renderer.domElement;
    const k = el.clientHeight * Math.PI / 180 / (1.9 * g.camera.fov / 70);
    const drag = (type, x, y) => el.dispatchEvent(new PointerEvent(type,
      { button: 0, pointerId: 754, clientX: x, clientY: y }));
    drag('pointerdown', 0, 0);
    drag('pointermove', k * yawRight, k * pitchDown);
    drag('pointerup', k * yawRight, k * pitchDown);
    for (let i = 0; i < Math.abs(wheel); i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: 200 * Math.sign(wheel) }));
    g.cameraRig.reset();
  }, { yawRight, pitchDown, wheel });
  await sleep(250);
}

async function compare(page, repeats) {
  return page.evaluate(async repeats => {
    const g = window.__game, r = g.renderer, gl = r.getContext(), mask = g.deckMask;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const sm = r.shadowMap, auto = sm.autoUpdate, update = sm.needsUpdate;
    const frame = enabled => {
      mask.enabled = enabled;
      g.world.environment.beforeRender();
      r.render(g.scene, g.camera);
    };
    const capture = enabled => {
      frame(enabled);
      const image = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, image);
      return { image, calls: r.info.render.calls, triangles: r.info.render.triangles };
    };
    const batches = [], pixel = new Uint8Array(4);
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    function time(enabled) {
      // Wait for each complete batch. Keep camera and canvas identical,
      // warm up twice and alternate both shadow cascades.
      frame(enabled); frame(enabled); finish();
      const t = performance.now();
      for (let i = 0; i < 20; i++) frame(enabled);
      finish();
      return (performance.now() - t) / 20;
    }
    if (repeats) window.__perf.hold(true);
    try {
      sm.autoUpdate = false;
      sm.needsUpdate = false;
      const a = capture(false), b = capture(true);
      let changed = 0;
      for (let i = 0; i < b.image.length; i++) if (a.image[i] !== b.image[i]) changed++;
      const { active, stencil, written, tested } = mask;
      sm.autoUpdate = true;
      for (let i = 0; i < repeats; i++) {
        await new Promise(resolve => setTimeout(resolve, 20));
        const middle = i % 2 === 0;
        const x = time(!middle), y = time(middle), z = time(!middle);
        batches.push(middle ? { base: (x + z) / 2, candidate: y } : { base: y, candidate: (x + z) / 2 });
      }
      return { active, stencil, written, tested, changed, depth: g.backend.depth, fov: g.camera.fov, w, h,
        counts: [a.calls, a.triangles, b.calls, b.triangles], batches, error: gl.getError() };
    } finally {
      mask.enabled = true;
      sm.autoUpdate = auto;
      sm.needsUpdate = update;
      if (repeats) window.__perf.hold(false);
    }
  }, repeats);
}

for (const aircraft of arg('--aircraft', 'a320neo,b737').split(',')) {
  assert.ok(['a320neo', 'b737'].includes(aircraft));
  const name = ['deckmask', aircraft, engine, mode, rz ? 'rz' : 'log', night ? 'night' : 'day', width, height].join('-');
  const { browser, page, log } = await launch({ engine, gl: 'off', width, height });
  try {
    await openGame(page, { aircraft, spawn: 'IST-AIR-LTFJ-FINAL', quality: 'high', pr: 1,
      extra: '&map=ist&view=cockpit&telemetry=0&sim=thread&deckmask=' + mode + (night ? '&night=1' : '') + (rz ? '&depth=rz' : '') });
    await setPose(page, 'ist-ltfj-final-06l', { hold: 'step' });
    await page.evaluate(() => window.__game.cameraRig.select('cockpit'));
    await page.waitForFunction(() => window.__game.rig.cockpitReady && !window.__game.standIn && window.__game.displays.length);
    await settle(page, { minMs: 2500, maxMs: 20000, quietMs: 1000 });
    const rows = [];
    for (const [index, angle] of angles.entries()) {
      await look(page, angle);
      const row = await compare(page, index ? 0 : repeats);
      rows.push({ angle, ...row });
      save(name + '.json', rows);
      assert.equal(row.error, 0, name);
      assert.ok(row.active, name);
      assert.equal(row.depth, rz ? 'reversed' : 'log', name + ' depth mode unavailable');
      assert.deepEqual([row.w, row.h], [width, height], name);
      assert.equal(row.changed, 0, name + ' RGBA mismatch for ' + angle);
      assert.deepEqual(row.counts.slice(0, 2), row.counts.slice(2), name);
      if (mode === '1' && !rz && !index) assert.ok(row.stencil && row.written && row.tested, name);
      if (mode === 'order' || rz) assert.ok(!row.stencil && !row.written && !row.tested, name);
      if (flag('--shots')) await page.screenshot({ path: OUT + '/' + name + '-' + index + '.png' });
    }
    assert.deepEqual(log.errors, []);
    assert.deepEqual(log.http, []);
    console.log('PASS', name, rows.length, 'identical views', rows[0].batches);
  } finally { await browser.close(); }
}
