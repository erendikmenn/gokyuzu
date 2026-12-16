// Real HUD, synthetic flight and clock. Playwright serves only local modules,
// without a game server, WebGL, audio, network requests or terrain assets.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { newSilentPage } from '../tools/qa/silent-page.mjs';

const engine = process.env.GK_HUD_BROWSER || 'chromium';
let browser;
try {
  const playwright = await import('playwright');
  browser = await playwright[engine].launch({ args: ['--mute-audio'] });
} catch (e) {
  if (e.code !== 'ERR_MODULE_NOT_FOUND' && !/Executable doesn't exist/.test(e.message)) throw e;
  console.log('SKIP HUD layout: Playwright ' + engine + ' not installed');
  process.exit(0);
}

async function fixture(width, height) {
  const page = await newSilentPage(browser, { viewport: { width, height } });
  await page.addInitScript(() => {
    for (const name of ['AudioContext', 'webkitAudioContext']) Object.defineProperty(window, name, { value: undefined });
  });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
      <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js",
      "three/addons/":"/node_modules/three/examples/jsm/"}}</script><body></body>` });
    if (!/^\/(src|node_modules\/three)\/[a-zA-Z0-9_.\/-]+\.js$/.test(path)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)), contentType: 'text/javascript' });
  });
  await page.goto('http://127.0.0.1/');
  return page;
}

async function check(width, height, id) {
  const page = await fixture(width, height);
  const result = await page.evaluate(async id => {
    const { createHUD } = await import('/src/ui/hud.js');
    const { shared } = await import('/src/ui/shared.js');
    let now = 0;
    performance.now = () => now;
    const hud = createHUD(document.body);
    const def = { id, spec: { category: 'airliner' } };
    hud.setAircraft(def, { quiet: true });
    if (innerWidth < 900) hud.setTouchLayout({ top: 54 });
    const world = { terrain: { levelAt: () => 6, getHeight: () => 1150 } };
    const f = { position: { x: 0, y: 1000, z: 0 }, velocity: { x: 0, y: 0, z: -100 },
      altitude: 1000, roll: 0, heading: 0, warnings: {},
      autopilot: { on: true, mode: 'HDG ALT', heading: 0, altitude: 1000 } };
    const frame = ms => { now += ms; hud.update(f, { world, view: 'cockpit' }); };
    const settle = () => { frame(10); frame(2000); frame(501); };
    const visible = () => !!document.querySelector('.gkh-terrain.on') && shared.terrainAdvisory;
    const clear = () => !document.querySelector('.gkh-terrain.on') && !shared.terrainAdvisory;
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    function fits(selector) {
      const b = box(selector);
      return b.width > 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight &&
        b.top >= Math.max(box('.gkh-strip').bottom, box('.gkh-toast').bottom);
    }
    settle();
    const early = box('.gkh-terrain.on');
    const checks = { horizon: early.top > box('.gkh-strip').bottom && early.bottom < innerHeight * .45 };
    hud.showMessage("Oyun yavaş çalışırsa grafik kalitesini Ayarlar'dan düşürebilirsin (şu an: Ultra). (P → Ayarlar)", 6000);
    checks.early = visible() && fits('.gkh-terrain.on');
    f.warnings.pullUp = true;
    frame(16);
    checks.urgent = clear() && fits('.gkh-w.red.on');
    checks.caption = parseFloat(getComputedStyle(document.querySelector('.gkh-w.red.on small')).fontSize) >= 11;
    f.warnings = { gear: true };
    settle();
    checks.caution = clear() && !!document.querySelector('.gkh-w.amber.on');
    f.warnings = {};
    shared.mapOpen = true;
    hud.setMode('off');
    settle();
    checks.chart = shared.terrainAdvisory;
    window.__game = { mission: {} };
    settle();
    checks.mission = clear();
    window.__game.mission = null;
    settle();
    hud.setAircraft(def, { quiet: true });
    checks.aircraft = clear();
    settle();
    f.autopilot.on = false;
    frame(16);
    checks.reset = clear();
    return checks;
  }, id);
  for (const [name, pass] of Object.entries(result)) assert.ok(pass, [engine, width, height, id, name].join(' '));
  await page.close();
}

async function checkChart(openBeforeTip) {
  const page = await fixture(861, 595);
  await page.clock.install();
  await page.evaluate(async open => {
    const { createHUD } = await import('/src/ui/hud.js');
    const { shared } = await import('/src/ui/shared.js');
    const hud = createHUD(document.body);
    hud.setAircraft({ id: 'a320neo', spec: { category: 'airliner' } });
    window.chart = on => {
      shared.mapOpen = on;
      hud.update({ position: { x: 0, y: 0, z: 0 } }, { view: 'cockpit' });
    };
    window.feedback = () => hud.showMessage('Rota güncellendi');
    window.chart(open);
  }, openBeforeTip);
  const notice = page.locator('.gkh-toast.show');
  await page.clock.fastForward(7100);
  assert.equal(await notice.isVisible(), !openBeforeTip);
  if (openBeforeTip) {
    assert.equal(await page.evaluate(() => localStorage.getItem('gokyuzu.qualityHintSeen')), null);
  } else {
    await page.evaluate(() => window.chart(true));
    assert.equal(await notice.isVisible(), false, 'tip covered the route editor');
  }
  await page.evaluate(() => window.feedback());
  assert.ok(await notice.isVisible(), 'route edit feedback hidden');
  assert.equal(await notice.textContent(), 'Rota güncellendi');
  await page.close();
}

try {
  await check(568, 320, 'b737');
  await check(844, 390, 'a320neo');
  await check(1360, 768, 'a320neo');
  await checkChart(true);
  await checkChart(false);
  console.log('PASS ' + engine + ' HUD warnings, layout and chart state');
} finally { await browser.close(); }
