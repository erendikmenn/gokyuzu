// Short, local flight smoke. With --shots the two views are saved under .cache/terrain-alpine/.
// node tools/serve.mjs 5813 --loopback --isolate
// node tools/qa/terrain-alpine.mjs [--shots] [--wasm] [--mesh] [--classic] [--gpu] [--only]
// --atlas uses port 5833 and short, fixed views around Türkiye. --low / --high check two views.
// --lagoon checks the optional WebGL ground texture on the atlas server (port 5833).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const flag = (name) => process.argv.includes('--' + name);
// --world checks the shared regional shader against the local RGB-NIR service on port 5860.
const globe = flag('world');
const coast = globe || flag('lagoon');
const atlas = coast || flag('atlas'), experiment = atlas ? 'atlas' : 'alpine';
const base = atlas ? 'http://127.0.0.1:5833' : 'http://127.0.0.1:5813', fdm = flag('wasm') ? 'wasm' : 'js';
const quality = atlas && flag('low') ? 'low' : atlas && flag('high') ? 'high' : 'medium';
const baseline = new Map();
const summit = ['erciyes', [568532, 3730, 246943], [570832, 3450, 244643]];
const views = atlas ? [
  ['cukurova', [585338, 230, 430876], [585960, 12, 430076]],
  ['adana', [585338, 6200, 430876], [583038, 20, 423076]],
  ['persembe', [705179, 1650, -5013], [705779, 1430, -5713]],
  ['kapadokya', [519150, 1470, 237058], [518550, 1110, 236058]],
  ['oludeniz', [22722, 510, 497337], [23922, 60, 495937]],
  ['ordu', [761148, 560, -49884], [762000, 30, -50984]],
  ['pist', [1198870, 1840, -72285], [1199820, 1790, -72975]],
  summit,
] : [
  summit,
  ['ridge', [570032, 3280, 244143], [570732, 3520, 244543]],
];
const dir = '.cache/terrain-' + (coast ? 'lagoon' : experiment) + (quality === 'medium' ? '' : '-' + quality);
const name = atlas && process.argv.find(s => s.startsWith('--view='))?.slice(7);
const sites = coast ? [
  views.find(v => v[0] === 'oludeniz'),
  ['beach', [23350, 230, 497700], [24320, 13, 496940]],
  ['fethiye', [22920, 230, 488430], [23480, 10, 488060]],
] : views;
const selected = name ? sites.filter(v => v[0] === name) : coast ? sites : quality === 'medium' ? views : [views[0], summit];
assert.ok(selected.length, 'unknown atlas view ' + name);
if (flag('shots')) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--mute-audio', '--disable-background-networking', '--enable-gpu', '--use-angle=metal',
] });
try {
  for (const enabled of flag('only') ? [true] : [false, true]) {
    const p = await newSilentPage(browser, { viewport: { width: 1024, height: 576 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const errors = [], mode = enabled ? experiment : 'base';
    const chunks = new Set();
    p.on('request', (req) => {
      const name = /\/terrain-(alpine|atlas|climate)\.js$/.exec(new URL(req.url()).pathname);
      if (name) chunks.add(name[1]);
    });
    await p.context().route('**/*', (r) => new URL(r.request().url()).origin === base ||
      (globe && r.request().url().startsWith('http://127.0.0.1:5860/surface/')) ? r.continue() : r.abort());
    p.on('pageerror', (e) => { console.error(e.message); errors.push(e.message); });
    p.on('response', (res) => {
      const path = new URL(res.url()).pathname;
      if (res.status() >= 400) errors.push(res.status() + ' ' + path);
    });
    p.on('console', (e) => {
      if (/shader error|VALIDATE_STATUS|validation error|error while parsing|error compiling|INVALID_OPERATION|GPUValidationError|context lost/i.test(e.text())) errors.push(e.text());
      if (e.type() === 'error') console.error(e.location().url, e.text().slice(0, 1500));
      if (/^\[renderer\]|WebGPU|TSL:|GPUValidation/.test(e.text())) console.log(e.text().slice(0, 400));
    });
    await p.addInitScript(() => localStorage.setItem('gokyuzu.settings', JSON.stringify({
      tutorial: false, assist: true, assistChosen: true, muted: true, radio: 'off', atc: false,
    })));
    const url = new URL(flag('gpu') ? 'gpu.html' : 'index.html', base);
    url.search = new URLSearchParams({ aircraft: 'f16', map: 'tr', spawn: 'TR-AIR-ERCIYES', sim: 'worker', fdm,
      quality, pr: '1', telemetry: '0', clouds: '0', ...(flag('gpu') ? { gputime: '1' } : {}), ...(flag('classic') ? {} : { look: 'cinema' }),
      ...(flag('mesh') ? { terrainbatch: '0' } : {}), ...(enabled ? { terrainExp: experiment } : {}), ...(coast && enabled ? (globe ? { worldSurface:'local' } : { lagoon:'1' }) : {}) });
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
    assert.deepEqual([...chunks].sort(), !enabled ? [] : atlas ? ['alpine', 'atlas', 'climate'] : ['alpine']);
    await p.addStyleTag({ content: 'body > :not(#app) { display: none !important }' });
    for (const view of selected) {
      await p.evaluate(async (v) => {
        window.pose = v;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, view);
      await p.waitForFunction(() => {
        const g = window.__game, t = g.world.terrain;
        const [x, y, z] = pose[1];
        return g.camera.position.x === x && g.camera.position.y === y && t.shared.uDetailTex.value.image?.width > 1 &&
          !t.stats.inflight && !t.stats.pending && t.levelAt(x, z) >= (pose[0] === 'adana' ? 3 : 5);
      }, null, { timeout: 25000 });
      if (coast) {
        if (enabled && !flag('classic') && !flag('gpu')) {
          if (globe) await p.waitForFunction(() => {
            const s = __game.world.terrain.shared;
            return s.uWorldCells?.value.some(v => v.z === 1 && v.x === 4182 && v.y >= 1067 && v.y <= 1069);
          }, null, { timeout: 30000 });
          await p.waitForFunction(() => {
            const s = __game.world.terrain.shared;
            return s.uLagoonBlend?.value === 1 && s.uLagoon.value.image.width === 2048 &&
              s.uLagoonOrigin.value.y === (pose[0] === 'fethiye' ? 486400 : 494592);
          }, null, { timeout: 15000 });
        } else {
          assert.equal(await p.evaluate(() => !!__game.world.terrain.shared.uLagoon), false);
        }
      }
      if (view[0] === 'pist') {
        // The airfield streams independently of the terrain. Wait for actual pavement on the final heights.
        await p.waitForFunction(() => {
          const field = __game.world.layers.find(l => l.airports)?.airports.find(p => p.meta.icao === 'LTCF');
          return field?.root.visible && (!field.draper || field.drapeSig !== undefined && !field.drapeMoved && !field.draper.busy);
        }, null, { timeout: 30000 });
        await p.evaluate(() => __game.world.terrain.exactHeights([[pose[1][0], pose[1][2]]]));
      }
      const result = await p.evaluate(async (short) => {
        const g = window.__game, r = g.renderer, t = g.world.terrain, frame = () => new Promise(requestAnimationFrame);
        for (let k = 0; k < (short ? 8 : 24); k++) await frame();
        let last = await frame(), count = g.card.count;
        const frames = [], gpu = [], modes = new Set();
        for (let k = 0; k < (short ? 0 : 42); k++) {
          const now = await frame(); frames.push(now - last); last = now;
          if (count !== g.card.count) { gpu.push(g.card.last); count = g.card.count; }
        }
        t.object.traverseVisible((o) => {
          if (o.material?.name !== 'sf-terrain') return;
          const { SF_ALPINE, SF_ATLAS, SF_WATER } = o.material.defines;
          modes.add(short ? [SF_ALPINE || 0, SF_ATLAS == null ? 'off' : 'atlas', SF_WATER].join('/') : SF_ALPINE || 0);
        });
        const median = (a) => {
          if (!a.length) return null;
          a.sort((a, b) => a - b);
          return +((a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2).toFixed(2);
        };
        return { modes: [...modes], backend: r.backend?.isWebGPUBackend ? 'webgpu' : r.isWebGPURenderer ? 'webgl2n' : 'webgl',
          rafMs: median(frames), gpuMs: median(gpu), timer: g.card.kind, samples: gpu.length,
          width: r.domElement.width, selected: t.stats.selected, batch: t.batch?.().drawn, h: t.getHeight(pose[1][0], pose[1][2]),
          crashed: g.view.crashed, time: g.view.visual.time };
      }, atlas);
      console.log(mode, view[0], JSON.stringify(result));
      if (flag('shots')) await p.screenshot({ path: [dir + '/' + view[0], result.backend, mode].join('-') + '.png' });
      if (!enabled) baseline.set(view[0], result);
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
      const water = ['low', 'medium', 'high'].indexOf(quality);
      assert.deepEqual(result.modes, atlas ? [(enabled ? '1/atlas/' : '0/off/') + water] : [enabled ? 1 : 0]);
      assert.ok(!result.crashed && result.h > (atlas && view !== summit ? -1 : 2500) && result.h < view[1][1]);
    }
    await p.context().close();
  }
} finally { await browser.close(); }
