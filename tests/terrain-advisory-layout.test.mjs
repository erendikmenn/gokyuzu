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

async function checkChartNotice(mode) {
  const page = await fixture(1360, 768);
  await page.addStyleTag({ content: '* { transition: none !important; }' });
  await page.evaluate(async mode => {
    const { createHUD } = await import('/src/ui/hud.js');
    const { createNavMap } = await import('/src/ui/map.js');
    const { createRoute } = await import('/src/nav/route.js');
    const hud = createHUD(document.body);
    const def = { id: 'a350', spec: { category: 'airliner' } };
    hud.setAircraft(def, { quiet: true });
    const map = createNavMap({ hud, route: createRoute() });
    if (mode === 'touch') {
      const { createTouchControls } = await import('/src/ui/touch.js');
      const { createInput } = await import('/src/flight/input.js');
      createTouchControls(hud.element, { input: createInput(window), hud }).enable();
    }
    map.setFlight({ position: { x: 0, y: 0, z: 0 }, spec: def.spec }, def);
    window.advise = text => hud.showMessage(text, 60000);
    window.clearance = () => hud.showMessage('Kalkış iznin var. Kontrol sende. X ile gaz verince park freni çözülür.', 60000);
    window.chart = on => on ? map.open() : map.close();
    window.clearance();
    window.chart(true);
  }, mode);
  for (const [width, height] of [[1360, 768], [320, 568], [418, 238], [480, 260], [500, 263], [568, 320], [844, 390], [860, 595], [2560, 1440]]) {
    await page.setViewportSize({ width, height });
    if (width === 568) await page.evaluate(() => window.clearance());
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const issue = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const toast = document.querySelector('.gkh-toast.show');
      for (const a of toast.getAnimations()) a.finish();
      const t = toast.getBoundingClientRect(), m = box('.gkn-map'), b = box('.gkn-ctl');
      const close = box('.gkn-x'), head = box('.gkn-head');
      const slot = document.querySelector('.gkn-head.gkn-notice:not(.has-warning)') ? head : m;
      if (innerWidth <= 568 && slot !== head) return 'short title not used';
      if (document.querySelector('.gkn-head .gkn-ctl') && (close.left < b.right + 3 || close.width < 40))
        return 'controls too close to the exit';
      const inside = t.width > 0 && t.left >= slot.left + 2 && t.top >= slot.top &&
        t.right <= slot.right - 2 && t.bottom <= slot.bottom && (slot === m || t.right <= close.left - 4);
      const clear = t.left >= b.right + 4 || b.left >= t.right + 4 || t.top >= b.bottom + 4 || t.bottom <= b.top - 4;
      return inside && clear && close.right <= head.right - 3 ? null : JSON.stringify({ t, m, b, head, close });
    });
    assert.equal(issue, null, [engine, mode, width, height, issue].join(' '));
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.evaluate(() => window.advise('Yaklaşma tutmadı, otomatik iniş iptal edildi. Yeni yaklaşma için haritayı kullan, pisti seç ve irtifayı tekrar kontrol et.'));
  await page.waitForFunction(() => {
    const toast = document.querySelector('.gkh-toast').getBoundingClientRect();
    const chart = document.querySelector('.gkn-map').getBoundingClientRect();
    return toast.top > chart.top && toast.bottom < chart.bottom;
  });
  // No resize or reopening between these messages. The fallback for
  // the longer one must not move all later confirmations over the map.
  await page.evaluate(() => window.advise('Rota güncellendi'));
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.ok(await page.evaluate(() => {
    const t = document.querySelector('.gkh-toast').getBoundingClientRect();
    const h = document.querySelector('.gkn-head').getBoundingClientRect();
    return t.top >= h.top && t.bottom <= h.bottom;
  }), mode + ' short message should regain the title');
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.evaluate(() => window.chart(false));
  const t = await page.locator('.gkh-toast.show').boundingBox();
  assert.ok(Math.abs(t.x + t.width / 2 - 1280) < 1, 'clearance returned to the flight HUD');
  await page.close();
}


async function checkChart(openBeforeTip) {
  const page = await fixture(861, 595);
  await page.clock.install();
  await page.evaluate(async open => {
    const { createHUD } = await import('/src/ui/hud.js');
    const { shared } = await import('/src/ui/shared.js');
    shared.quality = { id: 'medium', label: 'Orta' };   // (the tip stays away on the lowest preset, which a browser without a card gets)
    const hud = createHUD(document.body);
    hud.setAircraft({ id: 'a320neo', spec: { category: 'airliner' } });
    window.chart = on => {
      shared.mapOpen = on;
      hud.update({ position: { x: 0, y: 0, z: 0 } }, { view: 'cockpit' });
    };
    window.feedback = () => hud.showMessage('Rota güncellendi');
    window.talking = () => hud.talking;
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
  assert.ok(await page.evaluate(() => window.talking()), 'a message is up, hud.talking says none');
  await page.clock.fastForward(1600);
  assert.equal(await page.evaluate(() => window.talking()), false, 'the message is gone, hud.talking says it is up');
  await page.close();
}

/** The first-flight settings shortcut: names the preset that is drawn (not the saved one), stays away on the lowest, and never lies on the assist's line. */
async function checkTip(width, height, view, mode, cueFirst) {
  const page = await fixture(width, height);
  await page.clock.install();
  const at = [engine, width, height, view, mode, cueFirst ? 'line first' : 'tip first'].join(' ');
  await page.evaluate(async ({ view, mode, cueFirst }) => {
    localStorage.setItem('gokyuzu.settings', JSON.stringify({ quality: 'ultra' }));
    const { createHUD } = await import('/src/ui/hud.js');
    const { shared } = await import('/src/ui/shared.js');
    const { QUALITY } = await import('/src/core/quality.js');
    shared.quality = QUALITY.medium;   // (a link: ?quality=medium)
    const hud = createHUD(document.body), col = document.createElement('div');
    col.className = 'gka-col'; col.style.cssText = `position:absolute;left:50%;top:${Math.max(58, innerHeight / 2 - 310)}px;transform:translateX(-50%)`;
    col.innerHTML = '<div class="gka-row"><div class="gka-cue" style="padding:5px 14px">Kalkış: Shift ile gazı biraz artır</div></div>';
    document.querySelector('.gkh').append(col);
    window.cue = (on) => { col.firstChild.firstChild.classList.toggle('on', on); col.style.display = on ? '' : 'none'; };
    window.cue(cueFirst);
    hud.setAircraft({ id: 'kaan', spec: { category: 'fighter' } });
    hud.setMode(mode, false);
    window.frame = () => hud.update({ position: { x: 0, y: 0, z: 0 } }, { view });
    window.frame();
  }, { view, mode, cueFirst });
  await page.clock.fastForward(7100);
  const notice = page.locator('.gkh-toast.show');
  assert.match(await notice.textContent(), /Grafik kalitesi · Orta.*P → Ayarlar/, at);
  await page.evaluate(() => window.cue(true));
  await page.clock.fastForward(300);
  await page.evaluate(() => window.frame());
  const [tip, line] = await page.evaluate(() => ['.gkh-toast', '.gka-cue'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  assert.ok(tip.top >= line.bottom || tip.bottom <= line.top, `${at}: tip ${tip.top}–${tip.bottom}, line ${line.top}–${line.bottom}`);
  await page.close();
}
async function checkTipLowest() {
  const page = await fixture(1280, 720);
  await page.clock.install();
  await page.evaluate(async () => {
    const { createHUD } = await import('/src/ui/hud.js');
    const { shared } = await import('/src/ui/shared.js');
    const { showQualityHint } = await import('/src/ui/panels.js');
    const { QUALITY } = await import('/src/core/quality.js');
    shared.quality = QUALITY.low;
    createHUD(document.body).setAircraft({ id: 'kaan', spec: { category: 'fighter' } });
    window.menuHint = showQualityHint(document.body);
  });
  await page.clock.fastForward(8000);
  assert.equal(await page.locator('.gkh-toast.show').count(), 0, 'the tip shows on the lowest preset');
  assert.equal(await page.evaluate(() => window.menuHint), null, 'the menu gives the tip on the lowest preset');
  assert.equal(await page.evaluate(() => localStorage.getItem('gokyuzu.qualityHintSeen')), null);
  await page.close();
}

try {
  await checkChartNotice('desktop');
  await checkChartNotice('touch');
  await checkTipLowest();
  for (const [w, h] of [[900, 600], [1280, 720], [1920, 1080]]) for (const view of ['chase', 'cockpit']) for (const mode of ['full', 'compact']) for (const first of [true, false]) await checkTip(w, h, view, mode, first);
  await check(568, 320, 'b737');
  await check(844, 390, 'a320neo');
  await check(1360, 768, 'a320neo');
  await checkChart(true);
  await checkChart(false);
  console.log('PASS ' + engine + ' HUD warnings, layout and chart state');
} finally { await browser.close(); }
