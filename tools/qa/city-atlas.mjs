// node tools/serve.mjs 5847 --loopback --isolate
// node tools/qa/city-atlas.mjs [--shots] [--wasm] [--terrain]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const flag = name => process.argv.includes('--' + name);
const base = 'http://127.0.0.1:5847', fdm = flag('wasm') ? 'wasm' : 'js';
const views = [
  ['oludeniz', [22722, 510, 497337], [23922, 60, 495937]],
  ['fethiye', [22920, 230, 488430], [23480, 10, 488060]],
];
const dir = '.cache/city-atlas/' + fdm + (flag('terrain') ? '-terrain' : '');
if (flag('shots')) mkdirSync(dir, { recursive: true });
const before = new Map();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--enable-gpu', '--use-angle=metal',
] });
try {
  for (const enabled of [false, true]) {
    const p = await newSilentPage(browser, { viewport: { width: 1024, height: 576 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const errors = [], mode = enabled ? 'atlas' : 'base', files = new Set();
    await p.context().route('**/*', r => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
    p.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    p.on('console', e => {
      if (e.type() === 'error' || /shader error|INVALID_OPERATION|context lost/i.test(e.text())) {
        errors.push(e.text().slice(0, 250)); console.error(errors.at(-1));
      }
    });
    p.on('response', r => {
      const path = new URL(r.url()).pathname;
      files.add(path);
      if (r.status() >= 400) errors.push(r.status() + ' ' + path);
    });
    await p.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({
      tutorial: false, assist: true, assistChosen: true, muted: true, radio: 'off', atc: false,
    })));
    const url = new URL('index.html', base);
    url.search = new URLSearchParams({ aircraft: 'f16', map: 'tr', spawn: 'TR-AIR-ERCIYES', sim: 'worker', fdm,
      quality: 'medium', pr: '1', telemetry: '0', clouds: '0', look: 'cinema', ...(enabled ? { cityExp: 'atlas' } : {}),
      ...(flag('terrain') ? { terrainExp: 'atlas' } : {}) });
    console.log(url.href);
    await p.goto(url.href, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game?.readyAt && !__game.standIn && __game.view.visual.time > 0.5, null, { timeout: 45000 });
    const status = await p.evaluate(() => {
      const g = __game, c = g.camera;
      window.city = g.world.layers.find(l => l.object.name === 'city');
      g.cameraRig.update = () => {
        if (!window.pose) return;
        c.position.set(...pose[1]); c.up.set(0, 1, 0); c.lookAt(...pose[2]);
        c.fov = 49; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
      };
      return [g.fdm || 'js', g.simHost.kind, g.audio.muted, !!window.city];
    });
    assert.deepEqual(status, [fdm, 'worker', true, true]);
    assert.equal(files.has('/src/world-sf/city-atlas.js'), enabled);
    assert.equal(files.has('/src/world-sf/terrain-atlas.js'), flag('terrain'));
    await p.addStyleTag({ content: 'body > :not(#app) { display: none !important }' });
    for (const view of views) {
      await p.evaluate(v => { window.pose = v; window.since = performance.now(); }, view);
      // A jump starts three independent streams. A quiet terrain queue alone does not imply a city.
      await p.waitForFunction(wantRoads => {
        const g = __game, t = g.world.terrain, s = city.stats, [x, , z] = pose[1];
        return performance.now() - since > 1600 && g.camera.position.x === x && t.levelAt(x, z) >= 5 &&
          !t.stats.inflight && !t.stats.pending && !s.queued && !s.active && !s.placing && s.trees &&
          (!wantRoads || city.roads?.settled && city.object.children.some(o => o.name === 'city_arterial' && Math.hypot(o.position.x - x, o.position.z - z) < 2600)) &&
          (pose[0] === 'oludeniz' || s.trees.instances > 0 && s.visible > 0);
      }, enabled, { timeout: 25000 });
      const result = await p.evaluate(async () => {
        const g = __game, t = g.world.terrain, [x, y, z] = pose[1];
        const drawn = new Set(), original = new Map();
        city.object.traverseVisible(o => {
          if (!/^city_L|^city_arterial$/.test(o.name)) return;
          original.set(o, o.onBeforeRender);
          o.onBeforeRender = function (...args) { if (args[2] === g.camera) drawn.add(this); original.get(this).apply(this, args); };
        });
        for (let k = 0; k < 8; k++) await new Promise(requestAnimationFrame);
        for (const [o, f] of original) o.onBeforeRender = f;
        const { visible, tris, trees, shadowBatch } = city.stats;
        return { agl: y - t.getHeight(x, z), width: g.renderer.domElement.width, visible, tris, trees, casters: shadowBatch?.vertices,
          roads: [...drawn].filter(o => o.name === 'city_arterial').reduce((n, o) => n + o.geometry.index.count / 3, 0),
          drawn: [0, 1, 2, 3].map(l => [...drawn].filter(o => o.name.startsWith('city_L' + l)).length), crashed: g.view.crashed };
      });
      console.log(mode, view[0], result);
      if (flag('shots')) await p.screenshot({ path: dir + '/' + view[0] + '-' + mode + '.png' });
      assert.deepEqual(errors, []);
      assert.ok(!result.crashed && result.agl > 0);
      assert.equal(result.roads > 0, enabled);
      if (view[0] === 'fethiye') assert.ok(result.agl >= 150 && result.agl <= 350 && result.drawn[0] > 0);
      if (!enabled) before.set(view[0], result);
      else {
        const prev = before.get(view[0]);
        assert.equal(result.width, prev.width);
        assert.equal(result.agl, prev.agl);
        if (view[0] === 'fethiye') {
          assert.ok(result.tris > prev.tris);
          assert.ok(result.trees.instances > prev.trees.instances);
        }
      }
    }
    await p.context().close();
  }
} finally { await browser.close(); }
