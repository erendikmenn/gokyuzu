// Short, local flight smoke. With --shots the two views are saved under .cache/terrain-alpine/.
// node tools/serve.mjs 5813 --loopback --isolate
// node tools/qa/terrain-alpine.mjs [--shots] [--wasm] [--mesh] [--classic] [--gpu] [--only]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const flag = (name) => process.argv.includes('--' + name);
const base = 'http://127.0.0.1:5813', fdm = flag('wasm') ? 'wasm' : 'js';
const baseline = new Map();
const views = [
  ['erciyes', [568532, 3730, 246943], [570832, 3450, 244643]],
  ['ridge', [570032, 3280, 244143], [570732, 3520, 244543]],
];
const dir = '.cache/terrain-alpine';
if (flag('shots')) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--enable-gpu', '--use-angle=metal',
] });
try {
  for (const alpine of flag('only') ? [true] : [false, true]) {
    const p = await newSilentPage(browser, { viewport: { width: 1024, height: 576 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const errors = [], mode = alpine ? 'alpine' : 'base';
    let chunk = false, optional = false;
    p.on('request', (req) => { if (new URL(req.url()).pathname.endsWith('/terrain-alpine.js')) chunk = true; });
    await p.context().route('**/*', (r) => new URL(r.request().url()).origin === base ? r.continue() : r.abort());
    p.on('pageerror', (e) => { console.error(e.message); errors.push(e.message); });
    p.on('response', (res) => {
      const path = new URL(res.url()).pathname;
      if (res.status() === 404 && path === '/src/missions/tr/challenges.js') optional = true;
      else if (res.status() >= 400) errors.push(res.status() + ' ' + path);
    });
    p.on('console', (e) => {
      if (/shader error|VALIDATE_STATUS|validation error|error while parsing|error compiling|INVALID_OPERATION|GPUValidationError|context lost/i.test(e.text())) errors.push(e.text());
      if (e.type() === 'error' && !e.location().url.includes('/missions/tr/challenges.js')) console.error(e.location().url, e.text().slice(0, 1500));
      if (/^\[renderer\]|WebGPU|TSL:|GPUValidation/.test(e.text())) console.log(e.text().slice(0, 400));
    });
    await p.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({
      tutorial: false, assist: true, assistChosen: true, muted: true, radio: 'off', atc: false,
    })));
    const url = new URL(flag('gpu') ? 'gpu.html' : 'index.html', base);
    url.search = new URLSearchParams({ aircraft: 'f16', map: 'tr', spawn: 'TR-AIR-ERCIYES', sim: 'worker', fdm,
      quality: 'medium', pr: '1', telemetry: '0', clouds: '0', ...(flag('gpu') ? { gputime: '1' } : {}), ...(flag('classic') ? {} : { look: 'cinema' }),
      ...(flag('mesh') ? { terrainbatch: '0' } : {}), ...(alpine ? { terrainExp: 'alpine' } : {}) });
    console.log(url.href);
    await p.goto(url.href, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game?.readyAt && !__game.standIn && __game.view.visual.time > 0.5, null, { timeout: 45000 });
    const status = await p.evaluate(() => {
      const g = window.__game, c = g.camera;
      g.cameraRig.update = () => {
        if (!window.pose) return;
        c.position.set(...pose[1]); c.up.set(0, 1, 0); c.lookAt(...pose[2]);
        c.fov = 49; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
      };
      return [g.spawn.id, g.fdm || 'js', g.simHost.kind, g.audio.muted, g.view.crashed];
    });
    assert.deepEqual(status, ['TR-AIR-ERCIYES', fdm, 'worker', true, false]);
    assert.equal(chunk, alpine, 'the optional terrain module is only requested on alpine flights');
    await p.addStyleTag({ content: 'body > :not(#app) { display: none !important }' });
    for (const view of views) {
      await p.evaluate((v) => { window.pose = v; }, view);
      await p.waitForFunction(() => {
        const g = window.__game, t = g.world.terrain;
        return g.camera.position.x === pose[1][0] && t.shared.uDetailTex.value.image?.width > 1 &&
          !t.stats.inflight && !t.stats.pending && t.levelAt(pose[1][0], pose[1][2]) >= 5;
      }, null, { timeout: 15000 });
      const result = await p.evaluate(async () => {
        const g = window.__game, r = g.renderer, t = g.world.terrain, frame = () => new Promise(requestAnimationFrame);
        for (let k = 0; k < 24; k++) await frame();
        let last = await frame(), count = g.card.count;
        const frames = [], gpu = [], modes = new Set();
        for (let k = 0; k < 42; k++) {
          const now = await frame(); frames.push(now - last); last = now;
          if (count !== g.card.count) { gpu.push(g.card.last); count = g.card.count; }
        }
        t.object.traverseVisible((o) => { if (o.material?.name === 'sf-terrain') modes.add(o.material.defines.SF_ALPINE || 0); });
        const median = (a) => {
          if (!a.length) return null;
          a.sort((a, b) => a - b);
          return +((a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2).toFixed(2);
        };
        return { modes: [...modes], backend: r.backend?.isWebGPUBackend ? 'webgpu' : r.isWebGPURenderer ? 'webgl2n' : 'webgl',
          rafMs: median(frames), gpuMs: median(gpu), timer: g.card.kind, samples: gpu.length,
          width: r.domElement.width, selected: t.stats.selected, batch: t.batch?.().drawn, h: t.getHeight(pose[1][0], pose[1][2]),
          crashed: g.view.crashed, time: g.view.visual.time };
      });
      console.log(mode, view[0], JSON.stringify(result));
      if (flag('shots')) await p.screenshot({ path: [dir + '/' + view[0], result.backend, mode].join('-') + '.png' });
      if (!alpine) baseline.set(view[0], result);
      else if (baseline.has(view[0])) {
        const base = baseline.get(view[0]);
        assert.equal(result.h, base.h);
        assert.equal(result.width, base.width);
        assert.equal(result.backend, base.backend);
      }
      if (flag('gpu')) assert.equal(result.backend, 'webgpu', 'gpu.html fell back to node WebGL2');
      else if (flag('mesh')) assert.equal(result.batch, undefined);
      else assert.ok(result.batch > 0);
      assert.deepEqual(errors, []);
      assert.deepEqual(result.modes, [alpine ? 1 : 0]);
      assert.ok(!result.crashed && result.h > 2500 && result.h < view[1][1]);
    }
    if (optional) console.warn('Optional TR free-flight challenges unavailable (404)');
    await p.context().close();
  }
} finally { await browser.close(); }
